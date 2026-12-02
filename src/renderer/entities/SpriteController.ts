import * as PIXI from 'pixi.js';
import { BaseController } from "./BaseController";
import { SelectionManager } from './SelectionManager';
import { Model } from '../Model';
import { TransformUndoData, UndoManager, UndoTask, UndoTaskType } from '../UndoManager';
import { Orientation, AssetHolderController } from '../AssetHolderController';
import { GlobalEventDispatcher } from '../GlobalEventDispatcher';
import { AnchorUtils } from '../utils/AnchorUtils';
import { OrientationProps, OrientationUtils } from '../utils/OrientationUtils';
import { AssetsMap } from '../utils/AssetsMap';
import { DebugUtils } from '../../DebugUtils';
import { GraphicsController } from './GraphicsController';
import { StyleUtils } from '../utils/StyleUtils';

export type SpriteType = "img" | "9slice";
type NineSliceEdge = "left" | "top" | "right" | "bottom";
const NINE_SLICE_EDGE_INDEX: Record<NineSliceEdge, number> = { left: 0, top: 1, right: 2, bottom: 3 };

export class SpriteController extends BaseController {

    public filePath: string | undefined;
    public texture: PIXI.Texture | undefined;
    public type: SpriteType = "img"; // Default type is img
    private nineSliceOptions: number[] = [40, 40, 40, 40]; // Default values for 9-slice
    private _origWidth: number = 0;
    private _origHeight: number = 0;

    private nineSliceHoverEdge: NineSliceEdge | null = null;
    private nineSliceDragEdge: NineSliceEdge | null = null;
    private nineSliceDragStartValue: number = 0;
    // Mouse position at drag start, expressed in the view's own local space
    // (so it stays correct regardless of rotation/scale anywhere up the parent chain).
    private nineSliceDragStartLocalMouse: number = 0;

    public topLeftGlobal: PIXI.Point | undefined;
      public topRightGlobal: PIXI.Point | undefined;
      public bottomLeftGlobal: PIXI.Point | undefined;
      public bottomRightGlobal: PIXI.Point | undefined;


    constructor(texture: PIXI.Texture, name: string, filePath: string, type: SpriteType) {
        super();
        this.uniformScale = false;
        this.texture = texture;
        this.filePath = filePath;
        this.type = type;
        if (this.type === "img") {
            this.createSprite(texture, name, filePath);
        }
        else if (this.type === "9slice") {
            // Handle 9-slice sprite creation if needed
            this.create9Slice(texture, name, filePath);
        }
    }

    public override isVisual(): boolean {
        return true; // SpriteController is always a visual
    }


    public getNineSliceOptions(): number[] {
        return this.nineSliceOptions;
    }

    public override setCurrentTransform(): void {
        if (this.view && this.type === "9slice") {
            let model = Model.getInstance();
            let orientation: Orientation = AssetHolderController.getInstance().getOrientation();
            let orientationProps: OrientationProps | undefined = OrientationUtils.getOrientationProps(this, orientation);
            if (orientationProps && !this.parentIsAnimationItem()) {
                orientationProps.width = this.view.width;
                orientationProps.height = this.view.height;
                this.orientationProps.set(orientation, orientationProps);
                DebugUtils.log("Setting orientation props for SpriteController:", orientation, orientationProps);
            }

            if (!Model.savingInProgress) {
                GlobalEventDispatcher.getInstance().dispatchEvent(
                    "PROPERTIES_CHANGED",
                    { target: this.view, recordUndo: false }
                );
            }
        }
        //empty
    }

    public setFromOriginal(w: number, h: number): void {
        if (this.view && this.type === "9slice") {
            DebugUtils.log("onResolutionChanged called for SpriteController");
            if (this.view.destroyed === false && this.view.parent) {
                let orientation: Orientation = AssetHolderController.getInstance().getOrientation();
                let orientationProps: OrientationProps | undefined = OrientationUtils.getOrientationProps(this, orientation, false);
                
                if (orientationProps && !this.parentIsAnimationItem()) {
                    orientationProps.width = w;
                    orientationProps.height = h;
                    this.view.width = orientationProps.width;
                    this.view.height = orientationProps.height;
                    
                    this.view.updateTransform();
                    //
                }
            }
        }
    }

