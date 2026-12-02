import { OnionSkin } from "./panels/timeline/OnionSkin";
import { TimelineSelectionManager } from "./panels/timeline/TimelineSelectionManager";
import { BaseController } from "./entities/BaseController";
import { ContainerController } from "./entities/ContainerController";
import { ParticleController } from "./entities/ParticleController";
import { SelectionManager } from "./entities/SelectionManager";
import { SpineController } from "./entities/SpineController";
import { SpriteController } from "./entities/SpriteController";
import { HierarchyManager } from "./HierarchyManager";
import { BitmapFontLocked, ExportType, ParticleData } from "../Interfaces";
import { Model } from "./Model";
import { PanelsManager } from "./PanelsManager";
import { UndoManager, UndoTaskType } from "./UndoManager";
import { AssetsMap } from "./utils/AssetsMap";
import * as PIXI from "pixi.js";
import { UIUtils } from "./utils/UIUtils";
import { TextController } from "./entities/TextController";
import { GlobalEventDispatcher } from "./GlobalEventDispatcher";
import { TemplatesManager } from "./utils/TemplatesManager";
import { FloatingToolTip } from "./components/FloatingToolTip";
import { EditorImport } from "./importer/EditorImport";
import { TextureData } from "./exporter/TextureData";
import { LoaderUtils } from "./utils/LoaderUtils";
import { ExporterResult, SceneExporter } from "./exporter/SceneExporter";
import { SaveMsgWindow } from "./SaveMsgWindow";
import { MessageData, PostMessageType } from "../electron/PostMessageTypes";
import { AssetHolderController } from "./AssetHolderController";
import { DebugUtils } from "../DebugUtils";
import { AiChatOverlay } from "./AiChatOverlay";


export class Interactions {
    // A container that already holds an image, particle, or spine is a leaf asset — it
    // represents one visual and can't take another child. Returns true (and flashes the
    // reason) when the given container (defaults to the current drill-down target) is such
    // a leaf, so every import/add path can bail with a single guarded call.
    static blockAddIfLeafAsset(container: PIXI.Container = HierarchyManager.getInstance().getTop()): boolean {
        if (!container) {
            return false;
        }
        if (SpriteController.containsSprite(container) || ParticleController.containsParticle(container) || SpineController.containsSpine(container)) {
            FloatingToolTip.createTooltip("floatingToolTip.cannot_add_asset_inside_asset");
            return true;
        }
        return false;
    }

    static async createJsonCopyOfHierarchy(dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets()):Promise<string> {
      let model = Model.getInstance();
      let exporter = new SceneExporter();
      let newScene: PIXI.Container = new PIXI.Container();
      let newAssets: BaseController[] = [];
      let isAnimation = false;
      for (let i = 0; i < dragTargets.length; i++) {
        let target = dragTargets[i];
        let controller: BaseController | undefined = AssetsMap.get(target);
        if (controller instanceof ContainerController) {
          let newController: ContainerController = UIUtils.createNewInstanceFromTemplate(controller, false);//pass in false because we want the transform of every asset
          let view = newController.getView()!;
          view.name = target.name;
          newScene.addChild(view);
          newAssets.push(newController);
          let parent = target.parent;
          if(parent)
          {
            let parentController: ContainerController | undefined = AssetsMap.get(parent) as ContainerController;
            if(parentController)
            {
                if (parentController.type === "animation") {
                    isAnimation = true;
                }
            }
          }
        }
      }

      let clipboard = new ContainerController(
        "copyClipBoard",
        "none",
        "copyClipBoard",
        newScene!);
        let frame = model.currentFrame;
        if(isAnimation){
            //we need to be on frame 0 when we grab the data!!
            if(model.currentFrame == 0)
            {
                isAnimation = false;
            }
            else{
                 model.currentFrame = 0;
                 GlobalEventDispatcher.getInstance().dispatchEvent("REFRESH_FRAME");
            }
        }
        
      return new Promise<string>((resolve) => {
        exporter.init(
          newScene,
          { exportImages: false, exportAtlas: false, sameLocation: false },
          async (result: ExporterResult) => {
            if(isAnimation){
                //go back to the original frame
                model.currentFrame = frame;
                GlobalEventDispatcher.getInstance().dispatchEvent("REFRESH_FRAME");
            }
            let hierarchy_json = result.hierarchy_json;
            for (let i = newAssets.length-1; i >= 0; i--) {
              let controller: BaseController | undefined = AssetsMap.get(newAssets[i].getView()!);
              await UIUtils.deleteAsset(controller as ContainerController, true, false, false);
            }
            AssetsMap.delete(clipboard.getView()!);
            //DebugUtils.log("copyAssetsToClipboard", hierarchy_json);
            
            resolve(hierarchy_json!);
          }
        );
      });
    }

