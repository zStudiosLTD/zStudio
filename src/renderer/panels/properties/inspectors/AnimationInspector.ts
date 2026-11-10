import TextInput from "../../../components/text-input";
import { BaseController } from "../../../entities/BaseController";
import { BoneController } from "../../../entities/BoneController";
import { ContainerController } from "../../../entities/ContainerController";
import { GraphicsController } from "../../../entities/GraphicsController";
import { SelectionManager } from "../../../entities/SelectionManager";
import { GlobalEventDispatcher } from "../../../GlobalEventDispatcher";
import { HierarchyManager } from "../../../HierarchyManager";
import { Model } from "../../../Model";
import { AssetsMap } from "../../../utils/AssetsMap";
import { BonesMap } from "../../../utils/BonesMap";
import { ComponentUtils, ComponentSpacing } from "../../../utils/ComponenetUtils";
import { TemplatesManager } from "../../../utils/TemplatesManager";
import { BaseInspector } from "../../BaseInspector";
import * as PIXI from "pixi.js";

export class AnimationInspector extends BaseInspector {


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
        let model = Model.getInstance();
        let p: PIXI.DisplayObject = HierarchyManager.getInstance().getTop();
        let topAsset: PIXI.Container = p as PIXI.Container;
        let topAssetController: ContainerController | undefined = AssetsMap.get(topAsset) as ContainerController;
        this.view.visible = false;

        if (topAssetController && topAssetController.type === "animation") {
            this.view.visible = true;

            ComponentUtils.createLabel(this.view, "Animation Options", y, true);
            y += ComponentSpacing.LABEL_SPACE;

            let totalAnimsLen: number = TemplatesManager.getTotalChildrenAnimsLength(topAssetController.templateName);
            let cuePoints: Map<number, string> | undefined = TemplatesManager.getCuePoints(topAssetController.templateName);

            let cCallback = (v: string) => {
                if (cuePoints) {
                    if (!v || v.trim() === "") {
                        cuePoints.delete(model.currentFrame);
                    }
                    else {
                        cuePoints.set(model.currentFrame, v);
                    }
                }
            }

            if (cuePoints && model.currentFrame <= totalAnimsLen) {


                ComponentUtils.createLabel(this.view, "frame: " + model.currentFrame, y, true);
                y += ComponentSpacing.LABEL_SPACE;
                ComponentUtils.createInputField(
                    this.view!,
                    "cue point: ",
                    y,
                    cuePoints.get(model.currentFrame) || "",
                    () => {
                        inputCallback();
                    },
                    (v: string) => {
                        cCallback(v);
                    },
                    (v: string) => {
                        cCallback(v);
                        inputBlurCallback();
                    }


                );
                y += ComponentSpacing.INPUT_SPACE;
            }
            /*
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            if (dragTargets.length === 1) {
                let dragTarget = dragTargets[0];
                let controller = AssetsMap.get(dragTarget) as ContainerController;
                let parent = dragTarget.parent;
                let childrenNames: string[] = [];
                if (parent) {
                    for (let i = 0; i < parent.children.length; i++) {
                        let c = parent.children[i];
                        if (c !== dragTarget && AssetsMap.get(c as PIXI.Container) instanceof ContainerController) {
                            childrenNames.push(c.name!);
                        }
                    }
                }
                childrenNames.unshift("none");
                let boneController = BonesMap.get(dragTarget);
                if(!boneController)
                {
                    boneController = new BoneController(dragTarget);
                }
                let parentBoneName = boneController && boneController.getParentBone() ? boneController.getParentBone()!.getView()?.name : "none";
                
                ComponentUtils.createLabel(this.view, dragTarget.name + "", y, true);
                y += ComponentSpacing.LABEL_SPACE;
                let l = ComponentUtils.createDropdown(
                    this.view!,
                    "Parent Bone :",
                    childrenNames,
                    y,
                    parentBoneName!,
                    (v: string) => {

                        if(v === "none")
                        {
                            boneController!.setParentBone(null);
                        }
                        else{
                            let newParentBone = parent.getChildByName(v) as PIXI.Container;
                            if (newParentBone) {
                                let newParentBoneController = BonesMap.get(newParentBone) as BoneController;
                                if (!newParentBoneController) {
                                    newParentBoneController = new BoneController(newParentBone);
                                }
                                boneController.setParentBone(newParentBone);
                            }
                            else {
                                boneController.setParentBone(null);
                            }
                        }
                        
                    },{
                        previewCallback: (v: string) => {
                            let newParentBone = parent.getChildByName(v) as PIXI.Container;
                            if (newParentBone) {
                                GraphicsController.hoverHighlightTarget = newParentBone ?? null;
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
            }
            */
        }
        return y + startY;
    }
}