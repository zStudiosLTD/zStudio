import * as http from "http";
import { randomUUID } from "crypto";
import { BrowserWindow } from "electron";
import { McpServer as MCP } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { getAllSkills } from "./AiSkills";
import { SceneTabGuard, SceneTab, activeScene, isReadOnlyCall, isTabList } from "./SceneTabs";
import { HOST_TIMEOUT, ipcCall } from "./mcp/Ipc";
import { progressHeartbeat, toolCallExtra } from "./mcp/Progress";
import { wrapToolHandler } from "./mcp/Middleware";
import { toPortableSchema } from "./mcp/PortableSchema";
import { Action, registerDispatchTools } from "./mcp/ActionDispatch";
import { RegisterAction, RegisterCore, relay, ToolHost } from "./mcp/ToolHost";
import { registerCoreTools } from "./mcp/core";
import { registerActionTools } from "./mcp/actions";
import { ActionTool, CoreTool, TabHostRequest } from "./mcp/ToolNames";
import { ManagedPolicy } from "./ManagedPolicy";

// Kept importable from here for main.ts and the tests.
export { handleMcpReply, ipcTimeoutMessage } from "./mcp/Ipc";
export { appendNotices, NOTICE_SETTLE_MS } from "./mcp/Middleware";
export { toPortableSchema } from "./mcp/PortableSchema";
export { CORE_TOOLS, ACTION_TOOLS, CoreTool, ActionTool, DispatchTool, RendererRequest } from "./mcp/ToolNames";

const PORT = 3845;
const SCENE_TAB_TIMEOUT = 15_000;

// Sent to clients in the MCP initialize response. Not every client relies on tool
// descriptions alone (Antigravity, Cursor, VS Code, Gemini CLI, Claude…), so spell out
// how to get oriented.
const SERVER_INSTRUCTIONS = "zStudio is a visual 2D scene editor. Before editing, call get_zstudio_docs with no arguments to see the skill index (including the user's own skill libraries), then load only the skills the task needs. Edits go to the scene tab in front: get_context names it; list_scenes and switch_scene change it. A result may end with messages zStudio would otherwise have shown as popups (load errors, missing files): handle them or tell the user. Batch independent tool calls in one response. Less common editor actions are not separate tools: when a skill names one (e.g. set_blur_filter(name=…)), call run_action with that action name and its arguments as a JSON string; describe_actions lists them and their arguments.";

/**
 * The MCP server: HTTP transports, per-session scene-tab guarding, and the bridge to the
 * renderer. The tools themselves live in mcp/core (advertised) and mcp/actions (reached
 * through run_action); their names are in mcp/ToolNames.
 */
export class McpServer {

    private httpServer: http.Server | null = null;
    private win: BrowserWindow | null = null;
    private started = false;
    /** Called after components are added or removed, so the Components menu can be rebuilt. */
    onUserComponentsChanged: (() => void) | null = null;
    private sessions = new Map<string, StreamableHTTPServerTransport>();
    // Legacy HTTP+SSE transport (GET /sse + POST /messages) for clients that predate Streamable HTTP.
    private sseSessions = new Map<string, SSEServerTransport>();
    // new_scene/load_scene wait for the new tab: until it is shown and its renderer is
    // listening, MCP calls would go to the previous tab (or time out).
    private sceneTabWaiters: Array<() => void> = [];

    /** What the tool modules see of this server. */
    private readonly host: ToolHost = (() => {
        const self = this;
        return {
            get win() { return self.win; },
            call: (name, params, timeoutMs) => self.call(name, params, timeoutMs),
            hostTabs: () => self.hostTabs(),
            showTab: (id) => self.win ? ipcCall(self.win, TabHostRequest.SHOW_TAB, { id }, HOST_TIMEOUT) : Promise.resolve({ ok: false, error: "App not open" }),
            waitForSceneTab: () => self.waitForSceneTab(),
            adoptActiveScene: () => self.adoptActiveScene(),
            adoptScene: (tabId) => {
                const session = self.currentSession();
                if (session) self.sceneGuard.adopt(session, tabId);
            },
            currentSceneTab: () => self.sceneGuard.current(self.currentSession()),
            userComponentsChanged: () => self.onUserComponentsChanged?.(),
        };
    })();

    /**
     * @param basePort First port to try (falls back up to +4 if taken). 0 = any free port,
     * which tests use so parallel runs never collide with each other or a running zStudio.
     */
    constructor(private basePort: number = PORT) {}

    /** main.ts calls this when a scene tab is ready ("rendererLoaded" / "sceneTabReady"). */
    notifySceneTabReady() {
        for (const done of this.sceneTabWaiters.splice(0)) done();
    }

    private waitForSceneTab(timeoutMs = SCENE_TAB_TIMEOUT): Promise<boolean> {
        return new Promise((resolve) => {
            const done = () => { clearTimeout(timer); resolve(true); };
            const timer = setTimeout(() => {
                this.sceneTabWaiters = this.sceneTabWaiters.filter((w) => w !== done);
                resolve(false);
            }, timeoutMs);
            this.sceneTabWaiters.push(done);
        });
    }

