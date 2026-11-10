import * as PIXI from "pixi.js";
import { EventDispatcher } from "../EventDispatcher";
import { Model } from "../Model";
import { BaseUndoData, TransformUndoData, UndoManager, UndoTask, UndoTaskType } from "../UndoManager";
import { ContainerController } from "./ContainerController";
import { DebugUtils } from "../../DebugUtils";
import { BaseController } from "./BaseController";
import { GraphicsController } from "./GraphicsController";
import { HierarchyManager } from "../HierarchyManager";
import { PanelsManager } from "../PanelsManager";
import { UIUtils } from "../utils/UIUtils";
import { SpriteController } from "./SpriteController";
import { AssetsMap } from "../utils/AssetsMap";
import { NextFrameUtil } from "../utils/NextFrameUtil";
import { StyleUtils } from "../utils/StyleUtils";
import { applyStageBackground } from "../utils/StageBackground";
import { GlobalEventDispatcher } from "../GlobalEventDispatcher";

export class SelectionManager extends EventDispatcher {
    private dragTargets: PIXI.Container[] = [];
    resizeThreshold: number = 5;
    resizeDirection: any;
    isResizing: boolean = false;
    prevIsResizing: boolean = false;
    initialMousePosition: PIXI.Point = new PIXI.Point();
    static applyingListeners: boolean = false;

    lastFrameResizeState: boolean = false;
    private prevPivots: Map<PIXI.Container, PIXI.Point> = new Map();

    isSkewing: boolean = false;
    skewDirection: "horizontal" | "vertical" | null = null;
    lastFrameSkewState: boolean = false;
    prevIsSkewing: boolean = false;
    private skewDragStartPos: PIXI.Point = new PIXI.Point();
    private initialSkews: Map<PIXI.Container, { x: number; y: number }> = new Map();
    // Pixels from a corner before mid-edge (skew) zone begins
    private readonly cornerThreshold: number = 18;
    // Exclusion radius around the center orange handle — hovering here scales, not skews
    private readonly midCircleThreshold: number = 14;
    // Radians of skew per pixel of mouse drag
    private readonly skewSensitivity: number = 0.005;

    private static instance: SelectionManager;
    public static getInstance(): SelectionManager {
        if (!SelectionManager.instance) {
            SelectionManager.instance = new SelectionManager();
        }
        return SelectionManager.instance;
    }

    addDragTarget(target: PIXI.Container) {
        if (target.destroyed) {
            return;
        }
        if (this.dragTargets.includes(target)) {
            console.warn("Target is already in the selection!", target.name);
            return;
        }
        let containerController: ContainerController = AssetsMap.get(target) as ContainerController;
        if (containerController) {
            containerController.select();
            DebugUtils.log(target.name, "capturing pivot")
            this.prevPivots.set(target, new PIXI.Point(target.pivot.x, target.pivot.y));

        }

        this.dragTargets.push(target);
        GlobalEventDispatcher.getInstance().dispatchEvent("SELECTION_CHANGED");
    }

    setPrevPivot(target: PIXI.Container, pivot: PIXI.Point) {
        if (target.destroyed) {
            return;
        }
        if (this.prevPivots.has(target)) {
            this.prevPivots.set(target, pivot);
        } else {
            console.warn("Trying to set previous pivot for a target that is not in the selection!", target.name);
        }
    }

    removeDragTarget(target: PIXI.Container) {
        if (target.destroyed) {
            return;
        }
        let index = this.dragTargets.indexOf(target);
        if (index > -1) {
            this.dragTargets.splice(index, 1);
        }
    }
    clearDragTargets() {
        if (this.dragTargets.length === 0) {
            return;
        }
        let model = Model.getInstance();
        let multiSelect: boolean = this.dragTargets.length > 1;
        for (let i = 0; i < this.dragTargets.length; i++) {
            let view = this.dragTargets[i]!;
            let controller: ContainerController = AssetsMap.get(view) as ContainerController;
            if (controller) {
                let prevPivot = this.prevPivots.get(view);

                //TODO - this is only needed for animations!, add this seprately with a flag
                if (prevPivot && multiSelect && model.multiSelectPivotResets) {
                    DebugUtils.log(view.name, "resetting old pivot!");
                    controller.setNewPivot(new PIXI.Point(prevPivot.x, prevPivot.y));

                }

                controller.deselect();
            }
        }
        this.dragTargets.splice(0);
        this.prevPivots.clear();
        GlobalEventDispatcher.getInstance().dispatchEvent("SELECTION_CHANGED");
    }

