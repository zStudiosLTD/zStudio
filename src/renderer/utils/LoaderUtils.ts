
import { userAlert } from "./UserAlerts";
import * as PIXISpine3 from "@pixi-spine/runtime-3.8";
import * as PIXISpine4 from "@pixi-spine/all-4.0";
import * as PIXISpine3Base from "@pixi-spine/base";
import { BaseController } from "../entities/BaseController";
import { ContainerController } from "../entities/ContainerController";
import { ParticleController } from "../entities/ParticleController";
import { SelectionManager } from "../entities/SelectionManager";
import { SpineController } from "../entities/SpineController";
import { SpriteController } from "../entities/SpriteController";
import { HierarchyManager } from "../HierarchyManager";
import { BitmapFontLocked, ParticleData, SpineData } from "../../Interfaces";
import { Model } from "../Model";
import { PanelsManager } from "../PanelsManager";
import { TemplatesManager } from "./TemplatesManager";
import { UIUtils } from "./UIUtils";
import * as PIXI from "pixi.js";
import { AssetsMap } from "./AssetsMap";
import { DebugUtils } from "../../DebugUtils";
import { TextController } from "../entities/TextController";
import { upgradeConfig } from "@pixi/particle-emitter";
import { GlobalEventDispatcher } from "../GlobalEventDispatcher";
import { TextStyleUndoData, UndoManager, UndoTaskType } from "../UndoManager";
import { AnimatedSpriteController } from "../entities/AnimatedSpriteController";


/** What LoaderUtils.reloadAllImages reloaded: counts per kind (each file once), and the files that failed. */
export interface ReloadSummary { images: number; spines: number; particles: number; failed: string[] }

export class LoaderUtils {

    private static loadErrorMessages: string[] = [];
    private static loadErrorAlertTimer: ReturnType<typeof setTimeout> | undefined;

    public static loadTextJson(filePath: string, textController: TextController, callback: Function) {
        PIXI.Assets.load(filePath).then((data: any) => {
            const style = new PIXI.TextStyle(data);

            textController.setStyle(style);
            callback(style);
        });
    }

    /**
     * Normalizes compact text-format .fnt files where section keywords are concatenated
     * without newlines (e.g. "...spacing=0,0common lineHeight=...").
     * PIXI's TextFormat parser requires each keyword to start on its own line.
     */
    private static normalizeBmFontText(raw: string): string {
        // Insert a newline before each BMFont text-format keyword.
        // Order: check longer keywords before their shorter prefixes (chars before char, kernings before kerning).
        return raw
            .replace(/(?=(?:info|common|page|chars|char|kernings|kerning|distanceField)\s)/g, '\n')
            .trim();
    }

    public static async loadBitmapFont(data: BitmapFontLocked, callback?: Function): Promise<void> {
        let fntUrl: string = data.fntPath;
        let pngUrl: string = data.pngPath;
        let fontName: string = data.fontName;

        let fntData: string;
        try {
            const response = await fetch(fntUrl);
            if (!response.ok) throw new Error(`Failed to fetch font file: ${response.statusText}`);
            fntData = await response.text();
        } catch (err) {
            console.error("Error fetching font file:", err);
            return;
        }

        // Normalize compact text-format files (sections concatenated without newlines).
        // XML files start with '<' and are left unchanged.
        if (!fntData.trimStart().startsWith('<')) {
            fntData = LoaderUtils.normalizeBmFontText(fntData);
        }

        let texture: PIXI.Texture;
        try {
            texture = await PIXI.Assets.load(pngUrl);
        } catch (err) {
            console.error("Error loading font texture:", err);
            return;
        }

        if (!PIXI.BitmapFont.available[fontName]) {
            try {
                await PIXI.BitmapFont.install(fntData, texture);
            } catch (err) {
                console.error("Error installing bitmap font:", err);
            }
        }
    }


