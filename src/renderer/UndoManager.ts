import { ContainerController } from "./entities/ContainerController";
import { SpriteController } from "./entities/SpriteController";
import { Model } from "./Model";
import { PanelsManager } from "./PanelsManager";
import { ControllerObj, TemplatesManager } from "./utils/TemplatesManager";
import { UIUtils } from "./utils/UIUtils";
import { DebugUtils } from "../DebugUtils";
import * as PIXI from "pixi.js";
import { AssetProps, TimeLineAsset } from "./TimelineAsset";
import { BaseController } from "./entities/BaseController";
import { SelectionManager } from "./entities/SelectionManager";
import { AssetsMap } from "./utils/AssetsMap";
import { OrientationProps, OrientationUtils } from "./utils/OrientationUtils";
import { GlobalEventDispatcher } from "./GlobalEventDispatcher";
import { TextController } from "./entities/TextController";
import { MessageData } from "../electron/PostMessageTypes";
import { InstanceData, SceneData } from "../Interfaces";
import { EditorImport } from "./importer/EditorImport";
import { Interactions } from "./Interactions";

export enum UndoTaskType {
  RESTORE_TRANSFORM = "restoreTransform",
  UNDO_DELETE = "undoDelete",
  RESTORE_CHILD_TIMELINE = "restoreChildTimeline",
  UNDO_PASTE = "undoPaste",
  UNDO_WRAP = "undoWrap",
  UNDO_BREAK = "undoBreak",
  UNDO_ANIM_TRANSFORM_FRAME = "undoAnimTransformFrame",
  UNDO_TEXT_STYLE_CHANGE = "undoTextStyleChange",
  UNDO_DEFAULT_FONT_CAHANGE = "undoDefaultFontChange",
  UNDO_INSTNATIATE_TEMPLATE = "undoInstantiateTemplate",
  RENAME_ASSET = "renameAsset",
  RESTORE_TEMPLATE_NAME = "restoreTemplateName",
  UNDO_MOVE_CHILD_UP = "undoMoveChildUp",
  UNDO_MOVE_CHILD_DOWN = "undoMoveChildDown",
  UNDO_MOVE_CHILD_TO_INDEX = "undoMoveChildToIndex",
  UNDO_TIMELINE_CHANGE = "undoTimelineChange",
  UNDO_REPLACE_IMAGE = "undoReplaceImage",
}

export const UndoTaskNames: Map<UndoTaskType, string> = new Map<UndoTaskType, string>([
  [UndoTaskType.RESTORE_TRANSFORM, "Asset Transform changed"],
  [UndoTaskType.UNDO_DELETE, "Asset Deleted"],
  [UndoTaskType.RESTORE_CHILD_TIMELINE, "Child timeline deleted"],
  [UndoTaskType.UNDO_PASTE, "Asset pasted"],
  [UndoTaskType.UNDO_WRAP, "Asset wrapped"],
  [UndoTaskType.UNDO_BREAK, "Asset broken"],
  [UndoTaskType.UNDO_ANIM_TRANSFORM_FRAME, "Anim Frame transform"],
  [UndoTaskType.UNDO_TEXT_STYLE_CHANGE, "Text style changed"],
  [UndoTaskType.UNDO_DEFAULT_FONT_CAHANGE, "Default font changed"],
  [UndoTaskType.UNDO_INSTNATIATE_TEMPLATE, "Template instantiated"],
  [UndoTaskType.RENAME_ASSET, "Asset renamed"],
  [UndoTaskType.RESTORE_TEMPLATE_NAME, "Template name changed"],
  [UndoTaskType.UNDO_MOVE_CHILD_UP, "Moved child up"],
  [UndoTaskType.UNDO_MOVE_CHILD_DOWN, "Moved child down"],
  [UndoTaskType.UNDO_MOVE_CHILD_TO_INDEX, "Reordered child"],
  [UndoTaskType.UNDO_TIMELINE_CHANGE, "Timeline Changed"],
  [UndoTaskType.UNDO_REPLACE_IMAGE, "Image replaced"],
]);

