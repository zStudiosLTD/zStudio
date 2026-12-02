import * as PIXI from "pixi.js";

// Rest of the code...
import { ContainerController } from "../../entities/ContainerController";
import { EventDispatcher } from "../../EventDispatcher";
import { MouseEvents } from "../../Events";
import { Model } from "../../Model";
import { AssetProps, TimeLineAsset } from "../../TimelineAsset";
import { TemplatesManager } from "../../utils/TemplatesManager";
import { DebugUtils } from "../../../DebugUtils";
import { AssetsMap } from "../../utils/AssetsMap";
import { UndoTimelineChangeData, UndoManager, UndoTaskType } from "../../UndoManager";
import { StyleUtils } from "../../utils/StyleUtils";
import { TimelineSelectionManager } from "./TimelineSelectionManager";
import { EaseUtils } from "../../utils/EaseUtils";

export class Timeline extends EventDispatcher {


    private onHeadPointerDownRef: Function | undefined;
    private onHeadDragEndRef: Function | undefined;
    public view: PIXI.Container = new PIXI.Container();
    public timelineHolder: PIXI.Container = new PIXI.Container();
    public sc: ContainerController | null = null;
    public frames: PIXI.DisplayObject[] = [];
    private static frameTexture: PIXI.Texture | undefined;
    private static squareTexture: PIXI.RenderTexture | null;
    private stribBG: PIXI.Sprite | null = null;

    circles: PIXI.Graphics[] = [];



    // Span colours. Tweens and holds must read differently at a glance
    // (the old 17 near-identical greys did not).
    private static readonly TWEEN_FILL = 0x4A3F78;   // purple, like Animate's classic tween
    private static readonly HOLD_FILL = 0x383838;    // grey: no tween, the pose holds
    private static readonly MARK_COLOR = 0xD8D2F0;   // arrows, ease curve, end marker

    constructor(entName: string, sc: ContainerController | null) {
        super();
        this.sc = sc;
        this.onHeadPointerDownRef = this.onHeadPointerDown.bind(this);
        this.onHeadDragEndRef = this.onHeadDragEnd.bind(this);

        this.view.addChild(this.timelineHolder);
        this.timelineHolder.name = entName + "_timeline";
        this.timelineHolder.x = 60;

        Timeline.createFrameTexture();
        this.createBigSquareBG();

        this.timelineHolder.interactive = true;
        this.timelineHolder.on(MouseEvents.POINTER_DOWN, this.onHeadPointerDownRef as any);
        this.timelineHolder.on(MouseEvents.POINTER_UP, this.onHeadDragEndRef as any);
        this.timelineHolder.on(MouseEvents.POINTER_UP_OUTSIDE, this.onHeadDragEndRef as any);
        this.drawAssetOverlay();

    }

    public static createFrameTexture(): PIXI.Texture | undefined {
        if (this.frameTexture) {
            return this.frameTexture;
        }
        let model = Model.getInstance();
        let boxW = model.frameWidth;
        let boxH = model.frameHeight;
        const frameGraphic = new PIXI.Graphics();
        frameGraphic.lineStyle(1, StyleUtils.Black); // Black border
        frameGraphic.beginFill(StyleUtils.StageColor); // Default white fill
        frameGraphic.drawRect(0, 0, boxW, boxH);
        frameGraphic.endFill();
        this.frameTexture = model.renderer!.generateTexture(frameGraphic);
        // The temporary Graphics is no longer needed once the texture is baked.
        // Destroy it immediately to free GPU geometry buffers.
        frameGraphic.destroy();

        return this.frameTexture;
    }

    public static generateRectangleBGTexture(): PIXI.RenderTexture {
        if (Timeline.squareTexture) {
            return Timeline.squareTexture;
        }
        let model = Model.getInstance();
        let boxW = model.frameWidth;
        let boxH = model.frameHeight;
        const squareGraphic = new PIXI.Graphics();
        squareGraphic.lineStyle(1, StyleUtils.Black); // Black border
        squareGraphic.beginFill(StyleUtils.DefaultColor); // Default white fill
        squareGraphic.drawRect(0, 0, boxW * model.timelineLength, boxH);
        squareGraphic.endFill();
        // Column markers every 5 frames
        squareGraphic.lineStyle(1, 0x444444, 0.8);
        for (let i = 5; i < model.timelineLength; i += 5) {
          squareGraphic.moveTo(i * boxW, 0);
          squareGraphic.lineTo(i * boxW, boxH);
        }
        Timeline.squareTexture = model.renderer!.generateTexture(squareGraphic);
        // Destroy the temporary Graphics immediately — its GPU geometry buffers
        // are no longer needed once the texture has been baked to a RenderTexture.
        // Without this, each NUM_FRAMES_CHANGED event leaks a GPU geometry object.
        squareGraphic.destroy();
        return Timeline.squareTexture;
    }