    public static async replaceImage(filePath: string, origSprite: PIXI.Sprite, callback?: Function): Promise<void> {
        let fileName: string = this.getFileNameFromPath(filePath);
        let model: Model = Model.getInstance();
        let undoObj = {
            type: "undoReplaceImage",
            data: []
        }
        // Cache-bust: the user may be re-picking/re-dropping the exact same path after
        // editing the file externally (e.g. Photoshop) — PIXI.Assets and PIXI.Texture.from
        // both key off the literal path string, so a bare load would just hand back
        // whatever was already cached under it instead of the new bytes on disk.
        let texture: PIXI.Texture = await PIXI.Assets.load(`${filePath}?reload=${Date.now()}`);
        // Re-point the cache entry at the clean (unbusted) path, so any other code that
        // later resolves a texture by this same plain path (PIXI.Texture.from, or another
        // reload) also gets the fresh data instead of the stale texture left over from
        // whenever this filePath was first loaded.
        PIXI.Texture.removeFromCache(filePath);
        PIXI.Texture.removeFromCache(texture);
        PIXI.Texture.addToCache(texture, filePath);
        let spriteController: SpriteController = AssetsMap.get(
            origSprite
        ) as SpriteController;
        let origFilePath: string = spriteController.filePath || "";
        let origName: string = origSprite.name || "";
        let parentController: ContainerController = AssetsMap.get(
            origSprite.parent
        ) as ContainerController;
        let templateName = parentController.templateName;
        let affectedContainers: ContainerController[] =
            TemplatesManager.getAllControllers(templateName);
        for (let i = 0; i < affectedContainers.length; i++) {
            let controller: ContainerController = affectedContainers[i];
            let spriteParent: PIXI.Container | undefined = controller.getView();
            if (!spriteParent) continue;
            for (let j: number = 0; j < spriteParent.children.length; j++) {
                let child = spriteParent.children[j];
                let possibleController: BaseController | undefined = AssetsMap.get(child as PIXI.Container);
                if (possibleController instanceof SpriteController) {
                    let sC: SpriteController = possibleController as SpriteController;
                    if (sC && sC.filePath === origFilePath && origName === child.name) {
                        sC.replaceImage(filePath, texture, sC.type, true);
                        break;
                    }
                }

            }
        }

        SelectionManager.applyListenersOnlyToSelection();
        if (callback) callback();
    }

