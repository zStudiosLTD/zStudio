import * as PIXI from "pixi.js";
import TextInput from "../../components/text-input";
import { BaseController } from "../../entities/BaseController";
import { ContainerController } from "../../entities/ContainerController";
import { SpriteController } from "../../entities/SpriteController";
import { SelectionManager } from "../../entities/SelectionManager";
import { GlobalEventDispatcher } from "../../GlobalEventDispatcher";
import { Model } from "../../Model";
import { MathUtils } from "../../utils/MathUtils";
import { FiltersInspector } from "./inspectors/FiltersInspector";
import { PivotInspector } from "./inspectors/PivotInspector";
import { TextInspectorPanel } from "./inspectors/TextInspector";
import { TransformInspector } from "./inspectors/TransformInspector";
import { Panel } from "../Panel";
import { ButtonInspector } from "./inspectors/ButtonInspector";
import { BaseInspector } from "../BaseInspector";
import { SceneInspector } from "./inspectors/SceneInspector";
import { SpineInspector } from "./inspectors/SpineInspector";
import { AnimationInspector } from "./inspectors/AnimationInspector";
import { ParticleInspector } from "./inspectors/ParticleInspector";
import { SpriteInspector } from "./inspectors/SpriteInspector";
import { ToggleInspector } from "./inspectors/ToggleInspector";
import { SliderInspector } from "./inspectors/SliderInspector";
import { ScrollBarInspector } from "./inspectors/ScrollBarInspector";
import { AssetsMap } from "../../utils/AssetsMap";
import { NamesInspector } from "./inspectors/NamesInspector";
import { OrientationInspector } from "./inspectors/OrientationInspector";
import { ZIndexInspector } from "./inspectors/ZIndexInspector";
import { StyleUtils } from "../../utils/StyleUtils";
import { TitleInspector } from "./inspectors/TitleInspector";
import { MaskInspector } from "./inspectors/MaskInspector";
import { AnimatedSpriteInspector } from "./inspectors/AnimatedSpriteInspector";
export interface AlignObj {
  name: string;
  view: PIXI.Sprite | null;
  fnctn: Function;
}

export class PropertiesPanel extends Panel {

  private transformInspector: TransformInspector = new TransformInspector();
  private onResolutionChangedBinded = () => { this.renderContents(); };
  public static override PANEL_NAME: string = "Attributes";

  private inspectors: BaseInspector[] = [
    new TitleInspector(),
    new ToggleInspector(),
    new AnimatedSpriteInspector(),
    new SpriteInspector(),
    new AnimationInspector(),
    new SceneInspector(),
    new ParticleInspector(),
    new NamesInspector(),
    new ZIndexInspector(),
    new OrientationInspector(),
    this.transformInspector,
    new ScrollBarInspector(),
    new PivotInspector(),
    new TextInspectorPanel(),
    new ButtonInspector(),
    new SpineInspector(),
    new SliderInspector(),
    new MaskInspector(),
    new FiltersInspector()
  ];

  private inputFields: TextInput[] = [];
  private lastToggleState: boolean = false;

  private getInspectorByCls(cls: new (...args: any[]) => BaseInspector): BaseInspector | null {
    for (let i = 0; i < this.inspectors.length; i++) {
      let inspector: BaseInspector = this.inspectors[i];
      if (inspector instanceof cls) {
        return inspector;
      }
    }
    return null;
  }


  constructor(panelName: string) {
    super(panelName);
    let _y = 10;

    let model = Model.getInstance();

    if (model.stage) {
      for (let i = 0; i < this.inspectors.length; i++) {
        let inspector: BaseInspector = this.inspectors[i];
        inspector.addEventListener("RE_RENDER", (e: PIXI.Container) => {
          this.renderContents([e]);
          this.updateVScrollbar(false);
        });
      }


      for (let i = 0; i < this.inspectors.length; i++) {
        let inspector: BaseInspector = this.inspectors[i];
        inspector.init();

        this.contents.addChild(inspector.view!);
      }

      this.getInspectorByCls(ButtonInspector)?.view.position.set(10, _y);

      this.reset();

      this.setBGSize(250, 500);
      this.view.x = model.renderer!.width - this.view.width - 300;
      this.view.y = 100;

      GlobalEventDispatcher.getInstance().addEventListener("RESOLUTION_CHANGED", this.onResolutionChangedBinded);
    }

  }





