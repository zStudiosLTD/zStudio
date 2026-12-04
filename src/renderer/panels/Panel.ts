import * as PIXI from "pixi.js";
import { BaseController } from "../entities/BaseController";
import { ContainerController } from "../entities/ContainerController";
import { SelectionManager } from "../entities/SelectionManager";
import { EventDispatcher } from "../EventDispatcher";
import { MouseEvents } from "../Events";
import { HierarchyManager } from "../HierarchyManager";
import { Model } from "../Model";
import { UIUtils } from "../utils/UIUtils";
import { StyleUtils } from "../utils/StyleUtils";
import { DebugUtils } from "../../DebugUtils";
import { ComponentUtils } from "../utils/ComponenetUtils";
import { AssetsMap } from "../utils/AssetsMap";

export class Panel extends EventDispatcher {

  public view: PIXI.Container = new PIXI.Container();

  protected contents: PIXI.Container = new PIXI.Container();
  dragOffsetX: number = 0;
  dragOffsetY: number = 0;
  bg = new PIXI.Graphics();
  topBar: PIXI.Container = new PIXI.Container();
  topBarbG = new PIXI.Graphics();
  mask = new PIXI.Sprite(PIXI.Texture.WHITE);
  horizontalScrollbar = new PIXI.Graphics();
  verticalScrollbar = new PIXI.Graphics();

  ////
  resizeThreshold = 10; // Distance from the edge where resizing is possible
  isResizing = false;
  resizeDirection: string | null = null;
  initialMousePosition: PIXI.Point | null = null;
  initialSquareSize: any = null;
  bgW: number = 100;
  bgH: number = 100;
  origWidth: number = 0;
  origHeight: number = 0;
  vsbh: number = 10;
  scrollingH: boolean = false;
  scrollingV: boolean = false;
  vsbw: number = 50;
  protected heightMarker: PIXI.Graphics = new PIXI.Graphics();

  /**
   * Opt-in for panels whose content is laid out at fixed positions (forms): keep the
   * content horizontally centered as the panel is resized, and widen the panel when its
   * content grows wider than it. Only growth triggers the widening, so the user can still
   * make the panel narrower afterwards (it then scrolls). Off for panels that lay out to
   * their own width (hierarchy rows, library preview, timeline).
   */
  protected centerContent: boolean = false;
  /** Space kept on each side of centered content. */
  static readonly CONTENT_PADDING = 10;
  /** Content width at the last check; -1 until the first one (which never widens, so a saved narrow width is kept). */
  private lastContentWidth = -1;
  private lastFitBgW = -1;
  private fitFrame = 0;

  //private onBGMouseMoveBinded = this.onBGMouseMove.bind(this);
  private _lastBGMouseX: number = NaN;
  private _lastBGMouseY: number = NaN;
  private onBGMopuseDownBinded = this.onBGMopuseDown.bind(this);
  private onBGupBinded = this.onBGup.bind(this);
  private onDragStartBinded = this.onDragStart.bind(this);

  public static PANEL_NAME: string = "";

  xButton: PIXI.Graphics | null = null;
  private showXButton: boolean = false;
  /** The user closed this panel with its X, as opposed to it being hidden by the app. */
  closedByUser: boolean = false;
  scrollVOffset: number = 0;
  horizontalScrollbarOffset: number = 0;
  onHorizontalScrollbarDownBinded!: (event: any) => void;
  onHorizontalScrollbarUpBinded!: (event: any) => void;
  onVerticalScrollbarDownBinded!: (event: any) => void;
  onVerticalScrollbarUpBinded!: (event: any) => void;
  onDragEndBinded!: () => void;
  onXbuttonClickBinded!: () => void;

  /** Views that must stay above every workspace panel (e.g. the bottom menu bar). */
  static alwaysOnTop: PIXI.DisplayObject[] = [];

