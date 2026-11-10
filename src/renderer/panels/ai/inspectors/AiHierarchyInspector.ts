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
                ComponentUtils.createLabel(this.view!, "Generating hierarchy...", _y, false);
                _y += ComponentSpacing.LABEL_SPACE;
                ComponentUtils.createLabel(this.view!, "If images were requested, each one", _y, false);
                _y += ComponentSpacing.LABEL_SPACE;
                ComponentUtils.createLabel(this.view!, "is generated after the layout — this", _y, false);
                _y += ComponentSpacing.LABEL_SPACE;
                ComponentUtils.createLabel(this.view!, "may take up to a minute.", _y, false);
                _y += ComponentSpacing.LABEL_SPACE;

                // Spinning indicator
                const spinner = new PIXI.Graphics();
                spinner.lineStyle(4, 0x999999, 1);
                spinner.arc(0, 0, 20, 0, Math.PI * 1.5);
                spinner.x = 120;
                spinner.y = _y + 30;
                this.view!.addChild(spinner);

                const animate = () => {
                    if (spinner && !spinner.destroyed) {
                        spinner.rotation += 0.1;
                        requestAnimationFrame(animate);
                    }
                };
                animate();

                _y += ComponentSpacing.LABEL_SPACE * 3;
            }

        }

        return startY + _y;
    }
}
