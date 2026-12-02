import * as PIXI from "pixi.js";
import { AssetHolderController, Orientation } from "../../AssetHolderController";
import { BaseController } from "../../entities/BaseController";
import { ContainerController } from "../../entities/ContainerController";
import { SelectionManager } from "../../entities/SelectionManager";
import { MouseEvents } from "../../Events";
import { GlobalEventDispatcher } from "../../GlobalEventDispatcher";
import { GraphicsController } from "../../entities/GraphicsController";
import { HierarchyManager } from "../../HierarchyManager";
import { Model } from "../../Model";
import { AssetProps, TimeLineAsset } from "../../TimelineAsset";
import { ComponentUtils } from "../../utils/ComponenetUtils";
import { EaseUtils } from "../../utils/EaseUtils";
import { InputHandler } from "../../utils/InputHandler";
import { OrientationProps, OrientationUtils } from "../../utils/OrientationUtils";
import { StyleUtils } from "../../utils/StyleUtils";
import { TemplatesManager } from "../../utils/TemplatesManager";
import { UIUtils } from "../../utils/UIUtils";
import { Panel } from "../Panel";
import { Timeline } from "./Timeline";
import { TimelineTopBar } from "./TimelineTopBar";
import { AssetsMap } from "../../utils/AssetsMap";
import { NextFrameUtil } from "../../utils/NextFrameUtil";
import { PanelsManager } from "../../PanelsManager";
import { UndoTimelineChangeData, UndoManager, UndoTaskType } from "../../UndoManager";
import { ClipboardEntry, SelectedKeyframe, TimelineSelectionManager } from "./TimelineSelectionManager";
import { OnionSkin } from "./OnionSkin";

enum TimelineTool {
  CURSOR = "cursor",
  HAND = "hand",
  SELECTION = "selection",
  KEYFRAME = "keyframe"
}

export class TimelinePanel extends Panel {
  timelines: { txt: PIXI.Text; timeline: Timeline }[] = [];
  numbersHolder: PIXI.Container = new PIXI.Container();
  cuePointHolder: PIXI.Container = new PIXI.Container();
  placehead: PIXI.Graphics = new PIXI.Graphics();
  globalPlayhead: PIXI.Graphics = new PIXI.Graphics();
  rowLine: PIXI.Graphics = new PIXI.Graphics();


  private timelinesHolder: PIXI.Container = new PIXI.Container();
  private timelineTopBar: TimelineTopBar = new TimelineTopBar();
  private contentsMask = new PIXI.Graphics();
  private clickMethod: Function | null = null;
  private timelinesOffsetY: number = 40;
  private rendering: boolean = false;
  textNames: PIXI.Container[] = [];
  private lastFrame: number = 0;
  private timeCounter: number = 0;
  private animationPlaying: boolean = false;
  private assetNameContainer: PIXI.Container = new PIXI.Container();
  private assetNamesGreyBG: PIXI.Graphics = new PIXI.Graphics();


  private onKeyDownInputBinded: ((key: string) => void) | null = null;
  private onResetToFrameZeroBinded: ((e: any) => void) | null = null;
  private onUndoTimelineChangeBinded: ((e: UndoTimelineChangeData) => void) | null = null;
  private onGlobalCopyBinded: (() => void) | null = null;
  private onGlobalPasteBinded: (() => void) | null = null;
  private onContainerClickedBinded: (() => void) | null = null;
  private onSelectionChangedBinded: (() => void) | null = null;

  private selectionBox: PIXI.Graphics = new PIXI.Graphics();
  private isDrawingSelectionBox: boolean = false;
  private selectionStart: PIXI.Point = new PIXI.Point();
  private onionSkinBtn: PIXI.Graphics | null = null;
  private isScrubbingFromNumbers: boolean = false;
  /** Cursor-tool drag on the frame grid: scrubs frames and layers (see selectCellAt). */
  private isScrubbingGrid: boolean = false;
  private isPanning: boolean = false;
  private panStartX: number = 0;
  private panStartY: number = 0;
  private panStartContentsX: number = 0;
  private panStartContentsY: number = 0;

  // Tool mode
  private currentTool: TimelineTool = TimelineTool.CURSOR;
  private toolButtonsContainer: PIXI.Container = new PIXI.Container();
  private toolButtons: Map<TimelineTool, PIXI.Graphics> = new Map();
  private isTemporaryHandMode: boolean = false;

  // Keyframe-move drag state (KEYFRAME tool mode)
  private _isDraggingKeyframe: boolean = false;
  private _dragKFTimeline: Timeline | null = null;
  private _dragKFTs: TimeLineAsset | null = null;
  private _dragKFController: ContainerController | null = null;
  private _dragKFOriginalFrame: number = -1;
  private _dragKFCurrentFrame: number = -1;
  private _dragKFOriginalSnapshot: Map<number, AssetProps> | null = null;

  // Perf: cue-point rendering cache — only redraw when template/zoom/count changes
  private _lastCueKey: string = "";
  private _lastCuePointCount: number = -1;

  // Perf: reused Points for controlTimelineRendering to avoid per-frame allocations
  private _ptGlobal: PIXI.Point = new PIXI.Point();
  private _ptLocal: PIXI.Point = new PIXI.Point();

  // Perf: dirty-check state for controlTimelineRendering
  private _lastCtrlScrollX: number = NaN;
  private _lastCtrlScrollY: number = NaN;
  private _lastCtrlBgW: number = NaN;
  private _lastCtrlBgH: number = NaN;

  // Perf: dirty-check state for contentsMask and numbersHolder mask
  private _lastMaskBgW: number = NaN;
  private _lastMaskBgH: number = NaN;
  private _lastMaskContentsX: number = NaN;
  private _lastMaskContentsY: number = NaN;


  public static PANEL_NAME: string = "Timeline";


  constructor(panelName: string) {
    super(panelName, true, false);

    this.assetNamesGreyBG = this.assetNameContainer.getChildByName(
      "padding"
    ) as PIXI.Graphics;
    if (!this.assetNamesGreyBG) {
      this.assetNamesGreyBG = new PIXI.Graphics();
      this.assetNamesGreyBG.name = "assetNamesGreyBG";
      this.assetNamesGreyBG.beginFill(StyleUtils.PanelBGColor);
      this.assetNamesGreyBG.drawRect(0, 0, 10, 10);
      this.assetNamesGreyBG.endFill();
    }


    this.setBGSize(500, 200);
    this.view.addChild(this.numbersHolder);
    this.numbersHolder.addChild(this.cuePointHolder);
    this.contents.addChildAt(this.timelinesHolder, 0);
    this.contents.name = "contents";
    this.timelinesHolder.name = "timelinesHolder";
    this.numbersHolder.name = "numbersHolder";
    this.cuePointHolder.name = "cuePointHolder";



    this.timelinesHolder.y = this.timelinesOffsetY;
    this.numbersHolder.y = this.timelinesOffsetY;
    this.clickMethod = this.onLineClicked.bind(this);
    let model = Model.getInstance();

    this.drawTopNumbers();



    this.numbersHolder.visible = false;

    this.view.x = 100;
    this.view.y = 100;


    this.onKeyDownInputBinded = (key: string) => {
      let hierarchy: PIXI.Container[] =
        HierarchyManager.getInstance().getHierarchy();
      if (hierarchy.length === 1) {
        return;
      }
      if (!this.view || this.view.destroyed || !this.view.visible) return;
      if (!model.isInputFocused()) {
        // Cmd/Ctrl combos belong to InputHandler (Cmd+A is Select All, etc.).
        const withCommand = !!(Model.keysPressed[Model.KEYS.COMMAND] || Model.keysPressed[Model.KEYS.CONTROL]);
        const shift = !!Model.keysPressed[Model.KEYS.SHIFT];

        // Frame actions: 4/5/6, plus Adobe Animate's F5 / F6 / Shift+F5.
        // Match on the key that was just pressed (not keysPressed) so holding one
        // key while pressing another doesn't fire the held action again.
        if (!withCommand) {
          if (key === Model.KEYS.FOUR || (key === Model.KEYS.F5 && shift)) {
            this.removeFrame();
          } else if (key === Model.KEYS.FIVE || key === Model.KEYS.F5) {
            this.addFrame();
          } else if (key === Model.KEYS.SIX || key === Model.KEYS.F6) {
            this.addKeyFrame();
          }
        }

        // "All" toggle. Was Space, which is also the pan key (stage and timeline), so
        // every pan flipped it, and key repeat flickered it while Space was held.
        if ((key === "a" || key === "A") && !withCommand && this.view.visible) {
          this.timelineTopBar.toggleApplyToAll();
        }

        if (key === "s" || key === "S") {
          if (this.currentTool === TimelineTool.SELECTION) {
            this.setTool(TimelineTool.CURSOR);
          } else {
            this.setTool(TimelineTool.SELECTION);
          }
        }

        if (key === Model.KEYS.LEFT) {
          model.currentFrame = Math.max(0, model.currentFrame - 1);
          this.frameChange(model.currentFrame === 0);
        }
        if (key === Model.KEYS.RIGHT) {
          model.currentFrame = Math.min(model.timelineLength - 1, model.currentFrame + 1);
          this.frameChange(false);
        }

        // Timeline copy/paste — only active when selection mode is on.
        if (this.currentTool === TimelineTool.SELECTION) {
          if (key === "c" || key === "C") {
            TimelineSelectionManager.getInstance().copySelection();
          }
          if (key === "v" || key === "V") {
            this.pasteFrames();
          }
        }

        if (Model.keysPressed[Model.KEYS.ENTER]) {
          if (this.animationPlaying) {
            this.animationPlaying = false;
            return;
          }
          let lastEnt: PIXI.Container = HierarchyManager.getInstance().getTop();
          let topController: ContainerController = AssetsMap.get(lastEnt) as ContainerController;
          if (!topController) return;
          let len: number = TemplatesManager.getTotalChildrenAnimsLength(
            topController.templateName
          );
          if (len === 0 || len === 1) {
            return;
          }
          this.timeCounter = 0;
          this.lastFrame = len;
          this.animationPlaying = true;
          if (model.currentFrame >= len) {
            model.currentFrame = 0;
          }
        }
      }
    };
    InputHandler.getInstance().addEventListener("keyDown", this.onKeyDownInputBinded);

    this.onGlobalCopyBinded = () => {
      if (!this.view?.visible || !TimelineSelectionManager.selectionModeActive) return;
      TimelineSelectionManager.getInstance().copySelection();
    };
    this.onGlobalPasteBinded = () => {
      if (!this.view?.visible) return;
      if (TimelineSelectionManager.getInstance().getClipboard().length === 0) return;
      this.pasteFrames();
    };
    InputHandler.getInstance().addEventListener("copySelection", this.onGlobalCopyBinded);
    InputHandler.getInstance().addEventListener("pasteSelection", this.onGlobalPasteBinded);

    this.onContainerClickedBinded = () => {
      if (!this.view?.visible || !TimelineSelectionManager.selectionModeActive) return;
      this.setTool(TimelineTool.CURSOR);
      TimelineSelectionManager.getInstance().clearClipboard();
    };
    GlobalEventDispatcher.getInstance().addEventListener("CONTAINER_CLICKED", this.onContainerClickedBinded);

    this.onSelectionChangedBinded = () => {
      if (!this.view?.visible) return;
      this.timelineTopBar.updateCopyPoseState();
    };
    GlobalEventDispatcher.getInstance().addEventListener("SELECTION_CHANGED", this.onSelectionChangedBinded);

    let topBarAsset = this.timelineTopBar.createTopBarMenu(this.bgW);
    this.timelineTopBar.addEventListener("ADD_FRAME", () => {
      if (!this.view || this.view.destroyed || !this.view.visible) return;
      this.addFrame();
    });
    this.timelineTopBar.addEventListener("ADD_KEY_FRAME", () => {
      if (!this.view || this.view.destroyed || !this.view.visible) return;
      this.addKeyFrame();
    });
    this.timelineTopBar.addEventListener("REMOVE_FRAME", () => {
      if (!this.view || this.view.destroyed || !this.view.visible) return;
      this.removeFrame();
    });
    this.timelineTopBar.addEventListener("REVERSE_FRAMES", () => {
      if (!this.view || this.view.destroyed || !this.view.visible) return;
      this.reverseFrames();
    });

    this.timelineTopBar.addEventListener("NUM_FRAMES_CHANGED", () => {
      if (!this.view || this.view.destroyed || !this.view.visible) return;
      Timeline.destroyRectangleBGTexture();
      for (let i = 0; i < this.timelines.length; i++) {
        let timeline = this.timelines[i].timeline;
        timeline.createBigSquareBG();
        timeline.drawAssetOverlay();
      }
      this.drawTopNumbers();
      this.updateVScrollbar(false);
      this.updateHScrollbar(false);
    });
    this.timelineTopBar.addEventListener("EASING_TYPE_CHANGED", (easing: string) => {
      if (!this.view || this.view.destroyed || !this.view.visible) return;
      this.editTargetSpans((ts, key) => {
        const props = ts.getFrame(key);
        if (!props || props.easing === easing) return false;
        props.easing = easing;
        return true;
      });
    });
    this.view.addChild(topBarAsset);
    
    // Create tool buttons after top bar is created
    this.createToolButtons();

    this.onResetToFrameZeroBinded = (e: any) => {
      this.resetToFrameZero();
    };
    GlobalEventDispatcher.getInstance().addEventListener(
      "RESET_TO_FRAME_ZERO",
      this.onResetToFrameZeroBinded
    );

    GlobalEventDispatcher.getInstance().addEventListener("REFRESH_FRAME", this.frameChange.bind(this));

    this.onUndoTimelineChangeBinded = (e: UndoTimelineChangeData) => {
      let controller = e.controller;
      if (!controller || !controller.getView()) return;
      let obj = e.obj;

      let parent = controller.getView()!.parent;
      let parentController = AssetsMap.get(parent) as ContainerController;
      if (parentController) {
        let ts: TimeLineAsset = TemplatesManager.getChildTimeline(
          parentController.templateName,
          controller.getView()!.name!
        ) as TimeLineAsset;

        ts.restoreFramesObject(obj);
        this.getTimelineByController(controller)?.drawAssetOverlay();
        this.frameChange(model.currentFrame === 0);
        this.syncSpanControls();
      }

    };
    GlobalEventDispatcher.getInstance().addEventListener("UNDO_TIMELINE_CHANGE", this.onUndoTimelineChangeBinded);

    // Add mouse event listeners for selection box
    this.timelinesHolder.interactive = true;
    this.timelinesHolder.on(MouseEvents.POINTER_DOWN, this.onTimelinePointerDown.bind(this));
    this.timelinesHolder.on(MouseEvents.POINTER_MOVE, this.onTimelinePointerMove.bind(this));
    this.timelinesHolder.on(MouseEvents.POINTER_UP, this.onTimelinePointerUp.bind(this));
    this.timelinesHolder.on(MouseEvents.POINTER_UP_OUTSIDE, this.onTimelinePointerUp.bind(this));
    
    // Add numbersHolder pointer events for scrubbing the timeline
    this.numbersHolder.interactive = true;
    this.numbersHolder.on(MouseEvents.POINTER_DOWN, this.onNumbersPointerDown.bind(this));
    this.numbersHolder.on(MouseEvents.POINTER_UP, this.onNumbersPointerUp.bind(this));
    this.numbersHolder.on(MouseEvents.POINTER_UP_OUTSIDE, this.onNumbersPointerUp.bind(this));

    //
  }

