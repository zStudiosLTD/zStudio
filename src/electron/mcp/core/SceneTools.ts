import * as nodePath from "path";
import * as fs from "fs";
import { z } from "zod";
import { FileUtils } from "../../FileUtils";
import { McpSaveTracker } from "../../McpSaveTracker";
import { resolveSceneTab, sceneTabsOnly, tabSummary } from "../../SceneTabs";
import { appNotOpen, RegisterCore, toContent, ToolHost } from "../ToolHost";
import { CoreTool } from "../ToolNames";

/** Core: undo/redo, saving, opening and switching scenes, and the test preview. */
export function registerSceneTools(tool: RegisterCore, host: ToolHost) {

    tool(CoreTool.UNDO,
        { description: "Undo the last action.", inputSchema: {} }
    );

    tool(CoreTool.REDO,
        { description: "Redo the last undone action. Covers transforms, deletes and pastes; other changes may not redo.", inputSchema: {} }
    );

    tool(CoreTool.SAVE_SCENE,
        {
            description: "Save the scene and wait until it is written; images are copied beside it so the folder is self-contained. Returns the path and the objects removed/added since the last save.",
            inputSchema: {
                path: z.string().optional().describe("Folder to save into. Required for a scene with no file yet"),
                exportFormat: z.enum(["png", "webp"]).optional().default("png").describe("Image format; png unless the user asks for webp"),
                atlas: z.boolean().optional().default(false).describe("Pack images into a texture atlas, only if asked"),
            },
        },
        async ({ path, exportFormat, atlas }: { path?: string; exportFormat?: "png" | "webp"; atlas?: boolean }) => {
            if (McpSaveTracker.active) return toContent({ ok: false, error: "A save is already in progress." });
            let target: string | null = null;
            if (path) {
                let dir = nodePath.resolve(path);
                if (dir.toLowerCase().endsWith(".json")) dir = nodePath.dirname(dir);
                fs.mkdirSync(dir, { recursive: true });
                target = nodePath.join(dir, "placements.json");
            }
            const outcome = McpSaveTracker.begin(target, 120_000);
            const started = await host.call(CoreTool.SAVE_SCENE, { exportFormat, atlas });
            if (!started.ok) {
                McpSaveTracker.finish(started);
                return toContent(started);
            }
            const o = await outcome;
            return toContent(o.ok ? { ok: true, data: { path: o.path, changes: o.changes } } : { ok: false, error: o.error });
        }
    );

    tool(CoreTool.LOAD_SCENE,
        {
            description: "Open a scene file by its full path.",
            inputSchema: { path: z.string().describe("Absolute path to the scene file") },
        },
        async ({ path: filePath }: { path: string }) => {
            const win = host.win;
            if (!win) return appNotOpen();
            try {
                const ready = host.waitForSceneTab();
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
                await host.adoptActiveScene();
                return toContent({ ok: true });
            } catch (e: any) {
                return toContent({ ok: false, error: e?.message ?? String(e) });
            }
        }
    );

    tool(CoreTool.LIST_SCENES,
        {
            description: "List the open scene tabs (id, name, path, unsaved, active). Edits always go to the active one.",
            inputSchema: {},
        },
        async () => {
            const tabs = await host.hostTabs();
            if (!tabs) return toContent({ ok: false, error: "zStudio couldn't list its tabs" });
            const mine = host.currentSceneTab();
            return toContent({ ok: true, data: sceneTabsOnly(tabs).map((t) => ({ ...tabSummary(t), ...(t.id === mine ? { yours: true } : {}) })) });
        }
    );

    tool(CoreTool.SWITCH_SCENE,
        {
            description: "Bring an open scene tab to the front and work in it. To open a file that isn't open, use load_scene.",
            inputSchema: { scene: z.string().describe("Tab id from list_scenes, file path, or scene name") },
        },
        async ({ scene }: { scene: string }) => {
            if (!host.win) return appNotOpen();
            const tabs = await host.hostTabs();
            if (!tabs) return toContent({ ok: false, error: "zStudio couldn't list its tabs" });
            const found = resolveSceneTab(tabs, scene);
            if ("error" in found) return toContent({ ok: false, error: found.error });
            if (!found.tab.active) {
                const r = await host.showTab(found.tab.id).catch((e: any) => ({ ok: false, error: e?.message ?? String(e) }));
                if (!r?.ok) return toContent(r);
            }
            host.adoptScene(found.tab.id);
            return toContent({ ok: true, data: { scene: tabSummary({ ...found.tab, active: true }) } });
        }
    );

    tool(CoreTool.TEST_SCENE,
        {
            description: "Export scene to ~/Documents/zStudioTest/ and open a preview window.",
            inputSchema: {},
        }
    );
}
