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

export class ButtonInspector extends BaseInspector {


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
      if (c.type === "btn" && dragTargets.length === 0) {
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
    this.view.name = "ButtonInspector";


    let model: Model = Model.getInstance();

    this.removeAllListenersRecursive(this.view);
    this.view.y = startY;
    this.view.visible = true;
    //if parent is a button we need to specify the convention for upState, downState, overState, and disabledState states


    let controller: BaseController = AssetsMap.get(target!) as BaseController;
    if (controller instanceof ContainerController) {
      let c: ContainerController = controller as ContainerController;
      if (c.type === "btn") {
        ComponentUtils.createLabel(this.view, "Button Section", y, true);
        y += ComponentSpacing.LABEL_SPACE;
        ComponentUtils.createLabel(this.view, "Create either a simple button with one label\nor a complex one with labels in every state", y, false, 11);
        y += ComponentSpacing.LABEL_SPACE;
        ComponentUtils.createStaticField(
          this.view,
          "Simple Button:",
          y,
          "",
          StyleUtils.styleSelected
        );
        y += ComponentSpacing.LABEL_SPACE;
        let upState: PIXI.Container = target!.getChildByName("upState") as PIXI.Container;
        let downState: PIXI.Container = target!.getChildByName("downState") as PIXI.Container;
        let overState: PIXI.Container = target!.getChildByName("overState") as PIXI.Container;
        let disabledState: PIXI.Container = target!.getChildByName("disabledState") as PIXI.Container;
        let labelTXT = target!.getChildByName("labelContainer");
        if (labelTXT && !this.containsText(labelTXT)) {
          labelTXT = null;
        }
        let label2TXT = target!.getChildByName("labelContainer2");
        if (label2TXT && !this.containsText(label2TXT)) {
          label2TXT = null;
        }
        let upStateExists = upState !== null ? "found" : "--";
        let downStateExists = downState !== null ? "found" : "--";
        let overStateExists = overState !== null ? "found" : "--";
        let disabledStateExists = disabledState !== null ? "found" : "--";
        let labelExists = labelTXT !== null ? "found" : "--";
        let label2Exists = label2TXT !== null ? "found" : "--";
        let overLabelContainer = null;
        let overLabelContainer2 = null;
        let disabledLabelContainer = null;
        let disabledLabelContainer2 = null;
        let downLabelContainer = null;
        let downLabelContainer2 = null;
        let upLabelContainer = null;
        let upLabelContainer2 = null;

        let style = StyleUtils.style;
        style.fill = StyleUtils.ButtonColor;

        if (overState && disabledState && downState && upState) {
          overLabelContainer = overState!?.getChildByName("labelContainer");
          if (overLabelContainer && !this.containsText(overLabelContainer)) {
            overLabelContainer = null;
          }
          overLabelContainer2 = overState!?.getChildByName("labelContainer2");
          if (overLabelContainer2 && !this.containsText(overLabelContainer2)) {
            overLabelContainer2 = null;
          }

          disabledLabelContainer = disabledState?.getChildByName("labelContainer");
          if (disabledLabelContainer && !this.containsText(disabledLabelContainer)) {
            disabledLabelContainer = null;
          }
          disabledLabelContainer2 = disabledState?.getChildByName("labelContainer2");
          if (disabledLabelContainer2 && !this.containsText(disabledLabelContainer2)) {
            disabledLabelContainer2 = null;
          }

          downLabelContainer = downState?.getChildByName("labelContainer");
          if (downLabelContainer && !this.containsText(downLabelContainer)) {
            downLabelContainer = null;
          }
          downLabelContainer2 = downState?.getChildByName("labelContainer2");
          if (downLabelContainer2 && !this.containsText(downLabelContainer2)) {
            downLabelContainer2 = null;
          }

          upLabelContainer = upState?.getChildByName("labelContainer");
          if (upLabelContainer && !this.containsText(upLabelContainer)) {
            upLabelContainer = null;
          }
          upLabelContainer2 = upState?.getChildByName("labelContainer2");
          if (upLabelContainer2 && !this.containsText(upLabelContainer2)) {
            upLabelContainer2 = null;
          }


          
        }

        this.bindHoverHighlight(ComponentUtils.createStaticField(this.view, "upState:", y, upStateExists, style), upState);
        y += ComponentSpacing.LABEL_SPACE;

        this.bindHoverHighlight(ComponentUtils.createStaticField(this.view, "downState:", y, downStateExists, style), downState);
        y += ComponentSpacing.LABEL_SPACE;

        this.bindHoverHighlight(ComponentUtils.createStaticField(this.view, "overState:", y, overStateExists, style), overState);
        y += ComponentSpacing.LABEL_SPACE;

        this.bindHoverHighlight(ComponentUtils.createStaticField(this.view, "disabledState:", y, disabledStateExists, style), disabledState);
        y += ComponentSpacing.LABEL_SPACE;

        this.bindHoverHighlight(ComponentUtils.createStaticField(this.view, "labelContainer:", y, labelExists, style), labelTXT);
        y += ComponentSpacing.LABEL_SPACE;

        this.bindHoverHighlight(ComponentUtils.createStaticField(this.view, "labelContainer2:", y, label2Exists, style), label2TXT);
        y += ComponentSpacing.LABEL_SPACE;
        ComponentUtils.createStaticField(
          this.view,
          "Complex Button:",
          y,
          "",
          StyleUtils.styleSelected
        );
        y += ComponentSpacing.LABEL_SPACE;

        if (overState && disabledState && downState && upState) {

          let upLabelExists = upLabelContainer !== null ? "found" : "--";
          let upLabel2Exists = upLabelContainer2 !== null ? "found" : "--";
          let downLabelExists = downLabelContainer !== null ? "found" : "--";
          let downLabel2Exists = downLabelContainer2 !== null ? "found" : "--";
          let overLabelExists = overLabelContainer !== null ? "found" : "--";
          let overLabel2Exists = overLabelContainer2 !== null ? "found" : "--";
          let disabledLabelExists = disabledLabelContainer !== null ? "found" : "--";
          let disabledLabel2Exists = disabledLabelContainer2 !== null ? "found" : "--";

          this.bindHoverHighlight(ComponentUtils.createStaticField(this.view, "upState:", y, upStateExists, style), upState);
          y += ComponentSpacing.LABEL_SPACE;
          this.bindHoverHighlight(
            ComponentUtils.createStaticField(this.view, "    labelContainer:", y, upLabelExists, style),
            upLabelContainer
          );
          y += ComponentSpacing.LABEL_SPACE;
          this.bindHoverHighlight(
            ComponentUtils.createStaticField(this.view, "    labelContainer2:", y, upLabel2Exists, style),
            upLabelContainer2
          );
          y += ComponentSpacing.LABEL_SPACE;

          this.bindHoverHighlight(ComponentUtils.createStaticField(this.view, "downState:", y, downStateExists, style), downState);
          y += ComponentSpacing.LABEL_SPACE;
          this.bindHoverHighlight(
            ComponentUtils.createStaticField(this.view, "    labelContainer:", y, downLabelExists, style),
            downLabelContainer
          );
          y += ComponentSpacing.LABEL_SPACE;
          this.bindHoverHighlight(
            ComponentUtils.createStaticField(this.view, "    labelContainer2:", y, downLabel2Exists, style),
            downLabelContainer2
          );
          y += ComponentSpacing.LABEL_SPACE;

          this.bindHoverHighlight(ComponentUtils.createStaticField(this.view, "overState:", y, overStateExists, style), overState);
          y += ComponentSpacing.LABEL_SPACE;
          this.bindHoverHighlight(
            ComponentUtils.createStaticField(this.view, "    labelContainer:", y, overLabelExists, style),
            overLabelContainer
          );
          y += ComponentSpacing.LABEL_SPACE;
          this.bindHoverHighlight(
            ComponentUtils.createStaticField(this.view, "    labelContainer2:", y, overLabel2Exists, style),
            overLabelContainer2
          );
          y += ComponentSpacing.LABEL_SPACE;

          this.bindHoverHighlight(ComponentUtils.createStaticField(this.view, "disabledState:", y, disabledStateExists, style), disabledState);
          y += ComponentSpacing.LABEL_SPACE;
          this.bindHoverHighlight(
            ComponentUtils.createStaticField(this.view, "    labelContainer:", y, disabledLabelExists, style),
            disabledLabelContainer
          );
          y += ComponentSpacing.LABEL_SPACE;
          this.bindHoverHighlight(
            ComponentUtils.createStaticField(this.view, "    labelContainer2:", y, disabledLabel2Exists, style),
            disabledLabelContainer2
          );
          y += ComponentSpacing.LABEL_SPACE;

          if (upLabelContainer || downLabelContainer || overLabelContainer || disabledLabelContainer) {

            let currentLabel = this.getText([overLabelContainer!, downLabelContainer!, upLabelContainer!, disabledLabelContainer!]);
            //be able to set label for all states at once
            let buttonLabelCallback = (v: string) => {
              this.setText([overLabelContainer!, downLabelContainer!, upLabelContainer!, disabledLabelContainer!], v);
            };

            let instanceObj = ComponentUtils.createInputField(
              this.view!,
              "label:",
              y,
              currentLabel,
              () => {
                inputCallback();
              },
              (v: string) => {

                buttonLabelCallback(v);
                //}
              },
              (v: string) => {
                buttonLabelCallback(v);
                inputBlurCallback();
              }
              , null, false, false
            );
            ComponentUtils.attachToolTip(instanceObj.header, "attributesPanel.buttonLabel");
            y += ComponentSpacing.INPUT_SPACE;
          }

          if (overLabelContainer2 || downLabelContainer2 || upLabelContainer2 || disabledLabelContainer2) {
            let currentLabel = this.getText([overLabelContainer2!, downLabelContainer2!, upLabelContainer2!, disabledLabelContainer2!]);
            //be able to set label for all states at once
            let buttonLabelCallback = (v: string) => {
              this.setText([overLabelContainer2!, downLabelContainer2!, upLabelContainer2!, disabledLabelContainer2!], v);
            };

            let instanceObj = ComponentUtils.createInputField(
              this.view!,
              "label2:",
              y,
              currentLabel,
              () => {
                inputCallback();
              },
              (v: string) => {

                buttonLabelCallback(v);
                //}
              },
              (v: string) => {
                buttonLabelCallback(v);
                inputBlurCallback();
              }
              , null, false, false
            );
            ComponentUtils.attachToolTip(instanceObj.header, "attributesPanel.buttonLabel2");
            y += ComponentSpacing.INPUT_SPACE;
          }
        }
      }
    }
    // Add button specific UI components here
    // For example, you might want to add properties like label, color, etc.

    return y + this.startY;
  }

  private containsText(container: PIXI.DisplayObject | PIXI.Container | null): boolean {
    if (!container) {
      return false;
    }
    if (!(container instanceof PIXI.Container)) {
      return false;
    }
    for (let child of container.children) {
      if (child instanceof PIXI.Text && child.name === "label") {
        return true;
      }
    }
    return false;
  }

  private getText(arr: PIXI.DisplayObject[] | PIXI.Container[]): string {
    let str = "";
    for (let c of arr) {
      if (!(c instanceof PIXI.Container)) {
        continue;
      }
      let child = c.getChildByName("label");
      if (child && child instanceof PIXI.Text) {
        if (child.text.trim() !== "") {
          str = child.text;
        }
      }

      break;
    }

    return str;

  }

  private setText(arr: PIXI.DisplayObject[] | PIXI.Container[], newText: string) {
    for (let c of arr) {
      if (!(c instanceof PIXI.Container)) {
        continue;
      }
      let child = c.getChildByName("label");
      if (child && child instanceof PIXI.Text) {
        child.text = newText;
      }
    }
  }
}