  private drawTopNumbers(): void {
    // Only destroy PIXI.Text frame-number labels — NOT the persistent
    // cuePointHolder container nor the cached cue-point Graphics object.
    // Destroying those persistent children here was the root cause of the
    // "works on the destroyed graphics" bug in clearCuePoints/drawCuePoints.
    const toDestroy: PIXI.DisplayObject[] = [];
    for (let i = 0; i < this.numbersHolder.children.length; i++) {
      const child = this.numbersHolder.children[i];
      if (child instanceof PIXI.Text) {
        toDestroy.push(child);
      }
    }
    for (const child of toDestroy) {
      child.removeFromParent();
      child.destroy();
    }
    let model = Model.getInstance();
    
    // Create or get the visible grey background
    let greyBG: PIXI.Graphics = (this.numbersHolder as any).greyBG;
    if (!greyBG || greyBG.destroyed) {
      greyBG = new PIXI.Graphics();
      (this.numbersHolder as any).greyBG = greyBG;
      greyBG.name = "numbersGreyBackground";
      this.numbersHolder.addChildAt(greyBG, 0);
    }
    
    // Draw visible grey background
    greyBG.clear();
    greyBG.beginFill(StyleUtils.PanelBGColor);
    greyBG.drawRect(0, 0, model.timelineLength * model.frameWidth, model.frameHeight/2);
    greyBG.endFill();
    
    // Create or get the background graphics for catching mouse events
    let bgGraphics: PIXI.Graphics = (this.numbersHolder as any).bgGraphics;
    if (!bgGraphics || bgGraphics.destroyed) {
      bgGraphics = new PIXI.Graphics();
      (this.numbersHolder as any).bgGraphics = bgGraphics;
      bgGraphics.name = "numbersBackground";
      // Add it at index 1 so it's on top of grey background but behind text labels
      this.numbersHolder.addChildAt(bgGraphics, 1);
    }
    
    // Draw invisible background that covers the entire timeline width for mouse events
    bgGraphics.clear();
    bgGraphics.beginFill(0x000000, 0.01); // Almost transparent so it catches events
    bgGraphics.drawRect(0, 0, model.timelineLength * model.frameWidth, model.frameHeight);
    bgGraphics.endFill();
    
    for (let i = 0; i < model.timelineLength; i += 5) {
      let txtNum = new PIXI.Text(i, StyleUtils.style);
      this.numbersHolder.addChild(txtNum);
      txtNum.x = i * model.frameWidth;
    }
  }

  private createToolButtons(): void {
    this.toolButtonsContainer.name = "toolButtonsContainer";
    
    const tools = [
      { type: TimelineTool.CURSOR, icon: "↖", tooltip: "timelinePanel.cursorTool" },
      { type: TimelineTool.HAND, icon: "✋", tooltip: "timelinePanel.handTool" },
      { type: TimelineTool.SELECTION, icon: "□", tooltip: "timelinePanel.selectionTool" },
      { type: TimelineTool.KEYFRAME, icon: "⇄", tooltip: "timelinePanel.keyframeTool" }
    ];
    
    const buttonSize = 30;
    const buttonSpacing = 5;
    let x = 0; // Start from left edge
    
    tools.forEach((tool, index) => {
      const button = new PIXI.Graphics();
      button.name = `tool_${tool.type}`;
      
      // Draw button background
      this.drawToolButton(button, tool.type === this.currentTool, buttonSize);
      
      // Add icon text
      const iconText = new PIXI.Text(tool.icon, new PIXI.TextStyle({
        fontFamily: 'Arial',
        fontSize: 18,
        fill: 0xFFFFFF,
        align: 'center'
      }));
      iconText.anchor.set(0.5);
      iconText.x = buttonSize / 2;
      iconText.y = buttonSize / 2;
      button.addChild(iconText);
      ComponentUtils.attachToolTip(button, tool.tooltip);
      
      // Position button horizontally
      button.x = x;
      button.y = 0; // 30px buttons are already centered in 30px height
      x += buttonSize + buttonSpacing; // Move x for next button
      
      // Make interactive
      button.interactive = true;
      button.cursor = 'pointer';
      button.on(MouseEvents.CLICK, () => {
        this.setTool(tool.type);
      });
      
      this.toolButtonsContainer.addChild(button);
      this.toolButtons.set(tool.type, button);
    });
    
    // Onion skin toggle button
    const onionBtn = new PIXI.Graphics();
    onionBtn.name = "tool_onionSkin";
    this.drawToolButton(onionBtn, OnionSkin.enabled, buttonSize);
    const onionText = new PIXI.Text("◉", new PIXI.TextStyle({
      fontFamily: "Arial",
      fontSize: 16,
      fill: 0xFFFFFF,
      align: "center",
    }));
    onionText.anchor.set(0.5);
    onionText.x = buttonSize / 2;
    onionText.y = buttonSize / 2;
    onionBtn.addChild(onionText);
    ComponentUtils.attachToolTip(onionBtn, "timelinePanel.onionSkin");
    onionBtn.x = x;
    onionBtn.y = 0;
    x += buttonSize + buttonSpacing;
    onionBtn.interactive = true;
    onionBtn.cursor = "pointer";
    onionBtn.on(MouseEvents.CLICK, () => {
      OnionSkin.enabled = !OnionSkin.enabled;
      if (!OnionSkin.enabled) OnionSkin.clear();
      this.drawToolButton(onionBtn, OnionSkin.enabled, buttonSize);
      const m = Model.getInstance();
      this.frameChange(m.currentFrame === 0);
    });
    this.toolButtonsContainer.addChild(onionBtn);
    this.onionSkinBtn = onionBtn;

    // Calculate total width of tool buttons
    const toolButtonsWidth = x;

    // Add tool buttons container to the top bar's timelineControler at the beginning
    const topBarController = (this.timelineTopBar as any).timelineControler;
    if (topBarController) {
      topBarController.addChildAt(this.toolButtonsContainer, 0);
      
      // Shift all existing children to the right
      for (let i = 1; i < topBarController.children.length; i++) {
        const child = topBarController.children[i];
        child.x += toolButtonsWidth + 10;
      }
    }
  }
  
  private drawToolButton(button: PIXI.Graphics, isSelected: boolean, size: number): void {
    button.clear();
    
    // Background
    button.beginFill(isSelected ? StyleUtils.SelectionBoxColor || 0x4A90E2 : 0x333333);
    button.drawRoundedRect(0, 0, size, size, 4);
    button.endFill();
    
    // Border
    button.lineStyle(1, isSelected ? 0x6AB0F5 : 0x555555);
    button.drawRoundedRect(0, 0, size, size, 4);
  }
  
  private setTool(tool: TimelineTool): void {
    this.currentTool = tool;
    this.updateToolButtonVisuals();

    if (tool !== TimelineTool.SELECTION) {
      TimelineSelectionManager.getInstance().clearSelection();
      this.isDrawingSelectionBox = false;
      this.selectionBox.clear();
      this.selectionBox.removeFromParent();
      this.refreshTimelineDisplay();
    }
    TimelineSelectionManager.selectionModeActive = (tool === TimelineTool.SELECTION);
    this.syncReverseButton();
  }

  private syncReverseButton(): void {
    this.timelineTopBar.setReverseButtonVisible(
      TimelineSelectionManager.getInstance().getSelectionCount() > 0
    );
  }
  
