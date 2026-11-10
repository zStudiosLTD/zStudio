import * as http from "http";
import { randomUUID } from "crypto";
import { BrowserWindow } from "electron";
import { McpServer as MCP } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { FileUtils } from "./FileUtils";
import { getAllSkills, getSkillIndex, getSkills } from "./AiSkills";
import { AiManager } from "./ai/AiManager";
import { LEONARDO_MODELS } from "../shared/LeonardoModels";
import { localModelsForRenderer } from "./ai/LocalImageModels";
import { PhotoshopToZStudioConverter } from "../renderer/utils/PhotoshopToZStudioConverter";
import { LicenseFeaturesManager } from "./LicenseFeaturesManager";
import { COMPONENT_KINDS, ComponentKind, Components } from "./Components";
import { addLibrary, getLibraryPaths, removeLibrary } from "./SkillLibraries";
import { SkillLibrariesWindow } from "./SkillLibrariesWindow";
import * as nodePath from "path";
import * as fs from "fs";
import { McpSaveTracker } from "./McpSaveTracker";
import { Analytics } from "./Analytics";

const PORT = 3845;
const SCENE_TAB_TIMEOUT = 15_000;

const pendingCalls = new Map<string, (result: any) => void>();

function ipcCall(win: BrowserWindow, message: string, payload: any = {}, timeoutMs = 10_000): Promise<any> {
    return new Promise((resolve, reject) => {
        const callId = `${Date.now()}-${Math.random()}`;
        const timer = setTimeout(() => {
            pendingCalls.delete(callId);
            reject(new Error(`MCP IPC timeout: ${message}`));
        }, timeoutMs);
        pendingCalls.set(callId, (result) => {
            clearTimeout(timer);
            resolve(result);
        });
        win.webContents.send("mcp-request", { message, payload, callId });
    });
}

// Sent to clients in the MCP initialize response. Not every client relies on tool
// descriptions alone (Antigravity, Cursor, VS Code, Gemini CLI, Claude…), so spell out
// how to get oriented.
const SERVER_INSTRUCTIONS = "zStudio is a visual 2D scene editor. Before editing, call get_zstudio_docs with no arguments to see the skill index (including the user's own skill libraries), then load only the skills the task needs. Batch independent tool calls in one response. Less common editor actions are not separate tools: when a skill names one (e.g. set_blur_filter(name=…)), call run_action with that action name and its arguments as a JSON string; describe_actions lists them and their arguments.";

// Tools advertised to clients. Every other tool registered in registerTools() becomes an
// action, run through run_action — this keeps the tool list small (it is resent every turn,
// and Antigravity caps tools per server) while actions can grow without limit.
export const CORE_TOOLS = new Set([
    // inspection + docs
    "get_scene", "list_elements", "get_element", "get_context", "get_zstudio_docs",
    "get_global_position", "capture_scene",
    // elements
    "create_container", "create_text", "create_component", "delete_element", "duplicate_element",
    "duplicate_template", "wrap_elements", "break_container", "move_element", "rename_element",
    // transform
    "set_transform", "set_size", "set_alpha", "set_visibility", "set_pivot",
    // hierarchy / context
    "raise_element", "lower_element", "enter_container", "exit_container",
    // text
    "set_text_content", "set_text_style",
    // templates / container setup
    "list_templates", "instantiate_template", "rename_template", "set_container_type", "set_element_flags",
    // animation
    "set_frame", "set_keyframe", "list_keyframes", "set_easing",
    // orientation
    "get_orientation", "rotate_orientation", "imprint_orientation", "set_screen_anchor",
    // scene
    "undo", "redo", "save_scene", "load_scene", "test_scene",
    // assets
    "import_image", "import_spine", "generate_image",
]);

// Optional naming/placement shared by the import tools, so an import needs no follow-up renames.
const IMPORT_OPTIONS = {
    name: z.string().optional().describe("Instance name (auto-generated if omitted)"),
    templateName: z.string().optional().describe("Template name (auto-generated if omitted)"),
    x: z.number().optional(),
    y: z.number().optional(),
};
type ImportOptions = { name?: string; templateName?: string; x?: number; y?: number };
// Imports wait for textures (and Spine atlases) to load, which can outlast the default IPC timeout.
const IMPORT_TIMEOUT = 60_000;

type Action = { description: string; inputSchema: z.ZodRawShape; handler: (args: any, extra: any) => any };

/** Argument spec for describe_actions / run_action errors, from the action's own zod schema. */
function actionSpec(name: string, a: Action) {
    const schema = toPortableSchema(z.toJSONSchema(z.object(a.inputSchema), { io: "input" }));
    return { action: name, description: a.description, args: schema.properties ?? {}, required: schema.required ?? [] };
}

// Strips JSON-Schema features that strict function-calling APIs reject (Gemini in
// particular): `$schema`, `exclusiveMinimum/Maximum`, and `anyOf` nullable unions.
// Everything else the tools use (type, properties, required, enum, items, default,
// description, minimum/maximum) is the widely supported subset.
export function toPortableSchema(node: any): any {
    if (Array.isArray(node)) return node.map(toPortableSchema);
    if (!node || typeof node !== "object") return node;
    const out: any = {};
    for (const [k, v] of Object.entries(node)) {
        if (k === "$schema" || k === "additionalProperties") continue;
        if (k === "exclusiveMinimum" && typeof v === "number") { out.minimum = v + (node.type === "integer" ? 1 : 0); continue; }
        if (k === "exclusiveMaximum" && typeof v === "number") { out.maximum = v - (node.type === "integer" ? 1 : 0); continue; }
        if (k === "anyOf" && Array.isArray(v)) {
            // { anyOf: [X, { type: "null" }] } → X
            const nonNull = v.filter((x: any) => x?.type !== "null");
            if (nonNull.length === 1) { Object.assign(out, toPortableSchema(nonNull[0])); continue; }
        }
        out[k] = toPortableSchema(v);
    }
    return out;
}

function toContent(data: any) {
    // Unindented: results are read by models, and indentation is only extra tokens
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
}

function isToolFailure(result: any): boolean {
    if (result?.isError) return true;
    const text = result?.content?.find((c: any) => c.type === "text")?.text;
    // The cheap check first: most results succeed, and scene results can be large.
    if (typeof text !== "string" || !text.includes('"ok":false')) return false;
    try {
        return JSON.parse(text)?.ok === false;
    } catch {
        return false;
    }
}

/** Records the tool's name and outcome only, never its arguments or result. */
function withUsageTracking<A extends any[]>(tool: string, handler: (...args: A) => any) {
    return async (...args: A) => {
        try {
            const result = await handler(...args);
            Analytics.trackMcpToolCalled(tool, isToolFailure(result) ? "error" : "ok");
            return result;
        } catch (err) {
            Analytics.trackMcpToolCalled(tool, "error");
            throw err;
        }
    };
}

export class McpServer {