    private makeMcp(): MCP {
        const mcp = new MCP({ name: "zstudio", version: "1.0.0" }, { instructions: SERVER_INSTRUCTIONS });
        this.registerResources(mcp);

        // A tool without its own handler relays its arguments to the renderer under its name.
        const handlerFor = (name: string, handler?: (...args: any[]) => any) => wrapToolHandler(name, handler ?? relay(this.host, name));

        // Core tools go straight into tools/list.
        const core: RegisterCore = (name, def, handler) => {
            mcp.registerTool(name, def, handlerFor(name, handler) as any);
        };
        // Actions are only collected; run_action / describe_actions reach them.
        const actions = new Map<string, Action>();
        const action: RegisterAction = (name, def, handler) => {
            actions.set(name, { description: def.description, inputSchema: def.inputSchema, handler: handlerFor(name, handler) });
        };

        registerCoreTools(core, this.host);
        registerActionTools(action, this.host);
        registerDispatchTools(mcp, actions);

        // Advertise portable schemas: wrap the SDK's tools/list handler and clean its output.
        // (Argument validation still uses the original zod schemas.)
        const handlers = (mcp.server as any)._requestHandlers as Map<string, Function>;
        const listTools = handlers.get("tools/list")!;
        mcp.server.setRequestHandler(ListToolsRequestSchema, async (req, extra) => {
            const result: any = await listTools(req, extra);
            return { ...result, tools: result.tools.map((t: any) => ({ ...t, inputSchema: toPortableSchema(t.inputSchema) })) };
        });
        return mcp;
    }

    // ─── Resources (readable data) ────────────────────────────────────────────

    private registerResources(mcp: MCP) {
        mcp.registerResource("scene", "zstudio://scene",
            { description: "Full current scene JSON (templates, hierarchy, animations, cue points)" },
            async () => {
                const d = this.win ? await ipcCall(this.win, CoreTool.GET_SCENE) : null;
                return { contents: [{ uri: "zstudio://scene", mimeType: "application/json", text: JSON.stringify(d?.data, null, 2) }] };
            }
        );

        mcp.registerResource("bones", "zstudio://bones",
            { description: "Current bone hierarchy with parent/child relationships and constraints" },
            async () => {
                const d = this.win ? await ipcCall(this.win, ActionTool.GET_BONE_TREE) : null;
                return { contents: [{ uri: "zstudio://bones", mimeType: "application/json", text: JSON.stringify(d?.data, null, 2) }] };
            }
        );

        mcp.registerResource("docs", "zstudio://docs/reference",
            { description: "Full zStudio AI reference (every skill concatenated, ~22K tokens). Prefer the get_zstudio_docs tool, which loads only the skills you need." },
            async () => ({
                contents: [{ uri: "zstudio://docs/reference", mimeType: "text/markdown", text: getAllSkills() }]
            })
        );
    }

    // ─── Renderer bridge ──────────────────────────────────────────────────────

    private async call(name: string, params: any, timeoutMs?: number) {
        if (!this.win) return { ok: false, error: "App not open" };
        // Only tool calls inside an MCP session are guarded; skip the await otherwise.
        const session = this.currentSession();
        if (session) {
            const blocked = await this.sceneGuardCheck(session, name);
            if (blocked) return blocked;
        }
        // While the renderer works, keep clients that reset their timeout on progress waiting
        const stopHeartbeat = progressHeartbeat(toolCallExtra.getStore(), () => `Waiting for zStudio (${name})…`);
        try {
            return await ipcCall(this.win, name, params, timeoutMs);
        } finally {
            stopHeartbeat();
        }
    }

    // ── Scene tabs ────────────────────────────────────────────────────────────
    private sceneGuard = new SceneTabGuard();

    /** The MCP session of the tool call being handled ("" outside one, e.g. resources). */
    private currentSession(): string {
        return toolCallExtra.getStore()?.sessionId ?? "";
    }

    /** Open tabs from the tab host, or null if it can't say (then nothing is guarded). */
    private async hostTabs(): Promise<SceneTab[] | null> {
        if (!this.win) return null;
        try {
            const r = await ipcCall(this.win, TabHostRequest.LIST_TABS, {}, HOST_TIMEOUT);
            return r?.ok && isTabList(r.data) ? r.data : null;
        } catch {
            return null;
        }
    }

    /** Refuses an edit when the scene in front isn't the one this session was working in. */
    private async sceneGuardCheck(session: string, name: string): Promise<any | null> {
        const tabs = await this.hostTabs();
        if (!tabs) return null;
        const r = this.sceneGuard.check(session, tabs, isReadOnlyCall(name));
        return r.ok ? null : r;
    }