    override setTransformByOrientation(): void {
        if (this.view && this.type === "9slice") {
            DebugUtils.log("onResolutionChanged called for SpriteController");
            if (this.view.destroyed === false && this.view.parent) {
                let model = Model.getInstance();
                let orientation: Orientation = AssetHolderController.getInstance().getOrientation();
                let orientationProps: OrientationProps | undefined = OrientationUtils.getOrientationProps(this, orientation, false);
                if (orientationProps && !this.parentIsAnimationItem()) {
                    DebugUtils.log("Updating orientation props for SpriteController:", orientation, orientationProps);
                    if (orientationProps.width !== undefined) {
                        this.view.width = orientationProps.width;
                    }
                    else {
                        this.view.width = this._origWidth;
                        orientationProps.width = this.view.width; // Update the width in orientationProps
                    }
                    if (orientationProps.height !== undefined) {
                        this.view.height = orientationProps.height;
                    } else {
                        this.view.height = this._origHeight;
                        orientationProps.height = this.view.height; // Update the height in orientationProps

                    }
                    this.view.updateTransform();
                    //
                }
            }
        }
        // No specific resolution handling for SpriteController
    }

    public setNineSliceOptions(options: number[], propagate: boolean = true) {
        if (options.length === 4) {
            this.nineSliceOptions = options;
            if (this.view && this.type === "9slice") {
                // Update the 9-slice sprite with new options
                const sprite = this.view as PIXI.NineSlicePlane;
                sprite.leftWidth = options[0];
                sprite.topHeight = options[1];
                sprite.rightWidth = options[2];
                sprite.bottomHeight = options[3];

                if (propagate && !Model.savingInProgress) {
                    GlobalEventDispatcher.getInstance().dispatchEvent(
                        "NINE_SLICE_OPTIONS_CHANGED",
                        { target: this.view, recordUndo: false }
                    );
                }
            }
        } else {
            console.error("Nine-slice options must be an array of four numbers.");
        }
    }

    public replaceImage(filePath: string, texture: PIXI.Texture, type: SpriteType, force: boolean) {
        this.filePath = filePath;

        this.texture = texture;
        this.setType(type, force);
        let fileName: string = this.getFileNameFromPath(filePath);
        this.view!.name = fileName;
    }

    private getFileNameFromPath(filePath: string): string {
        const lastSlashIndex = filePath.lastIndexOf("/");
        if (lastSlashIndex === -1) {
            return filePath; // If there's no slash, the filePath itself is the file name
        }
        return filePath.substring(lastSlashIndex + 1);
    }

    public setType(type: SpriteType, force: boolean = false) {
        if (this.type !== type || force) {
            let name = this.view ? this.view.name : "Sprite";
            this.type = type;
            let parent = this.view ? this.view.parent : null;
            // Re-insert at the same stacking position — appending would put e.g. a
            // button's background image on top of its label.
            const index = parent && this.view ? parent.getChildIndex(this.view) : -1;

            if (this.view) {
                AssetsMap.delete(this.view);
                SelectionManager.getInstance().removeDragTarget(this.view);
                this.view.removeFromParent(); // Reset the view
            }

            if (this.texture) {
                if (this.type === "img") {
                    this.createSprite(this.texture, name!, this.filePath!);
                } else if (this.type === "9slice") {
                    this.create9Slice(this.texture, name!, this.filePath!);
                }
                if (parent) {
                    if (index >= 0) parent.addChildAt(this.view!, Math.min(index, parent.children.length));
                    else parent.addChild(this.view!);
                }
                AssetsMap.set(this.view!, this);
                this.addListeners();
            }

            GlobalEventDispatcher.getInstance().dispatchEvent(
                "SPRITE_TYPE_CHANGED",
                { target: this.view, recordUndo: false }
            );
        }
    }

