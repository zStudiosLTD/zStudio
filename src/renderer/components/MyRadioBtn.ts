import * as PIXI from "pixi.js";
import { StyleUtils } from "../utils/StyleUtils";
export class MyRadioBtn {
  public view: PIXI.Container = new PIXI.Container();
  private background: PIXI.Graphics | undefined;
  private indicator: PIXI.Graphics | undefined;
  private selected: boolean;
  private onChange?: (selected: boolean) => void;

  constructor({ x = 0, y = 0, selected = false, onChange }: {
    x?: number;
    y?: number;
    selected?: boolean;
    onChange?: (selected: boolean) => void;
  }) {
    this.selected = selected;
    this.onChange = onChange;
    this.view.position.set(x, y);
    this.view.interactive = true;
    this.view.pivot.set(0.5);

    this.createGraphics();
    this.view.on("pointerdown", this.toggle.bind(this));
    //create a mouseover effect
    this.view.on("pointerover", () => {
      this.background!.tint = StyleUtils.IconTintHover;
    });
    this.view.on("pointerout", () => {
      this.background!.tint = StyleUtils.DefaultColor;
    });
  }

  private createGraphics(): void {
    this.background = new PIXI.Graphics()
      .beginFill(StyleUtils.DefaultColor)
      .drawCircle(0, 0, 10)
      .endFill();

    this.indicator = new PIXI.Graphics();
    if (this.selected) {
      this.indicator.beginFill(StyleUtils.Black).drawCircle(0, 0, 5).endFill();
    }
    this.view.interactive = true;
    this.view.cursor = "pointer";
    this.view.addChild(this.background, this.indicator);
  }

  private toggle(): void {
    this.selected = !this.selected;
    this.indicator!.clear();
    if (this.selected) {
      this.indicator!.beginFill(StyleUtils.Black).drawCircle(0, 0, 5).endFill();
    }
    if (this.onChange) this.onChange(this.selected);
  }

  /** Set visual state without firing the onChange callback. */
  public setSelected(value: boolean): void {
    this.selected = value;
    this.indicator!.clear();
    if (this.selected) {
      this.indicator!.beginFill(StyleUtils.Black).drawCircle(0, 0, 5).endFill();
    }
  }
}