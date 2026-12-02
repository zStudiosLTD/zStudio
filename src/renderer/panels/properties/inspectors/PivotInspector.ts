import * as PIXI from "pixi.js";
import { BaseController } from "../../../entities/BaseController";
import { Model } from "../../../Model";
import { AlignConsts, AnchorConsts } from "../../../utils/AnchorUtils";
import { ComponentSpacing, ComponentUtils } from "../../../utils/ComponenetUtils";
import { AlignObj } from "../../properties/PropertiesPanel";
import { BaseInspector } from "../../BaseInspector";
import { GlobalEventDispatcher } from "../../../GlobalEventDispatcher";
import { UIUtils } from "../../../utils/UIUtils";
import { SelectionManager } from "../../../entities/SelectionManager";
import * as PIXISpine3 from "@pixi-spine/runtime-3.8";
import * as PIXISpine4 from "@pixi-spine/all-4.0";
import * as PIXISpine3Base from "@pixi-spine/base";
import { SpineController } from "../../../entities/SpineController";
import { SpriteController } from "../../../entities/SpriteController";
import { TextController } from "../../../entities/TextController";
import { DebugUtils } from "../../../../DebugUtils";
import { AssetsMap } from "../../../utils/AssetsMap";
import { Particle } from "@pixi/particle-emitter";
import { ParticleController } from "../../../entities/ParticleController";
import { AlignDistribute } from "../../../utils/AlignDistribute";

export class PivotInspector extends BaseInspector {

  pivotTXT: PIXI.Text | null = null;
  private onPivotSetBinded = this.onPivotSet.bind(this);





  private assetsReady = false;

