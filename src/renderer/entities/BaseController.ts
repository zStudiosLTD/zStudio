import * as PIXI from "pixi.js"; // Import the 'PIXI' module
import { v4 as uuidv4 } from "uuid";
import { AssetHolderController, Orientation } from "../AssetHolderController";
import { EventDispatcher } from "../EventDispatcher";
import { MouseEvents } from "../Events";
import { GlobalEventDispatcher } from "../GlobalEventDispatcher";
import { GraphicsController } from "./GraphicsController";
import { HierarchyManager } from "../HierarchyManager";
import { Model } from "../Model";
import { TransformFrameUndoData, TransformUndoData, UndoManager, UndoRenameData, UndoTaskType } from "../UndoManager";
import { AnchorConsts, AnchorUtils } from "../utils/AnchorUtils";
import { ColorChanger } from "../utils/ColorChanger";
import { MathUtils } from "../utils/MathUtils";
import { OrientationProps, OrientationUtils } from "../utils/OrientationUtils";
import { SelectionManager } from "./SelectionManager";
import { DebugUtils } from "../../DebugUtils";
import { InputHandler } from "../utils/InputHandler";
import { StyleType, StyleUtils } from "../utils/StyleUtils";
import { AssetsMap } from "../utils/AssetsMap";
import { AssetProps } from "../TimelineAsset";
import { PropsChangeData } from "../utils/TemplatesManager";
import { ContainerController } from "./ContainerController";
import { BoneController } from "./BoneController";
import { BonesMap } from "../utils/BonesMap";
import { Updatables } from "../utils/Updatables";


export class BaseController extends EventDispatcher {

  public orientationProps: Map<string, OrientationProps> = new Map<string, OrientationProps>();
  private prevOrientationProps: Map<string, OrientationProps> | null = null;
  private prevAssetProps: AssetProps | null = null;
  // The RESTORE_TRANSFORM task (if any) already pushed for the gesture currently in
  // progress — i.e. since the last recordOrientation() call. setTransform/setAlpha/setSkew
  // all funnel repeated recordUndo=true calls within one gesture (a multi-step scrub-drag,
  // a slider's live callback, several keystrokes before blur, etc.) into updating this same
  // task's "after" snapshot instead of pushing a fresh (and mostly-empty) entry each time —
  // otherwise only the *first* such call within a gesture would actually record anything,
  // silently leaving redo (and any later undo) pointing at a stale intermediate state.
  private pendingUndoData: TransformUndoData | null = null;

  public guide: boolean = false;
  public editorOnly: boolean = false;
  private _isLocked: boolean = false;
  private lastClickTime = 0;

  protected activeInHierarchy: boolean = false;
  private selected: boolean = false;
  private lastParent: PIXI.Container | undefined;
  private speed: number = 1;
  public uniformScale: boolean = true;

  public startDragPosX = 0;
  public startDragPosY = 0;
  public startScaleX = 1;
  public startScaleY = 1;
  public startDragRotation = 0;
  public dragOffsetX = 0;
  public dragOffsetY = 0;
  public startDragMouseX = 0;
  public startDragMouseY = 0;
  public currAnchorPosX = 0;
  public currAnchorPosY = 0;
  
  protected view: PIXI.Container | undefined;

  private onDragStartBound: Function | undefined;
  private handleClickBound: Function | undefined;
  // Named (not an inline arrow) so removeListeners can detach it; an inline one piled up a
  // new copy on every applyListenersOnlyToSelection, firing CONTAINER_CLICKED N times per click.
  private onPointerDownBound = (): void => {
    this.startTime = Date.now();
    this.startViewClickX = this.view?.x;
    this.startViewClickY = this.view?.y;
    GlobalEventDispatcher.getInstance().dispatchEvent("CONTAINER_CLICKED");
  };
  private onDragEndBound: Function | undefined;
  private resolutionChangedBound: Function | undefined;
  private onDownPressedBound: ((key: string) => void) | undefined;
  private onUpPressedBound: ((key: string) => void) | undefined;
  private onLeftPressedBound: ((key: string) => void) | undefined;
  private onRightPressedBound: ((key: string) => void) | undefined;

  public color: number = 0xffffff * Math.random();
  public uniqueId: string;

  private isDragging: boolean = false;
  private _axisLock: 'x' | 'y' | null = null;
  disabled: boolean = false;
  private startTime: number = 0;
  /** Screen px the pointer must travel from the press before a drag starts moving the asset. */
  static readonly DRAG_THRESHOLD = 4;
  private pressScreenX = 0;
  private pressScreenY = 0;
  /** False until the pointer leaves DRAG_THRESHOLD, so a click never nudges the asset. */
  private dragActivated = false;
  startViewClickX: number | undefined;
  startViewClickY: number | undefined;

  static SelectedColors: Map<number, boolean> = new Map();

  

  constructor() {
    super();
    this.orientationProps = new Map<string, OrientationProps>();

    this.uniqueId = uuidv4();
    //DebugUtils.log("uniqueId", this.uniqueId);

    let color = ColorChanger.getRandomSimilarColor(StyleUtils.StageColor, 0.4);
    let numTries = 10;
    let thisTry = 0;
    while (BaseController.SelectedColors.has(color)) {
      color = ColorChanger.getRandomSimilarColor(StyleUtils.StageColor, 0.4);
      thisTry++;
      if (thisTry > numTries) {
        break;
      }
    }
    this.color = color;
    this.resolutionChangedBound = this.setTransformByOrientation?.bind(this)
    BaseController.SelectedColors.set(color, true);
    GlobalEventDispatcher.getInstance().addEventListener("RESOLUTION_CHANGED", this.resolutionChangedBound as any);

    this.onDownPressedBound = this.onDownPressed.bind(this);
    this.onUpPressedBound = this.onUpPressed.bind(this);
    this.onLeftPressedBound = this.onLeftPressed.bind(this);
    this.onRightPressedBound = this.onRightPressed.bind(this);

    InputHandler.getInstance().regiterForKeyUp(
      Model.KEYS.DOWN,
      this.onDownPressedBound
    );

    InputHandler.getInstance().regiterForKeyUp(
      Model.KEYS.UP,
      this.onUpPressedBound
    );

    InputHandler.getInstance().regiterForKeyUp(
      Model.KEYS.LEFT,
      this.onLeftPressedBound
    );

    InputHandler.getInstance().regiterForKeyUp(
      Model.KEYS.RIGHT,
      this.onRightPressedBound
    );

  }

  public getView(): PIXI.Container | undefined {
    return this.view;
  }

  public isVisual(): boolean {
    return false;
  }

  public getStyleType(): StyleType {

    if (this.isAnchored) {
      return "anchor";
    }

    if (this.view instanceof PIXI.Sprite) {
      return "sprite";
    }
    if (this.view instanceof PIXI.Text) {
      return "textField";
    }

    return "none";
  }