  private updateToolButtonVisuals(): void {
    // Determine which tool should appear selected
    const visualTool = this.isTemporaryHandMode ? TimelineTool.HAND : this.currentTool;
    
    // Update button visuals
    this.toolButtons.forEach((button, buttonTool) => {
      const size = 30;
      this.drawToolButton(button, buttonTool === visualTool, size);
    });
  }

  private drawLockIcon(g: PIXI.Graphics, locked: boolean): void {
    g.clear();
    const col = locked ? 0xFBBB1A : 0x888888;
    const S = 14;
    const cx = S / 2;          // 7
    const bodyW = 10, bodyH = 6;
    const bodyX = (S - bodyW) / 2;  // 2
    const bodyY = S - bodyH;        // 8
    const shackleR = 3;
    const shackleCY = bodyY - shackleR; // 5

    // Shackle
    g.lineStyle(2, col, 1);
    g.moveTo(cx - shackleR, bodyY);
    g.lineTo(cx - shackleR, shackleCY);
    g.arc(cx, shackleCY, shackleR, Math.PI, 0);
    if (locked) {
      g.lineTo(cx + shackleR, bodyY);
    } else {
      // Right leg raised — visually open
      g.lineTo(cx + shackleR, shackleCY - shackleR);
    }

    // Body
    g.lineStyle(0);
    g.beginFill(col);
    g.drawRoundedRect(bodyX, bodyY, bodyW, bodyH, 2);
    g.endFill();
  }

  /**
   * The keyframe spans the Tween dropdown acts on, each named by its starting keyframe:
   * the selected keyframes if there are any, otherwise the span under the playhead on
   * the current layer (on every layer when All is on).
   */
  private getTargetSpans(): { sc: ContainerController; ts: TimeLineAsset; key: number }[] {
    const model = Model.getInstance();
    const lastEnt = HierarchyManager.getInstance().getTop();
    const parentController = AssetsMap.get(lastEnt as PIXI.Container) as ContainerController;
    if (!parentController) return [];
    const spans: { sc: ContainerController; ts: TimeLineAsset; key: number }[] = [];

    const selected = TimelineSelectionManager.getInstance().getSelectedKeyframes();
    if (selected.length > 0) {
      for (const kf of selected) {
        const view = kf.controller.getView();
        if (!view || view.destroyed) continue;
        const ts = TemplatesManager.getChildTimeline(parentController.templateName, view.name!);
        if (ts && ts.getFrame(kf.frameNumber)) spans.push({ sc: kf.controller, ts, key: kf.frameNumber });
      }
      return spans;
    }

    const rows = this.timelineTopBar.applyToAllToggle
      ? this.timelines
      : (this.timelines[model.currentLayer] ? [this.timelines[model.currentLayer]] : []);
    for (const row of rows) {
      const sc = row.timeline.sc;
      const view = sc?.getView();
      if (!sc || !view) continue;
      const ts = TemplatesManager.getChildTimeline(parentController.templateName, view.name!);
      const props = ts?.getPrevKeyFrame(model.currentFrame);
      if (ts && props) spans.push({ sc, ts, key: props.startFrame });
    }
    return spans;
  }

  /**
   * Runs `edit` on every target span (see getTargetSpans). `edit` returns true when it
   * changed something. Each changed layer gets one undo snapshot taken before its first
   * edit; the rows are redrawn and the Tween dropdown re-synced.
   */
  private editTargetSpans(edit: (ts: TimeLineAsset, key: number) => boolean): void {
    const model = Model.getInstance();
    const snapshots = new Map<TimeLineAsset, { sc: ContainerController; before: Map<number, AssetProps> }>();
    for (const span of this.getTargetSpans()) {
      const before = snapshots.has(span.ts) ? null : span.ts.duplicateFramesObject();
      if (!edit(span.ts, span.key)) continue;
      if (before) snapshots.set(span.ts, { sc: span.sc, before });
    }
    if (snapshots.size === 0) {
      this.syncSpanControls();
      return;
    }
    for (const { sc, before } of snapshots.values()) {
      UndoManager.addFunction({
        type: UndoTaskType.UNDO_TIMELINE_CHANGE,
        timestamp: Date.now(),
        data: { controller: sc, obj: before } as UndoTimelineChangeData,
      });
      this.getTimelineByController(sc)?.drawAssetOverlay();
    }
    model.unsavedChanges = true;
    this.frameChange(model.currentFrame === 0);
    this.syncSpanControls();
  }

  /** Shows the easing of the first target span in the Tween dropdown. */
  private syncSpanControls(): void {
    const span = this.getTargetSpans()[0];
    if (!span) return;
    const props = span.ts.getFrame(span.key);
    if (!props) return;
    this.timelineTopBar.showSpan(props.easing);
  }

  addKeyFrame() {
    let model = Model.getInstance();
    if (this.timelineTopBar.applyToAllToggle) {
      for (let i = 0; i < this.timelines.length; i++) {
        this.timelines[i].timeline.addKeyFrame(model.currentFrame);
      }
      this.frameChange(model.currentFrame === 0);
    }
    else {
      if (this.timelines[model.currentLayer]) {
        this.timelines[model.currentLayer].timeline.addKeyFrame(model.currentFrame);
        this.frameChange(model.currentFrame === 0);
      }
    }
  }

  addFrame() {
    let model = Model.getInstance();
    if (this.timelineTopBar.applyToAllToggle) {
      for (let i = 0; i < this.timelines.length; i++) {
        this.timelines[i].timeline.addFrame(model.currentFrame);
      }
      this.frameChange(model.currentFrame === 0);
    }
    else {
      if (this.timelines[model.currentLayer]) {
        this.timelines[model.currentLayer].timeline.addFrame(model.currentFrame);
        this.frameChange(model.currentFrame === 0);
      }
    }
  }

  /** Set the timeline length (clamped to model min/max); returns the length applied. */
  public setTimelineLength(frames: number): number {
    return this.timelineTopBar.setTimelineLength(frames);
  }

  public getTimelineByController(controller: BaseController): Timeline | null {
    for (let i = 0; i < this.timelines.length; i++) {
      if (this.timelines[i].timeline.sc === controller) {
        return this.timelines[i].timeline;
      }
    }
    return null;
  }

  override show(): void {
    super.show();
    this.render();
  }

  removeFrame() {
    let model = Model.getInstance();

    if (this.timelineTopBar.applyToAllToggle) {
      for (let i = 0; i < this.timelines.length; i++) {
        this.timelines[i].timeline.removeFrame(model.currentFrame);
      }
      this.frameChange(model.currentFrame === 0);
    }
    else {
      if (this.timelines[model.currentLayer]) {
        this.timelines[model.currentLayer].timeline.removeFrame(model.currentFrame);
        this.frameChange(model.currentFrame === 0);
      }
    }
  }

  public override setBGSize(_width: number, _height: number) {
    super.setBGSize(_width, _height);
    this.timelineTopBar?.setBGSize(_width, _height);
  }

  // Selection box methods
  private onTimelinePointerDown(event: PIXI.FederatedPointerEvent): void {
    let model = Model.getInstance();

    if (event.button === 2 && this.currentTool === TimelineTool.SELECTION) {
      TimelineSelectionManager.getInstance().clearSelection();
      this.syncReverseButton();
      this.refreshTimelineDisplay();
      return;
    }

    // Check if spacebar is held (temporary hand mode in cursor mode)
    const isSpacebarPanning = Model.keysPressed[Model.KEYS.SPACE] && this.currentTool === TimelineTool.CURSOR;

    // If in hand mode or spacebar panning, start panning
    if (this.currentTool === TimelineTool.HAND || isSpacebarPanning) {
      this.isPanning = true;
      this.panStartX = event.global.x;
      this.panStartY = event.global.y;
      this.panStartContentsX = this.contents.x;
      this.panStartContentsY = this.contents.y;
      document.body.style.cursor = "grabbing";

      if (isSpacebarPanning) {
        this.isTemporaryHandMode = true;
        this.updateToolButtonVisuals();
      }
      return;
    }

    if (this.currentTool === TimelineTool.SELECTION) {
      model.timelineHeadMoving = false;
      this.isDrawingSelectionBox = true;
      this.selectionStart = this.timelinesHolder.toLocal(new PIXI.Point(event.global.x, event.global.y));

      if (!event.shiftKey) {
        TimelineSelectionManager.getInstance().clearSelection();
      }

      this.selectionBox.clear();
      this.timelinesHolder.addChild(this.selectionBox);
      return;
    }

    // Cursor mode: don't interfere if scrubbing from numbersHolder
    if (this.isScrubbingFromNumbers) {
      return;
    }

    // Cursor mode: a press on the grid picks that cell; keep dragging to scrub.
    if (this.currentTool === TimelineTool.CURSOR) {
      this.selectCellAt(event.global.x, event.global.y);
      this.isScrubbingGrid = true;
      model.timelineHeadMoving = true;
      return;
    }

    // KEYFRAME mode: start keyframe-move drag
    if (this.currentTool === TimelineTool.KEYFRAME) {
      const local = this.timelinesHolder.toLocal(new PIXI.Point(event.global.x, event.global.y));
      const hit = this._findKeyframeBlockHit(local);
      if (hit) {
        this._isDraggingKeyframe = true;
        this._dragKFTimeline = hit.timeline;
        this._dragKFTs = hit.ts;
        this._dragKFController = hit.controller;
        this._dragKFOriginalFrame = hit.frameNumber;
        this._dragKFCurrentFrame = hit.frameNumber;
        this._dragKFOriginalSnapshot = hit.ts.duplicateFramesObject();
        model.timelineHeadMoving = false;
        document.body.style.cursor = 'grabbing';
      } else {
        this.selectCellAt(event.global.x, event.global.y);
        this.isScrubbingGrid = true;
        model.timelineHeadMoving = true;
      }
    }
  }

  /** Frame column under a global x, clamped to the timeline. */
  private frameAtGlobalX(globalX: number): number {
    const model = Model.getInstance();
    const local = this.timelines[0].timeline.timelineHolder.toLocal(new PIXI.Point(globalX, 0));
    let col = Math.floor(local.x / model.frameWidth);
    return Math.max(0, Math.min(model.timelineLength - 1, col));
  }

  /**
   * Cursor-tool press or drag on the frame grid: moves the playhead to that frame, makes
   * that row the current layer and selects its object on stage.
   * While dragging (`scrubbing`), the row is clamped to the first/last layer, nothing
   * happens until the cell changes, and the object is only re-selected when the row
   * changes, so the stage selection isn't reset on every tick.
   */
  private selectCellAt(globalX: number, globalY: number, scrubbing: boolean = false): void {
    if (this.timelines.length === 0) return;
    const model = Model.getInstance();
    const local = this.timelinesHolder.toLocal(new PIXI.Point(globalX, globalY));
    let row = -1;
    for (let i = 0; i < this.timelines.length; i++) {
      const rowY = this.timelines[i].timeline.view.y;
      if (local.y >= rowY && local.y < rowY + model.frameHeight) {
        row = i;
        break;
      }
    }
    if (row === -1) {
      if (!scrubbing) return; // a click below the last row / in the gaps: ignore
      row = local.y < this.timelines[0].timeline.view.y ? 0 : this.timelines.length - 1;
    }

    const frame = this.frameAtGlobalX(globalX);
    const rowChanged = row !== model.currentLayer;
    if (scrubbing && !rowChanged && frame === model.currentFrame) return;

    model.currentFrame = frame;
    model.currentLayer = row;
    this.placehead.y = this.timelines[row].timeline.view.y;

    if (scrubbing && !rowChanged) {
      this.frameChange(model.currentFrame === 0);
      this.syncSpanControls();
      return;
    }

    // Select that layer's object on stage (same as clicking the row name), so it can be dragged right away.
    const controller = this.getCurrentController();
    if (controller && controller.getView()) {
      if (!Model.keysPressed[Model.KEYS.SHIFT]) {
        SelectionManager.getInstance().clearDragTargets();
        this.onUnHighlightAll();
      }
      controller.setSelected(false);
      this.select(controller.getView()!, true);
    }
    this.frameChange(model.currentFrame === 0);
    this.syncSpanControls();
  }

