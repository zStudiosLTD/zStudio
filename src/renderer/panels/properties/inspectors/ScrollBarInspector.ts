

import * as PIXI from "pixi.js";
import { BaseInspector } from "../../BaseInspector";
import { BaseController } from "../../../entities/BaseController";
import { Model } from "../../../Model";
import { ContainerController } from "../../../entities/ContainerController";
import { ComponentSpacing, ComponentUtils } from "../../../utils/ComponenetUtils";
import { StyleUtils } from "../../../utils/StyleUtils";
import { HierarchyManager } from "../../../HierarchyManager";
import { AssetsMap } from "../../../utils/AssetsMap";
import { SelectionManager } from "../../../entities/SelectionManager";

export class ScrollBarInspector extends BaseInspector {


  checkRender(
    target: PIXI.Container<PIXI.DisplayObject> | null,
    y: number,
    inputCallback: Function,
    inputBlurCallback: Function
  ): number {
    let model: Model = Model.getInstance();
    let parent: PIXI.Container = HierarchyManager.getInstance().getTop();
    let controller: BaseController = AssetsMap.get(parent) as BaseController;
    if (controller instanceof ContainerController) {
      let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
      let c: ContainerController = controller as ContainerController;
      if (c.type === "scrollBar" && dragTargets.length === 0) {
        y = this.buildUI(y, parent, inputCallback, inputBlurCallback);
      }
    }
    return y;
  }

  buildUI(
    startY: number,
    target: PIXI.Container | null,
    inputCallback: Function,
    inputBlurCallback: Function
  ) {
    this.startY = startY;
    this.view.y = startY;
    let y = 0;
    this.target = target;
    this.view.name = "ScrollBarInspector";




    let model: Model = Model.getInstance();

    this.removeAllListenersRecursive(this.view);
    this.view.y = startY;
    this.view.visible = true;
    //if parent is a button we need to specify the convention for upState, downState, overState, and disabledState states

    let controller: BaseController = AssetsMap.get(target!) as BaseController;
    if (controller instanceof ContainerController) {
      let c: ContainerController = controller as ContainerController;
      if (c.type === "scrollBar") {
        ComponentUtils.createLabel(this.view, "ScrollBar Section", y, true);
        y += ComponentSpacing.LABEL_SPACE;


        let beed = target!.getChildByName("beed");
        let scrollBar = target!.getChildByName("scrollBar");
        let scrollContent = target!.getChildByName("scrollContent");


        let beedExists = beed !== null ? "found" : "--";
        let scrollBarExists = scrollBar !== null ? "found" : "--";
        let scrollContentExists = scrollContent !== null ? "found" : "--";

        let style = StyleUtils.style;
        style.fill = StyleUtils.ButtonColor;

        this.bindHoverHighlight(ComponentUtils.createStaticField(this.view, "beed:", y, beedExists, style), beed);
        y += ComponentSpacing.LABEL_SPACE;

        this.bindHoverHighlight(ComponentUtils.createStaticField(this.view, "scrollBar:", y, scrollBarExists, style), scrollBar);
        y += ComponentSpacing.LABEL_SPACE;

        this.bindHoverHighlight(ComponentUtils.createStaticField(this.view, "scrollContent:", y, scrollContentExists, style), scrollContent);
        y += ComponentSpacing.LABEL_SPACE;

      }
    }



    // Add button specific UI components here
    // For example, you might want to add properties like label, color, etc.

    return y + this.startY;
  }
}