    /**
     * Reloads every SpriteController's image and every SpineController's skeleton from
     * disk, e.g. after the source files were edited externally (Photoshop, Spine, etc.).
     * Groups by file path so each unique asset is only read once, and updates every
     * instance that references it — including multiple instances across different
     * templates, not just copies within the same template.
     *
     * `only`: reload just the assets that use one of these files (an image path, a Spine
     * json/atlas/png, or a particle json/png). Omitted: everything. Returns what was
     * reloaded and which files failed, so a caller (the MCP reload_from_disk action) can report it.
     */
    public static async reloadAllImages(only?: Set<string>): Promise<ReloadSummary> {
        const summary: ReloadSummary = { images: 0, spines: 0, particles: 0, failed: [] };
        const wanted = (...files: (string | undefined)[]) => !only || files.some((f) => !!f && only.has(f));
        const spritesByPath = new Map<string, SpriteController[]>();
        const spinesByJsonPath = new Map<string, SpineController[]>();
        const particlesByJsonPath = new Map<string, ParticleController[]>();
        for (const controller of AssetsMap.getMap().values()) {
            if (controller instanceof SpineController) {
                if (!controller.spineData?.spineJson) continue;
                const sd = controller.spineData;
                if (!wanted(sd.spineJson, sd.spineAtlas, sd.atlasPath, ...(sd.pngFiles ?? []))) continue;
                const list = spinesByJsonPath.get(controller.spineData.spineJson) ?? [];
                list.push(controller);
                spinesByJsonPath.set(controller.spineData.spineJson, list);
            } else if (controller instanceof ParticleController) {
                // Checked before the SpriteController branch below — ParticleController extends
                // SpriteController, but its inherited `filePath` holds the particle's JSON path,
                // not an image path, so it can't be grouped/reloaded the same way as plain sprites.
                if (!wanted(controller.loadData.jsonPath, ...(controller.loadData.pngPaths ?? []))) continue;
                const list = particlesByJsonPath.get(controller.loadData.jsonPath) ?? [];
                list.push(controller);
                particlesByJsonPath.set(controller.loadData.jsonPath, list);
            } else if (controller instanceof SpriteController && controller.filePath) {
                if (!wanted(controller.filePath)) continue;
                const list = spritesByPath.get(controller.filePath) ?? [];
                list.push(controller);
                spritesByPath.set(controller.filePath, list);
            }
        }

        for (const [filePath, controllers] of spritesByPath) {
            try {
                // PIXI.Assets caches by URL — loading the exact same filePath again would just
                // hand back the stale cached texture. Load under a cache-busted key to force a
                // fresh read from disk, but keep storing the original filePath on the controller.
                const texture: PIXI.Texture = await PIXI.Assets.load(`${filePath}?reload=${Date.now()}`);
                for (const controller of controllers) {
                    controller.replaceImage(filePath, texture, controller.type, true);
                }
                summary.images++;
            } catch (err) {
                summary.failed.push(filePath);
                console.error("[LoaderUtils] reloadAllImages: failed to reload sprite", filePath, err);
            }
        }

        for (const [spineJsonPath, controllers] of spinesByJsonPath) {
            try {
                // All instances of the same skeleton share the same json/atlas/pngFiles —
                // re-parse it once via the representative SpineData on the first controller.
                await LoaderUtils.loadSpine(controllers[0].spineData!, (texture, _data, skeletonData, vernum) => {
                    for (const controller of controllers) {
                        controller.reloadFromDisk(texture, skeletonData, vernum);
                    }
                }, true);
                summary.spines++;
            } catch (err) {
                summary.failed.push(spineJsonPath);
                console.error("[LoaderUtils] reloadAllImages: failed to reload spine", spineJsonPath, err);
            }
        }

        for (const [jsonPath, controllers] of particlesByJsonPath) {
            try {
                // All instances sharing the same particle asset share the same pngPaths —
                // reload each unique PNG once via the representative controller's loadData.
                const pngPaths = controllers[0].loadData.pngPaths;
                const textures: PIXI.Texture[] = [];
                for (const pngPath of pngPaths) {
                    const fresh: PIXI.Texture = await PIXI.Assets.load(`${pngPath}?reload=${Date.now()}`);
                    // @pixi/particle-emitter stores textures as plain path strings in the emitter
                    // config and re-resolves them via PIXI.Texture.from(path) on every play()/
                    // forceChange() — which is a separate cache from PIXI.Assets. Re-point that
                    // cache entry at the fresh texture so those future lookups (by the clean,
                    // unbusted pngPath) return the new data instead of whatever was cached before.
                    PIXI.Texture.removeFromCache(pngPath);
                    PIXI.Texture.removeFromCache(fresh);
                    PIXI.Texture.addToCache(fresh, pngPath);
                    textures.push(fresh);
                }
                for (const controller of controllers) {
                    controller.reloadTexturesFromDisk(textures);
                }
                summary.particles++;
            } catch (err) {
                summary.failed.push(jsonPath);
                console.error("[LoaderUtils] reloadAllImages: failed to reload particle", jsonPath, err);
            }
        }

        SelectionManager.applyListenersOnlyToSelection();
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return summary;
    }