    static async saveScene(exportScene: ExportType, msg: PostMessageType = "saveScene") {
        if (Model.savingInProgress) {
            return;
        }
        //let obj = {};
        let exporter = new SceneExporter();
        let model = Model.getInstance();
        if (model.assetsHolder) {
            // Snapshot current context so we can return after save.
            const savedHierarchy = [...HierarchyManager.getInstance().getHierarchy()];
            const savedFrame = model.currentFrame;

            //this needs to be first!!
            GlobalEventDispatcher.getInstance().dispatchEvent(
                "RESET_TO_FRAME_ZERO"
            );
            await new Promise(resolve => setTimeout(resolve, 10));
            //we need to go back up so all containers will become visible again...
            HierarchyManager.getInstance().backToTop();
            OnionSkin.clear();

            Model.savingInProgress = true;
            SaveMsgWindow.show(exportScene);
            //cancel all mouse events on the stage
            model.stage!.interactive = false;
            model.stage!.interactiveChildren = false;
            await new Promise(resolve => setTimeout(resolve, 10));

            await UIUtils.captureAllAssets();
            await new Promise(resolve => setTimeout(resolve, 10));
            /**/
            exporter.init(
                model.assetsHolder as PIXI.Container,
                exportScene,
                async (result: ExporterResult) => {
                    let res: PostMessageType = "savedScene";
                    if (msg === "saveSceneTest") {
                        res = "savedSceneTest";
                    }
                    else {
                        if (!result.rects["default"]) {
                            result.rects["default"] = {} as any;
                        }
                        result.rects["default"].previewImgBase64 = await AssetHolderController.getScenePreviewImage();
                    }

                    result.scenePath = exportScene.sameLocation ? model.scenePath : "";
                    const dataToSend: MessageData = { message: res, payload: result };
                    model.electron.fromBrowser(dataToSend);
                    model.stage!.interactive = true;
                    model.stage!.interactiveChildren = true;
                    SaveMsgWindow.hide();
                    Model.savingInProgress = false;
                    if (msg === "saveScene") {
                        model.unsavedChanges = false;
                    }
                    // Restore the hierarchy context and frame the user was in.
                    HierarchyManager.getInstance().setHierarchy(savedHierarchy);
                    GlobalEventDispatcher.getInstance().dispatchEvent("DRILL_DOWN");
                    if (savedFrame > 0) {
                        model.currentFrame = savedFrame;
                        GlobalEventDispatcher.getInstance().dispatchEvent("REFRESH_FRAME");
                    }
                }
            );

            //we need to wait a bit before we can export the scene
            //grabHierarchy(model.assetsHolder, obj);
        } else {
            console.error("model.assetsHolder is undefined");
        }
    }
    static async breakSelection() {
        let model = Model.getInstance();
        if (model.isInputFocused()) {
            return;
        }
        await UIUtils.breakSelection();
    }
    static lowerChildIndex(parent: PIXI.Container = HierarchyManager.getInstance().getTop(), dragTargets: PIXI.Container[] =
        SelectionManager.getInstance().getDragTargets()) {
        let model = Model.getInstance();
        if (model.isInputFocused()) {
            return;
        }
        if (dragTargets.length === 1) {
            if (dragTargets[0] && parent) {
                Interactions.moveInTemplate(parent, dragTargets[0], (p, c) => UIUtils.moveChildDown(p, c));
            }
        }
    }
    static raiseChildIndex(parent: PIXI.Container = HierarchyManager.getInstance().getTop(), dragTargets: PIXI.Container[] =
        SelectionManager.getInstance().getDragTargets(), recordUndo: boolean = true) {
        let model = Model.getInstance();
        if (model.isInputFocused()) {
            return;
        }

        if (dragTargets.length === 1) {

            if (dragTargets && parent) {
                Interactions.moveInTemplate(parent, dragTargets[0], (p, c) => UIUtils.moveChildUp(p, c, recordUndo));
            }
        }
    }
    /** Applies a layer move to `child` and to its counterpart in every other instance of the parent's template. */
    static moveInTemplate(parent: PIXI.Container, child: PIXI.Container, move: (parent: PIXI.Container, child: PIXI.Container) => void) {
        let parentController: BaseController | undefined = AssetsMap.get(parent);
        if (!(parentController instanceof ContainerController)) {
            return;
        }
        move(parent, child);
        let affectedContainers: ContainerController[] = TemplatesManager.getAllControllers(parentController.templateName);
        for (let i = 0; i < affectedContainers.length; i++) {
            let container = affectedContainers[i];
            if (container != parentController) {
                let otherChild = container.getView()!.getChildByName(child.name!);
                if (otherChild && otherChild instanceof PIXI.Container) {
                    move(container.getView()!, otherChild);
                }
            }
        }
    }
    static reorderChild(parent: PIXI.Container, child: PIXI.Container, referenceChild: PIXI.Container, insertAfter: boolean, recordUndo: boolean = true) {
        let parentBaseController: BaseController | undefined = AssetsMap.get(parent);
        if (!(parentBaseController instanceof ContainerController)) {
            return;
        }
        UIUtils.reorderChild(parent, child, referenceChild, insertAfter, recordUndo);
        let templateName = parentBaseController.templateName;
        let affectedContainers: ContainerController[] = TemplatesManager.getAllControllers(templateName);
        for (let i = 0; i < affectedContainers.length; i++) {
            let container = affectedContainers[i];
            if (container === parentBaseController) continue;
            const otherView = container.getView();
            if (!otherView) continue;
            const otherChild = otherView.getChildByName(child.name!);
            const otherReference = otherView.getChildByName(referenceChild.name!);
            if (otherChild instanceof PIXI.Container && otherReference instanceof PIXI.Container) {
                UIUtils.reorderChild(otherView, otherChild, otherReference, insertAfter, recordUndo);
            }
        }
    }

