import * as PIXI from 'pixi.js';
import { HierarchyManager } from "../HierarchyManager";
import { Model } from "../Model";
import { StyleUtils } from '../utils/StyleUtils';
import { AssetHolderController } from '../AssetHolderController';
import { MouseEvents } from '../Events';
import { BaseController } from './BaseController';
import { AssetsMap } from '../utils/AssetsMap';
import { OrientationProps } from '../utils/OrientationUtils';
import { AnchorUtils } from '../utils/AnchorUtils';
import { ContainerController } from './ContainerController';
import { BonesMap } from '../utils/BonesMap';
import { BoneController } from './BoneController';
/**
 * The `GraphicsController` class provides static methods for drawing various shapes and text on a PIXI.Graphics object.
 * It includes methods to draw squares, circles, crosshairs, and to update the graphics based on a set of functions.
 * 
 * @class GraphicsController
 */
export class GraphicsController {

    static horizontalGuides: Map<PIXI.Graphics, boolean> = new Map<PIXI.Graphics, boolean>();
    static verticalGuides: Map<PIXI.Graphics, boolean> = new Map<PIXI.Graphics, boolean>();
    static functions: Function[] = [];
    static txt: PIXI.Text = new PIXI.Text("Hello World", StyleUtils.style);
    static selections: { rect: PIXI.Rectangle, view: PIXI.Container, color: number, isBase: boolean }[] = [];
    static hoverHighlightTarget: PIXI.DisplayObject | null = null;
    static constraintBone: BoneController | null = null;

    // Cache for the fully-idle fast path in update() — lets us skip the linesHolder
    // clear+rebuild when nothing but the hierarchy crosshair would be redrawn and it
    // hasn't actually moved since last tick.
    private static _idleTopAsset: PIXI.Container | null = null;
    private static _idleGlobalX: number = NaN;
    private static _idleGlobalY: number = NaN;

    private static hasActiveGuides(): boolean {
        for (const isActive of this.horizontalGuides.values()) if (isActive) return true;
        for (const isActive of this.verticalGuides.values()) if (isActive) return true;
        return false;
    }

    static hideConstraintWidget() {
        GraphicsController.constraintBone = null;
    }

    static addObjToSelection(x: number, y: number, width: number, height: number, view: PIXI.Container, color: number = StyleUtils.RedColor, isBase: boolean = true) {
        if (view.destroyed) {
            return;
        }
        for (let i = 0; i < this.selections.length; i++) {
            if (this.selections[i].view === view) {
                return;
            }
        }

        this.selections.push({ rect: new PIXI.Rectangle(x, y, width, height), view: view, color: color, isBase: isBase });
    }

    static DrawSquare(x: number, y: number, width: number, height: number, color: number = StyleUtils.DefaultColor) {
        let linesHolder: PIXI.Graphics = Model.getInstance().linesHolder!;
        linesHolder!.lineStyle(2, color); // Set line style (width and color)
        linesHolder!.drawRect(x, y, width, height); // Draw rectangle

    }

    static DrawLine(x1: number, y1: number, x2: number, y2: number, color: number = StyleUtils.DefaultColor) {
        let linesHolder: PIXI.Graphics = Model.getInstance().linesHolder!;
        linesHolder!.lineStyle(2, color); // Set line style (width and color)
        linesHolder!.moveTo(x1, y1); // Move to the starting point
        linesHolder!.lineTo(x2, y2); // Draw line to the ending point
    }

    static addFunction(func: Function) {
        this.functions.push(func);
    }