  private pivotBtns: AlignObj[] = [
    {
      name: AnchorConsts.TOP_LEFT,
      view: null,
      fnctn: (dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets()) => {
        for (let i = 0; i < dragTargets.length; i++) {
          let target: PIXI.Container = dragTargets[i];
          let controller: BaseController = AssetsMap.get(
            target as PIXI.Container
          ) as BaseController;
          if (controller.isLocked) {
            continue;
          }
          controller.recordOrientation(true);


          let isSprite = SpriteController.isSprite(target!);
          if (isSprite) {
            target.x = 0;
            target.y = 0;
            controller.setPivot(new PIXI.Point(0, 0));
          }
          else {
            controller.setNewPivot(new PIXI.Point(0, 0), true);
          }
          let view = controller.getView();
          controller.setTransform(
            view!.x,
            view!.y,
            view!.rotation,
            view!.scale.x,
            view!.scale.y,
            true, true
          );
        }
      },
    },
    {
      name: AnchorConsts.TOP,
      view: null,
      fnctn: (dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets()) => {
        for (let i = 0; i < dragTargets.length; i++) {
          let target: PIXI.Container = dragTargets[i];
          let controller: BaseController = AssetsMap.get(
            target as PIXI.Container
          ) as BaseController;
          if (controller.isLocked) {
            continue;
          }
          let view = controller.getView();
          let bounds = view!.getLocalBounds();
          let x = bounds.width / 2;
          controller.recordOrientation(true);

          let isSprite = SpriteController.isSprite(target!);
          if (isSprite) {
            target.x = 0;
            target.y = 0;
            controller.setPivot(new PIXI.Point(x, 0));
          }
          else {
            controller.setNewPivot(new PIXI.Point(x, 0), true);
          }

          controller.setTransform(
            view!.x,
            view!.y,
            view!.rotation,
            view!.scale.x,
            view!.scale.y,
            true, true
          );
        }
      },
    },
    {
      name: AnchorConsts.TOP_RIGHT,
      view: null,
      fnctn: (dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets()) => {
        for (let i = 0; i < dragTargets.length; i++) {
          let target: PIXI.Container = dragTargets[i];
          let controller: BaseController = AssetsMap.get(
            target as PIXI.Container
          ) as BaseController;
          if (controller.isLocked) {
            continue;
          }
          let view = controller.getView();
          let bounds = view!.getLocalBounds();
          let x = bounds!.width;
          controller.recordOrientation(true);


          let isSprite = SpriteController.isSprite(target!);
          if (isSprite) {
            target.x = 0;
            target.y = 0;
            controller.setPivot(new PIXI.Point(x, 0));
          }
          else {
            controller.setNewPivot(new PIXI.Point(x, 0), true);
          }
          controller.setTransform(
            view!.x,
            view!.y,
            view!.rotation,
            view!.scale.x,
            view!.scale.y,
            true, true
          );
        }
      },
    },
    {
      name: AnchorConsts.LEFT,
      view: null,
      fnctn: (dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets()) => {
        for (let i = 0; i < dragTargets.length; i++) {
          let target: PIXI.Container = dragTargets[i];
          let controller: BaseController = AssetsMap.get(
            target as PIXI.Container
          ) as BaseController;
          if (controller.isLocked) {
            continue;
          }
          let view = controller.getView();
          let bounds = view!.getLocalBounds();
          controller.recordOrientation(true);

          let isSprite = SpriteController.isSprite(target!);
          if (isSprite) {
            target.x = 0;
            target.y = 0;
            controller.setPivot(new PIXI.Point(0, bounds.height / 2));
          }
          else {
            controller.setNewPivot(new PIXI.Point(0, bounds.height / 2), true);
          }
          controller.setTransform(
            view!.x,
            view!.y,
            view!.rotation,
            view!.scale.x,
            view!.scale.y,
            true, true
          );
        }
      },
    },
    {
      name: AnchorConsts.CENTER,
      view: null,
      fnctn: (dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets()) => {
        for (let i = 0; i < dragTargets.length; i++) {
          let target: PIXI.Container = dragTargets[i];
          let controller: BaseController = AssetsMap.get(
            target as PIXI.Container
          ) as BaseController;
          if (controller.isLocked) {
            continue;
          }
          let view = controller.getView();
          let bounds = view!.getLocalBounds();
          let x = bounds.width / 2;
          let y = bounds.height / 2;
          controller.recordOrientation(true);


          let isSprite = SpriteController.isSprite(target!);
          if (isSprite) {
            target.x = 0;
            target.y = 0;
            controller.setPivot(new PIXI.Point(x, y));
          }
          else {
            controller.setNewPivot(new PIXI.Point(x, y), true);
          }


          controller.setTransform(
            view!.x,
            view!.y,
            view!.rotation,
            view!.scale.x,
            view!.scale.y,
            true, true
          );
        }
      },
    },
    {
      name: AnchorConsts.RIGHT,
      view: null,
      fnctn: (dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets()) => {
        for (let i = 0; i < dragTargets.length; i++) {
          let target: PIXI.Container = dragTargets[i];
          let controller: BaseController = AssetsMap.get(
            target as PIXI.Container
          ) as BaseController;
          if (controller.isLocked) {
            continue;
          }
          let view = controller.getView();
          let bounds = view!.getLocalBounds();
          let x = bounds.width;
          let y = bounds.height / 2;
          controller.recordOrientation(true);

          let isSprite = SpriteController.isSprite(target!);
          if (isSprite) {
            target.x = 0;
            target.y = 0;
            controller.setPivot(new PIXI.Point(x, y));
          }
          else {
            controller.setNewPivot(new PIXI.Point(x, y), true);
          }

          controller.setTransform(
            view!.x,
            view!.y,
            view!.rotation,
            view!.scale.x,
            view!.scale.y,
            true, true
          );
        }
      },
    },
    {
      name: AnchorConsts.BOTTOM_LEFT,
      view: null,
      fnctn: (dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets()) => {
        for (let i = 0; i < dragTargets.length; i++) {
          let target: PIXI.Container = dragTargets[i];
          let controller: BaseController = AssetsMap.get(
            target as PIXI.Container
          ) as BaseController;
          if (controller.isLocked) {
            continue;
          }
          let view = controller.getView();
          let bounds = view!.getLocalBounds();
          controller.recordOrientation(true);

          let isSprite = SpriteController.isSprite(target!);
          if (isSprite) {
            target.x = 0;
            target.y = 0;
            controller.setPivot(new PIXI.Point(0, bounds.height));
          }
          else {
            controller.setNewPivot(new PIXI.Point(0, bounds.height), true);
          }


          controller.setTransform(
            view!.x,
            view!.y,
            view!.rotation,
            view!.scale.x,
            view!.scale.y,
            true, true
          );
        }
      },
    },
    {
      name: AnchorConsts.BOTTOM,
      view: null,
      fnctn: (dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets()) => {
        for (let i = 0; i < dragTargets.length; i++) {
          let target: PIXI.Container = dragTargets[i];
          let controller: BaseController = AssetsMap.get(
            target as PIXI.Container
          ) as BaseController;
          if (controller.isLocked) {
            continue;
          }
          let view = controller.getView();
          let bounds = view!.getLocalBounds();
          let x = bounds.width / 2;
          let y = bounds.height;
          controller.recordOrientation(true);

          let isSprite = SpriteController.isSprite(target!);
          if (isSprite) {
            target.x = 0;
            target.y = 0;
            controller.setPivot(new PIXI.Point(x, y));
          }
          else {
            controller.setNewPivot(new PIXI.Point(x, y), true);
          }

          controller.setTransform(
            view!.x,
            view!.y,
            view!.rotation,
            view!.scale.x,
            view!.scale.y,
            true, true
          );
        }
      },
    },
    {
      name: AnchorConsts.BOTTOM_RIGHT,
      view: null,
      fnctn: (dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets()) => {
        for (let i = 0; i < dragTargets.length; i++) {
          let target: PIXI.Container = dragTargets[i];
          let controller: BaseController = AssetsMap.get(
            target as PIXI.Container
          ) as BaseController;
          if (controller.isLocked) {
            continue;
          }
          let view = controller.getView();
          let bounds = view!.getLocalBounds();
          let x = bounds.width;
          let y = bounds.height;
          controller.recordOrientation(true);

          let isSprite = SpriteController.isSprite(target!);
          if (isSprite) {
            target.x = 0;
            target.y = 0;
            controller.setPivot(new PIXI.Point(x, y));
          }
          else {
            controller.setNewPivot(new PIXI.Point(x, y), true);
          }

          controller.setTransform(
            view!.x,
            view!.y,
            view!.rotation,
            view!.scale.x,
            view!.scale.y,
            true, true
          );
        }
      },
    },
  ];


