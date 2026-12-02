import * as PIXI from "pixi.js";
import { StyleUtils } from "../utils/StyleUtils";

export class SectionButton {
  public view: PIXI.Container = new PIXI.Container();
  private shape: PIXI.Graphics;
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
    this.view.pivot.set(0.5);
    this.view.interactive = true;
    this.view.cursor = "pointer";

    this.shape = new PIXI.Graphics();
    this.view.addChild(this.shape);
    this.draw();

    this.view.on("pointerdown", this.toggle.bind(this));
    this.view.on("pointerover", () => { this.shape.tint = StyleUtils.IconTintHover; });
    this.view.on("pointerout",  () => { this.shape.tint = 0xffffff; });
  }

  private draw(): void {
    this.shape.clear();
    this.shape.beginFill(StyleUtils.DefaultColor);
    if (this.selected) {
      // Triangle pointing down
      this.shape.drawPolygon([-8, -4,  8, -4,  0, 8]);
    } else {
      // Triangle pointing right
      this.shape.drawPolygon([-4, -8,  8, 0,  -4, 8]);
    }
    this.shape.endFill();
  }

  private toggle(): void {
    this.selected = !this.selected;
    this.draw();
    if (this.onChange) this.onChange(this.selected);
  }

  public setSelected(value: boolean): void {
    this.selected = value;
    this.draw();
  }
}
