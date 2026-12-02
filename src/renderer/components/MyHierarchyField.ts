import * as PIXI from "pixi.js";
import { EventDispatcher } from "../EventDispatcher";
import { MouseEvents } from "../Events";
import { ComponentUtils } from "./../utils/ComponenetUtils";
import { UIUtils } from "./../utils/UIUtils";
import { StyleUtils } from "../utils/StyleUtils";

export class MyHierarchyField extends EventDispatcher {
  label: PIXI.Text | null = null;
  plusButton: PIXI.Graphics | null = null;
  minusButton: PIXI.Graphics | null = null;
  children: MyHierarchyField[] = [];

  constructor(
    open: boolean,
    container: PIXI.Container,
    asset: PIXI.Container,
    style: PIXI.TextStyle,
    textParent: PIXI.Text | null,
    x: number,
    y: number,
    btnCallback: Function,
    txtCallback: Function
  ) {
    super();
    this.label = ComponentUtils.createLabel(container, asset.name!, y);
    this.label.style = style;
    this.label.x = x + 20;
    (this.label as any).connectedAsset = asset;
    this.label.interactive = true;
    this.label.eventMode = "dynamic";
    this.label.on(MouseEvents.POINTER_DOWN, txtCallback as any);

    if (open) {
      this.minusButton = ComponentUtils.drawMinus();
      container.addChild(this.minusButton);
      this.minusButton.x = x;
      this.minusButton.y = y;
      this.minusButton.pivot.set(0.5, 0.5);
      this.minusButton.scale.set(0.5, 0.5);
      this.minusButton.interactive = true;
      this.minusButton.on(MouseEvents.POINTER_DOWN, btnCallback as any);
    } else {
      this.plusButton = ComponentUtils.drawPlus();
      container.addChild(this.plusButton);
      this.plusButton.x = x;
      this.plusButton.y = y;
      this.plusButton.pivot.set(0.5, 0.5);
      this.plusButton.scale.set(0.5, 0.5);
      this.plusButton.interactive = true;
      this.plusButton.on(MouseEvents.POINTER_DOWN, btnCallback as any);
    }

    if (textParent) {
      let line: PIXI.Graphics = new PIXI.Graphics();
      line.lineStyle(1, StyleUtils.Black, 1);
      line.moveTo(textParent.x - 5, textParent.y);
      line.lineTo(textParent.x - 5, this.label.y + this.label.height / 2);
      line.lineTo(this.label.x - 5, this.label.y + this.label.height / 2);
      container.addChild(line);
    }

    y++;
    if (open) {
      if (asset.children.length > 0) {
        for (let i = asset.children.length - 1; i >= 0; i--) {
          let child: PIXI.Container = asset.children[i] as PIXI.Container;
          if (child instanceof PIXI.Graphics) {
            continue;
          }
          /*
          open: boolean,
          container: PIXI.Container,
          asset: PIXI.Container,
          style: PIXI.TextStyle,
          textParent: PIXI.Text | null,
          x: number,
          y: number,
          btnCallback: Function,
          txtCallback: Function
          */
          this.children.push(new MyHierarchyField(open, container, child, style, this.label, x + 10, 10 + y * 20, btnCallback, txtCallback));
        }
      }
    }
  }
}
