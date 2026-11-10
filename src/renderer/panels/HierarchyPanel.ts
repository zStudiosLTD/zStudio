import { Button } from "@pixi/ui";
import * as PIXI from "pixi.js";
import { AssetHolderController } from "../AssetHolderController";
import { BaseController } from "../entities/BaseController";
import { SelectionManager } from "../entities/SelectionManager";
import { MouseEvents } from "../Events";
import { GlobalEventDispatcher } from "../GlobalEventDispatcher";
import { HierarchyManager } from "../HierarchyManager";
import { Model } from "../Model";
import { MathUtils } from "../utils/MathUtils";
import { StyleUtils } from "../utils/StyleUtils";
import { UIUtils } from "../utils/UIUtils";
import { Panel } from "./Panel";
import { ComponentSpacing, ComponentUtils } from "../utils/ComponenetUtils";
import { AssetsMap } from "../utils/AssetsMap";
import { SpineController } from "../entities/SpineController";
import { Particle } from "@pixi/particle-emitter";
import { ParticleController } from "../entities/ParticleController";
import { NextFrameUtil } from "../utils/NextFrameUtil";
import { Updatables } from "../utils/Updatables";
import { ContainerController } from "../entities/ContainerController";
import { GraphicsController } from "../entities/GraphicsController";
import { Interactions } from "../Interactions";
import { SpriteController } from "../entities/SpriteController";
import { InputHandler } from "../utils/InputHandler";
import TextInput from "../components/text-input";
import { PanelsManager } from "../PanelsManager";

export class HierarchyPanel extends Panel {
  static lastClickTime = 0;
  static doubleClickThreshold = 300;
  private background: PIXI.Graphics = new PIXI.Graphics();
  private container: PIXI.Container = new PIXI.Container();
  private rowBgContainer: PIXI.Container = new PIXI.Container();
  private searchHeader: PIXI.Text | null = null;
  private onListingDownBinded = this.onListingDown.bind(this);
  private onPointerUpBinded = this.onPointerUp.bind(this);
  private onPointerOverBinded = this.onPointerOver.bind(this);
  private onPointerOutBinded = this.onPointerOut.bind(this);
  private timeout: any;
  private dragging: boolean = false;
  private rendering: boolean = false;
  private static draggedAssetTXT: PIXI.Text | null = null;
  private static currentHoverTarget: PIXI.Container | null = null;
  private static currentHoverSlot: { slotName: string; spineView: PIXI.Container } | null = null;
  // Sibling-reorder drag state: the row currently hovered, the asset it's connected to
  // (as a reorder reference point), and whether the drop zone within that row resolves
  // to "before"/"after" (insert as sibling) or "into" (existing nest-inside behavior).
  private static currentHoverRowText: PIXI.Text | null = null;
  private static currentHoverReference: PIXI.Container | null = null;
  private static currentHoverPosition: "before" | "after" | "into" | null = null;
  private assetToTextMap: Map<PIXI.Container, PIXI.Text> = new Map<PIXI.Container, PIXI.Text>();
  private blackBG: PIXI.Graphics | null = null;
  private dropIndicatorLine: PIXI.Graphics = new PIXI.Graphics();
  private lastZoneWasInto: boolean = false;
  //private exportBTN: Button | undefined;

  private searchBar: TextInput | null = null;
  private searchResults: PIXI.Container[] = [];
  private currentSearchIndex: number = -1;
  private plusBtn: PIXI.Graphics | null = null;
  private minusBtn: PIXI.Graphics | null = null;
  public static override PANEL_NAME: string = "Hierarchy";