    public getType(): SpriteType {
        return this.type;
    }

    static isSprite(obj: PIXI.DisplayObject): boolean {
        // AnimatedSprite extends Sprite in PIXI v7 — exclude it so it gets its own inspector
        if (obj instanceof PIXI.AnimatedSprite) return false;
        return obj instanceof PIXI.Sprite || obj instanceof PIXI.NineSlicePlane;
    }

    private create9Slice(texture: PIXI.Texture, name: string, filePath: string) {
        let w = texture.orig.width;
        let h = texture.orig.height;
        if (this.view && this.view instanceof PIXI.NineSlicePlane) {
            w = this.view.width;
            h = this.view.height;
        }
        const sprite = new PIXI.NineSlicePlane(texture, this.nineSliceOptions[0], this.nineSliceOptions[1], this.nineSliceOptions[2], this.nineSliceOptions[3]); // Example slice values
        sprite.pivot.set(0, 0);
        sprite.x = 0;
        sprite.y = 0;
        sprite.scale.set(1);
        sprite.skew.set(0);
        sprite.rotation = 0;
        sprite.name = name;
        this.filePath = filePath;
        this._origHeight = sprite.texture.orig.height;
        this._origWidth = sprite.texture.orig.width;
        this.setView(sprite);
        sprite.width = w;
        sprite.height = h;
    }

    protected createSprite(texture: PIXI.Texture, name: string, filePath: string) {
        const sprite = new PIXI.Sprite(texture);
        sprite.pivot.set(0, 0);
        sprite.x = 0;
        sprite.y = 0;
        sprite.scale.set(1);
        sprite.skew.set(0);
        sprite.rotation = 0;
        sprite.name = name;
        this.filePath = filePath;
        this._origHeight = sprite.texture.orig.height;
        this._origWidth = sprite.texture.orig.width;
        this.setView(sprite);
    }



    public dragging() {
        /*
         if (this.view) {
             let sprite = this.view as PIXI.Sprite;
             const _width = sprite.texture.orig.width;
             const _height = sprite.texture.orig.height;
 
             // Calculate the local positions of the four corners
             const topLeftLocal = new PIXI.Point(0, 0);
             const topRightLocal = new PIXI.Point(_width, 0);
             const bottomLeftLocal = new PIXI.Point(0, _height);
             const bottomRightLocal = new PIXI.Point(_width, _height);
 
             // Apply the sprite's transformation to get the global positions
             this.topLeftGlobal = this.view.toGlobal(topLeftLocal) as PIXI.Point;
             this.topRightGlobal = this.view.toGlobal(topRightLocal) as PIXI.Point;
             this.bottomLeftGlobal = this.view.toGlobal(bottomLeftLocal) as PIXI.Point;
             this.bottomRightGlobal = this.view.toGlobal(bottomRightLocal) as PIXI.Point;
 
             //GraphicsController.drawCircleAroundAnchor(this.topLeftGlobal.x, this.topLeftGlobal.y, 0xffccff);
             //GraphicsController.drawCircleAroundAnchor(this.topRightGlobal.x, this.topRightGlobal.y, 0xffccff);
             //GraphicsController.drawCircleAroundAnchor(this.bottomLeftGlobal.x, this.bottomLeftGlobal.y, 0xffccff);
             //GraphicsController.drawCircleAroundAnchor(this.bottomRightGlobal.x, this.bottomRightGlobal.y, 0xffccff);
         }
         */

    }

    override onDownPressed(key: string) { }
    override onUpPressed(key: string) { }
    override onLeftPressed(key: string) { }
    override onRightPressed(key: string) { }

    protected onDoubleClick(e: any): void {
    }

    override drawSquare(isBase: boolean = true): void {
        if (this.type === "9slice") {
            super.drawSquare(false);//this means we are a controller
        }
        else {
            super.drawSquare(isBase);
        }
    }

