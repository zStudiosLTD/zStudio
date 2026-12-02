import * as PIXI from "pixi.js";
import { MySlider } from "../../../components/MySlider";
import TextInput from "../../../components/text-input";
import { BaseController } from "../../../entities/BaseController";
import { ContainerController } from "../../../entities/ContainerController";
import { SpriteController, SpriteType } from "../../../entities/SpriteController";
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
import { LoaderUtils } from "../../../utils/LoaderUtils";
import * as PIXISpine3 from "@pixi-spine/runtime-3.8";
import * as PIXISpine4 from "@pixi-spine/all-4.0";
import * as PIXISpine3Base from "@pixi-spine/base";
import { AssetsMap } from "../../../utils/AssetsMap";
import { MessageData } from "../../../../electron/PostMessageTypes";
import { MainMsgReceiver } from "../../../MainMsgReceiver";
import { FileDragManager } from "../../../utils/FileDragManager";
import { PanelsManager } from "../../../PanelsManager";

export class SpriteInspector extends BaseInspector {
    filPathField: TextInput = null as any;
    private resetTexture: PIXI.Texture | null = null;
    public dimensionsLabel: PIXI.Text | null = null;
    private lastWidth: number = 0;
    private lastHeight: number = 0;
    public sliceLeftField: TextInput = null as any;
    public sliceTopField: TextInput = null as any;
    public sliceRightField: TextInput = null as any;
    public sliceBottomField: TextInput = null as any;

    public setWidth(value: string): void {
        this.lastWidth = parseFloat(value);
        this.updateDimensionsLabel();
    }

    public setHeight(value: string): void {
        this.lastHeight = parseFloat(value);
        this.updateDimensionsLabel();
    }

    private updateDimensionsLabel(): void {
        if (this.dimensionsLabel) {
            this.dimensionsLabel.text = `${Math.round(this.lastWidth)} x ${Math.round(this.lastHeight)}`;
        }
    }

    checkRender(
        target: PIXI.Container<PIXI.DisplayObject> | null,
        y: number,
        inputCallback: Function,
        inputBlurCallback: Function
    ): number {
        let baseController: BaseController = AssetsMap.get(target as PIXI.Container) as BaseController;

        if (SpriteController.isSprite(target as any) || baseController instanceof ParticleController) {
            y = this.buildUI(
                y,
                target,
                inputCallback,
                inputBlurCallback
            );
        }
        return y;
    }

    async loadAssets(): Promise<void> {
        let resetFile: string = "./assets/btns/reset.png";
        if (!this.resetTexture) {
            await PIXI.Assets.load(resetFile);
            this.resetTexture = PIXI.Assets.get(resetFile);
        }
    }



