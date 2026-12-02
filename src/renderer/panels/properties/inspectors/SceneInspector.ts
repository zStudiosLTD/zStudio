import { AssetHolderController } from "../../../AssetHolderController";
import { BaseController } from "../../../entities/BaseController";
import { ContainerController } from "../../../entities/ContainerController";
import { HierarchyManager } from "../../../HierarchyManager";
import { Model } from "../../../Model";
import { AssetsMap } from "../../../utils/AssetsMap";
import { ComponentSpacing, ComponentUtils } from "../../../utils/ComponenetUtils";
import { StyleUtils } from "../../../utils/StyleUtils";
import { applyStageBackground } from "../../../utils/StageBackground";
import { ValidationTreeUtils } from "../../../utils/ValidationTreeUtils";
import { FloatingToolTip } from "../../../components/FloatingToolTip";
import { BaseInspector } from "../../BaseInspector";
import * as PIXI from "pixi.js";

export class SceneInspector extends BaseInspector {
  checkRender(target: PIXI.Container<PIXI.DisplayObject> | null, y: number, inputCallback: Function,
    inputBlurCallback: Function): number {
    let isAssetType = false;
    if (!target) {
      let top: PIXI.Container = HierarchyManager.getInstance().getTop();
      if (top) {
        if (top.children.some(c => c instanceof PIXI.AnimatedSprite)) {
          return y;
        }
        let controller: BaseController = AssetsMap.get(top as PIXI.Container) as BaseController;
        if (controller instanceof ContainerController) {
          if (controller.type !== "asset") {
            isAssetType = ContainerController.isAssetType(controller.type);
          }

        }
      }
      if (!isAssetType) {
        y = this.buildUI(y, target,
          inputCallback,
          inputBlurCallback);
      }
    }
    return y;
  }