  /** Re-add the always-on-top views so they sit above anything added to the stage before them. */
  static raiseAlwaysOnTop(): void {
    const stage = Model.getInstance().stage;
    if (!stage) return;
    for (const v of Panel.alwaysOnTop) {
      if (v.parent === stage) stage.addChild(v);
    }
  }

  /** Dialog-style panels (not in the panel map) open above the always-on-top views. */
  private isDialog: boolean;

  constructor(panelName: string, includeInPanelMap: boolean = true, showXButton: boolean = true) {
    super();
    this.isDialog = !includeInPanelMap;
    this.showXButton = showXButton;
    this.addTopBar(panelName);
    //DebugUtils.log("Panel constructor");
    this.view.addChild(this.contents);
    this.view.name = panelName;

    //this.view.filters = [this.dropShadowFilter];
    this.bg.lineStyle(1, StyleUtils.PanelOutlineColor, 1);
    this.bg.beginFill(StyleUtils.PanelBGColor);
    // Draw rectangle with only bottom corners rounded
    this.bg.moveTo(0, 0);
    this.bg.lineTo(0, this.bgH - 8);
    this.bg.arc(8, this.bgH - 8, 8, Math.PI, Math.PI / 2, true); // bottom left arc
    this.bg.lineTo(this.bgW - 8, this.bgH);
    this.bg.arc(this.bgW - 8, this.bgH - 8, 8, Math.PI / 2, 0, true); // bottom right arc
    this.bg.lineTo(this.bgW, 0);
    this.bg.lineTo(0, 0);
    this.bg.endFill();
    this.bg.interactive = true;
    //this.bg.cursor = "default";
    this.view.addChildAt(this.bg, 0);

    //this.bg.on(MouseEvents.MOUSE_MOVE, this.onBGMouseMoveBinded);
    this.bg.on(MouseEvents.MOUSE_DOWN, this.onBGMopuseDownBinded);
    this.bg.on(MouseEvents.POINTER_UP, this.onBGupBinded);
    this.bg.on(MouseEvents.POINTER_UP_OUTSIDE, this.onBGupBinded);

    this.view.addChild(this.mask);

    let model = Model.getInstance();
    if (includeInPanelMap) {
      model.panelsMap.set(this.view, this);
      model.nameToPanelMap.set(panelName, this);
    }

    this.createScrollBars();
    this.contents.addChild(this.heightMarker);
    this.heightMarker.name = "heightMarker";
    this.heightMarker.beginFill(StyleUtils.AnchorColor, 0.01);
    this.heightMarker.drawRect(0, 0, 10, 10);
    this.heightMarker.endFill();
    this.setBGSize(this.bgW, this.bgH);
  }

  public destroy() {
    DebugUtils.log("Panel destroy", this.view.name);
    this.bg.off(MouseEvents.MOUSE_DOWN, this.onBGMopuseDownBinded);
    this.bg.off(MouseEvents.POINTER_UP, this.onBGupBinded);
    this.bg.off(MouseEvents.POINTER_UP_OUTSIDE, this.onBGupBinded);
    this.horizontalScrollbar.off(
      MouseEvents.POINTER_DOWN,
      this.onHorizontalScrollbarDownBinded
    );
    this.topBar.off(MouseEvents.POINTER_DOWN, this.onDragStartBinded);
    this.horizontalScrollbar.off(
      MouseEvents.POINTER_UP,
      this.onHorizontalScrollbarUpBinded
    );
    this.horizontalScrollbar.off(
      MouseEvents.POINTER_UP_OUTSIDE,
      this.onHorizontalScrollbarUpBinded
    );
    this.verticalScrollbar.off(
      MouseEvents.POINTER_DOWN,
      this.onHorizontalScrollbarDownBinded
    );
    this.verticalScrollbar.off(
      MouseEvents.POINTER_UP,
      this.onVerticalScrollbarUpBinded
    );
    this.verticalScrollbar.off(
      MouseEvents.POINTER_UP_OUTSIDE,
      this.onVerticalScrollbarUpBinded
    );
    this.topBar.off(MouseEvents.POINTER_UP, this.onDragEndBinded);
    this.topBar.off(MouseEvents.POINTER_UP_OUTSIDE, this.onBGupBinded);
    if (this.xButton) {
      this.xButton.off(MouseEvents.POINTER_DOWN, this.onXbuttonClickBinded);
    }
    this.removeFromPanelsMap();
    this.view.removeFromParent();

  }

