import * as PIXI from "pixi.js";
import { TextStyleFontWeight } from "pixi.js";
import { AssetHolderController } from "./AssetHolderController";
import { BaseController } from "./entities/BaseController";
import { ContainerController } from "./entities/ContainerController";
import { SelectionManager } from "./entities/SelectionManager";
import { TextController } from "./entities/TextController";
import { GlobalEventDispatcher } from "./GlobalEventDispatcher";
import { HierarchyManager } from "./HierarchyManager";
import { ParticleData } from "../Interfaces";
import { Model } from "./Model";
import { ImportInstructions } from "./panels/ImportInstructions";
import { HierarchyPanel } from "./panels/HierarchyPanel";
import { HotKeysPanel } from "./panels/HotKeysPanel";
import { LibraryPanel } from "./panels/LibraryPanel";
import { PathPanel } from "./panels/PathPanel";
import { PropertiesPanel } from "./panels/properties/PropertiesPanel";
import { TimelinePanel } from "./panels/timeline/TimelinePanel";
import { AssetProps, TimeLineAsset } from "./TimelineAsset";
import { TemplatesManager } from "./utils/TemplatesManager";
import { UIUtils } from "./utils/UIUtils";
import { PopUpPanel } from "./panels/PopUpPanel";
import { NameChangePanel } from "./panels/NameChangePanel";
import { ResolutionPanel } from "./panels/ResolutionPanel";
import { AssetsMap } from "./utils/AssetsMap";
import { Spine } from "@pixi-spine/runtime-3.8";
import { UndoManager, UndoTask, UndoTaskType, UndoWrapData } from "./UndoManager";
import { NextFrameUtil } from "./utils/NextFrameUtil";
import { Interactions } from "./Interactions";
import { ToolTip } from "./components/ToolTip";
import { BottomPanel } from "./panels/BottomPanel";
import { Panel } from "./panels/Panel";
import { DebugUtils } from "./../DebugUtils";
import { UndoPanel } from "./panels/UndoPanel";
import { ApiKeyPanel } from "./panels/ApiKeyPanel";
import { AiPanel } from "./panels/ai/AiPanel";
import { LicenseFeatures } from "../Interfaces";
import { StyleUtils } from "./utils/StyleUtils";


interface PopUpQueueItem {
  title: string;
  message: string;
  confirmFnctn: Function;
  cancelFnctn: Function;
}


export class PanelsManager {
  static instance: PanelsManager;

  propertiesPanel: PropertiesPanel;
  hierarchyPanel: HierarchyPanel;
  pathPanel: PathPanel;
  //disable for now
  timelinePanel: TimelinePanel | null = null;
  libraryPanel: LibraryPanel;
  importInstructionsPanel: ImportInstructions | null = null;
  hotKeysPanel: HotKeysPanel | null = null;
  nameChangePanel: NameChangePanel | null = null;
  resolutionPanel: ResolutionPanel | null = null;
  undoPanel: UndoPanel | null = null;
  apiKeyPanel: ApiKeyPanel | null = null;
  aiPanel: AiPanel | null = null;
  rendering: boolean = false;
  resetting: boolean = false;
  selecting: boolean = false;
  libraryNameChangeInProgress: boolean = false;
  popupShowing: boolean = false;
  popupsQueue: PopUpQueueItem[] = [];
  private bottomPanel: BottomPanel | null = null;
  private shouldRender: boolean = false;

  private static background:PIXI.Graphics | null = null;

  static getInstance(): PanelsManager {
    if (!PanelsManager.instance) {
      PanelsManager.instance = new PanelsManager();
    }
    return PanelsManager.instance;
  }

  showApiKeyPanel(title: string, callback: (key: string) => void) {
    if (!this.apiKeyPanel) {
      this.apiKeyPanel = new ApiKeyPanel();
      Model.getInstance().stage!.addChild(this.apiKeyPanel.view);
    }
    this.apiKeyPanel.openForInput(title, callback);
  }