  buildUI(
    startY: number,
    target: PIXI.Container | null,
    inputCallback: Function,
    inputBlurCallback: Function
  ): number {
    this.view.y = startY;
    this.view.name = "SceneInspector";

    this.removeAllListenersRecursive(this.view);

    let _y = 0;
    let model = Model.getInstance();
    this.view.visible = true;

    ComponentUtils.createLabel(this.view!, "Scene Section", _y, true);

    _y += ComponentSpacing.LABEL_SPACE;



    let sceneCB = (resolution: PIXI.Point) => {
      let accept: boolean = true;

      let w = resolution.x;
      let h = resolution.y;
      if (isNaN(w) || isNaN(h) || w <= 0 || h <= 0) {
        accept = false;
      }
      if (w === 0 || h === 0) {
        accept = false;
      }

      if (h > w) {
        w = resolution.y;
        h = resolution.x;
      }

      if (accept) {
        AssetHolderController.getInstance().setResolution(w, h);
        this.dispatchEvent("RE_RENDER");
      }
    }

    let smallBox = StyleUtils.textInputObjComponent;
    smallBox.input.width = "80px";
    smallBox.input.padding = "4px 4px 4px 4px";
    let resolution = AssetHolderController.getInstance().getResolution().clone();
    let inputX = ComponentUtils.createInputField(
      this.view!,
      "width:",
      _y,
      resolution.x.toString(),
      () => {

      },
      (val: string) => {
        resolution.x = parseInt(val);
        sceneCB(resolution);
      },
      (val: string) => {
        resolution.x = parseInt(val);
        sceneCB(resolution);

      }, (delta: number) => {

      }, true, false, null, smallBox
    );

    let inputY = ComponentUtils.createInputField(
      this.view!,
      "height:",
      _y,
      resolution.y.toString(),
      () => {

      },
      (val: string) => {
        resolution.y = parseInt(val);
        sceneCB(resolution);
      },
      (val: string) => {
        resolution.y = parseInt(val);
        sceneCB(resolution);

      },
      (delta: number) => { }, true, false, null, smallBox
    );
    inputY.header.x = 125;
    inputY.input.x = 125;

    _y += ComponentSpacing.INPUT_SPACE;

    ComponentUtils.createColorPicker(
      this.view!,
      "BG Color",
      _y,
      StyleUtils.StageColor,
      (v: number) => {
        // v is the base color the user picked — re-apply the current drill-down depth's
        // tint on top of it rather than painting the raw picked color, so the canvas
        // stays consistent if the user is editing this from inside a nested container.
        StyleUtils.StageColor = v;
        applyStageBackground();
      }
    );

    _y += ComponentSpacing.COLOR_PICKER_SPACE;

    const openFolderBtn = ComponentUtils.createButton("Open Scene Folder");
    this.view!.addChild(openFolderBtn.view);
    openFolderBtn.view.y = _y;
    openFolderBtn.onPress.connect(() => {
      const scenePath = Model.getInstance().scenePath;
      if (!scenePath) {
        FloatingToolTip.createTooltip("floatingToolTip.scene_must_be_saved");
        return;
      }
      window.electron!.fromBrowser({ message: "openSceneFolder", payload: { scenePath } });
    });
    ComponentUtils.attachToolTip(openFolderBtn.view, "attributesPanel.openSceneFolder");

    _y += ComponentSpacing.TOGGLE_SPACE;

    ComponentUtils.createLabel(this.view!, "Export Options", _y, true);
    _y += ComponentSpacing.LABEL_SPACE;

    const isPng = model.exportFormat === 'png';

    const pngToggle = ComponentUtils.createToggle(
      this.view!,
      "PNG",
      _y,
      isPng,
      (selected: boolean) => {
        if (selected) {
          model.exportFormat = 'png';
          webpToggle.toggle.setSelected(false);
        } else {
          // prevent deselecting both — re-select PNG
          pngToggle.toggle.setSelected(true);
        }
      }
    );

    const webpToggle = ComponentUtils.createToggle(
      this.view!,
      "WebP",
      _y,
      !isPng,
      (selected: boolean) => {
        if (selected) {
          model.exportFormat = 'webp';
          pngToggle.toggle.setSelected(false);
        } else {
          // prevent deselecting both — re-select WebP
          webpToggle.toggle.setSelected(true);
        }
      }
    );
    webpToggle.toggle.view.x = 100;
    webpToggle.label.x = 100 + webpToggle.toggle.view.width / 2 + 5;

    _y += ComponentSpacing.TOGGLE_SPACE;



    if (model.licenseFeatures?.validationSupport) {
      ComponentUtils.createLabel(this.view!, "Scene Validation", _y, true);
      _y += ComponentSpacing.LABEL_SPACE;

      const isSaved = !!model.scenePath;
      let statusText: string;
      if (!isSaved) {
        statusText = "Save the scene to use validation";
      } else if (model.hasValidation) {
        statusText = "validation.json attached";
      } else {
        statusText = "no validation.json attached";
      }
      ComponentUtils.createLabel(this.view!, statusText, _y, false);
      _y += ComponentSpacing.LABEL_SPACE;

      const requireSavedScene = (action: (scenePath: string) => void) => {
        let m = Model.getInstance();
        if (!m.scenePath) {
          FloatingToolTip.createTooltip("floatingToolTip.scene_must_be_saved");
          return;
        }
        action(m.scenePath);
      };

      const generateBtn = ComponentUtils.createButton("Generate Validation File");
      this.view!.addChild(generateBtn.view);
      generateBtn.view.y = _y;
      generateBtn.onPress.connect(() => {
        requireSavedScene((scenePath) => {
          let tree = ValidationTreeUtils.buildValidationTree(Model.getInstance().stage!);
          window.electron!.fromBrowser({
            message: "generateValidationFile",
            payload: { scenePath, json: JSON.stringify(tree, null, 2) }
          });
        });
      });
      ComponentUtils.attachToolTip(generateBtn.view, "attributesPanel.generateValidationFile");

      _y += ComponentSpacing.TOGGLE_SPACE;

      const attachBtn = ComponentUtils.createButton("Attach Validation File");
      this.view!.addChild(attachBtn.view);
      attachBtn.view.y = _y;
      attachBtn.onPress.connect(() => {
        requireSavedScene((scenePath) => {
          window.electron!.fromBrowser({ message: "attachValidationFile", payload: { scenePath } });
        });
      });
      ComponentUtils.attachToolTip(attachBtn.view, "attributesPanel.attachValidationFile");

      _y += ComponentSpacing.TOGGLE_SPACE;

      const runBtn = ComponentUtils.createButton("Run Validation", StyleUtils.BrightGreen, 0x059669);
      this.view!.addChild(runBtn.view);
      runBtn.view.y = _y;
      runBtn.onPress.connect(() => {
        requireSavedScene((scenePath) => {
          let tree = ValidationTreeUtils.buildValidationTree(Model.getInstance().stage!);
          window.electron!.fromBrowser({
            message: "runSceneValidation",
            payload: { scenePath, currentStructure: tree }
          });
        });
      });
      ComponentUtils.attachToolTip(runBtn.view, "attributesPanel.runValidation");

      _y += ComponentSpacing.TOGGLE_SPACE;
    }



    return _y;
  }
}