    getDragTargets(): PIXI.Container<PIXI.DisplayObject>[] {
        for (let i = this.dragTargets.length - 1; i >= 0; i--) {
            const target = this.dragTargets[i];
            if (target) {
                if (target.destroyed) {
                    this.dragTargets.splice(i, 1);
                }
            }
            else {
                this.dragTargets.splice(i, 1);
            }

        }
        //sort drag targets by their zIndex from lowest to highest, so that the top most selected asset is last in the array

        return this.dragTargets;
    }

    init() {

    }

    sortDragTargetsByZIndex(dragTargets: PIXI.Container<PIXI.DisplayObject>[]) {
        DebugUtils.log("Sorting drag targets by zIndex");
        //sort from low to high
        dragTargets.sort((a, b) => {
            let parentA = a.parent;
            let parentB = b.parent;
            let zIndexA = parentA ? parentA.getChildIndex(a) : 0;
            let zIndexB = parentB ? parentB.getChildIndex(b) : 0;
            if (zIndexA === zIndexB) {
                return 0;
            }
            return zIndexA < zIndexB ? -1 : 1;
        });
    }

    onBGMouseMove() {

        let model = Model.getInstance();
        this.initialMousePosition = new PIXI.Point(model.mouseX, model.mouseY);
        let dimentions = this.getSelectionRect();
        const { topLeft, bottomRight } = dimentions;

        // --- Skew zones (mid-edge, between corners) — checked first for priority ---
        const canSkew = this.dragTargets.length > 0 && !this.dragTargets.some(t => t instanceof PIXI.AnimatedSprite);
        const isNearLeftMid   = canSkew && this.stateMidEdge(this.initialMousePosition, topLeft, bottomRight, "left");
        const isNearRightMid  = canSkew && this.stateMidEdge(this.initialMousePosition, topLeft, bottomRight, "right");
        const isNearTopMid    = canSkew && this.stateMidEdge(this.initialMousePosition, topLeft, bottomRight, "top");
        const isNearBottomMid = canSkew && this.stateMidEdge(this.initialMousePosition, topLeft, bottomRight, "bottom");

        if (isNearLeftMid || isNearRightMid) {
            this.isSkewing = true;
            this.skewDirection = "vertical";
            this.isResizing = false;
            this.resizeDirection = null;
            // Refresh snapshot every hover frame so it is current when drag starts
            this.skewDragStartPos.set(this.initialMousePosition.x, this.initialMousePosition.y);
            for (const view of this.dragTargets) {
                if (!this.prevIsSkewing) {
                    let baseController: BaseController = AssetsMap.get(view) as BaseController;
                    if (baseController) {
                        baseController.recordOrientation(true);
                    }
                }
                this.initialSkews.set(view, { x: view.skew.x, y: view.skew.y });
            }
            this.prevIsSkewing = true;
            if (model.view) model.view.style.cursor = "ns-resize";
            return;
        }
        if (isNearTopMid || isNearBottomMid) {
            this.isSkewing = true;
            this.skewDirection = "horizontal";
            this.isResizing = false;
            this.resizeDirection = null;
            this.skewDragStartPos.set(this.initialMousePosition.x, this.initialMousePosition.y);
            for (const view of this.dragTargets) {
                if (!this.prevIsSkewing) {
                    let baseController: BaseController = AssetsMap.get(view) as BaseController;
                    if (baseController) {
                        baseController.recordOrientation(true);
                    }
                }
                this.initialSkews.set(view, { x: view.skew.x, y: view.skew.y });
            }
            this.prevIsSkewing = true;
            if (model.view) model.view.style.cursor = "ew-resize";
            return;
        }

        // Not in a skew zone — reset skew state and cursor.
        // Skip the cursor reset when the mouse is over a panel so PIXI's
        // own cursor (e.g. resize arrows on panel edges) isn't stomped.
        this.isSkewing = false;
        this.skewDirection = null;
        this.prevIsSkewing = false;
        if (model.view && !model.mouseOverPanel) model.view.style.cursor = "";

        // --- Resize zones (existing logic) ---
        const isNearTopEdge = this.stateTopEdge(this.initialMousePosition, topLeft, bottomRight);
        const isNearLeftEdge = this.stateLeftEdge(this.initialMousePosition, topLeft, bottomRight);
        const isNearRightEdge = this.stateRightEdge(this.initialMousePosition, topLeft, bottomRight);
        const isNearBottomEdge = this.stateBtmEdge(this.initialMousePosition, topLeft, bottomRight);

        if (isNearRightEdge) {
            this.resizeDirection = "right";
            this.isResizing = true;
        } else if (isNearBottomEdge) {
            this.resizeDirection = "bottom";
            this.isResizing = true;
        } else if (isNearTopEdge) {
            this.resizeDirection = "top";
            this.isResizing = true;
        } else if (isNearLeftEdge) {
            this.resizeDirection = "left";
            this.isResizing = true;
        } else {
            this.resizeDirection = null;
            this.isResizing = false;
        }
        if (this.isResizing) {
            for (let i = 0; i < this.dragTargets.length; i++) {
                let view = this.dragTargets[i]!;
                if (!this.prevIsResizing) {
                    let baseController: BaseController = AssetsMap.get(view) as BaseController;
                    if (baseController) {
                        baseController.recordOrientation(true);
                    }
                }
                (view as any).origWidth = view.width;
                (view as any).origHeight = view.height;
            }
        }
        if (model.view) {
            if (this.resizeDirection === "left" || this.resizeDirection === "right") {
                model.view.style.cursor = "ew-resize";
            } else if (this.resizeDirection === "top" || this.resizeDirection === "bottom") {
                model.view.style.cursor = "ns-resize";
            }
        }
        this.prevIsResizing = this.isResizing;
    }

