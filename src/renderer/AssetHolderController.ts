import { Ease, Tween } from "./utils/Tween";
import * as PIXI from "pixi.js";
import { GlobalEventDispatcher } from "./GlobalEventDispatcher";
import { HierarchyManager } from "./HierarchyManager";
import { Model } from "./Model";
import { SelectionManager } from "./entities/SelectionManager";
import { StyleUtils } from "./utils/StyleUtils";
import { ColorChanger } from "./utils/ColorChanger";
import { STAGE_BACKGROUND_CHANGED } from "./utils/StageBackground";
import { UIUtils } from "./utils/UIUtils";
import { GraphicsController } from "./entities/GraphicsController";
import { TextController } from "./entities/TextController";
import { SpriteController } from "./entities/SpriteController";
import { SpineController } from "./entities/SpineController";
import { ParticleController } from "./entities/ParticleController";
import { AssetsMap } from "./utils/AssetsMap";
import { InputHandler } from "./utils/InputHandler";

export enum Orientation {
  PORTRAIT = "portrait",
  LANDSCAPE = "landscape",
}

export class AssetHolderController {


  static instance: AssetHolderController;
  orientation: Orientation = Orientation.LANDSCAPE;
  static getInstance(): AssetHolderController {
    if (!AssetHolderController.instance) {
      AssetHolderController.instance = new AssetHolderController();
    }
    return AssetHolderController.instance;
  }

  private selectionBox: PIXI.Graphics | undefined;
  private selectionStart: PIXI.Point = new PIXI.Point();
  private selectionTimer: number | null = null;
  private isDrawingSelectionBox: boolean = false;
  private dragThreshold: number = 5; // If moved less than 5px, consider it a press
  draggingCanvas = false;
  private screenSize: PIXI.Point = new PIXI.Point(1024, 768);

  btmLinesHolder: PIXI.Graphics | undefined;
  gridSize = 10;

  dragStart = new PIXI.Point();
  viewStart = new PIXI.Point();
  public view: PIXI.Container = new PIXI.Container();
  private stageScalingTXT: PIXI.Text | undefined;
  private undoTXT: PIXI.Text | undefined;
  private dragStartFncRef: Function | null = null;
  private mouseMoveFncRef: Function | null = null;
  private dragEndFncRef: Function | null = null;
  private lastClickTime: number = 0;


  focusOnStage() {


    let scaleX = window.innerWidth / this.screenSize.x;
    let scaleY = window.innerHeight / this.screenSize.y;
    let scale = Math.min(scaleX, scaleY);
    scale *= 0.9;
    this.view.scale.set(scale);
    this.setScaleLabel(this.view.scale.x);
    this.view.x = 0;
    this.view.y = 0;
    let scaledSquareW = this.screenSize.x * this.view.scale.x;
    let scaledSquareH = this.screenSize.y * this.view.scale.y;
    this.view.x += (window.innerWidth - scaledSquareW) / 2;
    this.view.y += (window.innerHeight - scaledSquareH) / 2;

  }

  getResolution() {
    return this.screenSize;
  }

  setResolution(width: any, height: any) {
    this.screenSize.x = width;
    this.screenSize.y = height;
    this.orientation = width > height ? Orientation.LANDSCAPE : Orientation.PORTRAIT;
    this.focusOnStage();
    this.drawGrid();
    window.electron!.fromBrowser({ message: "setResolution", payload: { width: width, height: height } });
  }

  getOrientation() {
    return this.orientation;
  }



  rotateScreen() {
    let x = this.screenSize.x;
    this.screenSize.x = this.screenSize.y;
    this.screenSize.y = x;
    this.orientation = this.screenSize.x > this.screenSize.y ? Orientation.LANDSCAPE : Orientation.PORTRAIT;
    //this.focusOnStage();
    this.drawGrid();
    GlobalEventDispatcher.getInstance().dispatchEvent("RESOLUTION_CHANGED");
    //this line is important to ensure that the UI hit areas are updated correctly
    SelectionManager.applyListenersOnlyToSelection();

  }

