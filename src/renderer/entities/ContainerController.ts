import * as PIXI from "pixi.js"; // Import the 'PIXI' module
import { Model } from "../Model";
import { TimeLineAsset } from "../TimelineAsset";
import { PropsChangeData, TemplatesManager } from "../utils/TemplatesManager";
import { DebugUtils } from "../../DebugUtils";
import { BaseController } from "./BaseController";
import { OrientationProps } from "../utils/OrientationUtils";
import { Orientation } from "../AssetHolderController";
import { AssetsMap } from "../utils/AssetsMap";
import { StyleType, StyleUtils } from "../utils/StyleUtils";
import { GlobalEventDispatcher } from "../GlobalEventDispatcher";
import { BonesMap } from "../utils/BonesMap";
import { BoneController } from "./BoneController";

export type AssetType = "btn" | "asset" | "state" | "toggle" | "none" | "slider" | "scrollBar" | "fullScreen" | "animation" | "animatedSprite";


export class ContainerController extends BaseController {
  isTemplate: boolean = true;
  templateName: string = "";
  type: AssetType = "asset";
  private playOnStart: boolean = true;//this is important. we want users to explicitly set this to false
  private looping: boolean = false;
  private usedInCode: boolean = true;//on by default; marks this instance as part of the validated scene structure
  static assetTypes: AssetType[] = ["btn", "asset", "state", "toggle", "none", "slider", "scrollBar", "fullScreen", "animation", "animatedSprite"];



  private crosshair: PIXI.Graphics | undefined;

  static isAssetType(value: string): value is AssetType {
    if (value === "none") {
      return false;
    }
    return this.assetTypes.includes(value as AssetType);
  }

  //make sure yo instantiate the controller only after the view is created, transform is set and parent is set
  constructor(
    _name: string,
    type: AssetType,
    templateName: string,
    _container: PIXI.Container = new PIXI.Container()
  ) {
    super();
    this.templateName = templateName;
    this.type = type;
    let container: PIXI.Container = _container;
    container.name = _name;
    this.setView(container);
    this.crosshair = container.getChildByName("crosshair") as PIXI.Graphics | undefined;
    if (this.crosshair) {
      container.removeChild(this.crosshair);
    }
    if (container.children.length === 0 && container.width === 0 && container.height === 0) {
      let graphics = new PIXI.Graphics();
      graphics.beginFill(StyleUtils.DefaultColor, 0.01);
      graphics.drawRect(0, 0, 25, 25);
      graphics.endFill();
      graphics.name = "crosshair";
      graphics.interactive = false;
      container.addChildAt(graphics, 0);
      this.crosshair = graphics;
    }



    TemplatesManager.addController(this.templateName, this);
    if (this.type === "none") {
      return;
    }

    let view = container!;
    this.setTransform(
      view!.x,
      view!.y,
      view.rotation,
      view.scale.x,
      view.scale.y,
      false,
      false,
      true
    );
    let parent = view!.parent;
    if (parent) {
      let parentController = AssetsMap.get(
        parent
      ) as ContainerController;
      if (parentController) {
        TemplatesManager.addChildTimeline(
          parentController.templateName,
          view!.name!,
          view
        );
      }
      else {
        DebugUtils.log("parentController not found");
      }
    }
    else {
      let a = 1;
    }
  }

  public containsSingleVisual(): boolean {
    if (this.view) {
      for (let i = 0; i < this.view.children.length; i++) {
        let child = this.view.children[i];
        if (child instanceof PIXI.Graphics) {
          continue; //skip graphics
        }
        let bc: BaseController | undefined = AssetsMap.get(child as PIXI.Container);
        if (bc?.isVisual()) {
          //if we found a visual, we return true
          return true;
        }
      }
    }
    return false;
  }

  override setAlpha(alpha: number, propogate: boolean, recordUndo: boolean) {
    if ((this.view as any)?.prevAlpha !== undefined) {
      super.setAlpha(alpha, propogate, recordUndo);
      return;
    }
    if (this.isKeyFrame()) {
      super.setAlpha(alpha, propogate, recordUndo);
      this.setFrameProps();
    }
  }

