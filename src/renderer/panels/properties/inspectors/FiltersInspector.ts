import { DropShadowFilter } from "@pixi/filter-drop-shadow";
import { ColorMatrixFilter } from 'pixi.js';
import { BlurFilter } from 'pixi.js';
import { AlphaFilter } from 'pixi.js';
import { DisplacementFilter } from 'pixi.js';


import * as PIXI from "pixi.js";
import { ComponentSpacing, ComponentUtils } from "../../../utils/ComponenetUtils";
import { BaseInspector } from "../../BaseInspector";
import { GlobalEventDispatcher } from "../../../GlobalEventDispatcher";
import { SelectionManager } from "../../../entities/SelectionManager";
import * as PIXISpine3 from "@pixi-spine/runtime-3.8";
import * as PIXISpine4 from "@pixi-spine/all-4.0";
import * as PIXISpine3Base from "@pixi-spine/base";
import { SpineController } from "../../../entities/SpineController";
import { SpriteController } from "../../../entities/SpriteController";
import { TextController } from "../../../entities/TextController";
import { BaseController } from "../../../entities/BaseController";
import { AssetsMap } from "../../../utils/AssetsMap";
import { ParticleController } from "../../../entities/ParticleController";
import { StyleUtils } from "../../../utils/StyleUtils";
import { Model } from "../../../Model";

export class FiltersInspector extends BaseInspector {

  checkRender(
    target: PIXI.Container<PIXI.DisplayObject> | null,
    y: number,
    inputCallback: Function,
    inputBlurCallback: Function
  ): number {
    y = this!.buildUI(
      y,
      target,
      inputCallback,
      inputBlurCallback
    );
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
    this.view.name = "FiltersInspector";
    this.removeAllListenersRecursive(this.view);

    if (!target) {
      // If no target is selected, hide the view and return
      return startY;
    }

    let baseController: BaseController = AssetsMap.get(target) as BaseController;

    if (target instanceof PIXI.AnimatedSprite || (SpriteController.isSprite(target!) || SpineController.isSpine(target!)) && !TextController.isText(target!) || baseController instanceof ParticleController) {
      return startY;
    }
    if (target instanceof PIXI.BitmapText) {
      return startY;
    }

    this.view.visible = true;

    ComponentUtils.createSectionToggle(
      this.view,
      "Filters:",
      y,
      Model.PANEL_SECTIONS.filters,
      (v: boolean) => {

        Model.PANEL_SECTIONS.filters = v;
        this.dispatchEvent("RE_RENDER", target);

      }
    );

    y += ComponentSpacing.SECTION_SPACE;
    if(!Model.PANEL_SECTIONS.filters)
    {
      return y + startY;
    }



    y = this.renderDropShadowSection(
      y,
      this.view,
      target!,
      inputCallback,
      inputBlurCallback
    );
    y = this.renderColorMatrixSection(
      y,
      this.view,
      target!,
      inputCallback,
      inputBlurCallback
    );
    y = this.renderBlurSection(
      y,
      this.view,
      target!,
      inputCallback,
      inputBlurCallback
    );
    /*
    y = this.renderDisplacementSection(
      y,
      this.view,
      target!,
      inputCallback,
      inputBlurCallback
    );
    */
    return y + startY;
  }

  renderDropShadowSection(y: number, container: PIXI.Container<PIXI.DisplayObject>, target: PIXI.Container, inputCallback: Function, inputBlurCallback: Function): number {

    let renderFilters: boolean = target && target!.filters != null && target!.filters.length > 0 && this.containsFilterOfType(target, DropShadowFilter);
    // Drop Shadow Section
    ComponentUtils.createLabel(container, "Drop Shadow Section", y, true);
    y += ComponentSpacing.LABEL_SPACE;
    ComponentUtils.createToggle(
      container,
      "Drop Shadow",
      y,
      renderFilters,
      (v: boolean) => {

        let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
        for (let i = 0; i < dragTargets.length; i++) {
          let t = dragTargets[i];
          //DebugUtils.log("Selected value: ", v);
          if (v) {
            const dsF = new DropShadowFilter({
              color: StyleUtils.Black, // Shadow color
              alpha: 0.5, // Shadow opacity
              blur: 5, // Shadow blur
              distance: 10, // Distance of the shadow from the object
              rotation: 45, // Angle of the shadow
              resolution: 2, // Resolution of the filter
            });
            if (!t.filters) {
              t.filters = [];
            }
            t!.filters.push(dsF);
          } else {
            if (t!.filters !== null) {
              t!.filters = t!.filters!.filter(filter => !(filter instanceof DropShadowFilter));
              if (t!.filters.length === 0) {
                t!.filters = null;
              }
            }
          }
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "PROPERTIES_CHANGED",
            { target: t, recordUndo: false }
          );

        }
        this.dispatchEvent("RE_RENDER", target);

      }
    );