  onUnHighlightAll() {
    for (let i = 0; i < this.timelines.length; i++) {
      this.timelines[i].txt.style = StyleUtils.style;
    }
  }

  private onLineClicked(event: any): void {
    // Handle timeline row name click
    // The ContainerController is stored in (event.target as any).sc
    const sc = (event.target as any).sc;
    const asset = (event.target as any).connectedAsset;
    const textTarget = event.target as PIXI.Text;
    
    if (sc && asset) {
      // Clear highlights if shift is not held
      if (!Model.keysPressed[Model.KEYS.SHIFT]) {
        this.onUnHighlightAll();
      }
      
      // Select the asset
      sc.setSelected(false);
      
      // Highlight the text
      textTarget.style = StyleUtils.styleSelected;
    }
  }

  public selectTimelineTexts(assets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets()) {
    // Clear all highlights first unless shift is held
    if (!Model.keysPressed[Model.KEYS.SHIFT]) {
      this.onUnHighlightAll();
    }
    
    // Highlight texts for selected assets
    for (let asset of assets) {
      for (let i = 0; i < this.timelines.length; i++) {
        const timeline = this.timelines[i];
        if (timeline.timeline.sc?.getView() === asset) {
          timeline.txt.style = StyleUtils.styleSelected;
        }
      }
    }
  }

  private onTimelineTextPointerOver(event: any): void {
    let target = event.target as PIXI.Text;
    const asset = (target as any).connectedAsset as PIXI.Container;
    if (asset) {
      GraphicsController.hoverHighlightTarget = asset;
    }
  }

  private onTimelineTextPointerOut(event: any): void {
    GraphicsController.hoverHighlightTarget = null;
  }

  select(target: any, ...args: any[]) {
    const targets: PIXI.Container[] = Array.isArray(target)
      ? target
      : (target ? [target] : []);
    this.selectTimelineTexts(targets);
  }

  reset() {
    // TODO: implement timeline reset logic
    this.onUnHighlightAll();
  }

  public override destroy(): void {
    if (this.onKeyDownInputBinded) {
      InputHandler.getInstance().removeEventListener("keyDown", this.onKeyDownInputBinded);
      this.onKeyDownInputBinded = null;
    }
    if (this.onGlobalCopyBinded) {
      InputHandler.getInstance().removeEventListener("copySelection", this.onGlobalCopyBinded);
      this.onGlobalCopyBinded = null;
    }
    if (this.onGlobalPasteBinded) {
      InputHandler.getInstance().removeEventListener("pasteSelection", this.onGlobalPasteBinded);
      this.onGlobalPasteBinded = null;
    }
    if (this.onContainerClickedBinded) {
      GlobalEventDispatcher.getInstance().removeEventListener("CONTAINER_CLICKED", this.onContainerClickedBinded);
      this.onContainerClickedBinded = null;
    }
    if (this.onSelectionChangedBinded) {
      GlobalEventDispatcher.getInstance().removeEventListener("SELECTION_CHANGED", this.onSelectionChangedBinded);
      this.onSelectionChangedBinded = null;
    }
    if (this.onResetToFrameZeroBinded) {
      GlobalEventDispatcher.getInstance().removeEventListener("RESET_TO_FRAME_ZERO", this.onResetToFrameZeroBinded);
      this.onResetToFrameZeroBinded = null;
    }
    if (this.onUndoTimelineChangeBinded) {
      GlobalEventDispatcher.getInstance().removeEventListener("UNDO_TIMELINE_CHANGE", this.onUndoTimelineChangeBinded);
      this.onUndoTimelineChangeBinded = null;
    }
    this.removeAssets();
    this.timelineTopBar.destroy();
    
    this.selectionBox.clear();
    this.selectionBox.removeFromParent();
    OnionSkin.clear();

    // Remove event listeners
    if (this.timelinesHolder && !this.timelinesHolder.destroyed) {
      this.timelinesHolder.off(MouseEvents.POINTER_DOWN);
      this.timelinesHolder.off(MouseEvents.POINTER_MOVE);
      this.timelinesHolder.off(MouseEvents.POINTER_UP);
      this.timelinesHolder.off(MouseEvents.POINTER_UP_OUTSIDE);
    }
    
    if (this.numbersHolder && !this.numbersHolder.destroyed) {
      this.numbersHolder.off(MouseEvents.POINTER_DOWN);
      this.numbersHolder.off(MouseEvents.POINTER_UP);
      this.numbersHolder.off(MouseEvents.POINTER_UP_OUTSIDE);
      
      // Clean up numbersHolder mask
      if (this.numbersHolder.mask && !((this.numbersHolder.mask as PIXI.Graphics).destroyed)) {
        const mask = this.numbersHolder.mask as PIXI.Graphics;
        mask.removeFromParent();
        mask.destroy();
        this.numbersHolder.mask = null;
      }
    }

    super.destroy();
  }

  // ── Keyframe-move helpers ────────────────────────────────────────────────

  private _cloneAssetProps(src: AssetProps): AssetProps {
    const dst = new AssetProps();
    dst.x = src.x; dst.y = src.y; dst.rotation = src.rotation;
    dst.scaleX = src.scaleX; dst.scaleY = src.scaleY; dst.alpha = src.alpha;
    dst.pivotX = src.pivotX; dst.pivotY = src.pivotY;
    dst.startFrame = src.startFrame; dst.endFrame = src.endFrame;
    dst.easing = src.easing; dst.skewX = src.skewX; dst.skewY = src.skewY;
    dst.hasExplicitSkew = src.hasExplicitSkew;
    return dst;
  }

  private _cloneFramesMap(src: Map<number, AssetProps>): Map<number, AssetProps> {
    const result = new Map<number, AssetProps>();
    src.forEach((props, key) => result.set(key, this._cloneAssetProps(props)));
    return result;
  }

  // Returns the keyframe block (excluding frame 0) that contains localPt.
  private _findKeyframeBlockHit(localPt: PIXI.Point): {
    timeline: Timeline; ts: TimeLineAsset;
    controller: ContainerController; frameNumber: number; props: AssetProps;
  } | null {
    const model = Model.getInstance();
    const lastEnt = HierarchyManager.getInstance().getTop();
    const parentController = AssetsMap.get(lastEnt as PIXI.Container) as ContainerController;
    if (!parentController) return null;

    for (let i = 0; i < this.timelines.length; i++) {
      const tl = this.timelines[i].timeline;
      const rowY = tl.view.y;
      const rowH = model.frameHeight;
      if (localPt.y < rowY || localPt.y > rowY + rowH) continue;

      const sc = tl.sc as ContainerController | null;
      if (!sc || !sc.getView()) continue;

      const ts = TemplatesManager.getChildTimeline(parentController.templateName, sc.getView()!.name!);
      if (!ts) continue;

      const startX = tl.view.x + tl.timelineHolder.x;
      for (const [frameNum, props] of ts.getAllFrames()) {
        if (frameNum === 0) continue; // frame 0 is never draggable
        const blockLeft = startX + frameNum * model.frameWidth;
        const blockRight = startX + (props.endFrame + 1) * model.frameWidth;
        if (localPt.x >= blockLeft && localPt.x < blockRight) {
          return { timeline: tl, ts, controller: sc, frameNumber: frameNum, props };
        }
      }
    }
    return null;
  }

  // Live-preview map during drag: keeps all KFs but moves the dragged one.
  private _buildKeyframeDragPreview(
    originalSnapshot: Map<number, AssetProps>,
    originalFrame: number,
    currentFrame: number
  ): Map<number, AssetProps> {
    const preview = this._cloneFramesMap(originalSnapshot);
    const originalProps = preview.get(originalFrame);
    if (!originalProps) return preview;

    preview.delete(originalFrame);

    // Find previous KF (largest key < currentFrame in preview)
    const prevKey = [...preview.keys()].filter(k => k < currentFrame).sort((a, b) => b - a)[0];
    if (prevKey !== undefined) {
      preview.get(prevKey)!.endFrame = currentFrame - 1;
    }

    // Find next KF after currentFrame in the preview (includes "passed-through" KFs still visible in preview)
    const nextKey = [...preview.keys()].filter(k => k > currentFrame).sort((a, b) => a - b)[0];

    // If a subsequent KF exists, stretch to fill up to it; otherwise keep original range size
    const originalRange = originalProps.endFrame - originalFrame;
    const newEndFrame = nextKey !== undefined
      ? nextKey - 1
      : currentFrame + originalRange;

    const movedProps = this._cloneAssetProps(originalProps);
    movedProps.startFrame = currentFrame;
    movedProps.endFrame = Math.max(currentFrame, newEndFrame);
    preview.set(currentFrame, movedProps);

    return preview;
  }

  // Final map on mouse-up: removes all KFs passed through and absorbs their range.
  private _applyKeyframeDragFinal(
    ts: TimeLineAsset,
    originalSnapshot: Map<number, AssetProps>,
    originalFrame: number,
    newFrame: number
  ): void {
    const finalMap = this._cloneFramesMap(originalSnapshot);
    const originalProps = finalMap.get(originalFrame);
    if (!originalProps) return;

    finalMap.delete(originalFrame);

    const lo = Math.min(originalFrame, newFrame);
    const hi = Math.max(originalFrame, newFrame);
    const originalRange = originalProps.endFrame - originalFrame;
    // Base end frame preserves the original range size, matching the live preview
    let maxRemovedEndFrame = newFrame + originalRange;

    // Remove all KFs strictly between lo and hi, plus any KF at newFrame itself
    for (const k of [...finalMap.keys()]) {
      if ((k > lo && k < hi) || k === newFrame) {
        maxRemovedEndFrame = Math.max(maxRemovedEndFrame, finalMap.get(k)!.endFrame);
        finalMap.delete(k);
      }
    }

    // Adjust the preceding KF's endFrame
    const prevKey = [...finalMap.keys()].filter(k => k < newFrame).sort((a, b) => b - a)[0];
    if (prevKey !== undefined) {
      finalMap.get(prevKey)!.endFrame = newFrame - 1;
    }

    // Place moved KF, capped by the next KF that remains and by the timeline length
    const model = Model.getInstance();
    const nextKey = [...finalMap.keys()].filter(k => k > newFrame).sort((a, b) => a - b)[0];
    const movedProps = this._cloneAssetProps(originalProps);
    movedProps.startFrame = newFrame;
    movedProps.endFrame = Math.min(
      model.timelineLength - 1,
      nextKey !== undefined ? nextKey - 1 : maxRemovedEndFrame
    );
    finalMap.set(newFrame, movedProps);

    ts.restoreFramesObject(finalMap);
  }

