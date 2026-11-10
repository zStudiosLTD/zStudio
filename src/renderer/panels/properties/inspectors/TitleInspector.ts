import * as PIXI from "pixi.js";
import { BaseInspector } from "../../BaseInspector";
import { BaseController } from "../../../entities/BaseController";
import { Model } from "../../../Model";
import { ContainerController } from "../../../entities/ContainerController";
import { ComponentSpacing, ComponentUtils } from "../../../utils/ComponenetUtils";
import { StyleUtils } from "../../../utils/StyleUtils";
import { HierarchyManager } from "../../../HierarchyManager";
import { AssetsMap } from "../../../utils/AssetsMap";
import { SelectionManager } from "../../../entities/SelectionManager";
import { ParticleController } from "../../../entities/ParticleController";
import { SpineController } from "../../../entities/SpineController";
import { SpriteController, SpriteType } from "../../../entities/SpriteController";
import { TextController } from "../../../entities/TextController";
import { AssetType } from "./../../../entities/ContainerController";

export class TitleInspector extends BaseInspector {


    checkRender(
        target: PIXI.Container<PIXI.DisplayObject> | null,
        y: number,
        inputCallback: Function,
        inputBlurCallback: Function
    ): number {

        let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
        if (dragTargets.length === 1) {
            y = this.buildUI(y, target, inputCallback, inputBlurCallback);
        }

        return y;
    }

    buildUI(
        startY: number,
        target: PIXI.Container | null,
        inputCallback: Function,
        inputBlurCallback: Function
    ) {

        this.startY = startY;
        this.view.y = startY;
        let y = 0;
        this.target = target;
        this.view.name = "TitleInspector";


        let model: Model = Model.getInstance();

        this.removeAllListenersRecursive(this.view);
        this.view.y = startY;
        this.view.visible = true;

        let childType = this.getChildType(target!);
        if (childType) {
            y += ComponentSpacing.LABEL_SPACE;
            ComponentUtils.createLabel(this.view, childType, y, true, 14, 0xffffff);
            y += ComponentSpacing.LABEL_SPACE+10;
        }



        return y + this.startY;
    }



    private getChildType(target: PIXI.Container): string | null {

        if (target instanceof PIXI.AnimatedSprite) {
            return null;
        }
        if (TextController.isText(target!)) {
            return "Text";
        }
        if (SpriteController.isSprite(target!) && !TextController.isText(target!)) {
            return "Image";
        }
        if (SpineController.isSpine(target!)) {
            return "Spine";
        }
        if (ParticleController.isParticle(target)) {
            return "Particle";
        }

        let children = target?.children;
        if (!children) return "Wrapper";
        for (let i = 0; i < children.length; i++) {
            let child = children[i] as PIXI.Container;
            if (TextController.isText(child!)) {
                return "Text wrapper";
            }
            if (SpriteController.isSprite(child!) && !TextController.isText(child!)) {
                return "Image wrapper";
            }
            if (SpineController.isSpine(child!)) {
                return "Spine wrapper";
            }

            if (ParticleController.isParticle(child)) {
                return "Particle wrapper";
            }
            if (child instanceof PIXI.AnimatedSprite) {
                return "Animated Sprite wrapper";
            }
        }

        return "Wrapper";
    }
}