  posY: number = 0;
  constructor(panelName: string) {
    super(panelName);
    let model = Model.getInstance();

    this.setBGSize(250, 400);

    this.rowBgContainer.y = 30;
    this.contents.addChildAt(this.rowBgContainer, 0); // behind container
    this.contents.addChild(this.container);
    this.container.y = 30;

    // Sibling-insertion indicator: lives directly on `contents` (not `container`/
    // `rowBgContainer`) because render() destroys and clears the children of both
    // of those every redraw, which would leave this as a dangling destroyed reference.
    this.dropIndicatorLine.visible = false;
    this.contents.addChild(this.dropIndicatorLine);

    this.blackBG = new PIXI.Graphics();
    this.blackBG.beginFill(StyleUtils.PanelTopBarColor, 1);
    this.blackBG.drawRect(0, 0, this.bgW, 30);
    this.blackBG.endFill();
    this.view.addChild(this.blackBG);

    // Add search bar
    let smallBox = StyleUtils.textInputObjComponent;
    smallBox.input.width = "120px";
    smallBox.input.padding = "4px 4px 4px 4px";
    let searchBar = ComponentUtils.createInputField(
      this.view,
      "Search:",
      150,
      "",
      () => {
        let model = Model.getInstance();
        model.setInputFocused(HierarchyPanel.PANEL_NAME, true);
      },
      (v: string) => {
        if (v === "") {
          this.searchResults = [];
          this.currentSearchIndex = -1;
          this.unhighlightAll();
          return;
        }
        let vLower = v.trim().toLowerCase();
        this.searchResults = [];
        let assetsHolder: PIXI.Container = Model.getInstance().assetsHolder!;
        this.collapseAll(assetsHolder);
        this.collectAndExpandMatchingAssets(assetsHolder, vLower);
        if (this.searchResults.length > 0) {
          this.currentSearchIndex = 0;
          this.render(); // Re-render after expanding
          this.highlightAndScrollTo(this.searchResults[0]);
        }
      },
      () => {
        let model = Model.getInstance();
        model.setInputFocused(HierarchyPanel.PANEL_NAME, false);
      },
      null,
      false,
      false,
      this.mask,
      smallBox
    );
    this.searchBar = searchBar.input;
    this.searchHeader = searchBar.header;
    this.blackBG!.height = searchBar.input.height + 10;
    this.blackBG!.mask = this.mask;

    // Side-by-side: label then input with a small gap
    this.searchHeader.x = 8;
    this.searchHeader.y = 5 + Math.round((searchBar.input.height - this.searchHeader.height) / 2);
    const labelEnd = this.searchHeader.x + this.searchHeader.width + 4;
    searchBar.input.x = labelEnd;
    searchBar.input.y = 5;

    // Add up and down arrow buttons
    this.plusBtn = ComponentUtils.drawUpArrow();
    this.minusBtn = ComponentUtils.drawDownArrow();
    this.plusBtn.mask = this.mask;
    this.minusBtn.mask = this.mask;
    this.plusBtn.x = labelEnd + searchBar.input.width + 6;
    this.plusBtn.y = 5;
    this.minusBtn.x = this.plusBtn.x + this.plusBtn.width + 4;
    this.minusBtn.y = 5;
    this.view.addChild(this.plusBtn);
    this.view.addChild(this.minusBtn);

    this.plusBtn.on(MouseEvents.POINTER_DOWN, () => {
      if (this.searchResults.length > 0) {
        this.currentSearchIndex = (this.currentSearchIndex + 1) % this.searchResults.length;
        let assetsHolder: PIXI.Container = Model.getInstance().assetsHolder!;
        this.collapseAll(assetsHolder);
        this.highlightAndScrollTo(this.searchResults[this.currentSearchIndex]);
      }
    });

    this.minusBtn.on(MouseEvents.POINTER_DOWN, () => {
      if (this.searchResults.length > 0) {
        this.currentSearchIndex = (this.currentSearchIndex - 1 + this.searchResults.length) % this.searchResults.length;
        let assetsHolder: PIXI.Container = Model.getInstance().assetsHolder!;
        this.collapseAll(assetsHolder);
        this.highlightAndScrollTo(this.searchResults[this.currentSearchIndex]);
      }
    });

    this.view.position.set(500, 150);
    this.fixOutOfBounds();

    this.setBGSize(this.bgW, this.bgH);
    window.addEventListener(MouseEvents.POINTER_UP, this.onPointerUpBinded as any);

    /*
    InputHandler.getInstance().regiterForKeyUp(
      Model.KEYS.UP,
      this.onKeyUpBinded!
    );

    InputHandler.getInstance().regiterForKeyUp(
      Model.KEYS.DOWN,
      this.onKeyDownBinded!
    );
    */
  }

  private drawRowBG(bg: PIXI.Graphics, width: number, hovered: boolean, selected: boolean) {
    const state = (bg as any).rowState;
    if (state) { state.hovered = hovered; state.selected = selected; }

    bg.clear();
    if (selected) {
      bg.beginFill(0x2B2416);
      bg.drawRect(0, 0, width, 20);
      bg.endFill();
      // Golden left accent bar
      bg.beginFill(StyleUtils.AccentColor);
      bg.drawRect(0, 0, 2, 20);
      bg.endFill();
    } else if (hovered) {
      bg.beginFill(0x2A2A2A);
      bg.drawRect(0, 0, width, 20);
      bg.endFill();
    }
    // Subtle row separator line
    bg.lineStyle(1, 0x262626, 1);
    bg.moveTo(0, 19);
    bg.lineTo(width, 19);
  }