    getSelectionRect(): { topLeft: PIXI.Point, bottomRight: PIXI.Point } {

        let topLeft: PIXI.Point = new PIXI.Point(Number.MAX_VALUE, Number.MAX_VALUE);
        // -MAX_VALUE, not MIN_VALUE: Number.MIN_VALUE is the smallest *positive* number, which
        // would clamp a selection lying entirely at negative coordinates to end at (0,0).
        let bottomRight: PIXI.Point = new PIXI.Point(-Number.MAX_VALUE, -Number.MAX_VALUE);
        for (let i = 0; i < this.dragTargets.length; i++) {
            try {
                const { x, y, width, height } = this.dragTargets[i]!.getBounds();
                let rect: PIXI.Rectangle = new PIXI.Rectangle(x, y, width, height);
                if (rect.x < topLeft.x) {
                    topLeft.x = rect.x;
                }
                if (rect.y < topLeft.y) {
                    topLeft.y = rect.y;
                }
                if (rect.x + rect.width > bottomRight.x) {
                    bottomRight.x = rect.x + rect.width;
                }
                if (rect.y + rect.height > bottomRight.y) {
                    bottomRight.y = rect.y + rect.height;
                }
            }
            catch (e) {
                console.error("Error getting bounds for drag target:", this.dragTargets[i], e);
            }

        }
        return { topLeft: topLeft, bottomRight: bottomRight };
    }

    stateLeftEdge(localPos: PIXI.Point, topLeft: PIXI.Point, btmRight: PIXI.Point) {
        return (
            localPos.x > topLeft.x - this.resizeThreshold &&
            localPos.x < topLeft.x + this.resizeThreshold
        );
    }

    stateTopEdge(localPos: PIXI.Point, topLeft: PIXI.Point, btmRight: PIXI.Point) {
        return (
            localPos.y > topLeft.y - this.resizeThreshold &&
            localPos.y < topLeft.y + this.resizeThreshold
        );
    }
    stateBtmEdge(localPos: PIXI.Point, topLeft: PIXI.Point, btmRight: PIXI.Point) {
        let btmEdge = btmRight.y;
        return (
            localPos.y > btmEdge - this.resizeThreshold &&
            localPos.y < btmEdge + this.resizeThreshold
        );
    }
    stateRightEdge(localPos: PIXI.Point, topLeft: PIXI.Point, btmRight: PIXI.Point) {
        let rightEdge = btmRight.x;
        return (
            localPos.x > rightEdge - this.resizeThreshold &&
            localPos.x < rightEdge + this.resizeThreshold
        );
    }

    // Returns true when the cursor is on the middle portion of an edge (between
    // the corner zones) — this is the skew detection zone.
    stateMidEdge(
        localPos: PIXI.Point,
        topLeft: PIXI.Point,
        btmRight: PIXI.Point,
        side: "left" | "right" | "top" | "bottom"
    ): boolean {
        const t = this.resizeThreshold;
        const c = this.cornerThreshold;
        const m = this.midCircleThreshold;
        const midX = (topLeft.x + btmRight.x) / 2;
        const midY = (topLeft.y + btmRight.y) / 2;
        switch (side) {
            case "left":
                return localPos.x > topLeft.x - t && localPos.x < topLeft.x + t
                    && localPos.y > topLeft.y + c && localPos.y < btmRight.y - c
                    && Math.abs(localPos.y - midY) > m;
            case "right":
                return localPos.x > btmRight.x - t && localPos.x < btmRight.x + t
                    && localPos.y > topLeft.y + c && localPos.y < btmRight.y - c
                    && Math.abs(localPos.y - midY) > m;
            case "top":
                return localPos.y > topLeft.y - t && localPos.y < topLeft.y + t
                    && localPos.x > topLeft.x + c && localPos.x < btmRight.x - c
                    && Math.abs(localPos.x - midX) > m;
            case "bottom":
                return localPos.y > btmRight.y - t && localPos.y < btmRight.y + t
                    && localPos.x > topLeft.x + c && localPos.x < btmRight.x - c
                    && Math.abs(localPos.x - midX) > m;
        }
    }

