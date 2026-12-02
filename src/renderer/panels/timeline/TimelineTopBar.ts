import { BaseController } from "../../entities/BaseController";
import { ContainerController } from "../../entities/ContainerController";
import { SelectionManager } from "../../entities/SelectionManager";
import { EventDispatcher } from "../../EventDispatcher";
import { MouseEvents } from "../../Events";
import { HierarchyManager } from "../../HierarchyManager";
import { Model } from "../../Model";
import TextInput from "../../components/text-input";
import { AssetProps, TimeLineAsset } from "../../TimelineAsset";
import { ComponentUtils } from "../../utils/ComponenetUtils";
import { EaseUtils } from "../../utils/EaseUtils";
import * as PIXI from "pixi.js";
import { TemplatesManager } from "../../utils/TemplatesManager";
import { AssetsMap } from "../../utils/AssetsMap";
import { MessageData } from "../../../electron/PostMessageTypes";
import { GlobalEventDispatcher } from "../../GlobalEventDispatcher";
import { Container, FederatedPointerEvent, Graphics, Point } from "pixi.js";
import { StyleUtils } from "../../utils/StyleUtils";
import { Timeline } from "./Timeline";
import { TimelinePanel } from "./TimelinePanel";
export class TimelineTopBar extends EventDispatcher {

    private onToggleMultiSelectPivotResetBinded: ((e: any) => void) | null = null;

    topMenu: PIXI.Graphics | null = null;
    applyToAllBTN: any;

    addFrameBTN: any;
    addKeyFrameBTN: any;
    removeFrameBTN: any;
    applyToAllToggle: boolean = false;
    private applyToAllToggleRef: any = null;
    private timelineControler: PIXI.Container = new PIXI.Container();
    private numFramesInput: TextInput | null = null;
    easingDropDownTF: PIXI.Text | null = null;
    copyPropsBtn: any;
    pastePropsBtn: any;
    reverseFramesBtn: any;
    savedProps: Map<BaseController, any> = new Map<BaseController, any>();
    public view: PIXI.Container = new PIXI.Container();

    constructor() {
        super();
        this.view.name = "TimelineTopBar";
        this.applyToAllToggle = false;
    }

    setBGSize(_width: number, _height: number) {
        if (this.topMenu) {
            this.topMenu!.width = _width - 10;
        }
    }

    /** Shows a span's easing in the Tween dropdown (without applying anything). */
    public showSpan(easing: string): void {
        (this.easingDropDownTF as any)?.setValue(easing);
    }