  public override setBGSize(_width: number, _height: number, color: number = StyleUtils.PanelBGColor) {
    super.setBGSize(_width, _height, color);
    if (this.blackBG) {
      this.blackBG.width = this.bgW;
    }

    // Update all row background widths
    if (this.rowBgContainer) {
      for (const child of this.rowBgContainer.children) {
        const bg = child as PIXI.Graphics;
        const state = (bg as any).rowState;
        if (state) this.drawRowBG(bg, _width, state.hovered, state.selected);
      }
    }

    // Resize search input, keeping label fixed at left
    if (this.searchBar && this.searchBar.setInputStyle && this.searchHeader) {
      const labelEnd = this.searchHeader.x + this.searchHeader.width + 4;
      const arrowsW = (this.plusBtn ? this.plusBtn.width + 4 : 0) + (this.minusBtn ? this.minusBtn.width + 4 : 0);
      this.searchBar.setInputStyle('width', `${_width - labelEnd - arrowsW - 16}px`);
      if (this.plusBtn) {
        this.plusBtn.x = labelEnd + this.searchBar.width + 6;
      }
      if (this.minusBtn) {
        this.minusBtn.x = (this.plusBtn ? this.plusBtn.x + this.plusBtn.width : 0) + 4;
      }
    }

    // Left-align the tree (centering breaks full-width row backgrounds)
    if (this.container) {
      this.container.x = 0;
    }
  }

  public render() {
    if (this.rendering) {
      return;
      NextFrameUtil.scheduleActionForNextFrame("renderingHierarchy", () => {
        this.rendering = false;
        this.render();
      });
      return;
    }
    this.rendering = true;
    let model = Model.getInstance();
    this.assetToTextMap.clear();

    // Clear row background layer
    while (this.rowBgContainer.children.length > 0) {
      const c = this.rowBgContainer.removeChildAt(0) as PIXI.DisplayObject;
      c.destroy();
    }

    // Properly dispose of all assets before redraw
    while (this.container.children.length > 0) {
      const asset = this.container.children[0];
      // Remove event listeners and destroy PIXI.Text
      if (asset instanceof PIXI.Text) {
        const text = asset as PIXI.Text;
        text.removeAllListeners();
        text.destroy();
      } else if (asset instanceof PIXI.Graphics) {
        asset.destroy();
      } else if (asset instanceof PIXI.Container) {
        // If any custom container was added, destroy it (safe for lines, etc.)
        asset.destroy({ children: true });
      } else if (typeof (asset as any).destroy === 'function') {
        // Fallback for any other PIXI.DisplayObject
        (asset as any).destroy();
      }
      this.container.removeChild(asset);
    }
    /**/
    this.posY = 0;
    let assetsHolder: PIXI.Container = model.assetsHolder!;
    (assetsHolder as any).drillDown = true;
    this.drillDown(assetsHolder.parent, null, 10);

    this.heightMarker.y = 10 + (this.posY + 1) * 20 + 50;

    /* */
    this.setBGSize(this.bgW, this.bgH);
    this.rendering = false;
  }



  drillDown(
    parent: PIXI.Container,
    textParent: PIXI.Text | null,
    offestX: number
  ) {

    for (let i = parent.children.length - 1; i >= 0; i--) {
      let asset: PIXI.Container = parent.children[i] as PIXI.Container;
      if (asset instanceof PIXI.Graphics) {
        continue;
      }
      let controller: BaseController | undefined = AssetsMap.get(
        asset
      );
      if (!controller) {
        continue; // Skip if no controller found
      }
      let style: PIXI.TextStyle = StyleUtils.getStyle(controller!.getStyleType());
      let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
      if (dragTargets.indexOf(asset) != -1) {
        style = StyleUtils.styleSelected;
      }

      const rowY = 10 + this.posY * 20;
      let text = new PIXI.Text(asset.name || "", style);
      text.position.set(offestX + 20, rowY);
      text.style = { ...text.style, wordWrap: false, breakWords: false };
      text.resolution = 2; // for sharper text if needed

      // Full-width row background (in the separate bg layer, behind text/lines)
      const rowBg = new PIXI.Graphics();
      (rowBg as any).rowState = { selected: dragTargets.indexOf(asset) !== -1, hovered: false };
      rowBg.y = rowY;
      this.drawRowBG(rowBg, this.bgW, false, (rowBg as any).rowState.selected);
      this.rowBgContainer.addChild(rowBg);
      (text as any).rowBg = rowBg;

      this.posY++;

      this.container.addChild(text);
      text.eventMode = "dynamic";
      (text as any).connectedAsset = asset;
      this.assetToTextMap.set(asset, text);

      text.on(MouseEvents.POINTER_DOWN, this.onListingDownBinded);
      text.on(MouseEvents.POINTER_OVER, this.onPointerOverBinded);
      text.on(MouseEvents.POINTER_OUT, this.onPointerOutBinded);

      if (textParent) {
        let line: PIXI.Graphics = new PIXI.Graphics();
        line.lineStyle(1, 0x3A3A3A, 1);
        line.moveTo(textParent.x - 5, textParent.y + textParent.height / 2);
        line.lineTo(textParent.x - 5, text.y + text.height / 2);
        line.lineTo(text.x - 5, text.y + text.height / 2);
        this.container.addChildAt(line, 0);
      }

      if (SpineController.isSpine(asset)) {
        const spineCtrl = controller as SpineController;
        const slotNames = spineCtrl.getSlotNames();
        if (slotNames.length > 0) {
          const plus = (asset as any).drillDown ? ComponentUtils.drawMinus() : ComponentUtils.drawPlus();
          plus.scale.x = plus.scale.y = 0.5;
          plus.x = offestX;
          plus.y = text.y + text.height / 2 - plus.height / 2;
          this.container.addChild(plus);
          plus.on(MouseEvents.POINTER_DOWN, () => {
            (asset as any).drillDown = !(asset as any).drillDown;
            this.render();
            this.updateVScrollbar(false);
          });
          if ((asset as any).drillDown) {
            this.drillDownSpineSlots(asset, text, offestX + 10, spineCtrl);
          }
        }
      } else if (asset.children.length > 0 && !ParticleController.isParticle(asset)) {
        let plus = null;
        if ((asset as any).drillDown) {
          plus = ComponentUtils.drawMinus();
        }
        else {
          plus = ComponentUtils.drawPlus();

        }
        plus.scale.x = plus.scale.y = 0.5;
        plus.x = offestX;
        plus.y = text.y + text.height / 2 - plus.height / 2;
        this.container.addChild(plus);
        plus.on(MouseEvents.POINTER_DOWN, () => {
          (asset as any).drillDown = !(asset as any).drillDown;
          this.render();
          this.updateVScrollbar(false);
        });


        if ((asset as any).drillDown) {
          this.drillDown(asset, text, offestX + 10);
        }
      }
    }
  }

