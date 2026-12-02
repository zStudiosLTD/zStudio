import "../../test-utils/load-renderer";
import * as PIXI from "pixi.js";
import { GraphicsController } from "../entities/GraphicsController";
import { BaseInspector } from "./BaseInspector";

class HoverTestInspector extends BaseInspector {
    bind(text: PIXI.Text, target: PIXI.DisplayObject): void {
        this.bindHoverHighlight([text], target);
    }
}

describe("BaseInspector child hover highlighting", () => {
    afterEach(() => {
        GraphicsController.hoverHighlightTarget = null;
    });

    it("highlights the named child on hover without adding selection behavior", () => {
        const inspector = new HoverTestInspector();
        const label = new PIXI.Text("track:");
        const target = new PIXI.Container();
        inspector.bind(label, target);

        label.emit("pointerover" as any);
        expect(GraphicsController.hoverHighlightTarget).toBe(target);

        label.emit("pointerdown" as any);
        expect(GraphicsController.hoverHighlightTarget).toBe(target);

        label.emit("pointerout" as any);
        expect(GraphicsController.hoverHighlightTarget).toBeNull();
    });

    it("clears the highlight when the inspector is hidden", () => {
        const inspector = new HoverTestInspector();
        const label = new PIXI.Text("track:");
        const target = new PIXI.Container();
        inspector.bind(label, target);
        label.emit("pointerover" as any);

        inspector.clearHoverHighlight();

        expect(GraphicsController.hoverHighlightTarget).toBeNull();
    });
});