    createTopBarMenu(width: number): PIXI.Container {
        //////////////
        let model = Model.getInstance();

        this.topMenu = new PIXI.Graphics();
        this.topMenu.beginFill(StyleUtils.Black);
        this.topMenu.drawRect(0, 0, width - 10, 40); // x, y, width, height
        this.topMenu.endFill();

        this.topMenu.name = "topMenu";
        this.timelineControler.name = "timelineControler";
        const easingDropdown = ComponentUtils.createDropdown(
            this.timelineControler,
            "Tween",
            EaseUtils.easeTypes,
            8, // Center labels vertically in 30px height
            "none",
            (v: string) => {
                this.dispatchEvent("EASING_TYPE_CHANGED", v);
            },
            {
                customList: true,
                leftElementBuilder: (opt: string) => EaseUtils.createCurveCanvas(opt, 44, 26)
            }
        );
        this.easingDropDownTF = easingDropdown[1] as PIXI.Text;
        ComponentUtils.attachToolTip(easingDropdown[0], "timelinePanel.tween");

        // Fixed room for the easing pill, so long names ("elasticInOut") don't overlap the buttons.
        let x = this.easingDropDownTF.x + 125;

        this.addFrameBTN = ComponentUtils.createButton("Add Frame");
        this.addFrameBTN.view.scale.x = this.addFrameBTN.view.scale.y = 0.8;
        this.addFrameBTN.onPress.connect(() => {
            this.dispatchEvent("ADD_FRAME");
        });
        this.timelineControler.addChild(this.addFrameBTN.view);
        ComponentUtils.attachToolTip(this.addFrameBTN.view, "timelinePanel.addFrame");
        this.addFrameBTN.view.x = x;
        this.addFrameBTN.view.y = 2.5; // Center 25px button in 30px height
        x = this.addFrameBTN.view.x + this.addFrameBTN.view.width + 10;

        //////


        this.addKeyFrameBTN = ComponentUtils.createButton("Add Key Frame");
        this.addKeyFrameBTN.view.scale.x = this.addKeyFrameBTN.view.scale.y = 0.8;
        this.addKeyFrameBTN.onPress.connect(() => {
            this.dispatchEvent("ADD_KEY_FRAME");
        });
        this.timelineControler.addChild(this.addKeyFrameBTN.view);
        ComponentUtils.attachToolTip(this.addKeyFrameBTN.view, "timelinePanel.addKeyFrame");
        this.addKeyFrameBTN.view.x = x;
        this.addKeyFrameBTN.view.y = 2.5; // Center 25px button in 30px height

        x = this.addKeyFrameBTN.view.x + this.addKeyFrameBTN.view.width + 10;
        //////



        this.removeFrameBTN = ComponentUtils.createButton("Remove Frame");
        this.removeFrameBTN.view.scale.x = this.removeFrameBTN.view.scale.y = 0.8;
        this.removeFrameBTN.onPress.connect(() => {
            this.dispatchEvent("REMOVE_FRAME");

        });
        this.timelineControler.addChild(this.removeFrameBTN.view);
        ComponentUtils.attachToolTip(this.removeFrameBTN.view, "timelinePanel.removeKeyFrame");
        this.removeFrameBTN.view.x = x;
        this.removeFrameBTN.view.y = 2.5; // Center 25px button in 30px height
        x = this.removeFrameBTN.view.x + this.removeFrameBTN.view.width + 10;

        let applyToAll = ComponentUtils.createToggle(
            this.timelineControler,
            "All (A):",
            0,
            this.applyToAllToggle,
            (v: boolean) => {
                this.applyToAllToggle = v;
            }
        ).toggle;
        this.applyToAllToggleRef = applyToAll;
        let label = (applyToAll as any).label;
        ComponentUtils.attachToolTip(label, "timelinePanel.selectAll");
        label.x = x;
        label.y += 5; // Center label vertically
        x = label.x + label.width + 10;

        applyToAll.view.x = x;
        applyToAll.view.y += 5; // Center toggle vertically
        applyToAll.view.scale.x = applyToAll.view.scale.y = 0.6;
        x = applyToAll.view.x + applyToAll.view.width + 10;



        this.copyPropsBtn = ComponentUtils.createButton("Copy Pose");
        this.timelineControler.addChild(this.copyPropsBtn.view);
        ComponentUtils.attachToolTip(this.copyPropsBtn.view, "timelinePanel.copyFrameProperties");
        this.copyPropsBtn.view.x = x;
        this.copyPropsBtn.view.y = 2.5; // Center 25px button in 30px height
        this.copyPropsBtn.view.scale.x = this.copyPropsBtn.view.scale.y = 0.8;
        this.copyPropsBtn.view.on(MouseEvents.POINTER_DOWN, () => {
            const topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
            const dragTargets = SelectionManager.getInstance().getDragTargets();
            this.savedProps.clear();
            for (const target of dragTargets) {
                if (target.destroyed) continue;
                if (target.parent !== topAsset) continue;
                const controller: BaseController = AssetsMap.get(target as Container)!;
                if (controller) {
                    this.savedProps.set(controller, controller.getProps().data);
                }
            }
        });

        x += this.copyPropsBtn.view.width + 10;

        this.pastePropsBtn = ComponentUtils.createButton("Paste Pose");
        this.pastePropsBtn.view.scale.x = this.pastePropsBtn.view.scale.y = 0.8;
        this.timelineControler.addChild(this.pastePropsBtn.view);
        ComponentUtils.attachToolTip(this.pastePropsBtn.view, "timelinePanel.pasteFrameProperties");
        this.pastePropsBtn.view.x = x;
        this.pastePropsBtn.view.y = 2.5; // Center 25px button in 30px height
        this.pastePropsBtn.view.on(MouseEvents.POINTER_DOWN, () => {
            const model = Model.getInstance();
            const topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
            const parentController = AssetsMap.get(topAsset) as ContainerController;
            this.savedProps.forEach((props, controller) => {
                const view = controller.getView();
                if (!view || view.destroyed || view.parent !== topAsset) return;
                if (parentController) {
                    const ts: TimeLineAsset | undefined = TemplatesManager.getChildTimeline(
                        parentController.templateName, view.name!
                    );
                    if (ts && !ts.getAllFrames().has(model.currentFrame)) return;
                }
                controller.recordOrientation(false);
                controller.setAlpha(props.alpha, false, true);
                controller.setPivot(new PIXI.Point(props.pivotX, props.pivotY));
                controller.setTransform(props.x, props.y, props.rotation, props.scaleX, props.scaleY, true, false);
            });
        });

        x += this.pastePropsBtn.view.width + 10;

        this.reverseFramesBtn = ComponentUtils.createButton("Reverse");
        this.reverseFramesBtn.view.scale.x = this.reverseFramesBtn.view.scale.y = 0.8;
        this.timelineControler.addChild(this.reverseFramesBtn.view);
        this.reverseFramesBtn.view.x = x;
        this.reverseFramesBtn.view.y = 2.5;
        this.reverseFramesBtn.view.visible = false;
        this.reverseFramesBtn.onPress.connect(() => {
            this.dispatchEvent("REVERSE_FRAMES");
        });
        x += this.reverseFramesBtn.view.width + 10;

        let restPivotAfterSelection = ComponentUtils.createToggle(
            this.timelineControler,
            "Reset pivot after multi select:",
            0,
            model.multiSelectPivotResets,
            (v: boolean) => {
                model.multiSelectPivotResets = v;
                const dataToSend: MessageData = { message: "multiSelectPivotResets", payload: { val: model.multiSelectPivotResets } };
                model.electron.fromBrowser(dataToSend);

            }
        ).toggle;
        label = (restPivotAfterSelection as any).label;
        label.x = x;
        label.y += 5; // Center label vertically
        x = label.x + label.width + 10;

        restPivotAfterSelection.view.x = x;
        restPivotAfterSelection.view.y += 5; // Center toggle vertically
        restPivotAfterSelection.view.scale.x = restPivotAfterSelection.view.scale.y = 0.6;
        this.onToggleMultiSelectPivotResetBinded = (_e: any) => {
            if (!restPivotAfterSelection || !restPivotAfterSelection.view || restPivotAfterSelection.view.destroyed) {
                return;
            }
            // Sync visual only — do NOT fire the callback (which would flip the value back)
            restPivotAfterSelection.setSelected(Model.getInstance().multiSelectPivotResets);
        };
        GlobalEventDispatcher.getInstance().addEventListener("TOGGLE_MUTI_SELECT_PIVOT_RESET", this.onToggleMultiSelectPivotResetBinded);

        x += restPivotAfterSelection.view.width + 10;


        /////add frames

        let smallBox = StyleUtils.textInputObjComponent;
        smallBox.input.width = "60px";
        smallBox.input.padding = "4px 4px 4px 4px";

        let xCB = (v: string) => {
            this.setTimelineLength(parseInt(v));
        }
        let numFramesObj = ComponentUtils.createInputField(
            this.timelineControler,
            "Number of frames:",
            2,
            model.timelineLength.toString(),
            () => {
                let model = Model.getInstance();
                model.setInputFocused(TimelinePanel.PANEL_NAME, true);
            },
            (v: string) => {
                xCB(v);
            },
            (v: string) => {
                xCB(v);
                let model = Model.getInstance();
                model.setInputFocused(TimelinePanel.PANEL_NAME, false);
            }
            ,
            (delta: number) => {

            }, true, false, null, smallBox
        );
        this.numFramesInput = numFramesObj.input;
        numFramesObj.header.scale.x = numFramesObj.header.scale.y = 0.8;
        numFramesObj.header.x = x;
        numFramesObj.header.y = 8; // Center label vertically
        numFramesObj.input.x = numFramesObj.header.x + numFramesObj.header.width;
        numFramesObj.input.y = 4; // Center input field vertically
        numFramesObj.input.scale.x = numFramesObj.input.scale.y = 0.8;


        ////end add frames

        this.timelineControler.x = 30;
        this.timelineControler.y = 10;
        this.view.addChild(this.topMenu);
        this.view.addChild(this.timelineControler);

        return this.view;
    }