  inputCallback() {
    let model = Model.getInstance();
    model.setInputFocused(PropertiesPanel.PANEL_NAME, true);
  }

  blurCallback() {
    let model = Model.getInstance();
    model.setInputFocused(PropertiesPanel.PANEL_NAME, false);
  }

  public setBGSize(_width: number, _height: number) {
    super.setBGSize(_width, _height);
    if (this.inspectors) {
      let maxWidth = -10000;
      for (let i = 0; i < this.inspectors.length; i++) {
        let inspector: BaseInspector = this.inspectors[i];
        let view = inspector.view;
        if (view) {
          if (view.width > maxWidth) {
            maxWidth = view.width;
          }
        }
      }
      for (let i = 0; i < this.inspectors.length; i++) {
        let inspector: BaseInspector = this.inspectors[i];
        let view = inspector.view;
        if (view) {
          view.x = ((_width - maxWidth) / 2) - 10;
        }
      }
    }

    /*
    let list: TextInput[] = this.inputFields;
    if (list) {
      for (let i = 0; i < list.length; i++) {
        list[i].width = this.getInputLabelWidth();
      }
    }
      */
  }

  getInputLabelWidth(): number {
    return this.bgW - 50;
  }

  setTemplateName(templateName: string) {
    const namesInspector = this.getInspectorByCls(NamesInspector) as NamesInspector;
    if (namesInspector!.templateField) {
      namesInspector!.templateField.text = templateName;
    }
  }

  public setX(value: string) {
    const transformInspector = this.transformInspector;
    if (transformInspector!.xField) {
      transformInspector!.xField.text = value;
    }
  }
  public setY(value: string) {
    const transformInspector = this.transformInspector;
    if (transformInspector!.yField) {
      transformInspector!.yField.text = value;
    }
  }

  public setRot(value: string) {
    if (value === "--") {
      return;
    }
    const transformInspector = this.transformInspector;
    if (transformInspector!.rotationSlider) {
      let degree: number = parseInt(value) || 0;
      while (degree > 360) {
        degree -= 360;
      }
      while (degree < 0) {
        degree += 360;
      }
      //degrees to radians
      let t: number = degree / 360;
      if (t !== transformInspector!.rotationSlider.getCurrentPercent()) {
        transformInspector!.rotationSlider!.setHandlePosition(t);
        if (transformInspector!.rotationSlider!.updateCallback) {
          transformInspector!.rotationSlider!.updateCallback!(t);
        }
      }


    }
  }

  public setScaleX(value: string) {
    const transformInspector = this.transformInspector;
    if (transformInspector!.sXField) {
      if (value !== transformInspector!.sXField.text) {
        transformInspector!.sXField.text = value;

      }
    }
  }
  public setScaleY(value: string) {
    if (this.transformInspector!.sYField) {
      if (value !== this.transformInspector!.sYField.text) {
        this.transformInspector!.sYField.text = value;

      }
    }
  }

  public setAlpha(value: string) {
    if (this.transformInspector!.alphaField) {
      this.transformInspector!.alphaField.setHandlePosition(parseFloat(value));
    }
  }

  public setWidth(value: string) {
    if (this.transformInspector!.widthField) {
      if (value !== this.transformInspector!.widthField.text) {
        this.transformInspector!.widthField.text = value;
      }
    }
    const spriteInspector = this.getInspectorByCls(SpriteInspector) as SpriteInspector;
    spriteInspector?.setWidth(value);
  }

  public setHeight(value: string) {
    if (this.transformInspector!.heightField) {
      if (value !== this.transformInspector!.heightField.text) {
        this.transformInspector!.heightField.text = value;

      }
    }
    const spriteInspector = this.getInspectorByCls(SpriteInspector) as SpriteInspector;
    spriteInspector?.setHeight(value);
  }

  public setNineSliceValues(values: number[]) {
    const spriteInspector = this.getInspectorByCls(SpriteInspector) as SpriteInspector;
    const fields = [spriteInspector!.sliceLeftField, spriteInspector!.sliceTopField, spriteInspector!.sliceRightField, spriteInspector!.sliceBottomField];
    for (let i = 0; i < fields.length; i++) {
      const field = fields[i];
      if (field) {
        const value = values[i].toString();
        if (value !== field.text) {
          field.text = value;
        }
      }
    }
  }