    static duplicateTemplate() {
        let model = Model.getInstance();
        if (model.isInputFocused()) {
            return;
        }
        let hierarchy: PIXI.Container[] =
            HierarchyManager.getInstance().getHierarchy();
        let dragTargets: PIXI.Container[] =
            SelectionManager.getInstance().getDragTargets();
        if (dragTargets.length === 1) {
            let base_controller: BaseController | undefined = AssetsMap.get(dragTargets[0]);
            if (base_controller) {
                if (base_controller instanceof ContainerController) {
                    let controller: ContainerController = base_controller as ContainerController;
                    if (controller.getView() && hierarchy.indexOf(controller.getView()!) != -1) {
                        FloatingToolTip.createTooltip("floatingToolTip.cannot_add_asset_inside_itself");
                        return;
                    }
                    GlobalEventDispatcher.getInstance().dispatchEvent("DUPLICATE_TEMPLATE", controller);
                }
            }
        }
    }
    /** Cmd+D — copies the container next to itself under a new template. Returns null if it has no parent. */
    static duplicateAsNewTemplate(controller: ContainerController): ContainerController | null {
        let view = controller.getView();
        if (!view) {
            return null;
        }
        let parent = view.parent;
        if (!parent) {
            return null;
        }

        //we pass in false because we want the properties of the top layer
        let newController: ContainerController = UIUtils.createNewInstanceFromTemplate(
            controller,
            false,
            true,
            parent as PIXI.Container
        );
        setTimeout(() => {
            TemplatesManager.copyAnimations(controller.templateName, newController.templateName);
            //copy to all other containers
            let parent = newController.getView()!.parent;
            if (parent) {
                let parentBaseController: BaseController | undefined = AssetsMap.get(parent);
                if (parentBaseController instanceof ContainerController) {
                    let parentController: ContainerController = parentBaseController;
                    let templateName = parentController.templateName;
                    let affectedContainers: ContainerController[] = TemplatesManager.getAllControllers(templateName);
                    for (let i = 0; i < affectedContainers.length; i++) {
                        let container = affectedContainers[i];
                        if (container != parentController) {
                            UIUtils.createNewInstanceFromTemplate(
                                newController,
                                false,
                                false,
                                container.getView()! as PIXI.Container
                            );
                        }
                    }
                }
            }

            SelectionManager.applyListenersOnlyToSelection();
            PanelsManager.getInstance().render();
        }, 0);
        return newController;
    }