    public update() {
        let model = Model.getInstance();

        // Commit any resize/skew gesture that was active last frame and has now ended —
        // BEFORE onBGMouseMove() runs below. That call re-evaluates hover zones at the
        // mouse's release position against the (possibly now-resized) bounds and can
        // start a brand new hover/skew session there, which calls recordOrientation()
        // again — clobbering the "before" snapshot this commit needs to read, if the
        // release point happens to land in a skew zone of the new bounds (very likely
        // right after an edge-drag resize, since you release near the edge you were
        // just dragging).
        if (this.lastFrameSkewState && !model.mouseDown) {
            for (let i = 0; i < this.dragTargets.length; i++) {
                const view = this.dragTargets[i]!;
                const controller: BaseController = AssetsMap.get(view) as BaseController;
                if (controller) {
                    // The live drag mutates view.skew.x/y directly, not through setSkew(), so
                    // setTransform() here would compare stale orientationProps.skewX/Y against
                    // themselves and never see a difference — call setSkew() instead, converting
                    // back to its "absolute angle" params the same way TransformInspector does.
                    const skewX = view.rotation - view.skew.x;
                    const skewY = view.skew.y + view.rotation;
                    controller.setSkew(skewX, skewY, true, true);
                }
            }
            this.initialSkews.clear();
        }

        if (this.lastFrameResizeState && !model.mouseDown && !model.draggingGuide) {
            for (let i = 0; i < this.dragTargets.length; i++) {
                let view = this.dragTargets[i]!;
                if (view instanceof PIXI.Sprite) {//|| view instanceof PIXI.NineSlicePlane
                    continue;
                }
                let controller: BaseController = AssetsMap.get(view) as BaseController;
                if (controller) {
                    controller.setTransform(view.x, view.y, view.rotation, view.scale.x, view.scale.y, true, true);
                }
            }
        }

        if (!model.mouseDown) {
            this.isResizing = false;
            this.onBGMouseMove();
        }

        if (model.mouseDown && !model.mouseOverPanel && !model.draggingGuide) {
            if (this.isSkewing) {
                const currPos = new PIXI.Point(model.mouseX, model.mouseY);
                for (let i = 0; i < this.dragTargets.length; i++) {
                    const view = this.dragTargets[i]!;
                    const controller: BaseController = AssetsMap.get(view) as BaseController;
                    if (!controller || controller.isLocked) continue;

                    // Snapshot is kept fresh by onBGMouseMove() during hover
                    const initial = this.initialSkews.get(view);
                    if (!initial) continue;

                    if (this.skewDirection === "vertical") {
                        const delta = currPos.y - this.skewDragStartPos.y;
                        view.skew.y = initial.y + delta * this.skewSensitivity;
                    } else {
                        const delta = currPos.x - this.skewDragStartPos.x;
                        view.skew.x = initial.x + delta * this.skewSensitivity;
                    }
                    controller.setCurrentTransform();
                }
            }

            if (this.isResizing) {

                let model = Model.getInstance();
                let currPos = new PIXI.Point(model.mouseX, model.mouseY);
                let diffX = 0;
                let diffY = 0;
                for (let i = 0; i < this.dragTargets.length; i++) {
                    let view = this.dragTargets[i]!;
                    if (view instanceof PIXI.Sprite) {//|| view instanceof PIXI.NineSlicePlane
                        continue;
                    }
                    let controller: BaseController = AssetsMap.get(view) as BaseController;
                    if (controller.isLocked) {
                        continue;
                    }
                    let initialLocalPos: PIXI.Point = view!.parent.toLocal(this.initialMousePosition);
                    let currentLocalPos: PIXI.Point = view!.parent.toLocal(currPos);
                    //diffX = currPos.x - this.initialMousePosition.x;
                    //diffY = currPos.y - this.initialMousePosition.y;
                    diffX = currentLocalPos.x - initialLocalPos.x;
                    diffY = currentLocalPos.y - initialLocalPos.y;
                    let prevWidth = view!.width;
                    let prevHeight = view!.height;
                    switch (this.resizeDirection) {
                        case "right":

                            view!.width = (view as any).origWidth + diffX;
                            if (Model.keysPressed[Model.KEYS.SHIFT] || controller.uniformScale) {
                                let scaleFactor = view!.width / prevWidth;
                                view!.height = (view as any).height * scaleFactor;
                            }
                            controller.setCurrentTransform();

                            break;
                        case "bottom":

                            view!.height = (view as any).origHeight + diffY;
                            if (Model.keysPressed[Model.KEYS.SHIFT] || controller.uniformScale) {
                                let scaleFactor = view!.height / prevHeight;
                                view!.width = (view as any).width * scaleFactor;
                            }
                            controller.setCurrentTransform();
                            break;
                        case "top":
                            view!.height = (view as any).origHeight - diffY;
                            if (Model.keysPressed[Model.KEYS.SHIFT] || controller.uniformScale) {
                                let scaleFactor = view!.height / prevHeight;
                                view!.width = (view as any).width * scaleFactor;
                            }
                            controller.setCurrentTransform();
                            break;
                        case "left":

                            view!.width = (view as any).origWidth - diffX;
                            if (Model.keysPressed[Model.KEYS.SHIFT] || controller.uniformScale) {
                                let scaleFactor = view!.width / prevWidth;
                                view!.height = (view as any).height * scaleFactor;
                            }
                            controller.setCurrentTransform();

                            break;
                    }
                }

            }
        }
        // Track state for next tick's "just ended" check at the top of this function.
        const skewDragActive = this.isSkewing && !!model.mouseDown;
        this.lastFrameSkewState = skewDragActive;
        this.lastFrameResizeState = this.isResizing;


    }