  checkRender(
    target: PIXI.Container<PIXI.DisplayObject> | null,
    y: number,
    inputCallback: Function,
    inputBlurCallback: Function
  ): number {
    y = this.buildUI(
      y,
      target,
      inputCallback,
      inputBlurCallback
    );
    return y;
  }

  async loadAssets(): Promise<void> {
    DebugUtils.log("PivotInspector loadAssets");
    await this.createPivotButtons(this.pivotBtns);
    this.assetsReady = true;
    // The panel may already have drawn without us: draw again now that the buttons exist
    GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
    DebugUtils.log("PivotInspector loadAssets done");
  }



  buildUI(

    startY: number,
    target: PIXI.Container | null,
    inputCallback: Function,
    inputBlurCallback: Function
  ): number {

    // Panels don't wait for init(), so this can run before the button textures have loaded
    if (!this.assetsReady) {
      return startY;
    }

    this.view.y = startY;
    this.view.name = "PivotInspector";
    this.target = target;
    GlobalEventDispatcher.getInstance().removeEventListener("PIVOT_SET", this.onPivotSetBinded);
    this.removeAllListenersRecursive(this.view);
    let isSprite = SpriteController.isSprite(target!);


    if (!target || target instanceof PIXI.AnimatedSprite || SpineController.isSpine(target!) || TextController.isText(target!)) {
      return startY;
    }

    let controller: BaseController = AssetsMap.get(target as PIXI.Container) as BaseController;
    if (controller instanceof ParticleController) {
      this.view.visible = false;
      return startY;
    }

    this.view.visible = true;
    let _y = 0;
    let model = Model.getInstance();

    ComponentUtils.createSectionToggle(
      this.view,
      "Pivot & Alignment:",
      _y,
      Model.PANEL_SECTIONS.pivot,
      (v: boolean) => {

        Model.PANEL_SECTIONS.pivot = v;
        this.dispatchEvent("RE_RENDER", target);

      }
    );

    _y += ComponentSpacing.SECTION_SPACE;
    if (!Model.PANEL_SECTIONS.pivot) {
      return _y + startY;
    }

    let prevY = _y;

    let labels = ComponentUtils.createStaticField(
      this.view!,
      "Pivot:",
      _y,
      ""
    );
    ComponentUtils.attachToolTip(labels[0], "attributesPanel.pivotKeyboard");
    _y += ComponentSpacing.LABEL_SPACE;


    let pivotsContainer: PIXI.Container = ComponentUtils.createButtonsGrid(
      3,
      AssetsMap.getMap(),
      this.view!,
      this.pivotBtns,
      _y);
    ComponentUtils.attachToolTip(pivotsContainer, "attributesPanel.pivot");
    pivotsContainer.name = "pivotsContainer";
    _y += ComponentSpacing.NINE_SLICE_BUTTONS_SPACE;
    let val = "";
    if (target) {
      if (target.pivot) {
        val = "pX:" + target.pivot.x.toFixed(2) + "\npY:" + target.pivot.y.toFixed(2);
      } else {
        val = "pX:0 pY:0";
      }
    }
    this.pivotTXT = ComponentUtils.createStaticField(
      this.view!,
      val,
      _y,
      ""
    )[0];
    ////
    GlobalEventDispatcher.getInstance().addEventListener("PIVOT_SET", this.onPivotSetBinded);

    if (!isSprite) {

      //now align
      _y = prevY;
      let alignTXT = ComponentUtils.createStaticField(
        this.view!,
        "Align:",
        _y,
        ""
      );
      alignTXT[0].x = 125;

      _y += ComponentSpacing.LABEL_SPACE;
      const alignContainer = this.createAlignVectorButtons();
      alignContainer.x = 125;
      alignContainer.y = _y;
      alignContainer.name = "alignContainer";
      this.view!.addChild(alignContainer);
      _y += alignContainer.height + ComponentSpacing.LABEL_SPACE;

    }


    return _y + startY;
  }

