import { Model } from "../Model";
import { ComponentSpacing, ComponentUtils } from "../utils/ComponenetUtils";
import { InputHandler } from "../utils/InputHandler";
import { UIUtils } from "../utils/UIUtils";
import { Panel } from "./Panel";
import * as PIXI from "pixi.js";

export class PopUpPanel extends Panel {

    private confirmFunction: Function | null = null;
    private cancelFunction: Function | null = null;
    private onEnterPressedBinded: (() => void) | null = this.onConfirmPressed?.bind(this);
    private onEscapePressedBinded: (() => void) | null = this.onXbuttonClick?.bind(this);

    public static override PANEL_NAME: string = "PopUpPanel";

    constructor(panelName: string, message: string, confirmFnctn: Function, cancelFnctn: Function) {
        super(panelName, false);
        this.confirmFunction = confirmFnctn;
        this.cancelFunction = cancelFnctn;
        let w: number = 500;
        const padding = 20;
        let y = 50;
        let model = Model.getInstance();
        model.setInputFocused(PopUpPanel.PANEL_NAME, true);
        let txt = ComponentUtils.createLabel(this.contents, message, y, true, 0, null, w - padding * 2);
        txt.x = (w - txt.width) / 2; // Center the text
        y += txt.height + ComponentSpacing.LABEL_SPACE;
        let btn = ComponentUtils.createButton("Proceed");
        this.contents.addChild(btn.view);
        btn.onPress.connect(() => {
            this.onConfirmPressed();
        });

        let btn1 = ComponentUtils.createButton("Cancel");
        this.contents.addChild(btn1.view);
        btn1.onPress.connect(() => {
            this.onXbuttonClick();
        });
        btn1.view.x = btn.view.width + 10; // Position next to the first button

        let btnsContainer = new PIXI.Container();
        btnsContainer.addChild(btn.view);
        btnsContainer.addChild(btn1.view);
        this.contents.addChild(btnsContainer);
        btnsContainer.x = (w - btn.view.width - btn1.view.width - 10) / 2; // Center the buttons
        btnsContainer.y = y;

        y += ComponentSpacing.BUTTON_SPACE;
        const maxH = window.innerHeight * 0.8;
        let h = Math.min(Math.max(200, y + padding), maxH);
        this.setBGSize(w, h);
        this.view.x = (window.innerWidth - this.view.width) / 2;
        this.view.y = (window.innerHeight - this.view.height) / 2;
        this.show();

        InputHandler.getInstance().regiterForKeyUp(
            Model.KEYS.ENTER,
            this.onEnterPressedBinded!
        );

        InputHandler.getInstance().regiterForKeyUp(
            Model.KEYS.ESCAPE,
            this.onEscapePressedBinded!
        );

    }

    private onConfirmPressed() {
        let model = Model.getInstance();
        model.setInputFocused(PopUpPanel.PANEL_NAME, false);
        InputHandler.getInstance().unregisterForKeyUp(
            Model.KEYS.ENTER,
            this.onEnterPressedBinded!
        );
        InputHandler.getInstance().unregisterForKeyUp(
            Model.KEYS.ESCAPE,
            this.onEscapePressedBinded!
        );
        this.confirmFunction?.();
    }

    override onXbuttonClick() {
        let model = Model.getInstance();
        model.setInputFocused(PopUpPanel.PANEL_NAME, false);
        InputHandler.getInstance().unregisterForKeyUp(
            Model.KEYS.ENTER,
            this.onEnterPressedBinded!
        );
        InputHandler.getInstance().unregisterForKeyUp(
            Model.KEYS.ESCAPE,
            this.onEscapePressedBinded!
        );
        this.cancelFunction?.();
    }


}