  onRightPressed(key: string) {
    if (this._isLocked) {
      return;
    }
    let model = Model.getInstance();
    if (model.isInputFocused()) {
      return;
    }
    if (this.disabled) {
      return;
    }
    if (!this.view || !this.view.parent) {
      return;
    }
    if (!this.isChildOfMain()) {
      return;
    }

    let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
    if (this.view && dragTargets.indexOf(this.view) === -1) {
      return;
    }
    this.recordOrientation(true);
    this.setTransform(
      this.view.x + this.speed,
      this.view.y,
      this.view.rotation,
      this.view.scale.x,
      this.view.scale.y,
      true,
      true
    );
  }

  onLeftPressed(key: string) {
    if (this._isLocked) {
      return;
    }
    let model = Model.getInstance();
    if (model.isInputFocused()) {
      return;
    }
    if (this.disabled) {
      return;
    }
    if (!this.view || !this.view.parent) {
      return;
    }
    if (!this.isChildOfMain()) {
      return;
    }

    let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
    if (this.view && dragTargets.indexOf(this.view) === -1) {
      return;
    }
    this.recordOrientation(true);
    this.setTransform(
      this.view.x - this.speed,
      this.view.y,
      this.view.rotation,
      this.view.scale.x,
      this.view.scale.y,
      true,
      true
    );
  }

  onUpPressed(key: string) {
    if (this._isLocked) {
      return;
    }
    let model = Model.getInstance();
    if (model.isInputFocused()) {
      return;
    }
    if (this.disabled) {
      return;
    }
    if (!this.view || !this.view.parent) {
      return;
    }
    if (!this.isChildOfMain()) {
      return;
    }

    let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
    if (this.view && dragTargets.indexOf(this.view) === -1) {
      return;
    }
    this.recordOrientation(true);
    this.setTransform(
      this.view.x,
      this.view.y - this.speed,
      this.view.rotation,
      this.view.scale.x,
      this.view.scale.y,
      true,
      true
    );
  }

  onDownPressed(key: string) {
    if (this._isLocked) {
      return;
    }
    let model = Model.getInstance();
    if (model.isInputFocused()) {
      return;
    }
    if (this.disabled) {
      return;
    }
    if (!this.view || !this.view.parent) {
      return;
    }
    if (!this.isChildOfMain()) {
      return;
    }

    let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
    if (this.view && dragTargets.indexOf(this.view) === -1) {
      return;
    }
    this.recordOrientation(true);
    this.setTransform(
      this.view.x,
      this.view.y + this.speed,
      this.view.rotation,
      this.view.scale.x,
      this.view.scale.y,
      true,
      true
    );
  }

  public set isLocked(value: boolean) {
    this._isLocked = value;
    if (this.view && !this.view.destroyed) {
      this.view.interactive = !value;
      this.view.eventMode = value ? "none" : "static";
      this.view.interactiveChildren = !value;
    }
  }

  public get isLocked(): boolean {
    return this._isLocked;
  }



  public setOrientations(orientations: Map<string, OrientationProps>) {
    if (!orientations) {
      return;
    }
    this.orientationProps = orientations;
  }

  public setOrientationProps(orientation: Orientation, props: OrientationProps) {
    if (!props) {
      return;
    }
    this.orientationProps.set(orientation, props);
  }

  public parentIsAnimationItem(): boolean {
    if (!this.view || !this.view.parent) {
      return false;
    }
    let parentController: BaseController | undefined = AssetsMap.get(this.view.parent as PIXI.Container);
    if (parentController) {
      if (parentController instanceof ContainerController) {
        let c: ContainerController = parentController as ContainerController;
        if (c.type === "animation") {
          return true;
        }
      }
    }
    return false;
  }


  public setTransformByOrientation(propogate: boolean) {
    if (this.view && this.view.destroyed === false && this.view.parent) {
      let model = Model.getInstance();
      let orientation: Orientation = AssetHolderController.getInstance().getOrientation();
      let orientationProps: OrientationProps | undefined = OrientationUtils.getOrientationProps(this, orientation);
      if (orientationProps && !this.parentIsAnimationItem()) {
        this.view.pivot.set(orientationProps.pivotX, orientationProps.pivotY);
        this.view.x = orientationProps.x;
        this.view.y = orientationProps.y;
        this.view.rotation = orientationProps.rotation;
        this.view.scale.x = orientationProps.scaleX;
        this.view.scale.y = orientationProps.scaleY;
        this.setAlphaInternal(orientationProps.alpha);

        this.view.visible = orientationProps.visible;
        if (orientationProps.skewY !== undefined) {
          this.view.skew.y = orientationProps.skewY - orientationProps.rotation;
        } else {
          this.view.skew.y = 0;
        }
        if (orientationProps.skewX !== undefined) {
          this.view.skew.x = orientationProps.rotation - orientationProps.skewX;
        } else {
          this.view.skew.x = 0;
        }

        this.view.updateTransform();
        if (propogate) {
          GlobalEventDispatcher.getInstance().dispatchEvent("SET_UNDO_TRANSFORM", {
            target: this.view,
            recordUndo: false
          });
        }

      }
    }
  }



  public get isAnchored(): boolean {
    let orientation: Orientation = AssetHolderController.getInstance().getOrientation();
    let orientationProps: OrientationProps | undefined = OrientationUtils.getOrientationProps(this, orientation);
    let model = Model.getInstance();
    if (orientationProps && !this.parentIsAnimationItem()) {
      return orientationProps.isAnchored;
    }
    return false;
  }

  public set isAnchored(value: boolean) {
    let orientation: Orientation = AssetHolderController.getInstance().getOrientation();
    let orientationProps: OrientationProps | undefined = OrientationUtils.getOrientationProps(this, orientation);
    let model = Model.getInstance();
    if (orientationProps && !this.parentIsAnimationItem()) {
      orientationProps.isAnchored = value;
      this.orientationProps.set(orientation, orientationProps);
    }
  }

  public set anchorType(anchor: AnchorConsts) {
    let orientation: Orientation = AssetHolderController.getInstance().getOrientation();
    let orientationProps: OrientationProps | undefined = OrientationUtils.getOrientationProps(this, orientation);
    let model = Model.getInstance();
    if (orientationProps && !this.parentIsAnimationItem()) {
      orientationProps.anchorType = anchor;
      orientationProps.anchorPercentage = AnchorUtils.getAnchorTopLeftPercentages(this.view!);
      this.orientationProps.set(orientation, orientationProps);
    }
  }

  public get anchorType(): AnchorConsts | undefined {
    let orientation: Orientation = AssetHolderController.getInstance().getOrientation();
    let orientationProps: OrientationProps | undefined = OrientationUtils.getOrientationProps(this, orientation);
    let model = Model.getInstance();
    if (orientationProps && !this.parentIsAnimationItem()) {
      return orientationProps.anchorType;
    }
    return AnchorConsts.NONE;
  }

