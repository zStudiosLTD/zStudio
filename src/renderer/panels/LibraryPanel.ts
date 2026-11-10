import * as PIXI from "pixi.js";
import TextInput from "../components/text-input";
import { BaseController } from "../entities/BaseController";
import { ContainerController } from "../entities/ContainerController";
import { MouseEvents } from "../Events";
import { GlobalEventDispatcher } from "../GlobalEventDispatcher";
import { HierarchyManager } from "../HierarchyManager";
import { Model } from "../Model";
import { PanelsManager } from "../PanelsManager";
import { StyleUtils } from "../utils/StyleUtils";
import { TemplatesManager } from "../utils/TemplatesManager";
import { UIUtils } from "../utils/UIUtils";
import { Panel } from "./Panel";
import { ComponentUtils } from "../utils/ComponenetUtils";

import { InputHandler } from "../utils/InputHandler";
import { AssetsMap } from "../utils/AssetsMap";
import { FloatingToolTip } from "../components/FloatingToolTip";

const ROW_H = 24;
const PREVIEW_H = 200;
const SEARCH_H = 30;


interface RowEntry {
  rowContainer: PIXI.Container;
  bg: PIXI.Graphics;
  accentBar: PIXI.Graphics;
  nameTF: PIXI.Text;
  countTF: PIXI.Text;
  plusIcon: PIXI.Graphics;
  xIcon: PIXI.Graphics;
  cont: ContainerController;
  selected: boolean;
  hovered: boolean;
}

export class LibraryPanel extends Panel {

  private itemContainer: PIXI.Container = new PIXI.Container();
  static activeInput: TextInput | null;
  static activeController: ContainerController | null;

  private searchBar: TextInput | null = null;
  private searchHeader: PIXI.Text | null = null;
  private onDownPressedBound: ((key: string) => void) | undefined;
  private onUpPressedBound: ((key: string) => void) | undefined;

  private input: TextInput = new TextInput({
    input: {
      fontFamily: "Arial", fontSize: "12px", padding: "2px 4px",
      width: "140px", color: StyleUtils.HtmlTheme.text, textAlign: "left",
    },
    box: {
      default:  { fill: StyleUtils.InputBGColor,    rounded: 3, stroke: { color: StyleUtils.InputBorderColor, width: 1 } },
      focused:  { fill: StyleUtils.InputBGFocused,  rounded: 3, stroke: { color: StyleUtils.AccentColor,      width: 1 } },
      disabled: { fill: StyleUtils.InputBGDisabled, rounded: 3 },
    },
  });
  private rendering: boolean = false;
  private inputsList: PIXI.Text[] = [];
  private rowEntries: RowEntry[] = [];

  // Transparent resize handle strip pinned to the very bottom of the panel.
  // Must sit above previewArea/searchBG so it actually receives pointer events.
  private bottomResizeHandle: PIXI.Graphics = new PIXI.Graphics();

  // Preview pane — pinned to bottom of view (not scrollable)
  private searchBG: PIXI.Graphics = new PIXI.Graphics();
  private previewArea: PIXI.Container = new PIXI.Container();
  private previewAreaBG: PIXI.Graphics = new PIXI.Graphics();
  private imgHolder: PIXI.Container = new PIXI.Container();
  private previewNameTF: PIXI.Text = new PIXI.Text("", {
    fontFamily: "Arial", fontSize: 11, fill: StyleUtils.MutedTextColor,
    wordWrap: false, breakWords: false,
  });
  private previewPlaceholderTF: PIXI.Text = new PIXI.Text("Select a template to preview", {
    fontFamily: "Arial", fontSize: 11, fill: 0x444444,
  });

  public static override PANEL_NAME: string = "Library";

  private get listH(): number {
    return Math.max(50, this.bgH - PREVIEW_H - SEARCH_H);
  }

