import { notify } from "../UserNotices";
import { BrowserWindow } from "electron";
import { describeProgress, generateFromPanel, isLocalModelId, NO_CLOUD_MESSAGE, resolveImageModelId } from "../ai/LocalImageModels";
import { MessageData } from "../PostMessageTypes";
import { AuthManager } from "../auth/AuthManager";
import {
    app,
    clipboard,
    dialog,
    ipcMain,
    Menu,
    protocol,
    screen,
    session,
    shell,
    webContents
} from "electron";
import { AuthWindow } from "../auth/AuthWindow";
import { TopMenu } from "../TopMenu";
import { ParticleData, PhotoshopSceneData, SceneData, SpineData } from "../../Interfaces";
import { DebugUtils } from "../../DebugUtils";
import { FileUtils } from "../FileUtils";
import { AiManager } from "../ai/AiManager";
import { PhotoshopToZStudioConverter } from "../../renderer/utils/PhotoshopToZStudioConverter";
const fs = require("fs");
const fsp = require("fs").promises;
import * as path from "path";
import * as http from "http";
import * as os from "os";
import { PastFiles } from "../PastFiles";
import { PopupWindow } from "../PopupWindow";
import { FontRetriever } from "../FontRetriever";
import { ServerValidator } from "../ServerValidator";
import { LicenseFeaturesManager } from "../LicenseFeaturesManager";
import { ValidationUtils } from "../ValidationUtils";
import { McpSaveTracker } from "../McpSaveTracker";
import { Analytics } from "../Analytics";

export class SceneManagementHandler {
    static async handle(data: MessageData, win: BrowserWindow | null = null): Promise<void> {

        if (data.message === "webview-shown") {
            const webviewId = data.payload.id;
            const webviewType = data.payload.type;
            TopMenu.setCurrentWebviewType(webviewType, win!);
            DebugUtils.log("Webview shown with id:", webviewId, "and type:", webviewType);
            win!.webContents.send("data-from-main", {
                message: "setVersion",
                payload: app.getVersion(),
            });
        }
        if (data.message === "multiSelectPivotResets") {
            TopMenu.multiSelectPivotResets = data.payload.val;
            let m = TopMenu.getMenu(win!);
            const menu = Menu.buildFromTemplate(m);
            Menu.setApplicationMenu(menu);
        }
        if (data.message === "openImageReplaceDialog") {
            FileUtils.openFileDialog(win!, (file: string) => {
                const dataToSend: MessageData = { message: "imageReplacementSelected", payload: file };
                win?.webContents.send("data-from-main", dataToSend);
            }, [{ name: 'Images', extensions: ['jpg', 'png', 'gif', 'webp'] }]);
        }
        if (data.message === "openStyleSourceImageDialog") {
            FileUtils.openFileDialog(win!, (file: string) => {
                const dataToSend: MessageData = { message: "styleSourceImageSelected", payload: file };
                win?.webContents.send("data-from-main", dataToSend);
            }, [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }]);
        }
        if (data.message === "reskinSelection") {
            const { images, prompt, transparentBackground, initStrength } = data.payload as {
                images: string[]; prompt: string; modelId: string; transparentBackground: boolean; initStrength: number;
            };
            const modelId = resolveImageModelId(data.payload.modelId, LicenseFeaturesManager.canUseAiGeneration());
            if (modelId === null) {
                win!.webContents.send("data-from-main", { message: "reskinFailed", payload: { message: NO_CLOUD_MESSAGE } } as MessageData);
                return;
            }
            // ── Local model: same loop, run on the user's own model files ─────────
            if (isLocalModelId(modelId)) {
                (async () => {
                    try {
                        for (const originalPath of images) {
                            const newPath = await generateFromPanel(
                                modelId,
                                { prompt, sourceImagePath: originalPath, initStrength },
                                (p) => { if (win && !win.isDestroyed()) win.webContents.send("data-from-main", { message: "localImageProgress", payload: describeProgress(p) } as MessageData); }
                            );
                            win!.webContents.send("data-from-main", { message: "reskinImageReady", payload: { originalPath, newPath } } as MessageData);
                        }
                        win!.webContents.send("data-from-main", { message: "reskinComplete", payload: null } as MessageData);
                    } catch (err: any) {
                        win!.webContents.send("data-from-main", { message: "reskinFailed", payload: { message: err?.message ?? String(err) } } as MessageData);
                    }
                })();
                return;
            }
            let token = AuthManager.getToken();
            // ── Server-side generation (credit-based) ─────────────────────────────
            if (token) {
                (async () => {
                    try {
                        let lastCredits: number | undefined;
                        for (const originalPath of images) {
                            const result = await AiManager.callGenerate(
                                // No size: the server follows each source image's shape.
                                { prompt, transparentBackground, modelId, initStrength },
                                originalPath
                            );
                            if (result) {
                                lastCredits = result.creditsRemaining;
                                const ready: MessageData = { message: "reskinImageReady", payload: { originalPath, newPath: result.localPath } };
                                win!.webContents.send("data-from-main", ready);
                            }
                        }
                        win!.webContents.send("data-from-main", { message: "reskinComplete", payload: null } as MessageData);
                        if (lastCredits !== undefined) {
                            win!.webContents.send("data-from-main", { message: "creditsBalance", payload: lastCredits } as MessageData);
                        }
                    } catch (err: any) {
                        if (err?.message === "INSUFFICIENT_CREDITS") {
                            win!.webContents.send("data-from-main", { message: "insufficientCredits", payload: null } as MessageData);
                        } else {
                            win!.webContents.send("data-from-main", { message: "reskinFailed", payload: { message: err.message } } as MessageData);
                        }
                    }
                })();
                return;
            }

            // ── Not logged in — prompt sign-in ──────────────────────────────────────
            if (win) AuthWindow.open(win);
        }
        if (data.message === "trimImage") {
            const { filePath, pngData } = data.payload as { filePath: string; pngData: string };
            try {
                const base64 = pngData.replace(/^data:image\/png;base64,/, "");
                fs.writeFileSync(filePath, Buffer.from(base64, "base64"));
                const dataToSend: MessageData = { message: "trimImageComplete", payload: filePath };
                win!.webContents.send("data-from-main", dataToSend);
            } catch (err: any) {
                console.error("trimImage write error:", err);
            }
        }


