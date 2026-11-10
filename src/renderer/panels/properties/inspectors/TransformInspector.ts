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
import { StyleUtils } from "../../../utils/StyleUtils";
import { AnchorConsts, AnchorUtils } from "../../../utils/AnchorUtils";

export class TransformInspector extends BaseInspector {
  xField: TextInput | null = null;;
  yField: TextInput | null = null;
  rotTXT: TextInput | null = null;
  sXField: TextInput | null = null;
  sYField: TextInput | null = null;
  heightField: TextInput | null = null;
  widthField: TextInput | null = null;
  alphaField: MySlider | null = null;
  rotationSlider: MySlider | null = null;

  private lockTexture: PIXI.Texture | null = null;
  private lockOpenTexture: PIXI.Texture | null = null;
  private resetTexture: PIXI.Texture | null = null;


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

  async loadAssets(): Promise<void> {
    if (this.lockTexture === null || this.lockOpenTexture === null || this.resetTexture === null) {
      let resetFile: string = "./assets/btns/reset.png";
      await PIXI.Assets.load(resetFile);
      this.resetTexture = PIXI.Assets.get(resetFile);
      let lockFile: string = "./assets/btns/lock.png";
      await PIXI.Assets.load(lockFile);
      this.lockTexture = PIXI.Assets.get(lockFile);
      let lockOpenFile: string = "./assets/btns/lockOpen.png";
      await PIXI.Assets.load(lockOpenFile);
      this.lockOpenTexture = PIXI.Assets.get(lockOpenFile);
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
    let skewX = 0;
    let skewY = 0;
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
      alpha = (target as any).prevAlpha !== undefined ? (target as any).prevAlpha : target!.alpha;
      size = target!.width + "x" + target!.height;
      skewX = target!.rotation - target!.skew.x;
      skewY = target!.rotation + target!.skew.y;
    }

    this.removeAllListenersRecursive(this.view);

    if (!target) {
      return startY;
    }

    if (SpriteController.isSprite(target!) || SpineController.isSpine(target!) || TextController.isText(target!)) {
      return startY;
    }
    this.view.visible = true;

    let controller: BaseController = AssetsMap.get(target as PIXI.Container) as BaseController;
    if (controller instanceof ContainerController && !(controller instanceof ParticleController)) {

      if (target && !(TextController.isText(target)) && !(SpineController.isSpine(target!)) && !(SpriteController.isSprite(target))) {

        ComponentUtils.createSectionToggle(
            this.view,
            "Transform:",
            _y,
            Model.PANEL_SECTIONS.transform,
            (v: boolean) => {

                Model.PANEL_SECTIONS.transform = v;
                this.dispatchEvent("RE_RENDER", target);

            }
        );

        _y += ComponentSpacing.SECTION_SPACE;
        if (!Model.PANEL_SECTIONS.transform) {
            return _y + startY;
        }

        //add reset button from texture
        let resetBtn: PIXI.Sprite = ComponentUtils.createTextureButton(this.resetTexture!, _y, this.view, () => {
          if (!target) return;
          let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
          if (dragTargets.length === 0) {
            return;
          }
          for (let i = 0; i < dragTargets.length; i++) {
            let t: PIXI.Container = dragTargets[i];
            let controller: BaseController = AssetsMap.get(t) as BaseController;
            if (controller) {
              controller.recordOrientation(true);
              controller.setTransform(
                t.x,
                t.y,
                0,
                1,
                1,
                true, true
              );
            }
          }
        });
        resetBtn.x = 10;
        resetBtn.y = _y + resetBtn.height / 2;
        resetBtn.scale.set(0.5, 0.5);
        ComponentUtils.attachToolTip(resetBtn, "attributesPanel.reset");
        let label = ComponentUtils.createLabel(this.view, "Reset", resetBtn.y, true);
        label.x = resetBtn.x + resetBtn.width + 10;
        label.y += 2;

        _y += ComponentSpacing.LABEL_SPACE *2;

        let smallBox = StyleUtils.textInputObjComponent;
        smallBox.input.width = "80px";
        smallBox.input.padding = "4px 4px 4px 4px";
        let startXPos = x.toString();
        let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
        if (dragTargets.length > 1) {
          for (let i = 0; i < dragTargets.length; i++) {
            let t: PIXI.Container = dragTargets[i];
            if (t.x != x) {
              startXPos = "--";
              break;
            }
          }
        }

        const updateAnchorPct = () => {
          const pctLabel = this.view.getChildByName("anchorPctLabel") as PIXI.Text | null;
          if (pctLabel && target) {
            const pct = AnchorUtils.getAnchorTopLeftPercentages(target);
            pctLabel.text = `x: ${Math.round(pct.x * 100)}%  y: ${Math.round(pct.y * 100)}%`;
          }
        };

        let xCB = (v: string) => {
          let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
          for (let i = 0; i < dragTargets.length; i++) {
            let t: PIXI.Container = dragTargets[i];
            let controller: BaseController = AssetsMap.get(
              t as PIXI.Container
            ) as BaseController;
            controller.setTransform(
              parseFloat(v),
              t.y,
              t.rotation,
              t.scale.x,
              t.scale.y,
              true, true
            );
          }
          updateAnchorPct();
        }
        let xObj = ComponentUtils.createInputField(
          this.view!,
          "x:",
          _y,
          startXPos,
          () => {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            for (let i = 0; i < dragTargets.length; i++) {
              let t: PIXI.Container = dragTargets[i];
              let controller: BaseController = AssetsMap.get(t) as BaseController;
              if (controller) {
                controller.recordOrientation(true);
              }
            }
            inputCallback();
          },
          (v: string) => {
            xCB(v);
          },
          (v: string) => {
            xCB(v);
            inputBlurCallback();
          }
          ,
          (delta: number) => {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            for (let i = 0; i < dragTargets.length; i++) {
              let t: PIXI.Container = dragTargets[i];
              let controller: BaseController = AssetsMap.get(
                t as PIXI.Container
              ) as BaseController;
              controller.setTransform(
                t.x + delta,
                t.y,
                t.rotation,
                t.scale.x,
                t.scale.y,
                true, true
              );
            }
            updateAnchorPct();
          }, true, false, null, smallBox
        );
        this.xField = xObj.input;
        ComponentUtils.attachToolTip(xObj.header, "attributesPanel.x");


        let startYPos = y.toString();
        if (dragTargets.length > 1) {
          for (let i = 0; i < dragTargets.length; i++) {
            let t: PIXI.Container = dragTargets[i];
            if (t.y != y) {
              startYPos = "--";
              break;
            }
          }
        }
        let yCB = (v: string) => {
          let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
          for (let i = 0; i < dragTargets.length; i++) {
            let t: PIXI.Container = dragTargets[i];
            let controller: BaseController = AssetsMap.get(
              t as PIXI.Container
            ) as BaseController;
            controller.setTransform(
              t!.x,
              parseFloat(v),
              t!.rotation,
              t!.scale.x,
              t!.scale.y,
              true, true
            );
          }
          updateAnchorPct();
        }
        //_y += ComponentSpacing.INPUT_SPACE;
        let yObj = ComponentUtils.createInputField(
          this.view!,
          "y:",
          _y,
          startYPos,
          () => {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            for (let i = 0; i < dragTargets.length; i++) {
              let t: PIXI.Container = dragTargets[i];
              let controller: BaseController = AssetsMap.get(
                t as PIXI.Container
              ) as BaseController;
              controller.recordOrientation(true);
            }
            inputCallback();
          },
          (v: string) => {
            yCB(v);
          },
          (v: string) => {
            yCB(v);
            inputBlurCallback();
          },
          (delta: number) => {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            for (let i = 0; i < dragTargets.length; i++) {
              let t: PIXI.Container = dragTargets[i];
              let controller: BaseController = AssetsMap.get(
                t as PIXI.Container
              ) as BaseController;
              controller.setTransform(
                t!.x,
                t.y + delta,
                t!.rotation,
                t!.scale.x,
                t!.scale.y,
                true, true
              );
            }
            updateAnchorPct();
          }, true, false, null, smallBox
        );
        this.yField = yObj.input;
        yObj.header.x = 125;
        yObj.input.x = 125;
        ComponentUtils.attachToolTip(yObj.header, "attributesPanel.y");
        _y += ComponentSpacing.INPUT_SPACE;

        // Anchor toggle — directly below x/y
        const anchorModel = Model.getInstance();
        let anchoringActive = controller?.isAnchored ?? false;
        const anchorArtifacts = ComponentUtils.createToggle(
          this.view,
          "Anchor",
          _y,
          anchoringActive,
          (v: boolean) => {
            if (anchorModel.currentFrame !== 0) return;
            anchoringActive = v;
            const anchorTargets = SelectionManager.getInstance().getDragTargets();
            if (anchorTargets.length === 0) return;
            for (const t1 of anchorTargets) {
              const c = AssetsMap.get(t1) as BaseController;
              if (!c) continue;
              c.isAnchored = v;
              c.anchorType = v ? AnchorConsts.CENTER : AnchorConsts.NONE;
            }
            this.dispatchEvent("RE_RENDER", target);
          }
        );
        ComponentUtils.attachToolTip(anchorArtifacts.toggle.view, "attributesPanel.anchor");

        const prevPct = this.view.getChildByName("anchorPctLabel");
        if (prevPct) this.view.removeChild(prevPct);
        if (anchoringActive && target) {
          const pct = AnchorUtils.getAnchorTopLeftPercentages(target);
          const pctText = new PIXI.Text(
            `x: ${Math.round(pct.x * 100)}%  y: ${Math.round(pct.y * 100)}%`,
            { fontSize: 10, fill: StyleUtils.AnchorColor }
          );
          pctText.name = "anchorPctLabel";
          pctText.x = anchorArtifacts.label.x + anchorArtifacts.label.width + 10;
          pctText.y = anchorArtifacts.label.y;
          this.view.addChild(pctText);
        }

        _y += ComponentSpacing.TOGGLE_SPACE;

        dragTargets = SelectionManager.getInstance().getDragTargets();
        if (dragTargets.length === 1) {
          let rotationSlider = ComponentUtils.createSlider(
            this.view!,
            "rotation:",
            0,
            360,
            rot,
            _y,
            false,
            //start callback
            () => {
              let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
              if (dragTargets.length === 0) {
                return;
              }
              for (let i = 0; i < dragTargets.length; i++) {
                let t: PIXI.Container = dragTargets[i];
                let controller: BaseController = AssetsMap.get(t) as BaseController;
                if (controller) {
                  controller.recordOrientation(true);
                  controller.setTransform(
                    t.x,
                    t.y,
                    t.rotation,
                    t.scale.x,
                    t.scale.y,
                    true, true
                  );
                }
              }
            },
            //update callback
            (t: number) => {
              let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
              if (dragTargets.length === 0) {
                return;
              }
              for (let i = 0; i < dragTargets.length; i++) {
                let t1: PIXI.Container = dragTargets[i];
                let controller: BaseController = AssetsMap.get(t1) as BaseController;
                if (controller) {
                  controller.setTransform(
                    t1.x,
                    t1.y,
                    MathUtils.degreesToRads(t),
                    t1.scale.x,
                    t1.scale.y,
                    true, true
                  );
                }
              }
            },
            //end callback
            (t: number) => {
              let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
              if (dragTargets.length === 0) {
                return;
              }
              for (let i = 0; i < dragTargets.length; i++) {
                let t1: PIXI.Container = dragTargets[i];
                let controller: BaseController = AssetsMap.get(t1) as BaseController;
                if (controller) {

                }
              }
            },
            100, true, inputCallback, inputBlurCallback
          );
          this.rotationSlider = rotationSlider.slider;
          _y += ComponentSpacing.SLIDER_SPACE;
          
          ComponentUtils.attachToolTip(rotationSlider.label, "attributesPanel.rotationKeyboard");
          ComponentUtils.attachToolTip(this.view.children[this.view.children.length - 1], "attributesPanel.rotation");
        }



        let obj: { toggle: MyRadioBtn, label: PIXI.Text } = ComponentUtils.createToggle(
          this.view,
          "Uniform Scale",
          _y,
          controller.uniformScale,
          () => {

            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            if (dragTargets.length === 0) {
              return;
            }
            for (let i = 0; i < dragTargets.length; i++) {
              let t: PIXI.Container = dragTargets[i];
              let controller: BaseController = AssetsMap.get(t) as BaseController;
              if (controller) {
                controller.uniformScale = (!controller.uniformScale);
              }
            }
          });

        ComponentUtils.attachToolTip(obj.toggle.view, "attributesPanel.uniformScale");
        _y += ComponentSpacing.TOGGLE_SPACE;

        let widthCB = (val: string) => {
          let origW = target!.width / target!.scale.x;
          let newScaleX = parseFloat(val) / origW;
          let newScaleY = target!.scale.y;

          let controller: BaseController = AssetsMap.get(
            target as PIXI.Container
          ) as BaseController;

          if (controller.uniformScale) {
            newScaleY = newScaleX;
          }

          controller.setTransform(
            target!.x,
            target!.y,
            target!.rotation,
            newScaleX,
            newScaleY,
            true, true
          );
        }
        let widthObj = ComponentUtils.createInputField(
          this.view!,
          "width:",
          _y,
          width.toString(),
          () => {
            let controller: BaseController = AssetsMap.get(
              target as PIXI.Container
            ) as BaseController;
            controller.recordOrientation(true);
            inputCallback();
          },
          (val: string) => {
            widthCB(val);
          },
          (val: string) => {
            widthCB(val);
            inputBlurCallback();
          },
          (delta: number) => {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            if (dragTargets.length === 0) {
              return;
            }
            for (let i = 0; i < dragTargets.length; i++) {
              let t: PIXI.Container = dragTargets[i];
              let origW = t.width / t.scale.x;
              let newScaleX = (t.width + delta) / origW;
              let newScaleY = t.scale.y;

              let controller: BaseController = AssetsMap.get(
                t as PIXI.Container
              ) as BaseController;

              if (controller.uniformScale) {
                newScaleY = newScaleX;
              }

              controller.setTransform(
                t!.x,
                t!.y,
                t!.rotation,
                newScaleX,
                newScaleY,
                true, true
              );
            }
          }, true, false, null, smallBox
        );
        this.widthField = widthObj.input;
        ComponentUtils.attachToolTip(widthObj.header, "attributesPanel.width");

        let heightCB = (val: string) => {
          let origH = target!.height / target!.scale.y;
          let newScaleY = parseFloat(val) / origH;
          let newScaleX = target!.scale.x;
          let controller: BaseController = AssetsMap.get(
            target as PIXI.Container
          ) as BaseController;

          if (controller.uniformScale) {
            newScaleX = newScaleY;
          }

          controller.setTransform(
            target!.x,
            target!.y,
            target!.rotation,
            newScaleX,
            newScaleY,
            true, true
          );
        }
        let heightObj = ComponentUtils.createInputField(
          this.view!,
          "height:",
          _y,
          height.toString(),
          () => {
            let controller: BaseController = AssetsMap.get(
              target as PIXI.Container
            ) as BaseController;
            controller.recordOrientation(true);
            inputCallback();
          },
          (val: string) => {
            heightCB(val);
          },
          (val: string) => {
            heightCB(val);
            inputBlurCallback();
          },
          (delta: number) => {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            if (dragTargets.length === 0) {
              return;
            }
            for (let i = 0; i < dragTargets.length; i++) {
              let t: PIXI.Container = dragTargets[i];
              let origH = t!.height / t!.scale.y;
              let newScaleY = (t.height + delta) / origH;
              let newScaleX = t!.scale.x;
              let controller: BaseController = AssetsMap.get(
                t as PIXI.Container
              ) as BaseController;

              if (controller.uniformScale) {
                newScaleX = newScaleY;
              }

              controller.setTransform(
                t!.x,
                t!.y,
                t!.rotation,
                newScaleX,
                newScaleY,
                true, true
              );
            }
          }, true, false, null, smallBox
        );
        this.heightField = heightObj.input;
        heightObj.header.x = 125;
        heightObj.input.x = 125;
        ComponentUtils.attachToolTip(heightObj.header, "attributesPanel.height");
        _y += ComponentSpacing.INPUT_SPACE;
        let sXCB = (val: string) => {
          let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
          if (dragTargets.length === 0) {
            return;
          }
          for (let i = 0; i < dragTargets.length; i++) {
            let t: PIXI.Container = dragTargets[i];
            let scaleX = MathUtils.fixStringNumber(val);
            if (isNaN(scaleX)) {
              scaleX = 1;
            }

            let scaleY = t.scale.y;
            let controller: BaseController = AssetsMap.get(t) as BaseController;
            if (controller) {
              if (controller.uniformScale) {
                scaleY = scaleX;
              }
              controller.setTransform(
                t!.x,
                t!.y,
                t!.rotation,
                scaleX,
                scaleY,
                true, true
              );
            }
          }
        }
        let sXobj = ComponentUtils.createInputField(
          this.view!,
          "sX:",
          _y,
          (MathUtils.fixNumberToString(sX)),
          () => {
            let controller: BaseController = AssetsMap.get(
              target as PIXI.Container
            ) as BaseController;
            controller.recordOrientation(true);
            inputCallback();
          },
          (val: string) => {
            sXCB(val);
          },
          (val: string) => {
            sXCB(val);
            inputBlurCallback();
          },

          (delta: number) => {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            if (dragTargets.length === 0) {
              return;
            }
            for (let i = 0; i < dragTargets.length; i++) {
              let t: PIXI.Container = dragTargets[i];
              let scaleX = (t.scale.x + delta);
              let scaleY = t.scale.y;
              let controller: BaseController = AssetsMap.get(t) as BaseController;
              if (controller) {
                if (controller.uniformScale) {
                  scaleY = scaleX;
                }
                controller.setTransform(
                  t!.x,
                  t!.y,
                  t!.rotation,
                  scaleX,
                  scaleY,
                  true, true
                );
              }
            }
          }, true, false, null, smallBox, 0.1
        );
        this.sXField = sXobj.input;
        ComponentUtils.attachToolTip(sXobj.header, "attributesPanel.sX");
        let sYCB = (val: string) => {
          let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
          if (dragTargets.length === 0) {
            return;
          }
          for (let i = 0; i < dragTargets.length; i++) {
            let t: PIXI.Container = dragTargets[i];
            let scaleY = MathUtils.fixStringNumber(val);
            if (isNaN(scaleY)) {
              scaleY = 1;
            }

            let scaleX = t.scale.x;
            let controller: BaseController = AssetsMap.get(t) as BaseController;
            if (controller) {
              if (controller.uniformScale) {
                scaleX = scaleY;
              }
              controller.setTransform(
                t!.x,
                t!.y,
                t!.rotation,
                scaleX,
                scaleY,
                true, true
              );
            }
          }
        }
        let sYObj = ComponentUtils.createInputField(
          this.view!,
          "sY:",
          _y,
          MathUtils.fixNumberToString(sY),
          () => {
            let controller: BaseController = AssetsMap.get(
              target as PIXI.Container
            ) as BaseController;
            controller.recordOrientation(true);
            inputCallback();
          },
          (val: string) => {
            sYCB(val);
          },
          (val: string) => {
            sYCB(val);
            inputBlurCallback();
          },
          (delta: number) => {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            if (dragTargets.length === 0) {
              return;
            }
            for (let i = 0; i < dragTargets.length; i++) {
              let t: PIXI.Container = dragTargets[i];
              let scaleY = t.scale.y + delta;
              let scaleX = t.scale.x;
              let controller: BaseController = AssetsMap.get(t) as BaseController;
              if (controller) {
                if (controller.uniformScale) {
                  scaleX = scaleY;
                }
                controller.setTransform(
                  t!.x,
                  t!.y,
                  t!.rotation,
                  scaleX,
                  scaleY,
                  true, true
                );
              }
            }
          }, true, false, null, smallBox, 0.1
        );
        sYObj.header.x = 125;
        sYObj.input.x = 125;
        this.sYField = sYObj.input;
        ComponentUtils.attachToolTip(sYObj.header, "attributesPanel.sY");
        _y += ComponentSpacing.INPUT_SPACE;

        let skewXCB = (val: string) => {
          let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
          if (dragTargets.length === 0) {
            return;
          }
          for (let i = 0; i < dragTargets.length; i++) {
            let t: PIXI.Container = dragTargets[i];
            let controller: BaseController = AssetsMap.get(t) as BaseController;
            if (controller) {
              const skewVal = MathUtils.fixStringNumber(val);
              controller.setSkew(isNaN(skewVal) ? 0 : skewVal, t.rotation + t.skew.y, true, true);
            }
          }
        };
        let skewXObj = ComponentUtils.createInputField(
          this.view!,
          "skewX:",
          _y,
          MathUtils.fixNumberToString(skewX),
          () => {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            for (let i = 0; i < dragTargets.length; i++) {
              let t: PIXI.Container = dragTargets[i];
              let controller: BaseController = AssetsMap.get(t) as BaseController;
              if (controller) {
                controller.recordOrientation(true);
              }
            }
            inputCallback();
          },
          (val: string) => {
            skewXCB(val);
          },
          (val: string) => {
            skewXCB(val);
            inputBlurCallback();
          },
          (delta: number) => {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            for (let i = 0; i < dragTargets.length; i++) {
              let t: PIXI.Container = dragTargets[i];
              let controller: BaseController = AssetsMap.get(t) as BaseController;
              if (controller) {
                const currentSkewX = t.rotation - t.skew.x;
                controller.setSkew(currentSkewX + delta, t.rotation + t.skew.y, true, true);
              }
            }
          }, true, false, null, smallBox, 0.01
        );
        ComponentUtils.attachToolTip(skewXObj.header, "attributesPanel.skewX");
        skewXObj.header.cursor = "ew-resize";

        let skewYCB = (val: string) => {
          let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
          if (dragTargets.length === 0) {
            return;
          }
          for (let i = 0; i < dragTargets.length; i++) {
            let t: PIXI.Container = dragTargets[i];
            let controller: BaseController = AssetsMap.get(t) as BaseController;
            if (controller) {
              const skewVal = MathUtils.fixStringNumber(val);
              controller.setSkew(t.rotation - t.skew.x, isNaN(skewVal) ? 0 : skewVal, true, true);
            }
          }
        };
        let skewYObj = ComponentUtils.createInputField(
          this.view!,
          "skewY:",
          _y,
          MathUtils.fixNumberToString(skewY),
          () => {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            for (let i = 0; i < dragTargets.length; i++) {
              let t: PIXI.Container = dragTargets[i];
              let controller: BaseController = AssetsMap.get(t) as BaseController;
              if (controller) {
                controller.recordOrientation(true);
              }
            }
            inputCallback();
          },
          (val: string) => {
            skewYCB(val);
          },
          (val: string) => {
            skewYCB(val);
            inputBlurCallback();
          },
          (delta: number) => {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            for (let i = 0; i < dragTargets.length; i++) {
              let t: PIXI.Container = dragTargets[i];
              let controller: BaseController = AssetsMap.get(t) as BaseController;
              if (controller) {
                const currentSkewY = t.rotation + t.skew.y;
                controller.setSkew(t.rotation - t.skew.x, currentSkewY + delta, true, true);
              }
            }
          }, true, false, null, smallBox, 0.01
        );
        skewYObj.header.x = 125;
        skewYObj.input.x = 125;
        ComponentUtils.attachToolTip(skewYObj.header, "attributesPanel.skewY");
        skewYObj.header.cursor = "ew-resize";
        _y += ComponentSpacing.INPUT_SPACE;

        let visiblityToggle = ComponentUtils.createToggle(
          this.view,
          "Visible",
          _y,
          target.visible,
          (v: boolean) => {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            if (dragTargets.length === 0) {
              return;
            }
            for (let i = 0; i < dragTargets.length; i++) {
              let t: PIXI.Container = dragTargets[i];
              let controller: BaseController = AssetsMap.get(t) as BaseController;
              if (controller) {
                controller.setVisible(v, true, true);
              }
            }
          });
        ComponentUtils.attachToolTip(visiblityToggle.toggle.view, "attributesPanel.visible");
        _y += ComponentSpacing.TOGGLE_SPACE;

        const realAlpha = (target as any).prevAlpha !== undefined ? (target as any).prevAlpha : target.alpha;
        this.alphaField = ComponentUtils.createSlider(
          this.view!,
          "alpha:",
          0,
          1,
          realAlpha,
          _y,
          false,
          () => {

            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            if (dragTargets.length === 0) {
              return;
            }
            for (let i = 0; i < dragTargets.length; i++) {
              let t: PIXI.Container = dragTargets[i];
              let controller: BaseController = AssetsMap.get(t) as BaseController;
              if (controller) {
                controller.recordAlphaOrientation(true);
                const realAlpha = (t as any).prevAlpha !== undefined ? (t as any).prevAlpha : t.alpha;
                // Re-applying the unchanged current value here — this is just re-asserting
                // it, not a real change, so it must not record undo (the actual commit
                // happens in the drag-end callback below, with the final dragged-to value).
                controller.setAlpha(realAlpha, true, false);
              }
            }
          },
          (t: number) => {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            if (dragTargets.length === 0) {
              return;
            }
            for (let i = 0; i < dragTargets.length; i++) {
              let t1: PIXI.Container = dragTargets[i];
              let controller: BaseController = AssetsMap.get(t1) as BaseController;
              if (controller) {
                controller.setAlpha(t, true, false);
              }
            }
          }, (t: number) => {
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            if (dragTargets.length === 0) {
              return;
            }
            for (let i = 0; i < dragTargets.length; i++) {
              let t1: PIXI.Container = dragTargets[i];
              let controller: BaseController = AssetsMap.get(t1) as BaseController;
              if (controller) {
                // Drag end — this is the actual commit, with the final dragged-to value.
                controller.setAlpha(t, true, true);
              }
            }
          }, 100, true, inputCallback, inputBlurCallback
        ).slider;
        ComponentUtils.attachToolTip(this.alphaField.view, "attributesPanel.alpha");
        _y += ComponentSpacing.SLIDER_SPACE;

      }
    }
    return startY + _y;
  }

  public updateAnchorPercentages(target: PIXI.Container): void {
    const pctLabel = this.view.getChildByName("anchorPctLabel") as PIXI.Text | null;
    if (!pctLabel) return;
    const pct = AnchorUtils.getAnchorTopLeftPercentages(target);
    pctLabel.text = `x: ${Math.round(pct.x * 100)}%  y: ${Math.round(pct.y * 100)}%`;
  }
}