  constructor(panelName: string) {
    super(panelName);

    this.view.x = 100;
    this.view.y = 100;

    // ── Preview pane (pinned, not in scrollable contents) ─────────────────
    this.previewArea.name = "previewArea";

    // BG filled in setBGSize
    this.previewArea.addChild(this.previewAreaBG);

    // "PREVIEW" header bar
    const headerBG = new PIXI.Graphics();
    headerBG.name = "previewHeaderBG";
    headerBG.beginFill(StyleUtils.PanelTopBarColor);
    headerBG.drawRect(0, 0, 300, 18);
    headerBG.endFill();
    this.previewArea.addChild(headerBG);

    const previewLabel = new PIXI.Text("PREVIEW", {
      fontFamily: "Arial", fontSize: 9, fill: 0x666666,
    });
    previewLabel.x = 8;
    previewLabel.y = 4;
    this.previewArea.addChild(previewLabel);

    this.previewNameTF.x = 8;
    this.previewNameTF.y = 22;
    this.previewArea.addChild(this.previewNameTF);

    this.previewPlaceholderTF.y = 0; // positioned in setBGSize
    this.previewArea.addChild(this.previewPlaceholderTF);

    this.imgHolder.name = "imgHolder";
    this.previewArea.addChild(this.imgHolder);

    this.view.addChild(this.previewArea);

    // ── Search bar background (added before search components so it sits behind them) ──
    this.view.addChild(this.searchBG);

    // ── Search bar ────────────────────────────────────────────────────────
    const searchBar = ComponentUtils.createInputField(
      this.view,
      "Search:",
      110,
      "",
      () => {
        Model.getInstance().setInputFocused(LibraryPanel.PANEL_NAME, true);
      },
      (v: string) => {
        if (v === "") { this.render(); return; }
        Model.getInstance().setInputFocused(LibraryPanel.PANEL_NAME, true);
        const vLower = v.trim().toLowerCase();
        const partial: string[] = [];
        for (const key of TemplatesManager.getAllKeys()) {
          const asset: BaseController = TemplatesManager.getAllControllers(key)[0];
          if (asset instanceof ContainerController) {
            const cont = asset as ContainerController;
            if (cont.isTemplate && !cont.disabled && (cont.templateName || "").toLowerCase().indexOf(vLower) !== -1) {
              partial.push(cont.templateName || "");
            }
          }
        }
        this.render(partial);
      },
      () => {
        Model.getInstance().setInputFocused(LibraryPanel.PANEL_NAME, false);
      },
      null,
      false,
      true,
      null,  // no mask — search bar lives below the list viewport
      {
        input: {
          fontFamily: "Arial", fontSize: "12px", padding: "2px 4px",
          width: "140px", color: StyleUtils.HtmlTheme.text, textAlign: "left",
        },
        box: {
          default:  { fill: StyleUtils.InputBGColor,    rounded: 3, stroke: { color: StyleUtils.InputBorderColor, width: 1 } },
          focused:  { fill: StyleUtils.InputBGFocused,  rounded: 3, stroke: { color: StyleUtils.AccentColor,      width: 1 } },
          disabled: { fill: StyleUtils.InputBGDisabled, rounded: 3 },
        },
      }
    );
    this.searchBar = searchBar.input;
    this.searchHeader = searchBar.header;

    // ── Scrollable list ───────────────────────────────────────────────────
    this.itemContainer.name = "itemContainer";
    this.itemContainer.y = 4;
    this.contents.addChild(this.itemContainer);

    this.onDownPressedBound = this.onDownPressed.bind(this);
    this.onUpPressedBound = this.onUpPressed.bind(this);
    InputHandler.getInstance().regiterForKeyUp(Model.KEYS.DOWN, this.onDownPressedBound);
    InputHandler.getInstance().regiterForKeyUp(Model.KEYS.UP, this.onUpPressedBound);

    // Resize handle: always on top so it receives pointer events over previewArea/searchBG.
    this.bottomResizeHandle.name = "bottomResizeHandle";
    this.bottomResizeHandle.interactive = true;
    this.bottomResizeHandle.cursor = "ns-resize";
    this.bottomResizeHandle.eventMode = "static";
    this.bottomResizeHandle.on("pointerdown", () => {
      this.resizeDirection = "bottom";
      this.isResizing = true;
      this.onBGMopuseDown();
    });
    this.view.addChild(this.bottomResizeHandle);

    this.setBGSize(220, 420);
  }

  // ── Row helpers ───────────────────────────────────────────────────────────