    public static destroyRectangleBGTexture(): void {
        if (Timeline.squareTexture) {
            Timeline.squareTexture.destroy(true);
            Timeline.squareTexture = null;
        }
    }

    public static destroyFrameTexture(): void {
        if (Timeline.frameTexture) {
            Timeline.frameTexture.destroy(true);
            Timeline.frameTexture = undefined;
        }
    }



    createBigSquareBG(): void {
        if (this.stribBG) {
            this.stribBG.removeFromParent();
            this.stribBG = null;
        }
        this.stribBG = new PIXI.Sprite(Timeline.generateRectangleBGTexture());
        this.timelineHolder.addChild(this.stribBG);
    }



    public destroy(): void {
        // Remove event listeners
        if (!this.timelineHolder.destroyed) {
            this.timelineHolder.off(MouseEvents.POINTER_DOWN, this.onHeadPointerDownRef as any);
            this.timelineHolder.off(MouseEvents.POINTER_UP, this.onHeadDragEndRef as any);
            this.timelineHolder.off(MouseEvents.POINTER_UP_OUTSIDE, this.onHeadDragEndRef as any);
        }

        // NOTE: frameTexture and squareTexture are shared static resources.
        // They must NOT be destroyed here (per-instance). Use
        // Timeline.destroyFrameTexture() / Timeline.destroyRectangleBGTexture()
        // at the panel level when those textures actually need to be invalidated.

        // Destroy dynamically created frame sprites
        while (this.frames.length > 0) {
            const frame = this.frames.pop();
            if (frame && !frame.destroyed) frame.destroy();
        }
        // Destroy dynamically created circle graphics
        while (this.circles.length > 0) {
            const circle = this.circles.pop();
            if (circle && !circle.destroyed) circle.destroy();
        }

        // Nullify references to avoid memory leaks
        this.sc = null;
        this.onHeadPointerDownRef = undefined;
        this.onHeadDragEndRef = undefined;

        // Destroy the stribBG sprite explicitly before container destroy
        if (this.stribBG && !this.stribBG.destroyed) {
            this.stribBG.destroy();
            this.stribBG = null;
        }

        // Destroy containers with {children: true} so every nested PIXI object
        // is freed and GPU resources are released.
        if (this.timelineHolder && !this.timelineHolder.destroyed) {
            this.timelineHolder.destroy({ children: true });
        }
        if (this.view && !this.view.destroyed) {
            this.view.destroy({ children: true });
        }
    }

    private onHeadDragEnd(e: any): void {
        let model = Model.getInstance();
        model.timelineHeadMoving = false;
    }

    private onHeadPointerDown(e: any): void {
        // Grid presses and drags are handled by TimelinePanel (selectCellAt / grid scrub),
        // which knows the active tool.
    }



    drawAssetOverlay() {
        let model = Model.getInstance();
        let boxW = model.frameWidth;
        let boxH = model.frameHeight;
        let sc = this.sc;//this is the child we are manipualting
        let pc: ContainerController | undefined = this.getParentController(sc);

        if (!pc) {
            return;
        }
        let index = 0;
        //set all frames to white

        while (this.frames.length > 0) {
            let frame = this.frames[0];
            frame.removeFromParent();
            frame.destroy();
            this.frames.shift();
        }
        //remove all circles
        while (this.circles.length > 0) {
            let circle = this.circles[0];
            circle.removeFromParent();
            circle.destroy();
            this.circles.shift();
        }

        if (sc) {
            let ts: TimeLineAsset = TemplatesManager.getChildTimeline(pc.templateName, sc.getView()!.name!) as TimeLineAsset;
            if (ts) {
                DebugUtils.log("creating timeline", sc.uniqueId, sc.getView()?.name, ts.frames);
                for (let [key, assetProps] of ts.frames) {
                    const isSelected = TimelineSelectionManager.getInstance().isKeyframeSelected(sc, key);
                    const rangeGraphics = new PIXI.Graphics();
                    this.drawSpan(rangeGraphics, ts, key, assetProps, isSelected);
                    rangeGraphics.x = boxW * key;
                    (rangeGraphics as any).fillColor = sc.color;
                    (rangeGraphics as any).frameNumber = key; // Store frame number for reference
                    this.timelineHolder.addChild(rangeGraphics);
                    this.frames.push(rangeGraphics as any); // Treating as sprite for compatibility
                }
            }
            if (sc.getView()) {
                sc.getView()!.visible = true;
            }
        }
    }