    reset() {
        this.isResizing = false;
        this.resizeDirection = null;
        this.lastFrameResizeState = false;
        this.isSkewing = false;
        this.skewDirection = null;
        this.lastFrameSkewState = false;
        this.prevIsSkewing = false;
        this.initialSkews.clear();
    }
    //once double clicking on a container, we want to disable all listeners except for the selected container's children
    static applyListenersOnlyToSelection(p: PIXI.DisplayObject = HierarchyManager.getInstance().getTop()) {
        if (this.applyingListeners) {
            return;
        }
        this.applyingListeners = true;
        // try/finally: if anything below throws, the flag must still reset — otherwise every
        // later call returns early and nothing on stage becomes clickable for the session.
        try {
            this.applyListenersInner(p);
        } finally {
            this.applyingListeners = false;
        }
    }

    private static applyListenersInner(p: PIXI.DisplayObject) {
        let model = Model.getInstance();
        UIUtils.removeAllStageListeners(model.assetsHolder);

        let curr = p;
        while (curr) {
            if (curr.name === "main") {
                break;
            }
            curr.eventMode = "passive"; // Enable interaction for children of the top container
            curr = curr.parent;
        }

        // Depth 0 = scene root (hierarchy stack holds just assetsHolder); every level
        // drilled into beyond that subtly blends the background toward white.
        applyStageBackground();

        if (p.children) {
            for (let i = 0; i < p.children.length; i++) {
                let child = p.children[i] as PIXI.Container;

                let controller: BaseController | undefined = AssetsMap.get(child);
                if (controller) {
                    //DebugUtils.log("turning on", child.name);
                    controller.addListeners();
                }
            }
        } else {
            if (SpriteController.isSprite(p)) {
                let controller: BaseController | undefined = AssetsMap.get(p as PIXI.Container);
                if (controller) {
                    //DebugUtils.log("turning on", p.name);
                    controller.addListeners();
                }
            }
        }
    }

    static clearSelection(): void {
        /**/
        //DebugUtils.log("clearSelection");

        //when right clicking the context menu action, or when clicking between containers, the container can get a start drag event
        //if you are currently above them. this will disable that
        let topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
        if (topAsset && topAsset.children) {
            for (let i = 0; i < topAsset.children.length; i++) {
                let child = topAsset.children[i] as PIXI.Container;
                if (!child || child.destroyed) {
                    continue;
                }
                let controller: BaseController | undefined = AssetsMap.get(child);
                if (controller) {
                    controller.onDragEnd();
                }
            }
        }
        GraphicsController.hoverHighlightTarget = null;
        //this is for situations where you hold down shift for adding to selection
        if (!Model.keysPressed[Model.KEYS.SHIFT]) {
            SelectionManager.getInstance().clearDragTargets();
            PanelsManager.getInstance().reset();
        }

        GraphicsController.reset();

    }


}