    static drawTouchLines() {
        if (!this.selections.length) return;

        let model = Model.getInstance();
        let linesHolder: PIXI.Graphics = model.linesHolder!;
        const dash = 8;
        const gap = 6;
        const threshold = 2;

        //check that everyone has the same parent, if not, do not draw touch lines
        let parent = this.selections[0].view.parent;
        let topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
        if (parent !== topAsset) {
            return;
        }
        for (let i = 0; i < this.selections.length; i++) {
            if (this.selections[i].view.parent !== parent) {
                return;
            }
        }

        // Build a Set for O(1) lookup instead of repeatedly searching
        const selectedViews = new Set(this.selections.map(s => s.view));
        let others = [];
        for (let i = 0; i < parent.children.length; i++) {
            if (!selectedViews.has(parent.children[i] as PIXI.Container)) {
                others.push(parent.children[i]);
            }
        }

        if (others.length === 0) return;

        linesHolder.lineStyle(2, StyleUtils.AlignmentLineColor, 0.7);
        const current = this.getSelectionsBoundingBox();

        // Calculate screen bounds in world coordinates
        const stage = AssetHolderController.getInstance().getCanvasStage();
        const screenTopLeft = stage.toLocal(new PIXI.Point(0, 0));
        const screenBottomRight = stage.toLocal(new PIXI.Point(model.renderer!.width, model.renderer!.height));

        // Cache frequently used positions
        const currLeft = current.x;
        const currCenterX = current.x + current.width / 2;
        const currRight = current.x + current.width;
        const currTop = current.y;
        const currCenterY = current.y + current.height / 2;
        const currBottom = current.y + current.height;

        // Pre-calculate edges for all siblings to avoid repeated getBounds calls
        const siblingEdges = others.map(sibling => this.getEdges(sibling as PIXI.Container));

        // Track drawn positions to avoid duplicates
        const drawnHPos = new Set<number>();
        const drawnVPos = new Set<number>();

        // Check alignments for each sibling
        for (let edges of siblingEdges) {
            // Check horizontal alignments (left, center, right of current vs left, center, right of sibling)
            if (Math.abs(currLeft - edges.left) < threshold ||
                Math.abs(currLeft - edges.centerX) < threshold ||
                Math.abs(currLeft - edges.right) < threshold) {
                if (!drawnHPos.has(currLeft)) {
                    this.drawDashedLine(linesHolder, currLeft, screenTopLeft.y - 500, currLeft, screenBottomRight.y + 500, dash, gap);
                    drawnHPos.add(currLeft);
                }
            }

            if (Math.abs(currCenterX - edges.left) < threshold ||
                Math.abs(currCenterX - edges.centerX) < threshold ||
                Math.abs(currCenterX - edges.right) < threshold) {
                if (!drawnHPos.has(currCenterX)) {
                    this.drawDashedLine(linesHolder, currCenterX, screenTopLeft.y - 500, currCenterX, screenBottomRight.y + 500, dash, gap);
                    drawnHPos.add(currCenterX);
                }
            }

            if (Math.abs(currRight - edges.left) < threshold ||
                Math.abs(currRight - edges.centerX) < threshold ||
                Math.abs(currRight - edges.right) < threshold) {
                if (!drawnHPos.has(currRight)) {
                    this.drawDashedLine(linesHolder, currRight, screenTopLeft.y - 500, currRight, screenBottomRight.y + 500, dash, gap);
                    drawnHPos.add(currRight);
                }
            }

            // Check vertical alignments (top, center, bottom of current vs top, center, bottom of sibling)
            if (Math.abs(currTop - edges.top) < threshold ||
                Math.abs(currTop - edges.centerY) < threshold ||
                Math.abs(currTop - edges.bottom) < threshold) {
                if (!drawnVPos.has(currTop)) {
                    this.drawDashedLine(linesHolder, screenTopLeft.x - 500, currTop, screenBottomRight.x + 500, currTop, dash, gap);
                    drawnVPos.add(currTop);
                }
            }

            if (Math.abs(currCenterY - edges.top) < threshold ||
                Math.abs(currCenterY - edges.centerY) < threshold ||
                Math.abs(currCenterY - edges.bottom) < threshold) {
                if (!drawnVPos.has(currCenterY)) {
                    this.drawDashedLine(linesHolder, screenTopLeft.x - 500, currCenterY, screenBottomRight.x + 500, currCenterY, dash, gap);
                    drawnVPos.add(currCenterY);
                }
            }

            if (Math.abs(currBottom - edges.top) < threshold ||
                Math.abs(currBottom - edges.centerY) < threshold ||
                Math.abs(currBottom - edges.bottom) < threshold) {
                if (!drawnVPos.has(currBottom)) {
                    this.drawDashedLine(linesHolder, screenTopLeft.x - 500, currBottom, screenBottomRight.x + 500, currBottom, dash, gap);
                    drawnVPos.add(currBottom);
                }
            }
        }
    }