  displayCutomResolutionPanel() {
    if (!this.resolutionPanel) {
      this.resolutionPanel = new ResolutionPanel("Resolution");
      Model.getInstance().stage!.addChild(this.resolutionPanel.view);
    }
    this.resolutionPanel.show();
    this.resolutionPanel.render();
  }

  displayImportInstructions() {
    this.importInstructionsPanel!.show();
  }

  displayHotKeys() {
    this.hotKeysPanel!.show();
  }


  showPopupMessage(title: string, message: string, cofirmFnctn: Function, cancelFnctn: Function) {
    if (this.popupShowing) {
      let lastEnqueued = this.popupsQueue[this.popupsQueue.length - 1];
      if (lastEnqueued && lastEnqueued.title === title && lastEnqueued.message === message) { 
        // Avoid enqueuing duplicate popups
        return;
      }
      this.popupsQueue.push({ title: title, message: message, confirmFnctn: cofirmFnctn, cancelFnctn: cancelFnctn });
      return;
    }
    this.popupShowing = true;
    const popupPanel = new PopUpPanel(title, message, () => {
      this.popupShowing = false;
      cofirmFnctn();
      popupPanel.destroy();
      PanelsManager.background?.removeFromParent();
      let nextPopup = this.popupsQueue.shift();
      if (nextPopup) {
        this.showPopupMessage(nextPopup.title, nextPopup.message, nextPopup.confirmFnctn, nextPopup.cancelFnctn);
      }
    },
      () => {
        this.popupShowing = false;
        cancelFnctn();
        popupPanel.destroy();
        PanelsManager.background?.removeFromParent();
        let nextPopup = this.popupsQueue.shift();
        if (nextPopup) {
          this.showPopupMessage(nextPopup.title, nextPopup.message, nextPopup.confirmFnctn, nextPopup.cancelFnctn);
        }
      });
    let model = Model.getInstance();
    //TODO
    if(!PanelsManager.background)
    {
      PanelsManager.background = new PIXI.Graphics();
      PanelsManager.background.beginFill(StyleUtils.Black, 0.8);
      PanelsManager.background.drawRect(0, 0, window.innerWidth, window.innerHeight);
      PanelsManager.background.eventMode = "static";
      PanelsManager.background.endFill();
    } 
    model.stage!.addChild(PanelsManager.background);
    model.stage!.addChild(popupPanel.view);
  }

  /** Cloud AI: any signed-in account (aiGeneration follows sign-in); credits are checked by the server. */
  static canUseCloudAi(features: LicenseFeatures | null | undefined): boolean {
    return features?.aiGeneration === true;
  }

  /** In-app AI Chat: cloud + credits, so the same plans as cloud image models, plus mcpServer. */
  static canUseAiChat(features: LicenseFeatures | null | undefined): boolean {
    return PanelsManager.canUseCloudAi(features) && features?.mcpServer === true;
  }

  static isAiPanelAllowed(): boolean {
    const model = Model.getInstance();
    return PanelsManager.canUseCloudAi(model.licenseFeatures) || model.localImageModels.length > 0;
  }

  /**
   * The AI panel shows when the user has access and hasn't closed it. Safe to call at any
   * time: the license heartbeat re-sends the features every few minutes, and at startup the
   * license, local model list and saved layout can arrive in any order. Users without cloud
   * AI (signed out) get the panel once they have a local model, and lose it
   * if none are left.
   */
  syncAiPanelVisibility(): void {
    const panel = this.aiPanel;
    if (!panel) return;
    const open = !panel.closedByUser && PanelsManager.isAiPanelAllowed();
    // A closed panel leaves panelsMap, and without update() it can't be dragged.
    if (open) panel.addToPanelsMap();
    if (panel.view.visible !== open) {
      panel.view.visible = open;
      GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
    }
  }

  /** The layout saved to panelPositions.json, including panels the user has closed. */
  static getPanelLayout() {
    const layout = [];
    for (const panel of Model.getInstance().nameToPanelMap.values()) {
      layout.push({
        name: panel.view.name,
        x: panel.view.x,
        y: panel.view.y,
        width: panel.bgW,
        height: panel.bgH,
        visible: panel.view.visible,
        closedByUser: panel.closedByUser,
      });
    }
    return layout;
  }