  public update(delta: number) {
    super.update(delta);

    let model = Model.getInstance();
    let mode: string = "singleSelection";
    let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
    if (dragTargets.length > 1) {
      mode = "multiSelection";

    }
    if (mode === "singleSelection") {
      let sprite = dragTargets[0];

      if (sprite != null) {
        let sc: BaseController | null = AssetsMap.get(sprite!) ?? null;

        if (!model.isInputFocused()) {
          this.setX((MathUtils.fixNumberToString(Math.floor(sprite!.x))));
          this.setY(MathUtils.fixNumberToString(Math.floor(sprite!.y)));
          this.transformInspector.updateAnchorPercentages(sprite!);
          this.setRot(
            (MathUtils.fixNumberToString(Math.floor(MathUtils.radiansToDegrees(sprite!.rotation))))
          );
          this.setWidth(MathUtils.fixNumberToString(sprite!.width));
          this.setHeight(MathUtils.fixNumberToString(sprite!.height));
          this.setScaleX(MathUtils.fixNumberToString(sprite!.scale.x));
          this.setScaleY(MathUtils.fixNumberToString(sprite!.scale.y));
          const realAlpha = (sprite as any).prevAlpha !== undefined ? (sprite as any).prevAlpha : sprite.alpha;
          this.setAlpha(MathUtils.fixNumberToString(realAlpha));

          if (sc instanceof ContainerController) {
            let cc: ContainerController | undefined = sc as ContainerController;
            this.setTemplateName(cc.templateName);
          }

          if (sc instanceof SpriteController && sc.type === "9slice") {
            this.setNineSliceValues(sc.getNineSliceOptions());
          }
        }
      }
    }
    else {

      //this.setX("--");
      //this.setY("--");
      this.setRot("--");
      this.setScaleX("--");
      this.setScaleY("--");
      this.setTemplateName("--");
    }
  }

  disableFields(enabled: boolean) {
    if (this.lastToggleState === enabled) {
      return;
    }
    if (this.transformInspector!.alphaField) {
      this.transformInspector!.alphaField.disabled = enabled;
    }
    /*
    if (this.transformInspector!.instanceNameField) {
      this.transformInspector!.instanceNameField.disabled = enabled;
    }
    
    if (this.xField) {  
      this.xField.disabled = enabled;
    }
    if (this.yField) {
      this.yField.disabled = enabled;
    }
      */
    if (this.transformInspector!.sXField) {
      this.transformInspector!.sXField.disabled = enabled;
    }
    if (this.transformInspector!.sYField) {
      this.transformInspector!.sYField.disabled = enabled;
    }

    this.lastToggleState = enabled;
  }



  select(targets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets()) {
    this.contents.y = 0;
    this.verticalScrollbar.y = 0;
    this.horizontalScrollbar.x = 0;
    this.renderContents(targets);
    this.setBGSize(this.bgW, this.bgH);
  }

  render(): void {
    this.renderContents();
    this.setBGSize(this.bgW, this.bgH);
  }

  private renderContents(targets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets()): void {
    let target: PIXI.Container<PIXI.DisplayObject> | null = targets.length ? targets[0] : null;


    this.hideInspectorPanels();
    let y = 0;
    for (let i = 0; i < this.inspectors.length; i++) {
      let inspector: BaseInspector = this.inspectors[i];
      y = inspector.checkRender(target, y, this.inputCallback.bind(this), this.blurCallback.bind(this));
    }
    this.heightMarker.y = y;
  }


  reset() {
    this.hideInspectorPanels();
    let y = 0;
    for (let i = 0; i < this.inspectors.length; i++) {
      let inspector: BaseInspector = this.inspectors[i];
      y = inspector.checkRender(null, y, this.inputCallback.bind(this), this.blurCallback.bind(this));
    }
  }


  hideInspectorPanels() {
    for (let i = 0; i < this.inspectors.length; i++) {
      let inspector: BaseInspector = this.inspectors[i];
      if (inspector.view) {
        inspector.clearHoverHighlight();
        inspector.view.visible = false;
      }
    }
  }

  public override destroy(): void {
    GlobalEventDispatcher.getInstance().removeEventListener("RESOLUTION_CHANGED", this.onResolutionChangedBinded);
    for (const inspector of this.inspectors) {
      if (typeof (inspector as any).destroy === 'function') {
        (inspector as any).destroy();
      }
    }
    super.destroy();
  }

}

