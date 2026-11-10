import { BaseController } from "../entities/BaseController";
import * as PIXI from "pixi.js";

export class AssetsMap {
    private static assetsMap = new Map<PIXI.Container, BaseController>();

    public static set(container: PIXI.Container, controller: BaseController) {
        if (!container) {
            return;
        }
        if (container && container.destroyed) {
            return;
        }
        this.assetsMap.set(container, controller);
    }

    public static get(container: PIXI.Container): BaseController | undefined {
        if (!container) {
            return undefined;
        }
        if (container && container.destroyed) {
            return undefined;
        }
        return this.assetsMap.get(container);
    }

    public static delete(container: PIXI.Container) {
        if (!container) {
            return;
        }
        if (container && container.destroyed) {
            return;
        }
        this.assetsMap.delete(container);
    }

    public static clear() {
        this.assetsMap.clear();
    }

    public static has(container: PIXI.Container): boolean {
        if (!container) {
            return false;
        }
        if (container && container.destroyed) {
            return false;
        }
        return this.assetsMap.has(container);
    }

    public static getMap(): Map<PIXI.Container, BaseController> {
        return this.assetsMap;
    }
}