export interface UndoReplaceImageData extends BaseUndoData {
  // controller = the SpriteController that was modified
  oldFilePath: string;
  oldTexture: PIXI.Texture;
  parent: PIXI.Container;
  preReskinScaleX: number;
  preReskinScaleY: number;
  preReskinPivotX: number;
  preReskinPivotY: number;
}

export interface UndoTimelineChangeData extends BaseUndoData {
  controller: ContainerController;
  obj: Map<number, AssetProps>;
}

export interface BaseUndoData {
  controller: BaseController;
}

export interface UndoZIndexData extends BaseUndoData {
  parent: PIXI.Container;
  child: PIXI.Container;
}

export interface UndoMoveToIndexData extends BaseUndoData {
  parent: PIXI.Container;
  child: PIXI.Container;
  fromIndex: number;
}

export interface UndoBreakData extends BaseUndoData {
  parent: PIXI.Container;
  children: PIXI.Container[];
  parenetTemplate: string;
  parentController: ContainerController;
}


export interface TransformUndoData extends BaseUndoData {
  prevOrientationProps: Map<string, OrientationProps>;
  parent: PIXI.Container | null;
  // Only populated for tasks pushed via BaseController.setTransform() — lets redo
  // re-apply the change. Older/other call sites that build TransformUndoData directly
  // (setAlpha, setSkew, resize/pivot commits, etc.) don't set this yet, so those
  // particular changes are undoable but not (yet) redoable.
  afterOrientationProps?: Map<string, OrientationProps>;
}

export interface TransformFrameUndoData extends BaseUndoData {
  prevAssetProps: AssetProps;
}

export interface UndoWrapData extends BaseUndoData {

}

export interface UndoRenameData extends BaseUndoData {
  oldName: string;
  newName: string;
}

export interface DeleteControllerUndoData extends BaseUndoData {
  parent: PIXI.Container;
  hierarchy: string;
  index: number;
}

export interface TextStyleUndoData extends BaseUndoData {
  oldStyle: PIXI.TextStyle;
  controller: TextController;
}

export interface RestoreChildTimelineUndoData extends BaseUndoData {
  obj: ControllerObj;
  childTimelineName: string;
  templateName: string;
  timeline: TimeLineAsset; // Assuming timeline is of type any, adjust as necessary
}

export interface DefaultFontStyleUndoData extends BaseUndoData {
  defaultFontStyle: any;
}

export interface RestoreTemplateNameUndoData extends BaseUndoData {
  oldTemplateName: string;
  newTemplateName: string;
}

export interface UndoTask {
  type: string;
  timestamp: number;//use this to bulk together undos
  data: BaseUndoData;
}

export class UndoManager {
  static tasks: UndoTask[][] = [];
  static redoTasks: UndoTask[][] = [];
  static curreFrameTasks: UndoTask[] = [];
  static MAX_UNDO_STACK = 50;
  static currTimestamp = 0;

  // Only task types with a redo counterpart below are round-tripped by redo(); anything
  // else in a batch is simply left un-redone rather than corrupting the main undo stack.
  private static redoHandlers: { [key: string]: string } = {
    [UndoTaskType.RESTORE_TRANSFORM]: "redoRestoreTransform",
    [UndoTaskType.UNDO_DELETE]: "redoUndoDelete",
    [UndoTaskType.UNDO_PASTE]: "redoUndoPaste",
    [UndoTaskType.UNDO_INSTNATIATE_TEMPLATE]: "redoUndoPaste",
  };


  private static endFunctions: { [key: string]: Function } = {
    "undoDelete": () => {
      SelectionManager.applyListenersOnlyToSelection();
      GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
    },
    "restoreTemplate": () => {
      SelectionManager.applyListenersOnlyToSelection();
      GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
    }
  }