    /** Set the timeline length (clamped to the model's min/max), sync the "Number of frames"
     *  field and redraw the rows. Returns the length actually applied. */
    public setTimelineLength(frames: number): number {
        const model = Model.getInstance();
        let num = Math.round(frames);
        if (isNaN(num)) num = model.timelineLength;
        num = Math.max(model.timelineLengthMin, Math.min(model.timelineLengthMax, num));
        model.timelineLength = num;
        if (this.numFramesInput) this.numFramesInput.text = num.toString();
        this.dispatchEvent("NUM_FRAMES_CHANGED");
        return num;
    }

    public destroy(): void {
        if (this.onToggleMultiSelectPivotResetBinded) {
            GlobalEventDispatcher.getInstance().removeEventListener("TOGGLE_MUTI_SELECT_PIVOT_RESET", this.onToggleMultiSelectPivotResetBinded);
            this.onToggleMultiSelectPivotResetBinded = null;
        }
        if (this.view && !this.view.destroyed) {
            this.view.removeAllListeners();
            this.view.destroy({ children: true });
        }
    }

    toggleApplyToAll(): void {
        this.applyToAllToggle = !this.applyToAllToggle;
        if (this.applyToAllToggleRef) {
            this.applyToAllToggleRef.setSelected(this.applyToAllToggle);
        }
        this.dispatchEvent("APPLY_TO_ALL_CHANGED");
    }

