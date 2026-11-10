import * as PIXI from "pixi.js";
import { MySlider } from "./../../../components/MySlider";
import TextInput from "./../../../components/text-input";
import { BaseController } from "./../../../entities/BaseController";
import { ContainerController } from "./../../../entities/ContainerController";
import { SpriteController, SpriteType } from "./../../../entities/SpriteController";
import { GlobalEventDispatcher } from "./../../../GlobalEventDispatcher";
import { HierarchyManager } from "./../../../HierarchyManager";
import { Model } from "./../../../Model";
import { ComponentSpacing, ComponentUtils } from "./../../../utils/ComponenetUtils";
import { TemplatesManager } from "./../../../utils/TemplatesManager";
import { UIUtils } from "./../../../utils/UIUtils";
import { BaseInspector } from "../../BaseInspector";
import { MathUtils } from "./../../../utils/MathUtils";
import { MyRadioBtn } from "./../../../components/MyRadioBtn";
import { SpineController } from "./../../../entities/SpineController";
import { SelectionManager } from "./../../../entities/SelectionManager";
import { ParticleController } from "./../../../entities/ParticleController";
import { LoaderUtils } from "./../../../utils/LoaderUtils";
import * as PIXISpine3 from "@pixi-spine/runtime-3.8";
import * as PIXISpine4 from "@pixi-spine/all-4.0";
import * as PIXISpine3Base from "@pixi-spine/base";
import { AssetsMap } from "./../../../utils/AssetsMap";
import { StyleUtils } from "./../../../utils/StyleUtils";
import { MouseEvents } from "./../../../Events";
import { TextController } from "./../../../entities/TextController";

export class ZIndexInspector extends BaseInspector {
    filPathField: TextInput = null as any;
    private resetTexture: PIXI.Texture | null = null;
    public widthField: TextInput = null as any;
    public heightField: TextInput = null as any;
    private onPlusClickBound: any = this.onPlusClick.bind(this);
    private onMinusClickBound: any = this.onMinusClick.bind(this);

    checkRender(
        target: PIXI.Container<PIXI.DisplayObject> | null,
        y: number,
        inputCallback: Function,
        inputBlurCallback: Function
    ): number {
        let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();

        if (dragTargets.length === 1) {
            y = this.buildUI(
                y,
                target,
                inputCallback,
                inputBlurCallback
            );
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
        this.view.name = "ZIndexInspector";

        this.target = target;
        let _y = 0;

        if (target) {
            if (target instanceof PIXI.AnimatedSprite || TextController.isText(target) || SpineController.isSpine(target!) || SpriteController.isSprite(target) || ParticleController.isParticle(target)) {
                this.view.visible = false;
                return startY;
            }
        }

        this.view.visible = true;

        this.removeAllListenersRecursive(this.view);

        const txt = ComponentUtils.createLabel(this.view, "z-index", _y, true);

        const plusBTN = ComponentUtils.drawPlus();
        plusBTN.name = "plusBTN";
        this.view.addChild(plusBTN);
        plusBTN.on(MouseEvents.POINTER_DOWN, this.onPlusClickBound);
        plusBTN.y = _y;
        plusBTN.x = txt.x + txt.width + 10;
        plusBTN.scale.set(0.8);
        ComponentUtils.attachToolTip(plusBTN, "hierarchyPanel.plusBTN");


        const minusBTN = ComponentUtils.drawMinus();
        minusBTN.name = "minusBTN";
        minusBTN.on(MouseEvents.POINTER_DOWN, this.onMinusClickBound);
        this.view.addChild(minusBTN);
        minusBTN.y = _y ;
        minusBTN.x = plusBTN.x + plusBTN.width + 5;
        minusBTN.scale.set(0.8);
        ComponentUtils.attachToolTip(minusBTN, "hierarchyPanel.minusBTN");

        _y += ComponentSpacing.BUTTON_SPACE;

        return _y + startY;
    }

    private onPlusClick(e: any): void {
        let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
        if (dragTargets && dragTargets[0].parent) {
            GlobalEventDispatcher.getInstance().dispatchEvent(
                "ITEM_HIERARCHY_CHANGED", { child: dragTargets[0], dir: "up" }
            );
        }
    }

    private onMinusClick(e: any): void {
        let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
        if (dragTargets[0] && dragTargets[0].parent) {
            GlobalEventDispatcher.getInstance().dispatchEvent(
                "ITEM_HIERARCHY_CHANGED", { child: dragTargets[0], dir: "down" }
            );


        }
    }

}