    updateTimelineColors() {
        let sc = this.sc;
        let pc: ContainerController | undefined = this.getParentController(sc);

        if (!pc || !sc) {
            return;
        }

        let ts: TimeLineAsset = TemplatesManager.getChildTimeline(pc.templateName, sc.getView()!.name!) as TimeLineAsset;
        if (!ts) {
            return;
        }

        if (ts.frames.size !== this.frames.length) {
            this.drawAssetOverlay();
            return;
        }
        let frameIndex = 0;
        for (let [key, assetProps] of ts.frames) {
            const isSelected = TimelineSelectionManager.getInstance().isKeyframeSelected(sc, key);
            this.drawSpan(this.frames[frameIndex] as PIXI.Graphics, ts, key, assetProps, isSelected);
            frameIndex++;
        }
    }

    /**
     * Draws one keyframe span in its own local space (x = 0 is the keyframe's cell):
     * - tween: purple, an arrow, and the ease curve when there is room
     * - hold (easing "none", or no keyframe after it): grey with an end marker
     * The keyframe dot sits in the first cell.
     */
    private drawSpan(g: PIXI.Graphics, ts: TimeLineAsset, key: number, props: AssetProps, isSelected: boolean): void {
        const model = Model.getInstance();
        const boxW = model.frameWidth;
        const boxH = model.frameHeight;
        const width = (props.endFrame - key + 1) * boxW;
        const midY = boxH / 2;

        const isTween = Timeline.hasKeyframeAfter(ts, key) && props.easing !== "none";

        g.clear();
        g.lineStyle(isSelected ? 3 : 1, isSelected ? StyleUtils.BrightGreen : StyleUtils.Black);
        g.beginFill(isTween ? Timeline.TWEEN_FILL : Timeline.HOLD_FILL, isSelected ? 0.8 : 1.0);
        g.drawRect(0, 0, width, boxH);
        g.endFill();

        // Keyframe dot
        g.lineStyle(0);
        g.beginFill(isSelected ? StyleUtils.BrightGreen : StyleUtils.RedColor);
        g.drawCircle(boxW / 2, midY, boxW * 0.2);
        g.endFill();

        if (isTween) {
            const arrowStart = boxW + 2;
            let arrowEnd = width - 4;

            const glyphW = 20;
            if (width >= 4 * boxW) {
                const gx = width - 4 - glyphW;
                this.drawEaseCurve(g, props.easing, gx, 6, glyphW, boxH - 12);
                arrowEnd = gx - 4;
            }

            if (arrowEnd - arrowStart >= 8) {
                g.lineStyle(1, Timeline.MARK_COLOR, 0.9);
                g.moveTo(arrowStart, midY);
                g.lineTo(arrowEnd, midY);
                g.lineStyle(0);
                g.beginFill(Timeline.MARK_COLOR, 0.9);
                g.drawPolygon([arrowEnd, midY, arrowEnd - 5, midY - 3, arrowEnd - 5, midY + 3]);
                g.endFill();
            }
        } else if (width >= 2 * boxW) {
            // Hold: hollow end marker in the last cell
            const mw = 5;
            const mh = 10;
            g.lineStyle(1, Timeline.MARK_COLOR, 0.8);
            g.drawRect(width - boxW / 2 - mw / 2, midY - mh / 2, mw, mh);
        }
        g.lineStyle(0);
    }

    /** True when a keyframe comes after `key` (so the span can tween towards it). */
    private static hasKeyframeAfter(ts: TimeLineAsset, key: number): boolean {
        for (const k of ts.getAllFrames().keys()) {
            if (k > key) return true;
        }
        return false;
    }

