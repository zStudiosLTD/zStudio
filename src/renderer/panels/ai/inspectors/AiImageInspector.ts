import { AssetHolderController } from "../../../AssetHolderController";
import { MessageData } from "../../../../electron/PostMessageTypes";
import { BaseController } from "../../../entities/BaseController";
import { ContainerController } from "../../../entities/ContainerController";
import { SpriteController, SpriteType } from "../../../entities/SpriteController";
import { SelectionManager } from "../../../entities/SelectionManager";
import { GlobalEventDispatcher } from "../../../GlobalEventDispatcher";
import { HierarchyManager } from "../../../HierarchyManager";
import { AiImageInterface } from "../../../../Interfaces";
import { Model } from "../../../Model";
import { AssetsMap } from "../../../utils/AssetsMap";
import { ComponentSpacing, ComponentUtils } from "../../../utils/ComponenetUtils";
import { StyleUtils } from "../../../utils/StyleUtils";
import { BaseInspector } from "../../BaseInspector";
import { MainMsgReceiver } from "../../../MainMsgReceiver";
import * as PIXI from "pixi.js";
import { FileDragManager } from "../../../utils/FileDragManager";
import { PanelsManager } from "../../../PanelsManager";
import { LEONARDO_MODELS, DEFAULT_MODEL_ID, DEFAULT_TRANSPARENT_MODEL_ID } from "../../../../shared/LeonardoModels";

const basename = (p: string) => p.replace(/\\/g, '/').split('/').pop() ?? p;

export enum AiImageGenMode {
    TextToImage = "Image from text",
    ImageToImage = "Image from image",
    Reskin = "Reskin image",
};

export class AiImageInspector extends BaseInspector {

    private prompt: string = "";
    private resetTexture: PIXI.Texture | null = null;
    private transparentBackground: boolean = false;
    private currentType: string = "Square";
    private mode: AiImageGenMode = AiImageGenMode.TextToImage;
    private sourceImagePath: string = "";
    /** 0.1 = barely changes image, 0.9 = fully rewrites. Inverted to init_strength on send. */
    private promptInfluence: number = 0.65;
    /** When true, skip img2img entirely and use pure text-to-image at source dimensions. */
    private fullReplacement: boolean = false;
    private selectedModelId: string = DEFAULT_MODEL_ID;
    private buyPack: string = "pro";
    private map: Record<string, { width: number, height: number }> = {
        "Square": { width: 1024, height: 1024 },
        "Rectangle Landscape": { width: 1536, height: 1024 },
        "Rectangle Portrait": { width: 1024, height: 1536 },
    }
    checkRender(target: PIXI.Container<PIXI.DisplayObject> | null, y: number, inputCallback: Function,
        inputBlurCallback: Function): number {
        let isAssetType = false;
        if (!target) {
            let top: PIXI.Container = HierarchyManager.getInstance().getTop();
            if (top) {
                let controller: BaseController = AssetsMap.get(top as PIXI.Container) as BaseController;
                if (controller instanceof ContainerController) {
                    if (controller.type !== "asset") {
                        isAssetType = ContainerController.isAssetType(controller.type);
                    }

                }
            }
            if (!isAssetType) {
                y = this.buildUI(y, target,
                    inputCallback,
                    inputBlurCallback);
            }
        }
        return y;
    }

    /** Leonardo (cloud) models need a signed-in Pro license; local models need neither. */
    private canUseCloud(): boolean {
        const model = Model.getInstance();
        return !!model.loggedIn && PanelsManager.canUseCloudAi(model.licenseFeatures);
    }

    /** Models offered in the dropdown: cloud ones when allowed, then the user's local models. */
    private modelOptions(transparent: boolean): { id: string; name: string }[] {
        const cloud = this.canUseCloud()
            ? LEONARDO_MODELS.filter((m) => !transparent || m.supportsTransparency).map((m) => ({ id: m.id, name: this.withPrice(m.id, m.name, transparent) }))
            : [];
        // Local models can't produce transparent backgrounds.
        const local = transparent ? [] : Model.getInstance().localImageModels.map((m) => ({ id: m.id, name: `${m.name} (local)` }));
        return [...cloud, ...local];
    }