    public moveDragTarget() { }

    public update(dt: number) {
        if (!this.view) return;
        //this.view.x = 0;
        //this.view.y = 0;
        this.view.scale.set(1);
        this.view.rotation = 0;
        //this.view.pivot.set(0, 0);
        super.update(dt);
        this.updateNineSliceGuides();
    }

    // Draws (and lets the user drag) guide lines over the 9-slice inner boundaries,
    // in the same dashed style as the smart-alignment "asset guides".
    private updateNineSliceGuides(): void {
        if (this.type !== "9slice" || !this.view || this.view.destroyed) {
            return;
        }
        let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
        if (dragTargets.length !== 1 || dragTargets[0] !== this.view) {
            this.nineSliceHoverEdge = null;
            this.nineSliceDragEdge = null;
            return;
        }

        const view = this.view as PIXI.NineSlicePlane;
        if (!view.parent) {
            return;
        }
        const w = view.width;
        const h = view.height;
        if (w === 0 || h === 0) {
            return;
        }

        // All of this is done in the view's own local space — (0,0) to (w,h) —
        // which is exactly the space leftWidth/topHeight/rightWidth/bottomHeight
        // are defined in, and is unaffected by rotation/scale on the view itself
        // (forced to identity above) or on any ancestor container. Only the
        // mouse-input and drawing steps cross into/out of global space, via
        // toLocal/toGlobal, which already account for the full parent chain.
        const [leftW, topH, rightW, bottomH] = this.nineSliceOptions;
        const leftLocalX = leftW;
        const rightLocalX = w - rightW;
        const topLocalY = topH;
        const bottomLocalY = h - bottomH;

        let model = Model.getInstance();
        const localMouse = view.toLocal(new PIXI.Point(model.mouseX, model.mouseY));

        // Convert a ~6 screen-pixel hit threshold into local units using the
        // view's world scale, so hit-testing stays accurate at any zoom/scale.
        const matrix = view.worldTransform;
        const worldScaleX = Math.sqrt(matrix.a * matrix.a + matrix.b * matrix.b) || 1;
        const worldScaleY = Math.sqrt(matrix.c * matrix.c + matrix.d * matrix.d) || 1;
        const thresholdX = 6 / worldScaleX;
        const thresholdY = 6 / worldScaleY;

        if (!model.mouseDown) {
            this.nineSliceDragEdge = null;
            let hover: NineSliceEdge | null = null;
            if (!model.mouseOverPanel) {
                if (localMouse.y > 0 && localMouse.y < h) {
                    if (Math.abs(localMouse.x - leftLocalX) < thresholdX) hover = "left";
                    else if (Math.abs(localMouse.x - rightLocalX) < thresholdX) hover = "right";
                }
                if (!hover && localMouse.x > 0 && localMouse.x < w) {
                    if (Math.abs(localMouse.y - topLocalY) < thresholdY) hover = "top";
                    else if (Math.abs(localMouse.y - bottomLocalY) < thresholdY) hover = "bottom";
                }
            }
            this.nineSliceHoverEdge = hover;
        } else if (!model.mouseOverPanel) {
            if (!this.nineSliceDragEdge && this.nineSliceHoverEdge) {
                this.nineSliceDragEdge = this.nineSliceHoverEdge;
                this.nineSliceDragStartValue = this.nineSliceOptions[NINE_SLICE_EDGE_INDEX[this.nineSliceDragEdge]];
                this.nineSliceDragStartLocalMouse = (this.nineSliceDragEdge === "left" || this.nineSliceDragEdge === "right")
                    ? localMouse.x : localMouse.y;
            }
            if (this.nineSliceDragEdge) {
                const edge = this.nineSliceDragEdge;
                const idx = NINE_SLICE_EDGE_INDEX[edge];
                let deltaLocal = 0;
                if (edge === "left") deltaLocal = localMouse.x - this.nineSliceDragStartLocalMouse;
                else if (edge === "right") deltaLocal = this.nineSliceDragStartLocalMouse - localMouse.x;
                else if (edge === "top") deltaLocal = localMouse.y - this.nineSliceDragStartLocalMouse;
                else deltaLocal = this.nineSliceDragStartLocalMouse - localMouse.y;

                let newValue = Math.round(this.nineSliceDragStartValue + deltaLocal);
                const dimension = (edge === "left" || edge === "right") ? w : h;
                const opposite = (edge === "left") ? this.nineSliceOptions[2]
                    : (edge === "right") ? this.nineSliceOptions[0]
                        : (edge === "top") ? this.nineSliceOptions[3]
                            : this.nineSliceOptions[1];
                newValue = Math.max(0, Math.min(newValue, dimension - opposite - 1));

                if (newValue !== this.nineSliceOptions[idx]) {
                    const newOptions = this.nineSliceOptions.slice();
                    newOptions[idx] = newValue;
                    this.setNineSliceOptions(newOptions);
                }
            }
        }

        const activeEdge = this.nineSliceDragEdge || this.nineSliceHoverEdge;
        const cursorToApply = activeEdge
            ? ((activeEdge === "left" || activeEdge === "right") ? "col-resize" : "row-resize")
            : null;

        // Endpoints of the 4 guide lines, transformed into global space so they are
        // drawn along the sprite's actual (possibly rotated) edges rather than an
        // axis-aligned approximation.
        const leftTop = view.toGlobal(new PIXI.Point(leftLocalX, 0));
        const leftBottom = view.toGlobal(new PIXI.Point(leftLocalX, h));
        const rightTop = view.toGlobal(new PIXI.Point(rightLocalX, 0));
        const rightBottom = view.toGlobal(new PIXI.Point(rightLocalX, h));
        const topLeft = view.toGlobal(new PIXI.Point(0, topLocalY));
        const topRight = view.toGlobal(new PIXI.Point(w, topLocalY));
        const bottomLeft = view.toGlobal(new PIXI.Point(0, bottomLocalY));
        const bottomRight = view.toGlobal(new PIXI.Point(w, bottomLocalY));

        // Deferred to GraphicsController.update() so it runs after linesHolder.clear()
        // and after SelectionManager's own cursor handling for this frame.
        GraphicsController.addFunction(() => {
            if (cursorToApply && model.view) {
                model.view.style.cursor = cursorToApply;
            }
            let lh = model.linesHolder!;
            lh.lineStyle(2, StyleUtils.AlignmentLineColor, 0.9);
            GraphicsController.drawDashedLine(lh, leftTop.x, leftTop.y, leftBottom.x, leftBottom.y, 8, 6);
            GraphicsController.drawDashedLine(lh, rightTop.x, rightTop.y, rightBottom.x, rightBottom.y, 8, 6);
            GraphicsController.drawDashedLine(lh, topLeft.x, topLeft.y, topRight.x, topRight.y, 8, 6);
            GraphicsController.drawDashedLine(lh, bottomLeft.x, bottomLeft.y, bottomRight.x, bottomRight.y, 8, 6);
        });
    }

    override rotate() { }
    override onResize() { }
    override moveAxis() { }
    // Pivot changes on a plain image aren't persisted (createSprite/create9Slice
    // always reset pivot to 0,0, and reload doesn't restore it), so the drag-to-move-
    // pivot gesture (hold X while dragging) is a no-op here rather than a change that
    // silently gets lost.
    override setNewPivot(newPosition: PIXI.Point, imprintOnClearSelection: boolean = false): void { }
    //override drawPivotPoint() {}

    public static containsSprite(obj: PIXI.DisplayObject): boolean {
        if (!obj.children) {
            return false;
        }
        for (let child of obj.children) {
            if (child instanceof PIXI.Sprite || child instanceof PIXI.NineSlicePlane) {
                return true;
            }
        }
        return false;
    }
}