  hide() {
    let view = this.view as PIXI.Container;
    if (!view) {
      return;
    }
    view.visible = false;
  }

  deselect() {
    this.selected = false;
  }

  select() {
    this.selected = true;
    this.drawSquare();
  }

  drawAnchorSquare() {
    if (!this.view) {
      return;
    }

    if (!this.isAnchored || this.anchorType === AnchorConsts.NONE) {
      return;
    }
    if (!AssetsMap.get(this.view)) {
      //DebugUtils.log("drawAnchorSquare", this.view.name, "not in assetsMap!");
      return;
    }
    let topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
    if (topAsset) {
      if (this.view.parent !== topAsset) {
        return;
      }
    }

    let anchorType = this.anchorType;
    let canvasBounds: PIXI.Rectangle = AssetHolderController.getInstance().getCanvasBounds();
    const { x, y, width, height } = this.view!.getBounds();
    const globalPosition = this.view!.getGlobalPosition();
    let GREEN = StyleUtils.AnchorColor;

    GraphicsController.addFunction(() => {
      switch (anchorType) {
        /*
        case AnchorConsts.TOP_LEFT:
          //line to the top
          GraphicsController.DrawLine(
            x + width / 2, y, x + width / 2, canvasBounds.y, GREEN);
          //line to the left
          GraphicsController.DrawLine(
            x, y + height / 2, canvasBounds.x, y + height / 2, GREEN);
          break;
        case AnchorConsts.LEFT:
          //line up to the center
          GraphicsController.DrawLine(
            x, y + height / 2, x, canvasBounds.y + canvasBounds.height / 2, GREEN);
          //line to the left
          GraphicsController.DrawLine(
            x, y + height / 2, canvasBounds.x, y + height / 2, GREEN);
          break;
        case AnchorConsts.TOP:
          //line to the top
          GraphicsController.DrawLine(
            x + width / 2, y, x + width / 2, canvasBounds.y, GREEN);
          break;
        case AnchorConsts.TOP_RIGHT:
          //line to the top
          GraphicsController.DrawLine(
            x + width / 2, y, x + width / 2, canvasBounds.y, GREEN);
          //line to the right
          GraphicsController.DrawLine(
            x + width, y + height / 2, canvasBounds.x + canvasBounds.width, y + height / 2, GREEN);
          break;
        case AnchorConsts.RIGHT:
          //line to the right
          GraphicsController.DrawLine(
            x + width, y + height / 2, canvasBounds.x + canvasBounds.width, y + height / 2, GREEN);
          break;
        case AnchorConsts.BOTTOM_LEFT:
          //line to the left
          GraphicsController.DrawLine(
            x, y + height / 2, canvasBounds.x, y + height / 2, GREEN);
          //line to the bottom
          GraphicsController.DrawLine(
            x + width / 2, y + height, x + width / 2, canvasBounds.y + canvasBounds.height, GREEN);
          break;
        case AnchorConsts.BOTTOM_RIGHT:
          //line to the bottom
          GraphicsController.DrawLine(
            x + width / 2, y + height, x + width / 2, canvasBounds.y + canvasBounds.height, GREEN);
          //line to the right
          GraphicsController.DrawLine(
            x + width, y + height / 2, canvasBounds.x + canvasBounds.width, y + height / 2, GREEN);
          break;

        case AnchorConsts.BOTTOM:
          //line to the bottom
          GraphicsController.DrawLine(
            x + width / 2, y + height, x + width / 2, canvasBounds.y + canvasBounds.height, GREEN);
          break;
          */
        case AnchorConsts.CENTER:
          // Draw lines to the center of the canvas
          GraphicsController.DrawLine(
            x + width / 2, y + height / 2,
            globalPosition!.x,//canvasBounds.x + canvasBounds.width / 2,
            globalPosition!.y,//canvasBounds.y + canvasBounds.height / 2, 
            GREEN
          );
          break;
        default:
          console.warn("Unknown anchor type:", anchorType);
          return;
      }
      GraphicsController.DrawSquare(x, y, width, height, GREEN);
    });
  }

  drawSquare(isBase: boolean = true): void {
    const { x, y, width, height } = this.view!.getBounds();
    let color = StyleUtils.DefaultColor;
    if (this.guide) {
      color = StyleUtils.AnchorColor;
    }
    GraphicsController.addFunction(() => {

      GraphicsController.DrawSquare(x, y, width, height);
    });
    GraphicsController.addObjToSelection(x, y, width, height, this.view!, color, isBase);
  }

  public setCurrentTransform(): void {

    //empty
  }

  public setView(view: PIXI.Container) {
    let model = Model.getInstance();
    this.view = view;
    //DebugUtils.log("setView", this.view.name, "added to Model.assetsMap!");
    AssetsMap.set(this.view, this);

    this.onDragStartBound = (e: any) => {
      let dragTargets: PIXI.Container[] =
        SelectionManager.getInstance().getDragTargets();
      if (dragTargets.includes(this.view!)) {
        for (let i = 0; i < dragTargets.length; i++) {
          let controller: BaseController | undefined = AssetsMap.get(
            dragTargets[i]
          );
          controller?.onDragStart(e);
        }
      }

    };
    this.handleClickBound = this.handleClick.bind(this);
    this.onDragEndBound = () => {
      let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
      if (dragTargets.includes(this.view!)) {
        for (let i = 0; i < dragTargets.length; i++) {
          let controller: BaseController | undefined = AssetsMap.get(
            dragTargets[i]
          );
          controller?.onDragEnd();
        }
      }


    };

    //this.addListeners();
    //view.interactive = true;
  }

  public removeListeners() {
    let view = this.view as PIXI.Container;
    if (!view) {
      return;
    }

    view.off(MouseEvents.POINTER_DOWN, this.onDragStartBound as any);
    view.off(MouseEvents.POINTER_DOWN, this.onPointerDownBound);
    view.off(MouseEvents.CLICK, this.handleClickBound as any);
    view.off(MouseEvents.POINTER_UP, this.onDragEndBound as any);
    view.off(MouseEvents.POINTER_UP_OUTSIDE, this.onDragEndBound as any);
    view.hitArea = null;
    view.interactive = false;
    this.activeInHierarchy = false;
    view.eventMode = "none";

    //DebugUtils.log(view.name, "remove listeners");
  }

  public addListeners() {
    let view = this.view as PIXI.Container;
    if (!view) {
      return;
    }

    this.activeInHierarchy = true;
    view.interactive = true;
    view.interactiveChildren = true;
    view.eventMode = "static";
    this.updateHitArea(view);

    // Remove first so repeated addListeners calls never stack duplicate handlers.
    view.off(MouseEvents.POINTER_DOWN, this.onDragStartBound as any);
    view.off(MouseEvents.POINTER_DOWN, this.onPointerDownBound);
    view.off(MouseEvents.CLICK, this.handleClickBound as any);
    view.on(MouseEvents.POINTER_DOWN, this.onDragStartBound as any);
    view.on(MouseEvents.POINTER_DOWN, this.onPointerDownBound);
    view.on(MouseEvents.CLICK, this.handleClickBound as any);

    //DebugUtils.log(view.name, "added listeners");


  }