    public setReverseButtonVisible(visible: boolean): void {
        if (this.reverseFramesBtn?.view) {
            this.reverseFramesBtn.view.visible = visible;
        }
    }

    public updateCopyPoseState(): void {
        if (!this.copyPropsBtn?.view) return;
        const hasSelection = SelectionManager.getInstance().getDragTargets().length > 0;
        this.copyPropsBtn.view.alpha = hasSelection ? 1 : 0.4;
        this.copyPropsBtn.view.interactive = hasSelection;
    }

    public updatePastePoseState(currentFrame: number): void {
        if (!this.pastePropsBtn?.view) return;
        const topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
        const parentController = AssetsMap.get(topAsset) as ContainerController;
        let hasKeyframe = false;
        if (parentController) {
            for (const child of topAsset.children) {
                if ((child as PIXI.Container).destroyed) continue;
                const ts: TimeLineAsset | undefined = TemplatesManager.getChildTimeline(
                    parentController.templateName, (child as PIXI.Container).name!
                );
                if (ts && ts.getAllFrames().has(currentFrame)) {
                    hasKeyframe = true;
                    break;
                }
            }
        }
        this.pastePropsBtn.view.alpha = hasKeyframe ? 1 : 0.4;
        this.pastePropsBtn.view.interactive = hasKeyframe;
    }

}