  init(): void {
    //DebugUtils.log("AssetHolderController constructor");
    this.view!.eventMode = "dynamic";
    this.view!.interactive = true;

    const renderer = Model.getInstance().renderer!;
    if (renderer && renderer.view) {
      this.dragStartFncRef = this.onDragStart.bind(this);
      this.mouseMoveFncRef = this.onMouseMove.bind(this);
      this.dragEndFncRef = this.onDragEnd.bind(this);

      let v = renderer.view as any;
      v.addEventListener("mousedown", this.dragStartFncRef);
      v.addEventListener("mousemove", this.mouseMoveFncRef);
      v.addEventListener("mouseup", this.dragEndFncRef);
      v.addEventListener("mouseupoutside", this.dragEndFncRef);

      // Show a hand cursor for the whole time space is held, not just once an actual
      // pan-drag starts — the existing onDragStart/onMouseMove "grab" cursor only kicks
      // in after a mousedown.
      InputHandler.getInstance().addEventListener("keyDown", (key: string) => {
        let model = Model.getInstance();
        if (key === Model.KEYS.SPACE && model.view && !model.mouseOverPanel) {
          model.view.style.cursor = "grab";
        }
      });
      InputHandler.getInstance().addEventListener("keyup", (key: string) => {
        let model = Model.getInstance();
        if (key === Model.KEYS.SPACE && model.view && !model.mouseOverPanel) {
          model.view.style.cursor = "";
        }
      });

      window.addEventListener("mousedown", (e: any) => {
        let model = Model.getInstance();
        const currentTime = Date.now();

        // Panel/GUI clicks never participate in the background double-click sequence.
        if (model.mouseOverPanel) return;
        if (Model.overGUI) return;

        // Check whether the click landed on any child of the current context.
        // This must happen BEFORE the threshold check so that asset clicks do NOT
        // seed lastClickTime — otherwise click-asset → click-background would
        // falsely trigger "go up a level".
        let overTarget = false;
        let topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
        if (topAsset) {
          let localPos = topAsset.toLocal(new PIXI.Point(e.clientX, e.clientY));
          for (let i: number = 0; i < topAsset.children.length; i++) {
            let child = topAsset.children[i];
            const globalBounds = child.getBounds();
            const localTopLeft = topAsset.toLocal(
              new PIXI.Point(globalBounds.x, globalBounds.y)
            );
            const localBottomRight = topAsset.toLocal(
              new PIXI.Point(
                globalBounds.x + globalBounds.width,
                globalBounds.y + globalBounds.height
              )
            );
            if (localTopLeft.x < localPos.x &&
              localBottomRight.x > localPos.x &&
              localTopLeft.y < localPos.y &&
              localBottomRight.y > localPos.y) {
              overTarget = true;
              break;
            }
          }
        }

        // Asset clicks are handled by PIXI — don't track them for our timer.
        if (overTarget) return;

        // Two consecutive background clicks → go up one level.
        if (currentTime - this.lastClickTime < model.doubleClickThreshold) {
          if (!SelectionManager.getInstance().getDragTargets().length) {
            SelectionManager.getInstance().clearDragTargets();
            SelectionManager.clearSelection();
            model.releaseInputFocus();
            model.dragTargetPanel = null;
            GlobalEventDispatcher.getInstance().dispatchEvent("RESET_TO_FRAME_ZERO");
            HierarchyManager.getInstance().popTop();
            GlobalEventDispatcher.getInstance().dispatchEvent("DRILL_DOWN");
          }
        }

        this.lastClickTime = currentTime;
      });



      this.selectionBox = new PIXI.Graphics();

    }

    this.setScaleLabel(this.view.scale.x);

    GlobalEventDispatcher.getInstance().addEventListener(
      "FOCUS_ON_STAGE",
      this.focusOnStage.bind(this)
    );

    GlobalEventDispatcher.getInstance().addEventListener(
      "DRILL_DOWN",
      this.drawGrid.bind(this)
    );
    GlobalEventDispatcher.getInstance().addEventListener(STAGE_BACKGROUND_CHANGED, this.drawGrid.bind(this));

    this.focusOnStage();
    this.drawGrid();
    GlobalEventDispatcher.getInstance().addEventListener("DISPLAY_UNDO_NOTIFICATION", (e) => {
      let msgType = e.type as string;
      if (msgType) {
        if (!Model.helpData) {
          return;
        }
        let text = Model.helpData["undoTask." + msgType];
        if (this.undoTXT) {
          const timeoutID = (this.undoTXT as any).timeoutID;
          if (timeoutID !== undefined) {
            clearTimeout(timeoutID);
          }
          this.undoTXT.text = text;
          let model = Model.getInstance();
          this.undoTXT.x = model.renderer?.width! - this.undoTXT.width - 10;
          (this.undoTXT as any).timeoutID = setTimeout(() => {
            if (this.undoTXT) {
              this.undoTXT.text = "Undo: Ctrl+Z / Cmd+Z";
              (this.undoTXT as any).timeoutID = undefined;
            }
          }, 5000);
        }
      }
    });
  }