  /** Render virtual slot nodes for a Spine asset and any assets attached to each slot. */
  private drillDownSpineSlots(
    spineAsset: PIXI.Container,
    parentText: PIXI.Text,
    offsetX: number,
    spineCtrl: SpineController
  ) {
    const slotStyle = new PIXI.TextStyle({
      fontFamily: 'Arial',
      fontSize: 13,
      fill: StyleUtils.HtmlTheme.slotDrop,
      fontStyle: 'italic',
      wordWrap: false,
      breakWords: false,
    });

    const slotNames = spineCtrl.getSlotNames();
    for (const slotName of slotNames) {
      const slotRowY = 10 + this.posY * 20;
      const slotText = new PIXI.Text(`[${slotName}]`, slotStyle.clone());
      slotText.position.set(offsetX + 20, slotRowY);
      slotText.resolution = 2;

      const slotRowBg = new PIXI.Graphics();
      (slotRowBg as any).rowState = { selected: false, hovered: false };
      slotRowBg.y = slotRowY;
      this.drawRowBG(slotRowBg, this.bgW, false, false);
      this.rowBgContainer.addChild(slotRowBg);
      (slotText as any).rowBg = slotRowBg;

      this.posY++;

      this.container.addChild(slotText);
      slotText.eventMode = 'dynamic';
      (slotText as any).isSlotNode = true;
      (slotText as any).slotName = slotName;
      (slotText as any).parentSpineView = spineAsset;

      slotText.on(MouseEvents.POINTER_OVER, this.onPointerOverBinded);
      slotText.on(MouseEvents.POINTER_OUT, this.onPointerOutBinded);

      // Connecting line from parent spine text to this slot node
      const line = new PIXI.Graphics();
      line.lineStyle(1, 0x3A3A3A, 1);
      line.moveTo(parentText.x - 5, parentText.y + parentText.height / 2);
      line.lineTo(parentText.x - 5, slotText.y + slotText.height / 2);
      line.lineTo(slotText.x - 5, slotText.y + slotText.height / 2);
      this.container.addChildAt(line, 0);

      // Show assets currently attached to this slot
      const slotContainer = spineCtrl.getSlotContainerByName(slotName);
      // Store the slot container so hover highlight can target it individually
      (slotText as any).connectedSlotContainer = slotContainer ?? null;
      if (slotContainer && slotContainer.children.length > 0) {
        for (const child of slotContainer.children) {
          const childAsset = child as PIXI.Container;
          const childController = AssetsMap.get(childAsset);
          if (!childController) continue;

          const childOffsetX = offsetX + 20;
          const childStyle = StyleUtils.getStyle(childController.getStyleType());
          const childRowY = 10 + this.posY * 20;
          const childText = new PIXI.Text(childAsset.name || '', childStyle);
          childText.position.set(childOffsetX + 20, childRowY);
          childText.resolution = 2;

          const childRowBg = new PIXI.Graphics();
          (childRowBg as any).rowState = { selected: false, hovered: false };
          childRowBg.y = childRowY;
          this.drawRowBG(childRowBg, this.bgW, false, false);
          this.rowBgContainer.addChild(childRowBg);
          (childText as any).rowBg = childRowBg;

          this.posY++;

          this.container.addChild(childText);
          childText.eventMode = 'dynamic';
          (childText as any).connectedAsset = childAsset;
          this.assetToTextMap.set(childAsset, childText);

          childText.on(MouseEvents.POINTER_DOWN, this.onListingDownBinded);
          childText.on(MouseEvents.POINTER_OVER, this.onPointerOverBinded);
          childText.on(MouseEvents.POINTER_OUT, this.onPointerOutBinded);

          // Connecting line from slot node to child asset
          const childLine = new PIXI.Graphics();
          childLine.lineStyle(1, 0x3A3A3A, 1);
          childLine.moveTo(slotText.x - 5, slotText.y + slotText.height / 2);
          childLine.lineTo(slotText.x - 5, childText.y + childText.height / 2);
          childLine.lineTo(childText.x - 5, childText.y + childText.height / 2);
          this.container.addChildAt(childLine, 0);

          // Add expand/collapse if this child itself has children
          if (childAsset.children.length > 0 && !SpineController.isSpine(childAsset) && !ParticleController.isParticle(childAsset)) {
            const plus = (childAsset as any).drillDown ? ComponentUtils.drawMinus() : ComponentUtils.drawPlus();
            plus.scale.x = plus.scale.y = 0.5;
            plus.x = childOffsetX;
            plus.y = childText.y + childText.height / 2 - plus.height / 2;
            this.container.addChild(plus);
            plus.on(MouseEvents.POINTER_DOWN, () => {
              (childAsset as any).drillDown = !(childAsset as any).drillDown;
              this.render();
              this.updateVScrollbar(false);
            });
            if ((childAsset as any).drillDown) {
              this.drillDown(childAsset, childText, childOffsetX + 10);
            }
          }
        }
      }
    }
  }