  show() {
    this.closedByUser = false;
    this.addToPanelsMap();
    this.view.visible = true;
    Model.panelChangeMade = true;
  }

  public addToPanelsMap() {
    let model = Model.getInstance();
    if (!model.panelsMap.has(this.view)) {
      DebugUtils.log("Adding panel to map", this.view.name);
      model.panelsMap.set(this.view, this);
      //model.nameToPanelMap.set(this.view!.name!, this);
    }
  }

  public removeFromPanelsMap() {
    let model = Model.getInstance();
    if (model.panelsMap.has(this.view)) {
      DebugUtils.log("Removing panel from map", this.view.name);
      model.panelsMap.delete(this.view);
      //model.nameToPanelMap.delete(this.view!.name!);
    }
  }

  stateBtmEdge(localPos: PIXI.Point): boolean {
    const { x, y, width, height } = this.bg!.getBounds();
    let btmEdge = y + height;
    return (
      localPos.y > btmEdge - this.resizeThreshold &&
      localPos.y < btmEdge + this.resizeThreshold
    );
  }
  stateRightEdge(localPos: PIXI.Point): boolean {
    const { x, y, width, height } = this.bg!.getBounds();
    let rightEdge = x + width;
    return (
      localPos.x > rightEdge - this.resizeThreshold &&
      localPos.x < rightEdge + this.resizeThreshold
    );
  }

  onBGMouseMove(event: any) {
    if (!this.bg) {
      return;
    }
    let model = Model.getInstance();
    let mousePosition = new PIXI.Point(model.mouseX, model.mouseY);

    const isNearRightEdge = this.stateRightEdge(mousePosition);
    const isNearBottomEdge = this.stateBtmEdge(mousePosition);

    if (isNearRightEdge) {
      this.bg.cursor = "ew-resize";
      this.resizeDirection = "right";
      this.isResizing = true;
      this.origWidth = this.bg!.width;
    } else if (isNearBottomEdge) {
      this.bg.cursor = "ns-resize";
      this.resizeDirection = "bottom";
      this.isResizing = true;
      this.origHeight = this.bg!.height;
    } else {
      this.bg.cursor = "default";
      this.resizeDirection = null;
      this.isResizing = false;
    }
  }

  /** Move this panel to the top of the stage, keeping the always-on-top views above workspace panels. */
  protected bringToFront(): void {
    Model.getInstance().stage!.addChild(this.view);
    if (!this.isDialog) Panel.raiseAlwaysOnTop();
  }

  onBGMopuseDown() {
    let model = Model.getInstance();
    this.bringToFront();
    if (this.resizeDirection) {
      this.isResizing = true;
      this.origWidth = this.bgW;
      this.origHeight = this.bgH;
      this.initialMousePosition = new PIXI.Point(model.mouseX, model.mouseY);
      this.setDragPanel(this.view);
      window.addEventListener(MouseEvents.POINTER_UP, this.onBGupBinded as any);
    }
  }