  focusOnItem(target: PIXI.Container<PIXI.DisplayObject>) {
    const model = Model.getInstance();
    const width = window.innerWidth;
    const height = window.innerHeight;
    let x = 0;
    let y = 0;
    let parent = target.parent;
    let globalPoint = parent.toGlobal(new PIXI.Point(target.x, target.y)) as PIXI.Point;
    let localPoint = this.view.toLocal(globalPoint);

    x -= (localPoint.x * this.view.scale.x);
    y -= (localPoint.y * this.view.scale.y);
    x += width / 2;
    y += height / 2;

    Tween.to(this.view, { x, y }, {
      duration: 0.5,
      onUpdate: () => this.drawGrid(),
      ease: Ease.sineOut,
    });

  }

  // Wrapper containers (a container directly holding a single Image/Text/Spine/Particle child)
  // wrap exactly one meaningful asset — dragging a rectangle-select box while inside one of
  // these has nothing useful to select and just gets in the way.
  private isInsideAssetWrapper(): boolean {
    let topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
    if (!topAsset || !topAsset.children) {
      return false;
    }
    for (let i = 0; i < topAsset.children.length; i++) {
      let child = topAsset.children[i] as PIXI.Container;
      if (TextController.isText(child)) {
        return true;
      }
      if (SpriteController.isSprite(child) && !TextController.isText(child)) {
        return true;
      }
      if (SpineController.isSpine(child)) {
        return true;
      }
      if (ParticleController.isParticle(child)) {
        return true;
      }
    }
    return false;
  }

  onDragStart(event: MouseEvent) {
    let model = Model.getInstance();
    if (SelectionManager.getInstance().isResizing || SelectionManager.getInstance().isSkewing) {
      return;
    }
    if (model.dragTargetPanel == null) {

      this.isDrawingSelectionBox = false;
      this.dragStart.set(event.clientX, event.clientY);
      this.draggingCanvas = true;
      if (Model.keysPressed[Model.KEYS.SPACE] && !model.mouseOverPanel) {
        this.view.cursor = "grab";
        this.viewStart.set(this.view!.x, this.view!.y);
      }
      else {
        //if (SelectionManager.getInstance().getDragTargets().length) return;
        this.view.cursor = "auto";
        // Start a timer for selection mode
        this.selectionTimer = window.setTimeout(() => {
          if (!this.hasMouseMoved(event) && !model.mouseOverPanel && !model.draggingGuide) {

            // Inside an Image/Text/Spine/Particle wrapper, there's nothing meaningful
            // to rectangle-select — don't start a selection box.
            if (this.isInsideAssetWrapper()) {
              return;
            }

            //if you begin dragging the selection box but you are currenty over a selected asset, opt out
            const dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            let topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
            if (topAsset) {
              let localPos = topAsset.toLocal(
                new PIXI.Point(event.clientX, event.clientY)
              );
              for (let i: number = 0; i < topAsset.children.length; i++) {
                let child = topAsset.children[i];
                const globalBounds = child.getBounds();
                const localTopLeft = topAsset.toLocal(
                  new PIXI.Point(globalBounds.x, globalBounds.y)
                );
                const localBottomRight = topAsset.toLocal(
                  new PIXI.Point(
                    globalBounds.x + globalBounds.width,
                    globalBounds.y + globalBounds.height
                  )
                );

                //if mouse is over asset that is currently selected, opt out
                if (dragTargets.includes(child as PIXI.Container)) {
                  if (localTopLeft.x < localPos.x &&
                    localBottomRight.x > localPos.x &&
                    localTopLeft.y < localPos.y &&
                    localBottomRight.y > localPos.y) {
                    return;
                  }
                }

              }
            }



            this.isDrawingSelectionBox = true;
            const newPosition = new PIXI.Point(event.clientX, event.clientY);
            this.selectionStart = model.linesHolder!.toLocal(newPosition);
            this.selectionBox?.clear();
            if (this.selectionBox) {
              model.linesHolder!.addChild(this.selectionBox);
            }
          }
          else {
            //DebugUtils.log("Mouse moved! Drag mode");
          }
        }, 1);
      }
    } else {
      this.draggingCanvas = false;
    }
  }

