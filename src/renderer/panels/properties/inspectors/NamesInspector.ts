import * as PIXI from "pixi.js";
import { MySlider } from "./../../../components/MySlider";
import TextInput from "./../../../components/text-input";
import { BaseController } from "./../../../entities/BaseController";
import { AssetType, ContainerController } from "./../../../entities/ContainerController";
import { SpriteController } from "./../../../entities/SpriteController";
import { GlobalEventDispatcher } from "./../../../GlobalEventDispatcher";
import { HierarchyManager } from "./../../../HierarchyManager";
import { Model } from "./../../../Model";
import { ComponentSpacing, ComponentUtils } from "./../../../utils/ComponenetUtils";
import { TemplatesManager } from "./../../../utils/TemplatesManager";
import { UIUtils } from "./../../../utils/UIUtils";
import { BaseInspector } from "./../../BaseInspector";
import { MathUtils } from "./../../../utils/MathUtils";
import { MyRadioBtn } from "./../../../components/MyRadioBtn";
import { SpineController } from "./../../../entities/SpineController";
import { SelectionManager } from "./../../../entities/SelectionManager";
import { ParticleController } from "./../../../entities/ParticleController";
import { TextController } from "./../../../entities/TextController";
import { AssetsMap } from "./../../../utils/AssetsMap";
import { PanelsManager } from "./../../../PanelsManager";
import { FloatingToolTip } from "./../../../components/FloatingToolTip";
import { duplicateToAnimatedSprite, isConvertingToSprite } from "./../../../utils/AnimationToSprite";

export class NamesInspector extends BaseInspector {

    instanceNameField: TextInput | null = null;
    templateField: TextInput = null as any;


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
        this.view.name = "NamesInspector";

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

        if (target instanceof PIXI.AnimatedSprite || SpriteController.isSprite(target!) || SpineController.isSpine(target!) || TextController.isText(target!)) {
            this.view.visible = false;
            return startY;
        }
        this.view.visible = true;
        let controller: BaseController = AssetsMap.get(target as PIXI.Container) as BaseController;


        if (target && !this.isSingleType(target) && !this.isParentOfSingleType(target)) {
            let controller: BaseController = AssetsMap.get(
                target as PIXI.Container
            ) as BaseController;
            if (controller instanceof ContainerController) {
                let assetTypes: AssetType[] = [];
                for (let i = 0; i < ContainerController.assetTypes.length; i++) {
                    let at = ContainerController.assetTypes[i];
                    if (at !== "none" && at !== "animatedSprite") {
                        assetTypes.push(at);
                    }
                }
                let l = ComponentUtils.createDropdown(
                    this.view!,
                    "Type",
                    assetTypes,
                    _y,
                    controller.type,
                    (v: string) => {

                        let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
                        if (dragTargets.length === 0) {
                            return;
                        }
                        for (let i = 0; i < dragTargets.length; i++) {
                            let t: PIXI.Container = dragTargets[i];
                            let c: BaseController = AssetsMap.get(t) as BaseController;
                            if (c instanceof ContainerController) {
                                c.type = v as AssetType;
                                //DebugUtils.log("Selected value: ", v);
                                GlobalEventDispatcher.getInstance().dispatchEvent(
                                    "PROPERTIES_CHANGED",
                                    { target: t!, recordUndo: false }
                                );
                                this.dispatchEvent("RE_RENDER", t);
                            }
                        }

                    }
                );
                ComponentUtils.attachToolTip(l[1], "attributesPanel.assetType");
                _y += ComponentSpacing.DROPDOWN_SPACE;
            }
            
        }

