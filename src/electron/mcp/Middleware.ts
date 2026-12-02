import { Analytics } from "../Analytics";
import { McpActivity, noticesBlock } from "../UserNotices";
import { toolCallExtra } from "./Progress";
import { ActionTool, CoreTool, ToolName } from "./ToolNames";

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

// Tools that load assets: their load errors arrive a moment after the call returns, so the
// result waits briefly to include them. Add any new tool that loads files or textures.
const SETTLE_TOOLS: ReadonlySet<string> = new Set<ToolName>([
    // scenes
    CoreTool.LOAD_SCENE, ActionTool.NEW_SCENE, ActionTool.RELOAD_FROM_DISK, ActionTool.PASTE_SCENE_CLIPBOARD,
    // instances of templates that hold assets
    CoreTool.INSTANTIATE_TEMPLATE, CoreTool.DUPLICATE_ELEMENT, CoreTool.DUPLICATE_TEMPLATE,
    // imports
    CoreTool.IMPORT_IMAGE, CoreTool.IMPORT_SPINE, ActionTool.IMPORT_PARTICLE, ActionTool.IMPORT_BITMAP_FONT, ActionTool.IMPORT_ANIMATED_SPRITE,
    // images
    CoreTool.GENERATE_IMAGE, CoreTool.IMAGE_TO_IMAGE, CoreTool.RESKIN_IMAGES, ActionTool.REPLACE_IMAGE,
    // spine
    ActionTool.SET_SPINE_ANIMATION, ActionTool.SET_SPINE_SKIN, ActionTool.SET_SPINE_PLAY_ON_START,
]);
export const NOTICE_SETTLE_MS = 600;

/** Adds the messages zStudio would have shown as popups to a tool result. */
export function appendNotices(result: any): any {
    if (!result || !Array.isArray(result.content)) return result;
    const block = noticesBlock();
    return block ? { ...result, content: [...result.content, block] } : result;
}

/** While a tool runs (and shortly after), popups are queued for the AI instead of shown. */
function withNotices<A extends any[]>(tool: string, handler: (...args: A) => any) {
    return async (...args: A) => {
        McpActivity.begin();
        try {
            const result = await handler(...args);
            if (SETTLE_TOOLS.has(tool)) await new Promise((r) => setTimeout(r, NOTICE_SETTLE_MS));
            return appendNotices(result);
        } finally {
            McpActivity.end();
        }
    };
}

/**
 * Wraps a tool handler the way every tool (core or action) runs: usage tracking, popup
 * notices, and the request `extra` made available to host.call() for progress heartbeats.
 */
export function wrapToolHandler(name: string, handler: (...args: any[]) => any) {
    // The SDK passes (args, extra), or just (extra) for tools without a schema
    return withUsageTracking(name, withNotices(name, (...args: any[]) => toolCallExtra.run(args[args.length - 1], () => handler(...args))));
}