  onMouseMove(event: MouseEvent) {
    let model = Model.getInstance();

    if (this.draggingCanvas) {
      //DebugUtils.log("onMouseMove, draggingCanvas");
      if (model.dragTargetPanel == null) {
        if (!this.isDrawingSelectionBox) {
          if (Model.keysPressed[Model.KEYS.SPACE] && !model.mouseOverPanel) {
            this.view.cursor = "grab";
            window.clearTimeout(this.selectionTimer!);
            const newPosition = new PIXI.Point(event.clientX, event.clientY);
            this.view!.x =
              this.viewStart.x + (newPosition.x - this.dragStart.x);
            this.view!.y =
              this.viewStart.y + (newPosition.y - this.dragStart.y);
            this.drawGrid();
          }
        } else if (this.isDrawingSelectionBox) {
          // if (SelectionManager.getInstance().getDragTargets().length) return;
          this.drawSelectionBox(event);
        }
      } else {
        this.draggingCanvas = false;
      }
    }
  }

  onDragEnd(event: MouseEvent) {
    window.clearTimeout(this.selectionTimer!);
    this.draggingCanvas = false;
    this.view.cursor = "auto";

    if (this.isDrawingSelectionBox) {
      this.finalizeSelection(event);
      this.selectionBox?.clear();
      this.selectionBox?.removeFromParent();
      this.isDrawingSelectionBox = false;
    }
  }

  public reset() {
    let model = Model.getInstance();
    window.clearTimeout(this.selectionTimer!);
    //model.draggingCanvas = false;
    this.selectionBox?.clear();
    this.selectionBox?.removeFromParent();
    this.isDrawingSelectionBox = false;
  }

  private drawSelectionBox(event: MouseEvent) {
    //DebugUtils.log("drawSelectionBox");
    let model = Model.getInstance();
    const currentMousePosition = model.linesHolder!.toLocal(
      new PIXI.Point(event.clientX, event.clientY)
    );

    const x = Math.min(this.selectionStart.x, currentMousePosition.x);
    const y = Math.min(this.selectionStart.y, currentMousePosition.y);
    const width = Math.abs(currentMousePosition.x - this.selectionStart.x);
    const height = Math.abs(currentMousePosition.y - this.selectionStart.y);

    this.selectionBox?.clear();
    this.selectionBox?.lineStyle(1, StyleUtils.SelectionBoxColor, 1);
    this.selectionBox?.beginFill(StyleUtils.SelectionBoxColor, 0.2);
    this.selectionBox?.drawRect(x, y, width, height);
    this.selectionBox?.endFill();
  }

  private finalizeSelection(event: MouseEvent) {
    let model = Model.getInstance();
    let topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
    if (topAsset) {
      let globalStart = model.linesHolder!.toGlobal(this.selectionStart);
      let localSelectionStart = topAsset.toLocal(globalStart);
      let localSelectionEnd = topAsset.toLocal(
        new PIXI.Point(event.clientX, event.clientY)
      );



      if (Math.abs(localSelectionStart.x - localSelectionEnd.x) < 2 && Math.abs(localSelectionStart.y - localSelectionEnd.y) < 2) {
        return;
      }


      //DebugUtils.log("localSelectionStart", localSelectionStart);
      //DebugUtils.log("localSelectionEnd", localSelectionEnd);
      // Determine the selection area bounds based on the start and end points
      const x1 = Math.min(localSelectionStart.x, localSelectionEnd.x);
      const y1 = Math.min(localSelectionStart.y, localSelectionEnd.y);
      const x2 = Math.max(localSelectionStart.x, localSelectionEnd.x);
      const y2 = Math.max(localSelectionStart.y, localSelectionEnd.y);

      // Array to store selected objects
      const selectedObjects: PIXI.Container[] = [];
      const dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();

      // Iterate over all children of the view and check if they fall within the selection area
      for (let i: number = 0; i < topAsset.children.length; i++) {
        let child = topAsset.children[i];
        //if (child instanceof PIXI.Container) {
        let skip = false;
        if (child instanceof PIXI.AnimatedSprite) {
          skip = true;
        }
        if (child instanceof PIXI.Graphics) {
          skip = true;
          if (TextController.isText(child)) {
            skip = false;
          }
          if (SpriteController.isSprite(child)) {
            skip = false;
          }
        }
        if (skip) {
          continue;
        }

        const globalBounds = child.getBounds();
        const localTopLeft = topAsset.toLocal(
          new PIXI.Point(globalBounds.x, globalBounds.y)
        );
        const localBottomRight = topAsset.toLocal(
          new PIXI.Point(
            globalBounds.x + globalBounds.width,
            globalBounds.y + globalBounds.height
          )
        );

        //if mouse is over asset that is currently selected, opt out
        if (dragTargets.includes(child as PIXI.Container)) {
          if (localTopLeft.x < localSelectionEnd.x &&
            localBottomRight.x > localSelectionEnd.x &&
            localTopLeft.y < localSelectionEnd.y &&
            localBottomRight.y > localSelectionEnd.y) {
            continue;
          }
        }

        // Check if the child's bounds fall within the selected area
        if (
          localTopLeft.x >= x1 &&
          localTopLeft.y >= y1 &&
          localBottomRight.x <= x2 &&
          localBottomRight.y <= y2
        ) {
          if (child.interactive) {
            selectedObjects.push(child as PIXI.Container);
          }

        }
        //}
      }

      GlobalEventDispatcher.getInstance().dispatchEvent("SELECTED_OBJECTS", { objects: selectedObjects, fromClickOnAsset: true });
      GlobalEventDispatcher.getInstance().dispatchEvent("CONTAINER_CLICKED");

      // Log the selected objects for debugging
      //DebugUtils.log("Selected Objects:", selectedObjects);
    }
  }

