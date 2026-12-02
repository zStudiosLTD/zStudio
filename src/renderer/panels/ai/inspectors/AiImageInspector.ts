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
import { LoadingSpinner } from "../../../components/LoadingSpinner";
import { PanelsManager } from "../../../PanelsManager";
import { LEONARDO_MODELS, DEFAULT_MODEL_ID, DEFAULT_TRANSPARENT_MODEL_ID, transparentExtraCredits } from "../../../../shared/LeonardoModels";
import { priceFactor, scaledCredits, sizeError, sizePresets, sizeSpecOf } from "../../../../shared/ImageSizes";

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
    /** Output size for text-to-image; offered per model (shared/ImageSizes.ts). */
    private sizeW: number = 1024;
    private sizeH: number = 1024;
    private customSize: boolean = false;
    private mode: AiImageGenMode = AiImageGenMode.TextToImage;
    private sourceImagePath: string = "";
    /** 0.1 = barely changes image, 0.9 = fully rewrites. Inverted to init_strength on send. */
    private promptInfluence: number = 0.65;
    /** When true, skip img2img entirely and use pure text-to-image at source dimensions. */
    private fullReplacement: boolean = false;
    private selectedModelId: string = DEFAULT_MODEL_ID;
    private buyPack: string = "pro";
    private static readonly CUSTOM_SIZE = "Custom size…";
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
        const total = base + (transparent ? transparentExtraCredits(prices, id) : 0);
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

    /** Sizes the selected model can make. Local models get the classic three. */
    private sizeOptions(): { label: string; width: number; height: number }[] {
        if (this.isLocalModelSelected()) return sizePresets(DEFAULT_MODEL_ID).slice(0, 3);
        return sizePresets(this.selectedModelId);
    }

    private allowsCustomSize(): boolean {
        return !this.isLocalModelSelected() && sizeSpecOf(this.selectedModelId).rule.kind === "range";
    }

    /** Keeps the chosen size valid after a model change. */
    private fixSizeForModel(): void {
        if (this.customSize && !this.allowsCustomSize()) this.customSize = false;
        const valid = this.customSize
            ? sizeError(this.selectedModelId, this.sizeW, this.sizeH) === null
            : this.sizeOptions().some((o) => o.width === this.sizeW && o.height === this.sizeH);
        if (!valid) { this.customSize = false; this.sizeW = 1024; this.sizeH = 1024; }
    }

    /** Credits for the current model, size and transparency, or null when unknown / local. */
    private currentCost(transparent: boolean): number | null {
        if (this.isLocalModelSelected()) return null;
        const prices = Model.getInstance().aiPrices;
        const base = prices?.images[this.selectedModelId];
        if (typeof base !== "number") return null;
        const f = priceFactor(this.selectedModelId, this.sizeW, this.sizeH);
        const tb = transparent ? transparentExtraCredits(prices, this.selectedModelId) : 0;
        return scaledCredits(base, f) + (tb ? scaledCredits(tb, f) : 0);
    }

    /** Size dropdown (+ custom width/height on models that take any size) and the cost line. */
    private createSizeControls(_y: number, target: PIXI.Container | null, inputCallback: Function, inputBlurCallback: Function, transparent: boolean): number {
        this.fixSizeForModel();
        const options = this.sizeOptions();
        const labels = options.map((o) => o.label);
        if (this.allowsCustomSize()) labels.push(AiImageInspector.CUSTOM_SIZE);
        const current = this.customSize
            ? AiImageInspector.CUSTOM_SIZE
            : options.find((o) => o.width === this.sizeW && o.height === this.sizeH)?.label ?? labels[0];
        ComponentUtils.createDropdown(this.view!, "Size", labels, _y, current, (v: string) => {
            if (v === AiImageInspector.CUSTOM_SIZE) {
                this.customSize = true;
            } else {
                const o = options.find((x) => x.label === v);
                if (o) { this.customSize = false; this.sizeW = o.width; this.sizeH = o.height; }
            }
            this.dispatchEvent("RE_RENDER", target);
        });
        _y += ComponentSpacing.DROPDOWN_SPACE;

        if (this.customSize) {
            const rule = sizeSpecOf(this.selectedModelId).rule;
            const clamp = (v: number) => rule.kind === "range"
                ? Math.min(rule.max, Math.max(rule.min, Math.round(v / rule.step) * rule.step))
                : v;
            const field = (label: string, get: () => number, set: (v: number) => void) => {
                ComponentUtils.createInputField(
                    this.view!, label, _y, String(get()),
                    () => { inputCallback(); },
                    (v: string) => { const n = parseFloat(v); if (!isNaN(n)) set(n); },
                    (v: string) => {
                        const n = parseFloat(v);
                        set(clamp(isNaN(n) ? get() : n));
                        inputBlurCallback();
                        this.dispatchEvent("RE_RENDER", target);
                    },
                    (delta: number) => { set(clamp(get() + delta * 8)); this.dispatchEvent("RE_RENDER", target); },
                    true
                );
                _y += ComponentSpacing.INPUT_SPACE;
            };
            field(rule.kind === "range" ? `Width (${rule.min}-${rule.max})` : "Width", () => this.sizeW, (v) => { this.sizeW = v; });
            field(rule.kind === "range" ? `Height (${rule.min}-${rule.max})` : "Height", () => this.sizeH, (v) => { this.sizeH = v; });
        }

        const cost = this.currentCost(transparent);
        if (cost !== null) {
            ComponentUtils.createLabel(this.view!, `${this.sizeW}×${this.sizeH} · ${cost} ${cost === 1 ? "credit" : "credits"}`, _y, false);
            _y += ComponentSpacing.LABEL_SPACE;
        }
        return _y;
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
                // ── Size (depends on the model) ───────────────────────────────────
                _y = this.createSizeControls(_y, target, inputCallback, inputBlurCallback, this.transparentBackground && canUseCloud);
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
                    const bad = this.isLocalModelSelected() ? null : sizeError(this.selectedModelId, this.sizeW, this.sizeH);
                    if (bad) { alert(bad); return; }
                    const cost = this.currentCost(this.transparentBackground);
                    confirmText = "Going to generate: " + this.prompt +
                        "\n with size " + this.sizeW + "x" + this.sizeH +
                        "\n Transparent background: " + this.transparentBackground +
                        (cost !== null ? "\n Cost: " + cost + " credits" : "");
                }

                confirm(confirmText) && (() => {
                    let model = Model.getInstance();
                    model.insufficientCredits = false;
                    model.imageGenerationInProgress = true;
                    let dataToSend: AiImageInterface = {
                        prompt: this.prompt,
                        // Image-from-image sends no size: the result follows the source image.
                        ...(this.mode === AiImageGenMode.TextToImage ? { width: this.sizeW, height: this.sizeH } : {}),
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
                _y = this.createBusyRow("Reskinning…", _y);
                ComponentUtils.createLabel(this.view!, `Image ${model.reskinDone + 1} of ${model.reskinTotal}` + (model.localImageProgress ? ` · ${model.localImageProgress}` : ""), _y, false, 0, StyleUtils.MutedTextColor);
                _y += ComponentSpacing.LABEL_SPACE;
                ComponentUtils.createLabel(this.view!, "Each image can take ~30 seconds.", _y, false, 0, StyleUtils.SubtleTextColor);
                _y += ComponentSpacing.LABEL_SPACE;
            } else if (model.imageGenerationInProgress) {
                _y = this.createBusyRow("Generating image…", _y);
                ComponentUtils.createLabel(this.view!, model.localImageProgress || "This can take around 30 seconds.", _y, false, 0, StyleUtils.MutedTextColor);
                _y += ComponentSpacing.LABEL_SPACE;
                ComponentUtils.createLabel(this.view!, "It will be added to your project when ready.\nYou can keep working meanwhile.", _y, false, 0, StyleUtils.SubtleTextColor);
                _y += ComponentSpacing.LABEL_SPACE * 2;
            }

        }


        return startY + _y;
    }


    /** A status line led by a spinner, laid out in the flow so nothing below overlaps it. */
    private createBusyRow(text: string, _y: number): number {
        const label = ComponentUtils.createLabel(this.view!, text, _y, true);
        const spinner = new LoadingSpinner();
        spinner.x = 10 + spinner.extent;
        spinner.y = _y + label.height / 2;
        label.x = spinner.x + spinner.extent + 8;
        this.view!.addChild(spinner);
        return _y + ComponentSpacing.LABEL_SPACE;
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