  createHotKeysPanel() {
    this.hotKeysPanel = new HotKeysPanel("Interactions & Hot Keys");
    let model = Model.getInstance();
    model.stage!.addChild(this.hotKeysPanel.view);
    this.hotKeysPanel.view.visible = false;
  }


  createImportInstructionsPanel() {
    let model = Model.getInstance();
    this.importInstructionsPanel = new ImportInstructions("Import Instructions");
    model.stage!.addChild(this.importInstructionsPanel.view);
    this.importInstructionsPanel.view.visible = false;
  }

  createUndoPanel() {
    let model = Model.getInstance();
    this.undoPanel = new UndoPanel("Undo");
    model.stage!.addChild(this.undoPanel!.view);
    this.undoPanel!.view.x = 100;
    this.undoPanel!.view.y = 100;
    this.undoPanel!.setBGSize(100, 200);
  }

  update(delta: number) {
    let model = Model.getInstance();
    for (let [key, value] of model.panelsMap) {
      value.update(delta);
    }

    if (this.shouldRender) {
      ToolTip.hoveringOverTarget = null;
      this.hierarchyPanel.render();
      this.libraryPanel.render();
      this.pathPanel.render();
      if (Model.animsEnabled) {
        this.timelinePanel!.render();
      }
      //
      this.propertiesPanel.render();
      if (this.aiPanel) {
        this.aiPanel.render();
      }
    }
    this.shouldRender = false;
  }

  constructor() {
    let model = Model.getInstance();
    if (Model.animsEnabled) {
      this.timelinePanel = new TimelinePanel("Animation");
    }
    //

    this.libraryPanel = new LibraryPanel("Templates");
    this.libraryPanel.addEventListener(
      "INSTANCE_CREATED_FROM_TEMPLATE",
      (cont) => {
        if (Interactions.instantiateTemplate(cont)) {
          this.render();
        }
      }
    );

    this.libraryPanel.addEventListener("RENAME_TEMPLATE_PRESSED", (cont) => {
      //we want to rename the template
      let oldTemplateName: string = cont.templateName;
      this.promptForTemplateName(oldTemplateName, (newTemplateName: string) => {
        if (newTemplateName) {
          TemplatesManager.replaceName(oldTemplateName, newTemplateName);
        }
      });

    });

    GlobalEventDispatcher.getInstance().addEventListener("FORCE_RENDER", () => {
      this.render();
    });

    GlobalEventDispatcher.getInstance().addEventListener("frameChange", () => {
      this.propertiesPanel.render();
    });


    GlobalEventDispatcher.getInstance().addEventListener(
      "ASSET_DELETED",
      (e) => {
        //UIUtils.deleteDragTarget(e.getView()!);
        UIUtils.deleteDragTargets();
      }
    );

    this.propertiesPanel = new PropertiesPanel("Attributes");
    GlobalEventDispatcher.getInstance().addEventListener("FOCUS_ON_ITEM", (item) => {
      AssetHolderController.getInstance().focusOnItem(item);
    });




    this.hierarchyPanel = new HierarchyPanel("Hierarchy");
    this.hierarchyPanel.addEventListener("EXPORT_PRESSED", () => {
      //DebugUtils.log("EXPORT_PRESSED");
      let obj = {};
      //grabHierarchy(model.assetsHolder, obj);
      //DebugUtils.log(obj);
    });

    GlobalEventDispatcher.getInstance().addEventListener("CREATE_PARTICLE_PRESSED", () => {
      Interactions.createParticle();
    });

    GlobalEventDispatcher.getInstance().addEventListener("CREATE_CONTAINER_PRESSED", () => {
      Interactions.createContainer();
    });

    GlobalEventDispatcher.getInstance().addEventListener("CREATE_TEXTFIELD_PRESSED", () => {

      Interactions.createTextField();

    });



    this.pathPanel = new PathPanel();
    GlobalEventDispatcher.getInstance().addEventListener("DRILL_DOWN", () => {
      SelectionManager.clearSelection();
      let model = Model.getInstance();
      model.releaseInputFocus();
      model.dragTargetPanel = null;
      model.currentFrame = 0;

      let p: PIXI.DisplayObject = HierarchyManager.getInstance().getTop();
      (p as any).drillDown = true;
      UIUtils.applyEffectToAllExcept(p as PIXI.Container, model.assetsHolder!);
      SelectionManager.applyListenersOnlyToSelection();
      this.render();

    });


    GlobalEventDispatcher.getInstance().addEventListener(
      "NAME_CHANGED",
      (obj) => {
        UIUtils.updateToAllTemplateInstances(obj);
        this.hierarchyPanel.render();//only the hierarchy needs to be updated
      }
    );

    GlobalEventDispatcher.getInstance().addEventListener(
      "CLEAR_SELECTION",
      () => {
        SelectionManager.clearSelection();
        let model = Model.getInstance();
        model.releaseInputFocus();
        model.dragTargetPanel = null;
      }
    );

    GlobalEventDispatcher.getInstance().addEventListener("DUPLICATE_TEMPLATE", (e) => {
      Interactions.duplicateAsNewTemplate(e as ContainerController);
    });

    model.stage!.addChild(this.propertiesPanel.view);
    if (Model.animsEnabled) {
      model.stage!.addChild(this.timelinePanel!.view);
    }
    //
    model.stage!.addChild(this.libraryPanel.view);
    model.stage!.addChild(this.hierarchyPanel.view);
    this.bottomPanel = new BottomPanel("Bottom Panel");
    model.stage!.addChild(this.bottomPanel.generalControlsView);
    model.stage!.addChild(this.bottomPanel.assetControlsView);
    Panel.alwaysOnTop = [this.bottomPanel.generalControlsView, this.bottomPanel.assetControlsView];

    this.createUndoPanel();

    this.aiPanel = new AiPanel();
    this.aiPanel.view.visible = PanelsManager.isAiPanelAllowed();
    model.stage!.addChild(this.aiPanel.view);
    Panel.raiseAlwaysOnTop();
  }