  private hasMouseMoved(event: MouseEvent): boolean {
    return (
      Math.abs(event.clientX - this.dragStart.x) > this.dragThreshold ||
      Math.abs(event.clientY - this.dragStart.y) > this.dragThreshold
    );
  }

  //override
  public update() {
    GraphicsController.addFunction(() => {
      let canvasBounds: PIXI.Rectangle = this.getCanvasBounds();
      GraphicsController.DrawSquare(canvasBounds.x, canvasBounds.y, canvasBounds.width, canvasBounds.height);
    });
  }

  public addGridScaling() {
    if (this.stageScalingTXT) {
      let model = Model.getInstance();
      if (model.stage) {
        model.stage.addChild(this.stageScalingTXT);
        this.stageScalingTXT.x = 10;
        this.stageScalingTXT.y = model.renderer?.height! - 35;
      }
      if (this.undoTXT && model.stage) {
        model.stage.addChild(this.undoTXT);
        this.undoTXT.x = model.renderer?.width! - this.undoTXT.width - 10;
        this.undoTXT.y = model.renderer?.height! - 35;
      }
    }
  }

  public getVisibleArea(): { startX: number; startY: number; endX: number; endY: number } {
    let model = Model.getInstance();
    //let lineScale = 1;// / this.view.scale.x;
    const width = model.renderer!.width;// * lineScale;
    const height = model.renderer!.height;// * lineScale;
    let scaleX = this.view.scale.x;// * lineScale;
    let scaleY = this.view.scale.y;// * lineScale;
    let x = this.view.x;// * lineScale;
    let y = this.view.y;// * lineScale;
    let gridSize = this.gridSize;

    // Calculate the bounds of the visible area
    const startX = Math.floor(-x / scaleX / gridSize) * gridSize;
    const startY = Math.floor(-y / scaleY / gridSize) * gridSize;
    const endX =
      Math.ceil((width / scaleX + -x / scaleX) / gridSize) * gridSize;
    const endY =
      Math.ceil((height / scaleY + -y / scaleY) / gridSize) * gridSize;
    return { startX, startY, endX, endY };
  }

  static async getScenePreviewImage(): Promise<string> {
    return new Promise((resolve) => {
      let model = Model.getInstance();
      let tex = UIUtils.drawContainerToTexture(
        model.assetsHolder as PIXI.Container,
        model.renderer as PIXI.Renderer,
        220
      );
      UIUtils.getBase64FromTexture(tex as PIXI.RenderTexture).then((base64) => {
        // Release the GPU RenderTexture as soon as we have the base64 data.
        if (tex && tex !== PIXI.Texture.EMPTY) tex.destroy(true);
        resolve(base64);
      });
    });
  }