  private drawRowBG(bg: PIXI.Graphics, width: number, hovered: boolean, selected: boolean) {
    bg.clear();
    let color = 0x000000;
    let alpha = 0;
    if (selected) { color = 0x2B2416; alpha = 1; }
    else if (hovered) { color = 0x2E2E2E; alpha = 1; }
    bg.beginFill(color, alpha);
    bg.drawRect(0, 0, width, ROW_H);
    bg.endFill();
    // subtle bottom separator
    bg.lineStyle(1, 0x2A2A2A, 1);
    bg.moveTo(0, ROW_H - 1);
    bg.lineTo(width, ROW_H - 1);
  }

  private makeIconPlus(size: number, color: number): PIXI.Graphics {
    const g = new PIXI.Graphics();
    const half = size / 2;
    const arm = size * 0.32;
    g.lineStyle(1.5, color, 1);
    g.moveTo(half, half - arm); g.lineTo(half, half + arm);
    g.moveTo(half - arm, half); g.lineTo(half + arm, half);
    g.hitArea = new PIXI.Rectangle(0, 0, size, size);
    g.eventMode = "dynamic";
    g.interactive = true;
    return g;
  }

  private makeIconX(size: number, color: number): PIXI.Graphics {
    const g = new PIXI.Graphics();
    const pad = size * 0.25;
    g.lineStyle(1.5, color, 1);
    g.moveTo(pad, pad); g.lineTo(size - pad, size - pad);
    g.moveTo(size - pad, pad); g.lineTo(pad, size - pad);
    g.hitArea = new PIXI.Rectangle(0, 0, size, size);
    g.eventMode = "dynamic";
    g.interactive = true;
    return g;
  }

  private rowContentWidth(): number {
    return this.bgW - 12;
  }

  // ── Keyboard navigation ───────────────────────────────────────────────────

  onUpPressed(): void {
    if (!Model.getInstance().isInputFocused(LibraryPanel.PANEL_NAME)) return;
    if (!LibraryPanel.activeController || this.inputsList.length === 0) return;
    const templateName = LibraryPanel.activeController.templateName;
    const idx = this.inputsList.findIndex(t => t.text === templateName);
    const nextTF = this.inputsList[idx - 1];
    if (nextTF) this.activateRow(nextTF);
  }

  onDownPressed(): void {
    if (!Model.getInstance().isInputFocused(LibraryPanel.PANEL_NAME)) return;
    if (!LibraryPanel.activeController || this.inputsList.length === 0) return;
    const templateName = LibraryPanel.activeController.templateName;
    const idx = this.inputsList.findIndex(t => t.text === templateName);
    const nextTF = this.inputsList[idx + 1];
    if (nextTF) this.activateRow(nextTF);
  }

  private activateRow(nameTF: PIXI.Text) {
    this.itemContainer.addChild(this.input);
    const rowCont = nameTF.parent as PIXI.Container;
    this.input.x = rowCont ? rowCont.x : 0;
    this.input.y = rowCont ? rowCont.y + nameTF.y : nameTF.y;
    this.input.setInputStyle?.("width", `${this.rowContentWidth()}px`);
    this.input.text = nameTF.text;
    this.input.focus();
    GlobalEventDispatcher.getInstance().dispatchEvent("CLEAR_SELECTION");
    const cont = (nameTF as any).cont as ContainerController;
    LibraryPanel.activeController = cont;
    LibraryPanel.activeInput = this.input;
    this.drawPreviewImg(cont);
    this.select(cont.getView() as PIXI.Container);
    Model.getInstance().setInputFocused(LibraryPanel.PANEL_NAME, true);
  }

  // ── Panel sizing ──────────────────────────────────────────────────────────

