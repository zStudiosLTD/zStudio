import * as PIXI from "pixi.js";
import { Updatables } from "../utils/Updatables";
import { Model } from "../Model";
import { StyleUtils } from "../utils/StyleUtils";

export interface ToolTipOptions {
    padding: number;
    radius: number;
    backgroundColor: number;
    textColor: number;
    fontSize: number;
    maxWidth: number;
}

export class ToolTip {
    private static container = new PIXI.Container();
    private static label: PIXI.Text;
    private static bg: PIXI.Graphics;
    private static options: ToolTipOptions;
    public static hoveringOverTarget: PIXI.DisplayObject | null = null;
    public static wheelListenerAdded: boolean = false;


    static createTooltip(key: string, options = { padding: 8, radius: 12, backgroundColor: StyleUtils.ToolTipColor, textColor: StyleUtils.DefaultColor, fontSize: 14, maxWidth: 200 }) {
        if (!Model.helpData) {
            return;
        }
        let text = Model.helpData[key];
        if (!text) {
            return;
        }
        // Default styles
        if (!ToolTip.bg) {
            ToolTip.options = options;
            const { padding, radius, backgroundColor, textColor, fontSize, maxWidth } = ToolTip.options;

            // Text
            const style = new PIXI.TextStyle({
                fontSize,
                fill: textColor,
                wordWrap: true,
                wordWrapWidth: maxWidth,
                align: "center"
            });
            ToolTip.label = new PIXI.Text(text, style);
            ToolTip.container.addChild(ToolTip.label);

            // Background bubble
            ToolTip.bg = new PIXI.Graphics();
            ToolTip.container.addChildAt(ToolTip.bg, 0);

            // Position text inside
            ToolTip.label.x = padding;
            ToolTip.label.y = padding;

            // Draw background around text

            ToolTip.drawBackground();

            let model = Model.getInstance();
            let obj = {
                update: () => {
                    if (ToolTip.hoveringOverTarget && !ToolTip.hoveringOverTarget.destroyed && ToolTip.isTargetStillHovered(ToolTip.hoveringOverTarget)) {
                        ToolTip.container.visible = true;
                        ToolTip.container.x = model.mouseX - ToolTip.container.width / 2;
                        ToolTip.container.y = model.mouseY - ToolTip.container.height - 30;
                        if (ToolTip.container.y < 0) {
                            ToolTip.container.y = 0;
                            ToolTip.container.x = model.mouseX - ToolTip.container.width - 30;

                            if (ToolTip.container.x < 0) {
                                ToolTip.container.x = model.mouseX + 30;
                            }
                        }
                    } else {
                        ToolTip.hoveringOverTarget = null;
                        ToolTip.container.visible = false;
                    }
                }
            }

            Updatables.addUpdateAble(obj);
        }
        else {
            ToolTip.updateText(text);
        }
        return ToolTip.container;
    }




    // Guards against missed pointerout events (e.g. target hidden/removed or overlapped
    // while still "hovered") which otherwise leave a stale tooltip stuck on screen.
    private static isTargetStillHovered(target: PIXI.DisplayObject): boolean {
        if (!target.worldVisible) {
            return false;
        }
        let model = Model.getInstance();
        const bounds = target.getBounds();
        return bounds.contains(model.mouseX, model.mouseY);
    }

    static updateText(newText: string) {
        ToolTip.label.text = newText;
        ToolTip.drawBackground();
    };

    private static drawBackground() {
        const w = ToolTip.label.width + ToolTip.options.padding * 2;
        const h = ToolTip.label.height + ToolTip.options.padding * 2;
        ToolTip.bg.clear();
        ToolTip.bg.beginFill(ToolTip.options.backgroundColor, 0.85);
        ToolTip.bg.drawRoundedRect(0, 0, w, h, ToolTip.options.radius);
        ToolTip.bg.endFill();
    };

    public static getView(): PIXI.Container {
        return ToolTip.container;
    }
}