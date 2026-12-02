
import * as PIXI from "pixi.js";
import { AssetHolderController } from "../AssetHolderController";
import { BaseController } from "../entities/BaseController";
import { ContainerController } from "../entities/ContainerController";
import { SelectionManager } from "../entities/SelectionManager";
import { SpriteController } from "../entities/SpriteController";
import { TextController, TextType } from "../entities/TextController";
import { GlobalEventDispatcher } from "./../GlobalEventDispatcher";
import { HierarchyManager } from "../HierarchyManager";
import { SpineData, ParticleData } from "../../Interfaces";
import { Model } from "../Model";
import { PanelsManager } from "../PanelsManager";
import { AssetProps, TimeLineAsset } from "../TimelineAsset";
import { BaseUndoData, DeleteControllerUndoData, UndoBreakData, UndoManager, UndoMoveToIndexData, UndoTask, UndoTaskType, UndoZIndexData } from "../UndoManager";
import { EaseUtils } from "./EaseUtils";
import { TemplatesManager } from "./TemplatesManager";
import { SpineController } from "../entities/SpineController";
import { ParticleController } from "../entities/ParticleController";
import * as PIXISpine3 from "@pixi-spine/runtime-3.8";
import * as PIXISpine4 from "@pixi-spine/all-4.0";
import { DebugUtils } from "../../DebugUtils";
import TextInput from "../components/text-input";
import { StyleUtils } from "./StyleUtils";
import { AssetsMap } from "./AssetsMap";
import { OrientationUtils } from "./OrientationUtils";
import { LoaderUtils } from "./LoaderUtils";
import { MainMsgReceiver } from "../MainMsgReceiver";
import { MessageData } from "../../electron/PostMessageTypes";
import { Interactions } from "../Interactions";
import { AnimatedSpriteController } from "../entities/AnimatedSpriteController";
import { FloatingToolTip } from "../components/FloatingToolTip";

interface ParentChildrenObj {
  parent: PIXI.Container;
  children: PIXI.Container[];
}

export class UIUtils<T extends PIXI.Container> {
  /**
   * Trims transparent edges from an image file on disk and reloads all matching sprites.
   * @param silent       When true, suppresses the "nothing to trim" popup.
   */
  static async trimImage(
    origFilePath: string,
    callback: (success: boolean) => void,
    silent: boolean = false
  ) {
    let model = Model.getInstance();
    const pngData = await LoaderUtils.extractTrimmedPng(origFilePath!);

    if (pngData === null) {
      if (!silent) {
        PanelsManager.getInstance().showPopupMessage("Trim Image Transparency", "Nothing to trim — the image has no transparent border.", () => { }, () => { });
      }
      callback(false);
      return;
    }

    // Load a fresh texture from the data URL — bypasses PIXI's file-path cache.
    const newTexture: PIXI.Texture = await PIXI.Assets.load(pngData);

    // Write the cropped PNG to disk, then propagate the already-loaded
    // texture to all template instances using the saved reference.
    // We wait for trimImageComplete so all instances reload after disk write.
    MainMsgReceiver.registerListener("trimImageComplete", (_msg: MessageData) => {
      MainMsgReceiver.unregisterListener("trimImageComplete");

      // Snapshot to array first — replaceImage calls setType which mutates
      // AssetsMap (delete + set), which would corrupt a live iteration.
      const allControllers = Array.from(AssetsMap.getMap().values());
      for (const ctrl of allControllers) {
        if (ctrl instanceof SpriteController) {
          const sc = ctrl as SpriteController;
          if (sc.filePath === origFilePath) {
            sc.replaceImage(origFilePath!, newTexture, sc.type, true);
          }
        }
      }
      callback(true);

    });

    const msgData: MessageData = { message: "trimImage", payload: { filePath: origFilePath, pngData } };
    model.electron!.fromBrowser(msgData);
  }



  static getTopLeftPoint(dragTargets: PIXI.Container<PIXI.DisplayObject>[]) {
    DebugUtils.log("getTopLeftPoint");
    let x = Infinity;
    let y = Infinity;
    for (let i = 0; i < dragTargets.length; i++) {
      let target = dragTargets[i];
      x = Math.min(x, target.x);
      y = Math.min(y, target.y);
    }
    return { x, y };
  }
  /* */

  static wrapWithContainer(topAsset: PIXI.Container, dragTargets: PIXI.Container[]): PIXI.Container {
    DebugUtils.log("wrapWithContainer");
    if (topAsset.destroyed) {
      throw new Error("topAsset is destroyed");
    }
    let model = Model.getInstance();
    let topLeftPoint = this.getTopLeftPoint(dragTargets);
    let topAssetController: BaseController | undefined = AssetsMap.get(
      topAsset
    );

    model.currentFrame = 0;
    //this is the new parent
    let container = new PIXI.Container();
    if (container) {
      container.x = topLeftPoint.x;
      container.y = topLeftPoint.y;
      topAsset.addChild(container);
      let newController = UIUtils.addController(container);
      for (let i = 0; i < dragTargets.length; i++) {
        let target = dragTargets[i];
        container.addChild(target);
        target.x -= container.x;
        target.y -= container.y;
        let targetController: BaseController | undefined = AssetsMap.get(
          target
        );
        targetController?.setCurrentTransform();//this will make sure assets do not jump out

        //we now need to go over all the frames and adjust the x and y values
        // we need to grab all the children of the container and move them to the new top level
        if (topAssetController && topAssetController instanceof ContainerController && targetController && targetController instanceof ContainerController) {
          let ts: TimeLineAsset = TemplatesManager.getChildTimeline(topAssetController.templateName, targetController.getView()!.name!) as TimeLineAsset;
          if (ts) {
            let allFrames: Map<number, AssetProps> = ts.getAllFrames();
            allFrames.forEach((value: AssetProps, key: number) => {
              value.x -= container.x;
              value.y -= container.y;
              ts.frames.set(key, value);
            });
            //need to remove the child timeline from the parent
            let timeline: TimeLineAsset | undefined = TemplatesManager.getChildTimeline(topAssetController.templateName, targetController.getView()!.name!);
            TemplatesManager.removeChildTimeline(topAssetController.templateName, targetController.getView()!.name!);
            //need to add the child timeline to the new parent
            let newController: ContainerController | undefined = AssetsMap.get(container) as ContainerController;
            if (newController) {
              TemplatesManager.setChildTimeline(newController.templateName, targetController.getView()!.name!, timeline!);
            }
          }
        }

      }
      newController?.setCurrentTransform();//this will make sure assets do not jump out
    }
    return container;
    /* */
  }