    buildUI(
        startY: number,
        target: PIXI.Container | null,
        inputCallback: Function,
        inputBlurCallback: Function
    ): number {



        this.view.y = startY;
        this.view.name = "TransformInspector";

        this.target = target;
        let _y = 0;
        let model = Model.getInstance();
        if (!target) {
            return startY;
        }

        this.removeAllListenersRecursive(this.view);
        let controller: BaseController = AssetsMap.get(target as PIXI.Container) as BaseController;
        if (controller instanceof SpriteController) {

        }
        else {
            this.view.visible = false;
            return startY;
        }


        this.view.visible = true;

        if (!(controller instanceof ParticleController)) {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            if (dragTargets.length === 1) {
                ComponentUtils.createLabel(this.view, "Image Section", _y, true);
                _y += ComponentSpacing.LABEL_SPACE;

                ComponentUtils.createDropdown(
                    this.view!,
                    "Type",
                    ["img", "9slice"],
                    _y,
                    controller.type,
                    (v: string) => {

                        controller.setType(v as SpriteType);
                        this.dispatchEvent("RE_RENDER", controller.getView() as PIXI.Container);

                    }
                );
                _y += ComponentSpacing.DROPDOWN_SPACE;
            }
        }

        let spriteCont: SpriteController = controller as SpriteController;
        ComponentUtils.createLabel(this.view, "Click the field or drop an image on it to replace", _y, false);
        _y += ComponentSpacing.LABEL_SPACE;

        let filePathObj = ComponentUtils.createInputField(
            this.view!,
            "Image File:",
            _y,
            spriteCont.filePath!,
            () => {
                MainMsgReceiver.registerListener("imageReplacementSelected", (data: MessageData) => {
                    const filePath = data.payload;
                    if (filePath) {
                        LoaderUtils.replaceImage(filePath, target as PIXI.Sprite, () => {
                            GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
                        });

                    }
                    MainMsgReceiver.unregisterListener("imageReplacementSelected");
                });
                const dataToSend: MessageData = { message: "openImageReplaceDialog" };
                model.electron.fromBrowser(dataToSend);
            },
            (v: string) => { },
            () => { } //inputBlurCallback

        );
        FileDragManager.getInstance().addTarget(filePathObj.input, (files: FileList) => {
            const file = files[0];
            if (file) {
                const filePath = file.path;
                LoaderUtils.replaceImage(filePath, target as PIXI.Sprite, () => {
                    GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
                });
            }
        });
        this.filPathField = filePathObj.input;
        ComponentUtils.attachToolTip(filePathObj.header, "attributesPanel.selectImg");
        _y += ComponentSpacing.INPUT_SPACE;

        const openLocationBtn = ComponentUtils.createButton("Open File Location");
        this.view!.addChild(openLocationBtn.view);
        openLocationBtn.view.y = _y;
        openLocationBtn.onPress.connect(() => {
            if (!spriteCont.filePath) return;
            model.electron.fromBrowser({ message: "openFileLocation", payload: { filePath: spriteCont.filePath } });
        });
        ComponentUtils.attachToolTip(openLocationBtn.view, "attributesPanel.openFileLocation");
        _y += ComponentSpacing.BUTTON_SPACE;

        if (!(controller instanceof ParticleController) && spriteCont.type === "img") {
            const trimBtn = ComponentUtils.createButton("Trim Transparency");
            this.view!.addChild(trimBtn.view);
            trimBtn.view.y = _y;
            trimBtn.onPress.connect(async () => {
                if (!spriteCont.filePath) return;
                PanelsManager.getInstance().showPopupMessage("Trim Image Transparency", "This action is destructive and cannot be undone.", async () => {
                    try {
                        const origFilePath = spriteCont.filePath;
                        UIUtils.trimImage(origFilePath!, (success: boolean) => {
                            if (success) {
                                SelectionManager.applyListenersOnlyToSelection();
                                GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
                                setTimeout(() => {
                                    const dt = SelectionManager.getInstance().getDragTargets();
                                    this.dispatchEvent("RE_RENDER", dt[0] ?? null);
                                }, 150);
                            }

                        });

                    } catch (e) {
                        console.error("Trim transparent failed:", e);
                    }
                }, () => {
                    //cancel
                }
                );



            });
            _y += ComponentSpacing.BUTTON_SPACE;
        }

        ComponentUtils.createLabel(this.view, "Dimensions", _y, true);
        _y += ComponentSpacing.LABEL_SPACE;
        this.lastWidth = target!.width;
        this.lastHeight = target!.height;
        this.dimensionsLabel = ComponentUtils.createLabel(
            this.view,
            `${Math.round(this.lastWidth)} x ${Math.round(this.lastHeight)}`,
            _y
        );
        _y += ComponentSpacing.LABEL_SPACE;

        if (spriteCont.type === "9slice") {
            ComponentUtils.createLabel(this.view, "9-Slice Settings", _y, true);
            _y += ComponentSpacing.LABEL_SPACE;
            let resetBtn: PIXI.Sprite = new PIXI.Sprite(this.resetTexture!);
            resetBtn.x = 0;
            resetBtn.y = _y;
            resetBtn.interactive = true;
            resetBtn.on("pointerdown", () => {
                if (!target) return;
                target.scale.set(1, 1);
                target.width = (target as any)._origWidth;
                target.height = (target as any)._origHeight;
                target.x = 0;
                target.y = 0;
            });
            this.view!.addChild(resetBtn);
            resetBtn.x = 10;
            _y += ComponentSpacing.LABEL_SPACE;
            resetBtn.y = _y;
            resetBtn.cursor = "pointer";
            resetBtn.scale.set(0.5, 0.5);
            let label = ComponentUtils.createLabel(this.view, "Reset", resetBtn.y, true);
            label.x = resetBtn.x + resetBtn.width + 10;
            _y += ComponentSpacing.BUTTON_SPACE;

            let sliceValues = spriteCont.getNineSliceOptions(); // Example default values
            const labels = ["Left", "Top", "Right", "Bottom"];
            const sliceFields: (TextInput)[] = [];
            const oppositeIndex = [2, 3, 0, 1]; // left<->right, top<->bottom
            for (let i = 0; i < labels.length; i++) {

                const input = ComponentUtils.createInputField(
                    this.view,
                    labels[i],
                    _y,
                    sliceValues[i].toString(),
                    () => {
                        inputCallback();
                    },
                    (v: string) => {
                        const value = parseInt(v);
                        if (!isNaN(value)) {
                            sliceValues[i] = value;
                            spriteCont.setType(spriteCont.type, true); // Force update
                        }
                    },
                    inputBlurCallback,
                    (delta: number) => {
                        const dimension = (i === 0 || i === 2) ? target!.width : target!.height;
                        const opposite = sliceValues[oppositeIndex[i]];
                        const value = Math.max(0, Math.min(Math.round(sliceValues[i] + delta), dimension - opposite - 1));
                        sliceValues[i] = value;
                        spriteCont.setNineSliceOptions(sliceValues);
                    },
                    true, false
                );
                ComponentUtils.attachToolTip(input.header, "attributesPanel.set9SliceVal");
                sliceFields.push(input.input);
                _y += ComponentSpacing.SLIDER_SPACE;
            }
            this.sliceLeftField = sliceFields[0];
            this.sliceTopField = sliceFields[1];
            this.sliceRightField = sliceFields[2];
            this.sliceBottomField = sliceFields[3];
        }
        return _y + startY;
    }



}