  public override setBGSize(w: number, h: number) {
    // Guard: Panel's base constructor calls setBGSize before our fields exist
    if (!this.previewArea) {
      super.setBGSize(w, h);
      return;
    }

    // Pass FULL height to super so bgH = h and origHeight saves correctly for resize
    // Our setMask() override is called inside super.setBGSize and uses this.listH
    super.setBGSize(w, h);

    // super placed horizontal scrollbar at bgH - vsbh; move it to listH boundary
    this.horizontalScrollbar.y = this.listH - this.vsbh;
    // Correct vertical scrollbar visibility (super checked bgH vs contents.height)
    this.verticalScrollbar.visible = this.contents.height > this.listH;

    // Preview pane sits between the list and search bar
    this.previewArea.y = this.listH;

    // Search bar background — a distinct strip below the preview
    const searchTop = this.listH + PREVIEW_H;
    this.searchBG.clear();
    this.searchBG.beginFill(StyleUtils.PanelTopBarColor);
    this.searchBG.drawRect(0, searchTop, w, SEARCH_H);
    this.searchBG.endFill();
    this.searchBG.lineStyle(1, 0x383838, 1);
    this.searchBG.moveTo(0, searchTop);
    this.searchBG.lineTo(w, searchTop);

    // Position search label and input centred vertically inside the SEARCH_H strip
    const inputH = 18;
    const inputY = searchTop + Math.round((SEARCH_H - inputH) / 2);
    if (this.searchHeader) {
      this.searchHeader.x = 8;
      this.searchHeader.y = searchTop + Math.round((SEARCH_H - this.searchHeader.height) / 2);
    }
    if (this.searchBar) {
      const labelEnd = 8 + (this.searchHeader?.width ?? 48) + 4;
      (this.searchBar as any).x = labelEnd;
      (this.searchBar as any).y = inputY;
      this.searchBar.setInputStyle?.("width", `${w - labelEnd - 10}px`);
    }

    // Resize preview BG
    this.previewAreaBG.clear();
    this.previewAreaBG.beginFill(0x1C1C1C);
    this.previewAreaBG.drawRect(0, 0, this.bgW, PREVIEW_H);
    this.previewAreaBG.endFill();
    this.previewAreaBG.lineStyle(1, 0x383838, 1);
    this.previewAreaBG.moveTo(0, 0);
    this.previewAreaBG.lineTo(this.bgW, 0);

    // Resize the header bar inside previewArea
    const headerBG = this.previewArea.getChildByName("previewHeaderBG") as PIXI.Graphics;
    if (headerBG) {
      headerBG.clear();
      headerBG.beginFill(StyleUtils.PanelTopBarColor);
      headerBG.drawRect(0, 0, this.bgW, 18);
      headerBG.endFill();
    }

    // Centre placeholder text
    if (this.previewPlaceholderTF) {
      this.previewPlaceholderTF.x = this.bgW / 2 - this.previewPlaceholderTF.width / 2;
      this.previewPlaceholderTF.y = PREVIEW_H / 2 - this.previewPlaceholderTF.height / 2 + 10;
    }

    // Update row widths
    const rw = this.rowContentWidth();
    for (const entry of this.rowEntries) {
      this.drawRowBG(entry.bg, rw, entry.hovered, entry.selected);
      entry.accentBar.height = ROW_H;
      const xRight = rw - 4;
      entry.xIcon.x = xRight - 14;
      entry.plusIcon.x = xRight - 30;
      entry.countTF.x = xRight - 44 - entry.countTF.width;
      entry.rowContainer.hitArea = new PIXI.Rectangle(0, 0, rw, ROW_H);
    }

    // Re-centre the preview image
    this.repositionPreviewImage();

    // Keep the bottom resize handle pinned to the very bottom edge of the panel.
    // Use a narrow strip (5px) so it doesn't overlap the search bar's clickable area.
    if (this.bottomResizeHandle) {
      const handleH = 5;
      this.bottomResizeHandle.clear();
      this.bottomResizeHandle.beginFill(0xffffff, 0.01); // nearly transparent but hittable
      this.bottomResizeHandle.drawRect(0, 0, w, handleH);
      this.bottomResizeHandle.endFill();
      this.bottomResizeHandle.y = h - handleH;
    }
  }

  public override setMask() {
    // Clip only to the list viewport, not the search/preview area below it
    this.mask.width = this.bgW;
    this.mask.height = this.listH;
    this.contents.mask = this.mask;
    this.horizontalScrollbar.mask = this.mask;
    this.verticalScrollbar.mask = this.mask;
  }