    /** Library "+" — place a new instance of a template in the current context. Returns null if refused. */
    static instantiateTemplate(cont: ContainerController): ContainerController | null {
        const templateView = cont?.getView();
        if (!templateView || templateView.destroyed || AssetsMap.get(templateView) !== cont) {
            return null;
        }

        let topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
        if (SpriteController.containsSprite(topAsset) || ParticleController.containsParticle(topAsset) || SpineController.containsSpine(topAsset)) {
            return null;
        }

        // Check if we're trying to instantiate a template inside itself
        let hierarchy: PIXI.Container[] = HierarchyManager.getInstance().getHierarchy();
        for (let i = 0; i < hierarchy.length; i++) {
            let hierController: BaseController | undefined = AssetsMap.get(hierarchy[i]);
            if (hierController instanceof ContainerController && hierController.templateName && hierController.templateName === cont.templateName) {
                FloatingToolTip.createTooltip("floatingToolTip.cannot_add_asset_inside_itself");
                return null;
            }
        }

        //we want to ignore the top layer because when creating a new instance we
        //only want to copy childrens properties
        let newController: ContainerController = UIUtils.createNewInstanceFromTemplate(cont, true);
        UIUtils.addAssetToAllTemplateInstances(newController, -1);
        SelectionManager.applyListenersOnlyToSelection();
        return newController;
    }

