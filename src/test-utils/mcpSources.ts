// Source scans of the MCP server's tool modules, for tests that check what the tools
// send to the renderer. Names are resolved through the consts in mcp/ToolNames.
import * as fs from "fs";
import * as path from "path";
import { ActionTool, CoreTool, RendererRequest } from "../electron/mcp/ToolNames";

const ELECTRON_DIR = path.join(__dirname, "../electron");
const GROUPS: Record<string, Record<string, string>> = { CoreTool, ActionTool, RendererRequest };

const listTs = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) return listTs(p);
        return e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [p] : [];
    });

/** McpServer.ts and every module under mcp/, concatenated. */
export function mcpSources(): string {
    const files = [path.join(ELECTRON_DIR, "McpServer.ts"), ...listTs(path.join(ELECTRON_DIR, "mcp"))];
    return files.map((f) => fs.readFileSync(f, "utf-8")).join("\n");
}

/** `CoreTool.SET_SIZE` → "set_size" (throws on an unknown reference). */
export function resolveName(group: string, key: string): string {
    const name = GROUPS[group]?.[key];
    if (!name) throw new Error(`Unknown tool name reference ${group}.${key}`);
    return name;
}

/** Names in calls like `host.call(CoreTool.X …)` / `relay(host, ActionTool.Y …)` / `ipcCall(this.win, CoreTool.Z …)`. */
export function namesIn(src: string, call: RegExp): string[] {
    return [...src.matchAll(call)].map((m) => resolveName(m[1], m[2]));
}

const REF = String.raw`(CoreTool|ActionTool|RendererRequest)\.([A-Z_]+)`;

/** Every request the tool modules send to the scene renderer (McpRenderer). */
export function rendererRequests(): Set<string> {
    const src = mcpSources();
    const explicit = namesIn(src, new RegExp(String.raw`(?:host\.call\(|relay\(host, |ipcCall\(this\.win, )${REF}`, "g"));
    // A registration without a handler relays its arguments under the tool's own name.
    // Registrations are top-level statements in their module's function (4-space indent),
    // so one runs from `tool(`/`action(` to the first line that is exactly `    );`.
    const relayed = [...src.matchAll(new RegExp(String.raw`^    (?:tool|action)\(${REF},([\s\S]*?)\n    \);`, "gm"))]
        .filter((m) => !/=>|relay\(/.test(m[3]))
        .map((m) => resolveName(m[1], m[2]));
    return new Set([...explicit, ...relayed]);
}
