import * as PIXI from "pixi.js";
import { Updatables } from "../utils/Updatables";
import { Model } from "../Model";
import { ToolTipOptions } from "./ToolTip";
import { Ease, Tween } from "../utils/Tween";
import { StyleUtils } from "../utils/StyleUtils";


export class FloatingToolTip {
    private static container = new PIXI.Container();
    private static label: PIXI.Text;
    private static bg: PIXI.Graphics;
    private static options: ToolTipOptions;
    protected static tween: Tween;

    public static defaultOptions: ToolTipOptions = {
        padding: 8,
        radius: 12,
        backgroundColor: StyleUtils.ToolTipColor,
        textColor: StyleUtils.DefaultColor,
        fontSize: 20,
        maxWidth: 400
    };

    static createTooltip(key: string, options = FloatingToolTip.defaultOptions, replaceWords: { [key: string]: string } = {}) {
        if (!Model.helpData) {
            return;
        }
        let text = Model.helpData[key];
        if (!text) {
            return;
        }
        for (const word in replaceWords) {
            text = text.replace(`{${word}}`, replaceWords[word]);
        }
        // Default styles
        if (!this.bg) {
            this.options = options;
            const { padding, radius, backgroundColor, textColor, fontSize, maxWidth } = this.options;

            // Text
            const style = new PIXI.TextStyle({
                fontSize,
                fill: textColor,
                wordWrap: true,
                wordWrapWidth: maxWidth,
                align: "center"
            });
            this.label = new PIXI.Text(text, style);
            this.container.addChild(this.label);

            // Background bubble
            this.bg = new PIXI.Graphics();
            this.container.addChildAt(this.bg, 0);

            // Position text inside
            this.label.x = padding;
            this.label.y = padding;

            // Draw background around text

            this.drawBackground();
        }
        else {
            this.updateText(text);
        }
        let model = Model.getInstance();
        model.stage!.addChild(this.container);
        let midScreenPos = model.stage!.toLocal(new PIXI.Point(model.view!.width / 2, model.view!.height / 4), model.stage);
        this.container.scale.x = 1;
        this.container.scale.y = 1;
        this.container.pivot.x = this.container.width / 2;
        this.container.pivot.y = this.container.height / 2;
        this.container.updateTransform();
        this.container.x = midScreenPos.x;
        this.container.y = midScreenPos.y;
        this.container.alpha = 1;
        if (this.tween) {
            this.tween.kill();
        }
        this.container.scale.x = 0;
        this.container.scale.y = 0;
        setTimeout(() => {
            this.tween = Tween.to(this.container.scale, { x: 1, y: 1 }, {
                duration: 0.2,
                ease: Ease.bounceOut,
                onComplete: () => {
                    this.tween = Tween.to(this.container, { alpha: 0 }, {
                        delay: 2,
                        duration: 2,
                        ease: Ease.sineOut,
                        onComplete: () => {
                            model.stage!.removeChild(this.container);
                            this.container.alpha = 1;
                        }
                    });
                }
            });
        }, 0);

    }


    static updateText(newText: string) {
        this.label.text = newText;
        this.drawBackground();
    };

    private static drawBackground() {
        const w = this.label.width + this.options.padding * 2;
        const h = this.label.height + this.options.padding * 2;
        this.bg.clear();
        this.bg.beginFill(this.options.backgroundColor, 0.85);
        this.bg.drawRoundedRect(0, 0, w, h, this.options.radius);
        this.bg.endFill();
    };

    public static getView(): PIXI.Container {
        return this.container;
    }
}