  public override scrollY(deltaY: number): void {
    if (this.listH >= this.contents.height) return;

    let posY = this.verticalScrollbar.y - deltaY;
    if (posY < 0) posY = 0;
    if (posY > this.listH - this.vsbw) posY = this.listH - this.vsbw;

    const denom = this.listH - this.vsbh - this.verticalScrollbar.height;
    const pct = denom > 0 ? posY / denom : 0;
    this.contents.y = -pct * (this.contents.height - this.listH);
    this.verticalScrollbar.y = Math.max(0, posY);

    this.fixOutOfBounds();
    this.horizontalScrollbar.visible = this.bgW < this.contents.width;
    this.verticalScrollbar.visible = this.listH < this.contents.height;
  }

  public override updateVScrollbar(scrollContent: boolean = true) {
    const model = Model.getInstance();
    let posY = model.mouseY - this.view.y + this.scrollVOffset;
    if (posY < 0) posY = 0;
    if (posY > this.listH - this.vsbw) posY = this.listH - this.vsbw;

    const denom = this.listH - this.vsbh - this.verticalScrollbar.height;
    const pct = denom > 0 ? posY / denom : 0;
    if (scrollContent) {
      this.contents.y = -pct * (this.contents.height - this.listH);
    } else {
      posY = denom > 0
        ? -this.contents.y / (this.contents.height - this.listH) * denom
        : 0;
    }
    this.verticalScrollbar.y = Math.max(0, posY);
  }

  // ── Selection ─────────────────────────────────────────────────────────────

  select(target: PIXI.Container) {
    if (!target) return;
    const cont = AssetsMap.get(target) as ContainerController;
    if (!cont) return;
    for (const entry of this.rowEntries) {
      const isSelected = entry.cont.templateName === cont.templateName;
      entry.selected = isSelected;
      this.drawRowBG(entry.bg, this.rowContentWidth(), entry.hovered, isSelected);
      entry.accentBar.visible = isSelected;
      entry.nameTF.style = isSelected ? StyleUtils.styleSelected : StyleUtils.style;
    }
    this.drawPreviewImg(cont);
  }

  // ── Update ────────────────────────────────────────────────────────────────