    static getEdges(shape: PIXI.Container) {
        const bounds = shape.getBounds();
        return {
            left: bounds.x,
            right: bounds.x + bounds.width,
            top: bounds.y,
            bottom: bounds.y + bounds.height,
            centerX: bounds.x + bounds.width / 2,
            centerY: bounds.y + bounds.height / 2,
        };
    }

    static drawDashedLine(
        g: PIXI.Graphics,
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        dash: number,
        gap: number
    ) {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const length = Math.sqrt(dx * dx + dy * dy);
        if (length === 0) return;

        const steps = Math.floor(length / (dash + gap));
        const cosAngle = dx / length;
        const sinAngle = dy / length;
        const stepLength = dash + gap;

        for (let i = 0; i < steps; i++) {
            const startOffset = i * stepLength;
            const startX = x1 + cosAngle * startOffset;
            const startY = y1 + sinAngle * startOffset;
            const endX = startX + cosAngle * dash;
            const endY = startY + sinAngle * dash;

            g.moveTo(startX, startY);
            g.lineTo(endX, endY);
        }
    }

    static addHorizontalGiude(): PIXI.Graphics {
        let model = Model.getInstance();
        let graphics: PIXI.Graphics = new PIXI.Graphics();
        graphics.name = "horizontalGuide_" + Math.random().toString(36).substring(2, 15);
        graphics.cursor = "row-resize";
        this.horizontalGuides.set(graphics, true);
        graphics.interactive = true;
        (graphics as any).color = StyleUtils.GuideColor;
        const rect = AssetHolderController.getInstance().getVisibleArea();
        let h = rect.endY - rect.startY;
        graphics.y = rect.startY + (h / 2);

        const onMouseUp = (event: any) => {
            (graphics as any).pointerDown = false;
            model.draggingGuide = false;
            window.removeEventListener(MouseEvents.POINTER_UP, onMouseUp);
        }
        graphics.on(MouseEvents.POINTER_DOWN, (event: PIXI.FederatedEvent) => {
            (graphics as any).pointerDown = true;
            model.draggingGuide = true;
            window.addEventListener(MouseEvents.POINTER_UP, onMouseUp);

        });

        //catch the global html pointer up in case the mouse is not over the stage


        graphics.on(MouseEvents.POINTER_OVER, (event: PIXI.FederatedEvent) => {
            (graphics as any).color = StyleUtils.GuideColor;;
        });
        graphics.on(MouseEvents.POINTER_OUT, (event: PIXI.FederatedEvent) => {
            (graphics as any).color = StyleUtils.GuideColor;;
        });

        return graphics;
    }

    static addVerticalGiude(): PIXI.Graphics {
        let model = Model.getInstance();
        let graphics: PIXI.Graphics = new PIXI.Graphics();
        graphics.name = "verticalGuide_" + Math.random().toString(36).substring(2, 15);
        graphics.cursor = "col-resize";
        this.verticalGuides.set(graphics, true);
        graphics.interactive = true;
        (graphics as any).color = StyleUtils.GuideColor;;

        const rect = AssetHolderController.getInstance().getVisibleArea();
        let width = rect.endX - rect.startX;
        graphics.x = rect.startX + (width / 2);

        const onMouseUp = (event: any) => {
            (graphics as any).pointerDown = false;
            model.draggingGuide = false;
            window.removeEventListener(MouseEvents.POINTER_UP, onMouseUp);
        }

        graphics.on(MouseEvents.POINTER_DOWN, (event: PIXI.FederatedEvent) => {
            (graphics as any).pointerDown = true;
            model.draggingGuide = true;
            window.addEventListener(MouseEvents.POINTER_UP, onMouseUp);
        });

        graphics.on(MouseEvents.POINTER_OVER, (event: PIXI.FederatedEvent) => {
            (graphics as any).color = StyleUtils.GuideColor;;
        });
        graphics.on(MouseEvents.POINTER_OUT, (event: PIXI.FederatedEvent) => {
            (graphics as any).color = StyleUtils.GuideColor;;
        });

        return graphics;
    }

