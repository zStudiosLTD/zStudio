import * as nodePath from "path";
import * as fs from "fs";
import { z } from "zod";
import { FileUtils } from "../../FileUtils";
import { LicenseFeaturesManager } from "../../LicenseFeaturesManager";
import { ValidationUtils } from "../../ValidationUtils";
import { appNotOpen, IMPORT_TIMEOUT, RegisterAction, toContent, ToolHost } from "../ToolHost";
import { ActionTool, RendererRequest } from "../ToolNames";

/** Actions: new scene, stage setup, viewport and selection, cross-scene copy, scene validation. */
export function registerSceneActions(action: RegisterAction, host: ToolHost) {

    action(ActionTool.NEW_SCENE,
        { description: "Create a new empty scene (opens a new canvas tab).", inputSchema: {} },
        async () => {
            if (!host.win) return appNotOpen();
            const ready = host.waitForSceneTab();
            host.win.webContents.send("data-from-main", { message: "newCanvas", fileName: "New Scene" });
            if (!(await ready)) return toContent({ ok: false, error: "The new scene tab did not finish loading in time" });
            await host.adoptActiveScene();
            return toContent({ ok: true });
        }
    );

    action(ActionTool.SET_STAGE_COLOR,
        {
            description: "Change the canvas background color.",
            inputSchema: { color: z.number().describe("Color as integer e.g. 0 for black, 16777215 for white") },
        }
    );

    action(ActionTool.SET_RESOLUTION,
        {
            description: "Change the canvas resolution.",
            inputSchema: { width: z.number().int().min(1), height: z.number().int().min(1) },
        }
    );

    action(ActionTool.RELOAD_FROM_DISK,
        {
            description: "Re-read assets from disk after they changed outside zStudio (edited in Photoshop, re-exported from Spine, rewritten by a script) so the scene shows the new files. No sources: every image, Spine and particle in the scene. Returns counts per kind and any files that failed.",
            inputSchema: {
                sources: z.array(z.string()).optional().describe("Only these: absolute file paths and/or element names (everything inside them)"),
            },
        },
        async (p) => {
            const sources: string[] = p?.sources ?? [];
            const paths = sources.filter((s) => nodePath.isAbsolute(s));
            const elements = sources.filter((s) => !nodePath.isAbsolute(s));
            return toContent(await host.call(ActionTool.RELOAD_FROM_DISK, { paths, elements }, IMPORT_TIMEOUT));
        }
    );

    action(ActionTool.DELETE_TEMPLATE,
        {
            description: "Delete a template and ALL its instances from the scene. Cannot be undone.",
            inputSchema: { template: z.string().describe("Exact template name") },
        }
    );

    // ── Selection / viewport / guides ─────────────────────────────────────

    action(ActionTool.GET_SELECTION,
        { description: "Return the names of currently selected elements.", inputSchema: {} }
    );

    action(ActionTool.SELECT_ELEMENT,
        {
            description: "Select an element in the editor by name.",
            inputSchema: { name: z.string() },
        }
    );

    action(ActionTool.FOCUS_ON_STAGE,
        {
            description: "Fit the stage into view (zoom to fit the canvas).",
            inputSchema: {},
        }
    );

    action(ActionTool.FOCUS_ON_ITEM,
        {
            description: "Zoom the viewport to focus on a specific element.",
            inputSchema: { name: z.string().describe("Name of the element to focus on") },
        }
    );

    action(ActionTool.SET_GUIDES,
        {
            description: "Editor guide lines (Guides menu), at stage coordinates; not exported. Add guides, clear them, show/hide them, or toggle asset guides (outlines of every element).",
            inputSchema: {
                add: z.array(z.object({ direction: z.enum(["horizontal", "vertical"]), position: z.number() })).optional(),
                clear: z.boolean().optional().describe("Remove all guides first"),
                visible: z.boolean().optional(),
                assetGuides: z.boolean().optional(),
            },
        }
    );

    // ── Scene clipboard (Selection → Copy/Paste Asset between Scenes) ─────

    let sceneClipboard: string | null = null;
    const copyUnavailable = () => toContent({ ok: false, error: "Copying between scenes isn't available in this version of zStudio." });

    action(ActionTool.COPY_TO_SCENE_CLIPBOARD,
        {
            description: "Copy elements (with their templates and animations) to paste into another scene: Selection → Copy Asset between Scenes. Load or open the other scene, then paste_scene_clipboard.",
            inputSchema: { names: z.array(z.string()).min(1) },
        },
        async ({ names }: { names: string[] }) => {
            if (!LicenseFeaturesManager.hasFeature("copyBetweenScenes")) return copyUnavailable();
            const r = await host.call(ActionTool.COPY_TO_SCENE_CLIPBOARD, { names });
            if (!r?.ok) return toContent(r);
            sceneClipboard = r.data.json;
            FileUtils.copiedAssets = r.data.json; // the menu's Paste Asset between Scenes uses it too
            return toContent({ ok: true, data: { copied: names } });
        }
    );

    action(ActionTool.PASTE_SCENE_CLIPBOARD,
        {
            description: "Paste what copy_to_scene_clipboard (or the Copy Asset between Scenes menu) copied into the current context. Templates the scene already has are kept, not overwritten (listed in the result).",
            inputSchema: {},
        },
        async () => {
            if (!LicenseFeaturesManager.hasFeature("copyBetweenScenes")) return copyUnavailable();
            const json = sceneClipboard ?? FileUtils.copiedAssets;
            if (!json) return toContent({ ok: false, error: "Nothing has been copied. Call copy_to_scene_clipboard first." });
            return toContent(await host.call(ActionTool.PASTE_SCENE_CLIPBOARD, { sceneData: JSON.parse(json) }, IMPORT_TIMEOUT));
        }
    );

    // ── Scene validation (Attributes panel, nothing selected) ──────────────

    const savedSceneDir = async (): Promise<{ dir: string; tree: any } | { error: string }> => {
        const r = await host.call(RendererRequest.VALIDATION_TREE, {});
        if (!r?.ok) return { error: r?.error ?? "No scene is open." };
        if (!r.data.scenePath) return { error: "Save the scene first (save_scene with a path): validation.json lives next to the saved scene." };
        return { dir: nodePath.dirname(r.data.scenePath), tree: r.data.tree };
    };

    action(ActionTool.GENERATE_VALIDATION_FILE,
        {
            description: "Write validation.json next to the saved scene: a snapshot of every element marked 'used in code', for validate_scene to check against later (e.g. after a redesign).",
            inputSchema: {},
        },
        async () => {
            const ctx = await savedSceneDir();
            if ("error" in ctx) return toContent({ ok: false, error: ctx.error });
            const file = nodePath.join(ctx.dir, "validation.json");
            fs.writeFileSync(file, JSON.stringify(ctx.tree, null, 2), "utf8");
            await host.call(RendererRequest.VALIDATION_ATTACHED, {});
            return toContent({ ok: true, data: { path: file, topLevelElements: ctx.tree.length } });
        }
    );

    action(ActionTool.ATTACH_VALIDATION_FILE,
        {
            description: "Use an existing validation file (e.g. one the game's developers keep) for the saved scene: it is checked and copied next to the scene as validation.json.",
            inputSchema: {
                path: z.string().describe("Absolute path to the validation JSON"),
                replace: z.boolean().optional().describe("Replace a validation.json the scene already has. Ask the user first"),
            },
        },
        async ({ path, replace }: { path: string; replace?: boolean }) => {
            const ctx = await savedSceneDir();
            if ("error" in ctx) return toContent({ ok: false, error: ctx.error });
            let parsed: any = null;
            try { parsed = JSON.parse(fs.readFileSync(path, "utf8")); } catch { /* checked below */ }
            if (!ValidationUtils.isValidValidationFile(parsed)) return toContent({ ok: false, error: `${path} is not a zStudio validation file` });
            const file = nodePath.join(ctx.dir, "validation.json");
            if (fs.existsSync(file) && !replace) {
                return toContent({ ok: false, error: "The scene already has a validation.json. Ask the user, then call again with replace=true to overwrite it." });
            }
            fs.copyFileSync(path, file);
            await host.call(RendererRequest.VALIDATION_ATTACHED, {});
            return toContent({ ok: true, data: { path: file } });
        }
    );

    action(ActionTool.VALIDATE_SCENE,
        {
            description: "Check the scene against its validation.json (Run Validation): elements the game's code expects that are missing, renamed or changed type, missing Spine animations/skins, and new ones. matches=true means nothing the code relies on broke.",
            inputSchema: {},
        },
        async () => {
            const ctx = await savedSceneDir();
            if ("error" in ctx) return toContent({ ok: false, error: ctx.error });
            const file = nodePath.join(ctx.dir, "validation.json");
            if (!fs.existsSync(file)) return toContent({ ok: false, error: "No validation.json next to the saved scene. Create one with generate_validation_file or attach_validation_file." });
            const expected = JSON.parse(fs.readFileSync(file, "utf8"));
            const missing: string[] = [], extra: string[] = [], typeChanged: string[] = [], missingSpineData: string[] = [];
            ValidationUtils.compareValidationTrees(expected, ctx.tree, "", missing, extra, typeChanged, missingSpineData);
            const matches = !missing.length && !typeChanged.length && !missingSpineData.length;
            return toContent({ ok: true, data: { matches, missing, typeChanged, missingSpineData, newElements: extra } });
        }
    );
}
