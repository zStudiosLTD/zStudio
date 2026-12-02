import * as PIXI from "pixi.js";
import { ContainerController } from "../entities/ContainerController";
import { MouseEvents } from "../Events";
import { GlobalEventDispatcher } from "../GlobalEventDispatcher";
import { HierarchyManager } from "../HierarchyManager";
import { EventDispatcher } from "../EventDispatcher";
import { Model } from "../Model";
import { StyleType, StyleUtils } from "../utils/StyleUtils";
import { BaseController } from "../entities/BaseController";
import { AssetsMap } from "../utils/AssetsMap";
import { NextFrameUtil } from "../utils/NextFrameUtil";
import { SelectionManager } from "../entities/SelectionManager";
import { SpineController } from "../entities/SpineController";

export class PathPanel extends EventDispatcher {

  public view: PIXI.Container = new PIXI.Container();
  private arr: Array<PIXI.Text> = [];
  static lastClickTime = 0;
  private bg: PIXI.Graphics = new PIXI.Graphics();
  private rendering: boolean = false;

  constructor() {
    super();
    this.render();
    this.resize();
    Model.getInstance().stage!.addChild(this.view);
    this.view.name = "PathPanel";
    this.view.addChildAt(this.bg, 0);
  }

  public resize() {
    this.bg.clear();
    this.bg.beginFill(StyleUtils.PanelBGColor);
    this.bg.drawRect(0, 0, Model.getInstance().view!.width, 30); // x, y, width, height
    this.bg.endFill();
  }

  private isInsideSpine(asset: PIXI.Container): boolean {
    let current = asset.parent;
    while (current) {
      if (SpineController.isSpine(current)) {
        return true;
      }
      current = current.parent;
    }
    return false;
  }




  public render() {

    if (this.rendering) {
      return;
      NextFrameUtil.scheduleActionForNextFrame("renderingPath", () => {
        this.rendering = false;
        this.render();
      });
      return;
    }
    this.rendering = true;
    // Properly dispose of all previous labels before redraw
    for (let i = 0; i < this.arr.length; i++) {
      const label = this.arr[i];
      this.view.removeChild(label);
      if (label instanceof PIXI.Text) {
        label.destroy();
      } else if (typeof (label as any).destroy === 'function') {
        (label as any).destroy();
      }
    }
    this.arr = [];
    let _x = 5;
    let hierarchy = HierarchyManager.getInstance().getHierarchy();
    for (let i = 0; i < hierarchy.length; i++) {
      let currAsset = hierarchy[i];
      let controller: BaseController | undefined = AssetsMap.get(
        currAsset
      );
      let styleType: StyleType;
      let style: PIXI.TextStyle;
      if (!controller) {
        if (this.isInsideSpine(currAsset)) {
          // For assets inside spine slots, use default style and don't splice hierarchy
          styleType = "asset";
          style = StyleUtils.getStyle(styleType);
        } else {
          //this only happens when we delete an asset that we are in its hierarchy
          HierarchyManager.getInstance().removeAssetAndRedoHierarchy(currAsset);
          this.rendering = false;
          GlobalEventDispatcher.getInstance().dispatchEvent("DRILL_DOWN");

          continue;
        }
      } else {
        styleType = controller!.getStyleType();
        style = StyleUtils.getStyle(styleType);
      }

      let label = new PIXI.Text(
        (hierarchy[i].name || "") + " | ",
        { ...style, wordWrap: false, breakWords: false }
      );
      label.style = { ...label.style, wordWrap: false, breakWords: false };
      label.resolution = 2; // for sharper text if needed


      this.view.addChild(label);
      label.x = _x;
      label.y = 5;

      _x += label.width + 5;

      this.arr.push(label);

      label.eventMode = "dynamic";
      label.on(MouseEvents.POINTER_OVER, (e: any) => {
        let target = e.target;
        let model = Model.getInstance();
        //model.mouseOverPanel = true;
        if (target instanceof PIXI.Text) {
          target.style.fill = StyleUtils.AnchorColor; // Change color on hover
        }
      });
      label.on(MouseEvents.POINTER_OUT, (e: any) => {
        let target = e.target;
        let model = Model.getInstance();
        model.mouseOverPanel = null;
        if (target instanceof PIXI.Text) {
          target.style.fill = style.fill; // Reset to original color
        }
      });
      label.on(MouseEvents.POINTER_DOWN, (e: any) => {
        let target = e.target;
        let model = Model.getInstance();
        //model.mouseOverPanel = this;
        const currentTime = Date.now();
        if (currentTime - PathPanel.lastClickTime < model.doubleClickThreshold) {
          ////DebugUtils.log("Sprite was double-clicked!");
          SelectionManager.getInstance().clearDragTargets();
          SelectionManager.clearSelection();
          let model = Model.getInstance();
          model.releaseInputFocus();
          model.dragTargetPanel = null;
          let index: number = this.arr.indexOf(target);
          let hierarchy: PIXI.Container[] = HierarchyManager.getInstance().getHierarchy();
          //reset props to zero before leaving this node in the hierarchy
          //TimelinePanel.resetToFrameZero();
          GlobalEventDispatcher.getInstance().dispatchEvent("RESET_TO_FRAME_ZERO");
          while (hierarchy.length > index + 1) {
            HierarchyManager.getInstance().popTop();
          }
          this.render();
          GlobalEventDispatcher.getInstance().dispatchEvent("DRILL_DOWN");
        }


        PathPanel.lastClickTime = currentTime;
      });
    }
    this.rendering = false;
  }

}