  createScrollBars() {
    this.onHorizontalScrollbarDownBinded = this.onHorizontalScrollbarDown.bind(this);
    this.onHorizontalScrollbarUpBinded = this.onHorizontalScrollbarUp.bind(this);
    this.onVerticalScrollbarDownBinded = this.onVerticalScrollbarDown.bind(this);
    this.onVerticalScrollbarUpBinded = this.onVerticalScrollbarUp.bind(this);
    //horizontal scrollbar
    this.horizontalScrollbar.beginFill(StyleUtils.PanelScrollBarColor);
    this.horizontalScrollbar.drawRect(0, 0, this.vsbw, this.vsbh);
    this.horizontalScrollbar.endFill();
    this.horizontalScrollbar.y = this.bgH - this.vsbh;
    this.horizontalScrollbar.interactive = true;
    this.horizontalScrollbar.name = "horizontalScrollbar";
    this.horizontalScrollbar.cursor = "pointer";
    this.view.addChild(this.horizontalScrollbar);
    this.horizontalScrollbar.on(
      MouseEvents.POINTER_DOWN,
      this.onHorizontalScrollbarDownBinded
    );
    this.horizontalScrollbar.on(
      MouseEvents.POINTER_UP,
      this.onHorizontalScrollbarUpBinded
    );
    this.horizontalScrollbar.on(
      MouseEvents.POINTER_UP_OUTSIDE,
      this.onHorizontalScrollbarUpBinded
    );
    //add hover effect
    this.horizontalScrollbar.on(MouseEvents.MOUSE_OVER, () => {
      this.horizontalScrollbar.alpha = 0.8;
    });
    this.horizontalScrollbar.on(MouseEvents.MOUSE_OUT, () => {
      this.horizontalScrollbar.alpha = 1.0;
    });

    //vertical scrollbar

    this.verticalScrollbar.beginFill(StyleUtils.PanelScrollBarColor);
    this.verticalScrollbar.drawRect(0, 0, this.vsbh, this.vsbw);
    this.verticalScrollbar.endFill();
    this.verticalScrollbar.x = this.mask.width - this.vsbh;
    this.verticalScrollbar.interactive = true;
    this.verticalScrollbar.name = "verticalScrollbar";
    this.verticalScrollbar.cursor = "pointer";
    this.view.addChild(this.verticalScrollbar);
    this.verticalScrollbar.on(
      MouseEvents.POINTER_DOWN,
      this.onVerticalScrollbarDownBinded
    );
    this.verticalScrollbar.on(
      MouseEvents.POINTER_UP,
      this.onVerticalScrollbarUpBinded
    );
    this.verticalScrollbar.on(
      MouseEvents.POINTER_UP_OUTSIDE,
      this.onVerticalScrollbarUpBinded
    );
    //add hover effect
    this.verticalScrollbar.on(MouseEvents.MOUSE_OVER, () => {
      this.verticalScrollbar.alpha = 0.8;
    });
    this.verticalScrollbar.on(MouseEvents.MOUSE_OUT, () => {
      this.verticalScrollbar.alpha = 1.0;
    }
    );
  }

  onVerticalScrollbarDown(event: any) {
    DebugUtils.log("onVerticalScrollbarDown", event);
    this.scrollingV = true;
    let model = Model.getInstance();
    this.scrollVOffset =
      this.verticalScrollbar.y -
      this.view!.toLocal(new PIXI.Point(model!.mouseX, model!.mouseY)).y;
    this.setDragPanel(this.view);
  }

  onVerticalScrollbarUp(event: any) {
    DebugUtils.log("onVerticalScrollbarUp", event);
    this.scrollingV = false;
    this.scrollingH = false;
    this.scrollVOffset = 0;
    this.setDragPanel(null);
  }

  onHorizontalScrollbarUp(event: any) {
    this.scrollingH = false;
    this.scrollingV = false;
    this.horizontalScrollbarOffset = 0;
    this.setDragPanel(null);
  }

  onHorizontalScrollbarDown(event: any) {
    this.scrollingH = true;
    let model = Model.getInstance();
    this.horizontalScrollbarOffset =
      this.horizontalScrollbar.x -
      this.view!.toLocal(
        new PIXI.Point(model.mouseX, model.mouseY)
      ).x;

    this.setDragPanel(this.view);
  }