  private onPivotSet(e: any) {
    if (this.pivotTXT) {
      if (this.target && !this.target.destroyed) {
        this.pivotTXT.text = "pX:" + this.target.pivot.x.toFixed(2) + "\npY:" + this.target.pivot.y.toFixed(2);
      }
    }
  };

  private makeAlignBtn(
    size: number,
    drawIcon: (g: PIXI.Graphics) => void,
    onClick: () => void,
    tooltip: string
  ): PIXI.Container {
    const btn = new PIXI.Container();
    btn.interactive = true;
    btn.cursor = 'pointer';

    const bg = new PIXI.Graphics();
    const icon = new PIXI.Graphics();
    icon.x = 2; icon.y = 2; // 2px inner padding so icon doesn't touch button edge
    btn.addChild(bg);
    btn.addChild(icon);
    drawIcon(icon);

    const drawBg = (color: number) => {
      bg.clear();
      bg.beginFill(color);
      bg.drawRoundedRect(0, 0, size, size, 4);
      bg.endFill();
    };
    drawBg(0x2d2d2d);

    btn.on('pointerover',      () => { Model.overGUI = true;  drawBg(0x464646); });
    btn.on('pointerout',       () => { Model.overGUI = false; drawBg(0x2d2d2d); });
    btn.on('pointerdown',      () => { drawBg(0x1a1a1a); onClick(); });
    btn.on('pointerup',        () => { drawBg(0x464646); }); // still hovering
    btn.on('pointerupoutside', () => { drawBg(0x2d2d2d); });

    ComponentUtils.attachToolTip(btn, tooltip);
    return btn;
  }

