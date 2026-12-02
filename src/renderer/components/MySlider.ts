import * as PIXI from "pixi.js";
import { Container, FederatedPointerEvent, Graphics, Point } from "pixi.js";
import { MouseEvents } from "../Events";
import { Model } from "../Model";
import { StyleUtils } from "../utils/StyleUtils";

interface DragEvent extends FederatedPointerEvent {
  global: Point;
}
export class MySlider {

  onStartDragBinded: any = this.onDragStart.bind(this);
  onEndDragBinded: any = this.onDragEnd.bind(this);
  onDragBinded: any = this.onDrag.bind(this);

  view: Container;
  handle: Graphics;
  slider: Graphics;
  sliderWidth: number;
  startCallback: Function | null = null;
  updateCallback: Function | null = null;
  endCallback: Function | null = null;
  disabled: boolean = false;
  private tf: PIXI.Text | null = null;
  constructor(sliderWidth: number, startCallback: Function, endCallback: Function) {
    let model = Model.getInstance();
    this.view = new Container();
    this.endCallback = endCallback;




    this.slider = new Graphics()
      .beginFill(StyleUtils.DefaultColor)
      .drawRect(0, 0, sliderWidth, 4)
      .endFill();
    this.handle = new Graphics()
      .beginFill(StyleUtils.Black)
      .drawCircle(0, 0, 8)
      .endFill();
    this.handle.y = this.slider.height / 2;
    this.handle.x = sliderWidth / 2;
    this.handle.pivot.set(0.5, 0.5);
    this.handle.eventMode = "static";
    this.handle.cursor = "pointer";
    this.handle
      .on(MouseEvents.POINTER_DOWN, this.onStartDragBinded)
      .on(MouseEvents.POINTER_UP, this.onEndDragBinded)
      .on(MouseEvents.POINTER_UP_OUTSIDE, this.onEndDragBinded);
    this.slider.addChild(this.handle);
    this.view.addChild(this.slider);
    this.startCallback = startCallback;
    this.sliderWidth = sliderWidth;
  }

  public setHandlePosition(t: number) {
    this.handle.x = t * this.sliderWidth;
    if (this.updateCallback) {
      //this.updateCallback(t);
    }
  }

  public setCallback(callback: Function) {
    this.updateCallback = callback;
  }

  getCurrentPercent(): number {
    return this.handle.x / this.sliderWidth;
  }

  setLabel(tf: PIXI.Text) {
    this.tf = tf;
  }

  getLabel() {
    return this.tf;
  }

  removeAllListeners() {
    let model = Model.getInstance();

    if (this.handle) this.handle.removeAllListeners();
    if (this.slider) this.slider.removeAllListeners();
    model.stage!.removeEventListener("pointermove", this.onDragBinded);
    window.removeEventListener(MouseEvents.POINTER_UP, this.onEndDragBinded);
  }

  onDragStart() {
    let model = Model.getInstance();
    if (this.disabled) {
      return;
    }
    if (this.startCallback) {
      this.startCallback();
    }
    if (model.stage) {
      model.stage.eventMode = "static";
      model.stage.addEventListener("pointermove", this.onDragBinded);
    }
    window.addEventListener(MouseEvents.POINTER_UP, this.onEndDragBinded);
  };


  // Stop dragging feedback once the handle is released.
  onDragEnd(e: any): void {
    let model = Model.getInstance();
    if (this.disabled) {
      return;
    }
    if (this.endCallback) {
      const t = this.handle.x / this.sliderWidth;
      this.endCallback(t);
    }
    if (model.stage) {
      model.stage.eventMode = "auto";
      model.stage.removeEventListener("pointermove", this.onDragBinded);
    }
    window.removeEventListener(MouseEvents.POINTER_UP, this.onEndDragBinded);
  };

  // Update the handle's position & bunny's scale when the handle is moved.


  onDrag(e: DragEvent): void {
    if (this.disabled) {
      return;
    }
    const halfHandleWidth = this.handle.width / 2;
    this.handle.x = this.slider.toLocal(e.global).x;
    if (this.handle.x < 0) {
      this.handle.x = 0;
    }
    if (this.handle.x > this.sliderWidth) {
      this.handle.x = this.sliderWidth;
    }

    const t = this.handle.x / this.sliderWidth;
    if (this.updateCallback) {
      this.updateCallback(t);
    }
  };


}