  promptForTemplateName(oldTemplateName: string, callback: (newTemplateName: string) => void) {
    if (!this.nameChangePanel) {
      this.nameChangePanel = new NameChangePanel("Rename Template");
      Model.getInstance().stage!.addChild(this.nameChangePanel.view);
    }
    this.nameChangePanel.show();
    this.nameChangePanel.render(oldTemplateName, callback);
  }

  resize() {
    this.pathPanel.resize();
  }

  resetToFrameZero() {
    if (Model.animsEnabled && this.timelinePanel) {
      this.timelinePanel.resetToFrameZero();
    }
  }

  select(targets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets()) {
    if (this.selecting) {
      return;
      NextFrameUtil.scheduleActionForNextFrame("selecting", () => {
        this.selecting = false;
        this.select(targets)
      });
      return;
    }
    this.selecting = true;
    this.libraryPanel.select(targets[0]);
    this.hierarchyPanel.select(targets);
    this.propertiesPanel.select(targets);
    if (Model.animsEnabled && this.timelinePanel) {
      this.timelinePanel.select(targets);
    }
    this.selecting = false;
  }

  render() {
    this.shouldRender = true;
  }


  reset() {
    if (this.resetting) {
      return;
      NextFrameUtil.scheduleActionForNextFrame("resetting", () => {
        this.resetting = false;
        this.reset();
      });

      return;
    }
    this.resetting = true;
    this.hierarchyPanel.unhighlightAll();
    this.propertiesPanel.reset();
    this.libraryPanel.reset();
    if (Model.animsEnabled && this.timelinePanel) {
      this.timelinePanel.reset();
    }
    AssetHolderController.getInstance().reset();
    this.resetting = false;
  }
}