  select(assets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets()) {
    if (!Model.keysPressed[Model.KEYS.SHIFT]) {
      this.unhighlightAll();
    }
    for (let asset of assets) {
      for (let i = 0; i < this.container.children.length; i++) {
        let child = this.container.children[i];
        if (child instanceof PIXI.Text) {
          let text = child as PIXI.Text;
          if ((text as any).connectedAsset === asset) {
            text.style = StyleUtils.styleSelected;
            const rowBg = (text as any).rowBg as PIXI.Graphics | undefined;
            if (rowBg) this.drawRowBG(rowBg, this.bgW, false, true);
          }
        }
      }
    }
  }

  onListingDown(e: any) {
    this.dragging = false;
    if (!e) {
      return;
    }
    if (e.preventDefault) {
      e.preventDefault();
    }

    clearTimeout(this.timeout);
    //this.unhighlightAll();
    let target = e.target as PIXI.Text;
    target.style = StyleUtils.styleSelected;
    target.resolution = 2; // for sharper text if needed

    let asset = (target as any).connectedAsset;
    if (!asset) {
      return;
    }
    let model = Model.getInstance();
    if (asset === model.assetsHolder) {
      return;
    }
    let controller: BaseController | undefined = AssetsMap.get(
      asset
    );
    if (!controller) {
      return; // Skip if no controller found
    }
    const currentTime = Date.now();
    if (
      currentTime - HierarchyPanel.lastClickTime <
      HierarchyPanel.doubleClickThreshold
    ) {
      if (!(asset instanceof PIXI.Sprite) || controller.getStyleType() === "animation") {
        if (!e.preventDefault) {
          return;
        }
        ////DebugUtils.log('Sprite was double-clicked!');
        //reset props to zero before leaving this node in the hierarchy
        //TimelinePanel.resetToFrameZero();
        HierarchyManager.getInstance().enterContainer(asset);
      }
    } else {
      ////DebugUtils.log("going to set bg",asset,target,AssetsMap);
      //SelectionManager.getInstance().clearDragTargets();
      this.setBG(asset, target, true);

      if (!e.preventDefault) {
        return;
      }

      this.timeout = setTimeout(() => {
        this.timeout = null;
        let controller: BaseController | undefined = AssetsMap.get(
          asset
        );
        if (!controller) {
          return; // Skip if no controller found
        }

        if (controller instanceof ContainerController) {
          this.dragging = true;
          const dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
          let txt = target.text;
          if (dragTargets.length > 1) {
            txt += ` (+${dragTargets.length - 1} more)`;
          }
          if (HierarchyPanel.draggedAssetTXT == null) {

            HierarchyPanel.draggedAssetTXT = new PIXI.Text(txt, target.style);
            HierarchyPanel.draggedAssetTXT.resolution = 2;
          }
          HierarchyPanel.draggedAssetTXT.style = target.style;
          HierarchyPanel.draggedAssetTXT.text = txt;
          HierarchyPanel.draggedAssetTXT.interactive = false;
          HierarchyPanel.draggedAssetTXT.eventMode = 'none';
          HierarchyPanel.draggedAssetTXT.alpha = 0.7;



          (HierarchyPanel.draggedAssetTXT as any).connectedAssets = [...dragTargets];
          let model = Model.getInstance();
          model.stage!.addChild(HierarchyPanel.draggedAssetTXT);

        }
      }, 500);
    }
    HierarchyPanel.lastClickTime = currentTime;
  }