    public static loadImage(filePath: string, callback?: Function): void {
        let model = Model.getInstance();
        PIXI.Assets.load(filePath)
            .then((texture: PIXI.Texture) => {
                let container = new PIXI.Container();
                if (container) {
                    let lastEnt: PIXI.Container = HierarchyManager.getInstance().getTop();
                    let localPos = lastEnt.toLocal({ x: model.mouseX, y: model.mouseY });
                    container.x = localPos.x;
                    container.y = localPos.y;
                    //let parentGlobalPos = lastEnt.getGlobalPosition();
                    //container.x -= parentGlobalPos.x;
                    //container.y -= parentGlobalPos.y;
                    lastEnt.addChild(container);
                    UIUtils.addController(container);
                    let sp: SpriteController = new SpriteController(
                        texture,
                        this.getFileNameFromPath(filePath),
                        filePath,
                        "img"
                    );

                    if (sp.getView()) {
                        let index = container.children.length - 1; // Get the index one less than the top
                        if (index < 0) index = 0; // Ensure index is not negative, for safety
                        container.addChildAt(sp.getView()!, index);
                    }
                    GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");

                    let controller: BaseController | undefined =
                        AssetsMap.get(container);
                    if (controller) {
                        controller.setSelected();
                        UIUtils.addAssetToAllTemplateInstances(
                            controller as ContainerController,
                            -1
                        );
                        controller.setTransform(container.x, container.y, 0, 1, 1, false, false);
                    }
                    SelectionManager.applyListenersOnlyToSelection();
                    if (callback) callback(sp.getView()!);
                }
            })
            .catch((err) => {
                console.error("Failed to load image:", err);
                const msg = LoaderUtils.getErrorMessage(err);
                userAlert("Failed to load image " + msg);
            });
    }

    /** Creates a new AnimatedSprite asset from an ordered array of image file paths. */
    public static async loadAnimatedSprite(filePaths: string[]): Promise<void> {
        const model = Model.getInstance();
        const lastEnt = HierarchyManager.getInstance().getTop();

        const textures: PIXI.Texture[] = [];
        for (const fp of filePaths) {
            try {
                const t = await PIXI.Assets.load(fp);
                textures.push(t);
            } catch (err) {
                console.warn("[LoaderUtils] loadAnimatedSprite: skipping", fp, err);
            }
        }
        if (textures.length === 0) return;

        const baseName = LoaderUtils.getFileNameFromPath(filePaths[0]).replace(/\.\w+$/, "");
        const name = baseName + "_anim";

        const container = new PIXI.Container();
        const localPos = lastEnt.toLocal({ x: model.mouseX, y: model.mouseY });
        container.x = localPos.x;
        container.y = localPos.y;
        lastEnt.addChild(container);
        UIUtils.addController(container);

        const asc = new AnimatedSpriteController(textures, filePaths, name);
        if (asc.getView()) {
            container.addChildAt(asc.getView()!, 0);
        }

        const cc = AssetsMap.get(container) as ContainerController;
        if (cc) {
            cc.setSelected();
            UIUtils.addAssetToAllTemplateInstances(cc, -1);
        }

        SelectionManager.applyListenersOnlyToSelection();
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
    }

    /** Appends image files as frames to the AnimatedSpriteController inside the given wrapper container. */
    public static async addFramesToCurrentAnimatedSprite(container: PIXI.Container, filePaths: string[]): Promise<void> {
        const asc = AnimatedSpriteController.getFromContainer(container);
        if (!asc) return;
        const sorted = [...filePaths].sort();
        const textures: PIXI.Texture[] = [];
        for (const fp of sorted) {
            try {
                textures.push(await PIXI.Assets.load(fp));
            } catch (err) {
                console.warn("[LoaderUtils] addFramesToCurrentAnimatedSprite: skipping", fp, err);
            }
        }
        if (textures.length === 0) return;
        asc.addFrames(textures, sorted);
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        GlobalEventDispatcher.getInstance().dispatchEvent("SELECTION_CHANGED");
    }

    public static getFileNameFromPath(filePath: string): string {
        const lastSlashIndex = filePath.lastIndexOf("/");
        if (lastSlashIndex === -1) {
            return filePath; // If there's no slash, the filePath itself is the file name
        }
        return filePath.substring(lastSlashIndex + 1);
    }