    /** The ease function's curve, plotted in a small box (bottom-left = start, top-right = end). */
    private drawEaseCurve(g: PIXI.Graphics, easing: string, x: number, y: number, w: number, h: number): void {
        const ease = EaseUtils.getEaseFunction(easing);
        const steps = 16;
        g.lineStyle(1.5, Timeline.MARK_COLOR, 0.95);
        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            let p = ease(t, 0, 1, 1);
            if (!isFinite(p)) p = t;
            p = Math.max(-0.35, Math.min(1.35, p)); // keep elastic/back overshoot near the box
            const px = x + t * w;
            const py = y + h - p * h;
            if (i === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
        }
    }

    getParentController(sc: ContainerController | null): ContainerController | undefined {
        let view = sc?.getView();
        let pc: ContainerController | undefined = undefined;
        let model = Model.getInstance();
        if (view) {
            let parent = view.parent as PIXI.Container;
            if (parent) {
                pc = AssetsMap.get(parent) as ContainerController;
            }
        }
        return pc;
    }

    removeFrame(currentFrame: number) {

        if (currentFrame === 0) {
            return;
        }
        let sc = this.sc;
        let pc: ContainerController | undefined = this.getParentController(sc);
        if (sc && pc) {
            let model = Model.getInstance();
            model.unsavedChanges = true;
            DebugUtils.log("removeFrame", sc.uniqueId);
            let ts: TimeLineAsset = TemplatesManager.getChildTimeline(pc.templateName, sc.getView()!.name!) as TimeLineAsset;
            let assetProps: AssetProps | undefined = ts.getFrame(currentFrame);
            UndoManager.addFunction({
                type: UndoTaskType.UNDO_TIMELINE_CHANGE,
                timestamp: Date.now(),
                data: { controller: sc, obj: ts.duplicateFramesObject() } as UndoTimelineChangeData
            });
            //if this is a key frame
            if (assetProps) {
                ts.deleteFrame(currentFrame);
                let prevKeyFrame: AssetProps | undefined = ts.getPrevKeyFrame(currentFrame);

                //if we deleted a key frame we need the previous key frame to reach up to the next key frame
                if (prevKeyFrame) {
                    prevKeyFrame.endFrame = assetProps.endFrame;
                }
            }
            else {
                let allFrames: Map<number, AssetProps> = ts.getAllFrames();
                const sortedEntries = [...allFrames.entries()].sort(([a], [b]) => a - b);

                // Creating a new sorted Map
                const sortedMap = new Map(sortedEntries);

                sortedMap.forEach((value: AssetProps, key: number) => {
                    //if the end frame is greater than the current frame, reduce it by 1
                    if (value.endFrame >= currentFrame) {
                        value.endFrame--;
                    }
                    //if the key is greater than the current frame, move the keyframe to the previous frame
                    if (key > currentFrame) {
                        let assetProps: AssetProps | undefined = ts.getFrame(key);
                        if (assetProps) {
                            ts.deleteFrame(key);
                            ts.setKeyFrame(key - 1, assetProps.x, assetProps.y, assetProps.rotation, assetProps.scaleX, assetProps.scaleY, assetProps.alpha, assetProps.pivotX, assetProps.pivotY, assetProps.easing, -1, assetProps.skewX, assetProps.skewY);
                            ts.setEndFrame(key - 1, value.endFrame);
                        }
                    }
                });
            }


        }
        //this.tidyUpFrames();
        //UIUtils.copyFramesToAllInstances(sc as ContainerController);
        this.drawAssetOverlay();
    }