  static addFunction(task: UndoTask, addToLastQueue: boolean = false) {

    // Any newly recorded action invalidates whatever could previously be redone —
    // standard undo/redo semantics (redo() itself never calls addFunction, so this can't
    // clobber its own work).
    this.redoTasks = [];

    //go over this.tasks, if you find one with same type and same comtroller and same values, abort, do not add to currentFrameTasks
    for (let i = this.tasks.length - 1; i >= 0; i--) {
      let taskGroup = this.tasks[i];
      for (let j = 0; j < taskGroup.length; j++) {
        let existingTask = taskGroup[j];
        if (existingTask.data.controller === task.data.controller) {
          if (existingTask.type === task.type) {
            if (task.type === UndoTaskType.RESTORE_TRANSFORM) {
              let data1: TransformUndoData = existingTask.data as TransformUndoData;
              let data2: TransformUndoData = task.data as TransformUndoData;
              if (OrientationUtils.are2SetsOfOrientationsEqual(data1.prevOrientationProps, data2.prevOrientationProps)) {
                return; // Skip adding this task
              }
            }
          }
          else {
            //check if this task exists in currentFrameTasks
            for (let k = 0; k < this.curreFrameTasks.length; k++) {
              let currentTask = this.curreFrameTasks[k];
              if(currentTask.type === task.type)
              {
                if(currentTask.data.controller !== undefined && task.data.controller !== undefined)
                {
                  if(currentTask.data.controller === task.data.controller)
                  {
                    return; // Skip adding this task
                  }
                }
                else{
                  let h1 = (currentTask.data as any).hierarchy;
                  let h2 = (task.data as any).hierarchy;
                  if((h1 === h2) && h1 !== undefined)
                  {
                    return; // Skip adding this task
                  }
                }
              }
            }
            if (addToLastQueue) {
              this.tasks[this.tasks.length - 1].push(task);
            }
            else {
              this.curreFrameTasks.push(task);
            }


            return;
          }
        }
      }
    }
    for (let k = 0; k < this.curreFrameTasks.length; k++) {
      let currentTask = this.curreFrameTasks[k];
      if(currentTask.type === task.type)
      {
        if(currentTask.data.controller !== undefined && task.data.controller !== undefined)
        {
          if(currentTask.data.controller === task.data.controller )
          {
            return; // Skip adding this task
          }
        }
        else{
          let h1 = (currentTask.data as any).hierarchy;
          let h2 = (task.data as any).hierarchy;
          if((h1 === h2) && h1 !== undefined)
          {
            return; // Skip adding this task
          }
        }
      }
      
      
    }
    if (addToLastQueue) {
      if(this.tasks[this.tasks.length - 1]){
        this.tasks[this.tasks.length - 1].push(task);
      }
      else{
        this.curreFrameTasks.push(task);
      }
      
    }
    else {
      this.curreFrameTasks.push(task);
    }

  }



  static undo() {
    const runMethods: { [key: string]: boolean } = {};
    for (const key in UndoTaskType) {
      runMethods[UndoTaskType[key as keyof typeof UndoTaskType]] = false;
    }

    if (this.tasks.length === 0) {
      GlobalEventDispatcher.getInstance().dispatchEvent("TASK_REMOVED");
      GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
      return;
    }

    const lastTasks = this.tasks[this.tasks.length - 1];
    const promises: Promise<boolean>[] = [];

    for (const task of lastTasks) {
      if (!task) continue;
      const tst = this as any;
      if (!tst[task.type]) continue;
      DebugUtils.log("Running undo task of type", task.type);
      const result: boolean | Promise<boolean> = tst[task.type](task.data);
      if (result instanceof Promise) {
        promises.push(
          result.then((success) => {
            if (success) {
              runMethods[task.type] = true;
              GlobalEventDispatcher.getInstance().dispatchEvent("DISPLAY_UNDO_NOTIFICATION", { type: task.type });
            }
            return success;
          })
        );
      } else {
        if (result) {
          runMethods[task.type] = true;
          GlobalEventDispatcher.getInstance().dispatchEvent("DISPLAY_UNDO_NOTIFICATION", { type: task.type });
        }
      }
    }

    this.tasks.pop();

    const finish = () => {
      // Runs after any async undo handlers (e.g. undoPaste) have finished — some of them
      // mutate task.data in place to attach the data redo needs, so this has to wait for
      // that before the batch is archived.
      this.redoTasks.push(lastTasks);
      if (this.redoTasks.length > this.MAX_UNDO_STACK) {
        this.redoTasks.shift();
      }

      for (const key in runMethods) {
        if (runMethods[key]) {
          const endFunction = this.endFunctions[key];
          if (endFunction) {
            DebugUtils.log("running end function for", key);
            endFunction();
          }
        }
      }
      GlobalEventDispatcher.getInstance().dispatchEvent("TASK_REMOVED");
      GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
    };

    if (promises.length > 0) {
      Promise.all(promises).then(finish);
    } else {
      finish();
    }
  }