  public drawGrid() {
    //DebugUtils.log("drawGrid");
    let model = Model.getInstance();
    if (!this.btmLinesHolder) {
      this.btmLinesHolder = new PIXI.Graphics();
      this.btmLinesHolder.name = "btmLinesHolder";
      this.view.addChildAt(this.btmLinesHolder, 0);
    }

    let graphics = this.btmLinesHolder;
    if (graphics) {
      graphics.clear();
      //let lineScale = 1;
      const rect = this.getVisibleArea();
      let gridSize = this.gridSize;
      // The inverse of whatever background is showing, so the lines always stand out
      const lineColor = ColorChanger.contrastingInverse(model.renderer!.background.backgroundColor.toNumber());

      // Draw vertical lines
      for (let _x = rect.startX; _x < rect.endX; _x += gridSize) {
        if (_x === 0) {
          graphics.lineStyle(2, lineColor, 1);
        } else {
          if (_x % 100 === 0) {
            graphics.lineStyle(1, lineColor, 1);
          }
          else {
            graphics.lineStyle(1, lineColor, 0.2);
          }

        }
        graphics.moveTo(_x, rect.startY);
        graphics.lineTo(_x, rect.endY);
      }

      // Draw horizontal lines
      for (let _y = rect.startY; _y < rect.endY; _y += gridSize) {
        if (_y === 0) {
          graphics.lineStyle(2, lineColor, 1);
        } else {
          if (_y % 100 === 0) {
            graphics.lineStyle(1, lineColor, 1);
          }
          else {
            graphics.lineStyle(1, lineColor, 0.2);
          }
        }
        graphics.moveTo(rect.startX, _y);
        graphics.lineTo(rect.endX, _y);
      }
      graphics.lineStyle(3, lineColor, 1);
      graphics.beginFill(lineColor, 0.1);
      graphics.drawRect(0, 0, this.screenSize.x, this.screenSize.y);
      graphics.endFill();
    }
  }

  getCanvasStage(): PIXI.Container {
    if (this.view) {
      return this.view;
    } else {
      throw new Error("AssetHolderController view is not initialized");
    }
  }

  getCanvasBounds(): PIXI.Rectangle {
    if (this.view) {

      const topLeft = new PIXI.Point(0, 0);
      const canvasAbsolutePosition = this.view.toGlobal(topLeft);

      const btmRight = new PIXI.Point(
        this.screenSize.x,
        this.screenSize.y
      );
      const btmRightAbsolutePosition = this.view.toGlobal(btmRight);
      return new PIXI.Rectangle(
        canvasAbsolutePosition.x,
        canvasAbsolutePosition.y,
        btmRightAbsolutePosition.x - canvasAbsolutePosition.x,
        btmRightAbsolutePosition.y - canvasAbsolutePosition.y);
    }
    else {
      throw new Error("AssetHolderController view is not initialized");
    }
  }

  zoom(event: WheelEvent) {
    const zoomFactor = 1.05;
    let model = Model.getInstance();
    const mouseX = model.mouseX;
    const mouseY = model.mouseY;
    let assetsHolder = this.view;

    if (assetsHolder) {
      // Get the scale factor
      let scale = event.deltaY < 0 ? zoomFactor : 1 / zoomFactor;

      // Prevent scaling below original size
      if (
        assetsHolder.scale.x * scale < model.minZoomScale ||
        assetsHolder.scale.x * scale > model.maxZoomScale
      ) {
        return;
      }

      // Calculate the world position of the mouse before scaling
      const worldPosBefore = new PIXI.Point(
        (mouseX - assetsHolder.x) / assetsHolder.scale.x,
        (mouseY - assetsHolder.y) / assetsHolder.scale.y
      );

      // Apply scaling
      assetsHolder.scale.x *= scale;
      assetsHolder.scale.y *= scale;

      // Calculate the new world position of the mouse after scaling
      const worldPosAfter = new PIXI.Point(
        (mouseX - assetsHolder.x) / assetsHolder.scale.x,
        (mouseY - assetsHolder.y) / assetsHolder.scale.y
      );

      // Adjust the container position to keep the mouse position consistent
      assetsHolder.x +=
        (worldPosAfter.x - worldPosBefore.x) * assetsHolder.scale.x;
      assetsHolder.y +=
        (worldPosAfter.y - worldPosBefore.y) * assetsHolder.scale.y;
      this.drawGrid();
      this.setScaleLabel(this.view.scale.x);
    }
  }

  setScaleLabel(scale: number) {
    if (this.stageScalingTXT) {
      this.stageScalingTXT.text = "Scaling " + scale.toFixed(2);
    }
    else {
      this.stageScalingTXT = new PIXI.Text(
        "Scaling " + scale.toFixed(2),
        StyleUtils.style
      );
    }
    if (this.undoTXT === undefined) {
      this.undoTXT = new PIXI.Text(
        "Undo: Ctrl+Z / Cmd+Z",
        StyleUtils.style
      );
      let model = Model.getInstance();
      this.undoTXT.x = model.renderer?.width! - this.undoTXT.width - 10;
      //make font justify right

      this.undoTXT.style.align = "right";

    }

  }
}