  private onPointerUp(e: MouseEvent) {
    this.dragging = false;
    clearTimeout(this.timeout);
    let model = Model.getInstance();
    if (HierarchyPanel.draggedAssetTXT) {

      model.stage!.removeChild(HierarchyPanel.draggedAssetTXT);
      if (HierarchyPanel.currentHoverSlot) {
        let connectedAssets = (HierarchyPanel.draggedAssetTXT as any).connectedAssets as PIXI.Container[];
        GlobalEventDispatcher.getInstance().dispatchEvent("ATTACH_TO_SLOT", {
          assets: connectedAssets,
          spineView: HierarchyPanel.currentHoverSlot.spineView,
          slotName: HierarchyPanel.currentHoverSlot.slotName,
        });
      } else if (HierarchyPanel.currentHoverTarget) {
        let connectedAssets = (HierarchyPanel.draggedAssetTXT as any).connectedAssets as PIXI.Container[];
        GlobalEventDispatcher.getInstance().dispatchEvent("MOVE_ASSET", {
          assets: connectedAssets,
          newParent: HierarchyPanel.currentHoverTarget,
        });
      } else if (HierarchyPanel.currentHoverReference && HierarchyPanel.currentHoverPosition) {
        let connectedAssets = [...((HierarchyPanel.draggedAssetTXT as any).connectedAssets as PIXI.Container[])];
        SelectionManager.getInstance().sortDragTargetsByZIndex(connectedAssets);

        // Chain subsequent assets immediately after the previously-placed one so a
        // multi-select drop lands as a contiguous block preserving relative order,
        // instead of each asset independently targeting the original hover reference.
        let anchorAsset: PIXI.Container = HierarchyPanel.currentHoverReference;
        // The panel lists rows in descending z-index (top of list = highest index /
        // frontmost). Dropping on the "before" zone (top edge of a row, line drawn
        // above it) must land the dragged item at a HIGHER array index than the
        // reference -- i.e. `insertAfter` (array-index terms) is true for "before".
        let insertAfter = HierarchyPanel.currentHoverPosition === "before";

        for (const asset of connectedAssets) {
          if (asset === anchorAsset || !anchorAsset.parent) {
            continue;
          }
          const targetParent = anchorAsset.parent;
          if (asset.parent === targetParent) {
            Interactions.reorderChild(targetParent, asset, anchorAsset, insertAfter);
            anchorAsset = asset;
          } else {
            const assetName = asset.name!;
            GlobalEventDispatcher.getInstance().dispatchEvent("MOVE_ASSET", {
              assets: [asset],
              newParent: targetParent,
              referenceAsset: anchorAsset,
              insertAfter,
            });
            // The original `asset` is deleted and replaced by a same-named clone under
            // targetParent (see TemplatesManager's MOVE_ASSET handler) — chain onto that.
            const replacement = targetParent.getChildByName(assetName);
            if (replacement instanceof PIXI.Container) {
              anchorAsset = replacement;
            }
          }
          insertAfter = true;
        }

        setTimeout(() => {
          SelectionManager.applyListenersOnlyToSelection();
          PanelsManager.getInstance().render();
        }, 0);
      }
      HierarchyPanel.currentHoverTarget = null;
      HierarchyPanel.currentHoverReference = null;
      HierarchyPanel.currentHoverPosition = null;
      HierarchyPanel.currentHoverSlot = null;
      HierarchyPanel.currentHoverRowText = null;
      this.lastZoneWasInto = false;
      this.dropIndicatorLine.visible = false;
    }
  }

  public update(dt: number): void {
    super.update(dt);
    if (this.dragging && HierarchyPanel.draggedAssetTXT) {
      let model = Model.getInstance();
      const pointer = model.renderer!.events.pointer;
      HierarchyPanel.draggedAssetTXT.x = pointer.global.x - HierarchyPanel.draggedAssetTXT.width / 2;
      HierarchyPanel.draggedAssetTXT.y = pointer.global.y - HierarchyPanel.draggedAssetTXT.height / 2;

      this.updateDropZone();
    }
  }