  updateVScrollbar(scrollContent: boolean = true) {
    DebugUtils.log("updateVScrollbar");
    let model = Model.getInstance();
    let posY = model.mouseY - this.view.y + this.scrollVOffset;
    if (posY < 0) {
      posY = 0;
    }
    if (posY > this.bgH - this.vsbw) {
      posY = this.bgH - this.vsbw;
    }

    const scrollPercentage =
      posY / (this.bgH - this.vsbh - this.verticalScrollbar.height);
    if (scrollContent) {
      this.contents.y = -scrollPercentage * (this.contents.height - this.bgH);
    }
    else {
      posY = -this.contents.y / (this.contents.height - this.bgH) * (this.bgH - this.vsbh - this.verticalScrollbar.height);
    }

    this.verticalScrollbar.y = posY;
    if (this.verticalScrollbar.y < 0) {
      this.verticalScrollbar.y = 0;
    }
  }

  updateHScrollbar(scrollContent: boolean = true) {
    let model = Model.getInstance();
    let posX = model.mouseX - this.view.x + this.horizontalScrollbarOffset;
    if (posX < 0) {
      posX = 0;
    }
    if (posX > this.bgW - this.vsbw) {
      posX = this.bgW - this.vsbw;
    }

    const scrollPercentage =
      posX / (this.bgW - this.vsbw - this.horizontalScrollbar.width);
    if (scrollContent) {
      this.contents.x = -scrollPercentage * (this.contents.width - this.bgW);
    }

    this.horizontalScrollbar.x = posX;
    if (this.horizontalScrollbar.x < 0) {
      this.horizontalScrollbar.x = 0;
    }
  }

  protected addTopBar(name: string) {
    this.onDragStartBinded = this.onDragStart.bind(this);
    this.onXbuttonClickBinded = this.onXbuttonClick.bind(this);
    this.topBarbG = new PIXI.Graphics();
    this.topBarbG.beginFill(StyleUtils.PanelTopBarColor);
    this.topBarbG.drawRect(0, 0, 100, 20); // x, y, width, height
    this.topBarbG.endFill();
    this.topBar.addChildAt(this.topBarbG, 0);
    this.topBar.y = -20;
    this.view.addChild(this.topBar);
    this.topBar.name = "topBar";
    this.topBar.interactive = true;
    this.topBar.on(MouseEvents.POINTER_DOWN, this.onDragStartBinded);
    if (this.showXButton) {
      this.xButton = ComponentUtils.drawPlus();
      this.xButton.pivot.set(0.5, 0.5);
      this.xButton.scale.set(0.5, 0.5);
      this.xButton.rotation = Math.PI / 4;
      this.topBar.addChild(this.xButton);

      this.xButton.y = 0;
      this.xButton.interactive = true;
      this.xButton.on(MouseEvents.POINTER_DOWN, this.onXbuttonClickBinded);
    }

    // Panel icon (optional, drawn per panel name)
    const icon = ComponentUtils.createPanelIcon(name);
    let textOffsetX = 5;
    if (icon) {
      icon.x = 4;
      icon.y = 3;
      icon.scale.set(1);
      this.topBar.addChild(icon);
      textOffsetX = 22;
    }

    let textName = new PIXI.Text(name, StyleUtils.style);
    textName.style = { ...textName.style, wordWrap: false, breakWords: false };
    textName.resolution = 2; // for sharper text if needed
    this.topBar.addChild(textName);
    textName.x = textOffsetX;
    textName.y = 2;
  }

  onXbuttonClick() {
    this.closedByUser = true;
    this.view.visible = false;
    for (let i = 0; i < this.contents.children.length; i++) {
      let child = this.contents.children[i];
      (child as any).focused = false; // Reset focused state of children
    }
    Model.panelChangeMade = true;
    this.removeFromPanelsMap();

  }

