import { PanelsManager } from "../../PanelsManager";
import * as PIXI from "pixi.js";
import { GlobalEventDispatcher } from "../../GlobalEventDispatcher";
import { Model } from "../../Model";
import { AiAuthInspector } from "./inspectors/AiAuthInspector";
import { AiImageInspector } from "./inspectors/AiImageInspector";
import { Panel } from "../Panel";
import { ComponentSpacing, ComponentUtils } from "../../utils/ComponenetUtils";
import { AiChatOverlay } from "../../AiChatOverlay";

export class AiPanel extends Panel {

    public static override PANEL_NAME: string = "AI";

    private aiAuthInspector: AiAuthInspector = new AiAuthInspector();
    private aiImageInspector: AiImageInspector = new AiImageInspector();
    private chatBtnView: PIXI.Container | null = null;
    private onResolutionChangedBinded = () => { this.render(); };

    constructor() {
        super("AI");
        this.centerContent = true;
        const model = Model.getInstance();
        if (model.stage) {
            this.aiAuthInspector.init();
            this.contents.addChild(this.aiAuthInspector.view);

            this.aiAuthInspector.addEventListener("RE_RENDER", () => {
                this.render();
                this.updateVScrollbar(false);
            });

            this.aiImageInspector.addEventListener("RE_RENDER", () => {
                this.render();
                this.updateVScrollbar(false);
            });
            this.aiImageInspector.init();
            this.contents.addChild(this.aiImageInspector.view);

            GlobalEventDispatcher.getInstance().addEventListener("RESOLUTION_CHANGED", this.onResolutionChangedBinded);

            this.renderContents();
            this.setBGSize(285, 500);
            this.updateVScrollbar(false);
        }
    }

    inputCallback() {
        Model.getInstance().setInputFocused("AI", true);
    }

    blurCallback() {
        Model.getInstance().setInputFocused("AI", false);
    }

    public render(): void {
        this.renderContents();
        this.setBGSize(this.bgW, this.bgH);
        this.updateVScrollbar(false);
    }

    private async renderContents(): Promise<void> {
        this.aiAuthInspector.view.visible = false;
        this.aiImageInspector.view.visible = false;

        let y = 0;
        y = this.aiAuthInspector.buildUI(y, null, this.inputCallback.bind(this), this.blurCallback.bind(this));
        y = this.aiImageInspector.buildUI(y, null, this.inputCallback.bind(this), this.blurCallback.bind(this));

        // ── AI Chat button (only when logged in with AI access) ───────────────
        const model = Model.getInstance();
        if (this.chatBtnView && !this.chatBtnView.destroyed) {
            this.chatBtnView.removeFromParent();
        }
        this.chatBtnView = null;

        if (model.loggedIn && PanelsManager.canUseAiChat(model.licenseFeatures)) {
            const chatBtn = ComponentUtils.createButton("Open AI Chat");
            chatBtn.onPress.connect(() => AiChatOverlay.getInstance().toggle());
            this.contents.addChild(chatBtn.view);
            chatBtn.view.x = 10;
            chatBtn.view.y = y;
            this.chatBtnView = chatBtn.view;
            y += ComponentSpacing.BUTTON_SPACE;
        }

        this.heightMarker.y = y + 20;
    }

    public override destroy(): void {
        GlobalEventDispatcher.getInstance().removeEventListener("RESOLUTION_CHANGED", this.onResolutionChangedBinded);
        super.destroy();
    }
}

