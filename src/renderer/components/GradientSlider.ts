import * as PIXI from "pixi.js";
import { Container, FederatedPointerEvent, Graphics, Point } from "pixi.js";
import { MouseEvents } from "../Events";
import { Model } from "../Model";
import { ComponentUtils } from "../utils/ComponenetUtils";
import { AttachClickListener } from "../utils/ClickUtils";
import { StyleUtils } from "../utils/StyleUtils";
import { ColorChanger } from "../utils/ColorChanger";

interface DragEvent extends FederatedPointerEvent {
    global: Point;
}
export class GradientSlider {
    onClickBinded: any = this.onClick.bind(this);
    onDragBinded: any = this.onDrag.bind(this);
    onStartDragBinded: any = this.onDragStart.bind(this);
    onEndDragBinded: any = this.onDragEnd.bind(this);
    view: Container;
    handle1: Graphics;
    handle2: Graphics;
    slider: Graphics;
    sliderWidth: number;
    color1Callback: Function | null = null;
    percentageCallback: Function | null = null;
    color2Callback: Function | null = null;
    disabled: boolean = false;
    currentDrag: Graphics | null = null;
    private tf: PIXI.Text | null = null;
    rightColor: number;
    leftColor: number;
    constructor(sliderWidth: number, leftColor: number, rightColor: number, color1Callback: Function, color2Callback: Function) {
        let model = Model.getInstance();
        this.view = new Container();
        (this.view as any).customRemoveAllListeners = this.removeAllListeners.bind(this);
        this.color1Callback = color1Callback;
        this.color2Callback = color2Callback;
        this.sliderWidth = sliderWidth;
        this.rightColor = rightColor;
        this.leftColor = leftColor;


        this.slider = new Graphics();


        this.handle1 = new Graphics()
            .beginFill(leftColor)
            .lineStyle(1, StyleUtils.DefaultColor)
            .drawCircle(0, 0, 8)
            .endFill();
        this.handle1.y = this.slider.height / 2;
        this.handle1.x = 0;
        this.handle1.pivot.set(0.5, 0.5);
        this.handle1.eventMode = "static";
        this.handle1.cursor = "pointer";
        this.handle1
            .on(MouseEvents.POINTER_DOWN, this.onStartDragBinded)
            .on(MouseEvents.POINTER_UP, this.onEndDragBinded)
            .on(MouseEvents.POINTER_UP_OUTSIDE, this.onEndDragBinded);

        AttachClickListener(this.handle1, this.onClickBinded);

        this.handle2 = new Graphics()
            .beginFill(rightColor)
            .lineStyle(1, StyleUtils.DefaultColor) // Add white stroke with 1 pixel width
            .drawCircle(0, 0, 8)
            .endFill();
        this.handle2.y = this.slider.height / 2;
        this.handle2.x = this.sliderWidth;
        this.handle2.pivot.set(0.5, 0.5);
        this.handle2.eventMode = "static";
        this.handle2.cursor = "pointer";
        this.handle2
            .on(MouseEvents.POINTER_DOWN, this.onStartDragBinded)
            .on(MouseEvents.POINTER_UP, this.onEndDragBinded)
            .on(MouseEvents.POINTER_UP_OUTSIDE, this.onEndDragBinded);

        AttachClickListener(this.handle2, this.onClickBinded);



        this.view.addChild(this.slider);
        this.slider.addChild(this.createGradient());
        this.slider.addChild(this.handle2);
        this.slider.addChild(this.handle1);
    }

    createGradient(): PIXI.Sprite {
        const texture = ColorChanger.createGradientTexture(this.leftColor, this.rightColor, this.handle1.x / this.sliderWidth, this.handle2.x / this.sliderWidth, this.sliderWidth);

        texture.baseTexture.scaleMode = PIXI.SCALE_MODES.LINEAR;

        const gradient = new PIXI.Sprite(texture);
        gradient.name = "gradient";
        gradient.width = this.sliderWidth;
        gradient.height = 4;
        return gradient;
    }



    public setHandle1Position(t: number) {
        this.handle1.x = t * this.sliderWidth;
        if (this.percentageCallback) {
            this.percentageCallback(t);
            this.redrawGradientBG();
        }
    }

    public setHandle2Position(t: number) {
        this.handle2.x = t * this.sliderWidth;
        if (this.percentageCallback) {
            this.percentageCallback(t);
            this.redrawGradientBG();
        }
    }