  static onSpineLoaded(texture: PIXI.Texture, data: SpineData, skeletonData: PIXISpine4.SkeletonData | PIXISpine3.SkeletonData, vernum: number) {
    DebugUtils.log("onSpineLoaded");
    let model = Model.getInstance();
    let container = new PIXI.Container();
    if (container) {
      container.x = model.mouseX;
      container.y = model.mouseY;
      let lastEnt: PIXI.Container = HierarchyManager.getInstance().getTop();
      let parentGlobalPos = lastEnt.getGlobalPosition();
      container.x -= parentGlobalPos.x;
      container.y -= parentGlobalPos.y;
      lastEnt.addChild(container);
      UIUtils.addController(container);
      let sp: SpineController = new SpineController(
        texture,
        skeletonData,
        vernum,
        data.name,
        data
      );

      if (sp.getView()) {
        let index = container.children.length - 1; // Get the index one less than the top
        if (index < 0) index = 0; // Ensure index is not negative, for safety
        container.addChildAt(sp.getView() as PIXI.Container, index);
      }
      GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");

      let controller: BaseController | undefined =
        AssetsMap.get(container);
      if (controller) {
        controller.setSelected();
        UIUtils.addAssetToAllTemplateInstances(
          controller as ContainerController,
          -1
        );
      }
      SelectionManager.applyListenersOnlyToSelection();
    }
  }

  static interpolateObj(
    view: { x: number, y: number, rotation: number, scaleX: number, scaleY: number, alpha: number, pivotX: number, pivotY: number, a: number, b: number, c: number, d: number, tx: number, ty: number },
    startFrame: number,
    endFrame: number,
    currentFrame: number,
    startTransform: AssetProps,
    endTransform: AssetProps,
    easeType: string = "linear") {
    //DebugUtils.log("interpolateObj");
    let easeFnc: Function = EaseUtils.getEaseFunction(easeType);
    let totalFrames = endFrame - startFrame;
    let progress = (currentFrame - startFrame) / totalFrames;

    //currentTime: number, startVal: number, endVal: number, duration: number
    progress = easeFnc(progress, 0, 1, 1);

    view!.x = startTransform.x + (endTransform.x - startTransform.x) * progress;
    view!.y = startTransform.y + (endTransform.y - startTransform.y) * progress;
    view!.rotation = startTransform.rotation + (endTransform.rotation - startTransform.rotation) * progress;
    view!.scaleX = startTransform.scaleX + (endTransform.scaleX - startTransform.scaleX) * progress;
    view!.scaleY = startTransform.scaleY + (endTransform.scaleY - startTransform.scaleY) * progress;
    view!.alpha = startTransform.alpha + (endTransform.alpha - startTransform.alpha) * progress;
    view!.pivotX = startTransform.pivotX + (endTransform.pivotX - startTransform.pivotX) * progress;
    view!.pivotY = startTransform.pivotY + (endTransform.pivotY - startTransform.pivotY) * progress;


    //construct the matrix

    // Create a matrix object
    const matrix = new PIXI.Matrix();
    // Apply translation, scaling, rotation, and pivot
    matrix.translate(-view!.pivotX, -view!.pivotY); // Translate pivot to (0, 0)
    matrix.rotate(view!.rotation); // Apply rotation
    matrix.scale(view!.scaleX, view!.scaleY); // Apply scaling
    matrix.translate(view!.pivotX, view!.pivotY); // Translate back to pivot position
    matrix.translate(view!.x, view!.y); // Apply translation (x, y)

    view!.a = matrix.a;
    view!.b = matrix.b;
    view!.c = matrix.c;
    view!.d = matrix.d;
    view!.tx = matrix.tx;
    view!.ty = matrix.ty;
  }