  // Selection box and interaction methods
  private onTimelinePointerMove(event: PIXI.FederatedPointerEvent): void {
    let model = Model.getInstance();

    // KEYFRAME mode: handle active drag
    if (this._isDraggingKeyframe && this._dragKFTimeline && this._dragKFTs && this._dragKFOriginalSnapshot) {
      const local = this.timelinesHolder.toLocal(new PIXI.Point(event.global.x, event.global.y));
      const startX = this._dragKFTimeline.view.x + this._dragKFTimeline.timelineHolder.x;
      const mouseFrame = Math.min(model.timelineLength - 1, Math.max(1, Math.floor((local.x - startX) / model.frameWidth)));
      if (mouseFrame !== this._dragKFCurrentFrame) {
        this._dragKFCurrentFrame = mouseFrame;
        const previewMap = this._buildKeyframeDragPreview(
          this._dragKFOriginalSnapshot, this._dragKFOriginalFrame, mouseFrame
        );
        this._dragKFTs.restoreFramesObject(previewMap);
        this._dragKFTimeline.drawAssetOverlay();
      }
      return;
    }

    // Handle panning
    if (this.isPanning) {
      const deltaX = event.global.x - this.panStartX;
      const deltaY = event.global.y - this.panStartY;
      
      const newX = this.panStartContentsX + deltaX;
      const newY = this.panStartContentsY + deltaY;
      
      // Calculate the actual scrollable width based on timeline length
      let totalContentWidth = this.contents.width;
      if (this.timelines[0]) {
        const startX = this.timelines[0].timeline.view.x + this.timelines[0].timeline.timelineHolder.x;
        const timelineWidth = model.timelineLength * model.frameWidth;
        totalContentWidth = startX + timelineWidth;
      }
      
      const maxX = 0;
      const minX = -(totalContentWidth - this.bgW);
      const maxY = 0;
      const minY = -(this.timelinesHolder.height - this.bgH + 100);
      
      this.contents.x = Math.max(minX, Math.min(maxX, newX));
      this.contents.y = Math.max(minY, Math.min(maxY, newY));
      
      this.updateVScrollbar(false);
      this.updateHScrollbar(false);
      return;
    }
    
    if (this.isDrawingSelectionBox) {
      model.timelineHeadMoving = false;
      this.drawSelectionBox(event);
      return;
    }

    // KEYFRAME mode: show grab cursor when hovering over a draggable block
    if (this.currentTool === TimelineTool.KEYFRAME && !this._isDraggingKeyframe) {
      const local = this.timelinesHolder.toLocal(new PIXI.Point(event.global.x, event.global.y));
      const hit = this._findKeyframeBlockHit(local);
      document.body.style.cursor = hit ? 'grab' : '';
    }
  }

  // Numbers row pointer events for scrubbing
  private onNumbersPointerDown(event: PIXI.FederatedPointerEvent): void {
    let model = Model.getInstance();
    
    // Timeline keyframe selection is temporarily disabled.
    // if (event.button === 2) {
    //   TimelineSelectionManager.getInstance().clearSelection();
    //   this.refreshTimelineDisplay();
    //   return;
    // }
    
    // Check if spacebar is held (temporary hand mode)
    const isSpacebarPanning = Model.keysPressed[Model.KEYS.SPACE] && this.currentTool === TimelineTool.CURSOR;
    
    // If in hand mode or spacebar panning, start panning
    if (this.currentTool === TimelineTool.HAND || isSpacebarPanning) {
      this.isPanning = true;
      this.panStartX = event.global.x;
      this.panStartY = event.global.y;
      this.panStartContentsX = this.contents.x;
      this.panStartContentsY = this.contents.y;
      document.body.style.cursor = 'grabbing';
      
      // Temporarily highlight hand button if using spacebar
      if (isSpacebarPanning) {
        this.isTemporaryHandMode = true;
        this.updateToolButtonVisuals();
      }
      return;
    }
    
    // In cursor mode, enable timeline scrubbing
    if (this.currentTool === TimelineTool.CURSOR) {
      this.isScrubbingFromNumbers = true;
      model.timelineHeadMoving = true;
    }
  }

  private onNumbersPointerUp(event: PIXI.FederatedPointerEvent): void {
    let model = Model.getInstance();
    // Disable timeline scrubbing
    this.isScrubbingFromNumbers = false;
    model.timelineHeadMoving = false;
    // Disable panning and restore cursor
    if (this.isPanning) {
      document.body.style.cursor = 'default';
      
      // Restore cursor button if was in temporary hand mode
      if (this.isTemporaryHandMode) {
        this.isTemporaryHandMode = false;
        this.updateToolButtonVisuals();
      }
    }
    this.isPanning = false;
  }

  private onTimelinePointerUp(event: PIXI.FederatedPointerEvent): void {
    let model = Model.getInstance();
    if (this.isScrubbingGrid) {
      this.isScrubbingGrid = false;
      model.timelineHeadMoving = false;
    }

    // KEYFRAME mode: finalize keyframe-move drag
    if (this._isDraggingKeyframe) {
      if (this._dragKFTs && this._dragKFController && this._dragKFOriginalSnapshot) {
        const finalFrame = Math.min(model.timelineLength - 1, Math.max(1, this._dragKFCurrentFrame));
        if (finalFrame !== this._dragKFOriginalFrame) {
          this._applyKeyframeDragFinal(
            this._dragKFTs, this._dragKFOriginalSnapshot,
            this._dragKFOriginalFrame, finalFrame
          );
          UndoManager.addFunction({
            type: UndoTaskType.UNDO_TIMELINE_CHANGE,
            timestamp: Date.now(),
            data: { controller: this._dragKFController, obj: this._dragKFOriginalSnapshot } as UndoTimelineChangeData,
          });
          model.unsavedChanges = true;
        } else {
          this._dragKFTs.restoreFramesObject(this._dragKFOriginalSnapshot);
        }
        if (this._dragKFTimeline) {
          this._dragKFTimeline.drawAssetOverlay();
        }
        this.frameChange(model.currentFrame === 0);
      }
      this._isDraggingKeyframe = false;
      this._dragKFTimeline = null;
      this._dragKFTs = null;
      this._dragKFController = null;
      this._dragKFOriginalFrame = -1;
      this._dragKFCurrentFrame = -1;
      this._dragKFOriginalSnapshot = null;
      document.body.style.cursor = '';
      return;
    }

    // Stop panning and restore cursor
    if (this.isPanning) {
      this.isPanning = false;
      document.body.style.cursor = 'default';
      
      // Restore cursor button if was in temporary hand mode
      if (this.isTemporaryHandMode) {
        this.isTemporaryHandMode = false;
        this.updateToolButtonVisuals();
      }
      return;
    }
    
    if (this.isDrawingSelectionBox) {
      this.finalizeKeyframeSelection(event);
      this.selectionBox.clear();
      this.selectionBox.removeFromParent();
      this.isDrawingSelectionBox = false;
      model.timelineHeadMoving = false;
      this.refreshTimelineDisplay();
    }
    this.isDrawingSelectionBox = false;
  }

  private drawSelectionBox(event: PIXI.FederatedPointerEvent): void {
    const cur = this.timelinesHolder.toLocal(new PIXI.Point(event.global.x, event.global.y));
    const x = Math.min(this.selectionStart.x, cur.x);
    const y = Math.min(this.selectionStart.y, cur.y);
    const w = Math.abs(cur.x - this.selectionStart.x);
    const h = Math.abs(cur.y - this.selectionStart.y);
    this.selectionBox.clear();
    this.selectionBox.lineStyle(1, StyleUtils.SelectionBoxColor, 1);
    this.selectionBox.beginFill(StyleUtils.SelectionBoxColor, 0.2);
    this.selectionBox.drawRect(x, y, w, h);
    this.selectionBox.endFill();
  }

  private finalizeKeyframeSelection(event: PIXI.FederatedPointerEvent): void {
    const model = Model.getInstance();
    const cur = this.timelinesHolder.toLocal(new PIXI.Point(event.global.x, event.global.y));
    const x1 = Math.min(this.selectionStart.x, cur.x);
    const y1 = Math.min(this.selectionStart.y, cur.y);
    const x2 = Math.max(this.selectionStart.x, cur.x);
    const y2 = Math.max(this.selectionStart.y, cur.y);

    const lastEnt = HierarchyManager.getInstance().getTop();
    const parentController = AssetsMap.get(lastEnt) as ContainerController;
    if (!parentController) return;

    for (let i = 0; i < this.timelines.length; i++) {
      const timeline = this.timelines[i].timeline;
      const rowY = timeline.view.y;
      const rowH = model.frameHeight;
      // Skip rows whose Y range doesn't overlap the selection box.
      if (rowY + rowH < y1 || rowY > y2) continue;

      const sc = timeline.sc;
      if (!sc || !sc.getView()) continue;

      const ts = TemplatesManager.getChildTimeline(parentController.templateName, sc.getView()!.name!);
      if (!ts) continue;

      const startX = timeline.view.x + timeline.timelineHolder.x;
      ts.getAllFrames().forEach((assetProps: AssetProps, frameNumber: number) => {
        // Select if the keyframe RANGE overlaps the selection box X span.
        const kfStartX = startX + frameNumber * model.frameWidth;
        const kfEndX = startX + (assetProps.endFrame + 1) * model.frameWidth;
        if (kfEndX >= x1 && kfStartX <= x2) {
          TimelineSelectionManager.getInstance().addKeyframe(sc!, frameNumber, assetProps);
        }
      });
    }
    this.syncReverseButton();
    this.syncSpanControls();
  }

  private refreshTimelineDisplay(): void {
    for (let i = 0; i < this.timelines.length; i++) {
      this.timelines[i].timeline.drawAssetOverlay();
    }
  }

  override scrollX(posX: number, content: PIXI.Container): void {
    if (this.timelinesHolder && this.timelines[0]) {
      let model = Model.getInstance();
      let startX =
        this.timelines[0].timeline.view.x +
        this.timelines[0].timeline.timelineHolder.x;
      
      // Calculate the actual scrollable width based on timeline length
      const timelineWidth = model.timelineLength * model.frameWidth;
      const totalContentWidth = startX + timelineWidth;
      
      // Only scroll if content is wider than panel
      if (this.bgW >= totalContentWidth) {
        this.contents.x = 0;
        this.horizontalScrollbar.visible = false;
        return;
      }
      
      // Calculate scroll position directly based on the scrollbar position
      let scrollbarX = this.horizontalScrollbar.x - posX;
      if (scrollbarX < 0) {
        scrollbarX = 0;
      }
      if (scrollbarX > this.bgW - this.vsbw) {
        scrollbarX = this.bgW - this.vsbw;
      }
      
      const scrollPercentage = scrollbarX / (this.bgW - this.vsbw - this.horizontalScrollbar.width);
      const scrollAmount = -scrollPercentage * (totalContentWidth - this.bgW);
      
      // Apply scroll to contents container
      this.contents.x = scrollAmount;
      
      // Position numbersHolder to align with timeline
      this.numbersHolder.x = startX;
      
      // Update scrollbar position
      this.horizontalScrollbar.x = scrollbarX;
      if (this.horizontalScrollbar.x < 0) {
        this.horizontalScrollbar.x = 0;
      }
      
      // Ensure we don't scroll past the end
      if (this.contents.x + totalContentWidth < this.bgW) {
        this.contents.x = this.bgW - totalContentWidth;
      }
      
      // Show scrollbar
      this.horizontalScrollbar.visible = true;
      
      return;
    }
    super.scrollX(posX);
  }

