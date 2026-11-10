import * as PIXI from "pixi.js"; // Import the 'PIXI' module
import { ContainerController } from "../entities/ContainerController";
import { PanelsManager } from "../PanelsManager";
import { AssetProps, TimeLineAsset } from "../TimelineAsset";
import { RestoreChildTimelineUndoData, RestoreTemplateNameUndoData, UndoManager, UndoTask, UndoTaskType, UndoWrapData } from "../UndoManager";
import { DebugUtils } from "../../DebugUtils";
import { BaseController } from "../entities/BaseController";
import { AssetsMap } from "./AssetsMap";
import { UIUtils } from "./UIUtils";
import { GlobalEventDispatcher } from "../GlobalEventDispatcher";
import { Model } from "../Model";
import { Interactions } from "../Interactions";
import { OrientationUtils } from "./OrientationUtils";
import TextInput from "../components/text-input";
import { ParticleController } from "../entities/ParticleController";
import { SelectionManager } from "../entities/SelectionManager";
import { SpineController } from "../entities/SpineController";
import { SpriteController } from "../entities/SpriteController";
import { TextController } from "../entities/TextController";
import { HierarchyManager } from "../HierarchyManager";
import { EditorImport } from "../importer/EditorImport";
import { InstanceData, SceneData } from "../../Interfaces";
import { FloatingToolTip } from "../components/FloatingToolTip";
import { AnimatedSpriteController } from "../entities/AnimatedSpriteController";

export interface PropsChangeData {
  target: PIXI.Container,
  recordUndo: boolean
}


export class ControllerObj {
  //all containers that are using this template
  controllers: ContainerController[] = [];
  //cue points for this template timeline
  cuePoints: Map<number, string> = new Map<number, string>();
  //timelines for all children of this template
  childrenTimelines = new Map<string, TimeLineAsset>();
}

export class TemplatesManager {