  override setSkew(skewX: number, skewY: number, propogate: boolean, recordUndo: boolean): void {
    if (this.isKeyFrame()) {
      super.setSkew(skewX, skewY, propogate, recordUndo);
      this.setFrameProps();
    }
  }

  override setPivot(pivot: PIXI.Point): void {
    if (this.isKeyFrame()) {
      super.setPivot(pivot);
      this.setFrameProps();
    }
  }

  public getStyleType(): StyleType {
    return this.type;
  }

  isKeyFrame(): boolean {
    let parent = this.view!.parent;
    if (parent) {
      let model = Model.getInstance();
      if (model.currentFrame === 0) {
        return true;
      }
      let parentController = AssetsMap.get(parent) as ContainerController;
      if (parentController) {
        let ts: TimeLineAsset = TemplatesManager.getChildTimeline(
          parentController.templateName,
          this.view!.name!
        ) as TimeLineAsset;

        if (ts) {
          let isKeyFrame: boolean = ts.getFrame(model.currentFrame) != undefined;
          if (isKeyFrame) {
            return true;
          }
        }
      }
    }
    return false;
  }

  override setNewPivot(newPosition: PIXI.Point, imprintOnClearSelection: boolean = false): void {
    if (this.isKeyFrame()) {
      super.setNewPivot(newPosition, imprintOnClearSelection);
      this.setTransform(
        this.view!.x,
        this.view!.y,
        this.view!.rotation,
        this.view!.scale.x,
        this.view!.scale.y,
        true,
        false
      );
    }
    let boneController = BonesMap.get(this.view!) as BoneController;
    if (boneController) {
      const parentBone = boneController.getParentBone();
      if (parentBone) {
        boneController.relativeAngleToParentBone = undefined;
        boneController.setParentBone(parentBone.getView());
      }
      boneController.updateChildBones();
    }

  }




  override drawSquare(isBase: boolean = true): void {
    super.drawSquare(false);//this means we are a controller
  }

  //setting th current transform again will make sure all values exist on portrait/landscape
  public override setCurrentTransform(): void {

    this.setTransform(
      this.view!.x,
      this.view!.y,
      this.view!.rotation,
      this.view!.scale.x,
      this.view!.scale.y,
      true,
      false,
      false //fromInstantiation is true because we are setting the transform from the current view, not from a new instantiation
    );
  }

  override setTransform(
    x: number,
    y: number,
    rotation: number,
    scaleX: number,
    scaleY: number,
    propogate: boolean,
    recordUndo: boolean,
    fromInstantiation: boolean = false//if we instantiate a new instance of the template we don't want to create frame props on frame 1
  ) {
    if (this.isLocked) {
      return;
    }
    //DebugUtils.log("ContainerController setTransform", x, y, rotation, scaleX, scaleY, this.view!.pivot.x, this.view!.pivot.y);
    if (this.isKeyFrame()) {
      super.setTransform(
        x,
        y,
        rotation,
        scaleX,
        scaleY,
        propogate,
        recordUndo
      );
      if (!fromInstantiation) {
        //this will set properties on the timeline
        this.setFrameProps();
      }
      (this as any).relativeAngle = undefined;
      (this as any).rotationOffset = undefined;
    }
  }

  public setMask(con: PIXI.Container | null, propogate:boolean = false): void {
    if (con) {
      this.view!.mask = con;
    }
    else {
      this.view!.mask = null;
    }
    if(propogate)
    {
      GlobalEventDispatcher.getInstance().dispatchEvent("MASK_PROPERTIES_CHANGED", {
        target: this.view});
    }
  }

  public getPlayOnStartValue(): boolean {
    return this.playOnStart;
  }


  public setPlayOnStartValue(val: boolean, propogate: boolean = true): void {
    this.playOnStart = val;
    if (propogate) {
      GlobalEventDispatcher.getInstance().dispatchEvent("TIMELINE_PROPERTIES_CHANGED", {
        target: this.view,
      } as PropsChangeData);
    }
  }

  public getLoopingValue(): boolean {
    return this.looping;
  }

