import { EventDispatcher } from "../EventDispatcher";
import * as PIXI from "pixi.js";
import { Updatables } from "../utils/Updatables";
import { Model } from "../Model";
import { Button } from "@pixi/ui";
import { AssetHolderController } from "../AssetHolderController";
import { SelectionManager } from "../entities/SelectionManager";
import { MouseEvents } from "../Events";
import { GlobalEventDispatcher } from "../GlobalEventDispatcher";
import { ComponentUtils, ComponentSpacing } from "../utils/ComponenetUtils";
import { MathUtils } from "../utils/MathUtils";
import { Ease, Tween } from "../utils/Tween";
import { BaseController } from "../entities/BaseController";
import { AssetsMap } from "../utils/AssetsMap";
import { HierarchyManager } from "../HierarchyManager";
import { ContainerController } from "../entities/ContainerController";
import { StyleUtils } from "../utils/StyleUtils";
import { TextController } from "../entities/TextController";
import { Interactions } from "../Interactions";
import { FloatingToolTip } from "../components/FloatingToolTip";

export class BottomPanel extends EventDispatcher {

    ///general
    public generalControlsView: PIXI.Container = new PIXI.Container();
    private generalButtonsContainer: PIXI.Container = new PIXI.Container();
    private newContainer: Button | undefined;
    private newTxt: Button | undefined;
    private newParticle: Button | undefined;

    //specific
    public assetControlsView: PIXI.Container = new PIXI.Container();
    private assetButtonsContainer: PIXI.Container = new PIXI.Container();

    private breakContainerBTN: Button | null = null;
    private wrapContainerBTN: Button | null = null;
    private focusBTN: Button | null = null;
    private pastePropsBtn: Button | null = null;
    private copyPropsBtn: Button | null = null;
    private duplicateTemplateBTN: Button | null = null;
    savedProps: any;

    constructor(panelName: string) {
        super();
        this.initGeneralControls();
        this.initAssetControls();

        Updatables.addUpdateAble(this);
    }

    private initGeneralControls() {

        let x = 0;
        let spacing = 10;

        let btnAsset: string = "./assets/btns/rotate.png";
        PIXI.Assets.load(btnAsset).then((texture: PIXI.Texture) => {




            let btn: PIXI.Sprite = ComponentUtils.createTextureButton(texture, 0, this.generalButtonsContainer, () => {
                AssetHolderController.getInstance().rotateScreen();
            });
            btn.name = "rotateScreenBtn";
            btn.scale.set(0.1);
            btn.anchor.set(0.5, 0.5);
            ComponentUtils.attachToolTip(btn, "hierarchyPanel.orientation");
            this.rotateBtn(btn);
            GlobalEventDispatcher.getInstance().addEventListener("RESOLUTION_CHANGED", () => {
                this.rotateBtn(btn);
            });
            btn.y += btn.height / 2;
            x += btn.width + spacing;

            let focusOnStageBtn = ComponentUtils.createButton("Focus On Stage");
            this.generalButtonsContainer.addChild(focusOnStageBtn.view);
            focusOnStageBtn.view.x = x;
            focusOnStageBtn.onPress.connect(() => {
                GlobalEventDispatcher.getInstance().dispatchEvent("FOCUS_ON_STAGE");
            });
            x += focusOnStageBtn.view.width + spacing;

            this.newContainer = ComponentUtils.createButton("+ Container");
            this.newContainer.onPress.connect(() => {
                GlobalEventDispatcher.getInstance().dispatchEvent("CREATE_CONTAINER_PRESSED");
            });

            this.generalButtonsContainer.addChild(this.newContainer.view);
            ComponentUtils.attachToolTip(this.newContainer.view, "hierarchyPanel.container");
            this.newContainer.view.x = x;

            x += this.newContainer.view.width + spacing;

            this.newTxt = ComponentUtils.createButton("+ Text Field");
            this.generalButtonsContainer.addChild(this.newTxt.view);
            this.newTxt.view.x = x;
            this.newTxt.onPress.connect(() => {
                GlobalEventDispatcher.getInstance().dispatchEvent("CREATE_TEXTFIELD_PRESSED");
            });
            ComponentUtils.attachToolTip(this.newTxt.view, "hierarchyPanel.textField");
            x += this.newTxt.view.width + spacing;

            this.newParticle = ComponentUtils.createButton("+ Particle");
            this.generalButtonsContainer.addChild(this.newParticle.view);
            this.newParticle.view.x = x;
            ComponentUtils.attachToolTip(this.newParticle.view, "hierarchyPanel.particle");
            this.newParticle.onPress.connect(() => {
                GlobalEventDispatcher.getInstance().dispatchEvent("CREATE_PARTICLE_PRESSED");
            });
            x += this.newParticle.view.width + (spacing * 3);

            this.drawBackground(x, this.generalControlsView);
            this.generalButtonsContainer.x = (this.generalControlsView.width - this.generalButtonsContainer.width) / 2;
            this.generalButtonsContainer.y = (this.generalControlsView.height - this.generalButtonsContainer.height) / 2;
            this.generalControlsView.addChild(this.generalButtonsContainer);

        });

    }

