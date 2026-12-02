import { ContainerController } from "../../entities/ContainerController";
import { AssetProps, TimeLineAsset } from "../../TimelineAsset";
import { TemplatesManager } from "../../utils/TemplatesManager";
import { AssetsMap } from "../../utils/AssetsMap";
import * as PIXI from "pixi.js";

export interface SelectedKeyframe {
    controller: ContainerController;
    frameNumber: number;
    assetProps: AssetProps;
}

export interface ClipboardEntry {
    layerName: string;
    relativeStart: number;
    relativeEnd: number;
    x: number; y: number; rotation: number;
    scaleX: number; scaleY: number; alpha: number;
    pivotX: number; pivotY: number;
    skewX: number; skewY: number;
    easing: string;
}

export class TimelineSelectionManager {
    private static instance: TimelineSelectionManager;
    private selectedKeyframes: SelectedKeyframe[] = [];
    private clipboard: ClipboardEntry[] = [];

    public static selectionModeActive: boolean = false;

    private constructor() {}

    public static getInstance(): TimelineSelectionManager {
        if (!TimelineSelectionManager.instance) {
            TimelineSelectionManager.instance = new TimelineSelectionManager();
        }
        return TimelineSelectionManager.instance;
    }

    /**
     * Add a keyframe to the selection
     */
    public addKeyframe(controller: ContainerController, frameNumber: number, assetProps: AssetProps): void {
        // Check if already selected
        const exists = this.selectedKeyframes.some(
            kf => kf.controller === controller && kf.frameNumber === frameNumber
        );
        if (!exists) {
            this.selectedKeyframes.push({ controller, frameNumber, assetProps });
        }
    }

    /**
     * Remove a keyframe from the selection
     */
    public removeKeyframe(controller: ContainerController, frameNumber: number): void {
        this.selectedKeyframes = this.selectedKeyframes.filter(
            kf => !(kf.controller === controller && kf.frameNumber === frameNumber)
        );
    }

    /**
     * Clear all selected keyframes
     */
    public clearSelection(): void {
        this.selectedKeyframes = [];
    }

    /**
     * Get all selected keyframes
     */
    public getSelectedKeyframes(): SelectedKeyframe[] {
        return [...this.selectedKeyframes];
    }

    /**
     * Check if a keyframe is selected
     */
    public isKeyframeSelected(controller: ContainerController, frameNumber: number): boolean {
        return this.selectedKeyframes.some(
            kf => kf.controller === controller && kf.frameNumber === frameNumber
        );
    }

    /**
     * Get the number of selected keyframes
     */
    public getSelectionCount(): number {
        return this.selectedKeyframes.length;
    }

    /**
     * Set easing for all selected keyframes
     */
    public setEasingForSelection(easing: string): void {
        this.selectedKeyframes.forEach(kf => {
            if (!kf.controller.getView() || !kf.controller.getView()!.parent) return;
            
            const parent = kf.controller.getView()!.parent as PIXI.Container;
            const parentController = AssetsMap.get(parent) as ContainerController;
            if (!parentController) return;
            
            const ts: TimeLineAsset | undefined = TemplatesManager.getChildTimeline(
                parentController.templateName,
                kf.controller.getView()!.name!
            );
            if (ts) {
                ts.setEasing(kf.frameNumber, easing);
            }
        });
    }

    /**
     * Delete all selected keyframes
     */
    public deleteSelectedKeyframes(): void {
        this.selectedKeyframes.forEach(kf => {
            if (!kf.controller.getView() || !kf.controller.getView()!.parent) return;
            
            const parent = kf.controller.getView()!.parent as PIXI.Container;
            const parentController = AssetsMap.get(parent) as ContainerController;
            if (!parentController) return;
            
            const ts: TimeLineAsset | undefined = TemplatesManager.getChildTimeline(
                parentController.templateName,
                kf.controller.getView()!.name!
            );
            if (ts) {
                ts.deleteFrame(kf.frameNumber);
            }
        });
        this.clearSelection();
    }

    public copySelection(): boolean {
        if (this.selectedKeyframes.length === 0) return false;
        const minFrame = Math.min(...this.selectedKeyframes.map((kf) => kf.frameNumber));
        this.clipboard = this.selectedKeyframes.map((kf) => ({
            layerName: kf.controller.getView()!.name!,
            relativeStart: kf.frameNumber - minFrame,
            relativeEnd: kf.assetProps.endFrame - minFrame,
            x: kf.assetProps.x,
            y: kf.assetProps.y,
            rotation: kf.assetProps.rotation,
            scaleX: kf.assetProps.scaleX,
            scaleY: kf.assetProps.scaleY,
            alpha: kf.assetProps.alpha,
            pivotX: kf.assetProps.pivotX,
            pivotY: kf.assetProps.pivotY,
            skewX: kf.assetProps.skewX,
            skewY: kf.assetProps.skewY,
            easing: kf.assetProps.easing,
        }));
        return true;
    }

    public getClipboard(): ClipboardEntry[] {
        return this.clipboard;
    }

    public clearClipboard(): void {
        this.clipboard = [];
    }

    /**
     * Get unique controllers in the selection
     */
    public getSelectedControllers(): ContainerController[] {
        const controllers = new Set<ContainerController>();
        this.selectedKeyframes.forEach(kf => controllers.add(kf.controller));
        return Array.from(controllers);
    }
}