  public setLoopingValue(val: boolean, propogate: boolean = false): void {
    this.looping = val;
    if (propogate) {
      GlobalEventDispatcher.getInstance().dispatchEvent("TIMELINE_PROPERTIES_CHANGED", {
        target: this.view,
      } as PropsChangeData);
    }
  }

  public getUsedInCode(): boolean {
    return this.usedInCode;
  }

  public setUsedInCode(val: boolean, propogate: boolean = false): void {
    this.usedInCode = val;
    if (propogate) {
      GlobalEventDispatcher.getInstance().dispatchEvent("PROPERTIES_CHANGED", {
        target: this.view,
      } as PropsChangeData);
    }
  }

  override update(dt: number) {
    super.update(dt);
    if (this.crosshair) {
      if (this.view) {
        let numberOfChildren = this.view.children.length;
        if (numberOfChildren > 1) {
          this.crosshair.visible = false;
        }
        else {
          this.crosshair.visible = true;
          this.crosshair.x = 0;
          this.crosshair.y = 0;
        }
      }
    }
  }

  override setView(view: PIXI.Container): void {
    if (this.type === "none") {
      let model = Model.getInstance();
      AssetsMap.set(view, this);
      return;
    }
    super.setView(view);
  }

  override copyOrientationToOtherInstances(): void {
    ////----now copy to all other instances
    let model = Model.getInstance();
    let parent = this.view!.parent;
    let portrait: OrientationProps | undefined = this.orientationProps.get(Orientation.PORTRAIT);
    let landscape: OrientationProps | undefined = this.orientationProps.get(Orientation.LANDSCAPE);
    if (parent) {
      let parentBaseController: BaseController | undefined = AssetsMap.get(parent);
      if (parentBaseController instanceof ContainerController) {
        let parentController: ContainerController = parentBaseController;

        let templateName = parentController.templateName;
        //these are all other parent controllers
        let affectedContainers: ContainerController[] = TemplatesManager.getAllControllers(templateName);
        for (let i = 0; i < affectedContainers.length; i++) {
          let container = affectedContainers[i];
          //get everyone but my parent
          if (container && container != parentController && container.view) {

            let otherChild: PIXI.Container = container.view.getChildByName(this.view!.name!) as PIXI.Container;
            let childController: BaseController | undefined = AssetsMap.get(otherChild);
            if (childController) {
              childController.recordOrientation(true);
              childController.setOrientationProps(Orientation.PORTRAIT, portrait!);
              childController.setOrientationProps(Orientation.LANDSCAPE, landscape!);
            }
          }
        }
      }
    }



    /////
  }

  //every time we make a change to the asset, we need to update the timeline
  //this updates the last key frame before the current frame (or the current frame)
  setFrameProps() {
    let model = Model.getInstance();
    let parent = this.view!.parent;
    if (parent) {
      let parentController = AssetsMap.get(parent) as ContainerController;
      if (parentController) {
        let ts: TimeLineAsset = TemplatesManager.getChildTimeline(
          parentController.templateName,
          this.view!.name!
        ) as TimeLineAsset;
        if (ts) {

          let x = this.view!.x;
          let y = this.view!.y;
          let rotation = this.view!.rotation;
          let scaleX = this.view!.scale.x;
          let scaleY = this.view!.scale.y;
          let alpha = this.view!.alpha;
          let pivotX = this.view!.pivot.x;
          let pivotY = this.view!.pivot.y;
          let matrix = this.view!.localTransform;
          let isKeyFrame: boolean = ts.getFrame(model.currentFrame) != undefined;
          if (!isKeyFrame) {
            return;
          }
          let skewX = this.view!.rotation - this.view!.skew.x;
          let skewY = this.view!.rotation + this.view!.skew.y;
          DebugUtils.log("setFrameProps setting frame", this.view!.name, "currentFrame", model.currentFrame, "x", x, "y", y, "scaleX", scaleX, "scaleY", scaleY, "alpha", alpha, "pivotX", pivotX, "pivotY", pivotY, "skewX", skewX, "skewY", skewY);
          ts.setFrameProps(
            model.currentFrame,
            x,
            y,
            rotation,
            scaleX,
            scaleY,
            alpha,
            pivotX,
            pivotY,
            skewX,
            skewY
          );
        }
      }
    }
  }







}