    public static getErrorMessage(err: unknown): string {
        if (err instanceof Error) return err.message;
        if (typeof err === "string") return err;
        try {
            return JSON.stringify(err);
        } catch {
            return String(err);
        }
    }

    public static alertLoadError(message: string): void {
        this.loadErrorMessages.push(message);
        if (this.loadErrorAlertTimer !== undefined) {
            clearTimeout(this.loadErrorAlertTimer);
        }
        this.loadErrorAlertTimer = setTimeout(() => {
            const messages = this.loadErrorMessages;
            this.loadErrorMessages = [];
            this.loadErrorAlertTimer = undefined;
            userAlert(messages.join("\n\n"));
        }, 500);
    }

    public static async loadSpine(data: SpineData, myCallback: (texture: PIXI.Texture, data: SpineData, skeletonData: PIXISpine4.SkeletonData | PIXISpine3.SkeletonData, vernum: number) => void | Promise<void>, forceReload: boolean = false): Promise<void> {
        let model = Model.getInstance();

        let getFileNameWithoutExtension = (path: string) => {
            const lastSlash = path.lastIndexOf('/');
            const fileName = lastSlash >= 0 ? path.substring(lastSlash + 1) : path;
            const lastDot = fileName.lastIndexOf('.');
            return lastDot >= 0 ? fileName.substring(0, lastDot) : fileName;
        }
        // PIXI.Assets/Texture.from and the browser fetch cache all key off the exact URL string —
        // reloading the identical path would just hand back what's already cached. When
        // forceReload is set (e.g. LoaderUtils.reloadAllImages), bust the cache per call.
        const bust = (url: string) => forceReload ? `${url}${url.includes('?') ? '&' : '?'}reload=${Date.now()}` : url;
        const spineAtlas = data.spineAtlas?.trim() || data.atlasPath?.trim() || "";
        if (spineAtlas) data.spineAtlas = spineAtlas;
        DebugUtils.log("Loading Spine textures:",data.spineJson, data.pngFiles);

        if (spineAtlas) {
            DebugUtils.log("Detected atlas file, loading Spine with atlas:", spineAtlas);
            try {
                // Manually fetch both files to avoid PIXI deriving the atlas filename
                // from the JSON filename (which breaks when names differ, e.g. windmill-ess.json + windmill.atlas)
                const atlasDir = spineAtlas.substring(0, spineAtlas.lastIndexOf('/') + 1);

                const [atlasText, rawSkeletonData] = await Promise.all([
                    fetch(bust(spineAtlas)).then(r => {
                        if (!r.ok) throw new Error(`Failed to fetch atlas: ${r.statusText}`);
                        return r.text();
                    }),
                    fetch(bust(data.spineJson)).then(r => {
                        if (!r.ok) throw new Error(`Failed to fetch spine JSON: ${r.statusText}`);
                        return r.json();
                    })
                ]);

                const spineVersion: string = rawSkeletonData.skeleton?.spine ?? '';
                const isVer4 = spineVersion.startsWith('4.');

                if (isVer4) {
                    const atlas = await new Promise<PIXISpine4.TextureAtlas>((resolve, reject) => {
                        new PIXISpine4.TextureAtlas(atlasText, (path, loader) => {
                            PIXI.Assets.load(bust(atlasDir + path)).then(loader).catch(reject);
                        }, resolve);
                    });
                    const attachmentLoader = new PIXISpine4.AtlasAttachmentLoader(atlas);
                    const parser = new PIXISpine4.SkeletonJson(attachmentLoader);
                    const skeletonData = parser.readSkeletonData(rawSkeletonData);
                    const texture = atlas.regions[0] ? (atlas.regions[0] as any).texture as PIXI.Texture : PIXI.Texture.EMPTY;
                    await myCallback(texture, data, skeletonData, 4);
                } else {
                    const atlas = await new Promise<PIXISpine3Base.TextureAtlas>((resolve, reject) => {
                        new PIXISpine3Base.TextureAtlas(atlasText, (path, loader) => {
                            PIXI.Assets.load(bust(atlasDir + path)).then(loader).catch(reject);
                        }, resolve);
                    });
                    const attachmentLoader = new PIXISpine3.AtlasAttachmentLoader(atlas);
                    const parser = new PIXISpine3.SkeletonJson(attachmentLoader);
                    const skeletonData = parser.readSkeletonData(rawSkeletonData);
                    const texture = atlas.regions[0] ? (atlas.regions[0] as any).texture as PIXI.Texture : PIXI.Texture.EMPTY;
                    await myCallback(texture, data, skeletonData, 3);
                }
            }
            catch (error) {
                console.error("Error loading Spine data:", error);
                const msg = LoaderUtils.getErrorMessage(error);
                LoaderUtils.alertLoadError("Error loading Spine " + msg);
            }

        } else if (data.pngFiles && data.pngFiles.length) {
            DebugUtils.log("Detected separate PNG files, loading Spine without atlas:", data.pngFiles);
            // Spine 3 without atlas, with separate PNG files
            try {

            const defaultTexture = PIXI.Texture.EMPTY; // Fallback texture for missing images
            const textures: Record<string, PIXI.Texture> = {};
            const textureLoadPromises: Promise<PIXI.Texture>[] = [];
            let _name = data.name || "spine";


            // Collect all texture loading promises
            for (const file of data.pngFiles) {

                textureLoadPromises.push(new Promise((resolve) => {
                    const texture = PIXI.Texture.from(bust(file));
                    if (texture.baseTexture.valid) {
                        let fileName = getFileNameWithoutExtension(file);
                        _name = fileName;
                        textures[fileName] = texture;
                        resolve(texture);
                    } else {
                        texture.baseTexture.once('loaded', () => {
                            textures[getFileNameWithoutExtension(file)] = texture;
                            resolve(texture);
                        });
                        texture.baseTexture.once('error', (err) => {
                            // A single missing/broken source image shouldn't abort the whole
                            // spine load — leave it out of `textures` so the attachment-loop
                            // fallback below substitutes `defaultTexture` for it instead.
                            console.warn(`[LoaderUtils] Failed to load spine texture ${file}, using empty placeholder:`, err);
                            resolve(defaultTexture);
                        });
                    }
                }));
            }

            
            // Wait for all textures to load
            await Promise.all(textureLoadPromises);

            // 2. Load the JSON data
            const rawSkeletonData = await (await fetch(bust(data.spineJson))).json();
            let spineVersion = rawSkeletonData.skeleton ? rawSkeletonData.skeleton.spine : null;
            let ver = 3;
            let atlas = null;
            DebugUtils.log("Spine version detected in JSON:", spineVersion);
            if (spineVersion && spineVersion.startsWith("4.")) {
                console.warn("Detected Spine 4.x data, but using Spine 3.x loader. This may cause issues.");
                ver = 4;
                atlas = new PIXISpine4.TextureAtlas();
            }
            else {
                atlas = new PIXISpine3Base.TextureAtlas();
            }



            // The `true` argument for `stripExtension` is crucial here.
            // It means if your Spine JSON refers to an image as "win_reel"
            // and your texture is named "win_reel.png", it will match them.
            atlas.addTextureHash({ ...textures }, true);
            let captured: Record<string, PIXI.Texture> = {};
            for (let i = 0; i < atlas.regions.length; i++) {
                const region = atlas.regions[i];
                const texture = textures[region.name];
                if (texture) {
                    captured[region.name] = texture;
                }
            }


            DebugUtils.log("Texture Atlas created:", atlas);
            let missing = "";

            // Iterate through each skin (usually just 'default')
            for (const skinName in rawSkeletonData.skins) {
                const skin = rawSkeletonData.skins[skinName];
                if (skin.attachments) {
                    // Iterate through each attachment slot
                    for (const slotName in skin.attachments) {
                        const attachmentsForSlot = skin.attachments[slotName];
                        // Iterate through each attachment variant (e.g., different images for the same slot)
                        for (const attachmentName in attachmentsForSlot) {
                            if (textures[attachmentName]) {

                                if (!captured[attachmentName]) {
                                    atlas.addTexture(
                                        attachmentName,
                                        textures[attachmentName]
                                    );
                                    captured[attachmentName] = textures[attachmentName];
                                }
                            }
                            else {

                                if (!captured[attachmentName]) {
                                    atlas.addTexture(
                                        attachmentName,
                                        defaultTexture
                                    );
                                    textures[attachmentName] = defaultTexture;
                                    captured[attachmentName] = defaultTexture;
                                }
                                let str = attachmentName;
                                console.warn(str + " not found in loaded textures.");
                                if (missing.indexOf(str) === -1) {
                                    missing += str;
                                    missing += ", ";
                                }
                            }

                        }
                    }
                }
            }

            for (const texName in textures) {
                // Look for numbered sequence frames
                const match = texName.match(/^(.*?)(\d+)$/);
                if (match) {
                    const baseName = match[1]; // e.g., "Frame_Sequence"
                    const frameIndex = parseInt(match[2], 10);

                    // If this is the first frame (0), alias the base name to it
                    if ((frameIndex === 0 || frameIndex === 1) && !atlas.regions.some(r => r.name === baseName)) {
                        atlas.addTexture(baseName, textures[texName]);
                        console.warn(`Aliased base region "${baseName}" -> "${texName}"`);
                    }
                }
            }


            if (missing.length > 0) {
                DebugUtils.log("Some images were not found in the loaded textures: " + missing);
            }

            let attachmentLoader = null;
            let jsonParser = null;
            let skeletonData: PIXISpine3.SkeletonData | PIXISpine4.SkeletonData;
            if (ver === 3) {
                DebugUtils.log("Using Spine 3.x loader for version:", spineVersion);
                attachmentLoader = new PIXISpine3.AtlasAttachmentLoader(atlas);
                jsonParser = new PIXISpine3.SkeletonJson(attachmentLoader);
                skeletonData = jsonParser.readSkeletonData(rawSkeletonData);
                DebugUtils.log("Spine Skeleton Data parsed:", skeletonData);
                await myCallback(textures[_name], data, skeletonData, 3);
            }

            if (ver === 4) {
                DebugUtils.log("Using Spine 4.x loader for version:", spineVersion);

                attachmentLoader = new PIXISpine4.AtlasAttachmentLoader(atlas);
                jsonParser = new PIXISpine4.SkeletonJson(attachmentLoader);
                skeletonData = jsonParser.readSkeletonData(rawSkeletonData);
                DebugUtils.log("Spine Skeleton Data parsed:", skeletonData);
                await myCallback(textures[_name], data, skeletonData, 4);
            }
            }
            catch (error) {
                console.error("Error loading Spine data (no atlas):", error);
                const msg = LoaderUtils.getErrorMessage(error);
                LoaderUtils.alertLoadError("Error loading Spine " + msg);
            }

        } else {
            throw new Error("No atlas or PNG files provided, can't load Spine data.");
        }
    }