  /**
   * The hit area reads the container's bounds at hit-test time instead of storing a copy.
   * A stored rectangle went stale whenever content changed after listeners were applied
   * (textures that finish loading late on paste/Photoshop/component import, text edits),
   * and since PIXI prunes everything outside an ancestor's hitArea, the new content stayed
   * unclickable until something re-ran applyListenersOnlyToSelection (e.g. drill in/out).
   *
   * Bounds are cached for one frame: PIXI hit-tests on every pointermove (and every tick,
   * since the stage root is eventMode "dynamic"), and recomputing a recursive
   * getLocalBounds() for every asset each time made dragging lag in larger scenes.
   */
  public updateHitArea(container: PIXI.Container) {
    let cachedFrame = -1;
    const bounds = new PIXI.Rectangle();
    container.hitArea = {
      contains: (x: number, y: number): boolean => {
        if (container.destroyed) return false;
        if (cachedFrame !== Updatables.frame) {
          bounds.copyFrom(container.getLocalBounds());
          cachedFrame = Updatables.frame;
        }
        return bounds.contains(x, y);
      },
    };
  }

  getProps(): any {
    return {
      type: "transform",
      data: {
        x: this.view?.x,
        y: this.view?.y,
        rotation: this.view?.rotation,
        scaleX: this.view?.scale.x,
        scaleY: this.view?.scale.y,
        alpha: this.view?.alpha,
        pivotX: this.view?.pivot.x,
        pivotY: this.view?.pivot.y,
      }

    };
  }


  private isChildOfMain(): boolean {
    if (!this.view || !this.view.parent) {
      return false;
    }
    let parent = this.view.parent;
    while (parent) {
      if (parent.name === "main") {
        return true;
      }
      parent = parent.parent;
    }
    return false;
  }

  public update(dt: number) {
    if (this.disabled) {
      return;
    }
    if (!this.view || !this.view.parent) {
      return;
    }
    if (!this.isChildOfMain()) {
      return;
    }

    this.drawAnchorSquare();

    let model = Model.getInstance();
    let dragTargets: PIXI.Container[] =
      SelectionManager.getInstance().getDragTargets();
    if (this.view && dragTargets.indexOf(this.view) != -1) {
      if (this.isDragging && !this.dragActivated &&
        Math.abs(model.mouseX - this.pressScreenX) <= BaseController.DRAG_THRESHOLD &&
        Math.abs(model.mouseY - this.pressScreenY) <= BaseController.DRAG_THRESHOLD) {
        // Still within click tolerance: don't move anything yet.
      } else if (this.isDragging) {
        this.dragActivated = true;
        if (Model.keysPressed[Model.KEYS.ROTATE]) {
          if (model.isInputFocused()) {
            return;
          }
          if (this._isLocked) {
            return;
          }
          this.rotate();
        } else if (Model.keysPressed[Model.KEYS.MOVE_AXIS]) {
          if (model.isInputFocused()) {
            return;
          }
          if (this._isLocked) {
            return;
          }
          this.moveAxis();
        } else {
          this.moveDragTarget();
        }
        this.dragging();

      }

      if (Model.keysPressed[Model.KEYS.RESIZE]) {
        if (model.isInputFocused()) {
          return;
        }
        if (this._isLocked) {
          return;
        }
        //this.resizeHover();
        this.onResize();
      } else {
        this.speed = 1;
        if (Model.keysPressed[Model.KEYS.SHIFT]) {
          this.speed = 10;
        }
      }

      if (this.view) {
        this.drawSquare();
      }

      if (Model.keysPressed[Model.KEYS.DELETE]) {
        if (this._isLocked) {
          return;
        }
        if (model.isInputFocused()) {
          return;
        }
        if(this.view && !this.view.destroyed)
        {
          GlobalEventDispatcher.getInstance().dispatchEvent(
          "ASSET_DELETED",
          this
        );
        }
        
      }
    }
    if (this.activeInHierarchy) {
      GraphicsController.addFunction(() => {
        GraphicsController.DrawCrosshair(
          this.view as PIXI.Container,
          25,
          3,
          this.color
        );
      });
    }
  }

  private getSyblings(): PIXI.Container[] {
    let siblings: PIXI.Container[] = [];
    if (this.view && this.view.parent) {
      for (let i = 0; i < this.view.parent.children.length; i++) {
        let child = this.view.parent.children[i] as PIXI.DisplayObject;
        if (child instanceof PIXI.Container) {
          if (child !== this.view) {
            siblings.push(child);
          }
        }
      }
    }
    return siblings;
  }

  public setFilters(filters: PIXI.Filter[]) {
    if (this.view) {
      this.view.filters = filters;
    }
  }