    y += ComponentSpacing.TOGGLE_SPACE;
    if (renderFilters) {
      let dropShdowFilter = this.getFilterOfType(target!, DropShadowFilter) as DropShadowFilter;
      ComponentUtils.createSlider(
        container,
        "Drop Shadow Alpha",
        0,
        1,
        dropShdowFilter.alpha,
        y,
        false,
        () => { },
        (v: number) => {

          let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
          for (let i = 0; i < dragTargets.length; i++) {
            let t = dragTargets[i];
            dropShdowFilter = this.getFilterOfType(t!, DropShadowFilter) as DropShadowFilter;
            dropShdowFilter.alpha = v;
            GlobalEventDispatcher.getInstance().dispatchEvent(
              "PROPERTIES_CHANGED",
              { target: t!, recordUndo: false }
            );
          }
        }, (t: number) => {

        }
      );
      y += ComponentSpacing.SLIDER_SPACE;
      ComponentUtils.createColorPicker(
        container,
        "shadow Color",
        y,
        dropShdowFilter.color,
        (v: number) => {
          let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
          for (let i = 0; i < dragTargets.length; i++) {
            let t = dragTargets[i];
            dropShdowFilter = this.getFilterOfType(t!, DropShadowFilter) as DropShadowFilter;
            dropShdowFilter.color = v;
            GlobalEventDispatcher.getInstance().dispatchEvent(
              "PROPERTIES_CHANGED",
              { target: t!, recordUndo: false }
            );
          }

          //DebugUtils.log("Selected value: ", v);
        }
      );
      y += ComponentSpacing.COLOR_PICKER_SPACE;
      ComponentUtils.createSlider(
        container,
        "Shadow Angle",
        0,
        360,
        dropShdowFilter.rotation,
        y,
        false,
        () => { },
        (v: number) => {
          let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
          for (let i = 0; i < dragTargets.length; i++) {
            let t = dragTargets[i];
            dropShdowFilter = this.getFilterOfType(t!, DropShadowFilter) as DropShadowFilter;
            dropShdowFilter.rotation = v;
            GlobalEventDispatcher.getInstance().dispatchEvent(
              "PROPERTIES_CHANGED",
              { target: t!, recordUndo: false }
            );

          }

          //DebugUtils.log("Selected value: ", v);
        }, (t: number) => {

        }
      );
      y += ComponentSpacing.SLIDER_SPACE;

      ComponentUtils.createInputField(
        container,
        "Shadow Blur",
        y,
        String(dropShdowFilter.blur),
        inputCallback,
        (v: string) => {
          let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
          for (let i = 0; i < dragTargets.length; i++) {
            let t = dragTargets[i];
            dropShdowFilter = this.getFilterOfType(t!, DropShadowFilter) as DropShadowFilter;
            let num = parseFloat(v);
            if (!isNaN(num)) {
              dropShdowFilter.blur = num;
              GlobalEventDispatcher.getInstance().dispatchEvent(
                "PROPERTIES_CHANGED",
                { target: t!, recordUndo: false }
              );
            }
          }
        },
        inputBlurCallback,
        (delta: number) => {
          let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
          for (let i = 0; i < dragTargets.length; i++) {
            let t = dragTargets[i];
            dropShdowFilter = this.getFilterOfType(t!, DropShadowFilter) as DropShadowFilter;
            dropShdowFilter.blur += delta;
            if (dropShdowFilter.blur < 0) dropShdowFilter.blur = 0;
            GlobalEventDispatcher.getInstance().dispatchEvent(
              "PROPERTIES_CHANGED",
              { target: t!, recordUndo: false }
            );
          }
        },
        true
      );
      y += ComponentSpacing.INPUT_SPACE;


      ComponentUtils.createInputField(
        container,
        "Shadow Distance",
        y,
        String(dropShdowFilter.distance),
        inputCallback,
        (v: string) => {
          let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
          for (let i = 0; i < dragTargets.length; i++) {
            let t = dragTargets[i];
            dropShdowFilter = this.getFilterOfType(t!, DropShadowFilter) as DropShadowFilter;
            let num = parseFloat(v);
            if (!isNaN(num)) {
              dropShdowFilter.distance = num;
              GlobalEventDispatcher.getInstance().dispatchEvent(
                "PROPERTIES_CHANGED",
                { target: t!, recordUndo: false }
              );
            }
          }
        },
        inputBlurCallback,
        (delta: number) => {
          let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
          for (let i = 0; i < dragTargets.length; i++) {
            let t = dragTargets[i];
            dropShdowFilter = this.getFilterOfType(t!, DropShadowFilter) as DropShadowFilter;
            dropShdowFilter.distance += delta;
            if (dropShdowFilter.distance < 0) dropShdowFilter.distance = 0;
            GlobalEventDispatcher.getInstance().dispatchEvent(
              "PROPERTIES_CHANGED",
              { target: t!, recordUndo: false }
            );
          }
        },
        true
      );
      y += ComponentSpacing.INPUT_SPACE;


    }
    return y;
  }

  renderColorMatrixSection(y: number, container: PIXI.Container<PIXI.DisplayObject>, target: PIXI.Container, inputCallback: Function, inputBlurCallback: Function): number {

    let renderFilters: boolean = target && target!.filters != null && target!.filters.length > 0 && this.containsFilterOfType(target, ColorMatrixFilter);
    // Color Matrix Section
    ComponentUtils.createLabel(container, "Color Matrix Section", y, true);
    y += ComponentSpacing.LABEL_SPACE;
    ComponentUtils.createToggle(
      container,
      "Color Matrix Filter",
      y,
      renderFilters,
      (v: boolean) => {

        let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
        for (let i = 0; i < dragTargets.length; i++) {
          let t = dragTargets[i];
          //DebugUtils.log("Selected value: ", v);
          if (v) {
            const cmf = new ColorMatrixFilter();
            if (!t.filters) {
              t.filters = [];
            }
            t!.filters.push(cmf);
          } else {
            if (t!.filters !== null) {
              t!.filters = t!.filters!.filter(filter => !(filter instanceof ColorMatrixFilter));
              if (t!.filters.length === 0) {
                t!.filters = null;
              }
            }
          }
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "PROPERTIES_CHANGED",
            { target: t, recordUndo: false }
          );

        }
        this.dispatchEvent("RE_RENDER", target);

      }
    );

    y += ComponentSpacing.TOGGLE_SPACE;
    if (renderFilters) {
      let colorMatrixFilter = this.getFilterOfType(target!, ColorMatrixFilter) as ColorMatrixFilter;
      ComponentUtils.createSlider(
        container,
        "Saturation",
        0,
        2,
        1,
        y,
        false,
        () => { },
        (v: number) => {

          let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
          for (let i = 0; i < dragTargets.length; i++) {
            let t = dragTargets[i];
            colorMatrixFilter = this.getFilterOfType(target!, ColorMatrixFilter) as ColorMatrixFilter;
            colorMatrixFilter.saturate(v);
            GlobalEventDispatcher.getInstance().dispatchEvent(
              "PROPERTIES_CHANGED",
              { target: t!, recordUndo: false }
            );
          }
        }, (t: number) => {

        }
      );
      y += ComponentSpacing.SLIDER_SPACE;
    }
    return y;
  }


  renderBlurSection(y: number, container: PIXI.Container<PIXI.DisplayObject>, target: PIXI.Container, inputCallback: Function, inputBlurCallback: Function): number {
    let renderFilters: boolean = target && target!.filters != null && target!.filters.length > 0 && this.containsFilterOfType(target, BlurFilter);
    // Blur Section
    ComponentUtils.createLabel(container, "Blur Section", y, true);
    y += ComponentSpacing.LABEL_SPACE;
    ComponentUtils.createToggle(
      container,
      "Blur Filter",
      y,
      renderFilters,
      (v: boolean) => {

        let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
        for (let i = 0; i < dragTargets.length; i++) {
          let t = dragTargets[i];
          //DebugUtils.log("Selected value: ", v);
          if (v) {
            const bf = new BlurFilter(5);
            if (!t.filters) {
              t.filters = [];
            }
            t!.filters.push(bf);
          } else {
            if (t!.filters !== null) {
              t!.filters = t!.filters!.filter(filter => !(filter instanceof BlurFilter));
              if (t!.filters.length === 0) {
                t!.filters = null;
              }
            }
          }
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "PROPERTIES_CHANGED",
            { target: t, recordUndo: false }
          );

        }
        this.dispatchEvent("RE_RENDER", target);

      }
    );

    y += ComponentSpacing.TOGGLE_SPACE;
    if (renderFilters) {
      let blurFilter = this.getFilterOfType(target!, BlurFilter) as BlurFilter;
      ComponentUtils.createSlider(
        container,
        "Blur",
        0,
        20,
        blurFilter.blur,
        y,
        false,
        () => { },
        (v: number) => {

          let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
          for (let i = 0; i < dragTargets.length; i++) {
            let t = dragTargets[i];
            blurFilter = this.getFilterOfType(t!, BlurFilter) as BlurFilter;
            blurFilter.blur = v;
            GlobalEventDispatcher.getInstance().dispatchEvent(
              "PROPERTIES_CHANGED",
              { target: t!, recordUndo: false }
            );
          }
        }, (t: number) => {

        }
      );
      y += ComponentSpacing.SLIDER_SPACE;
    }
    return y;
  }
  /*
    renderDisplacementSection(y: number, container: PIXI.Container<PIXI.DisplayObject>, target: PIXI.Container, inputCallback: Function, inputBlurCallback: Function): number {
      let renderFilters: boolean = target && target!.filters != null && target!.filters.length > 0 && this.containsFilterOfType(target, DisplacementFilter);
      // Displacement Section
      ComponentUtils.createLabel(container, "Displacement Section", y, true);
      y += ComponentSpacing.LABEL_SPACE;
      ComponentUtils.createToggle(
        container,
        "Displacement Filter",
        y,
        renderFilters,
        (v: boolean) => {
  
          let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
          for (let i = 0; i < dragTargets.length; i++) {
            let t = dragTargets[i];
            //DebugUtils.log("Selected value: ", v);
            if (v) {
              const df = new DisplacementFilter(PIXI.Texture.WHITE, 20);
              if (!t.filters) {
                t.filters = [];
              }
              t!.filters.push(df);
            } else {
              if (t!.filters !== null) {
                t!.filters = t!.filters!.filter(filter => !(filter instanceof DisplacementFilter));
                if (t!.filters.length === 0) {
                  t!.filters = null;
                }
              }
            }
            GlobalEventDispatcher.getInstance().dispatchEvent(
              "PROPERTIES_CHANGED",
              { target: t, recordUndo: false }
            );
  
          }
          this.dispatchEvent("RE_RENDER", target);
  
        }
      );
  
      y += ComponentSpacing.TOGGLE_SPACE;
      if (renderFilters) {
        let displacementFilter = this.getFilterOfType(target!, DisplacementFilter) as DisplacementFilter;
        ComponentUtils.createSlider(
          container,
          "Scale",
          0,
          100,
          displacementFilter.scale.x,
          y,
          false,
          () => { },
          (v: number) => {
  
            let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
            for (let i = 0; i < dragTargets.length; i++) {
              let t = dragTargets[i];
              displacementFilter = this.getFilterOfType(t!, DisplacementFilter) as DisplacementFilter;
              displacementFilter.scale.set(v, v);
              GlobalEventDispatcher.getInstance().dispatchEvent(
                "PROPERTIES_CHANGED",
                { target: t!, recordUndo: false }
              );
            }
          }, (t: number) => {
  
          }
        );
        y += ComponentSpacing.SLIDER_SPACE;
      }
      return y;
    }
      */


  ///-----///

  containsFilterOfType(target: PIXI.Container, filterType: any): boolean {
    if (target.filters) {
      for (let filter of target.filters) {
        if (filter instanceof filterType) {
          return true;
        }
      }
    }
    return false;
  }

  getFilterOfType(target: PIXI.Container, filterType: any): PIXI.Filter | null {
    if (target.filters) {
      for (let filter of target.filters) {
        if (filter instanceof filterType) {
          return filter;
        }
      }
    }
    return null;
  }
}