    static positionTextField(type: 0 | 1) {
        let model = Model.getInstance();
        let topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
        let localCoords = topAsset.toLocal(new PIXI.Point(model.mouseX, model.mouseY));
        let linesHolder: PIXI.Graphics = Model.getInstance().linesHolder!;
        let linesHolderCoords = linesHolder.toLocal(new PIXI.Point(model.mouseX, model.mouseY));
        if (this.txt.parent == null || this.txt.parent != linesHolder) {
            linesHolder!.addChild(this.txt!);
        }
        this.txt.style.fill = StyleUtils.DefaultColor;
        this.txt.interactive = false;
        this.txt.interactiveChildren = false;
        //if horizontal guide
        this.txt.x = linesHolderCoords.x - 30;
        this.txt.y = linesHolderCoords.y - 30;


        //horizontal
        if (type === 0) {
            this.txt.text = "y:" + Math.floor(localCoords.y);
            return;
        }
        //vertical
        if (type === 1) {
            this.txt.text = "x:" + Math.floor(localCoords.x);
            return;
        }

    }


    static clearGuides() {
        for (let [graphics, isActive] of this.horizontalGuides) {
            graphics.removeAllListeners();
            graphics.removeFromParent();
            graphics.destroy();
        }
        this.horizontalGuides.clear();
        for (let [graphics, isActive] of this.verticalGuides) {
            graphics.removeAllListeners();
            graphics.removeFromParent();
            graphics.destroy();
        }
        this.verticalGuides.clear();
    }

    static showGuides() {
        for (let [graphics, isActive] of this.horizontalGuides) {
            this.horizontalGuides.set(graphics, true);
        }
        for (let [graphics, isActive] of this.verticalGuides) {
            this.verticalGuides.set(graphics, true);
        }
    }

    static hideGuides() {
        for (let [graphics, isActive] of this.horizontalGuides) {
            this.horizontalGuides.set(graphics, false);
        }
        for (let [graphics, isActive] of this.verticalGuides) {
            this.verticalGuides.set(graphics, false);
        }
    }

    static reset() {
        this.txt.text = "";
    }

    /**
     * Draws a circle around a specified anchor point.
     *
     * @param x - The x-coordinate of the anchor point.
     * @param y - The y-coordinate of the anchor point.
     * @param color - The color of the circle in hexadecimal format.
     */
    static drawCircleAroundAnchor(x: number, y: number, color: number = StyleUtils.AssetSizeIndicationColor, cursor: string = "auto") {
        const radius = 5;
        let linesHolder: PIXI.Graphics = Model.getInstance().linesHolder!;
        linesHolder!.lineStyle(2, color); // Set line style (width and color)
        linesHolder!.beginFill(color); // Set fill color
        linesHolder!.drawCircle(x, y, radius); // Draw circle
        linesHolder!.endFill();
        linesHolder.cursor = cursor;
    }

    /**
     * Draws a crosshair on the specified PIXI.Container.
     *
     * @param container - The PIXI.Container on which to draw the crosshair.
     * @param length - The total length of each line in the crosshair.
     * @param thickness - The thickness of the lines in the crosshair.
     */
    static DrawCrosshair(container: PIXI.Container, length: number, thickness: number, color: number = StyleUtils.CrosshairColor) {

        let linesHolder: PIXI.Graphics = Model.getInstance().linesHolder!;
        let globalPos = container.getGlobalPosition();
        // Draw vertical line
        linesHolder.lineStyle(thickness, color, 1); // Red color, solid line
        linesHolder.moveTo(globalPos.x, globalPos.y - length / 2);
        linesHolder.lineTo(globalPos.x, globalPos.y + length / 2);

        // Draw horizontal line
        linesHolder.lineStyle(thickness, color, 1); // Green color, solid line
        linesHolder.moveTo(globalPos.x - length / 2, globalPos.y);
        linesHolder.lineTo(globalPos.x + length / 2, globalPos.y);
        linesHolder.interactive = true;
    }

