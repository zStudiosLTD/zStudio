
import * as PIXI from "pixi.js";
import { MySlider } from "../../../components/MySlider";
import TextInput from "../../../components/text-input";
import { BaseController } from "../../../entities/BaseController";
import { AssetType, ContainerController } from "../../../entities/ContainerController";
import { SpriteController } from "../../../entities/SpriteController";
import { GlobalEventDispatcher } from "../../../GlobalEventDispatcher";
import { HierarchyManager } from "../../../HierarchyManager";
import { Model } from "../../../Model";
import { ComponentSpacing, ComponentUtils } from "../../../utils/ComponenetUtils";
import { TemplatesManager } from "../../../utils/TemplatesManager";
import { UIUtils } from "../../../utils/UIUtils";
import { BaseInspector } from "../../BaseInspector";
import { MathUtils } from "../../../utils/MathUtils";
import { MyRadioBtn } from "../../../components/MyRadioBtn";
import { SpineController } from "../../../entities/SpineController";
import { SelectionManager } from "../../../entities/SelectionManager";
import { ParticleController } from "../../../entities/ParticleController";
import { TextController } from "../../../entities/TextController";
import { AssetsMap } from "../../../utils/AssetsMap";
import { Button } from "@pixi/ui";
import { MouseEvents } from "../../../Events";
import { Updatables } from "../../../utils/Updatables";
import { OrientationUtils } from "../../../utils/OrientationUtils";
import { ToolTip } from "../../../components/ToolTip";

export class OrientationInspector extends BaseInspector {
    private copyOrientationBTN: Button | null = null;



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
        this.view.y = startY;
        this.view.name = "OrientationInspector";

        this.target = target;


        let _y = 0;
        let model = Model.getInstance();
        let sc: BaseController | null = null;
        let cc: ContainerController | null = null;
        let name = "";
        let x = 0;
        let y = 0;
        let rot = 0;
        let size = "";
        let sX = 0;
        let width = 0;
        let height = 0;
        let sY = 0;
        let alpha = 0;
        if (target) {
            sc = AssetsMap.get(target!) ?? null;
            cc = sc as ContainerController;
            name = target!.name || "";
            x = target!.x;
            y = target!.y;
            rot = MathUtils.radiansToDegrees(target!.rotation);
            sX = target!.scale.x;
            sY = target!.scale.y;
            width = target!.width;
            height = target!.height;
            alpha = target!.alpha;
            size = target!.width + "x" + target!.height;
        }
        this.removeAllListenersRecursive(this.view);



        if (!target) {
            return startY;
        }
        let controller: BaseController = AssetsMap.get(target as PIXI.Container) as BaseController;

        if (target instanceof PIXI.AnimatedSprite || (SpriteController.isSprite(target!) && (controller as SpriteController).type === "img") || SpineController.isSpine(target!) || TextController.isText(target!) || controller instanceof ParticleController) {
            return startY;
        }

        let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
        let orientationsEqual = true;
        for (let i = 0; i < dragTargets.length; i++) {
            let dragTarget = dragTargets[i];
            let controller: BaseController = AssetsMap.get(dragTarget as PIXI.Container) as BaseController;
            let equal: boolean = OrientationUtils.areOrientationPropsEqual(controller);
            if (!equal) {
                orientationsEqual = false;
                break;
            }
        }

        if (orientationsEqual) {
            return startY;
        }

        
        this.view.visible = true;
        ComponentUtils.createSectionToggle(
            this.view,
            "Orientation:",
            _y,
            Model.PANEL_SECTIONS.orientation,
            (v: boolean) => {

                Model.PANEL_SECTIONS.orientation = v;
                this.dispatchEvent("RE_RENDER", target);

            }
        );

        _y += ComponentSpacing.SECTION_SPACE;
        if (!Model.PANEL_SECTIONS.orientation) {
            return _y + startY;
        }
        

        this.copyOrientationBTN = ComponentUtils.createButton("Imprint Orientation");
        ComponentUtils.attachToolTip(this.copyOrientationBTN.view, "attributesPanel.imprintOrientation");
        this.view.addChild(this.copyOrientationBTN.view);
        this.copyOrientationBTN.view.y = _y;
        this.copyOrientationBTN.view.x = 10;
        this.copyOrientationBTN.view.on(MouseEvents.POINTER_DOWN, () => {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            for (let i = 0; i < dragTargets.length; i++) {
                GlobalEventDispatcher.getInstance().dispatchEvent("COPY_ORIENTATION", dragTargets[i]);
                this.dispatchEvent("RE_RENDER", dragTargets[i]);
            }
            ToolTip.hoveringOverTarget = null;

        });

        _y += ComponentSpacing.BUTTON_SPACE;

        return startY + _y;
    }

}