  // Recomputes, every frame while dragging, whether the currently-hovered row means
  // "insert before" / "insert after" (sibling reorder, new indicator line) or "into"
  // (existing nest-inside behavior, full-row highlight) based on the pointer's position
  // within that row's 20px-tall band.
  private updateDropZone(): void {
    const rowText = HierarchyPanel.currentHoverRowText;
    if (HierarchyPanel.currentHoverSlot || !rowText || (rowText as any).destroyed) {
      this.clearDropZone();
      return;
    }
    const asset = (rowText as any).connectedAsset as PIXI.Container;
    const rowBg = (rowText as any).rowBg as PIXI.Graphics | undefined;
    if (!asset || (rowText as any).isSlotNode || !rowBg || rowBg.destroyed) {
      this.clearDropZone();
      return;
    }
    const controller: BaseController | undefined = AssetsMap.get(asset);
    if (!controller) {
      this.clearDropZone();
      return;
    }

    let model = Model.getInstance();
    const pointer = model.renderer!.events.pointer;
    const local = rowBg.toLocal(pointer.global);

    const isContainer = controller instanceof ContainerController;
    // Sibling reorder needs the asset's own parent to be a template-tracked
    // ContainerController — this naturally excludes spine slot-attached children
    // (whose parent is a plain slot container) without spine-specific checks.
    const canReorder = !!asset.parent && AssetsMap.get(asset.parent) instanceof ContainerController;

    let position: "before" | "after" | "into" | null = null;
    if (isContainer) {
      if (local.y < 5) position = canReorder ? "before" : null;
      else if (local.y < 15) position = "into";
      else position = canReorder ? "after" : null;
    } else if (canReorder) {
      position = local.y < 10 ? "before" : "after";
    }

    if (!position) {
      this.clearDropZone();
      return;
    }

    // "into" highlights the whole row exactly like before; leaving that zone
    // (without leaving the row, so onPointerOut won't fire) must restore it.
    if (position === "into") {
      if (!this.lastZoneWasInto) {
        rowText.style = StyleUtils.styleSelected;
        this.lastZoneWasInto = true;
      }
      HierarchyPanel.currentHoverTarget = asset;
      HierarchyPanel.currentHoverReference = null;
      HierarchyPanel.currentHoverPosition = "into";
      this.dropIndicatorLine.visible = false;
      return;
    }
    if (this.lastZoneWasInto) {
      rowText.style = StyleUtils.getStyle(controller.getStyleType());
      this.lastZoneWasInto = false;
    }

    HierarchyPanel.currentHoverTarget = null;
    HierarchyPanel.currentHoverReference = asset;
    HierarchyPanel.currentHoverPosition = position;

    const y = 30 + (position === "before" ? rowBg.y : rowBg.y + 20);
    this.dropIndicatorLine.clear();
    this.dropIndicatorLine.lineStyle(3, StyleUtils.AccentColor, 1);
    this.dropIndicatorLine.moveTo(rowText.x, y);
    this.dropIndicatorLine.lineTo(this.bgW, y);
    this.dropIndicatorLine.visible = true;
  }

  private clearDropZone(): void {
    this.dropIndicatorLine.visible = false;
    HierarchyPanel.currentHoverTarget = null;
    HierarchyPanel.currentHoverReference = null;
    HierarchyPanel.currentHoverPosition = null;
    this.lastZoneWasInto = false;
  }

  private onPointerOver(e: any) {
    let target = e.target as PIXI.Text;

    // Hover background — show unless already selected
    const rowBg = (target as any).rowBg as PIXI.Graphics | undefined;
    if (rowBg) {
      const state = (rowBg as any).rowState;
      if (!state?.selected) this.drawRowBG(rowBg, this.bgW, true, false);
    }

    if (!this.dragging) {
      // Slot node hover: highlight the individual slot container (falls back to spine view)
      if ((target as any).isSlotNode) {
        const slotContainer = (target as any).connectedSlotContainer as PIXI.Container | null;
        const spineView = (target as any).parentSpineView as PIXI.Container;
        GraphicsController.hoverHighlightTarget = slotContainer ?? spineView ?? null;
        return;
      }

      // Regular listing hover: highlight the connected asset
      const asset = (target as any).connectedAsset as PIXI.Container;
      if (asset) {
        GraphicsController.hoverHighlightTarget = asset;
      }
      return;
    }
    // (dragging branch continues below)

    // Slot node — becomes a drop target for any asset
    if ((target as any).isSlotNode) {
      if (HierarchyPanel.draggedAssetTXT) {
        target.style = StyleUtils.styleSelected;
        HierarchyPanel.currentHoverSlot = {
          slotName: (target as any).slotName,
          spineView: (target as any).parentSpineView,
        };
        HierarchyPanel.currentHoverRowText = null;
        this.dropIndicatorLine.visible = false;
      }
      return;
    }

    let asset = (target as any).connectedAsset;
    if (!asset) {
      return;
    }

    // Actual zone ("before"/"into"/"after") is computed continuously in update(dt),
    // since pointerover only fires once on entering the row's hit area and won't
    // refire as the pointer moves within the same 20px-tall row.
    if (HierarchyPanel.draggedAssetTXT) {
      HierarchyPanel.currentHoverRowText = target;
    }
  }