  static redo() {
    if (this.redoTasks.length === 0) {
      GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
      return;
    }

    const lastRedoTasks = this.redoTasks[this.redoTasks.length - 1];
    const redoneTasks: UndoTask[] = [];
    const promises: Promise<void>[] = [];

    for (const task of lastRedoTasks) {
      if (!task) continue;
      const handlerName = this.redoHandlers[task.type];
      if (!handlerName) continue; // not (yet) redo-capable — leave this one out of the round trip
      const tst = this as any;
      DebugUtils.log("Running redo task of type", task.type);
      const result: boolean | Promise<boolean> = tst[handlerName](task.data);
      if (result instanceof Promise) {
        promises.push(
          result.then((success) => {
            if (success) {
              redoneTasks.push(task);
              GlobalEventDispatcher.getInstance().dispatchEvent("DISPLAY_UNDO_NOTIFICATION", { type: task.type });
            }
          })
        );
      } else if (result) {
        redoneTasks.push(task);
        GlobalEventDispatcher.getInstance().dispatchEvent("DISPLAY_UNDO_NOTIFICATION", { type: task.type });
      }
    }

    this.redoTasks.pop();

    const finish = () => {
      // Only the tasks actually reapplied go back onto the undo stack — a batch that
      // mixed a redo-capable task with an unsupported one must not let a later undo()
      // try to reverse the unsupported one a second time.
      if (redoneTasks.length > 0) {
        this.tasks.push(redoneTasks);
        if (this.tasks.length > this.MAX_UNDO_STACK) {
          this.tasks.shift();
        }
        GlobalEventDispatcher.getInstance().dispatchEvent("TASK_ADDED");
      }
      GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
    };

    if (promises.length > 0) {
      Promise.all(promises).then(finish);
    } else {
      finish();
    }
  }



  static update(dt: number) {
    UndoManager.currTimestamp += dt;
    if (UndoManager.currTimestamp >= 10) {
      this.currTimestamp = 0;
      //these are al the undo tasks that came in the last frame together
      if (this.curreFrameTasks.length > 0) {
        this.tasks.push(this.curreFrameTasks);
        if (this.tasks.length > this.MAX_UNDO_STACK) {
          this.tasks.shift(); // Remove oldest undo batch
        }
        this.curreFrameTasks = [];
        GlobalEventDispatcher.getInstance().dispatchEvent("TASK_ADDED");
      }
    }

  }
  /////-------methods

  static undoBreak(data: UndoBreakData): boolean {
    //this does not work1!!!
    let controller = data.parentController;
    let controllerTemplate = data.parenetTemplate;
    if (data.children.length === 0) {
      return true;
    }
    //get all controllers of type
    let parentController = controller as ContainerController;
    if (parentController) {
      let allParentControllers: ContainerController[] = TemplatesManager.getAllControllers(parentController.templateName) || [];
      for (let i = 0; i < allParentControllers.length; i++) {
        let view = allParentControllers[i].getView();
        if (!view && allParentControllers.length === 1) {
          view = data.parent;
        }
        if (view) {
          for (let j = 0; j < data.children.length; j++) {
            let child = data.children[j];
            if (child) {
              let existingChild = view.getChildByName(child!.name!);
              if (existingChild) {
                view.removeChild(existingChild);
              }
            }
          }
        }
      }
    }
    //GlobalEventDispatcher.getInstance().dispatchEvent("WRAP_CONTAINER", { topAsset: data.parent, dragTargets: data.children });
    return true;
  }

  static async undoWrap(data: UndoWrapData): Promise<boolean> {
    let controller = data.controller;
    await UIUtils.breakSelection( [controller.getView()!]);
    return true;
  }