  override updateHScrollbar(scrollContent: boolean = true): void {
    if (this.timelinesHolder && this.timelines[0]) {
      let model = Model.getInstance();
      let posX = model.mouseX - this.view.x + this.horizontalScrollbarOffset;
      if (posX < 0) {
        posX = 0;
      }
      if (posX > this.bgW - this.vsbw) {
        posX = this.bgW - this.vsbw;
      }

      let startX =
        this.timelines[0].timeline.view.x +
        this.timelines[0].timeline.timelineHolder.x;
      
      // Calculate the actual scrollable width based on timeline length
      const timelineWidth = model.timelineLength * model.frameWidth;
      const totalContentWidth = startX + timelineWidth;

      const scrollPercentage =
        posX / (this.bgW - this.vsbw - this.horizontalScrollbar.width);
      
      if (scrollContent) {
        this.contents.x = -scrollPercentage * (totalContentWidth - this.bgW);
        
        // Ensure we don't scroll past the end
        if (this.contents.x + totalContentWidth < this.bgW) {
          this.contents.x = this.bgW - totalContentWidth;
        }
        
        // Position numbersHolder to align with timeline
        this.numbersHolder.x = startX;
      }

      this.horizontalScrollbar.x = posX;
      if (this.horizontalScrollbar.x < 0) {
        this.horizontalScrollbar.x = 0;
      }
      
      return;
    }
    super.updateHScrollbar(scrollContent);
  }

  private removeAssets(): void {
    // Reset onion skin state and tool before clearing assets.
    if (OnionSkin.enabled) {
      OnionSkin.enabled = false;
      if (this.onionSkinBtn && !this.onionSkinBtn.destroyed) {
        this.drawToolButton(this.onionSkinBtn, false, 30);
      }
    }
    if (this.currentTool !== TimelineTool.CURSOR) {
      this.setTool(TimelineTool.CURSOR);
    }
    OnionSkin.clear();
    // Properly destroy every Timeline instance so all nested PIXI objects
    // (frame sprites, circle graphics, background sprites, containers) are
    // freed and GPU memory is released.  Simply clearing this.timelines or
    // calling removeAllListenersRecursive without {children:true} on the
    // holder leaves all nested display-objects alive and leaks GPU memory.
    for (let i = 0; i < this.timelines.length; i++) {
      this.timelines[i].timeline.destroy();
    }
    this.timelines = [];

    // Safety: clear any remaining children from the holder (e.g. placehead /
    // globalPlayhead that may still be parented here before being re-added).
    // Do NOT destroy them — they are reused across renders.
    if (this.placehead && !this.placehead.destroyed) this.placehead.removeFromParent();
    if (this.globalPlayhead && !this.globalPlayhead.destroyed) this.globalPlayhead.removeFromParent();

    // Clean up text-name labels and lock-button sprites in assetNameContainer.
    // These are NOT children of timelinesHolder so they would otherwise
    // accumulate every render cycle when timeline is not shown.
    while (this.textNames.length > 0) {
      const txt = this.textNames[0];
      txt.removeAllListeners();
      txt.removeFromParent();
      if (!txt.destroyed) txt.destroy();
      this.textNames.shift();
    }

    this.numbersHolder.visible = false;
  }

  private renderInner() {
    if (!this.view || this.view.destroyed || !this.view.visible) return;
    this.assetNameContainer.y = 0;
    this.removeAssets();
    let model = Model.getInstance();
    let x = 20;
    let y = 20;
    let exist = false;

    let lastEnt: PIXI.Container = HierarchyManager.getInstance().getTop();
    let n = 0;
    while (this.textNames.length > 0) {
      let txt: PIXI.Container = this.textNames[0];
      txt.removeAllListeners();
      txt.removeFromParent();
      txt.destroy();
      this.textNames.shift();
    }
    if (!this.placehead || this.placehead.destroyed) {
      this.placehead = new PIXI.Graphics();
    }
    if (!this.globalPlayhead || this.globalPlayhead.destroyed) {
      this.globalPlayhead = new PIXI.Graphics();
    }

    this.timelinesHolder.addChild(this.placehead);
    this.placehead.clear();
    this.placehead.lineStyle(1, 0x000000, 1);
    this.placehead.beginFill(StyleUtils.TimelinePlaceHeadColor);
    this.placehead.drawRect(0, 0, model.frameWidth, model.frameHeight); // x, y, width, height
    this.placehead.endFill();
    this.placehead.alpha = 0.5;
    this.textNames = [];
    this.assetNameContainer.addChild(this.assetNamesGreyBG);
    for (let j = lastEnt.children.length - 1; j >= 0; j--) {
      let child: PIXI.DisplayObject = lastEnt.children[j];
      if (child instanceof PIXI.Graphics) {
        continue;
      }

      let c1: PIXI.Container = child as PIXI.Container;
      let sc: BaseController | null = AssetsMap.get(c1!) ?? null;
      if (!sc) {
        return;
      }
      let timeline: Timeline = new Timeline(
        c1.name || "layer_" + n,
        sc as ContainerController
      );
      let textName: PIXI.Text = new PIXI.Text(child!.name!, StyleUtils.style);
      textName.interactive = true;
      (textName as any).sc = sc;
      (textName as any).connectedAsset = c1;
      if (this.clickMethod) {
        textName.on(MouseEvents.CLICK, this.clickMethod as any);
      }
      textName.on(MouseEvents.POINTER_OVER, this.onTimelineTextPointerOver.bind(this));
      textName.on(MouseEvents.POINTER_OUT, this.onTimelineTextPointerOut.bind(this));
      this.assetNameContainer.addChild(textName);
      textName.y = model.frameHeight * n + y + this.timelinesOffsetY;
      textName.x = x;

      const locked = !!(sc && sc.getView() && sc.isLocked);

      const lockBTN = new PIXI.Graphics();
      this.drawLockIcon(lockBTN, locked);
      lockBTN.interactive = true;
      lockBTN.hitArea = new PIXI.Rectangle(-4, -4, 22, 22);
      lockBTN.x = 3;
      (lockBTN as any).sc = sc;
      (lockBTN as any).locked = locked;
      lockBTN.y = textName.y;
      (lockBTN as any).origX = 3;
      lockBTN.on(MouseEvents.CLICK, (event: PIXI.FederatedPointerEvent) => {
        const altHeld = event.altKey;
        if (altHeld) {
          const allLocks = this.textNames.filter(
            item => item instanceof PIXI.Graphics && (item as any).sc !== undefined
          );
          const otherLocks = allLocks.filter(item => item !== lockBTN);
          const allOthersLocked = otherLocks.every(item => !!(item as any).locked);

          if (allOthersLocked) {
            // Second alt+click: unlock everything
            for (const item of allLocks) {
              ((item as any).sc as ContainerController).isLocked = false;
              (item as any).locked = false;
              this.drawLockIcon(item as PIXI.Graphics, false);
            }
          } else {
            // First alt+click: lock all others, keep this one unlocked
            for (const item of otherLocks) {
              ((item as any).sc as ContainerController).isLocked = true;
              (item as any).locked = true;
              this.drawLockIcon(item as PIXI.Graphics, true);
            }
            (lockBTN as any).sc.isLocked = false;
            (lockBTN as any).locked = false;
            this.drawLockIcon(lockBTN, false);
          }
        } else {
          const sc = (lockBTN as any).sc;
          const nowLocked = !(lockBTN as any).locked;
          (sc as ContainerController).isLocked = nowLocked;
          (lockBTN as any).locked = nowLocked;
          this.drawLockIcon(lockBTN, nowLocked);
        }
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
      });
      this.assetNameContainer.addChild(lockBTN);
      (textName as any).origX = x;
      (textName as any).origY = textName.y;
      this.textNames.push(textName);
      this.textNames.push(lockBTN);

      this.timelinesHolder.addChild(timeline.view);
      timeline.view.y = model.frameHeight * n + y;
      timeline.view.x = x + 50;
      this.timelines.push({ txt: textName, timeline: timeline });
      let dragTargets: PIXI.Container[] =
        SelectionManager.getInstance().getDragTargets();

      if (timeline && timeline.view && !timeline.view.destroyed &&
        timeline.sc?.getView() &&
        dragTargets.findIndex((target) => target === timeline.sc?.getView()) != -1
      ) {
        textName.style = StyleUtils.styleSelected;
        this.placehead.y = timeline.view.y;
      }

      exist = true;
      n++;
    }
    //need to add padding on the bottom for scroll bar


    this.assetNamesGreyBG.y = 0;
    this.assetNamesGreyBG.x = 0;
    this.assetNamesGreyBG.height = this.timelinesHolder.height + y + 50;
    this.assetNamesGreyBG.scale.x = 11;

    if (exist) {
      this.numbersHolder.visible = true;
      let startX =
        this.timelines[0].timeline.view.x +
        this.timelines[0].timeline.timelineHolder.x;
      this.numbersHolder.x = startX;


      this.placehead.x = startX;
      this.placehead.y = y;

      this.timelinesHolder.addChild(this.globalPlayhead);
      this.globalPlayhead.clear();
      this.globalPlayhead.lineStyle(1, 0x000000, 1);
      this.globalPlayhead.beginFill(StyleUtils.TimelinePlaceHeadColor);
      this.globalPlayhead.drawRect(
        0,
        0,
        model.frameWidth,
        model.frameHeight
      ); // x, y, width, height
      this.globalPlayhead.endFill();
      this.globalPlayhead.alpha = 0.3;
      this.globalPlayhead.x = startX;
      if (this.timelineTopBar.applyToAllToggle) {
        this.globalPlayhead.y = 0;
        this.globalPlayhead.scale.y = n + 1;
      } else {
        this.globalPlayhead.y = this.placehead.y;
        this.globalPlayhead.scale.y = 1;
      }
    }

    this.contentsMask.clear();
    this.contentsMask.beginFill(0x0000ff);
    this.contentsMask.drawRect(0, 0, this.bgW - 10, this.bgH - 10); // x, y, width, height
    this.contentsMask.endFill();
    this.contents.addChild(this.contentsMask);
    this.contents.addChild(this.assetNameContainer);
    this.timelinesHolder.mask = this.contentsMask;
    this.timelineTopBar.view.mask = this.contentsMask;
    
    // Create mask for numbersHolder
    if (!this.numbersHolder.mask || (this.numbersHolder.mask as PIXI.Graphics).destroyed) {
      const numbersMask = new PIXI.Graphics();
      this.numbersHolder.mask = numbersMask;
      this.view.addChild(numbersMask);
    }
    const numbersMask = this.numbersHolder.mask as PIXI.Graphics;
    numbersMask.clear();
    numbersMask.beginFill(0x0000ff);
    numbersMask.drawRect(0, this.timelinesOffsetY, this.bgW - 10, model.frameHeight);
    numbersMask.endFill();
    
    this.setBGSize(this.bgW, this.bgH);
  }

  public render(): void {
    let parent: PIXI.Container = HierarchyManager.getInstance().getTop();
    let parent_controller: BaseController = AssetsMap.get(parent) as BaseController;

    this.removeAssets();
    this.view.visible = false;
    if (!parent_controller) return;
    if (parent_controller instanceof ContainerController) {
      let c: ContainerController = parent_controller as ContainerController;
      if (c.type === "animation") {
        this.view.visible = true;
        this.renderInner();
      }
    }
  }

  clearCuePoints(): void {
    // Intentionally empty — cue point clearing is now done lazily inside
    // drawCuePoints() only when the cache key actually changes.
  }