    private httpServer: http.Server | null = null;
    private win: BrowserWindow | null = null;
    private started = false;
    private sessions = new Map<string, StreamableHTTPServerTransport>();
    // Legacy HTTP+SSE transport (GET /sse + POST /messages) for clients that predate Streamable HTTP.
    private sseSessions = new Map<string, SSEServerTransport>();
    // new_scene/load_scene wait for the new tab: until it is shown and its renderer is
    // listening, MCP calls would go to the previous tab (or time out).
    private sceneTabWaiters: Array<() => void> = [];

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
        // Core tools are registered as-is; the rest are collected as run_action actions.
        const actions = new Map<string, Action>();
        const registrar = {
            registerTool: ((name: string, def: any, handler: any) => {
                const tracked = withUsageTracking(name, handler);
                if (CORE_TOOLS.has(name)) return mcp.registerTool(name, def, tracked as any);
                actions.set(name, { description: def.description, inputSchema: def.inputSchema ?? {}, handler: tracked });
            }) as MCP["registerTool"],
        };
        this.registerTools(registrar);
        this.registerActionTools(mcp, actions);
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
                const d = this.win ? await ipcCall(this.win, "get_scene") : null;
                return { contents: [{ uri: "zstudio://scene", mimeType: "application/json", text: JSON.stringify(d?.data, null, 2) }] };
            }
        );

        mcp.registerResource("bones", "zstudio://bones",
            { description: "Current bone hierarchy with parent/child relationships and constraints" },
            async () => {
                const d = this.win ? await ipcCall(this.win, "get_bone_tree") : null;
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

    // ─── Tools ────────────────────────────────────────────────────────────────

    private call(name: string, params: any, timeoutMs?: number) {
        if (!this.win) return Promise.resolve({ ok: false, error: "App not open" });
        return ipcCall(this.win, name, params, timeoutMs);
    }

    private registerActionTools(mcp: MCP, actions: Map<string, Action>) {
        const names = [...actions.keys()];

        mcp.registerTool("run_action",
            {
                // Categories, not every name — the list would grow this description with each new action
                description: "Run an editor action that has no tool of its own (skills write them like tools): filters, masks, skew, nine-slice, text styling, sprite replace/trim, Spine, bones, cue points, frames/fps, align/distribute, Spine/particle import, AI images, stage/resolution, selection, skill libraries, and more. describe_actions() lists every action; describe_actions(actions=[...]) gives their arguments.",
                inputSchema: {
                    action: z.string().describe("Action name"),
                    args: z.string().optional().describe('Arguments as a JSON object string, e.g. {"name":"logo","blur":4}'),
                },
            },
            async ({ action, args }: { action: string; args?: string }, extra: any) => {
                const a = actions.get(action);
                if (!a) {
                    // Recorded as run_action: `action` here is free text from the client.
                    Analytics.trackMcpToolCalled("run_action", "error");
                    const hint = CORE_TOOLS.has(action) ? "It is a regular tool — call it directly." : "Call describe_actions() for the list.";
                    return toContent({ ok: false, error: `Unknown action "${action}". ${hint}` });
                }
                let raw: unknown = {};
                if (args?.trim()) {
                    try {
                        raw = JSON.parse(args);
                    } catch {
                        Analytics.trackMcpToolCalled(action, "error");
                        return toContent({ ok: false, error: "args must be a JSON object string", expected: actionSpec(action, a) });
                    }
                }
                // Same validation (and defaults) a regular tool call would get
                const parsed = z.object(a.inputSchema).safeParse(raw);
                if (!parsed.success) {
                    const issues = parsed.error.issues.map((i) => `${i.path.join(".") || "args"}: ${i.message}`).join("; ");
                    Analytics.trackMcpToolCalled(action, "error");
                    return toContent({ ok: false, error: `Invalid args for ${action}: ${issues}`, expected: actionSpec(action, a) });
                }
                return a.handler(parsed.data, extra);
            }
        );

        mcp.registerTool("describe_actions",
            {
                description: "List the run_action actions with one-line descriptions, or pass names to get their argument schemas.",
                inputSchema: { actions: z.array(z.string()).optional().describe("Action names; omit for the list") },
            },
            async ({ actions: wanted }: { actions?: string[] }) => {
                if (!wanted?.length) {
                    return toContent({ ok: true, data: names.map((n) => `${n}: ${actions.get(n)!.description}`) });
                }
                const unknown = wanted.filter((n) => !actions.has(n));
                const data = wanted.filter((n) => actions.has(n)).map((n) => actionSpec(n, actions.get(n)!));
                return toContent({ ok: unknown.length === 0, data, ...(unknown.length ? { error: `Unknown actions: ${unknown.join(", ")}` } : {}) });
            }
        );
    }

    private registerTools(mcp: Pick<MCP, "registerTool">) {

        // ── Scene inspection ──────────────────────────────────────────────────

        mcp.registerTool("get_scene",
            { description: "Return the full current scene as SceneData JSON (templates, hierarchy, animations, cue points).", inputSchema: {} },
            async () => toContent(await this.call("get_scene", {}))
        );

        mcp.registerTool("list_elements",
            {
                description: "List elements: name, path, templateName, type, x, y (rotation/scale/alpha/visible only when not default; children = child count). Pass parent to list just its direct children — much smaller than the whole scene.",
                inputSchema: {
                    parent: z.string().optional().describe("Name or path of the container to list, or 'root'. Omit for the whole scene"),
                    depth: z.number().int().min(1).optional().describe("Levels below parent to include (default 1 with parent, all without)"),
                },
            },
            async (p) => toContent(await this.call("list_elements", p))
        );

        mcp.registerTool("get_element",
            {
                description: "Get full details of one element by name (transform, children, bone info).",
                inputSchema: { name: z.string().describe("Element name") },
            },
            async (p) => toContent(await this.call("get_element", p))
        );

        mcp.registerTool("get_global_position",
            {
                description: "Get an element's position and bounds in stage coordinates, whatever it is nested in, plus whether it is on screen and actually visible. get_element's x/y are relative to the parent; use this to check where an element really ends up.",
                inputSchema: { name: z.string().describe("Element name or path") },
            },
            async (p) => toContent(await this.call("get_global_position", p))
        );

        mcp.registerTool("capture_scene",
            {
                description: "Return a small image of the stage as it currently looks. COSTLY: call it only when in doubt about a visual result that the data tools can't settle, or when asked. Never call it routinely or after every edit.",
                inputSchema: {
                    maxSize: z.number().int().min(128).max(1024).optional().default(512).describe("Longest image side in pixels. Stay small unless the detail can't be judged"),
                },
            },
            async (p) => {
                const r = await this.call("capture_scene", p);
                if (!r.ok) return toContent(r);
                const { base64, mimeType, ...info } = r.data;
                return { content: [{ type: "image" as const, data: base64, mimeType }, ...toContent({ ok: true, data: info }).content] };
            }
        );

        mcp.registerTool("get_selection",
            { description: "Return the names of currently selected elements.", inputSchema: {} },
            async () => toContent(await this.call("get_selection", {}))
        );

        // ── Element lifecycle ─────────────────────────────────────────────────

        mcp.registerTool("create_container",
            {
                description: "Create a new empty container as a child of the current context. Returns its name, templateName and path.",
                inputSchema: {
                    name: z.string().optional().describe("Instance name (auto-generated if omitted)"),
                    templateName: z.string().optional().describe("Template name (auto-generated if omitted)"),
                    x: z.number().optional().default(0),
                    y: z.number().optional().default(0),
                },
            },
            async (p) => toContent(await this.call("create_container", p))
        );

        mcp.registerTool("create_text",
            {
                description: "Create a text element as a child of the current context. Cannot be used inside a single-asset container (image/spine/particle). Returns its name, templateName and path.",
                inputSchema: {
                    name: z.string().optional(),
                    templateName: z.string().optional(),
                    text: z.string().default("New Text"),
                    x: z.number().optional(),
                    y: z.number().optional(),
                    fontSize: z.number().optional().default(24),
                    color: z.number().optional().default(0xffffff).describe("Fill color as integer e.g. 16777215 for white"),
                    align: z.enum(["left", "center", "right"]).optional().default("center"),
                },
            },
            async (p) => toContent(await this.call("create_text", p))
        );

        mcp.registerTool("delete_element",
            { description: "Delete an element by name. You must be inside the context of its direct parent because it will iterate over its direct children.", inputSchema: { name: z.string() } },
            async (p) => toContent(await this.call("delete_element", p))
        );

        mcp.registerTool("duplicate_element",
            {
                description: "Add another instance of an element's template to the current context (it shares the template — edits to its children change both; use duplicate_template for an independent copy). Returns the copy's name.",
                inputSchema: {
                    name: z.string(),
                    newName: z.string().optional().describe("Name for the copy (auto-generated if omitted)"),
                    x: z.number().optional(),
                    y: z.number().optional(),
                },
            },
            async (p) => toContent(await this.call("duplicate_element", p))
        );

        mcp.registerTool("wrap_elements",
            {
                description: "Group elements into a new container, placed at the bounding-box top-left of the wrapped elements. Returns its name, templateName and path.",
                inputSchema: {
                    names: z.array(z.string()).describe("Element names to wrap"),
                    name: z.string().optional().describe("Wrapper instance name (auto-generated if omitted)"),
                    templateName: z.string().optional().describe("Wrapper template name (auto-generated if omitted)"),
                },
            },
            async (p) => toContent(await this.call("wrap_elements", p))
        );

        mcp.registerTool("break_container",
            {
                description: "Break (ungroup) a container — removes the container and moves its children up to the current entered-container level.",
                inputSchema: { name: z.string() },
            },
            async (p) => toContent(await this.call("break_container", p))
        );

        mcp.registerTool("move_element",
            {
                description: "Move an element into a different container (reparent), keeping its on-screen position. Added to every instance of the new parent's template.",
                inputSchema: {
                    name: z.string(),
                    parent: z.string().describe("Container to move into, or 'root' for the top-level scene"),
                },
            },
            async (p) => toContent(await this.call("move_element", p))
        );

        mcp.registerTool("duplicate_template",
            {
                description: "Copy an element into a NEW template (like Cmd+D), so its children can be edited without affecting the original. Returns the new name and template.",
                inputSchema: { name: z.string() },
            },
            async (p) => toContent(await this.call("duplicate_template", p))
        );

        // ── Templates (Library panel) ─────────────────────────────────────────

        mcp.registerTool("list_templates",
            { description: "List the scene's templates with their type, instance names and child names.", inputSchema: {} },
            async () => toContent(await this.call("list_templates", {}))
        );

        mcp.registerTool("instantiate_template",
            {
                description: "Place a new instance of an existing template in the current context (Library '+').",
                inputSchema: {
                    template: z.string().describe("Template name, or the name of an instance of it"),
                    name: z.string().optional().describe("Instance name (auto-generated if omitted)"),
                    x: z.number().optional(),
                    y: z.number().optional(),
                },
            },
            async (p) => toContent(await this.call("instantiate_template", p))
        );

        mcp.registerTool("delete_template",
            {
                description: "Delete a template and ALL its instances from the scene. Cannot be undone.",
                inputSchema: { template: z.string().describe("Exact template name") },
            },
            async (p) => toContent(await this.call("delete_template", p))
        );

        mcp.registerTool("create_component",
            {
                description: "Add a ready-made component (all required states/children included) to the current context, like the Components menu. Returns every part with its transforms: components ship with offsets, scales and pivots that suit their stock art. To change its look, load its skill first: component-button, component-toggle, component-slider or component-scroll.",
                inputSchema: {
                    component: z.enum(COMPONENT_KINDS),
                    name: z.string().optional().describe("Instance name (auto-generated if omitted)"),
                },
            },
            async ({ component, name }: { component: ComponentKind; name?: string }) => {
                if (!this.win) return toContent({ ok: false, error: "App not open" });
                const sceneData = Components.load(component, this.win);
                if (!sceneData) return toContent({ ok: false, error: `Could not load component "${component}"` });
                return toContent(await this.call("create_component", { component, sceneData, name }));
            }
        );

        // ── Transforms ───────────────────────────────────────────────────────

        mcp.registerTool("set_transform",
            {
                description: "Set the position, rotation, and/or scale of an element. Omit any field to leave it unchanged.",
                inputSchema: {
                    name: z.string(),
                    x: z.number().optional(),
                    y: z.number().optional(),
                    rotation: z.number().optional().describe("Rotation in radians"),
                    scaleX: z.number().optional(),
                    scaleY: z.number().optional(),
                },
            },
            async (p) => toContent(await this.call("set_transform", p))
        );

        mcp.registerTool("set_alpha",
            {
                description: "Set the opacity of an element (0 = invisible, 1 = fully opaque).",
                inputSchema: { name: z.string(), alpha: z.number().min(0).max(1) },
            },
            async (p) => toContent(await this.call("set_alpha", p))
        );

        mcp.registerTool("set_size",
            {
                description: "Set an element's rendered width and/or height in pixels (applied as scale). Pass one to keep the aspect ratio.",
                inputSchema: { name: z.string(), width: z.number().min(1).optional(), height: z.number().min(1).optional() },
            },
            async (p) => toContent(await this.call("set_size", p))
        );

        mcp.registerTool("set_screen_anchor",
            {
                description: "Anchor an element to the device screen: its current position is stored as a % of screen size, so it tracks screen edges at runtime. Current orientation only; frame 0.",
                inputSchema: { name: z.string(), anchored: z.boolean() },
            },
            async (p) => toContent(await this.call("set_screen_anchor", p))
        );

        mcp.registerTool("set_visibility",
            {
                description: "Show or hide an element without changing its alpha.",
                inputSchema: { name: z.string(), visible: z.boolean() },
            },
            async (p) => toContent(await this.call("set_visibility", p))
        );

        mcp.registerTool("set_pivot",
            {
                description: "Set the pivot point of an element. Position is auto-compensated to keep the element visually in place.",
                inputSchema: { name: z.string(), pivotX: z.number(), pivotY: z.number() },
            },
            async (p) => toContent(await this.call("set_pivot", p))
        );

        mcp.registerTool("rename_element",
            {
                description: "Rename an element.",
                inputSchema: { name: z.string().describe("Current name"), newName: z.string().describe("New name") },
            },
            async (p) => toContent(await this.call("rename_element", p))
        );

        // ── Hierarchy / z-order ───────────────────────────────────────────────

        mcp.registerTool("select_element",
            {
                description: "Select an element in the editor by name.",
                inputSchema: { name: z.string() },
            },
            async (p) => toContent(await this.call("select_element", p))
        );

        mcp.registerTool("raise_element",
            {
                description: "Move an element one step forward in z-order (closer to the viewer).",
                inputSchema: { name: z.string() },
            },
            async (p) => toContent(await this.call("raise_element", p))
        );

        mcp.registerTool("lower_element",
            {
                description: "Move an element one step backward in z-order.",
                inputSchema: { name: z.string() },
            },
            async (p) => toContent(await this.call("lower_element", p))
        );

        mcp.registerTool("enter_container",
            {
                description: "Navigate into a container to edit its children. Searches the entire scene graph by name — you can enter any descendant directly without navigating step-by-step.",
                inputSchema: { name: z.string() },
            },
            async (p) => toContent(await this.call("enter_container", p))
        );

        mcp.registerTool("exit_container",
            { description: "Navigate back up to the top-level scene (stage root). Always exits to the root — NOT just one level up, regardless of nesting depth.", inputSchema: {} },
            async () => toContent(await this.call("exit_container", {}))
        );

        // ── Text ─────────────────────────────────────────────────────────────

        mcp.registerTool("set_text_content",
            {
                description: "Change the text string of a text element.",
                inputSchema: { name: z.string(), text: z.string() },
            },
            async (p) => toContent(await this.call("set_text_content", p))
        );

        mcp.registerTool("set_text_style",
            {
                description: "Change the visual style of a text element. Omit any field to leave it unchanged.",
                inputSchema: {
                    name: z.string(),
                    fontSize: z.number().optional(),
                    color: z.number().optional().describe("Fill color as integer"),
                    fontFamily: z.string().optional(),
                    fontWeight: z.enum(["normal", "bold"]).optional(),
                    align: z.enum(["left", "center", "right"]).optional(),
                },
            },
            async (p) => toContent(await this.call("set_text_style", p))
        );

        // ── Animation / Timeline ──────────────────────────────────────────────

        mcp.registerTool("set_frame",
            {
                description: "Jump to a specific frame on the timeline.",
                inputSchema: { frame: z.number().int().min(0) },
            },
            async (p) => toContent(await this.call("set_frame", p))
        );

        mcp.registerTool("get_frame",
            { description: "Return the current playhead frame.", inputSchema: {} },
            async () => toContent(await this.call("get_frame", {}))
        );

        mcp.registerTool("set_keyframe",
            {
                description: "Record a keyframe for an element at a given frame (uses current frame if omitted). Saves the element's current transform and alpha.",
                inputSchema: {
                    name: z.string().describe("Element name"),
                    frame: z.number().int().min(0).optional().describe("Frame number (current frame if omitted)"),
                },
            },
            async (p) => toContent(await this.call("set_keyframe", p))
        );

        mcp.registerTool("delete_keyframe",
            {
                description: "Delete the keyframe at a specific frame for an element.",
                inputSchema: { name: z.string(), frame: z.number().int().min(0) },
            },
            async (p) => toContent(await this.call("delete_keyframe", p))
        );

        mcp.registerTool("list_keyframes",
            {
                description: "List all keyframes for an element.",
                inputSchema: { name: z.string() },
            },
            async (p) => toContent(await this.call("list_keyframes", p))
        );

        mcp.registerTool("set_fps",
            {
                description: "Set the animation frame rate.",
                inputSchema: { fps: z.number().min(1).max(120) },
            },
            async (p) => toContent(await this.call("set_fps", p))
        );

        mcp.registerTool("add_frame",
            {
                description: "Insert an empty frame at the given position, shifting later keyframes forward. Applies to all elements if name omitted.",
                inputSchema: { frame: z.number().int().min(0).describe("Frame position to insert at"), name: z.string().optional().describe("Element name to target (omit to apply to all)") },
            },
            async (p) => toContent(await this.call("add_frame", p))
        );

        mcp.registerTool("remove_frame",
            {
                description: "Remove the frame at the given position, shifting later keyframes back. Cannot remove frame 0. Applies to all elements if name omitted.",
                inputSchema: { frame: z.number().int().min(1).describe("Frame position to remove (must be ≥ 1)"), name: z.string().optional().describe("Element name to target (omit to apply to all)") },
            },
            async (p) => toContent(await this.call("remove_frame", p))
        );

        mcp.registerTool("set_easing",
            {
                description: "Set the easing for the keyframe segment containing the given frame. Values: none (hold), linear, easeIn, easeOut, easeInOut.",
                inputSchema: { name: z.string().describe("Element name"), frame: z.number().int().min(0).describe("Any frame within the keyframe segment (the tool finds the preceding keyframe)"), easing: z.enum(["none", "linear", "easeIn", "easeOut", "easeInOut"]) },
            },
            async (p) => toContent(await this.call("set_easing", p))
        );

        mcp.registerTool("add_cue_point",
            {
                description: "Add a named cue point (event marker) at a frame.",
                inputSchema: { frame: z.number().int().min(0), label: z.string() },
            },
            async (p) => toContent(await this.call("add_cue_point", p))
        );

        mcp.registerTool("delete_cue_point",
            {
                description: "Remove the cue point at a frame.",
                inputSchema: { frame: z.number().int().min(0) },
            },
            async (p) => toContent(await this.call("delete_cue_point", p))
        );

        mcp.registerTool("list_cue_points",
            { description: "List all cue points in the current animation.", inputSchema: {} },
            async () => toContent(await this.call("list_cue_points", {}))
        );

        // ── Bone / IK ─────────────────────────────────────────────────────────

        mcp.registerTool("get_bone_tree",
            { description: "Return the full bone hierarchy with parent/child relationships, positions, and constraints.", inputSchema: {} },
            async () => toContent(await this.call("get_bone_tree", {}))
        );

        mcp.registerTool("set_parent_bone",
            {
                description: "Assign or change the parent bone of an element. Use 'none' to detach.",
                inputSchema: {
                    childName: z.string(),
                    parentName: z.string().describe("Parent bone name, or 'none' to detach"),
                },
            },
            async (p) => toContent(await this.call("set_parent_bone", p))
        );

        mcp.registerTool("set_bone_constraint",
            {
                description: "Set the min/max rotation constraints on a joint (radians, relative to parent bone rotation).",
                inputSchema: {
                    boneName: z.string(),
                    minAngle: z.number().describe("Min angle in radians e.g. -1.57 for -90°"),
                    maxAngle: z.number().describe("Max angle in radians e.g.  1.57 for +90°"),
                },
            },
            async (p) => toContent(await this.call("set_bone_constraint", p))
        );

        // ── Save / Undo / Misc ────────────────────────────────────────────────

        mcp.registerTool("undo",
            { description: "Undo the last action.", inputSchema: {} },
            async () => toContent(await this.call("undo", {}))
        );

        mcp.registerTool("redo",
            { description: "Redo the last undone action. Covers transforms, deletes and pastes; other changes may not redo.", inputSchema: {} },
            async () => toContent(await this.call("redo", {}))
        );

        mcp.registerTool("save_scene",
            {
                description: "Save the current scene to disk and wait until it is written. Images are copied into an images folder beside it, so the folder is self-contained. Returns the file path and the objects removed/added since the last save (the change list the editor would otherwise show in a confirmation window). A scene that has never been saved needs a path.",
                inputSchema: {
                    path: z.string().optional().describe("Folder to save into (placements.json is written there; a .json path uses its folder). Required for a scene with no file yet; otherwise saves to a new location."),
                },
            },
            async ({ path }: { path?: string }) => {
                if (McpSaveTracker.active) return toContent({ ok: false, error: "A save is already in progress." });
                let target: string | null = null;
                if (path) {
                    let dir = nodePath.resolve(path);
                    if (dir.toLowerCase().endsWith(".json")) dir = nodePath.dirname(dir);
                    fs.mkdirSync(dir, { recursive: true });
                    target = nodePath.join(dir, "placements.json");
                }
                const outcome = McpSaveTracker.begin(target, 120_000);
                const started = await this.call("save_scene", {});
                if (!started.ok) {
                    McpSaveTracker.finish(started);
                    return toContent(started);
                }
                const o = await outcome;
                return toContent(o.ok ? { ok: true, data: { path: o.path, changes: o.changes } } : { ok: false, error: o.error });
            }
        );

        mcp.registerTool("imprint_orientation",
            {
                description: "Copy the current orientation's transforms to the other orientation for the named elements — else the selection, else all top-level elements. Call after finishing one orientation to seed a baseline for the other.",
                inputSchema: { names: z.array(z.string()).optional().describe("Elements to imprint, e.g. a button's states from inside it") },
            },
            async (p) => toContent(await this.call("imprint_orientation", p))
        );

        mcp.registerTool("new_scene",
            { description: "Create a new empty scene (opens a new canvas tab).", inputSchema: {} },
            async () => {
                if (!this.win) return toContent({ ok: false, error: "App not open" });
                const ready = this.waitForSceneTab();
                this.win.webContents.send("data-from-main", { message: "newCanvas", fileName: "New Scene" });
                if (!(await ready)) return toContent({ ok: false, error: "The new scene tab did not finish loading in time" });
                return toContent({ ok: true });
            }
        );

        mcp.registerTool("load_scene",
            {
                description: "Open a scene file by its full path.",
                inputSchema: { path: z.string().describe("Absolute path to the scene file") },
            },
            async ({ path: filePath }: { path: string }) => {
                if (!this.win) return toContent({ ok: false, error: "App not open" });
                try {
                    const win = this.win;
                    const ready = this.waitForSceneTab();
                    let sent = false;
                    // Calls back synchronously; on an invalid file it shows its own dialog and doesn't
                    FileUtils.loadScene(filePath, win, (data: any) => {
                        data.scenePath = filePath;
                        win.webContents.send("data-from-main", {
                            message: "sceneLoaded",
                            payload: data,
                            fileName: filePath.split("/").pop() ?? filePath,
                        });
                        sent = true;
                    });
                    if (!sent) return toContent({ ok: false, error: "Not a valid zStudio scene file" });
                    if (!(await ready)) return toContent({ ok: false, error: "The scene tab did not finish loading in time" });
                    return toContent({ ok: true });
                } catch (e: any) {
                    return toContent({ ok: false, error: e?.message ?? String(e) });
                }
            }
        );

        mcp.registerTool("set_stage_color",
            {
                description: "Change the canvas background color.",
                inputSchema: { color: z.number().describe("Color as integer e.g. 0 for black, 16777215 for white") },
            },
            async (p) => toContent(await this.call("set_stage_color", p))
        );

        mcp.registerTool("set_resolution",
            {
                description: "Change the canvas resolution.",
                inputSchema: { width: z.number().int().min(1), height: z.number().int().min(1) },
            },
            async (p) => toContent(await this.call("set_resolution", p))
        );

        mcp.registerTool("rotate_orientation",
            {
                description: "Toggle between landscape and portrait by swapping canvas width and height.",
                inputSchema: {},
            },
            async (p) => toContent(await this.call("rotate_orientation", p))
        );

        mcp.registerTool("get_orientation",
            {
                description: "Return current orientation (portrait/landscape) and canvas width/height.",
                inputSchema: {},
            },
            async () => toContent(await this.call("get_orientation", {}))
        );

        mcp.registerTool("get_context",
            {
                description: "Return current container context, hierarchy path, and selected elements.",
                inputSchema: {},
            },
            async () => toContent(await this.call("get_context", {}))
        );

        mcp.registerTool("focus_on_stage",
            {
                description: "Fit the stage into view (zoom to fit the canvas).",
                inputSchema: {},
            },
            async (p) => toContent(await this.call("focus_on_stage", p))
        );

        mcp.registerTool("focus_on_item",
            {
                description: "Zoom the viewport to focus on a specific element.",
                inputSchema: { name: z.string().describe("Name of the element to focus on") },
            },
            async (p) => toContent(await this.call("focus_on_item", p))
        );

        mcp.registerTool("generate_from_prompt",
            {
                description: "Generate a full scene from a plain-English description using AI (replaces current scene).",
                inputSchema: {
                    prompt: z.string().describe("Plain-English description of the scene"),
                    apiKey: z.string().optional().describe("OpenAI API key (uses stored key if omitted)"),
                },
            },
            async (p) => toContent(await this.call("generate_from_prompt", p))
        );

        // ── Asset import ──────────────────────────────────────────────────────

        mcp.registerTool("import_image",
            {
                description: "Import an image from disk as a child of the current context and wait for it. Returns its name, templateName and path.",
                inputSchema: {
                    path: z.string().describe("Absolute path to the image (.png, .jpg, .gif, .webp)"),
                    ...IMPORT_OPTIONS,
                },
            },
            async (p) => toContent(await this.call("import_image", p, IMPORT_TIMEOUT))
        );

        mcp.registerTool("import_spine",
            {
                description: "Import a Spine animation (or a Photoshop-to-Spine export) from a folder as a child of the current context and wait for it. Returns its name, templateName, path, animations and skins. name/templateName/x/y apply to Spine only.",
                inputSchema: {
                    folderPath: z.string().describe("Absolute path to the Spine or Photoshop export folder"),
                    ...IMPORT_OPTIONS,
                },
            },
            async ({ folderPath, ...opts }: { folderPath: string } & ImportOptions) => {
                if (!this.win) return toContent({ ok: false, error: "App not open" });

                const spineCheck = FileUtils.checkIfSpineDirectory(folderPath);
                if (spineCheck.data) {
                    return toContent(await this.call("import_spine", { spineData: spineCheck.data, ...opts }, IMPORT_TIMEOUT));
                }

                const photoshopCheck = FileUtils.checkIfPhotoshopDirectory(folderPath);
                if (photoshopCheck.data) {
                    const converted = PhotoshopToZStudioConverter.convert(photoshopCheck.data);
                    FileUtils.makeImagePathsAbsolute(converted, photoshopCheck.data.portraitJsonPath);
                    this.win.webContents.send("data-from-main", { message: "pasteAssetsToClipboard", payload: converted });
                    return toContent({ ok: true, data: { type: "photoshop" } });
                }

                return toContent({ ok: false, error: spineCheck.result });
            }
        );

        mcp.registerTool("import_particle",
            {
                description: "Import a Pixi particle emitter from a folder (must contain a particle .json and .png files) as a child of the current context and wait for it. Returns its name, templateName and path.",
                inputSchema: {
                    folderPath: z.string().describe("Absolute path to the particle folder"),
                    ...IMPORT_OPTIONS,
                },
            },
            async ({ folderPath, ...opts }: { folderPath: string } & ImportOptions) => {
                if (!this.win) return toContent({ ok: false, error: "App not open" });
                const particleData = FileUtils.checkIfParticleDirectory(folderPath);
                if (!particleData) return toContent({ ok: false, error: "Not a valid particle directory. Must contain a particle .json (with lifetime/frequency) and .png files." });
                return toContent(await this.call("import_particle", { particleData, ...opts }, IMPORT_TIMEOUT));
            }
        );

        // ── AI image generation (mirrors AiImageInspector.ts) ─────────────────

        mcp.registerTool("list_image_models",
            { description: "List image generation models: Leonardo cloud models (use credits; `credits` is the live price per image, plus `transparentBackgroundCredits` for a transparent background) and the user's local models (free, run on this computer; no transparent backgrounds).", inputSchema: {} },
            async () => {
                const prices = LicenseFeaturesManager.canUseAiGeneration() ? await AiManager.getAiPrices() : null;
                return toContent({
                    ok: true,
                    data: {
                        cloud: LicenseFeaturesManager.canUseAiGeneration()
                            ? LEONARDO_MODELS.map((m) => ({ id: m.id, name: m.name, transparent: m.supportsTransparency, credits: prices?.images[m.id] ?? null }))
                            : [],
                        transparentBackgroundCredits: prices?.transparentBackgroundCredits ?? null,
                        local: localModelsForRenderer().map((m) => ({ ...m, transparent: false, credits: 0 })),
                    },
                });
            }
        );

        mcp.registerTool("generate_image",
            {
                description: "Generate a new image using Leonardo AI and add it to the scene (text-to-image).",
                inputSchema: {
                    prompt: z.string().describe("Description of the image to generate"),
                    width: z.number().int().min(1).optional().default(1024),
                    height: z.number().int().min(1).optional().default(1024),
                    transparentBackground: z.boolean().optional().default(false),
                    modelId: z.string().optional().describe("Model id from list_image_models — a Leonardo model, or a local model (\"local:…\", free, runs on this computer). Uses the default if omitted."),
                },
            },
            async (p) => toContent(await this.call("generate_image", p))
        );

        mcp.registerTool("image_to_image",
            {
                description: "Generate a new image using existing images as style reference (image-to-image) via Leonardo AI.",
                inputSchema: {
                    sourceImagePaths: z.array(z.string()).describe("Absolute paths to source images to use as reference"),
                    prompt: z.string().describe("Style or theme description"),
                    initStrength: z.number().min(0.1).max(0.9).optional().default(0.35).describe("0.1 = closely follow source, 0.9 = follow prompt more"),
                    transparentBackground: z.boolean().optional().default(false),
                    modelId: z.string().optional().describe("Model id from list_image_models — a Leonardo model, or a local model (\"local:…\", free, runs on this computer). Uses the default if omitted."),
                },
            },
            async (p) => toContent(await this.call("image_to_image", p))
        );

        mcp.registerTool("reskin_images",
            {
                description: "Restyle existing images using a text prompt via Leonardo AI — original files are replaced in-place.",
                inputSchema: {
                    imagePaths: z.array(z.string()).describe("Absolute paths to the image files to reskin"),
                    prompt: z.string().describe("New style or theme description"),
                    initStrength: z.number().min(0.1).max(0.9).optional().default(0.35).describe("0.1 = keep source structure, 0.9 = fully reimagine"),
                    transparentBackground: z.boolean().optional().default(false),
                    modelId: z.string().optional().describe("Model id from list_image_models — a Leonardo model, or a local model (\"local:…\", free, runs on this computer). Uses the default if omitted."),
                },
            },
            async (p) => toContent(await this.call("reskin_images", p))
        );

        // ── Spine control ─────────────────────────────────────────────────────

        mcp.registerTool("set_spine_animation",
            {
                description: "Set the current animation on a Spine element.",
                inputSchema: {
                    name: z.string().describe("Element name (container or spine asset)"),
                    animation: z.string().describe("Animation name (get_spine_info lists them)"),
                    loop: z.boolean().optional().default(true),
                },
            },
            async (p) => toContent(await this.call("set_spine_animation", p))
        );

        mcp.registerTool("set_spine_skin",
            {
                description: "Set the active skin on a Spine element.",
                inputSchema: {
                    name: z.string().describe("Element name"),
                    skin: z.string().describe("Skin name"),
                },
            },
            async (p) => toContent(await this.call("set_spine_skin", p))
        );

        mcp.registerTool("get_spine_info",
            {
                description: "Get a Spine element's current animation/skin, its play-on-start settings, and the animations, skins and slots it has.",
                inputSchema: { name: z.string() },
            },
            async (p) => toContent(await this.call("get_spine_info", p))
        );

        // ── Spine play-on-start ───────────────────────────────────────────────

        mcp.registerTool("set_spine_play_on_start",
            {
                description: "Configure the play-on-start settings of a Spine element (whether it auto-plays on scene start, which animation, and whether it loops).",
                inputSchema: {
                    name: z.string().describe("Element name (container or spine asset)"),
                    playOnStart: z.boolean().optional().describe("Enable or disable play-on-start"),
                    animation: z.string().optional().describe("Animation name to play on start"),
                    loop: z.boolean().optional().describe("Whether the play-on-start animation loops"),
                },
            },
            async (p) => toContent(await this.call("set_spine_play_on_start", p))
        );

        // ── Skew ──────────────────────────────────────────────────────────────

        mcp.registerTool("set_skew",
            {
                description: "Set the skew (shear) of an element along both axes.",
                inputSchema: {
                    name: z.string(),
                    skewX: z.number().describe("Skew on the X axis in radians"),
                    skewY: z.number().describe("Skew on the Y axis in radians"),
                },
            },
            async (p) => toContent(await this.call("set_skew", p))
        );

        // ── Element flags ─────────────────────────────────────────────────────

        mcp.registerTool("set_element_flags",
            {
                description: "Set flags: guide (exported but skipped at runtime, clone-only), editorOnly (stripped from export), locked (unselectable), playOnStart, looping, usedInCode.",
                inputSchema: {
                    name: z.string(),
                    guide: z.boolean().optional().describe("Exported but skipped at runtime — only reachable via ZContainer.clone(). Use for dynamically-spawned assets."),
                    editorOnly: z.boolean().optional().describe("Stripped from export entirely — runtime never sees it. Use only for editor-only helpers, never for assets the game needs."),
                    locked: z.boolean().optional().describe("Prevent selection in the editor"),
                    playOnStart: z.boolean().optional().describe("Auto-play the element's animation on scene start"),
                    looping: z.boolean().optional().describe("Loop the element's animation"),
                    usedInCode: z.boolean().optional().describe("Whether game code references this container (default true); false excludes it from scene validation"),
                },
            },
            async (p) => toContent(await this.call("set_element_flags", p))
        );

        // ── Template rename ───────────────────────────────────────────────────

        mcp.registerTool("rename_template",
            {
                description: "Rename a template (symbol/prefab). The new name must be unique and not already exist.",
                inputSchema: {
                    oldName: z.string().describe("Current template name"),
                    newName: z.string().describe("New template name"),
                },
            },
            async (p) => toContent(await this.call("rename_template", p))
        );

        // ── Filters ───────────────────────────────────────────────────────────

        mcp.registerTool("set_drop_shadow",
            {
                description: "Add, update, or remove a drop-shadow filter on an element.",
                inputSchema: {
                    name: z.string(),
                    enabled: z.boolean().optional().describe("Pass false to remove the filter"),
                    alpha: z.number().min(0).max(1).optional().describe("Shadow opacity"),
                    color: z.number().optional().describe("Shadow color as integer e.g. 0 for black"),
                    angle: z.number().min(0).max(360).optional().describe("Shadow angle in degrees"),
                    blur: z.number().min(0).optional().describe("Shadow blur amount"),
                    distance: z.number().min(0).optional().describe("Shadow distance from element"),
                },
            },
            async (p) => toContent(await this.call("set_drop_shadow", p))
        );

        mcp.registerTool("set_blur_filter",
            {
                description: "Add, update, or remove a blur filter on an element.",
                inputSchema: {
                    name: z.string(),
                    enabled: z.boolean().optional().describe("Pass false to remove the filter"),
                    blur: z.number().min(0).max(100).optional().describe("Blur strength (0–100)"),
                },
            },
            async (p) => toContent(await this.call("set_blur_filter", p))
        );

        mcp.registerTool("set_color_matrix_filter",
            {
                description: "Add, update, or remove a color-matrix filter on an element. Supports saturation adjustment.",
                inputSchema: {
                    name: z.string(),
                    enabled: z.boolean().optional().describe("Pass false to remove the filter"),
                    saturation: z.number().min(0).max(2).optional().describe("Saturation level: 0 = grayscale, 1 = normal, 2 = vivid"),
                },
            },
            async (p) => toContent(await this.call("set_color_matrix_filter", p))
        );

        // ── Mask ─────────────────────────────────────────────────────────────

        mcp.registerTool("set_mask",
            {
                description: "Apply a mask to an element using a sibling element, or remove the current mask.",
                inputSchema: {
                    name: z.string().describe("Element to mask"),
                    maskName: z.string().optional().describe("Name of the sibling to use as mask; omit or 'none' to remove the mask"),
                },
            },
            async (p) => toContent(await this.call("set_mask", p))
        );

        mcp.registerTool("set_container_type",
            {
                description: "Set container type. btn needs upState/downState/overState/disabledState; toggle: onState/offState; slider: Handle/Track; scrollBar: beed/scrollBar/scrollContent; fullScreen: fills screen; animation: enables timeline.",
                inputSchema: {
                    name: z.string().describe("Name of the container element"),
                    type: z.enum(["btn", "asset", "state", "toggle", "none", "slider", "scrollBar", "fullScreen", "animation"]).describe("The asset type to assign"),
                },
            },
            async (p) => toContent(await this.call("set_container_type", p))
        );

        mcp.registerTool("set_nine_slice",
            {
                description: "Convert an image to nine-slice mode and set insets (left/top/right/bottom in source pixels) and display size.",
                inputSchema: {
                    name:   z.string().describe("Name of the sprite element to convert"),
                    left:   z.number().optional().describe("Left slice inset in source-texture pixels"),
                    top:    z.number().optional().describe("Top slice inset in source-texture pixels"),
                    right:  z.number().optional().describe("Right slice inset in source-texture pixels"),
                    bottom: z.number().optional().describe("Bottom slice inset in source-texture pixels"),
                    width:  z.number().optional().describe("Rendered width in scene units"),
                    height: z.number().optional().describe("Rendered height in scene units"),
                },
            },
            async (p) => toContent(await this.call("set_nine_slice", p))
        );

        mcp.registerTool("test_scene",
            {
                description: "Export scene to ~/Documents/zStudioTest/ and open a preview window.",
                inputSchema: {},
            },
            async (p) => toContent(await this.call("test_scene", p))
        );

        mcp.registerTool("get_zstudio_docs",
            {
                description: "Load zStudio how-to skills, including the user's own skill libraries (their project conventions — these take priority). Call with no arguments for the index, then load only the 1-3 skills the current step needs.",
                inputSchema: {
                    skills: z.array(z.string()).optional().describe("Skill names from the index, e.g. [\"orientation\", \"containers\"]. Omit for the index."),
                    section: z.string().optional().describe("Deprecated single-name form of `skills`."),
                },
            },
            async (p: any) => {
                // Docs go back as plain markdown — JSON-wrapping would escape every newline and quote.
                const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
                const names: string[] = p?.skills?.length ? p.skills : p?.section ? [p.section] : [];
                const cleaned = names.map((n) => n.toLowerCase().trim()).filter((n) => n && n !== "index");
                if (!cleaned.length) return text(getSkillIndex());
                if (cleaned.includes("all")) return text(getAllSkills());
                return text(getSkills(cleaned).text);
            }
        );

        // ── Skill libraries (Help → AI Skill Libraries…) ──────────────────────

        mcp.registerTool("list_skill_libraries",
            { description: "List the user's connected skill libraries: path, skill names, warnings, and saved paths that are currently missing.", inputSchema: {} },
            async () => {
                const libraries = SkillLibrariesWindow.listForDialog();
                const connected = new Set(libraries.map((l) => l.path));
                return toContent({ ok: true, data: { libraries, missing: getLibraryPaths().filter((p) => !connected.has(p)) } });
            }
        );

        mcp.registerTool("add_skill_library",
            {
                description: "Connect a folder of .md skills, or one .md file, as a skill library. Its skills then appear in get_zstudio_docs for every AI session.",
                inputSchema: { path: z.string().describe("Absolute path to a folder or .md file") },
            },
            async ({ path: libPath }: { path: string }) => {
                const error = addLibrary(libPath);
                if (error) return toContent({ ok: false, error });
                SkillLibrariesWindow.refresh();
                const lib = SkillLibrariesWindow.listForDialog().find((l) => l.path === nodePath.resolve(libPath));
                return toContent({ ok: true, data: { name: lib?.name, skills: lib?.skills.map((s) => s.name) ?? [], warnings: lib?.warnings ?? [] } });
            }
        );

        mcp.registerTool("remove_skill_library",
            {
                description: "Disconnect a skill library (its files are not touched).",
                inputSchema: { path: z.string().describe("Path as shown by list_skill_libraries") },
            },
            async ({ path: libPath }: { path: string }) => {
                const abs = nodePath.resolve(libPath);
                if (!getLibraryPaths().includes(abs)) return toContent({ ok: false, error: `Not a connected library: ${abs}` });
                removeLibrary(abs);
                SkillLibrariesWindow.refresh();
                return toContent({ ok: true });
            }
        );

        // ── Align / Distribute ────────────────────────────────────────────────

        mcp.registerTool("align_elements",
            {
                description: "Align elements by edge or axis (left, center-x, right, top, center-y, bottom). Omit names to use current selection.",
                inputSchema: {
                    alignment: z.enum(["left", "center-x", "right", "top", "center-y", "bottom"]).describe("Which edge or axis to align to"),
                    names: z.array(z.string()).optional().describe("Element names to align. If omitted, uses the current editor selection."),
                },
            },
            async (p) => toContent(await this.call("align_elements", p))
        );

        mcp.registerTool("distribute_elements",
            {
                description: "Evenly space elements along horizontal or vertical axis. Requires ≥3 elements. Omit names to use current selection.",
                inputSchema: {
                    axis: z.enum(["horizontal", "vertical"]).describe("'horizontal' = even spacing in X; 'vertical' = even spacing in Y"),
                    names: z.array(z.string()).optional().describe("Element names to distribute. If omitted, uses the current editor selection."),
                },
            },
            async (p) => toContent(await this.call("distribute_elements", p))
        );

        // ── Text operations ───────────────────────────────────────────────────

        mcp.registerTool("set_text_fill",
            {
                description: "Set text fill. type='solid': pass color as integer. type='gradient': pass gradientColors as [{color, percentage}] stops.",
                inputSchema: {
                    name: z.string().describe("Name of the text element"),
                    type: z.enum(["solid", "gradient"]).describe("'solid' for flat color, 'gradient' for gradient fill"),
                    color: z.number().optional().describe("Hex integer color for solid fill (e.g. 0xff0000)"),
                    gradientColors: z.array(z.object({
                        color: z.number().describe("Hex integer color of this gradient stop"),
                        percentage: z.number().describe("Position of this stop (0–100)"),
                    })).optional().describe("Gradient color stops for gradient fill"),
                },
            },
            async (p) => toContent(await this.call("set_text_fill", p))
        );

        mcp.registerTool("set_text_stroke",
            {
                description: "Set the stroke (outline) color and/or thickness of a text element. Mirrors the Stroke controls in the Text section of the Properties panel.",
                inputSchema: {
                    name: z.string().describe("Name of the text element"),
                    color: z.number().optional().describe("Hex integer stroke color (e.g. 0x000000)"),
                    thickness: z.number().optional().describe("Stroke thickness in pixels"),
                },
            },
            async (p) => toContent(await this.call("set_text_stroke", p))
        );

        mcp.registerTool("set_text_word_wrap",
            {
                description: "Enable or disable word wrap on a text element and optionally set its wrap width and break-words behaviour. Mirrors the Word Wrap controls in the Text section of the Properties panel.",
                inputSchema: {
                    name: z.string().describe("Name of the text element"),
                    enabled: z.boolean().optional().describe("Enable word wrap"),
                    width: z.number().optional().describe("Wrap width in pixels"),
                    breakWords: z.boolean().optional().describe("Break long words that exceed the wrap width"),
                },
            },
            async (p) => toContent(await this.call("set_text_word_wrap", p))
        );

        mcp.registerTool("set_text_drop_shadow",
            {
                description: "Set drop-shadow properties on a text element. Mirrors the Drop Shadow section of the Properties panel. All parameters are optional — only supplied fields are changed.",
                inputSchema: {
                    name: z.string().describe("Name of the text element"),
                    enabled: z.boolean().optional().describe("Enable or disable the drop shadow"),
                    alpha: z.number().optional().describe("Shadow opacity (0–1)"),
                    color: z.number().optional().describe("Shadow color as hex integer (e.g. 0x000000)"),
                    angle: z.number().optional().describe("Shadow angle in radians"),
                    blur: z.number().optional().describe("Shadow blur radius"),
                    distance: z.number().optional().describe("Shadow distance in pixels"),
                },
            },
            async (p) => toContent(await this.call("set_text_drop_shadow", p))
        );

        mcp.registerTool("load_text_font_json",
            {
                description: "Load a PixiJS bitmap-font JSON file onto a text element, replacing its current font style. Equivalent to picking a font JSON file in the Text section of the Properties panel.",
                inputSchema: {
                    name: z.string().describe("Name of the text element"),
                    path: z.string().describe("Absolute file-system path to the bitmap-font JSON file"),
                },
            },
            async (p) => toContent(await this.call("load_text_font_json", p))
        );

        // ── Sprite operations ─────────────────────────────────────────────────

        mcp.registerTool("replace_image",
            {
                description: "Replace the texture of a sprite element in-place. The element keeps its position, scale, rotation and other properties unless resetTransforms is set. Mirrors the image-replacement action in the Sprite section of the Properties panel. Returns the image's new name (it takes the new file's name), its art size, and the transforms inherited from before.",
                inputSchema: {
                    name: z.string().describe("Name of the sprite element to replace"),
                    path: z.string().describe("Absolute file-system path to the new image file"),
                    resetTransforms: z.boolean().optional().describe("Also clear the offset, scale, rotation and pivot of the image and its wrapper, in both orientations. Use when skinning a component whose transforms suit the old art"),
                },
            },
            async (p) => toContent(await this.call("replace_image", p))
        );

        mcp.registerTool("trim_image",
            {
                description: "Trim transparent pixels from the source image file of a sprite element. Updates the texture on disk and reloads it. Mirrors the Trim Transparency button in the Sprite section of the Properties panel.",
                inputSchema: {
                    name: z.string().describe("Name of the sprite element to trim"),
                },
            },
            async (p) => toContent(await this.call("trim_image", p))
        );

        mcp.registerTool("set_sprite_type",
            {
                description: "Change the rendering mode of a sprite element between normal ('img') and nine-slice ('9slice'). Nine-slice lets the texture scale without distorting its corners. Mirrors the type selector in the Sprite section of the Properties panel.",
                inputSchema: {
                    name: z.string().describe("Name of the sprite element"),
                    type: z.enum(["img", "9slice"]).describe("'img' for normal sprite, '9slice' for nine-slice rendering"),
                },
            },
            async (p) => toContent(await this.call("set_sprite_type", p))
        );
    }

    // ─── Lifecycle ────────────────────────────────────────────────────────────

    start(win: BrowserWindow) {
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
                res.on("close", () => this.sseSessions.delete(transport.sessionId));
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
                    transport.onclose = () => this.sessions.delete(sid);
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

export function handleMcpReply(_event: any, { callId, result }: { callId: string; result: any }) {
    const resolver = pendingCalls.get(callId);
    if (resolver) {
        pendingCalls.delete(callId);
        resolver(result);
    }
}