    /** After load_scene/new_scene: this session now works in the scene in front. */
    private async adoptActiveScene() {
        const session = this.currentSession();
        if (!session) return;
        const active = activeScene((await this.hostTabs()) ?? []);
        if (active) this.sceneGuard.adopt(session, active.id);
    }

    // ─── Lifecycle ────────────────────────────────────────────────────────────

    start(win: BrowserWindow) {
        // Enterprise policy can turn the local MCP server off entirely.
        if (!ManagedPolicy.mcpServerAllowed()) return;
        this.started = true;
        this.win = win;

        const readBody = (req: http.IncomingMessage): Promise<any> =>
            new Promise((resolve, reject) => {
                let raw = "";
                req.on("data", (chunk) => { raw += chunk; });
                req.on("end", () => { try { resolve(JSON.parse(raw)); } catch { resolve(undefined); } });
                req.on("error", reject);
            });

        const requestHandler = async (req: http.IncomingMessage, res: http.ServerResponse) => {
            if (!this.isTrustedRequest(req)) { res.writeHead(403).end("Forbidden"); return; }
            const url = new URL(req.url ?? "/", "http://127.0.0.1");

            // Legacy SSE transport
            if (url.pathname === "/sse" && req.method === "GET") {
                const transport = new SSEServerTransport("/messages", res);
                this.sseSessions.set(transport.sessionId, transport);
                transport.onclose = () => this.sseSessions.delete(transport.sessionId);
                res.on("close", () => {
                    this.sseSessions.delete(transport.sessionId);
                    this.sceneGuard.forget(transport.sessionId);
                });
                await this.makeMcp().connect(transport);
                return;
            }
            if (url.pathname === "/messages" && req.method === "POST") {
                const transport = this.sseSessions.get(url.searchParams.get("sessionId") ?? "");
                if (!transport) { res.writeHead(404).end("Unknown session"); return; }
                await transport.handlePostMessage(req, res, await readBody(req));
                return;
            }

            if (url.pathname !== "/mcp") { res.writeHead(404).end(); return; }

            const body = req.method === "POST" ? await readBody(req) : undefined;
            const sessionId = req.headers["mcp-session-id"] as string | undefined;

            // Route to an existing session
            if (sessionId && this.sessions.has(sessionId)) {
                await this.sessions.get(sessionId)!.handleRequest(req, res, body);
                return;
            }

            // New client — create a fresh MCP instance + transport for this session
            if (req.method === "POST") {
                const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => randomUUID() });
                const mcp = this.makeMcp();
                await mcp.connect(transport);
                await transport.handleRequest(req, res, body);
                const sid = transport.sessionId;
                if (sid) {
                    this.sessions.set(sid, transport);
                    transport.onclose = () => {
                        this.sessions.delete(sid);
                        this.sceneGuard.forget(sid);
                    };
                }
                return;
            }

            res.writeHead(400).end();
        };

        const tryListen = (port: number) => {
            const server = http.createServer(requestHandler);
            server.on("error", (err: NodeJS.ErrnoException) => {
                server.close();
                if (err.code === "EADDRINUSE" && this.basePort !== 0 && port < this.basePort + 5) {
                    tryListen(port + 1);
                } else {
                    console.error(`[McpServer] No available port in range ${this.basePort}–${this.basePort + 4}`);
                }
            });
            server.listen(port, "127.0.0.1", () => {
                this.httpServer = server;
                // Report the port actually bound (differs from `port` when it is 0).
                const bound = this.getPort() ?? port;
                console.log(`[McpServer] http://127.0.0.1:${bound}/mcp`);
                win.webContents.send("data-from-main", { message: "mcpPortReady", payload: bound });
            });
        };

        tryListen(this.basePort);
    }

    /**
     * DNS-rebinding guard. The server only listens on 127.0.0.1, but a web page can point
     * its own domain at 127.0.0.1 and reach it from the browser. Such requests carry the
     * attacker's hostname in Host, and a browser always sends Origin — so require a local
     * Host and, when present, a local Origin. Desktop MCP clients send neither oddity.
     */
    private isTrustedRequest(req: http.IncomingMessage): boolean {
        const local = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;
        const host = req.headers.host ?? "";
        if (!local.test(host)) return false;
        const origin = req.headers.origin;
        if (!origin || origin === "null") return !origin;
        try {
            return local.test(new URL(origin).host);
        } catch {
            return false;
        }
    }

    getPort(): number | null {
        const addr = this.httpServer?.address();
        if (addr && typeof addr === "object") return addr.port;
        return null;
    }

    isRunning(): boolean {
        return this.started;
    }

    stop() {
        // close() alone only stops accepting new connections — open SSE streams and
        // keep-alive sockets would keep serving clients from the stopped server.
        for (const t of this.sessions.values()) t.close().catch(() => {});
        for (const t of this.sseSessions.values()) t.close().catch(() => {});
        this.sessions.clear();
        this.sseSessions.clear();
        this.httpServer?.closeAllConnections();
        this.httpServer?.close();
        this.httpServer = null;
    }
}
