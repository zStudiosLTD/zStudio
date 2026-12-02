import { userAlert } from "./utils/UserAlerts";
import * as PIXI from "pixi.js";
import { AssetHolderController } from "./AssetHolderController";
import { BaseController } from "./entities/BaseController";
import { ContainerController } from "./entities/ContainerController";
import { SelectionManager } from "./entities/SelectionManager";
import { ExporterResult, SceneExporter } from "./exporter/SceneExporter";
import { GlobalEventDispatcher } from "./GlobalEventDispatcher";
import { HierarchyManager } from "./HierarchyManager";
import { EditorImport } from "./importer/EditorImport";
import { BaseAssetData, BitmapFontLocked, ExportType, InstanceData, SceneData, SpineData } from "../Interfaces";
import { Model } from "./Model";
import { PanelsManager } from "./PanelsManager";
import { TimeLineAsset } from "./TimelineAsset";
import { UndoManager, UndoTaskType, UndoReplaceImageData } from "./UndoManager";
import { TemplatesManager } from "./utils/TemplatesManager";
import { makeStageInstanceNamesUnique, makeTemplatesUnique } from "../shared/ComponentNames";
import { prepareScenePaste } from "../shared/ScenePaste";
import { UIUtils } from "./utils/UIUtils";
import { DebugUtils } from "./../DebugUtils";
import { GraphicsController } from "./entities/GraphicsController";
import { SaveMsgWindow } from "./SaveMsgWindow";
import { LoaderUtils } from "./utils/LoaderUtils";
import { AnimatedSpriteController } from "./entities/AnimatedSpriteController";
import { onAnimationFramesSaved } from "./utils/AnimationToSprite";
import { TextController } from "./entities/TextController";
import { SpriteController } from "./entities/SpriteController";
import { AssetsMap } from "./utils/AssetsMap";
import { ParticleController } from "./entities/ParticleController";
import { SpineController } from "./entities/SpineController";
import { Interactions } from "./Interactions";
import { ToolTip } from "./components/ToolTip";
import { MessageData, PostMessageType } from "../electron/PostMessageTypes";
import { TextureData } from "./exporter/TextureData";
import { Container, Sprite } from "pixi.js";
import { RectanglePacker } from "./exporter/RectanglePacker";
import { FloatingToolTip } from "./components/FloatingToolTip";
import { AiChatOverlay } from "./AiChatOverlay";
import { StyleUtils } from "./utils/StyleUtils";
import { applyStageBackground } from "./utils/StageBackground";

/** Unlock all SpriteControllers (and their parent containers) whose filePath is in `paths`. */
function _unlockReskinPaths(paths: Set<string>): void {
  for (const ctrl of AssetsMap.getMap().values()) {
    if (ctrl instanceof SpriteController && paths.has((ctrl as SpriteController).filePath ?? '')) {
      ctrl.isLocked = false;
      const parentCtrl = AssetsMap.get((ctrl as SpriteController).getView()?.parent as PIXI.Container);
      if (parentCtrl) parentCtrl.isLocked = false;
    }
  }
}

/** Recursively collects filePaths of all img/9slice nodes from a hierarchy. */
function collectImgFilePaths(children: BaseAssetData[], out: string[]): void {
  for (const child of children) {
    if ((child.type === "img" || child.type === "9slice") && (child as any).filePath) {
      out.push((child as any).filePath);
    }
    if ((child as any).children) {
      collectImgFilePaths((child as any).children, out);
    }
  }
}

export class MainMsgReceiver {

  static listeners: Map<PostMessageType, (data: MessageData) => void> = new Map();

  static registerListener(messageType: PostMessageType, callback: (data: MessageData) => void) {
    this.listeners.set(messageType, callback);
  }

  static unregisterListener(messageType: PostMessageType) {
    this.listeners.delete(messageType);
  }