    public static async loadParticle(data: ParticleData): Promise<void> {
        let jsonPath = data.jsonPath + `?t=${Date.now()}`;
        let model = Model.getInstance();
        PIXI.Assets.load(data.pngPaths)
            .then(() => {
                DebugUtils.log("Loading Particle asset:", data.name, jsonPath, data.pngPaths);
                PIXI.Assets.load(jsonPath)
                    .then((particleData: any) => {
                        // Particles exported from the pixijs.io particle-emitter-editor (and older
                        // zStudio saves) may still use the legacy config shape ("alpha", "scale",
                        // "speed", etc. at the top level instead of "behaviors"). Upgrade it in place
                        // so it can still be imported — zStudio itself continues to save/export only
                        // the current "behaviors" format. Pass a single path (not the array) when
                        // there's only one texture, so it upgrades to "textureSingle" rather than
                        // "textureRandom" — matching what ParticleController.setTexture and every
                        // downstream consumer expect for the common single-texture case.
                        const art = data.pngPaths.length === 1 ? data.pngPaths[0] : data.pngPaths;
                        const emitterConfig = upgradeConfig(particleData, art);
                        let container = new PIXI.Container();
                        if (container) {
                            container.x = model.mouseX;
                            container.y = model.mouseY;
                            let lastEnt: PIXI.Container = HierarchyManager.getInstance().getTop();
                            let parentGlobalPos = lastEnt.getGlobalPosition();
                            container.x -= parentGlobalPos.x;
                            container.y -= parentGlobalPos.y;
                            lastEnt.addChild(container);
                            UIUtils.addController(container);
                            let particleController: ParticleController = new ParticleController(
                                data,
                                data.pngPaths.map(path => PIXI.Texture.from(path)),
                                emitterConfig
                            );

                            if (particleController.getView()) {
                                let index = container.children.length - 1; // Get the index one less than the top
                                if (index < 0) index = 0; // Ensure index is not negative, for safety
                                container.addChildAt(particleController.getView()!, index);
                            }
                            GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");

                            let controller: BaseController | undefined =
                                AssetsMap.get(container);
                            if (controller) {
                                controller.setSelected();
                                UIUtils.addAssetToAllTemplateInstances(
                                    controller as ContainerController, -1
                                );
                            }
                            SelectionManager.applyListenersOnlyToSelection();
                        }
                    })
                    .catch((err) => {
                        console.error("Failed to load particle data:", err);
                        const msg = LoaderUtils.getErrorMessage(err);
                        userAlert("Error loading Particle " + msg);
                    });
            });
    }