    static getVisibleArea(): { startX: number, startY: number, endX: number, endY: number } {
        let model = Model.getInstance();
        let stage: PIXI.Container = AssetHolderController.getInstance().getCanvasStage();
        const width = model.renderer!.width;// * lineScale;
        const height = model.renderer!.height;// * lineScale;
        let scaleX = stage.scale.x;// * lineScale;
        let scaleY = stage.scale.y;// * lineScale;
        let x = stage.x;// * lineScale;
        let y = stage.y;// * lineScale;

        // Calculate the bounds of the visible area
        const startX = Math.floor(-x / scaleX);
        const startY = Math.floor(-y / scaleY);
        const endX = Math.ceil((width / scaleX));
        const endY = Math.ceil((height / scaleY));
        return { startX, startY, endX, endY };
    }


    private static getSelectionsBoundingBox(): { x: number; y: number; width: number; height: number } {
        if (this.selections.length) {
            let topLeftView: PIXI.Container = this.selections[0].view;

            let topLeft: PIXI.Point = new PIXI.Point(Number.MAX_VALUE, Number.MAX_VALUE);
            let bottomRight: PIXI.Point = new PIXI.Point(Number.MIN_VALUE, Number.MIN_VALUE);
            for (let i = 0; i < this.selections.length; i++) {
                let view: PIXI.Container = this.selections[i].view;
                let rect: PIXI.Rectangle = this.selections[i].rect;
                let color = this.selections[i].color;
                if (rect.x < topLeft.x) {
                    topLeft.x = rect.x;
                    if (view.x < topLeftView.x) {
                        topLeftView = view;
                    }
                }
                if (rect.y < topLeft.y) {
                    topLeft.y = rect.y;
                    if (view.y < topLeftView.y) {
                        topLeftView = view;
                    }
                }
                if (rect.x + rect.width > bottomRight.x) {
                    bottomRight.x = rect.x + rect.width;
                }
                if (rect.y + rect.height > bottomRight.y) {
                    bottomRight.y = rect.y + rect.height;
                }
            }

            let width = bottomRight.x - topLeft.x;
            let height = bottomRight.y - topLeft.y;
            return { x: topLeft.x, y: topLeft.y, width, height };
        }
        return { x: 0, y: 0, width: 0, height: 0 };
    }