  static async receive(data: MessageData) {
    let model = Model.getInstance();
    let obj = data.payload;

    // Local image models belong to the machine, not to a tab, and the list typically
    // arrives while a new scene is still loading — before its tab is marked active. Accept
    // it regardless, and only touch the panels if they already exist.
    if (data.message === "localImageModels") {
      model.localImageModels = data.payload ?? [];
      if (PanelsManager.instance) {
        PanelsManager.instance.syncAiPanelVisibility();
        PanelsManager.instance.render();
      }
      return;
    }

    if (!model.activeWindow) {
      console.error("model.activeWindow is null");
      return;
    }
    DebugUtils.log("MainMsgReceiver", data);

    if (data.message === "updateAvailable") {
      // Show toast or modal: “Update available. Downloading…”
      const toast = document.createElement("div");
      toast.textContent = "Update available. Downloading…";
      toast.style.position = "fixed";
      toast.style.bottom = "30px";
      toast.style.left = "50%";
      toast.style.transform = "translateX(-50%)";
      toast.style.background = "#333";
      toast.style.color = "#fff";
      toast.style.padding = "12px 24px";
      toast.style.borderRadius = "6px";
      toast.style.fontSize = "16px";
      toast.style.zIndex = "9999";
      document.body.appendChild(toast);

      setTimeout(() => {
        document.body.removeChild(toast);
      }, 5000);

    }

    if (data.message === 'updateDownloaded') {
      const confirmed = confirm("A new version is ready. Restart now?");
      if (confirmed) {
        const dataToSend: MessageData = { message: "restartAndInstallUpdate" };
        model.electron.fromBrowser(dataToSend);
      }
    }


    if (data.message === "pasteAssetsToClipboard" || data.message === "pasteComponent") {
      let topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
      if (SpriteController.containsSprite(topAsset) || ParticleController.containsParticle(topAsset) || SpineController.containsSpine(topAsset)) {
        return;
      }

      let sceneObj: SceneData = obj as SceneData;
      if (data.message === "pasteComponent") {
        makeTemplatesUnique(sceneObj, (template) => TemplatesManager.exists(template));
        makeStageInstanceNamesUnique(sceneObj, (instance) => TemplatesManager.isInstanceNameTaken(topAsset, instance));
      }
      let pasteData = sceneObj;
      if (data.message === "pasteAssetsToClipboard") {
        const duplicateTemplateNames = Object.keys(sceneObj.templates || {}).filter((name) => TemplatesManager.exists(name));
        if (duplicateTemplateNames.length > 0) {
          // An MCP tool can't answer a confirm() (it would jam the scene): paste, and tell the AI.
          if (data.fromMcp) {
            userAlert(`Pasted, keeping the templates that already existed in this scene (not overwritten): ${duplicateTemplateNames.join(", ")}`, "warning");
          } else {
            const confirmed = window.confirm(
              `Templates already exist in the target scene:\n${duplicateTemplateNames.join(", ")}\n\n` +
              "Continue pasting? Existing templates will not be overwritten."
            );
            if (!confirmed) {
              return;
            }
          }

          const existingTemplateControllers = duplicateTemplateNames.map((name) => {
            const controller = TemplatesManager.getAllControllers(name)[0];
            const view = controller?.getView();
            if (!view) {
              throw new Error(`Could not find an instance of duplicate template "${name}"`);
            }
            return view;
          });
          const destinationScene = JSON.parse(
            await Interactions.createJsonCopyOfHierarchy(existingTemplateControllers)
          ) as SceneData;
          pasteData = prepareScenePaste(sceneObj, duplicateTemplateNames, destinationScene);
        }
      }

      let pasted = TemplatesManager.pasteFromSceneData(pasteData, topAsset);
      if (!pasted) {
        return;
      }

      setTimeout(() => {
        //we need all assets to finish loading, including spines read from disk for this to work
        EditorImport.loadCuePoints(pasteData.cuePoints);
        SelectionManager.applyListenersOnlyToSelection();
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
      }, 1000);
    }

    if (data.message === "sceneLoaded") {
      let sceneObj: SceneData = obj as SceneData;
      model.scenePath = sceneObj.scenePath;
      
      // Clear any previous loading state
      (EditorImport as any).loadingTemplates?.clear();
      
      
      if (sceneObj.resolution) {

        let width = sceneObj.resolution.x;
        let height = sceneObj.resolution.y;

        AssetHolderController.getInstance().setResolution(width, height);
      }
      HierarchyManager.getInstance().setHierarchy([model.assetsHolder!]);
      if (sceneObj.stage) {
        for (let i = 0; i < sceneObj.stage.children.length; i++) {
          EditorImport.loadHierarchy(
            sceneObj.stage.children[i],
            sceneObj.templates,
            model.assetsHolder!
          );
        }
      }


      if (sceneObj.fps) {
        Model.targetFPS = sceneObj.fps;
      }
      if (sceneObj.stageColor !== undefined) {
        StyleUtils.StageColor = sceneObj.stageColor;
        applyStageBackground();
      }
      model.exportFormat = sceneObj.exportFormat ?? 'png';
      model.hasValidation = sceneObj.hasValidation ?? false;


      //we are loading images from disk so we need to wait a bit before applying listeners
      //fix this to better logic than dumb timer
      setTimeout(() => {
        EditorImport.loadRagDolls(sceneObj.ragDolls!);
        EditorImport.loadAnimations(sceneObj.animTracks!)
        EditorImport.loadCuePoints(sceneObj.cuePoints);
        let model = Model.getInstance();
        
        // Final validation of entire scene after loading
        console.log("🔍 Performing final scene validation...");

        SelectionManager.applyListenersOnlyToSelection();
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        if (sceneObj.resolution) {
          let width = sceneObj.resolution.x;
          let height = sceneObj.resolution.y;

          AssetHolderController.getInstance().setResolution(width, height);
        }
      }, 1000);
    }

    if (data.message === "loadImageOrVideo") {
      let filePaths: string[] = data.payload;
      if (filePaths.length === 0) {
        return;
      }
      if (filePaths[filePaths.length - 1] === "imageGenerationReady") {
        filePaths.pop();
        let model = Model.getInstance();
        model.imageGenerationInProgress = false;
        model.localImageProgress = "";
        PanelsManager.getInstance().render();
        if (Interactions.blockAddIfLeafAsset()) {
          return;
        }
        const generatedFilePath = filePaths[0];
        Interactions.loadImageOrVideoFiles(filePaths);
        // Auto-trim transparent edges on the generated image once it has loaded.
        if (generatedFilePath) {
          setTimeout(() => {
            UIUtils.trimImage(generatedFilePath, (success: boolean) => {
              if (success) {
                SelectionManager.applyListenersOnlyToSelection();
                GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
                PanelsManager.getInstance().render();
              }
            }, /*silent*/ true);
          }, 500);
        }
        return;
      }
      if (Interactions.blockAddIfLeafAsset()) {
        return;
      }
      Interactions.loadImageOrVideoFiles(filePaths);

    }

    if (data.message === "imageGenerationFailed") {
      let model = Model.getInstance();
      model.imageGenerationInProgress = false;
      model.localImageProgress = "";
      PanelsManager.getInstance().render();
      // Local runs report why they failed (missing file, out of memory…) — surface it.
      if (data.payload?.message) userAlert("Image generation failed:\n" + data.payload.message);
    }

    if (data.message === "localImageProgress") {
      Model.getInstance().localImageProgress = data.payload ?? "";
      PanelsManager.getInstance().render();
    }

    if (data.message === "reskinImageReady") {
      const { originalPath, newPath } = data.payload as { originalPath: string; newPath: string };
      const newTexture = await PIXI.Assets.load(`file://${newPath}`);
      const allControllers = Array.from(AssetsMap.getMap().values());

      // Helper: restore container scale and pivot so the visual size/position is
      // identical to what it was with the original texture.
      const applyScaleAndPivot = (
        sc: SpriteController,
        parent: PIXI.Container,
        targetVisualW: number,
        targetVisualH: number,
        targetWorldPivotX: number,  // pivot contribution in parent space
        targetWorldPivotY: number
      ) => {
        if (!sc.getView() || targetVisualW <= 0 || targetVisualH <= 0) return;
        const curNativeW = sc.getView()!.width;
        const curNativeH = sc.getView()!.height;
        if (curNativeW <= 0 || curNativeH <= 0) return;
        parent.scale.x = targetVisualW / curNativeW;
        parent.scale.y = targetVisualH / curNativeH;
        // Pivot is in local sprite coords; scale it so world contribution stays the same.
        sc.getView()!.pivot.x = targetWorldPivotX / parent.scale.x;
        sc.getView()!.pivot.y = targetWorldPivotY / parent.scale.y;
      };

      for (const ctrl of allControllers) {
        if (ctrl instanceof SpriteController && (ctrl as SpriteController).filePath === originalPath) {
          const sc = ctrl as SpriteController;
          const parent = sc.getView()?.parent as PIXI.Container | undefined;
          if (!parent || !sc.getView()) continue;

          // Capture everything we need to preserve visual appearance.
          const origNativeW = sc.getView()!.width;
          const origNativeH = sc.getView()!.height;
          const oldScaleX = parent.scale.x;
          const oldScaleY = parent.scale.y;
          const oldPivotX = sc.getView()!.pivot.x;
          const oldPivotY = sc.getView()!.pivot.y;
          const oldFilePath = sc.filePath!;
          const oldTexture = sc.texture!;

          // Desired visual size (world units)
          const targetVisualW = origNativeW * oldScaleX;
          const targetVisualH = origNativeH * oldScaleY;
          // Desired pivot contribution in parent space
          const targetWorldPivotX = oldPivotX * oldScaleX;
          const targetWorldPivotY = oldPivotY * oldScaleY;

          // Record undo — all images in one reskin op share the same undo batch.
          const isFirstImage = Model.getInstance().reskinDone === 0;
          UndoManager.addFunction({
            type: UndoTaskType.UNDO_REPLACE_IMAGE,
            timestamp: UndoManager.currTimestamp,
            data: {
              controller: sc,
              oldFilePath,
              oldTexture,
              parent,
              preReskinScaleX: oldScaleX,
              preReskinScaleY: oldScaleY,
              preReskinPivotX: oldPivotX,
              preReskinPivotY: oldPivotY,
            } as UndoReplaceImageData,
          }, /*addToLastQueue=*/ !isFirstImage);

          sc.replaceImage(newPath, newTexture, sc.type, true);
          applyScaleAndPivot(sc, parent, targetVisualW, targetVisualH, targetWorldPivotX, targetWorldPivotY);

          // Auto-trim, then re-apply corrections because trimImage also calls
          // replaceImage internally (which resets pivot/scale).
          setTimeout(() => {
            UIUtils.trimImage(newPath, () => {
              applyScaleAndPivot(sc, parent, targetVisualW, targetVisualH, targetWorldPivotX, targetWorldPivotY);
              // Unlock this controller — its image replacement is fully complete.
              sc.isLocked = false;
              const parentCtrl = AssetsMap.get(parent);
              if (parentCtrl) parentCtrl.isLocked = false;
              SelectionManager.applyListenersOnlyToSelection();
              GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
              PanelsManager.getInstance().render();
            }, /*silent*/ true);
          }, 300);
        }
      }

      const model = Model.getInstance();
      model.reskinDone++;
      PanelsManager.getInstance().render();
    }

    if (data.message === "reskinComplete") {
      const model = Model.getInstance();
      model.reskinInProgress = false;
      model.localImageProgress = "";
      model.reskinDone = 0;
      model.reskinTotal = 0;
      // Safety unlock in case any trim callbacks haven't fired yet.
      _unlockReskinPaths(model.reskinPaths);
      model.reskinPaths.clear();
      PanelsManager.getInstance().render();
    }

    if (data.message === "reskinFailed") {
      const model = Model.getInstance();
      model.reskinInProgress = false;
      model.localImageProgress = "";
      model.reskinDone = 0;
      model.reskinTotal = 0;
      // Unlock all controllers that were locked for this job.
      _unlockReskinPaths(model.reskinPaths);
      model.reskinPaths.clear();
      PanelsManager.getInstance().render();
      console.error("Re-skin failed:", data.payload?.message);
    }

    if (data.message === "aiHierarchyResult") {
      let sceneObj: SceneData = data.payload as SceneData;
      let topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
      if (SpriteController.containsSprite(topAsset) || ParticleController.containsParticle(topAsset) || SpineController.containsSpine(topAsset)) {
        model.aiHierarchyInProgress = false;
        PanelsManager.getInstance().render();
        return;
      }
      TemplatesManager.pasteFromSceneData(sceneObj, topAsset);
      setTimeout(async () => {
        EditorImport.loadCuePoints(sceneObj.cuePoints);
        

        // Trim transparent edges on every AI-generated image.
        const rawPaths: string[] = [];
        if (sceneObj.stage?.children) {
          collectImgFilePaths(sceneObj.stage.children, rawPaths);
        }
        for (const tmpl of Object.values(sceneObj.templates || {})) {
          collectImgFilePaths(tmpl.children, rawPaths);
        }
        const uniquePaths = [...new Set(rawPaths)];
        for (const fp of uniquePaths) {
          await new Promise<void>((resolve) => {
            UIUtils.trimImage(fp, () => resolve(), /*silent*/ true);
          });
          const allControllers = Array.from(AssetsMap.getMap().values());
          for (const ctrl of allControllers) {
            if (ctrl instanceof SpriteController) {
              const sc = ctrl as SpriteController;
              if (sc.filePath === fp) {
                let parent = sc.getView()!.parent;
                let parentController: BaseController | undefined = parent ? AssetsMap.get(parent) : undefined;
                parentController!.setNewPivot(new PIXI.Point(parentController!.getView()!.width / 2, parentController!.getView()!.height / 2), true);
              }
            }
          }
        }



        model.aiHierarchyInProgress = false;
        SelectionManager.applyListenersOnlyToSelection();
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        PanelsManager.getInstance().render();
      }, 1000);
    }

    if (data.message === "aiHierarchyFailed") {
      let model = Model.getInstance();
      model.aiHierarchyInProgress = false;
      PanelsManager.getInstance().render();
    }

    if (data.message === "loadSpine") {
      if (Interactions.blockAddIfLeafAsset()) {
        return;
      }
      LoaderUtils.loadSpine(data.payload as SpineData, UIUtils.onSpineLoaded);
    }

    if (data.message === "loadBitmapFont") {
      if (Interactions.blockAddIfLeafAsset()) {
        return;
      }
      Interactions.loadBitmapFont(data.payload as BitmapFontLocked);

    }

    if (data.message === "loadParticle") {
      if (Interactions.blockAddIfLeafAsset()) {
        return;
      }
      LoaderUtils.loadParticle(data.payload);
    }

    if (data.message === "imageImported") {
      // The File > Import Image menu reaches loadImage directly, bypassing the drop-time
      // check in renderer.ts, so it needs the same leaf-asset guard as every other import.
      if (Interactions.blockAddIfLeafAsset()) {
        return;
      }
      LoaderUtils.loadImage(data.payload);
    }

    if (data.message === "importAnimatedSprite") {
      if (Interactions.blockAddIfLeafAsset()) {
        return;
      }
      LoaderUtils.loadAnimatedSprite(data.payload as string[]);
    }

    if (data.message === "animationFramesSaved") {
      onAnimationFramesSaved(data.payload);
    }

    if (data.message === "reloadAllImages") {
      LoaderUtils.reloadAllImages();
    }

    if (data.message === "animatedSpriteFramesSelected") {
      const { filePaths, mode } = data.payload as { filePaths: string[]; mode: string };
      const targets = SelectionManager.getInstance().getDragTargets();
      const container = targets.length > 0 ? targets[0] : HierarchyManager.getInstance().getTop();
      if (container) {
        let asc = AnimatedSpriteController.getFromContainer(container);
        if (!asc) {
          const ctrl = AssetsMap.get(container);
          if (ctrl instanceof AnimatedSpriteController) asc = ctrl;
        }
        if (asc) {
          (async () => {
            const sorted = [...filePaths].sort();
            const textures: any[] = [];
            for (const fp of sorted) {
              try { textures.push(await PIXI.Assets.load(fp)); } catch { /* skip */ }
            }
            if (textures.length === 0) return;
            if (mode === "replace") {
              asc.replaceFrames(textures, sorted);
            } else {
              asc.addFrames(textures, sorted);
            }
            GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
            GlobalEventDispatcher.getInstance().dispatchEvent("SELECTION_CHANGED");
          })();
        }
      }
    }

    if (data.message === "validationFileGenerated" || data.message === "validationFileAttached") {
      const { success, errorCode } = data.payload as { success: boolean, errorCode?: string };
      model.hasValidation = success;
      if (!success && errorCode) {
        FloatingToolTip.createTooltip("floatingToolTip." + errorCode);
      }
      PanelsManager.getInstance().render();
    }

    if (data.message === "customResolution") {
      PanelsManager.getInstance().displayCutomResolutionPanel();
    }
    if (data.message === "displayImportInstructions") {
      PanelsManager.getInstance().displayImportInstructions();
    }
    if (data.message === "displayHotKeys") {
      PanelsManager.getInstance().displayHotKeys();
    }
    if (data.message === "setVersion") {
      let version = data.payload;
      model.version = version;

    }

     if (data.message === "helpContent") {
        let helpContent = data.payload;
        Model.setHelpContent(helpContent);
        PanelsManager.getInstance().createImportInstructionsPanel();
      }

    if (data.message === "authStatusChanged") {
      model.loggedIn = data.payload?.loggedIn ?? false;
      if (data.payload?.user) {
        model.userEmail = data.payload.user.email ?? "";
        // Fetch the live balance from /credits/balance.
        model.electron?.fromBrowser({ message: "getCreditsBalance" });
        model.electron?.fromBrowser({ message: "getCreditPacks" });
        model.electron?.fromBrowser({ message: "getAiPrices" });
      } else if (data.payload?.loggedIn) {
        // loggedIn but no user object yet (e.g. startup local-token check) —
        // ask main for the balance so the AI panel shows the real number.
        model.electron?.fromBrowser({ message: "getCreditsBalance" });
        model.electron?.fromBrowser({ message: "getCreditPacks" });
        model.electron?.fromBrowser({ message: "getAiPrices" });
      }
      if (!data.payload?.loggedIn) {
        model.userEmail = "";
        model.creditBalance = 0;
      }
      PanelsManager.getInstance().render();
    }
    if (data.message === "creditsBalance") {
      const incoming = data.payload?.balance ?? data.payload;
      if (incoming !== null && incoming !== undefined) {
        model.creditBalance = incoming;
      }
      AiChatOverlay.getInstance().updateCredits(model.creditBalance);
      PanelsManager.getInstance().render();
    }
    if (data.message === "aiPricesLoaded") {
      model.aiPrices = data.payload ?? null;
      AiChatOverlay.getInstance().updatePrices();
      PanelsManager.getInstance().render();
    }
    if (data.message === "creditPacksLoaded") {
      model.creditPacks = data.payload ?? [];
      PanelsManager.getInstance().render();
    }
    if (data.message === "insufficientCredits") {
      AiChatOverlay.getInstance().onInsufficientCredits(data.payload);
      model.imageGenerationInProgress = false;
      model.reskinInProgress = false;
      model.reskinDone = 0;
      model.reskinTotal = 0;
      _unlockReskinPaths(model.reskinPaths);
      model.reskinPaths.clear();
      model.insufficientCredits = true;
      PanelsManager.getInstance().render();
    }
    if (data.message === "contextParams") {
      let fonts = data.payload.fonts;
      model.systemFonts = fonts;
      model.serverConfig = data.payload.config;
    }
    if (data.message === "defaultFont") {
      let defaultFontData = data.payload;
      for (let key in defaultFontData) {
        (Model.defaultFontStyle as any)[key] = defaultFontData[key];
      }
    }
    if (data.message === "rotateScreen") {
      AssetHolderController.getInstance().rotateScreen();
    }
    if (data.message === "setResolution") {
      let width = data.payload.width;
      let height = data.payload.height;
      AssetHolderController.getInstance().setResolution(width, height);
    }
    if (data.message === "undo") {
      UndoManager.undo();
    }
    if (data.message === "redo") {
      UndoManager.redo();
    }
    if (data.message === "raiseChildIndex") {
      Interactions.raiseChildIndex();
    }
    if (data.message === "lowerChildIndex") {
      Interactions.lowerChildIndex();
    }
    if (data.message === "copySelection") {
      Interactions.copySelection();
    }
    if (data.message === "showAssetGuides") {
      model.showAssetGuides = data.payload.val;
    }
    if (data.message === "wrapSelection") {
      let dragTargets: PIXI.Container[] =
        SelectionManager.getInstance().getDragTargets();
      if (dragTargets[0]) {
        GlobalEventDispatcher.getInstance().dispatchEvent("WRAP_CONTAINER");
      }
    }
    if (data.message === "breakSelection") {
      Interactions.breakSelection();
    }
    if (data.message === "multiSelectPivotResets") {
      let model = Model.getInstance();
      model.multiSelectPivotResets = data.payload.val;
      GlobalEventDispatcher.getInstance().dispatchEvent("TOGGLE_MUTI_SELECT_PIVOT_RESET");

    }
    if (data.message === "deleteSelection") {
      if (model.isInputFocused()) {
        return;
      }
      UIUtils.deleteDragTargets();
    }
   
    if (data.message === "hotkeysContent") {
      let hotkeysContent = data.payload;
      Model.setHotkeysContent(hotkeysContent);
      PanelsManager.getInstance().createHotKeysPanel();
    }
    if (data.message === "createParticle") {
      Interactions.createParticle();
    }
    if (data.message === "createText") {
      Interactions.createTextField();
    }
    if (data.message === "createContainer") {
      Interactions.createContainer();
    }
    if (data.message === "cutSelection") {
      Interactions.cutSelection();
    }
    if (data.message === "duplicateTemplate") {
      Interactions.duplicateTemplate();
    }
    if (data.message === "pasteSelection") {
      Interactions.pasteSelection();
    }

    if (data.message === "releaseVersion") {
      model.isReleaseVersion = data.payload;
      if (data.payload) {
        DebugUtils.LOG = false;
        DebugUtils.WARN = false;
      }
    }

    if (data.message === "showPanel") {
      let panelName = data.payload;
      let panel = model.nameToPanelMap.get(panelName);
      if (panel) {
        panel.show();
      }
    }

    if (data.message === "panelPositionsLoaded") {
      let panels = data.payload;
        for (let i = 0; i < panels.length; i++) {
          let panel = panels[i];
          let p = model.nameToPanelMap.get(panel.name);
          //DebugUtils.log("positioning panel", panel.name, panel.x, panel.y, panel.width, panel.height);
          if (p) {
            //DebugUtils.log("found panel", panel.name);
            // topBar sits at view.y - 20, so minimum view.y must be >= 40
            // to keep the drag handle visible and within the window
            if(panel.y < 40){
              panel.y = 40;
            }
            p.view.x = panel.x;
            p.view.y = panel.y;

            
            p.view.visible = true;
            if (panel.name === "About") {
              p.view.visible = false;
            }
            if (panel.visible === undefined) {
              panel.visible = true;
            }
            else {
              p.view.visible = panel.visible;
            }

            // Saved visible:false can't mean "closed" for AI: a panel hidden only because the
            // user lacked access saves the same value. closedByUser is the user's choice.
            p.closedByUser = panel.closedByUser === true;
            if(panel.name === "AI"){
              PanelsManager.getInstance().syncAiPanelVisibility();
            }
            // A panel closed earlier left panelsMap; without update() it can't be dragged.
            if(p.view.visible){
              p.addToPanelsMap();
            }


            p.setBGSize(panel.width, panel.height);
          } else {
            console.error("panel not found", panel.name);
          }
        }
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
    }

    if (data.message === "selectAll") {
      Interactions.selectAll();
    }

    if (data.message === "copyAssetsToClipboard") {
      Interactions.copySelection();//also do regular copy
      let hierarchy_json = await Interactions.createJsonCopyOfHierarchy();
      const dataToSend: MessageData = { message: "copyAssetComplete", payload: hierarchy_json };
      model.electron.fromBrowser(dataToSend);
    }
    if (data.message === "sceneSaved") {
      let fullPath = data.payload.fullPath;
      model.scenePath = fullPath;
    }

    if (data.message === "saveScene" || data.message === "saveSceneTest") {

      let exportScene: ExportType = data.payload;
      Interactions.saveScene(exportScene, data.message);


    }

    if (data.message === "showGuides") {
      GraphicsController.showGuides();
    }
    if (data.message === "hideGuides") {
      GraphicsController.hideGuides();
    }
    if (data.message === "addHorizontalGuide") {
      GraphicsController.addHorizontalGiude();
    }
    if (data.message === "addVerticalGuide") {
      GraphicsController.addVerticalGiude();
    }
    if (data.message === "clearGuides") {
      GraphicsController.clearGuides();
    }

    if (data.message === "proFeatures") {
      Model.proFeatures = data.payload;
    }

    if (data.message === "licenseFeatures") {
      const features = data.payload;
      model.licenseFeatures = features;
      // Apply AI panel visibility
      PanelsManager.getInstance().syncAiPanelVisibility();
      PanelsManager.getInstance().render();
    }

    if (data.message === "upgradeRequired") {
      // The only thing that needs an account is cloud AI, and only when signed out.
      const msg = "Cloud AI chat and image generation run on zStudio's servers and are paid for with credits.\n\n"
        + "Sign in, or create a free account, to use them. The editor, Connect AI (MCP) and local image models work without an account.\n\n"
        + "Click 'Proceed' to sign in.";
      PanelsManager.getInstance().showPopupMessage("Sign in to use cloud AI", msg, () => {
        const openMsg: MessageData = { message: "openAuthWindow" };
        model.electron?.fromBrowser(openMsg);
      }, () => {});
    }
    // ── In-app AI chat messages ───────────────────────────────────────────────
    if (data.message === "chatToken") {
      AiChatOverlay.getInstance().appendToken(data.payload as string);
    }
    if (data.message === "chatToolCall") {
      AiChatOverlay.getInstance().appendToolCall((data.payload as { name: string }).name);
    }
    if (data.message === "chatToolProgress") {
      const p = data.payload as { name: string; message: string };
      AiChatOverlay.getInstance().onToolProgress(p.name, p.message);
    }
    if (data.message === "chatDone") {
      AiChatOverlay.getInstance().onDone();
    }
    if (data.message === "chatError") {
      AiChatOverlay.getInstance().onError(data.payload as string);
    }
    if (data.message === "chatAttachRejected") {
      AiChatOverlay.getInstance().onAttachRejected(data.payload as string);
    }
    if (data.message === "chatFileAttached") {
      AiChatOverlay.getInstance().onFileAttached((data.payload as { attachments: any[] }).attachments);
    }
    if (data.message === "toggleAiChat") {
      AiChatOverlay.getInstance().toggle();
    }

    let listener = this.listeners.get(data.message);
    if (listener) {
      listener(data);
    }
  }


}