  private createAlignVectorButtons(): PIXI.Container {
    const S = 26, gap = 4, ic = 0xe0e0e0;
    const targets = () => SelectionManager.getInstance().getDragTargets();

    const specs: Array<{ draw: (g: PIXI.Graphics) => void; fn: () => void; tip: string }> = [
      // Row 0: align left / center / right  (controls X)
      {
        draw: (g) => {
          g.beginFill(ic); g.drawRect(2, 2, 2, 18); g.endFill();   // ref bar left
          g.beginFill(ic); g.drawRect(5, 5, 13, 4); g.endFill();   // wide
          g.beginFill(ic); g.drawRect(5, 13, 8, 4); g.endFill();   // narrow
        },
        fn: () => AlignDistribute.alignLeft(targets()), tip: "attributesPanel.alignLeft"
      },
      {
        draw: (g) => {
          g.beginFill(ic); g.drawRect(10, 2, 2, 18); g.endFill();  // center line
          g.beginFill(ic); g.drawRect(3, 5, 16, 4); g.endFill();   // wide
          g.beginFill(ic); g.drawRect(6, 13, 10, 4); g.endFill();  // narrow
        },
        fn: () => AlignDistribute.alignVerticalCenter(targets()), tip: "attributesPanel.align"
      },
      {
        draw: (g) => {
          g.beginFill(ic); g.drawRect(18, 2, 2, 18); g.endFill();  // ref bar right
          g.beginFill(ic); g.drawRect(5, 5, 13, 4); g.endFill();   // wide
          g.beginFill(ic); g.drawRect(9, 13, 9, 4); g.endFill();   // narrow
        },
        fn: () => AlignDistribute.alignRight(targets()), tip: "attributesPanel.alignRight"
      },
      // Row 1: align top / center / bottom  (controls Y)
      {
        draw: (g) => {
          g.beginFill(ic); g.drawRect(2, 2, 18, 2); g.endFill();   // ref bar top
          g.beginFill(ic); g.drawRect(5, 5, 4, 13); g.endFill();   // tall col
          g.beginFill(ic); g.drawRect(13, 5, 4, 8); g.endFill();   // short col
        },
        fn: () => AlignDistribute.alignTop(targets()), tip: "attributesPanel.alignTop"
      },
      {
        draw: (g) => {
          g.beginFill(ic); g.drawRect(2, 10, 18, 2); g.endFill();  // center line
          g.beginFill(ic); g.drawRect(5, 4, 4, 14); g.endFill();   // tall col
          g.beginFill(ic); g.drawRect(13, 7, 4, 8); g.endFill();   // short col
        },
        fn: () => AlignDistribute.alignHorizontalCenter(targets()), tip: "attributesPanel.align"
      },
      {
        draw: (g) => {
          g.beginFill(ic); g.drawRect(2, 18, 18, 2); g.endFill();  // ref bar bottom
          g.beginFill(ic); g.drawRect(5, 5, 4, 13); g.endFill();   // tall col
          g.beginFill(ic); g.drawRect(13, 10, 4, 8); g.endFill();  // short col
        },
        fn: () => AlignDistribute.alignBottom(targets()), tip: "attributesPanel.alignBottom"
      },
      // Row 2: distribute H / V
      {
        draw: (g) => {
          g.beginFill(ic); g.drawRect(2, 5, 3, 12); g.endFill();
          g.beginFill(ic); g.drawRect(9, 5, 4, 12); g.endFill();
          g.beginFill(ic); g.drawRect(17, 5, 3, 12); g.endFill();
        },
        fn: () => AlignDistribute.distributeHorizontal(targets()), tip: "attributesPanel.distributeH"
      },
      {
        draw: (g) => {
          g.beginFill(ic); g.drawRect(5, 2, 12, 3); g.endFill();
          g.beginFill(ic); g.drawRect(5, 9, 12, 4); g.endFill();
          g.beginFill(ic); g.drawRect(5, 17, 12, 3); g.endFill();
        },
        fn: () => AlignDistribute.distributeVertical(targets()), tip: "attributesPanel.distributeV"
      },
    ];

    const cols = 3;
    const container = new PIXI.Container();
    specs.forEach((spec, i) => {
      const btn = this.makeAlignBtn(S, spec.draw, spec.fn, spec.tip);
      btn.x = (i % cols) * (S + gap);
      btn.y = Math.floor(i / cols) * (S + gap);
      container.addChild(btn);
    });
    return container;
  }

  async createPivotButtons(buttonsArr: AlignObj[]) {
    for (let i = 0; i < buttonsArr.length; i++) {
      await this.createPivotButton(i, buttonsArr);
    }
  }

  async createPivotButton(index: number, buttonsArr: AlignObj[]) {
    let btnName: string = buttonsArr[index].name;
    let btnAsset: string = "./assets/btns/" + btnName + ".png";
    await PIXI.Assets.load(btnAsset);
    let texture: PIXI.Texture = PIXI.Assets.get(btnAsset);
    let btn: PIXI.Sprite = new PIXI.Sprite(texture);
    btn.interactive = true;
    btn.name = btnName;
    buttonsArr[index].view = btn;
    DebugUtils.log("pivot button loaded", btnName);
  }

  public destroy(): void {
    GlobalEventDispatcher.getInstance().removeEventListener("PIVOT_SET", this.onPivotSetBinded);
    if (this.view && !this.view.destroyed) {
      this.view.destroy({ children: true });
    }
  }

}