  private _forceClearCuePoints(): void {
    // Check for null OR destroyed — the old `== null` check failed to detect
    // the case where drawTopNumbers had destroyed the cached graphics object
    // but the reference was still non-null, causing silent no-ops here.
    let graphics: PIXI.Graphics = (this.numbersHolder as any).graphics;
    if (!graphics || graphics.destroyed) {
      graphics = new PIXI.Graphics();
      (this.numbersHolder as any).graphics = graphics;
      this.numbersHolder.addChild(graphics);
    }
    graphics.clear();
    // Destroy any cue point text labels from previous frame
    while (this.cuePointHolder.children.length > 0) {
      const child = this.cuePointHolder.children[0];
      child.removeFromParent();
      child.destroy();
    }
  }

  public update(delta: number): void {
    super.update(delta);
    let model = Model.getInstance();
    this.clearCuePoints();
    this.drawCuePoints();

    // Don't move playhead or change frames/layers when panning, hand mode, or dragging a keyframe
    if (this.isPanning || this.currentTool === TimelineTool.HAND || this._isDraggingKeyframe) {
      model.timelineHeadMoving = false;
    }

    // Grid scrub: frames and layers, like a click on each cell passed over.
    if (model.timelineHeadMoving && this.isScrubbingGrid && this.timelines.length > 0 &&
      !this.isPanning && (this.currentTool === TimelineTool.CURSOR || this.currentTool === TimelineTool.KEYFRAME) &&
      !this._isDraggingKeyframe) {
      this.selectCellAt(model.mouseX, model.mouseY, true);
    }

    // Ruler scrub: moves time only. The current layer and the stage selection stay as they are.
    if (model.timelineHeadMoving && this.isScrubbingFromNumbers && this.timelines.length > 0 &&
      !this.isPanning && this.currentTool !== TimelineTool.HAND && !this._isDraggingKeyframe) {
      const col = this.frameAtGlobalX(model.mouseX);
      if (col !== model.currentFrame) {
        model.currentFrame = col;
        this.frameChange(model.currentFrame === 0);
        this.syncSpanControls();
      }
    }

    if (this.globalPlayhead && !this.globalPlayhead.destroyed) {
      if (this.timelineTopBar.applyToAllToggle) {
        this.globalPlayhead.y = 0;
        this.globalPlayhead.scale.y = this.timelines.length + 1;
      } else {
        this.globalPlayhead.y = this.placehead.y;
        this.globalPlayhead.scale.y = 1;
      }
    }

    const contX = -this.contents.x;
    const contY = -this.contents.y;
    if (
      this.bgW !== this._lastMaskBgW ||
      this.bgH !== this._lastMaskBgH ||
      contX !== this._lastMaskContentsX ||
      contY !== this._lastMaskContentsY
    ) {
      this._lastMaskBgW = this.bgW;
      this._lastMaskBgH = this.bgH;
      this._lastMaskContentsX = contX;
      this._lastMaskContentsY = contY;
      this.contentsMask.width = this.bgW - 10;
      this.contentsMask.height = this.bgH - 10;
      this.contentsMask.y = contY;
      this.contentsMask.x = contX;

      // Update numbersHolder mask
      if (this.numbersHolder.mask) {
        const numbersMask = this.numbersHolder.mask as PIXI.Graphics;
        numbersMask.clear();
        numbersMask.beginFill(0x0000ff);
        numbersMask.drawRect(0, this.timelinesOffsetY, this.bgW - 10, model.frameHeight);
        numbersMask.endFill();
      }
    }
    this.assetNameContainer.x = contX;
    
    // Keep numbersHolder fixed vertically but scroll horizontally
    if (this.timelines[0]) {
      const startX = this.timelines[0].timeline.view.x + this.timelines[0].timeline.timelineHolder.x;
      this.numbersHolder.x = startX + this.contents.x;
    }
    //TODO here place the names above
    /*
    for (let i = 0; i < this.textNames.length; i++) {
      let txt: PIXI.Container = this.textNames[i];
      let origX = (txt as any).origX;
      txt.x = origX - this.contents.x;
    }
      */

    if (this.animationPlaying) {
      this.timeCounter += delta / 60; // delta is in 60fps ticks; convert to seconds
      const frameDuration = 1 / Model.fps;
      if (this.timeCounter >= frameDuration) {
        this.timeCounter -= frameDuration;
        model.currentFrame++;
        if (model.currentFrame >= this.lastFrame) {
          this.animationPlaying = false;
        }
        this.frameChange(model.currentFrame === 0);
      }
    }

    this.controlTimelineRendering();
  }

  controlTimelineRendering(): void {
    const scrollX = this.contents.x;
    const scrollY = this.contents.y;
    if (
      scrollX === this._lastCtrlScrollX &&
      scrollY === this._lastCtrlScrollY &&
      this.bgW === this._lastCtrlBgW &&
      this.bgH === this._lastCtrlBgH
    ) return;
    this._lastCtrlScrollX = scrollX;
    this._lastCtrlScrollY = scrollY;
    this._lastCtrlBgW = this.bgW;
    this._lastCtrlBgH = this.bgH;

    const contentMask = this.contentsMask;
    const maskX = contentMask.x;
    const maskRight = maskX + contentMask.width;
    const maskY = contentMask.y;
    const maskBottom = maskY + contentMask.height;
    const len = this.timelines.length;
    for (let i = 0; i < len; i++) {
      const frames = this.timelines[i].timeline.frames;
      for (let j = 0; j < frames.length; j++) {
        const frame = frames[j];
        const parent = frame.parent;
        if (parent) {
          // Reuse pre-allocated Points to avoid per-frame heap allocations
          this._ptGlobal.set(frame.x, frame.y);
          parent.toGlobal(this._ptGlobal, this._ptGlobal);
          contentMask.parent.toLocal(this._ptGlobal, undefined, this._ptLocal);
          const lx = this._ptLocal.x;
          const ly = this._ptLocal.y;
          const circle = (frame as any).circle;
          const frameRight = lx + (frame as PIXI.Graphics).width;
          const hidden =
            frameRight < maskX ||
            lx > maskRight ||
            ly < (maskY - (frame as any).height) ||
            ly > maskBottom;
          frame.renderable = !hidden;
          frame.visible = !hidden;
          if (circle) {
            circle.renderable = !hidden;
            circle.visible = !hidden;
          }
        }
      }
    }
  }


  drawCuePoints() {
    const model = Model.getInstance();
    const p: PIXI.DisplayObject = HierarchyManager.getInstance().getTop();
    if (!p || !(p instanceof PIXI.Container)) {
      if (this._lastCueKey !== "") {
        this._lastCueKey = "";
        this._lastCuePointCount = -1;
        this._forceClearCuePoints();
      }
      return;
    }
    const topAsset: PIXI.Container = p as PIXI.Container;
    const topAssetController: ContainerController | undefined = AssetsMap.get(topAsset) as ContainerController;
    if (!topAssetController) return;

    const cuePoints: Map<number, string> | undefined = TemplatesManager.getCuePoints(topAssetController.templateName);
    const cueCount = cuePoints?.size ?? 0;
    const cueKey = topAssetController.templateName + "|" + model.frameWidth;

    // Skip redraw if nothing that affects cue point visuals has changed
    if (cueKey === this._lastCueKey && cueCount === this._lastCuePointCount) return;
    this._lastCueKey = cueKey;
    this._lastCuePointCount = cueCount;

    this._forceClearCuePoints();
    if (!cuePoints || cueCount === 0) return;

    let graphics: PIXI.Graphics = (this.numbersHolder as any).graphics;
    const dotR = 5;
    const cy = model.frameHeight / 2;
    const frameWidth = model.frameWidth;
    for (const [key, value] of cuePoints) {
      const cx = (key * frameWidth) + frameWidth / 2;
      graphics.beginFill(StyleUtils.AnchorColor);
      graphics.lineStyle(0);
      graphics.drawCircle(cx, cy, dotR);
      graphics.endFill();
      const label = new PIXI.Text(value, new PIXI.TextStyle({
        fontFamily: 'Arial',
        fontSize: 9,
        fill: '#E8E8E8',
        wordWrap: false,
      }));
      label.x = cx + dotR + 2;
      label.y = cy - label.height / 2;
      this.cuePointHolder.addChild(label);
    }
  }





  public resetToFrameZero(): void {
    let model = Model.getInstance();
    model.currentFrame = 0;
    model.currentLayer = 0;
    this.frameChange(true);
  }

  public gotoFrame(frame: number): void {
    const model = Model.getInstance();
    model.currentFrame = Math.max(0, Math.round(frame));
    if (this.timelines.length > 0) {
      const x = model.currentFrame * model.frameWidth
        + this.timelines[0].timeline.view.x
        + this.timelines[0].timeline.timelineHolder.x;
      this.placehead.x = x;
      this.globalPlayhead.x = x;
    }
    this.frameChange(model.currentFrame === 0);
  }

  private getCurrentController(): ContainerController | null {
    let model = Model.getInstance();
    if (this.timelines[model.currentLayer]) {
      let timeline: Timeline = this.timelines[model.currentLayer].timeline;
      let childController: ContainerController | null = AssetsMap.get(
        timeline.sc!.getView()!
      ) as ContainerController;
      return childController;
    }
    return null;

  }