    static update() {
        let model = Model.getInstance();
        let linesHolder: PIXI.Graphics = model.linesHolder!;

        // Fast path: nothing selected, nothing queued to draw, no hover highlight,
        // no active ruler guides. The only thing left to draw is the hierarchy
        // crosshair — skip the full clear+rebuild if it hasn't moved since last tick.
        if (!this.selections.length && !this.functions.length && !this.hoverHighlightTarget && !this.hasActiveGuides()) {
            let topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
            let topAssetController = topAsset ? AssetsMap.get(topAsset) as ContainerController : undefined;
            const hasBoneLinks = !!topAssetController && topAssetController.type === "animation" &&
                topAsset.children.some(c => !!BonesMap.get(c as PIXI.Container));
            if (topAsset && !hasBoneLinks) {
                const globalPos = topAsset.getGlobalPosition();
                if (topAsset === this._idleTopAsset && globalPos.x === this._idleGlobalX && globalPos.y === this._idleGlobalY) {
                    return; // fully idle and unchanged — skip the redraw
                }
                this._idleTopAsset = topAsset;
                this._idleGlobalX = globalPos.x;
                this._idleGlobalY = globalPos.y;
            } else {
                this._idleTopAsset = null;
            }
        } else {
            this._idleTopAsset = null; // something is active — always redraw, and force one more redraw once it settles
        }

        linesHolder.clear();
        for (let i = 0; i < this.functions.length; i++) {
            this.functions[i]();
        }

        //max floa
        if (this.selections.length) {
            let topLeftView: PIXI.Container = this.selections[0].view;
            let isBase: boolean = this.selections[0].isBase;
            let currentSelection: { x: number; y: number; width: number; height: number } = this.getSelectionsBoundingBox();
            linesHolder.lineStyle(2, StyleUtils.RedColor); // Set line style (width and color)
            linesHolder.drawRect(currentSelection.x, currentSelection.y, currentSelection.width, currentSelection.height); // Draw rectangle
            //only draw these circles if this is not a baseCntroller
            if (!isBase) {
                this.drawCircleAroundAnchor(currentSelection.x + (currentSelection.width / 2), currentSelection.y, StyleUtils.AssetSizeIndicationColor, "pointer");
                this.drawCircleAroundAnchor(currentSelection.x, (currentSelection.y + currentSelection.height / 2), StyleUtils.AssetSizeIndicationColor, "pointer");
                this.drawCircleAroundAnchor(currentSelection.x + currentSelection.width, (currentSelection.y + currentSelection.height / 2), StyleUtils.AssetSizeIndicationColor, "pointer");
                this.drawCircleAroundAnchor((currentSelection.x + currentSelection.width / 2), currentSelection.y + currentSelection.height, StyleUtils.AssetSizeIndicationColor, "pointer");
            }

            if (topLeftView && topLeftView.parent) {

                let localCoords = topLeftView.parent.toLocal(new PIXI.Point(currentSelection.x, currentSelection.y));

                if (this.txt.parent == null || this.txt.parent != topLeftView.parent) {
                    linesHolder!.addChild(this.txt!);
                }
                this.txt.x = currentSelection.x - 30;
                this.txt.y = currentSelection.y - 30;
                this.txt.style.fill = StyleUtils.DefaultColor;
                this.txt.interactive = false;
                this.txt.interactiveChildren = false;
                this.txt.cursor = "auto";
                if (this.selections.length === 1) {
                    let controller: BaseController | undefined = AssetsMap.get(topLeftView);
                    if (controller && controller.isAnchored) {
                        const props = AnchorUtils.getAnchorTopLeftPercentages(topLeftView);
                        this.txt.text = "x:" + Math.floor(props.x * 100) + "%\n" + "y:" + Math.floor(props.y * 100) + "%";
                        this.txt.style.fill = StyleUtils.AnchorColor;

                    }
                    else {
                        this.txt.text = "x:" + Math.floor(topLeftView.x) + "\n" + "y:" + Math.floor(topLeftView.y);
                    }

                }
                else {
                    this.txt.text = "x:" + Math.floor(localCoords.x) + "\n" + "y:" + Math.floor(localCoords.y);
                }
            }
            if (model.showAssetGuides) {
                this.drawTouchLines();
            }

        }



        this.functions = [];
        this.selections = [];

        // Draw hover highlight from hierarchy panel (when not dragging)
        if (this.hoverHighlightTarget && !this.hoverHighlightTarget.destroyed && this.hoverHighlightTarget.parent) {
            const hoverBounds = this.hoverHighlightTarget.getBounds();
            linesHolder.lineStyle(2, StyleUtils.HoverHighlightColor, 0.8);
            linesHolder.drawRect(hoverBounds.x, hoverBounds.y, hoverBounds.width, hoverBounds.height);
        }

        //now draw the center crosshair according to current hierarchy
        //this is the X of the parent on every level
        let topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
        if (topAsset) {
            let globalPos = topAsset.getGlobalPosition();
            let localPos = linesHolder.toLocal(globalPos);

            linesHolder.lineStyle(2, StyleUtils.CrosshairColor, 1); // Red color, solid line
            linesHolder.moveTo(localPos.x - 10, localPos.y);
            linesHolder.lineTo(localPos.x + 10, localPos.y);
            linesHolder.moveTo(localPos.x, localPos.y - 10);
            linesHolder.lineTo(localPos.x, localPos.y + 10);

            // When inside a container, also mark the internal (0,0) origin.
            // This differs from the instance pivot when the user has moved the pivot via X.
            // Children always use (0,0) as their reference, not the instance pivot.
            const hierarchy = HierarchyManager.getInstance().getHierarchy();
            if (hierarchy.length > 1) {
                const originGlobal = topAsset.toGlobal(new PIXI.Point(0, 0));
                const originLocal = linesHolder.toLocal(originGlobal);
                const size = 12;
                linesHolder.lineStyle(1.5, StyleUtils.AnchorColor, 0.9);
                linesHolder.drawCircle(originLocal.x, originLocal.y, 5);
                linesHolder.moveTo(originLocal.x - size, originLocal.y);
                linesHolder.lineTo(originLocal.x + size, originLocal.y);
                linesHolder.moveTo(originLocal.x, originLocal.y - size);
                linesHolder.lineTo(originLocal.x, originLocal.y + size);
            }
        }

        let stage: PIXI.Container = AssetHolderController.getInstance().getCanvasStage();
        const rect = this.getVisibleArea();
        const startX = rect.startX;
        const startY = rect.startY;
        const endX = rect.endX;
        const endY = rect.endY;


        for (let [graphics, isActive] of this.horizontalGuides) {
            if (isActive) {

                let y = startY;
                if ((graphics as any).pointerDown) {
                    y = stage.toLocal(new PIXI.Point(model.mouseX, model.mouseY)).y;
                    graphics.y = y;
                    this.positionTextField(0);
                }
                graphics.clear();
                graphics.x = startX;

                graphics.lineStyle(3 / stage.scale.x, (graphics as any).color, 1); // Set line style (width, color, alpha)
                graphics.moveTo(0, 0); // Move to the starting point
                graphics.lineTo(endX, 0); // Draw line to the ending point
                graphics.hitArea = new PIXI.Rectangle(0, -5, endX, 10);
                stage.addChild(graphics);
            }
            else {
                if (graphics.parent) {
                    graphics.removeFromParent();
                }
            }
        }

        ///
        for (let [graphics, isActive] of this.verticalGuides) {
            if (isActive) {

                let x = startX;
                if ((graphics as any).pointerDown) {
                    x = stage.toLocal(new PIXI.Point(model.mouseX, model.mouseY)).x;
                    graphics.x = x;
                    this.positionTextField(1);
                }
                graphics.clear();
                graphics.y = startY;

                graphics.lineStyle(3 / stage.scale.x, (graphics as any).color, 1); // Set line style (width, color, alpha)
                graphics.moveTo(0, 0); // Move to the starting point
                graphics.lineTo(0, endY); // Draw line to the ending point
                graphics.hitArea = new PIXI.Rectangle(0, -5, 10, endY);
                stage.addChild(graphics);
            }
            else {
                if (graphics.parent) {
                    graphics.removeFromParent();
                }

            }
        }

        //draw bones!
        let topAssetController = AssetsMap.get(topAsset) as ContainerController;
        if(topAssetController && topAssetController.type === "animation"){
            let children = topAsset.children;
            for(let child of children){
                let childController = BonesMap.get(child as PIXI.Container) as BoneController;
                if(childController){
                    let parentBone = childController.getParentBone();
                    if(parentBone){
                        let parentBoneView = parentBone.getView();
                        if(parentBoneView){
                            let childGlobal = child.getGlobalPosition();
                            let parentGlobal = parentBoneView.getGlobalPosition();
                            linesHolder.lineStyle(2, StyleUtils.AccentColor, 1); // Red color, solid line
                            linesHolder.moveTo(parentGlobal.x, parentGlobal.y);
                            linesHolder.lineTo(childGlobal.x, childGlobal.y);
                        }
                    }
                }
            }
        }
    }
}