  private onPointerOut(e: any) {
    HierarchyPanel.currentHoverTarget = null;
    HierarchyPanel.currentHoverReference = null;
    HierarchyPanel.currentHoverPosition = null;
    HierarchyPanel.currentHoverSlot = null;
    HierarchyPanel.currentHoverRowText = null;
    this.lastZoneWasInto = false;
    this.dropIndicatorLine.visible = false;
    GraphicsController.hoverHighlightTarget = null;

    let target = e.target as PIXI.Text;

    // Clear hover background unless row is selected
    const rowBg = (target as any).rowBg as PIXI.Graphics | undefined;
    if (rowBg) {
      const state = (rowBg as any).rowState;
      if (!state?.selected) this.drawRowBG(rowBg, this.bgW, false, false);
    }

    if (!this.dragging) {
      return;
    }

    // Restore teal italic style for slot nodes
    if ((target as any).isSlotNode) {
      target.style = new PIXI.TextStyle({
        fontFamily: 'Arial',
        fontSize: 13,
        fill: StyleUtils.HtmlTheme.slotDrop,
        fontStyle: 'italic',
        wordWrap: false,
        breakWords: false,
      });
      return;
    }

    let asset = (target as any).connectedAsset;
    let controller: BaseController | undefined = AssetsMap.get(
      asset
    );
    if (!controller) {
      return; // Skip if no controller found
    }
    let style: PIXI.TextStyle = StyleUtils.getStyle(controller!.getStyleType());
    target.style = style;
  }

  unhighlightAll() {
    // Clear all row backgrounds
    for (const child of this.rowBgContainer.children) {
      this.drawRowBG(child as PIXI.Graphics, this.bgW, false, false);
    }
    // Reset text styles back to their type colour
    for (let i = 0; i < this.container.children.length; i++) {
      let asset = this.container.children[i];
      if (asset instanceof PIXI.Text) {
        let text = asset as PIXI.Text;
        let controller: BaseController | undefined = AssetsMap.get(
          (asset as any).connectedAsset
        );
        if (!controller) continue;
        let style: PIXI.TextStyle = StyleUtils.getStyle(controller!.getStyleType());
        text.style = style;
      }
    }
  }

  setBG(
    asset: PIXI.Container<PIXI.DisplayObject>,
    target: PIXI.Text,
    notify: boolean
  ) {
    // Clear any previously selected row bg
    for (const child of this.rowBgContainer.children) {
      const bg = child as PIXI.Graphics;
      const state = (bg as any).rowState;
      if (state?.selected) {
        this.drawRowBG(bg, this.bgW, false, false);
      }
    }

    // Highlight the new row
    const rowBg = (target as any).rowBg as PIXI.Graphics | undefined;
    if (rowBg) this.drawRowBG(rowBg, this.bgW, false, true);

    if (notify) {
      const sc: BaseController = AssetsMap.get(asset)!;
      if (!sc) return;
      sc.setSelected(false);
    }
  }

  private collectAndExpandMatchingAssets(parent: PIXI.Container, searchTerm: string) {
    for (let child of parent.children) {
      if (child instanceof PIXI.Graphics) continue;
      if (child.name && child.name.toLowerCase().includes(searchTerm)) {
        this.searchResults.push(child as PIXI.Container);
        this.expandParents(child as PIXI.Container);
      }
      if (child.children && child.children.length > 0) {
        this.collectAndExpandMatchingAssets(child as PIXI.Container, searchTerm);
      }
    }
  }

  private collapseAll(parent: PIXI.Container) {
    for (let child of parent.children) {
      if (child instanceof PIXI.Container && child.children && child.children.length > 0 && !SpineController.isSpine(child) && !ParticleController.isParticle(child)) {
        (child as any).drillDown = false;
        this.collapseAll(child);
      }
    }
  }

  private expandParents(asset: PIXI.Container) {
    let current = asset.parent;
    while (current && current !== Model.getInstance().assetsHolder!.parent) {
      if (current.children && current.children.length > 0 && !SpineController.isSpine(current) && !ParticleController.isParticle(current)) {
        (current as any).drillDown = true;
      }
      current = current.parent;
    }
  }

  private highlightAndScrollTo(asset: PIXI.Container) {
    this.unhighlightAll();
    PanelsManager.getInstance().select([asset]);
    let text = this.assetToTextMap.get(asset);
    if (text) {
      let targetY = text.y + this.container.y; // since container.y = 30
      this.contents.y = - (targetY - 50); // adjust to center-ish
      // Clamp
      if (this.contents.y > 0) this.contents.y = 0;
      let minY = this.bgH - this.contents.height;
      if (this.contents.y < minY) this.contents.y = minY;
      this.updateVScrollbar(false);
    }
  }

  setMask() {
    super.setMask();
    this.horizontalScrollbar.mask = null;
    this.verticalScrollbar.mask = null;
    if (this.plusBtn) this.plusBtn.mask = null;
    if (this.minusBtn) this.minusBtn.mask = null;
  }

  public override destroy(): void {
    window.removeEventListener(MouseEvents.POINTER_UP, this.onPointerUpBinded as any);
    super.destroy();
  }
}
