import * as PIXI from "pixi.js";
import { EventDispatcher } from "../EventDispatcher";
import TextInput from "../components/text-input";
import { UIUtils } from "../utils/UIUtils";

export class BaseInspector extends EventDispatcher {
    view: PIXI.Container = new PIXI.Container();
    target: PIXI.Container | null = null;
    protected startY: number = 0;

    constructor() {
        super();

    }

    async init(): Promise<void> {
        await this.loadAssets();
    }

    async loadAssets(): Promise<void> {
        return;
    }

    checkRender(
        target: PIXI.Container<PIXI.DisplayObject> | null,
        y: number,
        inputCallback: Function,
        inputBlurCallback: Function
    ): number {

        return y;
    }

    buildUI(
        startY: number,
        target: PIXI.Container | null,
        inputCallback: Function,
        inputBlurCallback: Function
    ): number {
        return startY;
    }


    removeAllListenersRecursive(container: PIXI.Container): void {
        UIUtils.removeAllListenersRecursive(container);
    }
}