  public override update(_delta: number) {
    const model = Model.getInstance();
    if (!model.mouseDown) {
      this.onBGMouseMove(null);
    }

    // Use listH (not bgH) so scroll logic ignores the preview/search area below
    if (this.listH > this.contents.height) {
      this.verticalScrollbar.visible = false;
      this.contents.y = 0;
    } else {
      this.verticalScrollbar.visible = true;
    }

    let changeMade = false;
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
          new PIXI.Point(model.mouseX + this.dragOffsetX, model.mouseY + this.dragOffsetY)
        );
        if (this.view.x !== newPosition.x || this.view.y !== newPosition.y) {
          changeMade = true;
          this.view.position.set(newPosition.x, Math.max(40, newPosition.y));
        }
      }
    }
    if (!Model.panelChangeMade && changeMade) Model.panelChangeMade = true;

    if (this.view.x > model.renderer!.width) {
      this.view.x = model.renderer!.width - this.bgW;
    }

    if (Model.keysPressed[Model.KEYS.ENTER] && LibraryPanel.activeInput) {
      const newName = LibraryPanel.activeInput.text || "";
      const oldName = LibraryPanel.activeController?.templateName || "";
      if (newName !== oldName) {
        if (TemplatesManager.exists(newName)) {
          LibraryPanel.activeInput.text = oldName;
          FloatingToolTip.createTooltip("floatingToolTip.template_name_exists");
        } else if (LibraryPanel.activeController) {
          TemplatesManager.replaceName(oldName, newName);
          LibraryPanel.activeInput.blur();
          LibraryPanel.activeInput = null;
          LibraryPanel.activeController = null;
        }
      }
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  public render(allTemplates: string[] = TemplatesManager.getAllKeys()) {
    if (this.rendering) return;
    this.rendering = true;

    allTemplates.sort();
    this.rowEntries = [];
    this.inputsList = [];

    // Rescue the reusable input field before destroying rows — it must not be destroyed
    if ((this.input as any).parent === this.itemContainer) {
      this.itemContainer.removeChild(this.input as any);
    }

    // Clear existing rows
    while (this.itemContainer.children.length > 0) {
      const child = this.itemContainer.children[0] as any;
      if (typeof child.destroy === "function") child.destroy({ children: true });
      else this.itemContainer.removeChild(child);
    }

    let posY = 0;
    const rw = this.rowContentWidth();

    for (const key of allTemplates) {
      if (key === "main") continue;
      const asset: BaseController = TemplatesManager.getAllControllers(key)[0];
      if (!(asset instanceof ContainerController)) continue;
      const cont = asset as ContainerController;
      if (!cont.isTemplate || cont.disabled) continue;

      const templateName = cont.templateName || "";
      const instanceCount = TemplatesManager.getAllControllers(templateName)?.length ?? 0;

      const rowContainer = new PIXI.Container();
      rowContainer.y = posY * ROW_H;
      rowContainer.eventMode = "dynamic";

      // Row background
      const bg = new PIXI.Graphics();
      this.drawRowBG(bg, rw, false, false);
      rowContainer.addChild(bg);

      // Left accent bar (golden, 2px, only visible when selected)
      const accentBar = new PIXI.Graphics();
      accentBar.beginFill(StyleUtils.AccentColor);
      accentBar.drawRect(0, 0, 2, ROW_H);
      accentBar.endFill();
      accentBar.visible = false;
      rowContainer.addChild(accentBar);

      // Template name text
      const nameTF = new PIXI.Text(templateName, StyleUtils.style);
      nameTF.x = 10;
      nameTF.y = Math.round((ROW_H - nameTF.height) / 2);
      nameTF.eventMode = "dynamic";
      nameTF.interactive = true;
      (nameTF as any).cont = cont;
      rowContainer.addChild(nameTF);
      this.inputsList.push(nameTF);

      // Instance count badge
      const countTF = new PIXI.Text(String(instanceCount), {
        fontFamily: "Arial", fontSize: 10, fill: instanceCount > 0 ? StyleUtils.MutedTextColor : 0x444444,
      });
      countTF.y = Math.round((ROW_H - countTF.height) / 2);
      rowContainer.addChild(countTF);

      // + button (add instance)
      const plusIcon = this.makeIconPlus(14, StyleUtils.BrightGreen);
      plusIcon.y = Math.round((ROW_H - 14) / 2);
      plusIcon.alpha = 0.6;
      rowContainer.addChild(plusIcon);

      // × button (delete)
      const xIcon = this.makeIconX(14, StyleUtils.RedColor);
      xIcon.y = Math.round((ROW_H - 14) / 2);
      xIcon.alpha = 0.5;
      rowContainer.addChild(xIcon);

      // Reposition right-side elements with current width
      const xRight = rw - 4;
      xIcon.x = xRight - 14;
      plusIcon.x = xRight - 30;
      countTF.x = xRight - 44 - countTF.width;

      // ── Events ────────────────────────────────────────────────────────

      const entry: RowEntry = { rowContainer, bg, accentBar, nameTF, countTF, plusIcon, xIcon, cont, selected: false, hovered: false };
      this.rowEntries.push(entry);

      // Hit the full row width regardless of bg alpha
      rowContainer.hitArea = new PIXI.Rectangle(0, 0, rw, ROW_H);

      rowContainer.on("pointerover", () => {
        entry.hovered = true;
        plusIcon.alpha = 1;
        xIcon.alpha = 0.85;
        if (!entry.selected) this.drawRowBG(bg, rw, true, false);
      });
      rowContainer.on("pointerout", () => {
        entry.hovered = false;
        plusIcon.alpha = 0.6;
        xIcon.alpha = 0.5;
        if (!entry.selected) this.drawRowBG(bg, rw, false, false);
      });
      rowContainer.on(MouseEvents.POINTER_DOWN, () => {
        this.onRowClicked(entry);
      });

      nameTF.on("click", () => {
        // Place inline rename input spanning the full row width
        this.itemContainer.addChild(this.input);
        this.input.x = rowContainer.x;
        this.input.y = rowContainer.y + nameTF.y;
        this.input.setInputStyle?.("width", `${this.rowContentWidth()}px`);
        this.input.text = templateName;
        this.input.focus();
        LibraryPanel.activeInput = this.input;
        Model.getInstance().setInputFocused(LibraryPanel.PANEL_NAME, true);
      });

      plusIcon.on(MouseEvents.POINTER_DOWN, (e: any) => {
        e.stopPropagation();
        const topAsset = HierarchyManager.getInstance().getTop();
        const topCont = AssetsMap.get(topAsset) as ContainerController;
        if (topCont?.templateName === templateName) return;
        this.dispatchEvent("INSTANCE_CREATED_FROM_TEMPLATE", cont);
      });

      xIcon.on(MouseEvents.POINTER_DOWN, (e: any) => {
        e.stopPropagation();
        PanelsManager.getInstance().showPopupMessage(
          "Delete Template",
          `Are you sure you want to delete the template: ${templateName}?`,
          () => {
            TemplatesManager.deleteTemplate(templateName, true, cont);
            GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
          },
          () => {}
        );
      });

      nameTF.on("blur", () => {
        Model.getInstance().setInputFocused(LibraryPanel.PANEL_NAME, false);
        LibraryPanel.activeController = null;
        LibraryPanel.activeInput = null;
      });

      this.itemContainer.addChild(rowContainer);
      posY++;
    }

    // Refresh scrollbar now that content height is known
    this.verticalScrollbar.visible = this.contents.height > this.listH;

    this.rendering = false;
  }

  private onRowClicked(entry: RowEntry) {
    GlobalEventDispatcher.getInstance().dispatchEvent("CLEAR_SELECTION");
    LibraryPanel.activeController = entry.cont;
    this.drawPreviewImg(entry.cont);
    this.select(entry.cont.getView() as PIXI.Container);
    Model.getInstance().setInputFocused(LibraryPanel.PANEL_NAME, true);
  }

  // ── Preview image ─────────────────────────────────────────────────────────

  drawPreviewImg(cont: ContainerController) {
    if (!cont?.getView()) return;

    // Clear old preview
    while (this.imgHolder.children.length) {
      const old = this.imgHolder.children[0] as PIXI.Sprite;
      old.removeFromParent();
      if (old.texture && old.texture !== PIXI.Texture.EMPTY) old.texture.destroy(true);
      old.destroy();
    }

    this.previewPlaceholderTF.visible = false;
    this.previewNameTF.text = cont.templateName || "";

    const bitmapTexture = UIUtils.drawContainerToTexture(
      cont.getView() as PIXI.Container,
      Model.getInstance().renderer as PIXI.Renderer
    );
    const sprite = new PIXI.Sprite(bitmapTexture);
    const maxH = PREVIEW_H - 42;

    const srcW = sprite.width;
    const srcH = sprite.height;
    if (srcW > 0 && srcH > 0) {
      const scale = Math.min((this.bgW - 20) / srcW, maxH / srcH, 1);
      sprite.width = srcW * scale;
      sprite.height = srcH * scale;
    }

    this.imgHolder.addChild(sprite);
    this.repositionPreviewImage();
  }

  private repositionPreviewImage() {
    if (this.imgHolder.children.length === 0) return;
    const sprite = this.imgHolder.children[0] as PIXI.Sprite;
    const maxH = PREVIEW_H - 42;
    this.imgHolder.x = Math.round((this.bgW - sprite.width) / 2);
    this.imgHolder.y = 18 + Math.round((maxH - sprite.height) / 2) + 12;
  }

  // ── Reset + destroy ───────────────────────────────────────────────────────

  reset() {
    this.input.blur();
    this.input.removeFromParent();
    LibraryPanel.activeInput = null;
    LibraryPanel.activeController = null;
    Model.getInstance().setInputFocused(LibraryPanel.PANEL_NAME, false);
  }

  public override destroy(): void {
    if (this.onDownPressedBound) InputHandler.getInstance().unregisterForKeyUp(Model.KEYS.DOWN, this.onDownPressedBound);
    if (this.onUpPressedBound) InputHandler.getInstance().unregisterForKeyUp(Model.KEYS.UP, this.onUpPressedBound);
    while (this.imgHolder.children.length) {
      const old = this.imgHolder.children[0] as PIXI.Sprite;
      old.removeFromParent();
      if (old.texture && old.texture !== PIXI.Texture.EMPTY) old.texture.destroy(true);
      old.destroy();
    }
    super.destroy();
  }
}
