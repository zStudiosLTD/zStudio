import { Button } from "@pixi/ui";
import { Model } from "../Model";
import { ComponentUtils, ComponentSpacing } from "../utils/ComponenetUtils";
import { Panel } from "./Panel";
import * as PIXI from "pixi.js";
import { InputHandler } from "../utils/InputHandler";
import TextInput from "../components/text-input";

export class ApiKeyPanel extends Panel {

    private okBTN: Button | null = null;
    private value: string = "";
    private input: TextInput | null = null;
    private callback: ((key: string) => void) | null = null;
    private onEnterBinded: (() => void) = this.onOkPressed.bind(this);
    private onEscapeBinded: (() => void) = this.onXbuttonClick.bind(this);

    public static override PANEL_NAME: string = "ApiKeyPanel";

    constructor() {
        super(ApiKeyPanel.PANEL_NAME, false);

        let _y = 10;
        let model: Model = Model.getInstance();

        // Placeholder label — updated in show()
        const titleLabel = ComponentUtils.createLabel(this.view, "", _y, true);
        titleLabel.name = "apiKeyTitle";
        _y += ComponentSpacing.LABEL_SPACE;

        const hint = ComponentUtils.createLabel(this.view, "Paste your API key below:", _y, false);
        _y += ComponentSpacing.LABEL_SPACE;

        let keyField = ComponentUtils.createInputField(
            this.view,
            "API Key:",
            _y,
            "",
            () => { model.setInputFocused(ApiKeyPanel.PANEL_NAME, true); },
            (val: string) => { this.value = val; },
            (val: string) => {
                this.value = val;
                model.setInputFocused(ApiKeyPanel.PANEL_NAME, false);
            },
        );
        this.input = keyField.input;
        _y += ComponentSpacing.INPUT_SPACE;

        this.okBTN = ComponentUtils.createButton("Save Key");
        this.view.addChild(this.okBTN.view);
        this.okBTN.view.x = 10;
        this.okBTN.view.y = _y + 10;
        this.okBTN.onPress.connect(() => { this.onOkPressed(); });

        this.setBGSize(540, 180);
    }

    private onOkPressed() {
        const trimmed = this.value.trim();
        if (!trimmed) return;

        let model = Model.getInstance();
        model.setInputFocused(ApiKeyPanel.PANEL_NAME, false);
        InputHandler.getInstance().unregisterForKeyUp(Model.KEYS.ENTER, this.onEnterBinded);
        InputHandler.getInstance().unregisterForKeyUp(Model.KEYS.ESCAPE, this.onEscapeBinded);

        const cb = this.callback;
        this.callback = null;
        this.hidePanel();
        cb?.(trimmed);
    }

    override onXbuttonClick() {
        let model = Model.getInstance();
        model.setInputFocused(ApiKeyPanel.PANEL_NAME, false);
        InputHandler.getInstance().unregisterForKeyUp(Model.KEYS.ENTER, this.onEnterBinded);
        InputHandler.getInstance().unregisterForKeyUp(Model.KEYS.ESCAPE, this.onEscapeBinded);
        this.callback = null;
        super.onXbuttonClick();
    }

    openForInput(title: string, callback: (key: string) => void) {
        let model = Model.getInstance();

        // Update title label
        const titleLabel = this.view.getChildByName("apiKeyTitle") as PIXI.Text | null;
        if (titleLabel) titleLabel.text = title;

        this.value = "";
        this.callback = callback;
        if (this.input) {
            this.input.text = "";
            this.input.focus();
        }

        model.setInputFocused(ApiKeyPanel.PANEL_NAME, true);

        InputHandler.getInstance().regiterForKeyUp(Model.KEYS.ENTER, this.onEnterBinded);
        InputHandler.getInstance().regiterForKeyUp(Model.KEYS.ESCAPE, this.onEscapeBinded);

        this.view.x = (model.renderer!.width - this.view.width) / 2;
        this.view.y = (model.renderer!.height - this.view.height) / 2;
        this.view.visible = true;
    }

    hidePanel() {
        this.view.visible = false;
    }
}