  public setBGSize(_width: number, _height: number, color: number = StyleUtils.PanelBGColor) {
    if (_width < 50) {
      _width = 50;
    }
    if (_height < 50) {
      _height = 50;
    }
    this.bg.clear();
    this.bg.lineStyle(1, StyleUtils.PanelOutlineColor, 1);
    this.bg.beginFill(color);
    // Draw rectangle with only bottom corners rounded
    this.bg.moveTo(0, 0);
    this.bg.lineTo(0, _height - 8);
    this.bg.arc(8, _height - 8, 8, Math.PI, Math.PI / 2, true); // bottom left arc
    this.bg.lineTo(_width - 8, _height);
    this.bg.arc(_width - 8, _height - 8, 8, Math.PI / 2, 0, true); // bottom right arc
    this.bg.lineTo(_width, 0);
    this.bg.lineTo(0, 0);
    this.bg.endFill();

    this.bgW = _width;
    this.bgH = _height;

    this.topBarbG.clear();
    this.topBarbG.beginFill(StyleUtils.PanelTopBarColor);
    // Draw rectangle with only top corners rounded
    this.topBarbG.moveTo(0, 20);
    this.topBarbG.lineTo(0, 8);
    this.topBarbG.arc(8, 8, 8, Math.PI, 3 * Math.PI / 2, false); // top left arc
    this.topBarbG.lineTo(_width - 8, 0);
    this.topBarbG.arc(_width - 8, 8, 8, 3 * Math.PI / 2, 0, false); // top right arc
    this.topBarbG.lineTo(_width, 20);
    this.topBarbG.lineTo(0, 20);
    this.topBarbG.endFill();
    this.horizontalScrollbar.y = this.bgH - this.vsbh;
    this.verticalScrollbar.x = this.bgW - this.vsbh;
    this.setMask();

    if (this.bgW < this.contents.width) {
      this.horizontalScrollbar.visible = true;
    } else {
      this.horizontalScrollbar.visible = false;
    }

    if (this.bgH < this.contents.height) {
      this.verticalScrollbar.visible = true;
    } else {
      this.verticalScrollbar.visible = false;
    }
    if (this.xButton) {
      this.xButton!.x = this.bgW - 10;
    }

  }

  setMask() {
    this.mask.width = this.bgW;
    this.mask.height = this.bgH;
    this.contents.mask = this.mask;
    this.horizontalScrollbar.mask = this.mask;
    this.verticalScrollbar.mask = this.mask;
  }

  onDragStart(e: any) {
    this.onDragEndBinded = this.onDragEnd.bind(this);
    this.onBGupBinded = this.onBGup.bind(this);
    let model = Model.getInstance();

    DebugUtils.log("onDragStart 1", e.target.name);
    if (e.target !== this.topBar) {
      return;
    }
    this.bringToFront();
    this.setDragPanel(this.view);
    DebugUtils.log("onDragStart", e.target.name);

    if (model.dragTargetPanel) {
      model.draggingPanel = true;
      this.dragOffsetX = this.view.x - model.mouseX;
      this.dragOffsetY = this.view.y - model.mouseY;

      this.topBar.on(MouseEvents.POINTER_UP, this.onDragEndBinded);
      this.topBar.on(MouseEvents.POINTER_UP_OUTSIDE, this.onBGupBinded);
      window.addEventListener(MouseEvents.POINTER_UP, this.onBGupBinded as any);
    }
  }

  setDragPanel(view: PIXI.Container<PIXI.DisplayObject> | null) {
    let model = Model.getInstance();
    model.dragTargetPanel = view;
    let topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
    for (let i = 0; i < topAsset.children.length; i++) {
      let asset = topAsset.children[i];
      let controller: BaseController | undefined = AssetsMap.get(asset as PIXI.Container);
      if (controller) {
        if (controller instanceof ContainerController) {
          let containerController = controller as ContainerController;
          SelectionManager.getInstance().reset();
        }

      }
    }
  }

  onBGup() {
    this.isResizing = false;
    this.setDragPanel(null);
    window.removeEventListener(MouseEvents.POINTER_UP, this.onBGupBinded as any);
  }

  onDragEnd() {
    let model = Model.getInstance();
    if (model.draggingPanel) {
      model.draggingPanel = false;
      this.setDragPanel(null);
      this.dragOffsetX = 0;
      this.dragOffsetY = 0;
    }

    this.isResizing = false;
  }