  public static init(): void {

    GlobalEventDispatcher.getInstance().addEventListener("SET_UNDO_TRANSFORM", (e: PropsChangeData) => {
      if (!e) {
        return;
      }
      let model = Model.getInstance();
      model.unsavedChanges = true;
      let target: PIXI.Container = e.target as PIXI.Container;
      let parent = target.parent;
      if (parent) {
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
              let otherChild: PIXI.Container = container.getView()!.getChildByName(target!.name!) as PIXI.Container;
              let otherChildController: BaseController | undefined =
                AssetsMap.get(otherChild);

              if (otherChild) {
                otherChildController!.setTransformByOrientation(false);
              }

            }
          }
        }
      }
    });


    GlobalEventDispatcher.getInstance().addEventListener("CAPTURE_ALPHA_ORIENTATION", (e: PropsChangeData) => {
      if (!e) {
        return;
      }
      let target: PIXI.Container = e.target as PIXI.Container;
      let parent = target.parent;
      if (parent) {
        let parentBaseController: BaseController | undefined =
          AssetsMap.get(parent);
        if (parentBaseController instanceof ContainerController) {
          let parentController: ContainerController = parentBaseController;

          let templateName = parentController.templateName;
          //these are all other parent controllers
          let affectedContainers: ContainerController[] = TemplatesManager.getAllControllers(templateName);
          if (affectedContainers.length > 0) {
            DebugUtils.log("Capturing orientation event");
          }
          for (let i = 0; i < affectedContainers.length; i++) {
            let container = affectedContainers[i];
            if (container != parentController) {
              let otherChild: PIXI.Container = container.getView()!.getChildByName(target!.name!) as PIXI.Container;
              let otherChildController: BaseController | undefined =
                AssetsMap.get(otherChild);

              if (otherChild) {
                otherChildController!.recordAlphaOrientation(false);
              }
            }
          }
        }
      }
    });


    GlobalEventDispatcher.getInstance().addEventListener("CAPTURE_ORIENTATION", (e: PropsChangeData) => {
      if (!e) {
        return;
      }
      let target: PIXI.Container = e.target as PIXI.Container;
      let parent = target.parent;
      if (parent) {
        let parentBaseController: BaseController | undefined =
          AssetsMap.get(parent);
        if (parentBaseController instanceof ContainerController) {
          let parentController: ContainerController = parentBaseController;

          let templateName = parentController.templateName;
          //these are all other parent controllers
          let affectedContainers: ContainerController[] = TemplatesManager.getAllControllers(templateName);
          if (affectedContainers.length > 0) {
            DebugUtils.log("Capturing orientation event");
          }
          for (let i = 0; i < affectedContainers.length; i++) {
            let container = affectedContainers[i];
            if (container != parentController) {
              let otherChild: PIXI.Container = container.getView()!.getChildByName(target!.name!) as PIXI.Container;
              let otherChildController: BaseController | undefined =
                AssetsMap.get(otherChild);

              if (otherChild) {
                otherChildController!.recordOrientation(false);
              }
            }
          }
        }
      }
    });



    GlobalEventDispatcher.getInstance().addEventListener("MOVE_ASSET", (e: { assets: PIXI.Container[], newParent: PIXI.Container, referenceAsset?: PIXI.Container, insertAfter?: boolean }) => {
      let model = Model.getInstance();
      model.unsavedChanges = true;
      let newParent = e.newParent;
      for (let i = 0; i < e.assets.length; i++) {
        let asset = e.assets[i];
        let controller: BaseController | undefined = AssetsMap.get(
          asset
        );
        if (controller instanceof ContainerController) {
          if (SpriteController.containsSprite(newParent) || ParticleController.containsParticle(newParent) || SpineController.containsSpine(newParent)) {
            return;
          }
          let currentTemplateName = controller.templateName;
          let hierarchyForTarget = HierarchyManager.getInstance().getHierarchyForAsset(newParent);
          for (let i = hierarchyForTarget.length - 1; i >= 0; i--) {
            let hierAsset = hierarchyForTarget[i];
            if (hierAsset) {
              let hierController: BaseController | undefined = AssetsMap.get(
                hierAsset
              );
              if (hierController instanceof ContainerController) {
                if (hierController && hierController.templateName && hierController.templateName === currentTemplateName) {
                  FloatingToolTip.createTooltip("floatingToolTip.cannot_add_asset_inside_itself");
                  return;
                }
              }
            }
          }
          let newCont = UIUtils.createNewInstanceFromTemplate(controller, false, false, newParent);
          let oldAbsolutePositon = asset.getGlobalPosition();
          let localPosition = newParent.toLocal(oldAbsolutePositon);
          newCont.setTransform(localPosition.x, localPosition.y, asset.rotation, asset.scale.x, asset.scale.y, false, false, false);

          UIUtils.addAssetToAllTemplateInstances(
            newCont as ContainerController, -1
          );

          if (e.referenceAsset) {
            // Not undo-recorded: the fresh instance(s) just created above are already
            // fully covered by the paste/instantiate undo entries pushed inside
            // createNewInstanceFromTemplate/addAssetToAllTemplateInstances, which run
            // before this in the same undo batch (undo runs a batch in push order, not
            // LIFO) -- recording a reorder here would act on already-deleted instances on undo.
            Interactions.reorderChild(newParent, newCont.getView()!, e.referenceAsset, e.insertAfter ?? true, false);
          }
        }
      }
      UIUtils.deleteDragTargets();
      setTimeout(() => {
        SelectionManager.applyListenersOnlyToSelection();
        PanelsManager.getInstance().render();
      }, 0);
    });

    GlobalEventDispatcher.getInstance().addEventListener("ATTACH_TO_SLOT", (e: { assets: PIXI.Container[], spineView: PIXI.Container, slotName: string }) => {
      if (!e || !e.spineView || !e.slotName || !e.assets) return;
      let model = Model.getInstance();
      model.unsavedChanges = true;
      const spineController = AssetsMap.get(e.spineView) as SpineController;
      if (!(spineController instanceof SpineController)) return;

      // Check if any asset being attached would create recursion
      let hierarchyForSpine = HierarchyManager.getInstance().getHierarchyForAsset(e.spineView);
      for (const asset of e.assets) {
        let controller: BaseController | undefined = AssetsMap.get(asset);
        if (controller instanceof ContainerController) {
          let currentTemplateName = controller.templateName;
          for (let i = hierarchyForSpine.length - 1; i >= 0; i--) {
            let hierAsset = hierarchyForSpine[i];
            if (hierAsset) {
              let hierController: BaseController | undefined = AssetsMap.get(hierAsset);
              if (hierController instanceof ContainerController) {
                if (hierController && hierController.templateName && hierController.templateName === currentTemplateName) {
                  FloatingToolTip.createTooltip("floatingToolTip.cannot_add_asset_inside_itself");
                  return;
                }
              }
            }
          }
        }
      }

      for (const asset of e.assets) {
        // If the asset was already attached to a different slot, clean up the
        // old entry in the slot-attachments map before re-attaching.
        SpineController.detachIfInSlot(asset);
        spineController.attachToSlot(e.slotName, asset);
      }
      setTimeout(() => {
        SelectionManager.applyListenersOnlyToSelection();
        PanelsManager.getInstance().render();
      }, 0);
    });


    GlobalEventDispatcher.getInstance().addEventListener("PROPOGATE_SAVE_STYLE_UNDO", (e: { controller: TextController, view: PIXI.Text }) => {
      let target: PIXI.Container = e.view as PIXI.Container;
      let model = Model.getInstance();
      model.unsavedChanges = true;
      let parent = target.parent;
      if (parent) {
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
                let numChildren = container.getView()!.children.length;
                let parentChildren = parent.children;
                if (numChildren != parentChildren.length) {
                  continue;
                }
                let otherChild: PIXI.Container | null = container.getView()!.getChildByName(target.name!);
                if (!otherChild) continue;

                let otherChildController: BaseController | undefined = AssetsMap.get(otherChild);
                let origChildController: BaseController | undefined = AssetsMap.get(target as PIXI.Container);

                if (
                  TextController.isText(target) &&
                  TextController.isText(otherChild)
                ) {
                  let origTextController = origChildController as TextController;
                  let otherTextController: TextController | undefined = otherChildController as TextController;
                  otherTextController?.setType(origTextController.type);
                  otherChild = otherTextController!.getView()!;

                  if (target instanceof PIXI.Text) {
                    otherTextController?.saveStyleUndo(false);
                  }
                }
              }
            }
          }
        }
      }
    });




    GlobalEventDispatcher.getInstance().addEventListener("TEXT_PROPERTIES_CHANGED",
      (e: PropsChangeData) => {
        let model = Model.getInstance();

        if (e) {

          if (Model.savingInProgress) {
            return; //ignore properties changed during save
          }
          model.unsavedChanges = true;
          //this is the element that changed
          let target: PIXI.Container = e.target as PIXI.Container;
          let parent = target.parent;
          if (parent) {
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
                    let numChildren = container.getView()!.children.length;
                    let parentChildren = parent.children;
                    if (numChildren != parentChildren.length) {
                      continue;
                    }
                    let otherChild: PIXI.Container | null = container.getView()!.getChildByName(target.name!);
                    if (!otherChild) continue;

                    let otherChildController: BaseController | undefined = AssetsMap.get(otherChild);
                    let origChildController: BaseController | undefined = AssetsMap.get(target as PIXI.Container);

                    if (
                      TextController.isText(target) &&
                      TextController.isText(otherChild)
                    ) {
                      let origTextController = origChildController as TextController;
                      let otherTextController: TextController | undefined = otherChildController as TextController;
                      otherTextController?.setType(origTextController.type);
                      otherChild = otherTextController!.getView()!;

                      if (target instanceof PIXI.Text) {
                        let origText = target as PIXI.Text;

                        let other = otherChild as PIXI.Text;
                        otherTextController?.setStyle(origText.style, e.recordUndo);
                        otherTextController?.setText(origText.text);
                        otherTextController.setCurrentFillType(origTextController.getCurrentFillType());
                        otherTextController.setSolidColorFill(origTextController.getSolidColorFill());
                        otherTextController.setGradientData(origTextController.getGradientData()!);
                        otherTextController.applyFill();
                        other.anchor.set(origText.anchor.x, origText.anchor.y);
                      }
                      else if (target instanceof TextInput) {
                        let orig = target as TextInput;
                        let other = otherChild as TextInput;
                        other.text = orig.text;
                        let props = (origChildController as TextController).getInputObj()!;
                        (otherChildController as TextController).setInputObj(props!);
                        for (let prop in props!.input) {
                          let v = props!.input[prop as keyof typeof props.input];
                          if (v !== undefined) {
                            other.setInputStyle(prop, v as string);
                          }
                        }
                        other.updateBox(props!.box.default, 'DEFAULT');
                        other.updateBox(props!.box.focused, 'FOCUSED');
                        other.updateBox(props!.box.disabled, 'DISABLED');
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    );

    GlobalEventDispatcher.getInstance().addEventListener("ALPHA_CHANGED", (e: PropsChangeData) => {
      if (e) {

        if (Model.savingInProgress) {
          return; //ignore properties changed during save
        }
        let model = Model.getInstance();
        model.unsavedChanges = true;
        //this is the element that changed
        let target: PIXI.Container = e.target as PIXI.Container;
        let parent = target.parent;
        if (parent) {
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
                  let numChildren = container.getView()!.children.length;
                  let parentChildren = parent.children;
                  if (numChildren != parentChildren.length) {
                    console.error("numChildren != parentChildren.length");
                    continue;
                  }
                  let otherChild: PIXI.Container | null = container.getView()!.getChildByName(target.name!);
                  if (!otherChild) continue;

                  let otherChildController: BaseController | undefined = AssetsMap.get(otherChild);
                  //x: number, y: number, rotation: number, scaleX: number, scaleY: number
                  otherChildController?.setAlpha(target.alpha, false, e.recordUndo);
                }
              }
            }
          }
        }
      }
    });

    GlobalEventDispatcher.getInstance().addEventListener("VISIBILITY_CHANGED", (e: PropsChangeData) => {
      if (e) {

        if (Model.savingInProgress) {
          return; //ignore properties changed during save
        }
        let model = Model.getInstance();
        model.unsavedChanges = true;
        //this is the element that changed
        let target: PIXI.Container = e.target as PIXI.Container;
        let parent = target.parent;
        if (parent) {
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
                  let numChildren = container.getView()!.children.length;
                  let parentChildren = parent.children;
                  if (numChildren != parentChildren.length) {
                    console.error("numChildren != parentChildren.length");
                    continue;
                  }
                  let otherChild: PIXI.Container | null = container.getView()!.getChildByName(target.name!);
                  if (!otherChild) continue;

                  let otherChildController: BaseController | undefined = AssetsMap.get(otherChild);
                  //x: number, y: number, rotation: number, scaleX: number, scaleY: number
                  //propogate is false otherwise this will be endless recursion. this is where we let all others know...
                  otherChildController?.setVisible(target.visible, false, e.recordUndo);
                }
              }
            }
          }
        }
      }
    });

    GlobalEventDispatcher.getInstance().addEventListener("SPRITE_TYPE_CHANGED", (e: PropsChangeData) => {
      if (e) {

        if (Model.savingInProgress) {
          return; //ignore properties changed during save
        }
        let model = Model.getInstance();
        model.unsavedChanges = true;
        //this is the element that changed
        let target: PIXI.Container = e.target as PIXI.Container;
        if (target) {
          let controller: BaseController | undefined =
            AssetsMap.get(target);
          if (controller instanceof SpriteController) {
            let spriteController: SpriteController = controller;//this is the controller that changed
            let type = spriteController.getType();
            let parent = spriteController.getView()!.parent;
            if (!parent) return;

            let parentController: ContainerController | undefined = AssetsMap.get(parent!) as ContainerController;
            if (!parentController) return;

            let templateName = parentController.templateName;
            //these are all other parent controllers
            let affectedContainers: ContainerController[] = TemplatesManager.getAllControllers(templateName);
            if (affectedContainers.length > 0) {
              DebugUtils.log("SPRITE_TYPE_CHANGED");
            }
            for (let i = 0; i < affectedContainers.length; i++) {
              let container = affectedContainers[i];
              if (container != parentController) {
                if (container.getView()) {
                  let numChildren = container.getView()!.children.length;
                  let parentChildren = parent.children;
                  if (numChildren != parentChildren.length) {
                    console.error("numChildren != parentChildren.length");
                    continue;
                  }
                  let otherChild: PIXI.Container | null = container.getView()!.getChildByName(target.name!);
                  if (!otherChild) continue;
                  let otherChildController: SpriteController | undefined = AssetsMap.get(otherChild) as SpriteController;
                  if (otherChildController) {
                    otherChildController.setType(type);
                  }
                }
              }
            }
          }
        }
      }
    });

    GlobalEventDispatcher.getInstance().addEventListener("NINE_SLICE_OPTIONS_CHANGED", (e: PropsChangeData) => {
      if (e) {

        if (Model.savingInProgress) {
          return; //ignore properties changed during save
        }
        let model = Model.getInstance();
        model.unsavedChanges = true;
        //this is the element that changed
        let target: PIXI.Container = e.target as PIXI.Container;
        if (target) {
          let controller: BaseController | undefined =
            AssetsMap.get(target);
          if (controller instanceof SpriteController) {
            let spriteController: SpriteController = controller;//this is the controller that changed
            let options = spriteController.getNineSliceOptions();
            let parent = spriteController.getView()!.parent;
            if (!parent) return;

            let parentController: ContainerController | undefined = AssetsMap.get(parent!) as ContainerController;
            if (!parentController) return;

            let templateName = parentController.templateName;
            //these are all other parent controllers
            let affectedContainers: ContainerController[] = TemplatesManager.getAllControllers(templateName);
            for (let i = 0; i < affectedContainers.length; i++) {
              let container = affectedContainers[i];
              if (container != parentController) {
                if (container.getView()) {
                  let numChildren = container.getView()!.children.length;
                  let parentChildren = parent.children;
                  if (numChildren != parentChildren.length) {
                    console.error("numChildren != parentChildren.length");
                    continue;
                  }
                  let otherChild: PIXI.Container | null = container.getView()!.getChildByName(target.name!);
                  if (!otherChild) continue;
                  let otherChildController: SpriteController | undefined = AssetsMap.get(otherChild) as SpriteController;
                  if (otherChildController) {
                    otherChildController.setNineSliceOptions([...options], false);
                  }
                }
              }
            }
          }
        }
      }
    });

    GlobalEventDispatcher.getInstance().addEventListener("MASK_PROPERTIES_CHANGED", (e: { target: PIXI.Container }) => {
      if (e) {
        let target: PIXI.Container = e.target as PIXI.Container;
        let mask = target.mask;
        let makeNull = false;
        let maskName = null;
        if(!mask){
          makeNull = true;
        }
        else{
          maskName = (mask as PIXI.Container).name!
        }
        let parent = target.parent;
        if (parent) {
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
                let otherParentView = container.getView();
                if (otherParentView) {
                  let otherChild = otherParentView.getChildByName(target.name!) as PIXI.Container;
                  if(otherChild)
                  {
                    if(makeNull)
                    {
                      otherChild.mask = null;
                    }
                    else{
                      if(maskName)
                      {
                        let otherMasker = otherParentView.getChildByName(maskName) as PIXI.Container;
                        if(otherMasker)
                        {
                          otherChild.mask = otherMasker;
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    });

    GlobalEventDispatcher.getInstance().addEventListener(
      "PROPERTIES_CHANGED",
      (e: PropsChangeData) => {
        if (e) {

          if (Model.savingInProgress) {
            return; //ignore properties changed during save
          }
          let model = Model.getInstance();
          model.unsavedChanges = true;

          //this is the element that changed
          let target: PIXI.Container = e.target as PIXI.Container;
          let parent = target.parent;
          if (parent) {
            let parentBaseController: BaseController | undefined =
              AssetsMap.get(parent);
            if (parentBaseController instanceof ContainerController) {
              let parentController: ContainerController = parentBaseController;

              let templateName = parentController.templateName;
              //these are all other parent controllers
              let affectedContainers: ContainerController[] = TemplatesManager.getAllControllers(templateName);
              if (affectedContainers.length > 0) {
                //DebugUtils.log("PROPERTIES_CHANGED");
              }
              for (let i = 0; i < affectedContainers.length; i++) {
                let container = affectedContainers[i];
                if (container != parentController) {
                  if (container.getView()) {
                    let numChildren = container.getView()!.children.length;
                    let parentChildren = parent.children;
                    if (numChildren != parentChildren.length) {
                      console.error("numChildren != parentChildren.length");
                      continue;
                    }
                    let otherChild: PIXI.Container | null = container.getView()!.getChildByName(target.name!);
                    if (!otherChild) continue;

                    let otherChildController: BaseController | undefined = AssetsMap.get(otherChild);
                    let origChildController: BaseController | undefined = AssetsMap.get(target as PIXI.Container);
                    if (otherChildController instanceof ContainerController && origChildController instanceof ContainerController) {
                      otherChildController.type = origChildController.type;
                      otherChildController.guide = origChildController.guide;
                      otherChildController.editorOnly = origChildController.editorOnly;
                      otherChildController.setUsedInCode(origChildController.getUsedInCode(), false);
                    }
                    otherChild.filters = target.filters;
                    //x: number, y: number, rotation: number, scaleX: number, scaleY: number

                    otherChildController?.setPivot(target.pivot)
                    otherChildController?.setTransform(target.x, target.y, target.rotation, target.scale.x, target.scale.y, false, e.recordUndo);

                    if (target.filters) {
                      otherChildController?.setFilters(target.filters);
                    }

                    if (SpriteController.isSprite(target) && SpriteController.isSprite(otherChild) &&
                        origChildController instanceof SpriteController && otherChildController instanceof SpriteController) {
                      let v = origChildController.getView() as PIXI.Sprite;
                      otherChildController.setFromOriginal(v.width, v.height);
                    }
                  }
                }
              }
            }
          }
        }
      }

    );

    GlobalEventDispatcher.getInstance().addEventListener("TIMELINE_PROPERTIES_CHANGED", (e: PropsChangeData) => {
      let target: PIXI.Container = e.target as PIXI.Container;
      let currentController: BaseController | undefined = AssetsMap.get(target);
      if (currentController && currentController instanceof ContainerController) {
        let playOnStart = currentController.getPlayOnStartValue();
        let parent = target.parent;
        if (parent) {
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
                  let numChildren = container.getView()!.children.length;
                  let parentChildren = parent.children;
                  if (numChildren != parentChildren.length) {
                    console.error("numChildren != parentChildren.length");
                    continue;
                  }
                  let otherChild: PIXI.Container | null = container.getView()!.getChildByName(target.name!);
                  if (!otherChild) continue;

                  let otherChildController: BaseController | undefined = AssetsMap.get(otherChild);
                  if (otherChildController instanceof ContainerController) {
                    otherChildController.setPlayOnStartValue(playOnStart, false);
                    otherChildController.setLoopingValue(currentController.getLoopingValue(), false);
                  }
                }
              }
            }
          }
        }
      }
    });

    GlobalEventDispatcher.getInstance().addEventListener("COPY_ORIENTATION", (e) => {
      if (e) {
        let target: PIXI.Container = e as PIXI.Container;
        let currentController: BaseController | undefined = AssetsMap.get(target);
        if (currentController) {
          let model = Model.getInstance();
          model.unsavedChanges = true;
          //this is the one clicked
          OrientationUtils.copyOrientationPropsRecrsive(currentController);
        }
      }
    });

    GlobalEventDispatcher.getInstance().addEventListener("ITEM_HIERARCHY_CHANGED", (e) => {
      let data = e as { child: PIXI.Container, dir: string };
      if (data) {
        let model = Model.getInstance();
        model.unsavedChanges = true;
        let child: PIXI.Container = data.child;
        let dir: string = data.dir;
        let parent = child.parent;
        if (dir === "up") {
          Interactions.raiseChildIndex(parent, [child]);
        }
        else if (dir === "down") {
          Interactions.lowerChildIndex(parent, [child]);
        }
      }
    });


    GlobalEventDispatcher.getInstance().addEventListener("WRAP_CONTAINER", async (e) => {

      let topAsset: PIXI.Container = (e && e.topAsset) || HierarchyManager.getInstance().getTop();
      let dragTargets: PIXI.Container[] = (e && e.dragTargets) || SelectionManager.getInstance().getDragTargets();
      await TemplatesManager.wrapInAllInstances(topAsset, dragTargets);
    });

    GlobalEventDispatcher.getInstance().addEventListener("SPINE_PROPERTIS_CHANGED", (e: { controller: SpineController }) => {
      let controller = e.controller;
      let parent = controller.getView()!.parent;
      if (!parent) return;
      let parentController: ContainerController | undefined = AssetsMap.get(
        parent
      ) as ContainerController;
      let spineName = controller.getView()!.name!;
      let affectedContainers: ContainerController[] = TemplatesManager.getAllControllers(parentController!.templateName);
      for (let i = 0; i < affectedContainers.length; i++) {
        let overParentContainer = affectedContainers[i];
        if (overParentContainer != parentController) {
          let otherView = overParentContainer.getView();
          let spineChild = otherView!.getChildByName(spineName) as PIXI.Container;
          if (spineChild) {
            let otherSpineController: SpineController | undefined = AssetsMap.get(spineChild) as SpineController;
            if (otherSpineController) {
              otherSpineController.setPlayOnStartValue(controller.getPlayOnStartValue(), false);
              otherSpineController.setPlayOnStartAnimation(controller.getPlayOnStartAnimation(), false);
              otherSpineController.setPlayOnStartLoop(controller.getPlayOnStartLoop(), false);

              let anim = controller.getAnimation();
              if (anim && anim !== "") {
                otherSpineController.setAnimation(anim, controller.getIsCurrentAnimationLooping(), false);
              }
              let skin = controller.getSkin();
              if (skin && skin !== "") {
                otherSpineController.setSkin(skin, false);
              }

            }
          }
        }
      }
    });

    GlobalEventDispatcher.getInstance().addEventListener("ANIMATED_SPRITE_CHANGED", (e: { asc: AnimatedSpriteController }) => {
      const asc = e.asc;
      const view = asc.getView();
      if (!view) return;
      const parent = view.parent;
      if (!parent) return;
      const parentController = AssetsMap.get(parent as PIXI.Container);
      if (!(parentController instanceof ContainerController)) return;
      Model.getInstance().unsavedChanges = true;
      const templateName = parentController.templateName;
      const affectedContainers = TemplatesManager.getAllControllers(templateName);
      for (const container of affectedContainers) {
        if (container === parentController) continue;
        const containerView = container.getView();
        if (!containerView) continue;
        const otherChild = containerView.getChildByName(view.name!) as PIXI.Container;
        if (!otherChild) continue;
        const otherAsc = AssetsMap.get(otherChild);
        if (!(otherAsc instanceof AnimatedSpriteController)) continue;
        otherAsc.setFps(asc.fps, false);
        otherAsc.setLoop(asc.loop, false);
        otherAsc.setPlayOnStart(asc.playOnStart, false);
        otherAsc.replaceFrames([...asc.frameTextures], [...asc.framePaths], false);
      }
    });
  }

  private static currentTempaltes: Map<string, ControllerObj> = new Map<
    string,
    ControllerObj
  >();


  /**
   * Wraps children of `topAsset` in a new container, in every instance of its template.
   * `onWrapped` runs before the wrapper is copied to the other instances, so a name set
   * there reaches all of them. Returns the wrapper, or null if nothing could be wrapped.
   */
  static async wrapInAllInstances(
    topAsset: PIXI.Container,
    dragTargets: PIXI.Container[],
    onWrapped?: (wrapper: PIXI.Container) => void
  ): Promise<PIXI.Container | null> {
    SelectionManager.getInstance().sortDragTargetsByZIndex(dragTargets);
    //this is the previous top asset
    //this is everyone that was selected under that parent

    // Check if any drag target would create recursion
    let hierarchy: PIXI.Container[] = HierarchyManager.getInstance().getHierarchy();
    for (let i = 0; i < dragTargets.length; i++) {
      if (hierarchy.indexOf(dragTargets[i]) !== -1) {
        FloatingToolTip.createTooltip("floatingToolTip.cannot_add_asset_inside_itself");
        return null;
      }
    }

    if (!topAsset || dragTargets.length === 0) {
      return null;
    }
    let model = Model.getInstance();
    model.unsavedChanges = true;
    let newContainer = UIUtils.wrapWithContainer(topAsset, dragTargets);
    onWrapped?.(newContainer);

    let topAssetController: BaseController | undefined = AssetsMap.get(
      topAsset
    );
    if (topAssetController && topAssetController instanceof ContainerController) {
      //now find all other instances
      let affectedContainers: ContainerController[] = TemplatesManager.getAllControllers(topAssetController!.templateName);
      for (let i = 0; i < affectedContainers.length; i++) {
        let overParentContainer = affectedContainers[i];
        if (overParentContainer != topAssetController) {
          //remove the drag targets from the other instances
          let newDragTargets: PIXI.Container[] = [];
          let otherView = overParentContainer.getView();
          if (otherView) {
            for (let j = 0; j < dragTargets.length; j++) {
              let dragTargetName = dragTargets[j].name;
              if (dragTargetName) {
                let otherChild = otherView.getChildByName(dragTargetName);
                if (otherChild && otherChild instanceof PIXI.Container) {
                  newDragTargets.push(otherChild);
                }
              }
            }
          }
          //delete the assets in other instances
          if (newDragTargets.length > 0) {
            //UIUtils.wrapWithContainer(otherView!, newDragTargets);
            for (let i = 0; i < newDragTargets.length; i++) {
              let target = newDragTargets[i];
              let controller: BaseController | undefined = AssetsMap.get(target);

              if (controller) {
                await UIUtils.deleteAsset(controller as ContainerController, false, true, false);
              }
            }
          }
        }
      }
    }
    let newContainerController: BaseController | undefined = AssetsMap.get(
      newContainer
    );
    UIUtils.addAssetToAllTemplateInstances(newContainerController as ContainerController, -1);

    let undoObj: UndoTask = {
      timestamp: Date.now(),
      type: UndoTaskType.UNDO_WRAP,
      data: {
        controller: newContainerController
      } as UndoWrapData
    };


    UndoManager.addFunction(undoObj);

    SelectionManager.applyListenersOnlyToSelection();
    SelectionManager.clearSelection();
    model.releaseInputFocus();
    model.dragTargetPanel = null;
    PanelsManager.getInstance().render();
    return newContainer;
  }

  static getTotalChildrenAnimsLength(templateName: string): number {
    let obj: ControllerObj | undefined = this.currentTempaltes.get(templateName);
    if (obj) {
      let totalLength = 0;
      obj.childrenTimelines.forEach((timeline: TimeLineAsset) => {
        let endFrame = 0;
        timeline.frames.forEach((frame: AssetProps) => {
          endFrame = Math.max(endFrame, frame.endFrame);
        });
        totalLength = Math.max(totalLength, endFrame);
      });
      return totalLength;
    }
    return 0;
  }

  static getChildAnimationLength(templateName: string, childName: string): number {
    let obj: ControllerObj | undefined = this.currentTempaltes.get(templateName);
    if (obj) {
      let timeline = obj.childrenTimelines.get(childName + "_" + templateName);
      if (timeline) {
        let endFrame = 0;
        timeline.frames.forEach((frame: AssetProps) => {
          endFrame = Math.max(endFrame, frame.endFrame);
        });
        return endFrame;
      }
    }
    return 0;
  }

  static replaceChildTimeline(
    templateName: string,
    oldChildName: string,
    newChildName: string
  ) {
    let obj: ControllerObj | undefined =
      this.currentTempaltes.get(templateName);
    if (obj) {
      let oldChildTimelineName = oldChildName + "_" + templateName;
      let newChildTimelineName = newChildName + "_" + templateName;
      if (obj.childrenTimelines.has(oldChildTimelineName)) {
        let timeline = obj.childrenTimelines.get(oldChildTimelineName);
        obj.childrenTimelines.delete(oldChildTimelineName);
        obj.childrenTimelines.set(newChildTimelineName, timeline!);

        let task: UndoTask = {
          timestamp: Date.now(),
          type: UndoTaskType.RESTORE_CHILD_TIMELINE,
          data: {
            obj: obj,
            templateName: templateName,
            childTimelineName: newChildTimelineName,
            timeline: timeline,
          } as RestoreChildTimelineUndoData
        };

        UndoManager.addFunction(task);
      }
    }
  }

  static removeChildTimeline(templateName: string, childName: string) {
    let obj: ControllerObj | undefined =
      this.currentTempaltes.get(templateName);
    if (obj) {
      let childTimelineName = childName + "_" + templateName;
      if (obj.childrenTimelines.has(childTimelineName)) {
        let timeline = obj.childrenTimelines.get(childTimelineName);

        let task: UndoTask = {
          timestamp: Date.now(),
          type: UndoTaskType.RESTORE_CHILD_TIMELINE,
          data: {
            obj: obj,
            templateName: templateName,
            childTimelineName: childTimelineName,
            timeline: timeline,
          } as RestoreChildTimelineUndoData
        };

        UndoManager.addFunction(task);

        obj.childrenTimelines.delete(childTimelineName);
      }
    }
  }

  static setChildTimeline(
    templateName: string,
    childName: string,
    timeline: TimeLineAsset
  ) {
    let obj: ControllerObj | undefined =
      this.currentTempaltes.get(templateName);
    if (obj) {
      obj.childrenTimelines.set(childName + "_" + templateName, timeline);
    }
  }

  //todo - if i change a child name, it needs to change here as well
  static addChildTimeline(
    templateName: string,
    childName: string,
    mc: PIXI.Container
  ) {
    let obj: ControllerObj | undefined =
      this.currentTempaltes.get(templateName);
    if (obj) {
      let childTimelineName = childName + "_" + templateName;
      DebugUtils.log("addChildTimeline", childTimelineName);
      if (!obj.childrenTimelines.has(childTimelineName)) {

        let matrix: PIXI.Matrix = mc.localTransform;
        let a: number = matrix.a;
        let b: number = matrix.b;
        let c: number = matrix.c;
        let d: number = matrix.d;
        let tx: number = matrix.tx;
        let ty: number = matrix.ty;

        let newTimeline = new TimeLineAsset();
        newTimeline.setKeyFrame(
          0,
          mc.x,
          mc.y,
          mc.rotation,
          mc.scale.x,
          mc.scale.y,
          mc.alpha,
          mc.pivot.x,
          mc.pivot.y,
          'none',
          -1,
          mc.skew.x,
          mc.skew.y
        );
        obj.childrenTimelines.set(childTimelineName, newTimeline);
      } else {
        DebugUtils.log(childTimelineName, "child timeline already exists, skipping");
      }
    }
  }

  static getChildTimeline(
    templateName: string,
    childName: string
  ): TimeLineAsset | undefined {
    let obj: ControllerObj | undefined =
      this.currentTempaltes.get(templateName);
    if (obj) {
      return obj.childrenTimelines.get(childName + "_" + templateName);
    }
    return undefined;
  }

  static get() {
    return this.currentTempaltes;
  }

  static getAllKeys(): string[] {
    return Array.from(this.currentTempaltes.keys());
  }

  static getUniqueInstanceCount(controllers: ContainerController[]): number {
    let uniqueTemplates = new Map<string, number>();
    controllers.forEach((controller) => {
      let parent = controller.getView()!.parent;
      if (parent) {
        let parentBaseController: BaseController | undefined =
          AssetsMap.get(parent);
        if (parentBaseController instanceof ContainerController) {
          let parentController: ContainerController = parentBaseController;
          let templateName = parentController.templateName;
          let keyName = templateName + "_" + controller.getView()!.name;
          if (!uniqueTemplates.has(keyName)) {
            uniqueTemplates.set(keyName, 0);
          }
          uniqueTemplates.set(keyName, uniqueTemplates.get(keyName)! + 1);
        }
      }
    });
    return uniqueTemplates.size;
  }

  static getAllControllers(templateName: string): ContainerController[] {
    let controllers = this.currentTempaltes.get(templateName)?.controllers;
    if (controllers) {
      return controllers;
    }
    return [];
  }

  static getCuePoints(templateName: string): Map<number, string> | undefined {
    return this.currentTempaltes.get(templateName)?.cuePoints;
  }

  static async removeController(
    container: ContainerController
  ): Promise<void> {
    return new Promise<void>((resolve) => {
      let templateName: string = container.templateName;
      let index: number = -1;
      if (container.getView() && container.getView()!.parent) {
        index = container.getView()!.parent.getChildIndex(container.getView()!);
      }
      let affectedContainers: ContainerController[] = this.getAllControllers(templateName) || [];
      let self = this;
      function deleteTemplate() {
        for (let i = 0; i < affectedContainers.length; i++) {
          let cc = affectedContainers[i];
          if (cc === container) {
            cc.destroy();
            affectedContainers.splice(i, 1);
            break;
          }
        }
        if (affectedContainers.length === 0 && self.currentTempaltes.has(templateName)) {
          /*
          let task: UndoTask = {
            timestamp: Date.now(),
            type: UndoTaskType.RESTORE_TEMPLATE,
            data: {
              templateName: templateName,
              obj: self.currentTempaltes.get(templateName),
              currentTempaltes: self.currentTempaltes,
              controller: container,
              index: index
            } as RestoreTemplateUndoData
          };
          UndoManager.addFunction(task, true);
          
          */
          self.currentTempaltes.delete(templateName);
          GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");

        }
        resolve();
      }
      if (!this.currentTempaltes.has(templateName)) {
        resolve();
        return;
      }


      deleteTemplate();
    });

  }

  /** A paste into a container goes into every instance of its template, not just the one on screen. */
  static getPasteParents(topAsset: PIXI.Container): PIXI.Container[] {
    let parents: PIXI.Container[] = [topAsset];
    let parentBaseController: BaseController | undefined = AssetsMap.get(topAsset);
    if (parentBaseController && parentBaseController instanceof ContainerController) {
      let templateName = parentBaseController.templateName;
      //these are all other parent controllers
      let affectedContainers: ContainerController[] = TemplatesManager.getAllControllers(templateName);
      for (let i = 0; i < affectedContainers.length; i++) {
        let view = affectedContainers[i].getView();
        if (view && !parents.includes(view)) {
          parents.push(view);
        }
      }
    }
    return parents;
  }

  static isInstanceNameTaken(topAsset: PIXI.Container, instanceName: string): boolean {
    return TemplatesManager.getPasteParents(topAsset).some((parent) => !!parent.getChildByName(instanceName));
  }

  static pasteFromSceneData(sceneObj: SceneData, topAsset: PIXI.Container, index: number = -1, rejectExistingTemplates: boolean = false): boolean {
    DebugUtils.log("pasteAssetsToClipboard", sceneObj);
    if (sceneObj.stage) {
      // When pasting an asset copied from another scene, reject the paste if any of its
      // templates already exist in this (destination) scene's library.
      if (rejectExistingTemplates) {
        let incomingTemplateNames: string[] = Object.keys(sceneObj.templates || {});
        for (let i = 0; i < incomingTemplateNames.length; i++) {
          let templateName = incomingTemplateNames[i];
          if (TemplatesManager.exists(templateName)) {
            FloatingToolTip.createTooltip("floatingToolTip.template_exists_in_library", FloatingToolTip.defaultOptions, { templateName });
            return false;
          }
        }
      }

      let parents: PIXI.Container[] = TemplatesManager.getPasteParents(topAsset);

      // Check if any child being pasted would create recursion
      let hierarchy: PIXI.Container[] = HierarchyManager.getInstance().getHierarchy();
      for (let i = 0; i < sceneObj.stage.children.length; i++) {
        let childData = sceneObj.stage.children[i] as InstanceData;
        if (childData.name && childData.template) {
          // Check if we're trying to paste a template into its own hierarchy
          for (let j = 0; j < hierarchy.length; j++) {
            let hierAsset = hierarchy[j];
            let hierController: BaseController | undefined = AssetsMap.get(hierAsset);
            if (hierController instanceof ContainerController) {
              if (hierController.templateName === childData.name) {
                FloatingToolTip.createTooltip("floatingToolTip.cannot_add_asset_inside_itself");
                return false;
              }
            }
          }
        }
      }

      for (let i = 0; i < sceneObj.stage.children.length; i++) {
        let childData = sceneObj.stage.children[i] as InstanceData;
        for (let j = 0; j < parents.length; j++) {
          let container = parents[j];
          if (container.getChildByName(childData.instanceName!)) {
            FloatingToolTip.createTooltip("floatingToolTip.child_exists", FloatingToolTip.defaultOptions, { childName: childData.instanceName! });
            return false;
          }
          EditorImport.loadHierarchy(
            childData,
            sceneObj.templates,
            container!
          );
          let newChild = container.getChildByName(childData.instanceName!);
          if (newChild && index !== undefined) {
            //check if index is out of bounds
            if (index >= 0 && index < container.children.length) {
              container.setChildIndex(newChild, index);
            }
          }
        }
      }
      if (sceneObj.ragDolls) {
        EditorImport.loadRagDolls(sceneObj.ragDolls);
      }
      if (sceneObj.animTracks) {
        EditorImport.loadAnimations(sceneObj.animTracks);
      }
    }
    setTimeout(() => {
      SelectionManager.applyListenersOnlyToSelection();

    }, 100);
    return true;
  }


  static async deleteTemplate(templateName: string, destroy: boolean = false, lastController: ContainerController | undefined = undefined) {
    let affectedControllers: ContainerController[] = this.getAllControllers(templateName) || [];
    let index: number = -1;
    if (lastController && lastController.getView() && lastController.getView()!.parent) {
      index = lastController.getView()!.parent.getChildIndex(lastController.getView()!);
    }
    if (destroy) {
      for (let i = 0; i < affectedControllers.length; i++) {
        let cc = affectedControllers[i];
        if (cc.getView() && cc.getView()!.parent) {
          for (let j = 0; j < cc.getView()!.children.length; j++) {
            let child = cc.getView()!.children[j];
            if (child) {
              let controller: BaseController | undefined = AssetsMap.get(child as PIXI.Container);
              if (controller && controller instanceof ContainerController) {
                await UIUtils.deleteAsset(controller);
              }
            }
          }
        }
        cc.destroy();
      }
    }

    if (this.currentTempaltes.has(templateName)) {
      /*
      let task: UndoTask = {
        timestamp: Date.now(),
        type: UndoTaskType.RESTORE_TEMPLATE,
        data: {
          templateName: templateName,
          obj: this.currentTempaltes.get(templateName),
          currentTempaltes: this.currentTempaltes,
          controller: lastController || affectedControllers[0],
          index: index
        } as RestoreTemplateUndoData
      }

      UndoManager.addFunction(task);
      
      */
      this.currentTempaltes.delete(templateName);
    }


  }

  static exists(templateName: string): boolean {
    return this.currentTempaltes.has(templateName);
  }

  static addController(templateName: string, container: ContainerController) {
    if (this.currentTempaltes.has(templateName)) {
      let obj: ControllerObj | undefined =
        this.currentTempaltes.get(templateName);
      if (!obj) {
        obj = new ControllerObj();
        this.currentTempaltes.set(templateName, obj);
      }
      let containers = obj.controllers;
      if (containers && containers.indexOf(container) === -1) {
        containers.push(container);
      }
    } else {
      let obj = new ControllerObj();
      obj.controllers.push(container);
      this.currentTempaltes.set(templateName, obj);
    }
  }

  static replaceName(oldTemplateName: string, newTemplateName: string, recordUndo: boolean = true) {

    if (recordUndo) {
      UndoManager.addFunction({
        timestamp: Date.now(),
        type: UndoTaskType.RESTORE_TEMPLATE_NAME,
        data: {
          oldTemplateName: oldTemplateName,
          newTemplateName: newTemplateName
        } as RestoreTemplateNameUndoData
      });
    }
    let affectedContainers: ContainerController[] = this.getAllControllers(oldTemplateName);
    for (let i = 0; i < affectedContainers.length; i++) {
      let cc = affectedContainers[i];
      cc.templateName = newTemplateName;
    }
    let obj: ControllerObj | undefined = this.currentTempaltes.get(oldTemplateName);
    this.currentTempaltes.set(newTemplateName, obj!);
    this.deleteTemplate(oldTemplateName);
    //now i need to swap the name in the children timelines
    if (obj) {
      let keys = Array.from(obj.childrenTimelines.keys());
      for (let i = 0; i < keys.length; i++) {
        let oldKey = keys[i]; //this would be childName_oldTemplateName
        let timeline = obj.childrenTimelines.get(oldKey);
        let newKey = this.renameTimelineKey(oldKey, oldTemplateName, newTemplateName);
        obj.childrenTimelines.delete(oldKey);
        obj.childrenTimelines.set(newKey, timeline!);
      }
    }

    GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
  }

  // Child timeline keys are "<childName>_<templateName>". Only the template suffix may be
  // swapped — a plain String.replace would hit the child part first when the child's name
  // contains the template name (e.g. child "btnIcon" in template "btn").
  private static renameTimelineKey(key: string, oldTemplateName: string, newTemplateName: string): string {
    const suffix = "_" + oldTemplateName;
    if (!key.endsWith(suffix)) {
      return key;
    }
    return key.slice(0, -suffix.length) + "_" + newTemplateName;
  }

  static copyAnimations(oldTemplateName: string, newTemplateName: string) {

    let oldChildrenTimelines: Map<string, TimeLineAsset> | undefined = this.currentTempaltes.get(oldTemplateName)?.childrenTimelines;
    let newChildrenTimelines: Map<string, TimeLineAsset> | undefined = this.currentTempaltes.get(newTemplateName)?.childrenTimelines;


    //now i need to swap the name in the children timelines
    if (oldChildrenTimelines) {
      let keys = Array.from(oldChildrenTimelines.keys());
      for (let i = 0; i < keys.length; i++) {
        let oldKey = keys[i]; //this would be childName_oldTemplateName
        let timeline: TimeLineAsset | undefined = oldChildrenTimelines.get(oldKey);
        let newKey = this.renameTimelineKey(oldKey, oldTemplateName, newTemplateName);
        //i need to duplicate the timeline
        let newTimeline = new TimeLineAsset();
        timeline?.frames.forEach((frame: AssetProps) => {
          newTimeline.setKeyFrame(
            frame.startFrame,
            frame.x,
            frame.y,
            frame.rotation,
            frame.scaleX,
            frame.scaleY,
            frame.alpha,
            frame.pivotX,
            frame.pivotY,
            frame.easing,
            frame.endFrame,
            frame.skewX,
            frame.skewY
          );

        });
        newChildrenTimelines!.delete(oldKey);
        newChildrenTimelines!.set(newKey, newTimeline!);
      }
    }
  }
}
