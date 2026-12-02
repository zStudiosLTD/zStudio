import { ContainerController } from "../../../entities/ContainerController";
import { GraphicsController } from "../../../entities/GraphicsController";
import { SelectionManager } from "../../../entities/SelectionManager";
import { GlobalEventDispatcher } from "../../../GlobalEventDispatcher";
import { HierarchyManager } from "../../../HierarchyManager";
import { Model } from "../../../Model";
import { AssetsMap } from "../../../utils/AssetsMap";
import { ComponentUtils, ComponentSpacing } from "../../../utils/ComponenetUtils";
import { TemplatesManager } from "../../../utils/TemplatesManager";
import { BaseInspector } from "../../BaseInspector";
import * as PIXI from "pixi.js";

export class MaskInspector extends BaseInspector {


    checkRender(
        target: PIXI.Container<PIXI.DisplayObject> | null,
        y: number,
        inputCallback: Function,
        inputBlurCallback: Function
    ): number {
        y = this.buildUI(
            y,
            target,
            inputCallback,
            inputBlurCallback
        );

        return y;
    }

    buildUI(
        startY: number,
        target: PIXI.Container | null,
        inputCallback: Function,
        inputBlurCallback: Function
    ): number {
        this.startY = startY;
        this.view.y = startY;
        this.removeAllListenersRecursive(this.view);
        let y = 0;
        this.view.visible = false;

        const dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
        if (dragTargets.length !== 1) {
            return startY;
        }

        let parent = dragTargets[0].parent;
        if (parent === null) {
            return startY;
        }

        let controller:ContainerController = AssetsMap.get(target!) as ContainerController;
        if(!controller)
        {
            return startY;
        }

        let currentMask = target?.mask;
        let currentMaskName = "None";
        if (currentMask) {
            currentMaskName = (currentMask as PIXI.Container)!.name!;
        }
        let syblings = parent.children;
        let maskOptions: string[] = [];
        for (let i = 0; i < syblings.length; i++) {
            let sibling = syblings[i];
            if (sibling === dragTargets[0]) {
                continue;
            }
            if (sibling instanceof PIXI.Container) {
                if(sibling.name === "crosshair")
                {
                    continue;
                }
                maskOptions.push(sibling!.name!);
            }
        }


        if (maskOptions.length === 0) {
            return startY;
        }
        maskOptions.unshift("none");
        this.view.visible = true;

        ComponentUtils.createSectionToggle(
        this.view,
        "Mask:",
        y,
        Model.PANEL_SECTIONS.mask,
        (v: boolean) => {

            Model.PANEL_SECTIONS.mask = v;
            this.dispatchEvent("RE_RENDER", target);

        }
        );

        y += ComponentSpacing.SECTION_SPACE;
        if (!Model.PANEL_SECTIONS.mask) {
        return y + startY;
        }
        
        ComponentUtils.createDropdown(
            this.view,
            "Mask",
            maskOptions,
            y,
            currentMaskName,
            (selectedName: string) => {
                let sybling = parent.getChildByName(selectedName);
                controller.setMask(sybling as PIXI.Container, true);
                inputCallback();
            },
            {
                previewCallback: (v: string) => {
                    let sybling = parent.getChildByName(v) as PIXI.Container;
                    if (sybling) {
                        GraphicsController.hoverHighlightTarget = sybling ?? null;
                    }
                },
                cancelCallback: () => {
                    GraphicsController.hoverHighlightTarget = null;
                },
                customList: true,
                isFont: false,
            }

        );
        y += ComponentSpacing.DROPDOWN_SPACE;


        return y + startY;
    }
}