import TextInput from "../components/text-input";
import * as PIXI from "pixi.js";
import { DebugUtils } from "../../DebugUtils";

export class FileDragManager {
    private static instance: FileDragManager;

    private dragTargets: Map<TextInput | PIXI.DisplayObject, (files: FileList) => void> = new Map();

    public static getInstance(): FileDragManager {
        if (!FileDragManager.instance) {
            FileDragManager.instance = new FileDragManager();
        }
        return FileDragManager.instance;
    }

    public addTarget(inputElement: TextInput | PIXI.DisplayObject, callback: (files: FileList) => void): void {
        this.dragTargets.set(inputElement, callback);
        (inputElement as any).removeAllListeners = () => {
            this.dragTargets.delete(inputElement);
        };
    }

    public passToDragTargets(x: number, y: number, files: FileList): void {
        this.dragTargets.forEach((_, inputElement) => {
            if (inputElement.destroyed) {
                this.dragTargets.delete(inputElement);
                return;
            }
            const bounds = inputElement.getBounds();
            if (x >= bounds.x && x <= bounds.x + bounds.width &&
                y >= bounds.y && y <= bounds.y + bounds.height) {
                // Simulate a drag-over effect or handle the drop event
                // For example, you could highlight the input or prepare it for file drop
                DebugUtils.log("Drag over detected on TextInput at:", bounds);
                const callback = this.dragTargets.get(inputElement);
                if (callback) {
                    callback(files);
                }
            }
        });
    }
}