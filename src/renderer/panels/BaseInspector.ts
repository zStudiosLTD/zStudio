import * as PIXI from "pixi.js";
import { EventDispatcher } from "../EventDispatcher";
import TextInput from "../components/text-input";
import { UIUtils } from "../utils/UIUtils";
import { GraphicsController } from "../entities/GraphicsController";

export class BaseInspector extends EventDispatcher {
    view: PIXI.Container = new PIXI.Container();
    target: PIXI.Container | null = null;
    protected startY: number = 0;
    private hoverHighlightedTarget: PIXI.DisplayObject | null = null;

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
        this.clearHoverHighlight();
        UIUtils.removeAllListenersRecursive(container);
    }

    protected bindHoverHighlight(texts: PIXI.Text[], target: PIXI.DisplayObject | null): void {
        if (!target || target.destroyed) return;
        for (const text of texts) {
            text.eventMode = "static";
            text.on("pointerover", () => {
                this.hoverHighlightedTarget = target;
                GraphicsController.hoverHighlightTarget = target;
            });
            text.on("pointerout", () => {
                if (this.hoverHighlightedTarget !== target) return;
                this.clearHoverHighlight();
            });
        }
    }

    clearHoverHighlight(): void {
        if (this.hoverHighlightedTarget && GraphicsController.hoverHighlightTarget === this.hoverHighlightedTarget) {
            GraphicsController.hoverHighlightTarget = null;
        }
        this.hoverHighlightedTarget = null;
    }
}
