import { BaseController } from "../entities/BaseController";
import * as PIXI from "pixi.js";
import { BoneController } from "../entities/BoneController";

export class BonesMap {
    private static bonesMap = new Map<PIXI.Container, BoneController>();

    public static set(container: PIXI.Container, controller: BoneController) {
        if (!container) {
            return;
        }
        if (container && container.destroyed) {
            return;
        }
        this.bonesMap.set(container, controller);
    }

    public static get(container: PIXI.Container): BoneController | undefined {
        if (!container) {
            return undefined;
        }
        if (container && container.destroyed) {
            return undefined;
        }
        return this.bonesMap.get(container);
    }

    public static delete(container: PIXI.Container) {
        if (!container) {
            return;
        }
        if (container && container.destroyed) {
            return;
        }
        this.bonesMap.delete(container);
    }

    public static clear() {
        this.bonesMap.clear();
    }

    public static has(container: PIXI.Container): boolean {
        if (!container) {
            return false;
        }
        if (container && container.destroyed) {
            return false;
        }
        return this.bonesMap.has(container);
    }

    public static getMap(): Map<PIXI.Container, BoneController> {
        return this.bonesMap;
    }
}