  static restoreTransform(data: TransformUndoData): boolean {
    let controller = data.controller;
    let view = controller.getView();
    if (!view) {
      return true;
     }
     if(view.parent === undefined || view.parent === null)
     {
      let oldParent = data.parent;
      if(oldParent)
      {
        let child = oldParent?.getChildByName(view.name!) as PIXI.Container;
        if(child && AssetsMap.get(child!))
        {
          controller = AssetsMap.get(child!) as ContainerController;
        }
        
      }
     }
    let prevOrientationProps: Map<string, OrientationProps> = data.prevOrientationProps;
    controller.setOrientations(prevOrientationProps);
    controller.setTransformByOrientation(false);
    return true;
  }

  static redoRestoreTransform(data: TransformUndoData): boolean {
    if (!data.afterOrientationProps) {
      return false; // pushed before afterOrientationProps existed, or by a call site that doesn't set it — nothing to redo to
    }
    let controller = data.controller;
    let view = controller.getView();
    if (!view) {
      return true;
    }
    if (view.parent === undefined || view.parent === null) {
      let oldParent = data.parent;
      if (oldParent) {
        let child = oldParent?.getChildByName(view.name!) as PIXI.Container;
        if (child && AssetsMap.get(child!)) {
          controller = AssetsMap.get(child!) as ContainerController;
        }
      }
    }
    controller.setOrientations(data.afterOrientationProps);
    controller.setTransformByOrientation(false);
    return true;
  }


  static undoAnimTransformFrame(data: TransformFrameUndoData): boolean {
    let controller = data.controller;
    let prevAssetProps: AssetProps = data.prevAssetProps;
    let model = Model.getInstance();
    controller.setTransform(
      prevAssetProps.x,
      prevAssetProps.y,
      prevAssetProps.rotation,
      prevAssetProps.scaleX,
      prevAssetProps.scaleY,
      false,
      false
    );
    //set alpha
    controller.setAlpha(prevAssetProps.alpha, false, false);
    controller.setPivot(new PIXI.Point(prevAssetProps.pivotX, prevAssetProps.pivotY));
    controller.setSkew(prevAssetProps.skewX || 0, prevAssetProps.skewY || 0, false, false);

    return true;
  }


  static restoreChildTimeline(data: RestoreChildTimelineUndoData): boolean {
    let obj = data.obj;
    let childTimelineName = data.childTimelineName;
    let timeline = data.timeline;
    obj?.childrenTimelines?.set(childTimelineName, timeline);
    return true;
  }

  static undoDelete(data: DeleteControllerUndoData): boolean {
    const topAsset = data.parent;
    const hierarchy = data.hierarchy;
    const model = Model.getInstance();
    const frame = model.currentFrame;

    if (frame !== 0) {
      model.currentFrame = 0;
      GlobalEventDispatcher.getInstance().dispatchEvent("REFRESH_FRAME");
    }

    const sceneObj: SceneData = JSON.parse(hierarchy) as SceneData;
    TemplatesManager.pasteFromSceneData(sceneObj, topAsset, data.index);

    if (frame !== 0) {
      model.currentFrame = frame;
      GlobalEventDispatcher.getInstance().dispatchEvent("REFRESH_FRAME");
    }

    return true;
  }

  // Redo of "undo delete" is "delete it again" — the asset restored above is looked up
  // by the instance name(s) recorded in the same hierarchy snapshot.
  static async redoUndoDelete(data: DeleteControllerUndoData): Promise<boolean> {
    const topAsset = data.parent;
    if (!topAsset || topAsset.destroyed) {
      return true;
    }
    const sceneObj: SceneData = JSON.parse(data.hierarchy) as SceneData;
    if (sceneObj.stage) {
      for (let i = 0; i < sceneObj.stage.children.length; i++) {
        const childData = sceneObj.stage.children[i] as InstanceData;
        if (!childData.instanceName) continue;
        const view = topAsset.getChildByName(childData.instanceName) as PIXI.Container;
        if (view) {
          const controller = AssetsMap.get(view);
          if (controller) {
            await UIUtils.deleteAsset(controller, true, false, false);
          }
        }
      }
    }
    return true;
  }