    /**
     * Loads the image from filePath into an offscreen canvas, scans pixel rows/columns
     * from all four edges inward to find the tightest non-transparent bounding box,
     * then crops and returns the result as a PNG data URL.
     */
    public static extractTrimmedPng(filePath: string): Promise<string | null> {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => {
                const w = img.naturalWidth;
                const h = img.naturalHeight;
                const src = document.createElement("canvas");
                src.width = w;
                src.height = h;
                const ctx = src.getContext("2d")!;
                ctx.drawImage(img, 0, 0);
                const { data } = ctx.getImageData(0, 0, w, h);

                let top = h, bottom = -1, left = w, right = -1;
                const ALPHA_THRESHOLD = 10; // ignore near-invisible edge pixels (anti-aliasing fringe)
                for (let y = 0; y < h; y++) {
                    for (let x = 0; x < w; x++) {
                        const alpha = data[(y * w + x) * 4 + 3];
                        if (alpha > ALPHA_THRESHOLD) {
                            if (y < top) top = y;
                            if (y > bottom) bottom = y;
                            if (x < left) left = x;
                            if (x > right) right = x;
                        }
                    }
                }

                if (bottom < 0 || right < 0) {
                    reject(new Error("Image is fully transparent."));
                    return;
                }

                // Nothing to crop — bounding box covers the entire image
                if (top === 0 && left === 0 && right === w - 1 && bottom === h - 1) {
                    resolve(null);
                    return;
                }

                const cropW = right - left + 1;
                const cropH = bottom - top + 1;
                const out = document.createElement("canvas");
                out.width = cropW;
                out.height = cropH;
                const outCtx = out.getContext("2d")!;
                outCtx.drawImage(src, left, top, cropW, cropH, 0, 0, cropW, cropH);
                resolve(out.toDataURL("image/png"));
            };
            img.onerror = () => reject(new Error(`Failed to load image: ${filePath}`));
            img.src = `file://${filePath}`;
        });
    }
}