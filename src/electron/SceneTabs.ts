/**
 * Which scene MCP edits land in.
 *
 * Every MCP call goes to the scene tab that is in front. If the user switches tabs
 * while an AI is working, its next edit would silently land in the other scene. The
 * guard remembers, per MCP session, the scene the AI was working in and refuses edits
 * once a different scene is in front, until the AI picks one with switch_scene.
 * Reads still go through, so the AI can look before it decides.
 *
 * Tab data comes from the tab host (index.html, TabHostRequest.LIST_TABS); this module only
 * decides, so it can be tested without Electron.
 */

import { ActionTool, CoreTool, RendererRequest } from "./mcp/ToolNames";

export interface SceneTab {
    /** Stable for the tab's lifetime (tab element ids are renumbered when a tab closes). */
    id: number;
    name: string;
    path: string | null;
    /** "scene" or "welcome" */
    type: string;
    unsaved: boolean;
    active: boolean;
}

/** Calls that don't change the scene: allowed whichever scene is in front. */
// Only requests that reach the renderer matter: the guard runs in host.call(). A new tool
// that only reads must be added here, or it is refused while another scene is in front.
const READ_ONLY_CALLS: ReadonlySet<string> = new Set<string>([
    // inspection
    CoreTool.GET_SCENE, CoreTool.LIST_ELEMENTS, CoreTool.GET_ELEMENT, CoreTool.GET_GLOBAL_POSITION,
    CoreTool.GET_CONTEXT, CoreTool.GET_ORIENTATION, CoreTool.LIST_TEMPLATES, CoreTool.LIST_KEYFRAMES,
    ActionTool.GET_SELECTION, ActionTool.GET_FRAME, ActionTool.GET_TIMELINE_INFO, ActionTool.LIST_CUE_POINTS,
    ActionTool.GET_BONE_TREE, ActionTool.GET_PARTICLE_SETTINGS, ActionTool.GET_SPINE_INFO,
    // images and measurements
    CoreTool.CAPTURE_SCENE, ActionTool.CHECK_ANIMATION, ActionTool.PREVIEW_ANIMATION,
    // viewport only
    ActionTool.FOCUS_ON_ITEM, ActionTool.FOCUS_ON_STAGE,
    // renderer requests made by tools
    RendererRequest.IMAGE_PATHS, RendererRequest.VALIDATION_TREE, RendererRequest.VALIDATION_ATTACHED,
]);

export function isReadOnlyCall(name: string): boolean {
    return READ_ONLY_CALLS.has(name);
}

export function isTabList(data: unknown): data is SceneTab[] {
    return Array.isArray(data) && data.every((t) => t && typeof t.id === "number" && typeof t.type === "string");
}

export const sceneTabsOnly = (tabs: SceneTab[]) => tabs.filter((t) => t.type === "scene");
export const activeScene = (tabs: SceneTab[]) => tabs.find((t) => t.active && t.type === "scene") ?? null;

/** What tools report about a tab. */
export function tabSummary(t: SceneTab) {
    return { id: t.id, name: t.name, path: t.path, unsaved: t.unsaved, active: t.active };
}

export function describeTab(t: SceneTab): string {
    return t.path ? `"${t.name}" (${t.path})` : `"${t.name}" (never saved)`;
}

const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;
const norm = (s: string) => s.trim().replace(/\*$/, "").toLowerCase();
const stripExt = (s: string) => s.replace(/\.[^.]+$/, "");

/** Finds a scene tab by id (as a number or digits), full path, file name or tab name. */
export function resolveSceneTab(tabs: SceneTab[], query: string | number): { tab: SceneTab } | { error: string } {
    const scenes = sceneTabsOnly(tabs);
    if (scenes.length === 0) return { error: "No scene is open. Use load_scene or new_scene." };
    const q = String(query).trim();
    const list = () => scenes.map((t) => `${t.id}: ${describeTab(t)}`).join("; ");
    if (/^\d+$/.test(q)) {
        const byId = scenes.find((t) => t.id === Number(q));
        if (byId) return { tab: byId };
    }
    const byPath = scenes.filter((t) => t.path && t.path === q);
    if (byPath.length === 1) return { tab: byPath[0] };
    const n = norm(q);
    const matches = scenes.filter((t) => {
        const names = [t.name, t.path ? baseName(t.path) : ""].filter(Boolean).map(norm);
        return names.some((x) => x === n || stripExt(x) === stripExt(n));
    });
    if (matches.length === 1) return { tab: matches[0] };
    if (matches.length > 1) return { error: `"${q}" matches ${matches.length} open scenes — use the id. Open scenes: ${list()}` };
    return { error: `No open scene matches "${q}". Open scenes: ${list()}. To open a file, use load_scene.` };
}

export type GuardResult = { ok: true } | { ok: false; code: "SCENE_CHANGED"; error: string; activeScene: ReturnType<typeof tabSummary>; previousScene: ReturnType<typeof tabSummary> | null };

export class SceneTabGuard {
    private last = new Map<string, number>();

    /**
     * Decide whether a call may go to the scene in front. The first call of a session
     * adopts whatever scene is in front.
     */
    check(session: string, tabs: SceneTab[], readOnly: boolean): GuardResult {
        const active = activeScene(tabs);
        if (!active) return { ok: true }; // the host answers "no scene open" itself
        const lastId = this.last.get(session);
        if (lastId === undefined) {
            this.last.set(session, active.id);
            return { ok: true };
        }
        if (lastId === active.id || readOnly) return { ok: true };
        const prev = sceneTabsOnly(tabs).find((t) => t.id === lastId) ?? null;
        const error = prev
            ? `Nothing was changed: the scene in front is now ${describeTab(active)}, not ${describeTab(prev)} that you were working in (the user switched tabs). ` +
              `If the user's request is about "${active.name}", call switch_scene("${active.id}") to continue there; otherwise switch_scene("${prev.id}") to go back. Ask if unsure.`
            : `Nothing was changed: the scene you were working in was closed, and ${describeTab(active)} is now in front. ` +
              `Check with the user before editing it; then call switch_scene("${active.id}") to continue there.`;
        return { ok: false, code: "SCENE_CHANGED", error, activeScene: tabSummary(active), previousScene: prev ? tabSummary(prev) : null };
    }

    /** The AI chose this scene (switch_scene, load_scene, new_scene). */
    adopt(session: string, tabId: number) {
        this.last.set(session, tabId);
    }

    forget(session: string) {
        this.last.delete(session);
    }

    current(session: string): number | undefined {
        return this.last.get(session);
    }
}
