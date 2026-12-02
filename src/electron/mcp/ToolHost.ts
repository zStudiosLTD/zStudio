import { BrowserWindow } from "electron";
import { z } from "zod";
import { SceneTab } from "../SceneTabs";
import { ActionToolName, CoreToolName } from "./ToolNames";

/** What tool modules may use from the McpServer, which implements it. */
export interface ToolHost {
    /** The editor window, or null before start(). */
    readonly win: BrowserWindow | null;
    /** Sends a request to the scene in front (guarded per session) and waits for its reply. */
    call(name: string, params: any, timeoutMs?: number): Promise<any>;
    /** Open tabs from the tab host, or null if it can't say. */
    hostTabs(): Promise<SceneTab[] | null>;
    /** Brings a tab to the front. */
    showTab(id: number): Promise<any>;
    /** Resolves true once a new scene tab is shown and listening, false on timeout. */
    waitForSceneTab(): Promise<boolean>;
    /** After load_scene/new_scene: this session now works in the scene in front. */
    adoptActiveScene(): Promise<void>;
    /** This session now works in the given tab. */
    adoptScene(tabId: number): void;
    /** The tab this session works in, if any. */
    currentSceneTab(): number | undefined;
    /** The user's components were added or removed: rebuild the Components menu. */
    userComponentsChanged(): void;
}

type Shape = Record<string, z.ZodType>;

export type ToolDef<S extends Shape> = { description: string; inputSchema: S };
export type ToolHandler<S extends Shape> = (args: z.output<z.ZodObject<S>>, extra: any) => any;

/**
 * Registers one tool. Typed by name, so a core module can't register an action and vice versa.
 * Without a handler the tool relays its (validated) arguments to the renderer under its own name.
 */
export type Register<N extends string> = <S extends Shape>(name: N, def: ToolDef<S>, handler?: ToolHandler<S>) => void;
export type RegisterCore = Register<CoreToolName>;
export type RegisterAction = Register<ActionToolName>;

export function toContent(data: any) {
    // Unindented: results are read by models, and indentation is only extra tokens
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
}

/** The only way an image reaches a client: from a tool the AI called by name to get one
 *  (capture_scene, preview_animation). Images are costly, so nothing else returns them. */
export function imageResult(r: any) {
    if (!r.ok) return toContent(r);
    const { base64, mimeType, ...info } = r.data;
    return { content: [{ type: "image" as const, data: base64, mimeType }, ...toContent({ ok: true, data: info }).content] };
}

export const appNotOpen = () => toContent({ ok: false, error: "App not open" });

/** A handler that sends the tool's arguments to the renderer unchanged, under the tool's name. */
export function relay(host: ToolHost, name: string, timeoutMs?: number) {
    return async (args: any) => toContent(await host.call(name, args ?? {}, timeoutMs));
}

// Optional naming/placement shared by the import tools, so an import needs no follow-up renames.
export const IMPORT_OPTIONS = {
    name: z.string().optional().describe("Instance name (auto-generated if omitted)"),
    templateName: z.string().optional().describe("Template name (auto-generated if omitted)"),
    x: z.number().optional(),
    y: z.number().optional(),
};
export type ImportOptions = { name?: string; templateName?: string; x?: number; y?: number };
// Imports wait for textures (and Spine atlases) to load, which can outlast the default IPC timeout.
export const IMPORT_TIMEOUT = 60_000;
// Character animation tools measure every frame.
export const ANIMATION_TIMEOUT = 30_000;