    public setPercentageCallback(callback: Function) {
        this.percentageCallback = callback;
    }

    getHandle1tPercent(): number {
        return this.handle1.x / this.sliderWidth;
    }

    getHandle2tPercent(): number {
        return this.handle2.x / this.sliderWidth;
    }

    setLabel(tf: PIXI.Text) {
        this.tf = tf;
    }

    getLabel() {
        return this.tf;
    }

    removeAllListeners() {
        let model = Model.getInstance();

        if (this.handle1) this.handle1.removeAllListeners();
        if (this.handle2) this.handle2.removeAllListeners();
        if (this.slider) this.slider.removeAllListeners();
        model.stage!.removeEventListener("pointermove", this.onDragBinded);
        window.removeEventListener(MouseEvents.POINTER_UP, this.onEndDragBinded);
        ComponentUtils.colorPicker.hide();
    }

    onDragStart(e: FederatedPointerEvent) {
        if (this.disabled) {
            return;
        }
        let model = Model.getInstance();
        if (model.stage) {
            model.stage.eventMode = "static";
            model.stage.addEventListener("pointermove", this.onDragBinded);
        }
        this.currentDrag = e.currentTarget as Graphics;
        window.addEventListener(MouseEvents.POINTER_UP, this.onEndDragBinded);
    };

    // Stop dragging feedback once the handle is released.
    onDragEnd(e: any): void {
        if (this.disabled) {
            return;
        }
        let model = Model.getInstance();
        if (model.stage) {
            model.stage.eventMode = "auto";
            model.stage.removeEventListener("pointermove", this.onDragBinded);
        }
        this.currentDrag = null;
        window.removeEventListener(MouseEvents.POINTER_UP, this.onEndDragBinded);
    };

    // Update the handle's position & bunny's scale when the handle is moved.
    onDrag(e: DragEvent): void {
        if (this.disabled) {
            return;
        }
        const handle = this.currentDrag as Graphics;
        handle.x = this.slider.toLocal(e.global).x;

        if (handle === this.handle1) {
            if (handle.x < 0) {
                handle.x = 0;
            }
            if (handle.x > this.sliderWidth - (handle.width / 2)) {
                handle.x = this.sliderWidth - (handle.width / 2);
            }

            if (handle.x > this.handle2.x - (handle.width / 2)) {
                handle.x = this.handle2.x - (handle.width / 2);
            }
        }
        else if (handle === this.handle2) {
            if (handle.x > this.sliderWidth) {
                handle.x = this.sliderWidth;
            }
            if (handle.x < handle.width / 2) {
                handle.x = handle.width / 2;
            }

            if (handle.x < this.handle1.x + (handle.width / 2)) {
                handle.x = this.handle1.x + (handle.width / 2);
            }
        }

        let t = this.currentDrag!.x / this.sliderWidth;
        t = Math.max(0, Math.min(1, t));
        if (this.percentageCallback) {
            this.percentageCallback(t);
            this.redrawGradientBG();
        }
    };

    private redrawGradientBG() {
        const gradient = this.slider.getChildByName("gradient") as PIXI.Sprite;
        this.slider.removeChild(gradient);
        gradient.destroy({ texture: true, baseTexture: true });
        this.slider.addChildAt(this.createGradient(), 0);
        this.slider.addChild(this.handle2);
        this.slider.addChild(this.handle1);
    }

    onClick(e: DragEvent): void {
        let model = Model.getInstance();
        const handle = e.currentTarget as Graphics;

        let color = "#" + (handle === this.handle1 ? this.leftColor : this.rightColor).toString(16).padStart(6, '0');

        ComponentUtils.colorPicker.show(model.mouseX, model.mouseY, (color: string) => {
            if (handle.destroyed) return;
            let c = parseInt(color.replace("#", ""), 16);
            handle.clear(); // Remove previous drawing
            handle.lineStyle(1, StyleUtils.DefaultColor)
            handle.beginFill(c); // Set new color
            handle.drawCircle(0, 0, 8)
            handle.endFill();

            if (handle === this.handle1) {
                if (this.color1Callback) {
                    this.leftColor = c;
                    this.color1Callback(c);
                }
            } else if (handle === this.handle2) {
                if (this.color2Callback) {
                    this.rightColor = c;
                    this.color2Callback(c);
                }
            }

            this.redrawGradientBG();

            //DebugUtils.log("color " + color, c);
            //callback(c);
            //txt.style.fill = c;
        }, color as any);
    }


}
