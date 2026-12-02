import { LoadingSpinner } from "../../../components/LoadingSpinner";
import { MessageData } from "../../../../electron/PostMessageTypes";
import { ContainerController } from "../../../entities/ContainerController";
import { BaseController } from "../../../entities/BaseController";
import { HierarchyManager } from "../../../HierarchyManager";
import { Model } from "../../../Model";
import { AssetsMap } from "../../../utils/AssetsMap";
import { ComponentSpacing, ComponentUtils } from "../../../utils/ComponenetUtils";
import { StyleUtils } from "../../../utils/StyleUtils";
import { BaseInspector } from "../../BaseInspector";
import * as PIXI from "pixi.js";

export class AiHierarchyInspector extends BaseInspector {

    private prompt: string = "";

    checkRender(
        target: PIXI.Container<PIXI.DisplayObject> | null,
        y: number,
        inputCallback: Function,
        inputBlurCallback: Function
    ): number {
        // Show only when no specific asset is selected (same logic as AiImageInspector)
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
                y = this.buildUI(y, target, inputCallback, inputBlurCallback);
            }
        }
        return y;
    }

    buildUI(
        startY: number,
        target: PIXI.Container | null,
        inputCallback: Function,
        inputBlurCallback: Function
    ): number {
        this.view.y = startY;
        this.view.name = "AiHierarchyInspector";

        this.removeAllListenersRecursive(this.view);

        let _y = 0;
        const model = Model.getInstance();
        this.view.visible = true;

        ComponentUtils.createLabel(this.view!, "AI Hierarchy Builder", _y, true);
        _y += ComponentSpacing.LABEL_SPACE;

        if (!model.aiHierarchyInProgress && !model.imageGenerationInProgress) {
            const promptCallback = (v: string) => { this.prompt = v; };

            ComponentUtils.createInputField(
                this.view!,
                "Describe your layout:",
                _y,
                this.prompt,
                () => { inputCallback(); },
                (v: string) => { promptCallback(v); },
                (v: string) => {
                    promptCallback(v);
                    inputBlurCallback();
                },
                null,
                false, false, null,
                StyleUtils.multiLineTextInputObjComponent
            );
            _y += ComponentSpacing.INPUT_SPACE * 2;

            const btn = ComponentUtils.createButton("Generate Hierarchy");
            this.view!.addChild(btn.view);
            btn.onPress.connect(() => {
                if (!this.prompt || this.prompt.trim() === "") {
                    return;
                }
                model.aiHierarchyInProgress = true;
                const messageData: MessageData = {
                    message: "aiHierarchyPrompt",
                    payload: this.prompt
                };
                model.electron!.fromBrowser(messageData);
                this.dispatchEvent("RE_RENDER", target);
            });
            btn.view.y = _y;
            _y += ComponentSpacing.BUTTON_SPACE;
        } else {
            if (model.aiHierarchyInProgress) {
                const label = ComponentUtils.createLabel(this.view!, "Generating hierarchy…", _y, true);
                const spinner = new LoadingSpinner();
                spinner.x = 10 + spinner.extent;
                spinner.y = _y + label.height / 2;
                label.x = spinner.x + spinner.extent + 8;
                this.view!.addChild(spinner);
                _y += ComponentSpacing.LABEL_SPACE;
                ComponentUtils.createLabel(this.view!, "If images were requested, each one\nis generated after the layout — this\nmay take up to a minute.", _y, false, 0, StyleUtils.SubtleTextColor);
                _y += ComponentSpacing.LABEL_SPACE * 2;
            }

        }

        return startY + _y;
    }
}