    addFrame(currentFrame: number) {

        let sc = this.sc;
        let pc: ContainerController | undefined = this.getParentController(sc);
        if (sc && pc) {
            let model = Model.getInstance();
            model.unsavedChanges = true;
            DebugUtils.log("addFrame", sc.uniqueId);
            let ts: TimeLineAsset = TemplatesManager.getChildTimeline(pc.templateName, sc.getView()!.name!) as TimeLineAsset;
            let allFrames: Map<number, AssetProps> = ts.getAllFrames();

            UndoManager.addFunction({
                type: UndoTaskType.UNDO_TIMELINE_CHANGE,
                timestamp: Date.now(),
                data: { controller: sc, obj: ts.duplicateFramesObject() } as UndoTimelineChangeData
            });


            const sortedEntries = [...allFrames.entries()].sort(([a], [b]) => b - a);
            //if model.currentFrame is bigger than the last frame, add keyframes to the last frame
            if (currentFrame > sortedEntries[0][0]) {
                let prevKeyFrame: AssetProps | undefined = ts.getPrevKeyFrame(currentFrame);
                if (prevKeyFrame) {
                    if (prevKeyFrame.endFrame < currentFrame) {
                        prevKeyFrame.endFrame = currentFrame;
                    }
                    else {
                        prevKeyFrame.endFrame++;
                    }

                }

            }
            else {
                //find keyframe at the current frame
                let nextKeyFrame: AssetProps | undefined = ts.getNextKeyFrame(currentFrame);
                if (nextKeyFrame) {
                    if (nextKeyFrame.startFrame !== currentFrame) {
                        //find the keyframe before the current frame
                        let prevKeyFrame: AssetProps | undefined = ts.getPrevKeyFrame(nextKeyFrame.startFrame - 1);
                        if (prevKeyFrame) {
                            //if the keyframe before me reaches up to me, increase my end frame
                            prevKeyFrame.endFrame = nextKeyFrame.startFrame;
                        }

                        //if this is a key frame 
                        let currentKeyFrame: AssetProps | undefined = ts.getFrame(currentFrame);
                        if (currentKeyFrame) {
                            currentKeyFrame.endFrame++;
                        }
                    }
                }

                //else push all the keyframes after the current frame by 1
                const sortedMap = new Map(sortedEntries);
                sortedMap.forEach((value: AssetProps, key: number) => {
                    if (key >= currentFrame) {
                        let assetProps: AssetProps | undefined = ts.getFrame(key);
                        if (assetProps) {
                            ts.deleteFrame(key);
                            ts.setKeyFrame(key + 1, assetProps.x, assetProps.y, assetProps.rotation, assetProps.scaleX, assetProps.scaleY, assetProps.alpha, assetProps.pivotX, assetProps.pivotY, assetProps.easing, -1, assetProps.skewX, assetProps.skewY);
                            ts.setEndFrame(key + 1, assetProps.endFrame + 1);
                        }
                    }
                });
                let prevKeyFrame: AssetProps | undefined = ts.getPrevKeyFrame(currentFrame - 1);
                if (prevKeyFrame) {
                    let nextKeyFrame: AssetProps | undefined = ts.getNextKeyFrame(currentFrame);
                    if (nextKeyFrame) {
                        if (prevKeyFrame.endFrame != nextKeyFrame.startFrame - 1) {
                            prevKeyFrame.endFrame = nextKeyFrame.startFrame - 1;
                        }
                    }
                }
                //this.tidyUpFrames();
            }
        }

        //UIUtils.copyFramesToAllInstances(sc as ContainerController);
        this.drawAssetOverlay();

    }

    addKeyFrame(currentFrame: number) {
        DebugUtils.log("addKeyFrame");
        let sc = this.sc;
        let pc: ContainerController | undefined = this.getParentController(sc);
        if (sc && pc) {
            let model = Model.getInstance();
            model.unsavedChanges = true;
            let ts: TimeLineAsset = TemplatesManager.getChildTimeline(pc.templateName, sc.getView()!.name!) as TimeLineAsset;
            let prevKeyFrame: AssetProps | undefined = ts.getPrevKeyFrame(currentFrame);
            UndoManager.addFunction({
                type: UndoTaskType.UNDO_TIMELINE_CHANGE,
                timestamp: Date.now(),
                data: { controller: sc, obj: ts.duplicateFramesObject() } as UndoTimelineChangeData
            });

            if (prevKeyFrame) {
                let view = sc.getView()!;
                ts.insertKeyFrame(currentFrame, {
                    x: view.x, y: view.y, rotation: view.rotation,
                    scaleX: view.scale.x, scaleY: view.scale.y, alpha: view.alpha,
                    pivotX: view.pivot.x, pivotY: view.pivot.y,
                    skewX: view.rotation - view.skew.x,  // skewX: matches setFrameProps formula
                    skewY: view.rotation + view.skew.y,  // skewY: matches setFrameProps formula
                });
                this.drawAssetOverlay();
            }

        }
    }
}