  scrollX(deltaX: number, content: PIXI.Container = this.contents): void {
    if (this.bgW > content.width) {
      return;
    }

    let posX = this.horizontalScrollbar.x - deltaX;
    if (posX < 0) {
      posX = 0;
    }
    if (posX > this.bgW - this.vsbw) {
      posX = this.bgW - this.vsbw;
    }

    const scrollPercentage =
      posX / (this.bgW - this.vsbw - this.horizontalScrollbar.width);

    content.x = -scrollPercentage * (content.width - this.bgW);
    this.horizontalScrollbar.x = posX;
    if (this.horizontalScrollbar.x < 0) {
      this.horizontalScrollbar.x = 0;
    }
    if (content.x + content.width < this.bgW) {
      content.x = this.bgW - content.width;
    }

    this.fixOutOfBounds();
    if (this.bgW < content.width) {
      this.horizontalScrollbar.visible = true;
    } else {
      this.horizontalScrollbar.visible = false;
    }

    if (this.bgH < content.height) {
      this.verticalScrollbar.visible = true;
    } else {
      this.verticalScrollbar.visible = false;
    }
  }

  scrollY(deltaY: number): void {
    if (this.bgH > this.contents.height) {
      return;
    }

    {
      ///
      let posY = this.verticalScrollbar.y - deltaY;
      if (posY < 0) {
        posY = 0;
      }
      if (posY > this.bgH - this.vsbw) {
        posY = this.bgH - this.vsbw;
      }

      const scrollPercentage =
        posY / (this.bgH - this.vsbh - this.verticalScrollbar.height);

      this.contents.y = -scrollPercentage * (this.contents.height - this.bgH);
      this.verticalScrollbar.y = posY;
      if (this.verticalScrollbar.y < 0) {
        this.verticalScrollbar.y = 0;
      }
      this.fixOutOfBounds();
      if (this.bgW < this.contents.width) {
        this.horizontalScrollbar.visible = true;
      } else {
        this.horizontalScrollbar.visible = false;
      }

      if (this.bgH < this.contents.height) {
        this.verticalScrollbar.visible = true;
      } else {
        this.verticalScrollbar.visible = false;
      }
    }
  }

  public update(delta: number) {
    if (!this.view.visible) {
      return;
    }
    let model = Model.getInstance();
    if (!model.mouseDown &&
        (model.mouseX !== this._lastBGMouseX || model.mouseY !== this._lastBGMouseY)) {
      this._lastBGMouseX = model.mouseX;
      this._lastBGMouseY = model.mouseY;
      this.onBGMouseMove(null);
    }

    if (this.bgH > this.contents.height) {
      this.verticalScrollbar.visible = false;
      this.contents.y = 0;
    }

    let changeMade: boolean = false;
    if (this.view && this.view === model.dragTargetPanel && model.mouseDown) {
      if (this.isResizing && this.initialMousePosition && !this.scrollingH && !this.scrollingV) {
        const deltaX = model.mouseX - this.initialMousePosition.x;
        const deltaY = model.mouseY - this.initialMousePosition.y;

        switch (this.resizeDirection) {
          case "right":
            changeMade = true;
            this.setBGSize(this.origWidth + deltaX, this.bgH);
            this.scrollX(0);
            break;
          case "bottom":
            changeMade = true;
            this.setBGSize(this.bgW, this.origHeight + deltaY);
            this.scrollY(0);
            break;
        }
      } else if (this.scrollingH) {
        changeMade = true;
        this.updateHScrollbar();
      } else if (this.scrollingV) {
        changeMade = true;
        this.updateVScrollbar();
      } else {
        const newPosition = this.view.parent.toLocal(
          new PIXI.Point(
            model.mouseX + this.dragOffsetX,
            model.mouseY + this.dragOffsetY
          )
        );
        if (this.view.x !== newPosition.x || this.view.y !== newPosition.y) {
          changeMade = true;
          this.view.position.set(newPosition.x, Math.max(40, newPosition.y));
          //this.fixOutOfBounds();
        }
      }
    }
    if (this.centerContent) {
      const userResizing = this.view === model.dragTargetPanel && model.mouseDown;
      // Every frame while the width changes (smooth while dragging), otherwise a few times a second.
      if (this.bgW !== this.lastFitBgW || ++this.fitFrame % 6 === 0) {
        if (this.fitContentWidth(!userResizing)) changeMade = true;
      }
    }

    if (!Model.panelChangeMade && changeMade) {
      Model.panelChangeMade = true;
    }

    if (this.view.x > model.renderer!.width) {
      this.view.x = model.renderer!.width - this.bgW;
    }
  }