    private drawBackground(width: number, parent: PIXI.Container) {
        let bg = new PIXI.Graphics();
        bg.clear();
        bg.lineStyle(1, StyleUtils.PanelOutlineColor, 1);
        bg.beginFill(StyleUtils.PanelBGColor, 1);
        bg.drawRoundedRect(0, 0, width, 50, 12);
        bg.endFill();
        parent.addChild(bg);
    }





    rotateBtn(btn: PIXI.Sprite) {
        let orientation = AssetHolderController.getInstance().getOrientation();
        let rot: number = 0;
        if (orientation === "landscape") {
            rot = MathUtils.degreesToRads(135); // Rotate 90 degrees for landscape
        } else {
            rot = MathUtils.degreesToRads(45); // No rotation for portrait
        }

        Tween.to(btn, { rotation: rot }, {
            duration: 0.2,
            ease: Ease.sineOut,
        });
        /**/
    }

    ////////
    initAssetControls(): void {

        let x = 0;
        let spacing = 10;
        this.focusBTN = ComponentUtils.createButton("Focus On Item");
        ComponentUtils.attachToolTip(this.focusBTN.view, "attributesPanel.focusOnItem");
        this.assetButtonsContainer!.addChildAt(this.focusBTN.view, 0);
        this.focusBTN.view.on(MouseEvents.POINTER_DOWN, () => {
            let dragTargets: PIXI.Container[] =
                SelectionManager.getInstance().getDragTargets();
            if (dragTargets[0]) {
                GlobalEventDispatcher.getInstance().dispatchEvent("FOCUS_ON_ITEM", dragTargets[0]);
            }
        });

        x += this.focusBTN.view.width + spacing;

        this.breakContainerBTN = ComponentUtils.createButton("Break Asset");
        ComponentUtils.attachToolTip(this.breakContainerBTN.view, "attributesPanel.breakAsset");
        this.assetButtonsContainer.addChildAt(this.breakContainerBTN.view, 0);
        this.breakContainerBTN.view.x = x;
        this.breakContainerBTN.view.on(MouseEvents.POINTER_DOWN, () => {
            Interactions.breakSelection();
        });

        x += this.breakContainerBTN.view.width + spacing;

        this.wrapContainerBTN = ComponentUtils.createButton("Wrap Asset");
        ComponentUtils.attachToolTip(this.wrapContainerBTN.view, "attributesPanel.wrapAsset");
        this.assetButtonsContainer.addChildAt(this.wrapContainerBTN.view, 0);
        this.wrapContainerBTN.view.x = x;
        this.wrapContainerBTN.view.on(MouseEvents.POINTER_DOWN, () => {
            let dragTargets: PIXI.Container[] =
                SelectionManager.getInstance().getDragTargets();

            if (dragTargets[0]) {
                GlobalEventDispatcher.getInstance().dispatchEvent("WRAP_CONTAINER");
            }
        });

        x += this.wrapContainerBTN.view.width + spacing;

        this.copyPropsBtn = ComponentUtils.createButton("Copy Properties");
        ComponentUtils.attachToolTip(this.copyPropsBtn.view, "attributesPanel.copyProperties");
        this.assetButtonsContainer.addChildAt(this.copyPropsBtn.view, 0);
        this.copyPropsBtn.view.x = x;
        this.copyPropsBtn.view.on(MouseEvents.POINTER_DOWN, () => {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            if (dragTargets.length === 1 && dragTargets[0]) {
                let controller: BaseController = AssetsMap.get(dragTargets[0])!;
                this.savedProps = controller.getProps();
                let name = dragTargets[0].name || "asset";
                let type = this.savedProps?.type === "textStyle" ? "Text style" : "Transform";
                FloatingToolTip.createTooltip("attributesPanel.propertiesCopied", undefined, { name, type });
            }

        });

        x += this.copyPropsBtn.view.width + spacing;

        this.pastePropsBtn = ComponentUtils.createButton("Paste Properties");
        ComponentUtils.attachToolTip(this.pastePropsBtn.view, "attributesPanel.pasteProperties");
        this.assetButtonsContainer.addChildAt(this.pastePropsBtn.view, 0);
        this.pastePropsBtn.view.x = x;
        this.pastePropsBtn.view.on(MouseEvents.POINTER_DOWN, () => {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            if (dragTargets.length === 1 && dragTargets[0]) {
                let controller: BaseController = AssetsMap.get(dragTargets[0])!;
                if (this.savedProps) {
                    if (this.savedProps.type === "transform") {
                        let data = this.savedProps.data;
                        let x = data.x;
                        let y = data.y;
                        let scaleX = data.scaleX;
                        let scaleY = data.scaleY;
                        let rotation = data.rotation;
                        let alpha = data.alpha;
                        let pivotX = data.pivotX;
                        let pivotY = data.pivotY;
                        controller.recordOrientation(false);
                        controller.setAlpha(alpha, false, true);
                        controller.setPivot(new PIXI.Point(pivotX, pivotY));
                        controller.setTransform(x, y, rotation, scaleX, scaleY, true, false);
                    }
                    if (this.savedProps.type === "textStyle" && controller instanceof TextController) {
                        (controller as TextController).setStyle(this.savedProps.data as PIXI.TextStyle, true);
                    }

                    //this.savedProps = null;
                }
            }
        });

        x += this.copyPropsBtn.view.width + spacing;

        this.duplicateTemplateBTN = ComponentUtils.createButton("Duplicate to New Template");
        ComponentUtils.attachToolTip(this.duplicateTemplateBTN.view, "attributesPanel.duplicateTemplate");
        this.assetButtonsContainer.addChildAt(this.duplicateTemplateBTN.view, 0);
        this.duplicateTemplateBTN.view.x = x;
        this.duplicateTemplateBTN.view.on(MouseEvents.POINTER_DOWN, () => {
            let dragTargets: PIXI.Container[] =
                SelectionManager.getInstance().getDragTargets();
            if (dragTargets[0]) {
                let hierarchy: PIXI.Container[] =
                    HierarchyManager.getInstance().getHierarchy();
                if (dragTargets.length === 1) {
                    let base_controller: BaseController | undefined = AssetsMap.get(dragTargets[0]);
                    if (base_controller) {
                        if (base_controller instanceof ContainerController) {
                            let controller: ContainerController = base_controller as ContainerController;
                            if (controller.getView() && hierarchy.indexOf(controller.getView()!) != -1) {
                                FloatingToolTip.createTooltip("floatingToolTip.cannot_add_asset_inside_itself");
                                return;
                            }
                            GlobalEventDispatcher.getInstance().dispatchEvent("DUPLICATE_TEMPLATE", controller);
                        }
                    }
                }
            }
        });

        x += this.duplicateTemplateBTN.view.width + spacing;

        this.drawBackground(x, this.assetControlsView);
        this.assetButtonsContainer.x = (this.assetControlsView.width - this.assetButtonsContainer.width) / 2;
        this.assetButtonsContainer.y = (this.assetControlsView.height - this.assetButtonsContainer.height) / 2;
        this.assetControlsView.addChild(this.assetButtonsContainer);

    }

