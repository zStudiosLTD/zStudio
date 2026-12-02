import { Button } from "@pixi/ui";
import { ContainerController } from "../entities/ContainerController";
import { Model } from "../Model";
import { ComponentUtils, ComponentSpacing } from "../utils/ComponenetUtils";
import { UIUtils } from "../utils/UIUtils";
import { Panel } from "./Panel";
import * as PIXI from "pixi.js";
import { TemplatesManager } from "../utils/TemplatesManager";
import { InputHandler } from "../utils/InputHandler";
import TextInput from "../components/text-input";
import { AssetHolderController } from "../AssetHolderController";
import { DebugUtils } from "../../DebugUtils";

export class ResolutionPanel extends Panel {

    private okBTN: Button | null = null;
    private focused: boolean = false;
    private newWidth: number = 0;
    private newHeight: number = 0;
    private inputX: TextInput | null = null;
    private inputY: TextInput | null = null;

    public static override PANEL_NAME: string = "ResolutionPanel";

    constructor(panelName: string) {
        super(panelName, false);
        let _y = 10;
        let resolution = AssetHolderController.getInstance().getResolution();
        let inputX = ComponentUtils.createInputField(
            this.view!,
            "width:",
            _y,
            resolution.x.toString(),
            () => {

            },
            (val: string) => {
                this.newWidth = parseInt(val);
                DebugUtils.log("new width: " + this.newWidth);
            },
            (val: string) => {
                this.newWidth = parseInt(val);
                DebugUtils.log("new width: " + this.newWidth);
            }, (delta: number) => {
                this.newWidth += delta;
                if (this.newWidth < 0) {
                    this.newWidth = 0;
                }
            }, true, true
        );
        this.inputX = inputX.input;
        _y += ComponentSpacing.INPUT_SPACE;
        let inputY = ComponentUtils.createInputField(
            this.view!,
            "height:",
            _y,
            resolution.y.toString(),
            () => {

            },
            (val: string) => {
                this.newHeight = parseInt(val);
                DebugUtils.log("new height: " + this.newHeight);
            },
            (val: string) => {
                this.newHeight = parseInt(val);
                DebugUtils.log("new height: " + this.newHeight);

            }, (delta: number) => {
                this.newHeight += delta;
                if (this.newHeight < 0) {
                    this.newHeight = 0;
                }
            }, true, true
        );
        this.inputY = inputY.input;
        _y += ComponentSpacing.INPUT_SPACE;
        this.okBTN = ComponentUtils.createButton("Set Resolution");
        this.view.addChild(this.okBTN.view);
        this.okBTN.view.x = 10;
        this.okBTN.view.y = _y;
        this.okBTN.onPress.connect(() => {
            let accept: boolean = true;

            if (!this.focused) {
                return;
            }
            let w = this.newWidth;
            let h = this.newHeight;
            if (isNaN(w) || isNaN(h) || w <= 0 || h <= 0) {
                accept = false;
            }
            if (w === 0 || h === 0) {
                accept = false;
            }
            if (w === resolution.x && h === resolution.y) {
                accept = false;
            }
            if (this.newHeight > this.newWidth) {
                w = this.newHeight;
                h = this.newWidth;
            }

            if (accept) {
                this.focused = false;
                AssetHolderController.getInstance().setResolution(w, h);
                this.onXbuttonClickBinded();
            }

        });
        _y += ComponentSpacing.BUTTON_SPACE;
        this.setBGSize(350, _y);

    }

    override onXbuttonClick() {
        let model = Model.getInstance();
        model.setInputFocused(ResolutionPanel.PANEL_NAME, false);
        super.onXbuttonClick();
    }

    render() {
        let model = Model.getInstance();
        model.setInputFocused(ResolutionPanel.PANEL_NAME, true);
        this.inputX!.focus();
        this.inputY!.focus();
        this.focused = true;
        this.view.x = (Model.getInstance().renderer!.width - this.view.width) / 2;
        this.view.y = (Model.getInstance().renderer!.height - this.view.height) / 2;
    }

}