    static selectAll() {
        // The Select All menu accelerator swallows Cmd+A before text fields see it,
        // so do the text select-all ourselves when the user is typing or in the AI chat.
        if (AiChatOverlay.tryHandleSelectAll()) return;
        let model = Model.getInstance();
        if (model.isInputFocused()) {
            const active = document.activeElement;
            if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) active.select();
            return;
        }
        let selectedObjects: PIXI.Container[] = [];
        let topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
        for (let i: number = 0; i < topAsset.children.length; i++) {
            let child = topAsset.children[i];
            //if (child instanceof PIXI.Container) {
            let skip = false;
            if (child instanceof PIXI.Graphics) {
                skip = true;
                if (TextController.isText(child)) {
                    skip = false;
                }
                if (SpriteController.isSprite(child)) {
                    skip = false;
                }
            }
            if (skip) {
                continue;
            }

            selectedObjects.push(child as PIXI.Container);
            //}
        }
        GlobalEventDispatcher.getInstance().dispatchEvent(
            "SELECTED_OBJECTS",
            { objects: selectedObjects, fromClickOnAsset: true }
        );
    }
    static copySelection() {
        let model = Model.getInstance();
        if (model.isInputFocused()) {
            return;
        }
        if (TimelineSelectionManager.selectionModeActive) {
            return;
        }
        model.currentCopiedContainers.splice(0);
        let dragTargets: PIXI.Container[] =
            SelectionManager.getInstance().getDragTargets();
        for (let i = 0; i < dragTargets.length; i++) {
            let target = dragTargets[i];
            let controller: BaseController | undefined =
                AssetsMap.get(target);

            if (controller) {
                model.currentCopiedContainers.push(controller);
            }
        }
        if (model.currentCopiedContainers.length > 0) {
            TimelineSelectionManager.getInstance().clearClipboard();
        }
    }

    static pasteSelection() {
        let model = Model.getInstance();
        if (model.isInputFocused()) {
            return;
        }
        if (TimelineSelectionManager.getInstance().getClipboard().length > 0) {
            return;
        }

        let lastEnt: PIXI.Container = HierarchyManager.getInstance().getTop();
        if (SpriteController.containsSprite(lastEnt) || ParticleController.containsParticle(lastEnt) || SpineController.containsSpine(lastEnt)) {
            FloatingToolTip.createTooltip("floatingToolTip.cannot_add_asset_inside_asset");
            return;
        }

        let hierarchy: PIXI.Container[] = HierarchyManager.getInstance().getHierarchy();
        let copies: BaseController[] = [];

        for (let i = 0; i < model.currentCopiedContainers.length; i++) {
            let controller: BaseController | undefined =
                model.currentCopiedContainers[i];
            if (controller) {
                if (controller.getView() && hierarchy.indexOf(controller.getView()!) != -1) {
                    FloatingToolTip.createTooltip("floatingToolTip.cannot_add_asset_inside_itself");
                    return;
                }
                if (controller instanceof ContainerController) {
                    //we pass in false because we want the properties of the top layer
                    let copyContainer = UIUtils.createNewInstanceFromTemplate(
                        controller as ContainerController,
                        false
                    );

                    copies.push(copyContainer);
                }


            }
        }
        //we need to move them to the left, so everything is centered
        let leftX = Number.MAX_VALUE;
        let leftMostController: BaseController | undefined = undefined;
        for (let i = 0; i < copies.length; i++) {
            let controller: BaseController | undefined = copies[i];
            if (controller && controller.getView()) {
                let x = controller.getView()!.x;
                if (x < leftX) {
                    leftX = x;
                    leftMostController = controller;
                }
            }
        }

        if (leftMostController) {
            let x = leftMostController.getView()!.x;
            let y = leftMostController.getView()!.y;
            let topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
            let localPoint = topAsset.toLocal(
                new PIXI.Point(window.innerWidth / 2, window.innerHeight / 2)
            );
            for (let i = 0; i < copies.length; i++) {
                let newCopy: BaseController | undefined = copies[i];
                if (newCopy && newCopy.getView()) {
                    let view = newCopy.getView()!;
                    let copyX = view.x - (x - localPoint.x);
                    let copyY = view.y - (y - localPoint.y);
                    newCopy.setTransform(copyX, copyY, view.rotation, view.scale.x, view.scale.y, false, false);
                    UIUtils.addAssetToAllTemplateInstances(
                        newCopy as ContainerController, -1
                    );
                    UndoManager.addFunction({
                        type: UndoTaskType.UNDO_PASTE,
                        timestamp: Date.now(),
                        data: {
                            controller: newCopy
                        }
                    });
                }
            }
        }

        setTimeout(() => {
            SelectionManager.applyListenersOnlyToSelection();
            GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        }, 0);
    }

    static async cutSelection(): Promise<void> {
        let model = Model.getInstance();
        if (model.isInputFocused()) {
            return;
        }
        let hierarchy: PIXI.Container[] =
            HierarchyManager.getInstance().getHierarchy();

        model.currentCopiedContainers.splice(0);
        let dragTargets: PIXI.Container[] =
            SelectionManager.getInstance().getDragTargets();
        for (let i = 0; i < dragTargets.length; i++) {
            let target = dragTargets[i];
            let controller: BaseController | undefined =
                AssetsMap.get(target);

            if (controller) {
                if (controller.getView() && hierarchy.indexOf(controller.getView()!) != -1) {
                    FloatingToolTip.createTooltip("floatingToolTip.cannot_add_asset_inside_itself");
                    return;
                }
                //we pass in false because we want the properties of the top layer
                let copy: ContainerController = UIUtils.createNewInstanceFromTemplate(
                    controller as ContainerController,
                    false
                );
                copy.getView()?.removeFromParent();
                await UIUtils.deleteAsset(controller as ContainerController, false);
                model.currentCopiedContainers.push(copy);
                copy.disabled = true;
            }
        }
        SelectionManager.getInstance().clearDragTargets();
    }

    static loadImageOrVideoFiles(filePaths: string[]) {
        let addedContainers: TextureData[] = [];
        for (let i = 0; i < filePaths.length; i++) {
            LoaderUtils.loadImage(filePaths[i], (container: PIXI.Sprite) => {
                addedContainers.push(new TextureData(container, ""));
                if (addedContainers.length === filePaths.length) {
                    SceneExporter.constructTextureAtlas(addedContainers, 1024, 1024);
                    for (let j = 0; j < addedContainers.length; j++) {
                        let imgData: TextureData = addedContainers[j];
                        let bmp: PIXI.Sprite | null = imgData.img;
                        if (bmp && bmp!.parent) {
                            let controller: BaseController | undefined = AssetsMap.get(bmp!.parent);
                            if (controller) {
                                let view = controller.getView()!;
                                controller.setTransform(view.x + imgData.textureRect!.x, view.y + imgData.textureRect!.y, 0, 1, 1, false, false);
                            }
                        }

                    }
                }
            });
        }
    }

    static async loadBitmapFont(data: BitmapFontLocked) {
        let lastEnt: PIXI.Container = HierarchyManager.getInstance().getTop();
        if (SpriteController.containsSprite(lastEnt) || ParticleController.containsParticle(lastEnt) || SpineController.containsSpine(lastEnt)) {
            FloatingToolTip.createTooltip("floatingToolTip.cannot_add_asset_inside_asset");
            return;
        }

        let model = Model.getInstance();
        model.currentFrame = 0;
        let container = new PIXI.Container();

        if (container) {
            lastEnt.addChild(container);
            UIUtils.addController(container);
            await EditorImport.handleBitmapText(data, container);
        }
        let controller: BaseController | undefined = AssetsMap.get(
            container as PIXI.Container
        );
        if (controller) {
            controller.setSelected();
            UIUtils.addAssetToAllTemplateInstances(
                controller as ContainerController, -1
            );
        }
        SelectionManager.applyListenersOnlyToSelection();
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
    }

    static createTextField() {
        let lastEnt: PIXI.Container = HierarchyManager.getInstance().getTop();
        if (SpriteController.containsSprite(lastEnt) || ParticleController.containsParticle(lastEnt) || SpineController.containsSpine(lastEnt)) {
            FloatingToolTip.createTooltip("floatingToolTip.cannot_add_asset_inside_asset");
            return;
        }
        let model = Model.getInstance();
        model.currentFrame = 0;
        let container = new PIXI.Container();

        if (container) {
            lastEnt.addChild(container);
            UIUtils.addController(container);
            let txtController = new TextController();
            let txt: PIXI.Text = txtController.getView() as PIXI.Text;
            container.addChild(txt);
            txt.anchor.set(0.5, 0.5);
            txt.style.align = "center";
            let midPoint = lastEnt.toLocal(
                new PIXI.Point(model.renderer!.width / 2, model.renderer!.height / 2)
            );
            container.position.set(midPoint.x, midPoint.y);
        }
        let controller: BaseController | undefined = AssetsMap.get(
            container as PIXI.Container
        );
        if (controller) {
            controller.setSelected();
            UIUtils.addAssetToAllTemplateInstances(
                controller as ContainerController, -1
            );
        }
        SelectionManager.applyListenersOnlyToSelection();
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
    }

    static createContainer() {
        let lastEnt: PIXI.Container = HierarchyManager.getInstance().getTop();
        if (SpriteController.containsSprite(lastEnt) || ParticleController.containsParticle(lastEnt) || SpineController.containsSpine(lastEnt)) {
            FloatingToolTip.createTooltip("floatingToolTip.cannot_add_asset_inside_asset");
            return;
        }
        let model = Model.getInstance();
        //DebugUtils.log("CREATE_CONTAINER_PRESSED");
        model.currentFrame = 0;
        let container = new PIXI.Container();

        if (container) {
            lastEnt.addChild(container);
            UIUtils.addController(container);
        }

        let controller: BaseController | undefined = AssetsMap.get(
            container as PIXI.Container
        );
        if (controller) {
            controller.setSelected();
            UIUtils.addAssetToAllTemplateInstances(
                controller as ContainerController,
                -1
            );
        }
        SelectionManager.applyListenersOnlyToSelection();
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
    }

    static createParticle() {
        let lastEnt: PIXI.Container = HierarchyManager.getInstance().getTop();
        if (SpriteController.containsSprite(lastEnt) || ParticleController.containsParticle(lastEnt) || SpineController.containsSpine(lastEnt)) {
            FloatingToolTip.createTooltip("floatingToolTip.cannot_add_asset_inside_asset");
            return;
        }
        let container = new PIXI.Container();
        let model = Model.getInstance();
        if (container) {

            model.currentFrame = 0;
            lastEnt.addChild(container);
            UIUtils.addController(container);
            let particleData: ParticleData = {
                name: "emitter_" + Model.getInstanceCount(),
                jsonPath: "",
                pngPaths: ["./assets/btns/btm.png"],
                emitterConfig: ParticleController.getDefaultParticleConfig(),
                type: "particle", // or the appropriate type value
                filters: [] // or the appropriate filters value
            };
            let particleController = new ParticleController(particleData, particleData.pngPaths.map(path => PIXI.Texture.from(path)), particleData.emitterConfig);
            container.addChild(particleController.getView()!);
            let midPoint = lastEnt.toLocal(
                new PIXI.Point(model.renderer!.width / 2, model.renderer!.height / 2)
            );
            container.position.set(midPoint.x, midPoint.y);
        }
        let controller: BaseController | undefined = AssetsMap.get(
            container as PIXI.Container
        );
        if (controller) {
            controller.setSelected();
            UIUtils.addAssetToAllTemplateInstances(
                controller as ContainerController, -1
            );
        }
        SelectionManager.applyListenersOnlyToSelection();
    }
}