  static interpolate(view: PIXI.Container<PIXI.DisplayObject>, startFrame: number, endFrame: number, currentFrame: number, startTransform: AssetProps, endTransform: AssetProps, easeType: string = "linear") {
    //DebugUtils.log("interpolate");
    let easeFnc: Function = EaseUtils.getEaseFunction(easeType);
    let totalFrames = endFrame - startFrame;
    let progress = (currentFrame - startFrame) / totalFrames;

    //currentTime: number, startVal: number, endVal: number, duration: number
    progress = easeFnc(progress, 0, 1, 1);

    view!.x = startTransform.x + (endTransform.x - startTransform.x) * progress;
    view!.y = startTransform.y + (endTransform.y - startTransform.y) * progress;

    function normalizeAngle(angle: number): number {
      return ((angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    }

    function shortestAngleDelta(start: number, end: number): number {
      //DebugUtils.log("shortestAngleDelta");
      start = normalizeAngle(start);
      end = normalizeAngle(end);
      let delta = end - start;
      if (delta > Math.PI) delta -= 2 * Math.PI;
      if (delta < -Math.PI) delta += 2 * Math.PI;
      return delta;
    }

    // Rotation: shortest path, no normalization (PIXI accepts any angle value)
    let delta = shortestAngleDelta(startTransform.rotation, endTransform.rotation);
    view!.rotation = startTransform.rotation + delta * progress;

    view!.scale.x =
      startTransform.scaleX + (endTransform.scaleX - startTransform.scaleX) * progress;
    view!.scale.y =
      startTransform.scaleY + (endTransform.scaleY - startTransform.scaleY) * progress;
    view!.alpha =
      startTransform.alpha + (endTransform.alpha - startTransform.alpha) * progress;
    view!.pivot.x =
      startTransform.pivotX + (endTransform.pivotX - startTransform.pivotX) * progress;
    view!.pivot.y =
      startTransform.pivotY + (endTransform.pivotY - startTransform.pivotY) * progress;

    // Decode Flash-style skew back to actual PIXI skew offsets at each endpoint,
    // then interpolate those directly. This keeps skew fully decoupled from rotation
    // so no normalization artefacts bleed into the skew values.
    // Stored: skewX = rotation - pixi_skew.x  →  pixi_skew.x = rotation - skewX
    //         skewY = rotation + pixi_skew.y  →  pixi_skew.y = skewY - rotation
    const startPixiSkewX = startTransform.rotation - startTransform.skewX;
    const startPixiSkewY = startTransform.skewY - startTransform.rotation;
    const endPixiSkewX = endTransform.rotation - endTransform.skewX;
    const endPixiSkewY = endTransform.skewY - endTransform.rotation;
    view!.skew.x = startPixiSkewX + (endPixiSkewX - startPixiSkewX) * progress;
    view!.skew.y = startPixiSkewY + (endPixiSkewY - startPixiSkewY) * progress;
    view!.visible = true;
    view!.updateTransform();
  }
  static copyStyle(style: PIXI.TextStyle): PIXI.TextStyle {
    return new PIXI.TextStyle({
      align: style.align,
      breakWords: style.breakWords,
      dropShadow: style.dropShadow,
      dropShadowAlpha: style.dropShadowAlpha,
      dropShadowAngle: style.dropShadowAngle,
      dropShadowBlur: style.dropShadowBlur,
      dropShadowColor: style.dropShadowColor,
      dropShadowDistance: style.dropShadowDistance,
      fill: style.fill,
      fillGradientType: style.fillGradientType,
      fontFamily: style.fontFamily,
      fontSize: style.fontSize,
      fontStyle: style.fontStyle,
      fontVariant: style.fontVariant,
      fontWeight: style.fontWeight,
      letterSpacing: style.letterSpacing,
      lineHeight: style.lineHeight,
      lineJoin: style.lineJoin,
      miterLimit: style.miterLimit,
      padding: style.padding,
      stroke: style.stroke,
      strokeThickness: style.strokeThickness,
      textBaseline: style.textBaseline,
      trim: style.trim,
      whiteSpace: style.whiteSpace,
      wordWrap: style.wordWrap,
      wordWrapWidth: style.wordWrapWidth,
    });
  }

  static async deleteTemplate(_dragTargets: PIXI.Container[]) {
    for (let i = _dragTargets.length - 1; i >= 0; i--) {
      let target = _dragTargets[i];
      if (!target || target.destroyed) {
        continue;
      }
      let controller: BaseController | undefined = AssetsMap.get(target);

      if (controller) {
        //we pass in flase because lower down we clear the drag targets
        await UIUtils.deleteAsset(controller as BaseController, false);
      }
    }
    SelectionManager.getInstance().clearDragTargets();
    SelectionManager.clearSelection();
    let model = Model.getInstance();
    model.releaseInputFocus();
    model.dragTargetPanel = null;
  }

  static async deleteDragTarget(target: PIXI.Container) {
    let killed: Map<string, string> = new Map();
    let controller: BaseController | undefined = AssetsMap.get(target);
    if (controller) {
      if (controller instanceof ContainerController) {
        let affectedContainers: ContainerController[] = TemplatesManager.getAllControllers(controller!.templateName) || [];
        let numUniqueInstances = TemplatesManager.getUniqueInstanceCount(affectedContainers);
        if (numUniqueInstances === 1) {
          killed.set(target!.name!, controller!.templateName!);
        }
      }
    }
    if (killed.size > 0) {
      let str = "";
      killed.forEach((templateName: string, targetName: string) => {
        str += `${targetName}": "${templateName}".\n`;
      });
      PanelsManager.getInstance().showPopupMessage(
        "Remove Template",
        "Deleting: " + str,
        () => {
          UIUtils.deleteTemplate([target]);
        }, () => { }
      );
    }
    else {
      UIUtils.deleteTemplate([target]);
    }
  }


  static async deleteDragTargets() {

    DebugUtils.log("Deleting drag targets");
    let dragTargets: PIXI.Container[] =
      [...SelectionManager.getInstance().getDragTargets()];

    for (let i = dragTargets.length - 1; i >= 0; i--) {
      let target = dragTargets[i];
      if (!target || target.destroyed) {
        continue;
      }
      await this.deleteDragTarget(target);

    }

  }

  static moveChildUp(parent: PIXI.Container, child: PIXI.Container, recordUndo: boolean = true) {
    if (parent.destroyed || child.destroyed) {
      return;
    }
    if (recordUndo) {
      let task: UndoTask = {
        timestamp: Date.now(),
        type: UndoTaskType.UNDO_MOVE_CHILD_UP,
        data: {
          parent: parent,
          child: child
        } as UndoZIndexData
      };
      UndoManager.addFunction(task);
    }
    const index = parent.getChildIndex(child);
    if (index < parent.children.length - 1) {
      parent.setChildIndex(child, index + 1);
    }
    GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
  }

  static moveChildDown(parent: PIXI.Container, child: PIXI.Container, recordUndo: boolean = true) {
    if (parent.destroyed || child.destroyed) {
      return;
    }

    if (recordUndo) {
      let task: UndoTask = {
        timestamp: Date.now(),
        type: UndoTaskType.UNDO_MOVE_CHILD_DOWN,
        data: {
          parent: parent,
          child: child
        } as UndoZIndexData
      };
      UndoManager.addFunction(task);
    }
    DebugUtils.log("moveChildDown");
    const index = parent.getChildIndex(child);
    // Ensure we never move the bottom-most element (btmLinesHolder)
    if (index > 1) {
      // Prevent moving below index 1
      parent.setChildIndex(child, index - 1);
    }
    GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
  }

  // Reorders `child` to sit immediately before/after `referenceChild` within `parent`.
  // `insertAfter` is in raw array-index terms (true = end up one index higher / more
  // toward the front than referenceChild) -- UI-facing "row above/below" translation
  // happens in the caller, since z-index and on-screen list order are reversed.
  static reorderChild(parent: PIXI.Container, child: PIXI.Container, referenceChild: PIXI.Container, insertAfter: boolean, recordUndo: boolean = true) {
    if (parent.destroyed || child.destroyed || referenceChild.destroyed || child === referenceChild) {
      return;
    }
    const fromIndex = parent.getChildIndex(child);
    parent.removeChild(child);
    const refIndex = parent.getChildIndex(referenceChild); // index with `child` already removed
    let target = insertAfter ? refIndex + 1 : refIndex;
    // Index 0 is reserved for btmLinesHolder in every container view
    target = Math.max(1, Math.min(target, parent.children.length));
    if (recordUndo) {
      UndoManager.addFunction({
        timestamp: Date.now(),
        type: UndoTaskType.UNDO_MOVE_CHILD_TO_INDEX,
        data: { parent, child, fromIndex } as UndoMoveToIndexData
      });
    }
    parent.addChildAt(child, target);
    GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
  }

  static updateToAllTemplateInstances(e: any) {
    DebugUtils.log("updateToAllTemplateInstances");
    if (e) {
      let oldName = e.oldName;
      let newName = e.newName;
      //this is the element that changed
      let target: PIXI.Container = e.target as PIXI.Container;
      let parent = target.parent;
      if (parent && !parent.destroyed) {
        let parentBaseController: BaseController | undefined =
          AssetsMap.get(parent);

        if (parentBaseController instanceof ContainerController) {
          let parentController: ContainerController = parentBaseController;
          let templateName = parentController.templateName;
          TemplatesManager.replaceChildTimeline(
            templateName,
            oldName,
            newName);

          //these are all other parent controllers
          let affectedContainers: ContainerController[] = TemplatesManager.getAllControllers(templateName);
          for (let i = 0; i < affectedContainers.length; i++) {
            let container = affectedContainers[i];
            if (container != parentController) {
              if (container.getView()) {

                let otherChild: PIXI.Container = container.getView()!.getChildByName(oldName) as PIXI.Container;
                let otherChildController: BaseController | undefined =
                  AssetsMap.get(otherChild);

                if (otherChild) {
                  otherChildController?.setName(newName, true, false);
                }
              }
            }
          }
        }
        PanelsManager.getInstance().render();
      }
    }
  }

  static createNewInstanceFromTemplate(
    cont: ContainerController,
    instantiation: boolean,
    differentTemplate: boolean = false,
    newParent: PIXI.Container = HierarchyManager.getInstance().getTop(),
    undoRecord: boolean = true
  ): ContainerController {
    DebugUtils.log("createNewInstanceFromTemplate");
    let model = Model.getInstance();
    if (!cont || !cont.getView() || cont.getView()?.destroyed) {
      throw new Error("Container view is destroyed");
    }
    //if (lastEnt) {
    let container = UIUtils.duplicateDisplayObject(
      cont.getView() as PIXI.Container,
      -1,
      instantiation,
      true,
      newParent,
      differentTemplate
    );
    let cc: ContainerController = AssetsMap.get(
      container
    ) as ContainerController;
    cc.type = cont.type;

    if (model.renderer) {
      let localPoint = newParent.toLocal(
        new PIXI.Point(model.renderer.width / 2, model.renderer.height / 2)
      );
      container.x = localPoint.x + cont.getView()!.x;
      container.y = localPoint.y + cont.getView()!.y;
      if (instantiation) {
        //if this is from instantiation, we need to place it in the center of the screen, and do away wiyh transformations
        cc.setTransform(localPoint.x, localPoint.y, 0, 1, 1, false, false);
      }
      cc.getView()?.updateTransform();
    }
    if (undoRecord) {

      let task: UndoTask = {
        timestamp: Date.now(),
        type: UndoTaskType.UNDO_INSTNATIATE_TEMPLATE,
        data: {
          controller: cc,
        } as BaseUndoData
      };


      UndoManager.addFunction(task);
    }
    //}
    return cc;
  }





  // Guards against a pathologically deep/self-nested hierarchy blowing the call
  // stack (each level here recurses into several more PIXI internal calls, so a
  // few hundred levels is already enough to hit "Maximum call stack size exceeded").
  private static readonly MAX_DUPLICATE_DEPTH = 200;

  static duplicateDisplayObject<T extends PIXI.DisplayObject>(
    original: T,
    index: number = -1,
    instantiation: boolean = false, //if this is a copy, or a new instance of the template
    topLevel: boolean = false,
    parent: PIXI.Container,
    differentTemplate: boolean = false,
    depth: number = 0
  ): T {
    DebugUtils.log("duplicateDisplayObject");
    if (depth > UIUtils.MAX_DUPLICATE_DEPTH) {
      FloatingToolTip.createTooltip("floatingToolTip.hierarchy_too_deep_to_duplicate");
      return undefined as unknown as T;
    }
    let copy: PIXI.DisplayObject;
    let name = original.name;

    if (TextController.isText(original)) {
      let origTextController: TextController = AssetsMap.get(original as any) as TextController;
      let text = null;
      let txtStyle: PIXI.TextStyle | undefined = undefined;
      let stringText: string | undefined = undefined;
      let type: TextType = origTextController.type;
      let align: string | undefined = undefined;
      if (original instanceof PIXI.Text) {
        text = original;
        txtStyle = UIUtils.copyStyle(text.style);
        stringText = text.text;
        align = text.style.align;
      }
      else if (original instanceof TextInput) {
        text = original as TextInput;
        txtStyle = StyleUtils.inputTextStyle;
        stringText = text.text;
      }
      else if (original instanceof PIXI.BitmapText) {
        text = original as PIXI.BitmapText;
        let bitmapData = origTextController.getBitmapFontLockedObject();
        txtStyle = new PIXI.TextStyle({ fontFamily: bitmapData?.fontName ?? (original as PIXI.BitmapText).fontName });
        stringText = text.text;
        align = bitmapData?.align ?? (original as PIXI.BitmapText).align;
      }

      //if (!instantiation) {
      let tf = new TextController(stringText, txtStyle, type);
      tf.setCurrentFillType(origTextController.getCurrentFillType());
      tf.setSolidColorFill(origTextController.getSolidColorFill());
      tf.setGradientData(origTextController.getGradientData()!);
      tf.applyFill();
      copy = tf.getView() as PIXI.DisplayObject;

      if (type === "inputField") {
        let ti: TextInput = copy as TextInput;
        let props = origTextController.getInputObj()!;
        tf.setInputObj(props!);

        for (let prop in props!.input) {
          let v = props!.input[prop as keyof typeof props.input];
          if (v !== undefined) {
            ti.setInputStyle(prop, v as string);
          }
        }

        ti.updateBox(props!.box.default, 'DEFAULT');
        ti.updateBox(props!.box.focused, 'FOCUSED');
        ti.updateBox(props!.box.disabled, 'DISABLED');
      }
      else {
        let ti: PIXI.Text = copy as PIXI.Text;
        tf.setTextAlign(align as PIXI.TextStyleAlign); // Default to left if align is not defined
      }

      if (type === "bitmapFontLocked") {
        let bitmapData = origTextController.getBitmapFontLockedObject();
        if (bitmapData) {
          tf.setBitmapFontData({ ...bitmapData });
          if (bitmapData.xOffsetDelta || bitmapData.yOffsetDelta || bitmapData.xAdvanceDelta || bitmapData.lineHeightDelta) {
            tf.applyBitmapFontMetrics(
              bitmapData.xOffsetDelta ?? 0,
              bitmapData.yOffsetDelta ?? 0,
              bitmapData.xAdvanceDelta ?? 0,
              bitmapData.lineHeightDelta ?? 0
            );
          }
          if (bitmapData.textAnchorX !== undefined && bitmapData.textAnchorY !== undefined) {
            tf.setAnchor(bitmapData.textAnchorX, bitmapData.textAnchorY);
          }
        }
      }

      //}
      parent.addChild(copy);
    }

    else if (original instanceof PIXI.AnimatedSprite) {
      const origAsc = AssetsMap.get(original) as AnimatedSpriteController;
      const newAsc = new AnimatedSpriteController(
        [...origAsc.frameTextures],
        [...origAsc.framePaths],
        original.name || ""
      );
      newAsc.setFps(origAsc.fps);
      newAsc.setLoop(origAsc.loop);
      newAsc.setPlayOnStart(origAsc.playOnStart);
      copy = newAsc.getView() as PIXI.DisplayObject;
      parent.addChild(copy);
    }

    else if (original instanceof PIXI.Sprite) {
      // Handle Sprite first before Container
      const sprite = original as PIXI.Sprite;
      let _name = sprite.name || "";
      let orig_sc: SpriteController = AssetsMap.get(
        sprite
      ) as SpriteController;
      let new_sc: SpriteController;
      if (orig_sc.filePath) {
        new_sc = new SpriteController(sprite.texture, _name, orig_sc.filePath, orig_sc.type);
      } else {
        throw new Error("File path is null");
      }
      copy = new_sc.getView() as PIXI.DisplayObject;
      parent.addChild(copy);
    }
    else if (original instanceof PIXI.NineSlicePlane) {
      // Handle NineSlicePlane
      const nineSlice = original as PIXI.NineSlicePlane;
      let _name = nineSlice.name || "";
      let orig_sc: SpriteController = AssetsMap.get(
        nineSlice
      ) as SpriteController;
      let new_sc: SpriteController;
      if (orig_sc.filePath) {
        new_sc = new SpriteController(nineSlice.texture, _name, orig_sc.filePath, orig_sc.type);
        new_sc.getView()!.width = nineSlice.width;
        new_sc.getView()!.height = nineSlice.height;
        let nineSliceOptions = orig_sc.getNineSliceOptions();
        if (nineSliceOptions) {
          let clonedOptions = [nineSliceOptions[0], nineSliceOptions[1], nineSliceOptions[2], nineSliceOptions[3]];
          new_sc.setNineSliceOptions(clonedOptions);
        }
      } else {
        throw new Error("File path is null");
      }
      copy = new_sc.getView() as PIXI.DisplayObject;

      parent.addChild(copy);
    }
    else if (SpineController.isSpine(original!)) {
      // Handle Spine animations
      const spine = original as unknown as PIXISpine3.Spine;
      let orig_sc: SpineController = AssetsMap.get(spine) as SpineController;
      let newSkeletonData = orig_sc.skeletonData!;//JSON.parse(JSON.stringify());
      let newSpinData: SpineData = JSON.parse(JSON.stringify(orig_sc.spineData));
      let new_sc: SpineController = new SpineController(
        orig_sc.texture!,
        newSkeletonData,
        orig_sc.vernum,
        orig_sc.name!,
        newSpinData
      );
      copy = new_sc.getView() as PIXI.DisplayObject;

      new_sc.setPlayOnStartValue(orig_sc.getPlayOnStartValue(), false);
      new_sc.setPlayOnStartAnimation(orig_sc.getPlayOnStartAnimation(), false);
      let anim = orig_sc.getAnimation();
      if (anim && anim !== "") {
        new_sc.setAnimation(anim, orig_sc.getIsCurrentAnimationLooping(), false);
      }

      new_sc.setPlayOnStartLoop(orig_sc.getPlayOnStartLoop(), false);
      let skin = orig_sc.getSkin();
      if (skin && skin !== "") {
        new_sc.setSkin(skin, false);
      }


      parent.addChild(copy);
    }
    else {//if (original instanceof PIXI.Container)
      // Now handle generic Containers
      if (AssetsMap.get(original as unknown as PIXI.Container) instanceof ParticleController) {
        // Handle ParticleController first before Container
        let orig_pc: ParticleController = AssetsMap.get(original as unknown as PIXI.Container) as ParticleController;
        let new_pc: ParticleController = new ParticleController(
          orig_pc.loadData,
          [orig_pc.texture!],
          orig_pc.emitterConfig
        );
        copy = new_pc.getView() as PIXI.DisplayObject;
        if (index < 0 || index > parent.children.length) {
          parent.addChild(copy!);
        }
        else {
          parent.addChildAt(copy!, index);
        }

      }
      else {
        const containerCopy = new PIXI.Container();
        if (index < 0 || index > parent.children.length) {
          parent.addChild(containerCopy!);
        }
        else {
          parent.addChildAt(containerCopy!, index);
        }

        let container = original as unknown as PIXI.Container;
        let orig_cont: ContainerController = AssetsMap.get(container) as ContainerController;
        //we need all child names to be identical to the original, except the top level
        name = orig_cont!.getView()!.name;
        if (parent === container.parent) {
          name = "instance_" + Model.getInstanceCount();
        }

        let templateName = orig_cont.templateName;
        if (differentTemplate && topLevel) {
          templateName = "Template" + Model.getLinkageCount();
        }
        let cc = new ContainerController(
          name!,
          "asset",
          templateName,
          containerCopy
        );
        cc.setPlayOnStartValue(orig_cont.getPlayOnStartValue(), false);
        cc.setLoopingValue(orig_cont.getLoopingValue(), false);
        cc.isTemplate = true;
        cc.type = orig_cont.type;

        for (let i = 0; i < original.children!.length; i++) {
          let child = original.children![i];
          let skip = false;
          if (child instanceof PIXI.Graphics) {
            skip = true;
          }
          if (TextController.isText(child as any)) {
            skip = false;
          }
          if (SpriteController.isSprite(child as any)) {
            skip = false;
          }

          if (!skip) {
            UIUtils.duplicateDisplayObject(child as any, -1, false, false, containerCopy, false, depth + 1);
          }
        }

        // Second pass: re-resolve mask links now that every sibling has been cloned.
        // Each recursive duplicateDisplayObject call above already tries to relink its
        // own `.mask` as it runs, but that happens interleaved with this loop — if the
        // masking sibling appears later in `original.children` than the masked child
        // (a common authoring order), its clone doesn't exist yet at that point and the
        // lookup silently fails. Redo it here once all siblings are guaranteed to exist.
        for (let i = 0; i < original.children!.length; i++) {
          let child = original.children![i] as PIXI.Container;
          if (!child.mask || !child.name) {
            continue;
          }
          const maskName = (child.mask as PIXI.Container).name;
          if (!maskName) {
            continue;
          }
          const childClone = containerCopy.getChildByName(child.name);
          const maskClone = containerCopy.getChildByName(maskName);
          if (childClone && maskClone instanceof PIXI.Container) {
            childClone.mask = maskClone;
          }
        }

        copy = containerCopy;


      }
    }

    // Copy properties

    //need to differentiate that asset may be alpha 0.5 becaus of drill down atm
    if (!topLevel || !instantiation) {
      //need to copy over orientation!!
      let originalController: BaseController | undefined = AssetsMap.get(original as unknown as PIXI.Container);
      let copyController: BaseController | undefined = AssetsMap.get(copy as PIXI.Container);
      copyController!.setOrientations(OrientationUtils.duplicateOrientationsProps(originalController!));

      // ContainerController.setTransform is gated by isKeyFrame(), which only returns true
      // at frame 0.  Copying at any other frame leaves the child positions at the PIXI
      // default (0, 0).  For non-top-level children, use stored orientation props (frame-0
      // defaults) whenever available instead of calling setTransform, which would be a no-op.
      const orientation = AssetHolderController.getInstance().getOrientation();
      const frame0Props = topLevel
        ? undefined
        : originalController?.orientationProps.get(orientation);

      if (frame0Props) {
        const copyView = copy as PIXI.Container;
        copyView.x        = frame0Props.x        ?? original.position.x;
        copyView.y        = frame0Props.y        ?? original.position.y;
        copyView.rotation = frame0Props.rotation ?? original.rotation;
        copyView.scale.x  = frame0Props.scaleX   ?? original.scale.x;
        copyView.scale.y  = frame0Props.scaleY   ?? original.scale.y;
        if (frame0Props.skewY !== undefined) {
          copyView.skew.y = frame0Props.skewY - (frame0Props.rotation ?? 0);
        }
        if (frame0Props.skewX !== undefined) {
          copyView.skew.x = (frame0Props.rotation ?? 0) - frame0Props.skewX;
        }
        copyController!.setPivot(new PIXI.Point(
          frame0Props.pivotX ?? original.pivot.x,
          frame0Props.pivotY ?? original.pivot.y
        ));
      } else {
        copyController?.setTransform(
          original.position.x,
          original.position.y,
          original.rotation,
          original.scale.x,
          original.scale.y,
          false, false
        );
        copyController!.setPivot(new PIXI.Point(
          original.pivot.x,
          original.pivot.y)
        );
      }

      if (original instanceof PIXI.Text) {
        let textController = copyController as TextController;
        let txtOrig = original as PIXI.Text;
        textController.setAnchor(txtOrig.anchor.x, txtOrig.anchor.y);

      }

      if ((original as any).prevAlpha != undefined) {
        copy.alpha = (original as any).prevAlpha;
      } else {
        copy.alpha = original.alpha;
      }

      copy.visible = original.visible;
      copy.name = name;
    }

    copy.filters = original.filters;

    if (original.mask) {
      let name = (original.mask as PIXI.Container).name;
      if (name) {
        let parent = copy.parent;
        if (parent) {
            const newSybling = parent.getChildByName(name);
            if (newSybling && newSybling instanceof PIXI.Container) {
              copy.mask = newSybling;
            }
          }
        }
      }
    

    return copy as T; // Explicit cast to the generic type T
  }

  static applyEffectToAllExcept(
    container: PIXI.Container,
    root: PIXI.Container
  ) {
    DebugUtils.log("applyEffectToAllExcept");
    UIUtils.removeAllEffects(root);
    const excludedContainers = new Set();

    // Collect all parents of the container, including itself
    let current = container;
    while (current) {
      //DebugUtils.log(current.name + " is excluded");
      excludedContainers.add(current);
      current = current.parent;
    }

    // Recursively apply effect to all containers except those in excludedContainers
    function applyEffect(target: PIXI.Container) {
      if (!excludedContainers.has(target) && target instanceof PIXI.Container) {
        //const greyscale = new PIXI.ColorMatrixFilter();
        //greyscale.desaturate();
        //target.filters = [greyscale];
        //DebugUtils.log(target.name + " is not excluded");
        if (target.parent && (target.parent as any).prevAlpha !== undefined) {

        }
        else {

          if (TextController.isText(target as any)) {
            return;
          }
          (target as any).prevAlpha = target.alpha;
          target.alpha = 0.5;
        }
      } else {
        if (container === target) {
          //DebugUtils.log(target.name + " is the target, breaking");
          return;
        }
      }
      if (target.children) {
        for (const child of target.children) {
          if (child instanceof PIXI.Container) {
            applyEffect(child);
          }
        }
      }
    }

    applyEffect(root);
  }
  static removeAllEffects(root: PIXI.Container<PIXI.DisplayObject>) {
    DebugUtils.log("removeAllEffects");
    function removeEffect(target: PIXI.Container<PIXI.DisplayObject>) {
      //target.filters = [];
      //DebugUtils.log(target.name + " reset");
      let prevAlpha = (target as any).prevAlpha;
      if (prevAlpha !== undefined) {
        target.alpha = prevAlpha;
        (target as any).prevAlpha = undefined;
      }
      if (target.children) {
        for (const child of target.children) {
          if (child instanceof PIXI.Container) {
            removeEffect(child);
          }
        }
      }
    }

    removeEffect(root);
  }

  static addAssetToAllTemplateInstances(e: ContainerController, index: number, recordUndo: boolean = true) {
    DebugUtils.log("addAssetToAllTemplateInstances");
    let model = Model.getInstance();
    let added_target: PIXI.Container | undefined = e.getView();
    if (!added_target) {
      return;
    }
    let parent = added_target.parent;
    if (parent) {
      //since we don't actually have a concept of a template, we need to remove this asset for all other instances of the same template
      let parentBaseController: BaseController | undefined =
        AssetsMap.get(parent);
      if (parentBaseController instanceof ContainerController) {
        let parentController: ContainerController = parentBaseController;
        let templateName = parentController.templateName;
        //these are all other parent controllers
        let affectedContainers: ContainerController[] = TemplatesManager.getAllControllers(templateName);
        for (let i = 0; i < affectedContainers.length; i++) {
          let container = affectedContainers[i];
          if (container != parentController) {
            if (container.getView()) {

              //if asset already exists, do not add
              let existing = container.getView()!.getChildByName(added_target.name!);
              if (existing) {
                continue;
              }

              let dup = UIUtils.duplicateDisplayObject(
                added_target,
                index,
                false,
                false,//we need assets to have the same instance name if they are copied into identical parants
                container.getView()!
              );
              let cc: ContainerController = AssetsMap.get(
                dup
              ) as ContainerController;
              if (cc && recordUndo) {
                UndoManager.addFunction({
                  type: UndoTaskType.UNDO_PASTE,
                  timestamp: Date.now(),
                  data: {
                    controller: cc
                  }
                });
              }

            }
          }

          //now we need to update these properties on everyone else without posting "PROPERTIES_CHANGED" event (endless loop)
        }
      }
    }

    GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
  }



  static async breakSelection(dragTargets: PIXI.Container[] | undefined = SelectionManager.getInstance().getDragTargets(), propogate: boolean = true) {
    DebugUtils.log("breakSelection");

    let sameParent = true;
    let parent: PIXI.Container | null = dragTargets[0].parent;
    for (let i = 1; i < dragTargets.length!; i++) {
      if (parent != dragTargets[i].parent) {
        sameParent = false;
        break;
      }
    }

    if (!sameParent) {
      console.error("cannot break selection, not all assets have the same parent");
      return;
    }

    let topAssetController: ContainerController | undefined = AssetsMap.get(parent!) as ContainerController;
    if (!topAssetController) {
      console.error("cannot break selection, parent is not a container controller");
      return;
    }

    let othersMap: ParentChildrenObj[] = [];

    if (propogate && topAssetController) {
      let model = Model.getInstance();
      model.unsavedChanges = true;
      let templateName = topAssetController.templateName;
      //these are all other parent controllers
      let affectedContainers: ContainerController[] = TemplatesManager.getAllControllers(templateName);
      for (let i = 0; i < affectedContainers.length; i++) {
        let container = affectedContainers[i];
        if (container != topAssetController && container.getView() && container.getView()!.destroyed === false) {
          let pc: ParentChildrenObj = { parent: container.getView()!, children: [] };
          for (let j = 0; j < dragTargets.length; j++) {
            let origDragTarget = dragTargets[j];
            let otherDragTarget = container.getView()!.getChildByName(origDragTarget.name!);
            if (otherDragTarget) {
              pc.children.push(otherDragTarget as PIXI.Container);
            }
          }
          othersMap.push(pc);
        }
      }
    }

    let brokeAsset: boolean = false;
    for (let i = 0; i < dragTargets.length; i++) {
      let target = dragTargets[i];
      let targetScaleX = target.scale.x;
      let targetScaleY = target.scale.y;
      let targetRotation = target.rotation;
      let controller: ContainerController | undefined = AssetsMap.get(
        target
      ) as ContainerController;

      if (!controller) {
        continue;
      }

      if (parent !== target.parent) {
        console.error("cannot break selection, it is not a child of the top asset");
        continue;
      }

      if (controller.containsSingleVisual()) {
        //if it contains only one visual, (image, sprite, text, particle, spine) we do not want to break it
        continue;
      }
      let duplicatedChildren = [];//[...target.children];
      for (let j: number = 0; j < target.children.length; j++) {
        let child = target.children[j];
        let childGlobalPos = child.getGlobalPosition();
        let childController: BaseController | undefined = AssetsMap.get(
          child as PIXI.Container
        );
        if (childController) {
          let copy: ContainerController =
            UIUtils.createNewInstanceFromTemplate(
              childController as ContainerController,
              false
            );
          let localPos = parent!.toLocal(childGlobalPos);
          parent!.addChild(copy.getView()!);
          copy.getView()!.name = child.name;
          copy.setTransform(localPos.x, localPos.y, child.rotation + targetRotation, child.scale.x * targetScaleX, child.scale.y * targetScaleY, false, false);
          duplicatedChildren.push(copy!.getView());

          //in case there is some new transfom we need to copy it over as well
          TemplatesManager.copyAnimations(controller.templateName, topAssetController!.templateName!);
          //
          let ts: TimeLineAsset = TemplatesManager.getChildTimeline(topAssetController.templateName, copy.getView()!.name!) as TimeLineAsset;
          if (ts) {
            for (let [key, assetProps] of ts.frames) {
              assetProps.rotation += targetRotation;
              assetProps.scaleX *= targetScaleX;
              assetProps.scaleY *= targetScaleY;
            }
          }
        }

      }
      let undoObj: UndoTask = {
        timestamp: Date.now(),
        type: UndoTaskType.UNDO_BREAK,
        data: {
          parenetTemplate: topAssetController.templateName,
          parentController: topAssetController,
          parent: parent,
          children: duplicatedChildren
        } as UndoBreakData
      };


      UndoManager.addFunction(undoObj);
      brokeAsset = true;
      //this has to be here, one line above delete
      for (let i = 0; i < othersMap.length; i++) {
        await UIUtils.breakSelection(othersMap[i].children, false);
      }
      await UIUtils.deleteAsset(controller as BaseController, false);

    }
    if (brokeAsset) {
      //we need to clear the selection so we do not have drag targets
      SelectionManager.getInstance().clearDragTargets();
      SelectionManager.applyListenersOnlyToSelection();
      GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
    }


  }

  static async deleteAsset(e: BaseController, splice: boolean = true, propagate: boolean = true, recordUndo: boolean = true, spacing: string = "") {

    let deleted_controller: BaseController = e as BaseController;
    let deleted_target: PIXI.Container | undefined = deleted_controller.getView();
    if (!deleted_target) {
      return;
    }
    DebugUtils.log("deleteAsset", spacing + deleted_target.name);

    if (deleted_target.destroyed) {
      return;
    }

    let parent = deleted_target.parent;


    if (parent) {
      if (parent.destroyed) {
        return;
      }

      if (recordUndo) {
        console.log("recording undo for delete", spacing + deleted_target.name);
        let index = -1;
        if (parent && deleted_target) {
          index = parent.getChildIndex(deleted_target);
        }
        let hierarchy = await Interactions.createJsonCopyOfHierarchy([deleted_target]);
        let undoObj: UndoTask = {
          timestamp: Date.now(),
          type: UndoTaskType.UNDO_DELETE,
          data: {
            hierarchy: hierarchy,
            parent: parent,
            index: index
          } as DeleteControllerUndoData
        };


        UndoManager.addFunction(undoObj);
      }

      // If this asset lives inside a Spine slot container, clean up the
      // SpineController's slot-attachment map before removing it.
      SpineController.detachIfInSlot(deleted_target);
      let children = [...deleted_target.children];
      if (propagate) {

        //since we don't actually have a concept of a template, we need to remove this asset for all other instances of the same template
        let parentBaseController: BaseController | undefined = AssetsMap.get(parent);
        if (parentBaseController instanceof ContainerController) {
          let parentController: ContainerController = parentBaseController;
          let templateName = parentController.templateName;
          //these are all other parent controllers
          let affectedContainers: ContainerController[] = TemplatesManager.getAllControllers(templateName);
          for (let i = 0; i < affectedContainers.length; i++) {
            let container = affectedContainers[i];
            if (container != parentController) {
              if (container.getView()) {
                let numChildren = container.getView()!.children.length;
                for (let j = 0; j < numChildren; j++) {
                  let child = container.getView()!.children[j];
                  if (child.name === deleted_target.name) {
                    let childController: BaseController | undefined = AssetsMap.get(child as PIXI.Container);
                    if (childController) {
                      if (childController instanceof ContainerController) {
                        await TemplatesManager.removeController(childController);
                      }
                      else {

                        childController.destroy();
                      }
                    }
                    break;
                  }
                }
              }
            }

            //now we need to update these properties on everyone else without posting "PROPERTIES_CHANGED" event (endless loop)
          }
        }
      }
      for (let i = children.length; i >= 0; i--) {
        let child = children[i];
        let childController: BaseController | undefined = AssetsMap.get(child as PIXI.Container);
        if (childController) {
          if (childController instanceof BaseController) {
            await UIUtils.deleteAsset(childController, false, false, false, spacing + " ");
          }
        }
      }
    }

    if (deleted_controller instanceof ContainerController) {
      await TemplatesManager.removeController(deleted_controller);
    }
    else {

      deleted_controller.destroy();
    }
    if (splice) {
      SelectionManager.getInstance().clearDragTargets();
    }
    GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
  }

  static removeAllStageListeners(asset: PIXI.Container | undefined) {
    //DebugUtils.log("removeAllStageListeners");
    let model = Model.getInstance();
    if (asset) {
      let controller: BaseController | undefined = AssetsMap.get(asset);
      if (controller) {
        controller.removeListeners();
      }
      if (asset.children) {
        for (let i = 0; i < asset.children.length; i++) {
          this.removeAllStageListeners(asset.children[i] as PIXI.Container);
        }
      }
    }
  }



  public static getGlobalRotation(child: PIXI.Container): number {
    DebugUtils.log("getGlobalRotation");
    let rotation = child.rotation; // Start with the child’s local rotation
    let current = child.parent;

    while (current) {
      rotation += current.rotation; // Add parent's rotation
      current = current.parent; // Move up the hierarchy
    }

    return rotation; // Return the accumulated global rotation
  }



  public static drawX(w: number, h: number): PIXI.Graphics {
    DebugUtils.log("drawX");
    const graphics = new PIXI.Graphics();
    graphics.beginFill(Math.random() * 0xffffff); // Color doesn't matter for the mask
    graphics.drawRect(0, 0, w, h);
    graphics.endFill();

    graphics.lineStyle(2, 0x000000, 1); // 2 pixels thick, red color, 100% alpha
    graphics.moveTo(0, 0); // (x, y) coordinates
    graphics.lineTo(w, h); // (x, y) coordinates

    graphics.lineStyle(2, 0x000000, 1); // 2 pixels thick, red color, 100% alpha
    graphics.moveTo(w, 0); // (x, y) coordinates
    graphics.lineTo(0, h);
    return graphics;
  }







  static addController(container: PIXI.Container, templateName: string = "Template" + Model.getLinkageCount()): ContainerController {
    DebugUtils.log("addController");
    let cc = new ContainerController(
      "instance_" + Model.getInstanceCount(),
      "asset",
      templateName,
      container
    );
    return cc;
  }
  //we do this to make sure we grab all the anchoring data that is only generated when we are on the orientation
  static async captureAllAssets(): Promise<void> {
    let waitTime = 10;
    let model = Model.getInstance();
    for (let [key, value] of AssetsMap.getMap()) {
      if (value instanceof ContainerController) {
        let controller: ContainerController = value as ContainerController;
        if (controller.getView()) {
          controller.setCurrentTransform();
        }
      }
    }
    //wait 1 second
    await new Promise(resolve => setTimeout(resolve, waitTime));
    AssetHolderController.getInstance().rotateScreen();
    await new Promise(resolve => setTimeout(resolve, waitTime));

    for (let [key, value] of AssetsMap.getMap()) {
      if (value instanceof ContainerController) {
        let controller: ContainerController = value as ContainerController;
        if (controller.getView()) {
          controller.setCurrentTransform();
        }
      }
    }
    await new Promise(resolve => setTimeout(resolve, waitTime));
    AssetHolderController.getInstance().rotateScreen();
  }


  //take an image of the container!
  static drawContainerToTexture(
    container: PIXI.Container,
    renderer: PIXI.Renderer,
    maxSize: number = 500
  ): PIXI.Texture {
    let x = container.x;
    let y = container.y;
    let scaleX = container.scale.x;
    let scaleY = container.scale.y;
    let alpha = container.alpha;
    let rotation = container.rotation;
    let parent = container.parent;
    let pivotX = container.pivot.x;
    let pivotY = container.pivot.y;

    UIUtils.recursivelySetChildrenAlpha(container, 1);

    container.x = 0;
    container.y = 0;
    container.scale.x = 1;
    container.scale.y = 1;
    container.alpha = 1;
    container.rotation = 0;
    container.pivot.set(0, 0);

    const bounds = container.getLocalBounds();
    container.x = -bounds.x;
    container.y = -bounds.y;
    if (bounds.width === 0 || bounds.height === 0) {
      return PIXI.Texture.EMPTY;
    }
    let scale = 1;
    if (bounds.width > maxSize || bounds.height > maxSize) {

      if (bounds.width > bounds.height) {
        scale = maxSize / bounds.width;
      } else {
        scale = maxSize / bounds.height;
      }
    }

    const renderTexture = PIXI.RenderTexture.create({
      width: bounds.width * scale,
      height: bounds.height * scale,
    });
    const tempContainer = new PIXI.Container();
    let index = 0;
    if (parent) {
      index = parent.getChildIndex(container);
    }
    tempContainer.scale.set(scale, scale);
    tempContainer.addChild(container);
    renderer.render(tempContainer, { renderTexture });
    if (parent) {
      parent?.addChild(container);
      parent.setChildIndex(container, index);
    }

    container.x = x;
    container.y = y;
    container.pivot.set(pivotX, pivotY);
    container.scale.x = scaleX;
    container.scale.y = scaleY;
    UIUtils.recursivelySetChildrenAlpha(container, -1);
    container.alpha = alpha;
    container.rotation = rotation;
    return renderTexture;
  }

  static recursivelySetChildrenAlpha(container: PIXI.Container<PIXI.DisplayObject>, action: number) {
    if (action === -1) {
      container.alpha = (container as any).preDrillAlpha;
    }
    else {
      (container as any).preDrillAlpha = container.alpha;
      container.alpha = 1;
    }


    container.children.forEach((child) => {
      if (child instanceof PIXI.Container) {
        UIUtils.recursivelySetChildrenAlpha(child, action);
      }
    });
  }

  static drawTiledTextWatermark(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const fontSize = Math.max(14, Math.min(width, height) * 0.04);
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = 'white';
    ctx.font = `bold ${fontSize}px Arial`;
    const text = 'zStudio';
    const colSpacing = ctx.measureText(text).width + fontSize * 0.8;
    const rowSpacing = fontSize * 2.2;
    for (let y = rowSpacing; y < height + rowSpacing; y += rowSpacing) {
      for (let x = 0; x < width + colSpacing; x += colSpacing) {
        ctx.fillText(text, x, y);
      }
    }
    ctx.restore();
  }

  static async convertFileToWebP(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/webp'));
      };
      img.onerror = (err) => reject(err);
      img.src = 'file://' + filePath;
    });
  }

  static async convertFileToWebPWithWatermark(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        UIUtils.drawTiledTextWatermark(ctx, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/webp'));
      };
      img.onerror = (err) => reject(err);
      img.src = 'file://' + filePath;
    });
  }

  static async convertFileToPNGWithWatermark(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        UIUtils.drawTiledTextWatermark(ctx, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = (err) => reject(err);
      img.src = 'file://' + filePath;
    });
  }

  static async getBase64FromTexture(texture: PIXI.RenderTexture, format: string = 'image/png'): Promise<string> {
    let model = Model.getInstance();
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        if (model.renderer) {
          resolve(model.renderer.plugins.extract.base64(texture, format));
        } else {
          console.error("Renderer is undefined");
          resolve(""); // Return empty string if renderer is unavailable
        }
      });
    });
  }

  static removeAllListenersRecursive(container: PIXI.Container): void {
    if (container.destroyed) {
      return;
    }
    if (container.removeAllListeners) {
      container.removeAllListeners();
    }
    if ((container as any).customRemoveAllListeners) {
      (container as any).customRemoveAllListeners();
    }


    // Copy children to avoid mutation during iteration
    const children = [...container.children];
    for (const child of children) {
      if (!child || child.destroyed) {
        continue;
      }
      (child as any).focused = false;
      // If child is a container, decide whether to recurse or destroy
      if (child instanceof PIXI.Container) {
        if (typeof (child as any).destroy === 'function' && !child.destroyed) {
          // Fire cleanup hooks before destroying so subcomponents can remove
          // stage/window listeners (MySlider, GradientSlider) and DOM nodes
          // (MyDropDown via customRemoveAllListeners on createDropdown labels).
          if ((child as any).removeAllListeners) (child as any).removeAllListeners();
          if ((child as any).customRemoveAllListeners) (child as any).customRemoveAllListeners();
          (child as any).destroy();
          // After destroying, do NOT recurse into its children
          continue;
        } else {
          // If no destroy, just recurse
          this.removeAllListenersRecursive(child);
        }
      } else {
        // For non-containers, just destroy if possible
        if (typeof (child as any).destroy === 'function' && !child.destroyed) {
          (child as any).destroy();
        }
      }
    }
    // Remove all children from container (they should be destroyed already)
    container.removeChildren();

    // Remove any HTML overlays if present (common pattern: this.htmlElement or container.htmlElement)
    if ((container as any).htmlElement && (container as any).htmlElement.parentNode) {
      (container as any).htmlElement.parentNode.removeChild((container as any).htmlElement);
      (container as any).htmlElement = null;
    }
    // If inspector instance has htmlElement property
    if ((this as any).htmlElement && (this as any).htmlElement.parentNode) {
      (this as any).htmlElement.parentNode.removeChild((this as any).htmlElement);
      (this as any).htmlElement = null;
    }
  }




  /*
static copyFramesToAllInstances(sc: ContainerController) {
  let model = Model.getInstance();
  let ts: TimeLineAsset = model.timeLineAssetsMap.get(
    sc!.uniqueId
  ) as TimeLineAsset;
  let templateName = sc.templateName;
  let affectedContainers: ContainerController[] = TemplatesManager.getAllContainers(templateName);
  for (let i = 0; i < affectedContainers.length; i++) {
    let container: ContainerController = affectedContainers[i];
    if (container !== sc) {
      let ts1: TimeLineAsset = model.timeLineAssetsMap.get(
        container.uniqueId
      ) as TimeLineAsset;
      ts1.setFrames(ts.getAllFrames());

      let view = sc.view as PIXI.Container;
      if (view) {
        if (view.children) {
          for (let i = 0; i < view.children.length; i++) {
            let child = view.children[i];
            let controller: BaseController | undefined = AssetsMap.get(
              child as PIXI.Container
            );
            if (controller) {
              if (controller instanceof ContainerController) {
                UIUtils.copyFramesToAllInstances(controller);
              }
            }
          }
        }
      }
    }
  }
}
  */
}
