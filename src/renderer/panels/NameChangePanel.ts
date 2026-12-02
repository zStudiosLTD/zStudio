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
import { FloatingToolTip } from "../components/FloatingToolTip";

export class NameChangePanel extends Panel {

    private okBTN: Button | null = null;
    private oldTemplateName: string = "";
    private focused: boolean = false;
    private newString: string = "";
    private input: TextInput | null = null;

    public static override PANEL_NAME: string = "NameChange";
    private callback: ((newTemplateName: string) => void) | null = null;
    constructor(panelName: string) {
        super(panelName, false);
        let _y = 10;
        let model: Model = Model.getInstance();
        let nameField = ComponentUtils.createInputField(
            this.view!,
            "name:",
            _y,
            this.oldTemplateName,
            () => {
                model.setInputFocused(NameChangePanel.PANEL_NAME, true);
            },
            (val: string) => {
                val = val.charAt(0).toUpperCase() + val.slice(1);
                this.newString = val;
                model.setInputFocused(NameChangePanel.PANEL_NAME, false);
            },
            (val: string) => {
                val = val.charAt(0).toUpperCase() + val.slice(1);
                this.newString = val;
                model.setInputFocused(NameChangePanel.PANEL_NAME, false);
            },
        );
        this.input = nameField.input;
        _y += ComponentSpacing.INPUT_SPACE;
        this.okBTN = ComponentUtils.createButton("Rename");
        this.view.addChild(this.okBTN.view);
        this.okBTN.view.x = 10;
        this.okBTN.view.y = _y + 10;
        this.okBTN.onPress.connect(() => {
            let accept: boolean = true;

            if (!this.callback) {
                return;
            }
            if (!this.focused) {
                return;
            }
            if (this.oldTemplateName === this.newString || this.newString.trim() === "") {
                accept = false;
                return;
            }
            let alreadyExists: boolean = TemplatesManager.exists(this.newString);
            if (alreadyExists) {
                FloatingToolTip.createTooltip("floatingToolTip.template_name_exists");
                accept = false;
            }
            if (accept) {
                this.focused = false;
                let model = Model.getInstance();
                model.setInputFocused(NameChangePanel.PANEL_NAME, false);
                this.callback(this.newString);
                this.onXbuttonClickBinded();
                this.callback = null;
            }

        });
        this.setBGSize(500, 150);

    }


    override onXbuttonClick() {
        let model = Model.getInstance();
        model.setInputFocused(NameChangePanel.PANEL_NAME, false);
        super.onXbuttonClick();
    }

    render(oldTemplateName: string, callback: (newTemplateName: string) => void) {
        let model = Model.getInstance();
        model.setInputFocused(NameChangePanel.PANEL_NAME, true);
        this.input!.text = oldTemplateName;
        this.callback = callback;
        this.input!.focus();
        this.focused = true;
        this.oldTemplateName = oldTemplateName;
        this.view.x = (Model.getInstance().renderer!.width - this.view.width) / 2;
        this.view.y = (Model.getInstance().renderer!.height - this.view.height) / 2;
    }

}