  static async undoPaste(data: BaseUndoData): Promise<boolean> {
    let controller = data.controller as ContainerController;
    const view = controller.getView();
    const parent = view?.parent;
    if (view && parent) {
      const index = parent.getChildIndex(view);
      // Capture what redo needs to re-paste this — the same snapshot-and-restore
      // approach undoDelete uses — before the view is destroyed below.
      (data as any).hierarchy = await Interactions.createJsonCopyOfHierarchy([view]);
      (data as any).parent = parent;
      (data as any).index = index;
    }
    await UIUtils.deleteAsset(controller as ContainerController, true, false, false);
    return true;
  }

  static undoInstantiateTemplate(data: BaseUndoData): Promise<boolean> {
    return this.undoPaste(data);
  }

  // Redo of "undo paste" is "paste it again" — using the hierarchy snapshot undoPaste()
  // captured just before it deleted the asset. Covers both UNDO_PASTE and
  // UNDO_INSTNATIATE_TEMPLATE, since undoInstantiateTemplate just delegates to undoPaste.
  static redoUndoPaste(data: any): boolean {
    if (!data.hierarchy || !data.parent) {
      return false;
    }
    const sceneObj: SceneData = JSON.parse(data.hierarchy) as SceneData;
    TemplatesManager.pasteFromSceneData(sceneObj, data.parent, data.index ?? -1);
    return true;
  }

  static undoTextStyleChange(data: TextStyleUndoData): boolean {
    let controller = data.controller as TextController;
    let oldStyle = data.oldStyle;
    controller.setStyle(oldStyle, false);

    GlobalEventDispatcher.getInstance().dispatchEvent(
      "PROPERTIES_CHANGED",
      { target: controller.getView()!, recordUndo: false }
    );
    return true;
  }

  static undoDefaultFontChange(data: DefaultFontStyleUndoData): boolean {
    let defaultFontStyle = data.defaultFontStyle;
    Model.defaultFontStyle = defaultFontStyle;

    const dataToSend: MessageData = { message: "updateDefaultFontData", payload: Model.defaultFontStyle };
    Model.getInstance().electron.fromBrowser(dataToSend);
    return true;
  }

  static renameAsset(data: UndoRenameData): boolean {
    const controller = data.controller;
    const target = controller.getView();
    if (target) {
      const targetController: BaseController = AssetsMap.get(target) as BaseController;
      targetController.setName(data.oldName, false, false);


      return true;
    }
    return false;
  }

  static restoreTemplateName(data: RestoreTemplateNameUndoData): boolean {
    const oldTemplateName = data.oldTemplateName;
    const newTemplateName = data.newTemplateName;
    TemplatesManager.replaceName(newTemplateName, oldTemplateName, false);
    return true;
  }


  static undoMoveChildUp(data: UndoZIndexData): boolean {
    let parent = data.parent;
    let child = data.child;
    if (parent.destroyed || child.destroyed) {
      return true;
    }
    UIUtils.moveChildDown(parent, child, false);
    return true;
  }

  static undoMoveChildDown(data: UndoZIndexData): boolean {
    let parent = data.parent;
    let child = data.child;
    if (parent.destroyed || child.destroyed) {
      return true;
    }
    UIUtils.moveChildUp(parent, child, false);
    return true;
  }

  static undoMoveChildToIndex(data: UndoMoveToIndexData): boolean {
    let parent = data.parent;
    let child = data.child;
    if (parent.destroyed || child.destroyed) {
      return true;
    }
    parent.removeChild(child);
    parent.addChildAt(child, Math.min(data.fromIndex, parent.children.length));
    GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
    return true;
  }

  static undoReplaceImage(data: UndoReplaceImageData): boolean {
    const sc = data.controller as SpriteController;
    sc.replaceImage(data.oldFilePath, data.oldTexture, sc.type, true);
    data.parent.scale.x = data.preReskinScaleX;
    data.parent.scale.y = data.preReskinScaleY;
    if (sc.getView()) {
      sc.getView()!.pivot.x = data.preReskinPivotX;
      sc.getView()!.pivot.y = data.preReskinPivotY;
    }
    SelectionManager.applyListenersOnlyToSelection();
    GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
    return true;
  }

  static undoTimelineChange(data: UndoTimelineChangeData): boolean {
    let controller = data.controller;
    let obj = data.obj;
    GlobalEventDispatcher.getInstance().dispatchEvent("UNDO_TIMELINE_CHANGE", { controller: controller, obj: obj });

    return true;
  }


}