  /**
   * Center `contents` horizontally, and (if `allowGrow`) widen the panel when the content has
   * grown wider than the panel since the last check. Returns true if the panel was widened.
   */
  protected fitContentWidth(allowGrow: boolean): boolean {
    this.lastFitBgW = this.bgW;
    const bounds = this.measureContent();
    if (!bounds) return false;

    const pad = Panel.CONTENT_PADDING;
    const scrollbarW = this.verticalScrollbar.visible ? this.vsbh : 0;
    let grew = false;

    if (allowGrow && this.lastContentWidth >= 0 && bounds.width > this.lastContentWidth + 1) {
      const needed = Math.ceil(bounds.width + pad * 2 + scrollbarW);
      const screenW = Model.getInstance().renderer?.width ?? Infinity;
      if (needed > this.bgW) {
        this.setBGSize(Math.min(needed, screenW), this.bgH);
        // Keep the widened panel on screen.
        if (this.view.x + this.bgW > screenW) {
          this.view.x = Math.max(0, screenW - this.bgW);
        }
        this.lastFitBgW = this.bgW;
        grew = true;
      }
    }
    this.lastContentWidth = bounds.width;

    const available = this.bgW - scrollbarW;
    if (bounds.width + pad * 2 <= available) {
      this.contents.x = Math.round((available - bounds.width) / 2 - bounds.x);
      this.horizontalScrollbar.visible = false;
    } else if (!this.horizontalScrollbar.visible) {
      // Too wide to center but no scrollbar is driving it: align to the left padding.
      this.contents.x = Math.round(pad - bounds.x);
    }
    return grew;
  }

  /**
   * Bounds of the visible content in `contents` space, leaving out the height marker (a
   * layout helper at x=0, not content). Null when there is nothing to measure.
   */
  private measureContent(): PIXI.Rectangle | null {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const p = new PIXI.Point();
    for (const child of this.contents.children) {
      if (child === this.heightMarker || !child.visible) continue;
      const b = (child as PIXI.Container).getLocalBounds();
      if (b.width <= 0 || b.height <= 0) continue;
      child.transform.updateLocalTransform();
      const m = child.transform.localTransform;
      for (const [x, y] of [[b.left, b.top], [b.right, b.top], [b.left, b.bottom], [b.right, b.bottom]]) {
        m.apply(p.set(x, y), p);
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      }
    }
    return maxX > minX ? new PIXI.Rectangle(minX, minY, maxX - minX, maxY - minY) : null;
  }

  protected fixOutOfBounds() {
    let model = Model.getInstance();
    if (this.view) {
      if (this.view.x + (this.view.width * 0.9) < 0) {
        this.view.x = -this.view.width * 0.9;
      }
      if (this.view.y < 20) {
        this.view.y = 20;
      }
      if (this.view.x > model.renderer!.width) {
        this.view.x = model.renderer!.width - this.bgW;
        if (this.view.x < 0) {
          this.view.x = 0;
        }
      }
      if (this.view.y + (this.view.height * 0.9) > model.renderer!.height) {
        this.view.y = model.renderer!.height - this.view.height * 0.9;
      }
    }
  }
}