    public update(delta: number) {
        let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
        this.assetControlsView.visible = false;
        if (dragTargets.length > 0) {
            this.assetControlsView.visible = true;
        }
        this.assetControlsView.scale.set(1);
        this.generalControlsView.scale.set(1);
        if (this.assetControlsView.visible) {
            let totalWidth = this.assetControlsView.width + this.generalControlsView.width + 10;
            while (totalWidth > window.innerWidth) {
                this.assetControlsView.scale.x -= 0.01;
                this.assetControlsView.scale.y -= 0.01;
                this.generalControlsView.scale.x -= 0.01;
                this.generalControlsView.scale.y -= 0.01;
                totalWidth = this.assetControlsView.width + this.generalControlsView.width + 10 * this.generalControlsView.scale.x;
            }
            let newX = (window.innerWidth - totalWidth) / 2;
            this.assetControlsView.y = window.innerHeight - this.assetControlsView.height - 5;
            this.assetControlsView.x = newX;

            this.generalControlsView.x = this.assetControlsView.x + this.assetControlsView.width + 10;
            this.generalControlsView.y = window.innerHeight - this.generalControlsView.height - 5;

        }
        else {
            this.generalControlsView.x = (window.innerWidth - this.generalControlsView.width) / 2;
            this.generalControlsView.y = window.innerHeight - this.generalControlsView.height - 5;
        }

    }
}