    /** "Lightning XL ⚡ · 2 credits" (plus the transparent-background extra), from the server's live prices. */
    private withPrice(id: string, name: string, transparent: boolean): string {
        const prices = Model.getInstance().aiPrices;
        const base = prices?.images[id];
        if (typeof base !== "number") return name;
        const total = base + (transparent ? prices!.transparentBackgroundCredits ?? 0 : 0);
        return `${name} · ${total} ${total === 1 ? "credit" : "credits"}`;
    }

    private isLocalModelSelected(): boolean {
        return this.selectedModelId.startsWith("local:");
    }

    private createModelDropdown(_y: number, transparent: boolean): number {
        const options = this.modelOptions(transparent);
        if (options.length === 0) return _y;
        if (!options.some((o) => o.id === this.selectedModelId)) {
            const fallback = transparent ? DEFAULT_TRANSPARENT_MODEL_ID : DEFAULT_MODEL_ID;
            this.selectedModelId = options.find((o) => o.id === fallback)?.id ?? options[0].id;
        }
        ComponentUtils.createDropdown(
            this.view!,
            "Model",
            options.map((o) => o.name),
            _y,
            options.find((o) => o.id === this.selectedModelId)!.name,
            (v: string) => {
                const picked = options.find((o) => o.name === v);
                if (picked && picked.id !== this.selectedModelId) {
                    this.selectedModelId = picked.id;
                    // Model-dependent hints (e.g. the local single-source note) follow the choice.
                    this.dispatchEvent("RE_RENDER", null);
                }
            }
        );
        return _y + ComponentSpacing.DROPDOWN_SPACE;
    }

    async loadAssets(): Promise<void> {
        if (this.resetTexture === null) {
            let resetFile: string = "./assets/btns/reset.png";
            await PIXI.Assets.load(resetFile);
            this.resetTexture = PIXI.Assets.get(resetFile);

        }
    }