        if (data.message === "copyAssetComplete") {
            let hierarchy_json = data.payload;
            FileUtils.copiedAssets = hierarchy_json;
            DebugUtils.log("Copied assets:", FileUtils.copiedAssets);
        }
        if (data.message === "checkDraggedFiles") {
            let filePaths: string[] = data.payload;
            let imagesToLoad: string[] = [];
            for (let i = 0; i < filePaths.length; i++) {
                let filePath = filePaths[i];
                let particleData: ParticleData | null = FileUtils.checkIfParticleDirectory(filePath);
                if (particleData) {
                    //DebugUtils.log("This is a particle directory");
                    const dataToSend: MessageData = {
                        message: "loadParticle",
                        payload: particleData
                    };
                    win!.webContents.send("data-from-main", dataToSend);
                    Analytics.trackAssetImported('particle');
                    continue;
                }
                let bitmapFontData = await FileUtils.checkIfBitmapFontDirectory(filePath);
                if (bitmapFontData) {
                    const dataToSend: MessageData = {
                        message: "loadBitmapFont",
                        payload: bitmapFontData
                    };
                    win!.webContents.send("data-from-main", dataToSend);
                    Analytics.trackAssetImported('bitmap_font');
                    continue;
                }

                let spineCheck = FileUtils.checkIfSpineDirectory(filePath);
                if (spineCheck.data) {
                    const dataToSend: MessageData = {
                        message: "loadSpine",
                        payload: spineCheck.data
                    };
                    win!.webContents.send("data-from-main", dataToSend);
                    DebugUtils.log("This is a spine directory", spineCheck.data);
                    Analytics.trackAssetImported('spine');
                    continue;
                } else if (spineCheck.result.startsWith("Multiple JSON files found")) {
                    notify({ type: 'error', message: spineCheck.result }, win);
                    continue;
                }
                let photoshopData: { data: PhotoshopSceneData | null, result: string } | null = FileUtils.checkIfPhotoshopDirectory(filePath);
                if (photoshopData?.data) {
                    const data = PhotoshopToZStudioConverter.convert(photoshopData.data);
                    FileUtils.makeImagePathsAbsolute(data, photoshopData.data.portraitJsonPath);
                    const dataToSend: MessageData = { message: "pasteAssetsToClipboard", payload: data };
                    win!.webContents.send("data-from-main", dataToSend);
                    Analytics.trackAssetImported('photoshop');
                    continue;
                }
                let animatedSpriteFrames: string[] | null = FileUtils.checkIfAnimatedSpriteDirectory(filePath);
                if (animatedSpriteFrames) {
                    const dataToSend: MessageData = { message: "importAnimatedSprite", payload: animatedSpriteFrames };
                    win!.webContents.send("data-from-main", dataToSend);
                    Analytics.trackAssetImported('animated_sprite');
                    continue;
                }
                let isImgOrVideo = FileUtils.isImageOrVideo(filePath);
                if (isImgOrVideo) {
                    imagesToLoad.push(filePath);
                    Analytics.trackAssetImported('image');
                }
            }
            if (imagesToLoad.length > 0) {
                const dataToSend: MessageData = {
                    message: "loadImageOrVideo",
                    payload: imagesToLoad
                };
                win!.webContents.send("data-from-main", dataToSend);
                clipboard.clear();
                return;
            }
        }
        if (data.message === "savePastedImages") {
            let dataURLs: string[] = data.payload;
            let savedPaths: string[] = [];
            const tempDir = os.tmpdir();
            for (let i = 0; i < dataURLs.length; i++) {
                const dataURL = dataURLs[i];
                const [mime, base64] = dataURL.split(',');
                const mimeType = mime.split(':')[1].split(';')[0];
                const extension = mimeType.split('/')[1];
                const fileName = `pasted_${crypto.randomUUID()}.${extension}`;
                const filePath = path.join(tempDir, fileName);
                const buffer = Buffer.from(base64, 'base64');
                fs.writeFileSync(filePath, buffer);
                savedPaths.push(filePath);
            }
            const dataToSend: MessageData = {
                message: "loadImageOrVideo",
                payload: savedPaths
            };
            win!.webContents.send("data-from-main", dataToSend);
        }
        if (data.message === "saveAnimationFrames") {
            // "Duplicate to Animated Sprite": write the rendered timeline frames to a temp folder
            // (like pasted images). Saving the scene copies them into its images/ folder.
            const { requestId, baseName, dataURLs } = data.payload as { requestId: string; baseName: string; dataURLs: string[] };
            try {
                const safe = String(baseName || "anim").replace(/[^\w-]+/g, "_").slice(0, 60) || "anim";
                const dir = path.join(os.tmpdir(), "zstudio_frames", `${safe}_${crypto.randomUUID().slice(0, 8)}`);
                fs.mkdirSync(dir, { recursive: true });
                const pad = Math.max(4, String(dataURLs.length).length);
                const paths: string[] = [];
                dataURLs.forEach((url, i) => {
                    const filePath = path.join(dir, `${safe}_${String(i).padStart(pad, "0")}.png`);
                    fs.writeFileSync(filePath, Buffer.from(url.replace(/^data:image\/png;base64,/, ""), "base64"));
                    paths.push(filePath);
                });
                win!.webContents.send("data-from-main", { message: "animationFramesSaved", payload: { requestId, paths } } as MessageData);
            } catch (err: any) {
                console.error("saveAnimationFrames error:", err);
                win!.webContents.send("data-from-main", { message: "animationFramesSaved", payload: { requestId, error: err?.message || String(err) } } as MessageData);
            }
        }
        if (data.message === "clearClipboard") {
            clipboard.clear();
        }
        if (data.message === "openAnimatedSpriteFrameDialog") {
            const mode: string = data.payload?.mode ?? "append";
            dialog.showOpenDialog(win!, {
                title: mode === "replace" ? "Replace Frames" : "Add Frames",
                buttonLabel: mode === "replace" ? "Replace" : "Add",
                properties: ["openFile", "multiSelections"],
                filters: [{ name: "Images", extensions: ["jpg", "jpeg", "png", "gif", "webp"] }],
            }).then((result) => {
                if (!result.canceled && result.filePaths.length > 0) {
                    const sorted = [...result.filePaths].sort();
                    const dataToSend: MessageData = { message: "animatedSpriteFramesSelected", payload: { filePaths: sorted, mode } };
                    win!.webContents.send("data-from-main", dataToSend);
                }
            });
        }
        if (data.message === "generateValidationFile") {
            const { scenePath, json } = data.payload;
            if (!scenePath) {
                const dataToSend: MessageData = {
                    message: "validationFileGenerated",
                    payload: { success: false, errorCode: "scene_must_be_saved" }
                };
                win!.webContents.send("data-from-main", dataToSend);
            } else {
                const validationPath = path.join(path.dirname(scenePath), "validation.json");
                fs.writeFileSync(validationPath, json, "utf8");
                const dataToSend: MessageData = {
                    message: "validationFileGenerated",
                    payload: { success: true }
                };
                win!.webContents.send("data-from-main", dataToSend);
            }
        }
        if (data.message === "openFileLocation") {
            let { filePath } = data.payload || {};
            if (typeof filePath === "string" && filePath.startsWith("file://")) {
                filePath = decodeURIComponent(new URL(filePath).pathname);
            }
            if (filePath && fs.existsSync(filePath)) {
                shell.showItemInFolder(filePath);
            }
            return;
        }
        if (data.message === "openSceneFolder") {
            const { scenePath } = data.payload || {};
            if (scenePath) {
                const dir = path.dirname(scenePath);
                if (fs.existsSync(dir)) {
                    shell.openPath(dir);
                }
            }
            return;
        }
        if (data.message === "attachValidationFile") {
            const { scenePath } = data.payload;
            if (!scenePath) {
                const dataToSend: MessageData = {
                    message: "validationFileAttached",
                    payload: { success: false, errorCode: "scene_must_be_saved" }
                };
                win!.webContents.send("data-from-main", dataToSend);
                return;
            }

            const result = await dialog.showOpenDialog(win!, {
                title: "Select Validation File",
                buttonLabel: "Attach",
                properties: ["openFile"],
                filters: [{ name: "Validation Files", extensions: ["json"] }],
            });
            if (result.canceled || result.filePaths.length === 0) {
                return;
            }
            const selectedFile = result.filePaths[0];

            let parsed: any;
            try {
                parsed = JSON.parse(fs.readFileSync(selectedFile, "utf8"));
            } catch (e) {
                parsed = null;
            }
            if (!ValidationUtils.isValidValidationFile(parsed)) {
                const dataToSend: MessageData = {
                    message: "validationFileAttached",
                    payload: { success: false, errorCode: "invalid_validation_file" }
                };
                win!.webContents.send("data-from-main", dataToSend);
                return;
            }

            const validationPath = path.join(path.dirname(scenePath), "validation.json");
            if (fs.existsSync(validationPath)) {
                const confirm = await dialog.showMessageBox(win!, {
                    type: "warning",
                    title: "Replace Validation File",
                    message: "This project already has a validation.json attached. Replace it with the selected file?",
                    buttons: ["Replace", "Cancel"],
                    defaultId: 0,
                    cancelId: 1,
                });
                if (confirm.response !== 0) {
                    return;
                }
            }

            fs.copyFileSync(selectedFile, validationPath);
            const dataToSend: MessageData = {
                message: "validationFileAttached",
                payload: { success: true }
            };
            win!.webContents.send("data-from-main", dataToSend);
        }
        if (data.message === "runSceneValidation") {
            const { scenePath, currentStructure } = data.payload;
            if (!scenePath) {
                await ValidationUtils.showReport("Scene Validation", ["Save the scene before running validation."], win);
            } else {
                const validationPath = path.join(path.dirname(scenePath), "validation.json");
                if (!fs.existsSync(validationPath)) {
                    await ValidationUtils.showReport("Scene Validation", ["No validation.json found next to the saved scene."], win);
                } else {
                    const expected = JSON.parse(fs.readFileSync(validationPath, "utf8"));
                    await ValidationUtils.validateSceneStructure(expected, currentStructure, win);
                }
            }
        }
        if (data.message === "savedScene") {
            const fromMcp = McpSaveTracker.active;
            const originalPath: string = data.payload.scenePath;

            // Prevent overwriting bundled example scenes — force Save As dialog instead
            const examplesAssetPath = FileUtils.getAssetPath("examples");
            if (data.payload.scenePath && data.payload.scenePath.startsWith(examplesAssetPath)) {
                data.payload.scenePath = "";
            }
            if (fromMcp && McpSaveTracker.targetPath) data.payload.scenePath = McpSaveTracker.targetPath;
            if (fromMcp && !data.payload.scenePath) {
                // The native Save dialog would wait for a click the agent can't make.
                McpSaveTracker.finish({ ok: false, error: "This scene has no file yet (or is a bundled example). Call save_scene with a path — a folder to save placements.json into." });
                return;
            }

            const isNewProject = !originalPath || data.payload.scenePath !== originalPath;

            let saved = false;
            try {
                await FileUtils.saveSceneFiles(data.payload, false, async (savedPath: string) => {
                    saved = true;
                    // Add the saved file to pastScenes and wait for it to complete
                    await PastFiles.add(savedPath);

                    DebugUtils.log("Scene saved at:", savedPath);
                    const dataToSend: MessageData = {
                        message: "sceneSaved",
                        payload: { shortPath: savedPath.slice(-50), fullPath: savedPath }
                    };
                    win!.webContents.send("data-from-main", dataToSend);
                    if (fromMcp) McpSaveTracker.finish({ ok: true, path: savedPath });

                    // Refresh welcome screen thumbnails
                    await PastFiles.getPastScenes();
                    const { pastScenes, thumbnails } = PastFiles.retrievePastSceneThumbnails();
                    win!.webContents.send("data-from-main", {
                        message: "refreshWelcomeThumbnails",
                        payload: { pastScenes, thumbnails }
                    } as MessageData);
                }, win);
            } catch (err) {
                if (fromMcp) McpSaveTracker.finish({ ok: false, error: `Save failed: ${(err as Error).message}` });
                throw err;
            }
            if (fromMcp && !saved) McpSaveTracker.finish({ ok: false, error: "Save failed — the scene file could not be written." });
        }
        if (data.message === "savedSceneTest") {
            let hierarchy_json = data.payload.hierarchy_json;
            let obj = JSON.parse(hierarchy_json);
            let width = obj.resolution.x;
            let height = obj.resolution.y;
            FileUtils.saveSceneFiles(data.payload, true, undefined, win);
            PopupWindow.openPopup(width, height, win);
        }
        if (data.message === "panelPositions") {
            DebugUtils.log("Received panel positions:", data.payload);
            FileUtils.savePanelPositions(data.payload);
        }
        if (data.message === "updateDefaultFontData") {
            FileUtils.saveDefaultFont(data.payload);
            FontRetriever.defaultFont = data.payload.fontFamily;
        }
        if (data.message === "rendererLoaded") {
            setTimeout(async () => {
                await FileUtils.loadPanelPositions(win!);
                const dataToSend1: MessageData = {
                    message: "contextParams",
                    payload: { fonts: FontRetriever.availableFonts, config: ServerValidator.serverConfig }
                };
                win!.webContents.send("data-from-main", dataToSend1);
                // Fetch credit packs from server (no auth required) and push to renderer.
                AiManager.getCreditPacks().then((packs) => {
                    win?.webContents.send("data-from-main", { message: "creditPacksLoaded", payload: packs ?? [] } as MessageData);
                });

                const defaultFontObject = await FileUtils.loadDefaultFont();
                const dataToSendDefaultFont: MessageData = {
                    message: "defaultFont",
                    payload: defaultFontObject,
                };
                win!.webContents.send("data-from-main", dataToSendDefaultFont);
                const dataToSend: MessageData = {
                    message: "releaseVersion",
                    payload: app.isPackaged,
                };
                win!.webContents.send("data-from-main", dataToSend);
                let path = FileUtils.getAssetPath("help.json");
                interface HelpContent {
                    [key: string]: any;
                }

                fs.readFile(path, "utf-8", (err: NodeJS.ErrnoException | null, data: string) => {
                    if (err) {
                        console.error("Error reading help.json:", err);
                        return;
                    }
                    const dataToSend: MessageData = {
                        message: "helpContent",
                        payload: JSON.parse(data) as HelpContent
                    };
                    win!.webContents.send("data-from-main", dataToSend);
                });

                const proFeaturesPath = FileUtils.getAssetPath("proFeatures.json");
                fs.readFile(proFeaturesPath, "utf-8", (err: NodeJS.ErrnoException | null, data: string) => {
                    if (err) {
                        console.error("Error reading proFeatures.json:", err);
                        return;
                    }
                    const msg: MessageData = { message: "proFeatures", payload: JSON.parse(data) };
                    win!.webContents.send("data-from-main", msg);
                });

                path = FileUtils.getAssetPath("hotkeys.json");
                fs.readFile(path, "utf-8", (err: NodeJS.ErrnoException | null, data: string) => {
                    if (err) {
                        console.error("Error reading hotkeys.json:", err);
                        return;
                    }
                    const dataToSend: MessageData = {
                        message: "hotkeysContent",
                        payload: JSON.parse(data)
                    };
                    win!.webContents.send("data-from-main", dataToSend);
                });

                

            }, 0);
        }
        if (data.message === "setResolution") {
            const { width, height } = data.payload;
            TopMenu.selectedResolution = { width: width, height: height };
            let m = TopMenu.getMenu(win!);
            const menu = Menu.buildFromTemplate(m);
            Menu.setApplicationMenu(menu);

        }
        if (data.message === "removePastScene") {
            await PastFiles.remove(data.payload);
            // File → Open Recent lists the same scenes
            Menu.setApplicationMenu(Menu.buildFromTemplate(TopMenu.getMenu(win!)));
        }
        // Also answers removePastScene: resending the list redraws the welcome screen
        if (data.message === "retrievePastScenes" || data.message === "removePastScene") {
            await PastFiles.getPastScenes();
            let { pastScenes, thumbnails } = PastFiles.retrievePastSceneThumbnails();
            const dataToSend: MessageData = {
                message: "pastScenes",
                payload: { pastScenes: pastScenes, thumbnails: thumbnails },
            };
            win!.webContents.send("data-from-main", dataToSend);


        }
        if (data.message === "requestNewScene") {
            const dataToSend: MessageData = { message: "newCanvas" };
            win?.webContents.send("data-from-main", dataToSend);

        }
        if (data.message === "convertSwf") {
            const swfPath: string = data.payload;
            if (win) {
                FileUtils.convertSwfAndLoadScene(swfPath, win);
            }
        }
        if (data.message === "openScene") {
            {
                let scenePath = data.payload;
                FileUtils.loadScene(scenePath, win!, (data: SceneData) => {
                    TopMenu.selectedResolution = { width: data.resolution.x, height: data.resolution.y };
                    DebugUtils.log("selectedResolution", TopMenu.selectedResolution);
                    data.scenePath = scenePath;
                    const dataToSend: MessageData = { message: "sceneLoaded", payload: data, fileName: scenePath.slice(-50) };
                    win!.webContents.send("data-from-main", dataToSend);
                    Analytics.trackSceneOpened();
                });
            }
        }
        if (data.message === "openExampleScene") {
            const exampleName: string = data.payload;
            const scenePath = FileUtils.getAssetPath("examples", exampleName, "placements.json");
            FileUtils.loadScene(scenePath, win!, (sceneData: SceneData) => {
                TopMenu.selectedResolution = { width: sceneData.resolution.x, height: sceneData.resolution.y };
                sceneData.scenePath = scenePath;
                const dataToSend: MessageData = { message: "sceneLoaded", payload: sceneData, fileName: scenePath.slice(-50) };
                win!.webContents.send("data-from-main", dataToSend);
            });
        }
        if (data.message === "open_site") {
            const url: string = data.payload;
            if (url) shell.openExternal(url);
        }
    }
}