        if (controller instanceof ContainerController) {
            if (controller.type === "animation") {
                let playOnStart = controller.getPlayOnStartValue();
                let l = ComponentUtils.createToggle(
                    this.view,
                    "Play On Start",
                    _y,
                    controller.getPlayOnStartValue(),
                    (val: boolean) => {
                        controller.setPlayOnStartValue(val);
                        this.dispatchEvent("RE_RENDER", target);
                    }
                );
                ComponentUtils.attachToolTip(l.toggle.view, "attributesPanel.playOnStart");
                if(playOnStart)
                {
                    let t = ComponentUtils.createToggle(
                        this.view,
                        "Loop",
                        _y,
                        controller.getLoopingValue(),
                        (val: boolean) => {
                            controller.setLoopingValue(val, true);
                            this.dispatchEvent("RE_RENDER", target);
                        }
                    );
                    t.label.x += 120;
                    t.toggle.view.x += 120;
                    ComponentUtils.attachToolTip(t.toggle.view, "attributesPanel.looping");
                }
                
                _y += ComponentSpacing.TOGGLE_SPACE + 10;

                const toSpriteBtn = ComponentUtils.createButton(isConvertingToSprite() ? "Rendering frames…" : "Duplicate to Animated Sprite");
                this.view!.addChild(toSpriteBtn.view);
                toSpriteBtn.view.y = _y;
                toSpriteBtn.onPress.connect(async () => {
                    if (isConvertingToSprite()) return;
                    const label = (toSpriteBtn.view as any).label as PIXI.Text | undefined;
                    if (label) label.text = "Rendering frames…";
                    try {
                        const newCtrl = await duplicateToAnimatedSprite(controller);
                        this.dispatchEvent("RE_RENDER", newCtrl.getView() ?? null);
                    } catch (e: any) {
                        console.error("Duplicate to Animated Sprite failed:", e);
                        alert("Duplicate to Animated Sprite failed: " + (e?.message || e));
                        if (label && !label.destroyed) label.text = "Duplicate to Animated Sprite";
                    }
                });
                ComponentUtils.attachToolTip(toSpriteBtn.view, "attributesPanel.animationToSprite");
                _y += ComponentSpacing.BUTTON_SPACE;
            }
        }

        //"btn"
        //asset
        if (controller instanceof ContainerController) {

            if (!(controller instanceof ParticleController)) {
                let obj: { toggle: MyRadioBtn, label: PIXI.Text } = ComponentUtils.createToggle(
                    this.view,
                    "Guide",
                    _y,
                    controller.guide,
                    () => {

                        let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
                        if (dragTargets.length === 0) {
                            return;
                        }
                        for (let i = 0; i < dragTargets.length; i++) {
                            let t: PIXI.Container = dragTargets[i];
                            let controller: BaseController = AssetsMap.get(t) as BaseController;
                            if (controller) {
                                controller.guide = (!controller.guide);
                                GlobalEventDispatcher.getInstance().dispatchEvent(
                                    "PROPERTIES_CHANGED",
                                    { target: t, recordUndo: false }
                                );
                            }
                        }
                    });

                ComponentUtils.attachToolTip(obj.toggle.view, "attributesPanel.guide");

                obj = ComponentUtils.createToggle(
                    this.view,
                    "Editor Only",
                    _y,
                    controller.editorOnly,
                    () => {

                        let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
                        if (dragTargets.length === 0) {
                            return;
                        }
                        for (let i = 0; i < dragTargets.length; i++) {
                            let t: PIXI.Container = dragTargets[i];
                            let controller: BaseController = AssetsMap.get(t) as BaseController;
                            if (controller) {
                                controller.editorOnly = (!controller.editorOnly);
                                GlobalEventDispatcher.getInstance().dispatchEvent(
                                    "PROPERTIES_CHANGED",
                                    { target: t, recordUndo: false }
                                );
                            }
                        }
                    });

                obj.toggle.view.x += 75;
                obj.label.x += 75;
                ComponentUtils.attachToolTip(obj.toggle.view, "attributesPanel.editor_only");
            }

            let obj: { toggle: MyRadioBtn, label: PIXI.Text } = ComponentUtils.createToggle(
                this.view,
                "Lock",
                _y,
                controller.isLocked,
                () => {

                    let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
                    if (dragTargets.length === 0) {
                        return;
                    }
                    for (let i = 0; i < dragTargets.length; i++) {
                        let t: PIXI.Container = dragTargets[i];
                        let controller: BaseController = AssetsMap.get(t) as BaseController;
                        if (controller) {
                            controller.isLocked = (!controller.isLocked);
                        }
                    }
                    GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
                });

            obj.toggle.view.x += 180;
            obj.label.x += 180;
            ComponentUtils.attachToolTip(obj.toggle.view, "attributesPanel.locked");

            _y += ComponentSpacing.TOGGLE_SPACE;

            let usedInCodeObj: { toggle: MyRadioBtn, label: PIXI.Text } = ComponentUtils.createToggle(
                this.view,
                "Used In Code",
                _y,
                controller.getUsedInCode(),
                () => {

                    let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
                    if (dragTargets.length === 0) {
                        return;
                    }
                    for (let i = 0; i < dragTargets.length; i++) {
                        let t: PIXI.Container = dragTargets[i];
                        let c: BaseController = AssetsMap.get(t) as BaseController;
                        if (c instanceof ContainerController) {
                            c.setUsedInCode(!c.getUsedInCode());
                            GlobalEventDispatcher.getInstance().dispatchEvent(
                                "PROPERTIES_CHANGED",
                                { target: t, recordUndo: false }
                            );
                        }
                    }
                });

            ComponentUtils.attachToolTip(usedInCodeObj.toggle.view, "attributesPanel.usedInCode");

        }
        _y += ComponentSpacing.TOGGLE_SPACE;