  private frameChange(isZero: boolean): void {
    let model = Model.getInstance();
    if (this.timelines.length > 0 && this.placehead && !this.placehead.destroyed) {
      const headX = model.currentFrame * model.frameWidth
        + this.timelines[0].timeline.view.x
        + this.timelines[0].timeline.timelineHolder.x;
      this.placehead.x = headX;
      this.globalPlayhead.x = headX;
    }
    let lastEnt: PIXI.Container = HierarchyManager.getInstance().getTop();
    let lastEntController: ContainerController = AssetsMap.get(
      lastEnt
    ) as ContainerController;
    if (!lastEntController) {
      return;
    }
    for (let j = 0; j < lastEnt.children.length; j++) {
      let child: PIXI.DisplayObject = lastEnt.children[j];
      if (child instanceof PIXI.Graphics) {
        continue;
      }
      let c1: PIXI.Container = child as PIXI.Container;
      let sc: ContainerController | null = AssetsMap.get(
        c1!
      ) as ContainerController;
      if (sc) {

        let ts: TimeLineAsset = TemplatesManager.getChildTimeline(
          lastEntController.templateName,
          sc.getView()!.name!
        )!;
        if (ts) {

          let timeline: Timeline | null = null;
          for (let i = 0; i < this.timelines.length; i++) {
            let obj: { txt: PIXI.Text; timeline: Timeline } = this.timelines[i];
            if (obj.timeline && obj.timeline.sc === sc) {
              // Found the timeline for this child
              timeline = obj.timeline;
              break;
            }
          }
          if (!timeline) {
            return;
          }

          // Check if the current frame is covered by any keyframe range
          let isFrameCovered = false;
          for (let [key, assetProps] of ts.frames) {
            if (model.currentFrame >= key && model.currentFrame <= assetProps.endFrame) {
              isFrameCovered = true;
              break;
            }
          }

          if (!isFrameCovered) {
            sc.hide();
            continue;
          }
          /**/
          //since we have frames and key frames, we start at the current frame and
          //work our way back until we find a key frame, then set the properties
          //if this is a keyframe
          let props: AssetProps | undefined = ts.getPrevKeyFrame(
            model.currentFrame
          );
          if (props) {

            let endFrame = props.endFrame;
            let nextProps: AssetProps | undefined = ts.getNextKeyFrame(
              model.currentFrame
            );
            let x = model.currentFrame * model.frameWidth;
            x +=
              this.timelines[0].timeline.view.x +
              this.timelines[0].timeline.timelineHolder.x;
            this.placehead.x = x;
            this.globalPlayhead.x = x;
            if (this.timelineTopBar.applyToAllToggle) {
              this.globalPlayhead.y = 0;
              this.globalPlayhead.scale.y = this.timelines.length + 1;
            } else {
              this.globalPlayhead.y = this.placehead.y;
              this.globalPlayhead.scale.y = 1;
            }
            let interpolate = true;
            if (!nextProps) {
              interpolate = false;
            }
            if (nextProps && nextProps.startFrame === props.startFrame) {
              interpolate = false;
            }

            if (interpolate && nextProps && props.easing != "none") {
              endFrame = nextProps.startFrame;

              UIUtils.interpolate(c1, props.startFrame, endFrame, model.currentFrame, props, nextProps, props.easing);

            } else {
              //if this frame 0 we need to make sure we set the initial properties from orientation
              /*
              if (isZero) {
                let orientation: Orientation = AssetHolderController.getInstance().getOrientation();
                let orientationProps: OrientationProps | undefined = OrientationUtils.getOrientationProps(sc, orientation);
                if (orientationProps) {
                  props.x = orientationProps.x;
                  props.y = orientationProps.y;
                  props.rotation = orientationProps.rotation;
                  props.scaleX = orientationProps.scaleX;
                  props.scaleY = orientationProps.scaleY;
                  props.alpha = orientationProps.alpha;
                  props.pivotX = orientationProps.pivotX;
                  props.pivotY = orientationProps.pivotY;
                  if (orientationProps.skewX !== undefined) {
                    props.skewX = orientationProps.skewX;
                  }
                  if (orientationProps.skewY !== undefined) {
                    props.skewY = orientationProps.skewY;
                  }
                }
              }*/
              c1!.x = props.x;
              c1!.y = props.y;
              c1!.rotation = props.rotation;
              c1!.scale.x = props.scaleX;
              c1!.scale.y = props.scaleY;
              c1!.alpha = props.alpha;
              c1!.pivot.x = props.pivotX;
              c1!.pivot.y = props.pivotY;
              c1!.skew.y = (props.skewY || 0) - props.rotation;
              c1!.skew.x = props.rotation - (props.skewX || 0);
              c1!.visible = true;
              c1.updateTransform();
              if (isZero) {
                sc.setCurrentTransform();
              }
            }
          }
        }
      }
    }

    // Onion skin — render ghost frames behind the current frame.
    if (OnionSkin.enabled && model.renderer) {
      OnionSkin.update(lastEnt, lastEntController, this.timelines, model.currentFrame, model.renderer as PIXI.Renderer);
    } else {
      OnionSkin.clear();
    }

    this.timelineTopBar.updatePastePoseState(model.currentFrame);
    this.timelineTopBar.updateCopyPoseState();
  }

  private reverseFrames(): void {
    const model = Model.getInstance();
    const lastEnt = HierarchyManager.getInstance().getTop();
    const parentController = AssetsMap.get(lastEnt) as ContainerController;
    if (!parentController) return;

    const selected = TimelineSelectionManager.getInstance().getSelectedKeyframes();
    if (selected.length === 0) return;

    const byLayer = new Map<string, SelectedKeyframe[]>();
    for (const kf of selected) {
      const name = kf.controller.getView()!.name!;
      if (!byLayer.has(name)) byLayer.set(name, []);
      byLayer.get(name)!.push(kf);
    }

    const flipEasing = (e: string): string => {
      if (e === 'easeOut') return 'easeIn';
      if (e === 'easeIn') return 'easeOut';
      return e;
    };

    for (const [layerName, kfs] of byLayer) {
      const match = this.timelines.find(t => t.timeline.sc?.getView()?.name === layerName);
      if (!match) continue;
      const sc = match.timeline.sc!;
      const ts = TemplatesManager.getChildTimeline(parentController.templateName, layerName);
      if (!ts) continue;

      kfs.sort((a, b) => a.frameNumber - b.frameNumber);

      UndoManager.addFunction({
        type: UndoTaskType.UNDO_TIMELINE_CHANGE,
        timestamp: Date.now(),
        data: { controller: sc, obj: ts.duplicateFramesObject() } as UndoTimelineChangeData,
      });

      const spanStart = kfs[0].frameNumber;
      const spanEnd = kfs.reduce((max, kf) => {
        const end = ts.getAllFrames().get(kf.frameNumber)?.endFrame ?? kf.frameNumber;
        return end > max ? end : max;
      }, 0);

      const blocks = kfs.map(kf => {
        const p = ts.getAllFrames().get(kf.frameNumber)!;
        return {
          origStart: kf.frameNumber, origEnd: p.endFrame,
          x: p.x, y: p.y, rotation: p.rotation,
          scaleX: p.scaleX, scaleY: p.scaleY, alpha: p.alpha,
          pivotX: p.pivotX, pivotY: p.pivotY,
          skewX: p.skewX, skewY: p.skewY, easing: p.easing,
        };
      });

      kfs.forEach(kf => ts.deleteFrame(kf.frameNumber));

      const n = blocks.length;
      // True reversal: each reversed block's start values come from the NEXT original
      // block's start, so tween endpoints shift correctly.  The first original block
      // (which becomes the last reversed block) needs a terminal KF at spanEnd.
      const firstIsMultiFrame = n >= 2 && blocks[0].origStart < blocks[0].origEnd;

      for (let i = 0; i < n; i++) {
        const block = blocks[i];
        const newStart = spanStart + (spanEnd - block.origEnd);
        // Last reversed block ends one frame before the terminal KF we'll add.
        const newEnd = (i === 0 && firstIsMultiFrame)
          ? spanEnd - 1
          : spanStart + (spanEnd - block.origStart);

        // Start values: next original block's start (or own, for the last original block).
        const valSrc = i < n - 1 ? blocks[i + 1] : blocks[i];
        // Easing: flipped except the last original block (it becomes first, often a hold).
        const newEasing = i === n - 1 ? block.easing : flipEasing(block.easing);

        ts.setKeyFrame(
          newStart,
          valSrc.x, valSrc.y, valSrc.rotation,
          valSrc.scaleX, valSrc.scaleY, valSrc.alpha,
          valSrc.pivotX, valSrc.pivotY,
          newEasing, newEnd,
          valSrc.skewX, valSrc.skewY
        );
      }

      // Terminal KF at spanEnd carries the original first block's start values.
      if (firstIsMultiFrame) {
        const first = blocks[0];
        ts.setKeyFrame(
          spanEnd,
          first.x, first.y, first.rotation,
          first.scaleX, first.scaleY, first.alpha,
          first.pivotX, first.pivotY,
          'none', spanEnd,
          first.skewX, first.skewY
        );
      }

      match.timeline.drawAssetOverlay();
    }

    TimelineSelectionManager.getInstance().clearSelection();
    this.syncReverseButton();
    this.refreshTimelineDisplay();
    this.frameChange(model.currentFrame === 0);
  }

  private pasteFrames(): void {
    const clipboard = TimelineSelectionManager.getInstance().getClipboard();
    if (!clipboard || clipboard.length === 0) return;

    const model = Model.getInstance();
    const targetFrame = model.currentFrame;
    const lastEnt = HierarchyManager.getInstance().getTop();
    const parentController = AssetsMap.get(lastEnt) as ContainerController;
    if (!parentController) return;

    // Group entries by layer so each layer gets one undo snapshot and one
    // contiguous clear pass over the full paste span.
    const byLayer = new Map<string, ClipboardEntry[]>();
    for (const entry of clipboard) {
      if (!byLayer.has(entry.layerName)) byLayer.set(entry.layerName, []);
      byLayer.get(entry.layerName)!.push(entry);
    }

    let maxPasteEnd = 0;

    for (const [layerName, entries] of byLayer) {
      const match = this.timelines.find(
        (t) => t.timeline.sc?.getView()?.name === layerName
      );
      if (!match) continue;

      const sc = match.timeline.sc!;
      const ts = TemplatesManager.getChildTimeline(parentController.templateName, layerName);
      if (!ts) continue;

      // Compute the full paste span for this layer across all its entries.
      entries.sort((a, b) => a.relativeStart - b.relativeStart);
      const layerPasteStart = targetFrame + entries[0].relativeStart;
      const layerPasteEnd = targetFrame + entries[entries.length - 1].relativeEnd;
      if (layerPasteEnd > maxPasteEnd) maxPasteEnd = layerPasteEnd;

      // One undo snapshot per layer, capturing state before any modification.
      UndoManager.addFunction({
        type: UndoTaskType.UNDO_TIMELINE_CHANGE,
        timestamp: Date.now(),
        data: { controller: sc, obj: ts.duplicateFramesObject() } as UndoTimelineChangeData,
      });

      // Clip the preceding keyframe so it doesn't bleed into the paste zone.
      const prevKF = ts.getPrevKeyFrame(layerPasteStart - 1);
      if (prevKF && prevKF.endFrame >= layerPasteStart) {
        prevKF.endFrame = layerPasteStart - 1;
      }

      // Clear the entire paste span for this layer in one pass.
      // Track any deleted keyframe whose endFrame bleeds beyond the paste zone.
      let maxOverflowEnd = 0;
      const toDelete: number[] = [];
      ts.getAllFrames().forEach((kf: AssetProps, f: number) => {
        if (f >= layerPasteStart && f <= layerPasteEnd) {
          toDelete.push(f);
          if (kf.endFrame > layerPasteEnd && kf.endFrame > maxOverflowEnd) {
            maxOverflowEnd = kf.endFrame;
          }
        }
      });
      toDelete.forEach((f: number) => ts.deleteFrame(f));

      // Re-create all keyframes for this layer in order.
      for (const entry of entries) {
        const pasteStart = targetFrame + entry.relativeStart;
        const pasteEnd = targetFrame + entry.relativeEnd;
        ts.setKeyFrame(
          pasteStart,
          entry.x, entry.y, entry.rotation,
          entry.scaleX, entry.scaleY, entry.alpha,
          entry.pivotX, entry.pivotY,
          entry.easing, pasteEnd,
          entry.skewX, entry.skewY
        );
      }

      // If a deleted keyframe had an endFrame beyond the paste zone, fill the
      // gap to the next surviving keyframe (or to the original overflow end).
      if (maxOverflowEnd > layerPasteEnd) {
        const nextKF = ts.getNextKeyFrame(layerPasteEnd + 1);
        const fillEnd = (nextKF && nextKF.startFrame <= maxOverflowEnd)
          ? nextKF.startFrame - 1
          : maxOverflowEnd;
        if (fillEnd > layerPasteEnd) {
          const lastEntry = entries[entries.length - 1];
          ts.setEndFrame(targetFrame + lastEntry.relativeStart, fillEnd);
        }
      }

      match.timeline.drawAssetOverlay();
    }

    // Extend the timeline if the pasted range goes beyond the current length.
    if (maxPasteEnd >= model.timelineLength) {
      model.timelineLength = Math.min(maxPasteEnd + 10, model.timelineLengthMax);
      Timeline.destroyRectangleBGTexture();
      for (let i = 0; i < this.timelines.length; i++) {
        this.timelines[i].timeline.createBigSquareBG();
        this.timelines[i].timeline.drawAssetOverlay();
      }
      this.drawTopNumbers();
      this.updateVScrollbar(false);
      this.updateHScrollbar(false);
    }

    this.frameChange(model.currentFrame === 0);
  }
}