  public setName(name: string, recordUndo: boolean = true, propogate: boolean = true) {
    if (this.view) {
      if (recordUndo) {
        UndoManager.addFunction({
          type: UndoTaskType.RENAME_ASSET,
          timestamp: Date.now(),
          data: {
            controller: this,
            oldName: this.view.name,
            newName: name
          } as UndoRenameData
        });
      }
      const oldName = this.view.name;
      this.view.name = name;
      if (propogate) {
        GlobalEventDispatcher.getInstance().dispatchEvent("NAME_CHANGED", {
          oldName: oldName,
          newName: name,
          target: this.view,
        });
      }

    }
  }

  
  public setTransform(
    x: number,
    y: number,
    rotation: number,
    scaleX: number,
    scaleY: number,
    propogate: boolean,
    recordUndo: boolean
  ) {

    if (this.view) {

      if (this._isLocked) {
        return;
      }
      if (this.view.destroyed) {
        return;
      }


      let orientation: Orientation = AssetHolderController.getInstance().getOrientation();
      let orientationProps: OrientationProps | undefined = OrientationUtils.getOrientationProps(this, orientation);
      let model = Model.getInstance();

      if (orientationProps && !this.parentIsAnimationItem()) {
        if (orientationProps.x !== x) orientationProps.x = x;
        if (orientationProps.y !== y) orientationProps.y = y;
        if (orientationProps.rotation !== rotation) orientationProps.rotation = rotation;
        if (orientationProps.scaleX !== scaleX) orientationProps.scaleX = scaleX;
        if (orientationProps.scaleY !== scaleY) orientationProps.scaleY = scaleY;

        if (orientationProps.isAnchored) {
          orientationProps.anchorPercentage = AnchorUtils.getAnchorTopLeftPercentages(this.view!);
        }

        this.orientationProps.set(orientation, orientationProps);
        //after i set the orientation props, i need to compare the to the previous ones i explicitly got before
        if (recordUndo) {

          const addTransformUndoData = () => {
            if (this.pendingUndoData) {
              // A later recordUndo=true call within the same gesture (since the last
              // recordOrientation()) — refresh the "after" snapshot on the task already
              // pushed for it instead of adding another one.
              this.pendingUndoData.afterOrientationProps = OrientationUtils.duplicateOrientationsProps(this);
              return;
            }
            if (!this.prevOrientationProps) {
              return;
            }
            if (OrientationUtils.are2SetsOfOrientationsEqual(this.prevOrientationProps, this.orientationProps)) {
              DebugUtils.log("Orientation properties are equal", this.view?.name);
              return;
            }
            DebugUtils.log("addTransformUndoData", this.view?.name);
            let data: TransformUndoData = {
              controller: this,
              parent: this.view?.parent as PIXI.Container,
              prevOrientationProps: this.prevOrientationProps!,
              // Snapshot the just-applied state too — this.orientationProps was already
              // updated in place above, so it still reflects the "after" values here.
              // Lets redo re-apply this change instead of only being able to undo it.
              afterOrientationProps: OrientationUtils.duplicateOrientationsProps(this)
            };
            this.prevOrientationProps = null;
            this.pendingUndoData = data;

            //add undo from drag start
            UndoManager.addFunction({
              type: UndoTaskType.RESTORE_TRANSFORM,
              timestamp: Date.now(),
              data: data
            });

          }
          addTransformUndoData();
        }

      } else {
        //this is in an animation frame, so no orientation props
        //we need to save the latest AssetProps for undo
        if (recordUndo) {

          const addTransformUndoData = () => {
            if (!this.prevAssetProps) {
              return;
            }
            let data: TransformFrameUndoData = {
              controller: this,
              prevAssetProps: new AssetProps()
            };
            data.prevAssetProps.easing = this.prevAssetProps.easing;
            data.prevAssetProps.x = this.prevAssetProps.x;
            data.prevAssetProps.y = this.prevAssetProps.y;
            data.prevAssetProps.rotation = this.prevAssetProps.rotation;
            data.prevAssetProps.scaleX = this.prevAssetProps.scaleX;
            data.prevAssetProps.scaleY = this.prevAssetProps.scaleY;
            data.prevAssetProps.alpha = this.prevAssetProps.alpha;
            data.prevAssetProps.pivotX = this.prevAssetProps.pivotX;
            data.prevAssetProps.pivotY = this.prevAssetProps.pivotY;
            data.prevAssetProps.skewX = this.prevAssetProps.skewX;
            data.prevAssetProps.skewY = this.prevAssetProps.skewY;
            data.prevAssetProps.hasExplicitSkew = this.prevAssetProps.hasExplicitSkew;
            data.prevAssetProps.endFrame = 0;
            data.prevAssetProps.startFrame = model.currentFrame;
            this.prevAssetProps = null;

            //add undo from drag start
            UndoManager.addFunction({
              type: UndoTaskType.UNDO_ANIM_TRANSFORM_FRAME,
              timestamp: Date.now(),
              data: data
            });
            /**/

          }
          addTransformUndoData();
        }
      }


      this.view.x = x;
      this.view.y = y;
      this.view.rotation = rotation;
      this.view.scale.x = scaleX;
      this.view.scale.y = scaleY;
      if (propogate && !Model.savingInProgress) {
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "PROPERTIES_CHANGED",
          { target: this.view, recordUndo: recordUndo }
        );
      }
    }
  }

  copyOrientationToOtherInstances() {
    console.warn("copyOrientationToOtherInstances not implemented in BaseController");
  }

  public setPivot(pivot: PIXI.Point) {
    if (this.view) {
      if (this.view.destroyed) {
        return;
      }
      if (this._isLocked) {
        return;
      }
      let orientation: Orientation = AssetHolderController.getInstance().getOrientation();
      let orientationProps: OrientationProps | undefined = OrientationUtils.getOrientationProps(this, orientation);
      let model = Model.getInstance();
      if (orientationProps && !this.parentIsAnimationItem()) {
        orientationProps.pivotX = pivot.x;
        orientationProps.pivotY = pivot.y;
        this.orientationProps.set(orientation, orientationProps);
      }
      this.view.pivot = pivot;
      GlobalEventDispatcher.getInstance().dispatchEvent("PIVOT_SET");
    }
  }

  public setAlpha(alpha: number, propogate: boolean, recordUndo: boolean) {
    if (this.view) {
      if (this.view.destroyed) {
        return;
      }
      if (this._isLocked) {
        return;
      }
      let orientation: Orientation = AssetHolderController.getInstance().getOrientation();
      let orientationProps: OrientationProps | undefined = OrientationUtils.getOrientationProps(this, orientation);
      let model = Model.getInstance();
      if (orientationProps && !this.parentIsAnimationItem()) {

        orientationProps.alpha = alpha;
        this.orientationProps.set(orientation, orientationProps);
        if (recordUndo && this.pendingUndoData) {
          // A later recordUndo=true call within the same gesture — refresh the "after"
          // snapshot on the task already pushed for it instead of adding another one.
          this.pendingUndoData.afterOrientationProps = OrientationUtils.duplicateOrientationsProps(this);
        } else if (recordUndo && this.prevOrientationProps) {
          const data: TransformUndoData = {
            parent: this.view?.parent,
            controller: this,
            prevOrientationProps: this.prevOrientationProps,
            // orientationProps.alpha (above) already reflects the new value here, so
            // this snapshot captures the "after" state — lets redo re-apply it.
            afterOrientationProps: OrientationUtils.duplicateOrientationsProps(this)
          } as TransformUndoData;
          this.prevOrientationProps = null;
          this.pendingUndoData = data;
          UndoManager.addFunction({
            type: UndoTaskType.RESTORE_TRANSFORM,
            timestamp: Date.now(),
            data: data
          });
        }

      }
      this.setAlphaInternal(alpha);
      
      
      if (propogate) {
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "ALPHA_CHANGED",
          { target: this.view!, recordUndo: recordUndo } as PropsChangeData
        );
      }
    }
  }

  //if this asset is currently not in the drill down, it is hidden with alpha 0.5
  //all changes to alpha from propogated syblings will not reflect now, but only when finished drilling into current sybling
  //when drill down is complete, revert to the correct alpha saved in prevAlpha
  public setAlphaInternal(newAlpha: number): void {
    if(this.view && !this.view.destroyed)
    {
      if((this.view as any).prevAlpha !== undefined)
        {
          (this.view as any).prevAlpha = newAlpha;
        }
        else{
          this.view.alpha = newAlpha;
        }
    }
  }

  public setSkew(skewX: number, skewY: number, propogate: boolean, recordUndo: boolean): void {
    if (this.view) {
      if (this._isLocked) return;
      if (this.view.destroyed) return;

      let orientation: Orientation = AssetHolderController.getInstance().getOrientation();
      let orientationProps: OrientationProps = OrientationUtils.getOrientationProps(this, orientation);
      let model = Model.getInstance();

      if (!this.parentIsAnimationItem()) {
        orientationProps.skewX = skewX;
        orientationProps.skewY = skewY;
        this.orientationProps.set(orientation, orientationProps);
        if (recordUndo && this.pendingUndoData) {
          // A later recordUndo=true call within the same gesture (a scrub-drag on the
          // numeric field fires one of these per mousemove) — refresh the "after" snapshot
          // on the task already pushed for it instead of adding another one.
          this.pendingUndoData.afterOrientationProps = OrientationUtils.duplicateOrientationsProps(this);
        } else if (recordUndo && this.prevOrientationProps) {
          const data: TransformUndoData = {
            parent: this.view?.parent,
            controller: this,
            prevOrientationProps: this.prevOrientationProps,
            // orientationProps.skewX/Y (above) already reflect the new values here, so
            // this snapshot captures the "after" state — lets redo re-apply it.
            afterOrientationProps: OrientationUtils.duplicateOrientationsProps(this)
          } as TransformUndoData;
          this.prevOrientationProps = null;
          this.pendingUndoData = data;
          UndoManager.addFunction({
            type: UndoTaskType.RESTORE_TRANSFORM,
            timestamp: Date.now(),
            data: data
          });
        }
      }

      this.view.skew.y = skewY - this.view.rotation;
      this.view.skew.x = this.view.rotation - skewX;

      if (propogate) {
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "PROPERTIES_CHANGED",
          { target: this.view!, recordUndo: recordUndo } as PropsChangeData
        );
      }
    }
  }

  public setVisible(visible: boolean, propogate: boolean, recordUndo: boolean) {
    if (this.view) {
      let orientation: Orientation = AssetHolderController.getInstance().getOrientation();
      let orientationProps: OrientationProps | undefined = OrientationUtils.getOrientationProps(this, orientation);
      let model = Model.getInstance();
      if (orientationProps && !this.parentIsAnimationItem()) {

        this.orientationProps.set(orientation, orientationProps);
        this.recordOrientation(propogate);
        if (recordUndo) {
          UndoManager.addFunction({
            type: UndoTaskType.RESTORE_TRANSFORM,
            timestamp: Date.now(),
            data: {
              parent: this.view?.parent,
              controller: this,
              prevOrientationProps: this.prevOrientationProps!
            } as TransformUndoData
          });
        }
        orientationProps.visible = visible;
      }
      this.view.visible = visible;
      if (propogate) {
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "VISIBILITY_CHANGED",
          { target: this.view!, recordUndo: recordUndo } as PropsChangeData
        );
      }
    }
  }

  onResize() {
    if (!this.view) {
      return;
    }
    if (this._isLocked) {
      return;
    }
    if (Model.keysPressed[Model.KEYS.LEFT]) {
      this.setTransform(
        this.view!.x,
        this.view!.y,
        this.view!.rotation,
        this.view!.scale.x - 0.01,
        this.view!.scale.y,
        true,
        false
      );
    }
    if (Model.keysPressed[Model.KEYS.RIGHT]) {
      this.setTransform(
        this.view!.x,
        this.view!.y,
        this.view!.rotation,
        this.view!.scale.x + 0.01,
        this.view!.scale.y,
        true,
        false
      );
    }
    if (Model.keysPressed[Model.KEYS.UP]) {
      this.setTransform(
        this.view!.x,
        this.view!.y,
        this.view!.rotation,
        this.view!.scale.x,
        this.view!.scale.y + 0.01,
        true,
        false
      );
    }
    if (Model.keysPressed[Model.KEYS.DOWN]) {
      this.setTransform(
        this.view!.x,
        this.view!.y,
        this.view!.rotation,
        this.view!.scale.x,
        this.view!.scale.y - 0.01,
        true,
        false
      );
    }
  }

  public dragging() {
    //empty
  }

  private resizeHover() {
    let model = Model.getInstance();
    if (this.view) {
      const offset = 5;
      const { x, y, width, height } = this.view.getBounds();
      if (
        this.isOnCol(x - offset, x + offset, y, y + height) ||
        this.isOnCol(x + width - offset, x + width + offset, y, y + height)
      ) {
        this.view.cursor = "col-resize";
      } else if (
        this.isOnCol(x, x + width, y - offset, y + offset) ||
        this.isOnCol(x, x + width, y + height - offset, y + height + offset)
      ) {
        this.view.cursor = "row-resize";
      } else {
        this.view.cursor = "default";
      }
    }
  }

  private isOnCol(
    left: number,
    right: number,
    top: number,
    btm: number
  ): boolean {
    let model = Model.getInstance();
    let a = model.mouseX >= left;
    let b = model.mouseX <= right;
    let c = model.mouseY >= top;
    let d = model.mouseY <= btm;
    return a && b && c && d;
  }

  public rotate() {
    let model = Model.getInstance();
    const parent = this.view!.parent;
    const localMousePosition = parent.toLocal(
      new PIXI.Point(model.mouseX, model.mouseY)
    );
    let rot = (this.startDragMouseX - localMousePosition.x) * 0.05;
    this.setTransform(
      this.view!.x,
      this.view!.y,
      this.startDragRotation + rot,
      this.view!.scale.x,
      this.view!.scale.y,
      true,
      false
    );
    this.drawSquare();
    
  }

  public setSelected(fromClickOnAsset: boolean = true): void {
    if (!this.view) {
      return;
    }

    if (this.view.destroyed) {
      return;
    }



    if (Model.keysPressed[Model.KEYS.SHIFT]) {
      //if this asset is already selected, remove it from the selection
      let selectedAssets: PIXI.Container[] =
        SelectionManager.getInstance().getDragTargets();
      let index = selectedAssets.indexOf(this.view);
      if (index != -1) {
        selectedAssets.splice(index, 1);
        this.onDragEnd();
        return;
      }
    }
    this.selected = true;

    //DebugUtils.log("setSelected", this.view?.name);
    GlobalEventDispatcher.getInstance().dispatchEvent("SELECTED_OBJECTS", {
      objects: [
        this.view,
      ],
      fromClickOnAsset: fromClickOnAsset
    });

    let bone:BoneController | undefined = BonesMap.get(this.view) as BoneController;
    if(bone)
    {
     // Option A: Only reset the immediate chain
        bone.resetFromRoot(); 
    }

  }

  private handleClick = (e: any): void => {
    //DebugUtils.log(MouseEvents.CLICK, e.target.name);
    let model = Model.getInstance();
    const currentTime = Date.now();
    let timePassedSinceLastClick = currentTime - this.lastClickTime;
    let timePassedSinceMouseDown = Date.now() - this.startTime;

    let diffX: number = this.view!.x - this.startViewClickX!;
    let diffY: number = this.view!.y - this.startViewClickY!;

    if (
      Math.abs(diffX) < 5 &&
      Math.abs(diffY) < 5 &&
      timePassedSinceMouseDown < model.doubleClickThreshold
    ) {
    } else {
      return;
    }

    if (timePassedSinceLastClick < model.doubleClickThreshold) {
      // Reset so a third quick click starts a new pair instead of firing again.
      this.lastClickTime = 0;
      this.onDoubleClick(e);
      return;
    } else {
      console.warn("single click");
      this.setTransform(
        this.view!.x,
        this.view!.y,
        this.view!.rotation,
        this.view!.scale.x,
        this.view!.scale.y,
        true, false
      );
      this.setSelected();
    }

    this.lastClickTime = currentTime;
  };

  protected onDoubleClick(e: any): void {
    if (this._isLocked) {
      return;
    }
    HierarchyManager.getInstance().enterContainer(this.view as PIXI.Container);
  }

  public recordAlphaOrientation(propogate: boolean): void {
    this.recordOrientation(propogate);
  }


  public recordOrientation(propogate: boolean): void {
    let model = Model.getInstance();
    // A fresh capture always starts a new gesture — any in-progress pending undo task
    // belongs to whatever gesture just ended.
    this.pendingUndoData = null;
    if (!this.parentIsAnimationItem()) {
      this.prevOrientationProps = OrientationUtils.duplicateOrientationsProps(this!);
      if (propogate) {
        GlobalEventDispatcher.getInstance().dispatchEvent("CAPTURE_ALPHA_ORIENTATION", { target: this.view });
      }
    }
    else {
      this.prevAssetProps = {} as AssetProps;
      this.prevAssetProps!.x = this.view!.x;
      this.prevAssetProps!.y = this.view!.y;
      this.prevAssetProps!.rotation = this.view!.rotation;
      this.prevAssetProps!.scaleX = this.view!.scale.x;
      this.prevAssetProps!.scaleY = this.view!.scale.y;
      this.prevAssetProps!.alpha = this.view!.alpha;
      this.prevAssetProps!.pivotX = this.view!.pivot.x;
      this.prevAssetProps!.pivotY = this.view!.pivot.y;
      this.prevAssetProps!.skewX = this.view!.rotation - this.view!.skew.x;
      this.prevAssetProps!.skewY = this.view!.rotation + this.view!.skew.y;
    }
  }

  public onDragStart(e: any) {
    let model = Model.getInstance();
    model.releaseInputFocus();
    this.dragOffsetX = 0;
    this.dragOffsetY = 0;
    this.startDragPosX = 0;
    this.startDragPosY = 0;
    this.startDragRotation = 0;

    if (this.view) {
      //DebugUtils.log("onDragStart", this.view.name);
      let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
      if (dragTargets.indexOf(this.view) === -1) {
        SelectionManager.getInstance().addDragTarget(this.view);
      }
      this.isDragging = true;
      this.dragActivated = false;
      this.pressScreenX = model.mouseX;
      this.pressScreenY = model.mouseY;
      this.currAnchorPosX = this.view.pivot.x;
      this.currAnchorPosY = this.view.pivot.y;

      const parent = this.view.parent;
      const localMousePosition = parent.toLocal(
        new PIXI.Point(model.mouseX, model.mouseY)
      );

      this.startDragMouseX = localMousePosition.x;
      this.startDragMouseY = localMousePosition.y;
      this.dragOffsetX = this.view.x - this.startDragMouseX;
      this.dragOffsetY = this.view.y - this.startDragMouseY;
      this.startDragPosX = this.view.x;
      this.startDragPosY = this.view.y;
      this.startScaleX = this.view.scale.x;
      this.startScaleY = this.view.scale.y;
      this.startDragRotation = this.view.rotation;


      this.recordOrientation(true);

      this.setTransform(
        this.view.x,
        this.view.y,
        this.view.rotation,
        this.view.scale.x,
        this.view.scale.y,
        true, false
      );
      this.view.on(MouseEvents.POINTER_UP, this.onDragEndBound as any);
      this.view.on(MouseEvents.POINTER_UP_OUTSIDE, this.onDragEndBound as any);
      window.addEventListener(MouseEvents.POINTER_UP, this.onDragEndBound as any);
    }
  }

  public onDragEnd() {
    let model = Model.getInstance();
    //const newPosition = this.setNewPivot(this.view!);
    if (this.isDragging) {
      //DebugUtils.log("mouseUp onDragEnd");
      // Compare against the drag-start snapshot before it is reset below — checking after
      // the reset compared against 0, so a drag that ended on the origin recorded no undo
      // and a click on an asset away from the origin recorded a spurious one.
      const moved = !!this.view && (
        this.startDragPosX !== this.view.x ||
        this.startDragPosY !== this.view.y ||
        this.startDragRotation !== this.view.rotation ||
        this.startScaleX !== this.view.scale.x ||
        this.startScaleY !== this.view.scale.y
      );
      this.isDragging = false;
      this.dragActivated = false;
      this._axisLock = null;
      this.dragOffsetX = 0;
      this.dragOffsetY = 0;
      this.startDragPosX = 0;
      this.startDragPosY = 0;
      this.startDragRotation = 0;
      let dragTargets: PIXI.Container[] =
        SelectionManager.getInstance().getDragTargets();
      if (this.view && dragTargets.indexOf(this.view) != -1) {
        //DebugUtils.log("onDragEnd, removing listeners", this.view.name);
        window.removeEventListener(MouseEvents.POINTER_UP, this.onDragEndBound as any);
        this.view.off(MouseEvents.POINTER_UP, this.onDragEndBound as any);
        this.view.off(
          MouseEvents.POINTER_UP_OUTSIDE,
          this.onDragEndBound as any
        );

        if (this.view && Model.keysPressed[Model.KEYS.MOVE_AXIS]) {
          const newPosition = this.view.toLocal(
            new PIXI.Point(model.mouseX, model.mouseY)
          );
          this.setNewPivot(newPosition);
        }

        if (moved) {

          this.setTransform(this.view.x, this.view.y, this.view.rotation, this.view.scale.x, this.view.scale.y, true, true);
        }
      }
    }
  }



  public moveDragTarget() {
    if (this._isLocked) {
      return;
    }
    if (this.view) {
      let model = Model.getInstance();
      const parent = this.view.parent;
      const localMousePosition = parent.toLocal(
        new PIXI.Point(model.mouseX, model.mouseY)
      );

      let newX = localMousePosition.x + this.dragOffsetX;
      let newY = localMousePosition.y + this.dragOffsetY;

      if (Model.keysPressed[Model.KEYS.SHIFT]) {
        // Determine lock axis once a threshold of movement is reached
        const AXIS_LOCK_THRESHOLD = 5;
        if (!this._axisLock) {
          const dx = Math.abs(newX - this.startDragPosX);
          const dy = Math.abs(newY - this.startDragPosY);
          if (dx > AXIS_LOCK_THRESHOLD || dy > AXIS_LOCK_THRESHOLD) {
            this._axisLock = dx >= dy ? 'x' : 'y';
          }
        }
        if (this._axisLock === 'x') {
          newY = this.startDragPosY;
        } else if (this._axisLock === 'y') {
          newX = this.startDragPosX;
        }
      } else {
        // Shift released mid-drag — clear the lock
        this._axisLock = null;
      }

      this.setTransform(
        newX,
        newY,
        this.view.rotation,
        this.view.scale.x,
        this.view.scale.y,
        true,
        false
      );
      this.drawSquare();
    }
  }

  public moveAxis() {
    if (this._isLocked) {
      return;
    }
    if (this.view) {
      let model = Model.getInstance();

      if (model.assetsHolder) {
        GraphicsController.addFunction(() => {
          if (!this.view) {
            return;
          }
          GraphicsController.drawCircleAroundAnchor(model.mouseX, model.mouseY);
        });
      }
    }
    /* */
  }

  public setNewPivot(newPosition: PIXI.Point, imprintOnClearSelection: boolean = false): void {

    let sprite = this.view as PIXI.Container;

    if (newPosition.x === sprite.pivot.x && newPosition.y === sprite.pivot.y) {
      return;
    }

    // Calculate the difference in pivot
    const dpx = newPosition.x - sprite.pivot.x;
    const dpy = newPosition.y - sprite.pivot.y;

    // Build the full transform matrix components (rotation + skew + scale),
    // matching PIXI's own localTransform computation.
    const rotation = sprite.rotation;
    const skX = sprite.skew.x;
    const skY = sprite.skew.y;
    const a =  Math.cos(rotation + skY) * sprite.scale.x;
    const b =  Math.sin(rotation + skY) * sprite.scale.x;
    const c = -Math.sin(rotation - skX) * sprite.scale.y;
    const d =  Math.cos(rotation - skX) * sprite.scale.y;

    // Adjust position to counteract pivot movement
    sprite.position.x += a * dpx + c * dpy;
    sprite.position.y += b * dpx + d * dpy;

    // Apply the new pivot
    sprite.pivot.set(newPosition.x, newPosition.y);

    let orientation: Orientation = AssetHolderController.getInstance().getOrientation();
    let orientationProps: OrientationProps | undefined = OrientationUtils.getOrientationProps(this, orientation);
    let model = Model.getInstance();
    if (orientationProps && !this.parentIsAnimationItem()) {
      orientationProps.pivotX = newPosition.x;
      orientationProps.pivotY = newPosition.y;
      this.orientationProps.set(orientation, orientationProps);
    }
    if (imprintOnClearSelection) {
      SelectionManager.getInstance().setPrevPivot(sprite, new PIXI.Point(newPosition.x, newPosition.y));
    }

    GlobalEventDispatcher.getInstance().dispatchEvent("PIVOT_SET");
    sprite.updateTransform();
  }



  // Function to calculate the rotated position
  calculateRotatedPosition(
    sprite: PIXI.Sprite | PIXI.NineSlicePlane,
    x: number,
    y: number
  ): PIXI.Point {
    const angle = MathUtils.degreesToRads(sprite.rotation);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    const dx = x - sprite.x;
    const dy = y - sprite.y;

    const rotatedX = cos * dx - sin * dy + sprite.x;
    const rotatedY = sin * dx + cos * dy + sprite.y;

    return new PIXI.Point(rotatedX, rotatedY);
  }

  public destroy(): void {
    this.anchorType = AnchorConsts.NONE;
    let model = Model.getInstance();
    if (this.view) {
      if (this.view.destroyed) {
        return;
      }
      SelectionManager.getInstance().removeDragTarget(this.view);
      let portraitProps: OrientationProps | undefined = this.orientationProps.get(Orientation.PORTRAIT);
      if (portraitProps) {
        portraitProps.isAnchored = false;
        portraitProps.anchorType = AnchorConsts.NONE;
      }

      let landscapeProps: OrientationProps | undefined = this.orientationProps.get(Orientation.LANDSCAPE);
      if (landscapeProps) {
        landscapeProps.isAnchored = false;
        landscapeProps.anchorType = AnchorConsts.NONE;
      }

      let parent = this.view.parent;
      if (parent && parent.destroyed) {
        return;
      }

      this.removeListeners();
      AssetsMap.delete(this.view);
      if (this.view.parent) {
        this.view!.removeFromParent();
      }
      GlobalEventDispatcher.getInstance().removeEventListener("RESOLUTION_CHANGED", this.resolutionChangedBound as any);
      // Unregister keyboard nudge listeners — they are re-registered in restore().
      if (this.onDownPressedBound) InputHandler.getInstance().unregisterForKeyUp(Model.KEYS.DOWN, this.onDownPressedBound);
      if (this.onUpPressedBound) InputHandler.getInstance().unregisterForKeyUp(Model.KEYS.UP, this.onUpPressedBound);
      if (this.onLeftPressedBound) InputHandler.getInstance().unregisterForKeyUp(Model.KEYS.LEFT, this.onLeftPressedBound);
      if (this.onRightPressedBound) InputHandler.getInstance().unregisterForKeyUp(Model.KEYS.RIGHT, this.onRightPressedBound);
      this.lastParent = parent;
    }
  }
  public restore(index: number): void {
    GlobalEventDispatcher.getInstance().addEventListener("RESOLUTION_CHANGED", this.resolutionChangedBound as any);
    // Re-register keyboard nudge listeners that were removed during delete.
    if (this.onDownPressedBound) InputHandler.getInstance().regiterForKeyUp(Model.KEYS.DOWN, this.onDownPressedBound);
    if (this.onUpPressedBound) InputHandler.getInstance().regiterForKeyUp(Model.KEYS.UP, this.onUpPressedBound);
    if (this.onLeftPressedBound) InputHandler.getInstance().regiterForKeyUp(Model.KEYS.LEFT, this.onLeftPressedBound);
    if (this.onRightPressedBound) InputHandler.getInstance().regiterForKeyUp(Model.KEYS.RIGHT, this.onRightPressedBound);
    if (this.view && this.lastParent) {
      if (this.view.destroyed) {
        return;
      }
      if (index === -1) {
        this.lastParent.addChild(this.view);
      }
      else {
        if (this.lastParent.children.length <= index) {
          index = this.lastParent.children.length;
        }
        this.lastParent.addChildAt(this.view, index);
      }
    }

  }

  public getLastParent(): PIXI.Container | null {
    return this.lastParent!;
  }
}