        let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
        if ((!(SpineController.isSpine(target!))) && !(controller instanceof ParticleController)) {
            if (dragTargets.length === 1) {

                let nameInputCallback = (v: string) => {
                    let name = target!.name;

                    //if (name !== target!.name) {
                    let found = false;
                    let topAsset: PIXI.Container =
                        target.parent as PIXI.Container;
                    if (topAsset.children) {
                        for (let i = 0; i < topAsset.children.length; i++) {
                            let child = topAsset.children[i] as PIXI.Container;
                            if (child.name === v && child != target) {
                                FloatingToolTip.createTooltip("floatingToolTip.name_must_be_unique");
                                found = true;
                                break;
                            }
                        }
                    }
                    if (!found && this.validateName(target, v)) {

                        const targetController: BaseController = AssetsMap.get(target!) as BaseController;
                        targetController.setName(v, true, true);


                    }
                    else {
                        this.instanceNameField!.text = name!;
                    }
                }


                let instanceObj = ComponentUtils.createInputField(
                    this.view!,
                    "name:",
                    _y,
                    name,
                    () => {
                        inputCallback();
                    },
                    (v: string) => {

                        nameInputCallback(v);
                        //}
                    },
                    (v: string) => {
                        nameInputCallback(v);
                        inputBlurCallback();
                    }
                    , null, false, false
                );
                this.instanceNameField = instanceObj.input;
                ComponentUtils.attachToolTip(instanceObj.header, "attributesPanel.instance");
                _y += ComponentSpacing.INPUT_SPACE;
            }



            if (cc && cc.templateName) {
                let templateCallback = (val: string) => {
                    val = val.charAt(0).toUpperCase() + val.slice(1);
                    let accept: boolean = true;
                    if (cc.templateName === val || val.trim() === "") {
                        accept = false;
                        return;
                    }

                    let alreadyExists: boolean = TemplatesManager.exists(val);
                    if (alreadyExists) {
                        accept = false;
                        FloatingToolTip.createTooltip("floatingToolTip.template_name_exists");
                    }
                    if (accept) {
                        TemplatesManager.replaceName(cc.templateName, val);
                        this.templateField!.text = val;
                    } else {
                        this.templateField!.text = cc.templateName;
                    }
                };
                ComponentUtils.createLabel(this.view, "Template Section", _y, true);
                _y += ComponentSpacing.LABEL_SPACE;
                let templateObj = ComponentUtils.createInputField(
                    this.view!,
                    "template:",
                    _y,
                    cc.templateName,
                    () => {
                        inputCallback();
                    },
                    (val: string) => {
                        templateCallback(val);
                    },
                    (val: string) => {
                        templateCallback(val);
                        inputBlurCallback();
                    },

                );
                this.templateField = templateObj.input;
                ComponentUtils.attachToolTip(templateObj.header, "attributesPanel.template");
                _y += ComponentSpacing.INPUT_SPACE;

            }


        }


        return startY + _y;
    }

    private isSingleType(target: PIXI.Container): boolean {
        if (SpriteController.isSprite(target) || SpineController.isSpine(target) || TextController.isText(target) || ParticleController.isParticle(target)) {
            return true;
        }
        return false;
    }

    //if this is a parent of an image, sprite or spine
    private isParentOfSingleType(target: PIXI.Container): boolean {
        let children = target?.children;
        for(let i = 0; i < children.length; i++) {
            let child = children[i] as PIXI.Container;
            if (SpriteController.isSprite(child!) || SpineController.isSpine(child!) || TextController.isText(child!) || ParticleController.isParticle(child) || child instanceof PIXI.AnimatedSprite) {
                return true;
            }
        }

        return false;
    }

    private validateName(target: PIXI.Container, name: string): boolean {
        let controller: BaseController = AssetsMap.get(target as PIXI.Container) as BaseController;
        if (name.trim() === "") {
            return false;
        }
        if (name === "crosshair") {
            FloatingToolTip.createTooltip("floatingToolTip.reserved_word_crosshair");
            return false;
        }
        if (name === "label") {
            let children = target?.children;
            for (let i = 0; i < children.length; i++) {
                let child = children[i] as PIXI.Container;
                let childController: BaseController = AssetsMap.get(child as PIXI.Container) as BaseController;
                if (childController instanceof TextController) {
                    FloatingToolTip.createTooltip("floatingToolTip.reserved_word_label");
                    return false;
                }
            }
        }
        return true;
    }
}