    buildUI(
        startY: number,
        target: PIXI.Container | null,
        inputCallback: Function,
        inputBlurCallback: Function
    ): number {
        this.view.y = startY;
        this.view.name = "AiImageInspector";

        this.removeAllListenersRecursive(this.view);

        let _y = 0;
        let model = Model.getInstance();
        this.view.visible = true;

        ComponentUtils.createLabel(this.view!, "AI Image Gen", _y, true);
        _y += ComponentSpacing.LABEL_SPACE;

        const canUseCloud = this.canUseCloud();
        const hasLocal = model.localImageModels.length > 0;

        if (!model.loggedIn && !hasLocal) {
            ComponentUtils.createLabel(this.view!, "Sign in to use AI features.", _y, false);
            _y += ComponentSpacing.LABEL_SPACE;
            return startY + _y;
        }

        if (!canUseCloud && hasLocal) {
            ComponentUtils.createLabel(this.view!, "Using your local models.", _y, false);
            _y += ComponentSpacing.LABEL_SPACE;
        } else if (!canUseCloud) {
            ComponentUtils.createLabel(this.view!, "AI Image Generation is a Pro feature.", _y, false);
            _y += ComponentSpacing.LABEL_SPACE;
            const upgradeBtn = ComponentUtils.createButton("Get Cloud AI");
            upgradeBtn.onPress.connect(() => {
                const msg: MessageData = { message: "open_site", payload: "https://zstudiosltd.com/pricing" };
                model.electron!.fromBrowser(msg);
            });
            this.view!.addChild(upgradeBtn.view);
            upgradeBtn.view.x = 10;
            upgradeBtn.view.y = _y;
            _y += ComponentSpacing.BUTTON_SPACE;
            return startY + _y;
        }

        // ── Insufficient credits notice ────────────────────────────────────
        if (model.insufficientCredits) {
            ComponentUtils.createLabel(this.view!, "Not enough credits.", _y, false);
            _y += ComponentSpacing.LABEL_SPACE;

            {
            // Pack selector
            const packs = model.creditPacks;
            if (packs.length > 0) {
                ComponentUtils.createDropdown(
                    this.view!, "Pack",
                    packs.map(p => p.label),
                    _y,
                    packs.find(p => p.id === this.buyPack)?.label ?? packs[1]?.label ?? packs[0].label,
                    (v: string) => {
                        const found = packs.find(p => p.label === v);
                        if (found) this.buyPack = found.id;
                    }
                );
                _y += ComponentSpacing.DROPDOWN_SPACE;
            }

            const buyBtn2 = ComponentUtils.createButton("Buy Credits");
            buyBtn2.onPress.connect(() => {
                model.insufficientCredits = false;
                const msg: MessageData = { message: "buyCredits", payload: this.buyPack };
                model.electron!.fromBrowser(msg);
            });
            this.view!.addChild(buyBtn2.view);
            buyBtn2.view.y = _y;
            buyBtn2.view.x = 10;
            ComponentUtils.attachToolTip(buyBtn2.view, "aiPanel.buyCredits");
            _y += ComponentSpacing.BUTTON_SPACE;
            }
            return startY + _y;
        }

        if (!model.imageGenerationInProgress && !model.aiHierarchyInProgress && !model.reskinInProgress) {
            // ── Mode selector ──────────────────────────────────────────────────
            let dropDown = ComponentUtils.createDropdown(
                this.view!,
                "Mode",
                ["Image from text", "Image from image", "Reskin image"],
                _y,
                this.mode,
                (v: string) => {
                    this.mode = v as AiImageGenMode;
                    this.dispatchEvent("RE_RENDER", target);
                }
            );
            ComponentUtils.attachToolTip(dropDown[1], "aiPanel.header");
            _y += ComponentSpacing.DROPDOWN_SPACE;

            // ── Prompt / style description ─────────────────────────────────────
            const promptLabel = this.mode === AiImageGenMode.ImageToImage ? "Style / theme description:" : "Generate Image:";
            let promptCallback = (v: string) => { this.prompt = v; };

            let inputField = ComponentUtils.createInputField(
                this.view!,
                promptLabel,
                _y,
                this.prompt,
                () => { inputCallback(); },
                (v: string) => { promptCallback(v); },
                (v: string) => { promptCallback(v); inputBlurCallback(); },
                null,
                false, false, null, StyleUtils.multiLineTextInputObjComponent
            );
            _y += inputField.input.height + (ComponentSpacing.INPUT_SPACE)/2;

            if (this.mode === AiImageGenMode.TextToImage) {
                // ── Size dropdown (text-to-image only) ───────────────────────────
                ComponentUtils.createDropdown(
                    this.view!,
                    "Square",
                    ["Square", "Rectangle Landscape", "Rectangle Portrait"],
                    _y,
                    this.currentType,
                    (v: string) => { this.currentType = v; }
                );
                _y += ComponentSpacing.DROPDOWN_SPACE;

                // Local models can't make transparent backgrounds, so the toggle is cloud-only.
                if (canUseCloud) {
                    ComponentUtils.createToggle(
                        this.view!,
                        "Transparent Background",
                        _y,
                        this.transparentBackground,
                        (v: boolean) => {
                            this.transparentBackground = v;
                            this.dispatchEvent("RE_RENDER", target);
                        }
                    );
                    _y += ComponentSpacing.TOGGLE_SPACE;
                }

                _y = this.createModelDropdown(_y, this.transparentBackground && canUseCloud);
            } else if (this.mode === AiImageGenMode.Reskin) {
                // ── Reskin image ─────────────────────────────────────────
                const dragTargets = SelectionManager.getInstance().getDragTargets();
                const imagePaths = this.collectImagePaths(dragTargets);
                const count = imagePaths.length;
                if (count === 0) {
                    ComponentUtils.createLabel(this.view!, "No images found in current selection.", _y, false);
                    _y += ComponentSpacing.LABEL_SPACE;
                } else {
                    ComponentUtils.createLabel(this.view!, `${count} unique image(s) found in selection.`, _y, false);
                    _y += ComponentSpacing.LABEL_SPACE;
                }

                // ── Ignore source toggle ──────────────────────────────────────
                ComponentUtils.createToggle(
                    this.view!,
                    "Ignore source completely (random layout)",
                    _y,
                    this.fullReplacement,
                    (v: boolean) => { this.fullReplacement = v; this.dispatchEvent("RE_RENDER", target); }
                );
                _y += ComponentSpacing.TOGGLE_SPACE;

                // ── Prompt influence slider (hidden when ignoring source) ─────
                if (!this.fullReplacement) {
                    ComponentUtils.createLabel(this.view!, "Tip: max = changes content, keeps perspective", _y, false);
                    _y += ComponentSpacing.LABEL_SPACE;
                    ComponentUtils.createSlider(
                        this.view!,
                        "low=keep source style, max=full new image",
                        0.1, 0.9,
                        this.promptInfluence,
                        _y,
                        false,
                        () => { },
                        (v: number) => { this.promptInfluence = v; },
                        () => { }
                    );
                    _y += ComponentSpacing.SLIDER_SPACE;
                }

                if (canUseCloud) {
                    ComponentUtils.createToggle(
                        this.view!,
                        "Transparent Background",
                        _y,
                        this.transparentBackground,
                        (v: boolean) => { this.transparentBackground = v; this.dispatchEvent("RE_RENDER", target); }
                    );
                    _y += ComponentSpacing.TOGGLE_SPACE;
                }

                _y = this.createModelDropdown(_y, this.transparentBackground && canUseCloud);
            } else {
                // ── Image from image: auto-detect sources from selection ──────
                const imgFromImgDragTargets = SelectionManager.getInstance().getDragTargets();
                const imgFromImgPaths = this.collectImagePaths(imgFromImgDragTargets);
                if (imgFromImgPaths.length > 0) {
                    this.sourceImagePath = imgFromImgPaths[0];
                    const maxShow = 3;
                    imgFromImgPaths.slice(0, maxShow).forEach((p, i) => {
                        ComponentUtils.createLabel(this.view!, `Source ${i + 1}: ${basename(p)}`, _y, false);
                        _y += ComponentSpacing.LABEL_SPACE;
                    });
                    if (imgFromImgPaths.length > maxShow) {
                        ComponentUtils.createLabel(this.view!, `+${imgFromImgPaths.length - maxShow} more image(s)`, _y, false);
                        _y += ComponentSpacing.LABEL_SPACE;
                    }
                    // Local runners take a single init image (cloud models can blend several).
                    if (imgFromImgPaths.length > 1 && this.isLocalModelSelected()) {
                        ComponentUtils.createLabel(this.view!, "Local models use only Source 1.\nSelect one image, or pick a cloud model\nto blend several.", _y, false);
                        _y += ComponentSpacing.LABEL_SPACE * 3;
                    }
                } else {
                    this.sourceImagePath = "";
                    ComponentUtils.createLabel(this.view!, "No image found in selection.", _y, false);
                    _y += ComponentSpacing.LABEL_SPACE;
                }

                // ── Prompt influence slider ──────────────────────────────────
                // Low  = source image is preserved closely  (high init_strength sent to API)
                // High = prompt rewrites strongly; at max, perspective/layout is still preserved
                ComponentUtils.createLabel(this.view!, "Tip: max = changes content, keeps perspective", _y, false);
                _y += ComponentSpacing.LABEL_SPACE;
                ComponentUtils.createSlider(
                    this.view!,
                    "low=keep source style, max=full new image",
                    0.1, 0.9,
                    this.promptInfluence,
                    _y,
                    false,
                    () => { },
                    (v: number) => { this.promptInfluence = v; },
                    () => { }
                );
                _y += ComponentSpacing.SLIDER_SPACE;

                if (canUseCloud) {
                    ComponentUtils.createToggle(
                        this.view!,
                        "Transparent Background",
                        _y,
                        this.transparentBackground,
                        (v: boolean) => { this.transparentBackground = v; this.dispatchEvent("RE_RENDER", target); }
                    );
                    _y += ComponentSpacing.TOGGLE_SPACE;
                }

                _y = this.createModelDropdown(_y, this.transparentBackground && canUseCloud);
            }

            // ── Generate / Re-skin button ─────────────────────────────────────
            const btnLabel = this.mode === AiImageGenMode.Reskin ? "Reskin image" : "Generate Image";
            let btn = ComponentUtils.createButton(btnLabel);
            btn.view.x = 10;
            this.view!.addChild(btn.view);
            btn.onPress.connect(() => {

                if (this.mode === AiImageGenMode.Reskin) {
                    const dragTargets = SelectionManager.getInstance().getDragTargets();
                    const imagePaths = this.collectImagePaths(dragTargets);
                    if (imagePaths.length === 0) {
                        alert("No images found in the current selection.");
                        return;
                    }
                    if (!this.prompt) {
                        alert("Please enter a style/theme description.");
                        return;
                    }
                    if (!confirm(`Reskin ${imagePaths.length} image(s) with theme:\n"${this.prompt}"\nTransparent: ${this.transparentBackground}`)) return;
                    let model = Model.getInstance();
                    model.insufficientCredits = false;
                    model.reskinInProgress = true;
                    model.reskinDone = 0;
                    model.reskinTotal = imagePaths.length;
                    // Lock every sprite controller (and its parent container) that is
                    // about to be replaced so it cannot be moved or edited mid-process.
                    model.reskinPaths = new Set(imagePaths);
                    for (const container of dragTargets) {
                        const ctrl = AssetsMap.get(container);
                        if (ctrl) ctrl.isLocked = true;
                    }
                    const msg: MessageData = {
                        message: "reskinSelection",
                        payload: {
                            images: imagePaths,
                            prompt: this.prompt,
                            modelId: this.selectedModelId,
                            transparentBackground: this.transparentBackground,
                            initStrength: this.fullReplacement ? 0 : Math.max(0.1, Math.min(0.9, 1.0 - this.promptInfluence)),
                        }
                    };
                    model.electron!.fromBrowser(msg);
                    this.dispatchEvent("RE_RENDER", target);
                    return;
                }



                let confirmText: string;
                if (this.mode === AiImageGenMode.ImageToImage) {
                    const imgFromImgDragTargetsBtn = SelectionManager.getInstance().getDragTargets();
                    const imgFromImgPathsBtn = this.collectImagePaths(imgFromImgDragTargetsBtn);

                    if (imgFromImgPathsBtn.length === 0) {
                        alert("No image found in the current selection. Please select an asset containing an image.");
                        return;
                    }

                    const names = imgFromImgPathsBtn.map(basename).join(", ");
                    confirmText = `Image from image (${imgFromImgPathsBtn.length} source${imgFromImgPathsBtn.length > 1 ? "s" : ""}):\nTheme: ${this.prompt}\nSources: ${names}\nTransparent: ${this.transparentBackground}`;
                    if (imgFromImgPathsBtn.length > 1 && this.isLocalModelSelected()) {
                        confirmText += `\n\nThe local model will use only ${basename(imgFromImgPathsBtn[0])}.`;
                    }

                    // Store for send below
                    this.sourceImagePath = imgFromImgPathsBtn[0];
                    (this as any)._pendingSourcePaths = imgFromImgPathsBtn;
                } else {
                    confirmText = "Going to generate: " + this.prompt +
                        "\n with size " + this.map[this.currentType].width + "x" + this.map[this.currentType].height +
                        "\n Transparent background: " + this.transparentBackground;
                }

                confirm(confirmText) && (() => {
                    let model = Model.getInstance();
                    model.insufficientCredits = false;
                    model.imageGenerationInProgress = true;
                    let dataToSend: AiImageInterface = {
                        prompt: this.prompt,
                        width: this.map[this.currentType].width,
                        height: this.map[this.currentType].height,
                        transparentBackground: this.transparentBackground,
                        modelId: this.selectedModelId,
                        ...(this.mode === AiImageGenMode.ImageToImage && {
                            sourceImagePaths: (this as any)._pendingSourcePaths ?? [this.sourceImagePath],
                            sourceImagePath: this.sourceImagePath,
                            // Invert: high promptInfluence → low init_strength (more change).
                            initStrength: Math.max(0.1, Math.min(0.9, 1.0 - this.promptInfluence)),
                        }),
                    } as AiImageInterface;
                    const messageData: MessageData = { message: "imagePrompt", payload: dataToSend };
                    model.electron!.fromBrowser(messageData);
                    this.dispatchEvent("RE_RENDER", target);
                })();

            });
            btn.view.y = _y;
            _y += ComponentSpacing.BUTTON_SPACE;
        }
        else {
            if (model.reskinInProgress) {
                ComponentUtils.createLabel(this.view!, "Reskinning... Please wait.", _y, false);
                _y += ComponentSpacing.LABEL_SPACE;
                ComponentUtils.createLabel(this.view!, `Processing image ${model.reskinDone + 1} of ${model.reskinTotal}...` + (model.localImageProgress ? ` ${model.localImageProgress}` : ""), _y, false);
                _y += ComponentSpacing.LABEL_SPACE;
                ComponentUtils.createLabel(this.view!, "Each image can take ~30 seconds.", _y, false);
                _y += ComponentSpacing.LABEL_SPACE * 2;

                let spinner = new PIXI.Graphics();
                spinner.lineStyle(4, 0x999999, 1);
                spinner.arc(0, 0, 20, 0, Math.PI * 1.5);
                spinner.x = 120;
                spinner.y = _y + 30;
                this.view!.addChild(spinner);
                let rotation = 0;
                const animate = () => {
                    rotation += 0.1;
                    if (spinner && !spinner.destroyed) {
                        spinner.rotation = rotation;
                        requestAnimationFrame(animate);
                    }
                };
                animate();
            } else if (model.imageGenerationInProgress) {
                ComponentUtils.createLabel(this.view!, "Image generation in progress... Please wait.", _y, false);
                _y += ComponentSpacing.LABEL_SPACE;
                ComponentUtils.createLabel(this.view!, model.localImageProgress || "This can take around 30 seconds.", _y, false);
                _y += ComponentSpacing.LABEL_SPACE;
                ComponentUtils.createLabel(this.view!, "Once the image is ready,\n it will be automatically added to your project.", _y, false);
                _y += ComponentSpacing.LABEL_SPACE * 2;
                ComponentUtils.createLabel(this.view!, "You can continue working on\n other parts of your project while waiting.", _y, false);
                _y += ComponentSpacing.LABEL_SPACE * 2;

                let spinner = new PIXI.Graphics();
                spinner.lineStyle(4, 0x999999, 1);
                spinner.arc(0, 0, 20, 0, Math.PI * 1.5);
                spinner.x = 120;
                spinner.y = _y + 30;
                this.view!.addChild(spinner);


                let rotation = 0;
                const animate = () => {
                    rotation += 0.1;
                    if (spinner && !spinner.destroyed) {
                        spinner.rotation = rotation;
                        requestAnimationFrame(animate);
                    }


                };
                animate();
            }

        }


        return startY + _y;
    }


    /** Recursively walks containers and collects unique filePaths from SpriteControllers. */
    private collectImagePaths(containers: PIXI.Container[]): string[] {
        const pathSet = new Set<string>();
        const walk = (c: PIXI.Container) => {
            const ctrl = AssetsMap.get(c);
            if (ctrl instanceof SpriteController && (ctrl as SpriteController).filePath) {
                pathSet.add((ctrl as SpriteController).filePath!);
            }
            for (const child of c.children) {
                walk(child as PIXI.Container);
            }
        };
        for (const c of containers) walk(c);
        return [...pathSet];
    }

}
