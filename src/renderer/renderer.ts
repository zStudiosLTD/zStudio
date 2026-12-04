import * as PIXI from "pixi.js";
import { isTextEntryTarget } from "./utils/TextTargets";
import { AssetHolderController } from "./AssetHolderController";
import { BaseController } from "./entities/BaseController";
import { ContainerController } from "./entities/ContainerController";
import { SelectionManager } from "./entities/SelectionManager";
import { GlobalEventDispatcher } from "./GlobalEventDispatcher";
import { GraphicsController } from "./entities/GraphicsController";
import { HierarchyManager } from "./HierarchyManager";
import { MainMsgReceiver } from "./MainMsgReceiver";
import { Model } from "./Model";
import { Panel } from "./panels/Panel";
import { PanelsManager } from "./PanelsManager";
import { UndoManager, UndoTask, UndoTaskType, UndoWrapData } from "./UndoManager";
import { TemplatesManager } from "./utils/TemplatesManager";
import { UIUtils } from "./utils/UIUtils";
import { Updatables } from "./utils/Updatables";
import { LoaderUtils } from "./utils/LoaderUtils";
import { TextController } from "./entities/TextController";
import { SpriteController } from "./entities/SpriteController";
import { Input } from "@pixi/ui";
import TextInput from "./components/text-input";
import { AssetsMap } from "./utils/AssetsMap";
import { OrientationUtils } from "./utils/OrientationUtils";
import { DebugUtils } from "./../DebugUtils";
import { InputHandler } from "./utils/InputHandler";
import { Interactions } from "./Interactions";
import { NextFrameUtil } from "./utils/NextFrameUtil";
import { MessageData } from "../electron/PostMessageTypes";
import { ParticleController } from "./entities/ParticleController";
import { SpineController } from "./entities/SpineController";
import { AnimatedSpriteController } from "./entities/AnimatedSpriteController";
import { FileDragManager } from "./utils/FileDragManager";
import { McpRenderer } from "./McpRenderer";
import { FloatingToolTip } from "./components/FloatingToolTip";
import { ToolTip } from "./components/ToolTip";
import { StyleUtils } from "./utils/StyleUtils";
import { ExportType } from "../Interfaces";
import { Kinematics } from "./utils/Kinematics";

// Tell TypeScript that `window.electron` exists
declare global {
  interface Window {
    electron?: {
      fromBrowser: (data: any) => void;
      onMessage: (callback: (data: any) => void) => void;
      onMcpRequest: (callback: (data: { message: string; payload: any; callId: string }) => void) => void;
      mcpReply: (callId: string, result: any) => void;
    };
  }
}


let nameChangeInProgress = false;
let propertiesChangeInProgress = false;

// Create the canvas and set initial styles
let view: HTMLCanvasElement = document.createElement("canvas");
view.style.position = "fixed";
view.style.padding = "0";
view.style.margin = "0";
view.style.width = "100%";
view.style.height = "100%";
view.style.display = "block";

// Initialize the model
let model = Model.getInstance();
model.view = view;
// window.electron is exposed by the webview preload and is always available;
// setting it here ensures model.electron is ready before any IPC messages arrive,
// so getCreditsBalance isn't silently dropped when authStatusChanged is replayed.
model.electron = window.electron;
// Local AI image models are per-machine (no license); ask for the list once this scene loads.
model.electron?.fromBrowser({ message: "getLocalImageModels" } as MessageData);

window.addEventListener("error", (event: ErrorEvent) => {
  const dataToSend: MessageData = {
    message: "rendererError",
    payload: {
      source: "renderer-error",
      message: event.error?.message ?? event.message,
      stack: event.error?.stack,
      name: event.error?.name,
      filename: event.filename,
      lineno: event.lineno,
      colno: event.colno,
    },
  };
  window.electron?.fromBrowser(dataToSend);
});

window.addEventListener("unhandledrejection", (event: PromiseRejectionEvent) => {
  const reason = event.reason;
  const dataToSend: MessageData = {
    message: "rendererError",
    payload: {
      source: "renderer-unhandledrejection",
      message: reason?.message ?? String(reason),
      stack: reason?.stack,
      name: reason?.name ?? "UnhandledRejection",
    },
  };
  window.electron?.fromBrowser(dataToSend);
});

// Update FPS every frame

let lastTime = 0;
let lastRawTime = 0;
let frameCount = 0;

// Create the renderer
const renderer = PIXI.autoDetectRenderer({
  width: window.innerWidth,
  height: window.innerHeight,
  backgroundColor: StyleUtils.StageColor,
  view: view,
  powerPreference: "high-performance",
});

model.renderer = renderer;
document.body.appendChild(view);

model.stage = new PIXI.Container();
model.stage.name = "stage";
let assetHolderController = AssetHolderController.getInstance();
assetHolderController.init();
model.assetsHolder = assetHolderController.view;
model.assetsHolder!.name = "main";



model.linesHolder = new PIXI.Graphics(); //this is where we draw the overlay graphics
model.linesHolder.name = "linesHolder";
model.stage!.addChild(model.assetsHolder!);
model.stage!.addChild(model.linesHolder!);
assetHolderController.addGridScaling();
new ContainerController(
  model.assetsHolder!.name,
  "none",
  "main",
  model.assetsHolder!);

PanelsManager.getInstance(); //this inits!
TemplatesManager.init();




(globalThis as any).__PIXI_STAGE__ = model.stage;
(globalThis as any).__PIXI_RENDERER__ = renderer;

// Function to resize the canvas
function resize() {
  renderer.resize(window.innerWidth, window.innerHeight);
  view.style.width = `${window.innerWidth}px`;
  view.style.height = `${window.innerHeight}px`;
  assetHolderController.drawGrid();
  PanelsManager.getInstance().resize();
  assetHolderController.addGridScaling();
}

const fpsText = new PIXI.Text("", { fontSize: 12, fill: "white" });
fpsText.position.set(10, 40);
model.stage.addChild(fpsText);

Updatables.addUpdateAble(SelectionManager.getInstance());
Updatables.addUpdateAble(assetHolderController);
Updatables.addUpdateAble(UndoManager);
Updatables.addUpdateAble(GraphicsController);
Updatables.addUpdateAble(Kinematics);



function update() {
  frameCount++;
  const frameDuration = 1000 / Model.targetFPS;
  const now = performance.now();
  const delta = now - lastTime;
  const rawDelta = now - lastRawTime;
  lastRawTime = now;

  if (delta >= frameDuration) {

    const fps = (frameCount / delta) * 1000;
    Model.fps = fps;
    fpsText.text = `FPS: ${fps.toFixed(1)}`;

    frameCount = 0;

    // Only persist panel positions when not actively dragging — avoids 60 IPC disk-writes/sec
    if (Model.panelChangeMade && !model.dragTargetPanel) {
      const dataToSend: MessageData = { message: "panelPositions", payload: PanelsManager.getPanelLayout() };
      model.electron.fromBrowser(dataToSend);
      Model.panelChangeMade = false;
    }

    for (let [key, value] of AssetsMap.getMap()) {
      value.update(delta);
    }
    Updatables.update(delta);
    lastTime = now;
  }

  // PanelsManager runs every rAF frame (not throttled) so panel drag position
  // is always in sync with the latest mouse position before each render.
  PanelsManager.getInstance().update(rawDelta);

  renderer.render(model.stage!);
  requestAnimationFrame(update);
  model.prevMouseDown = model.mouseDown;

}



GlobalEventDispatcher.getInstance().addEventListener(
  "SELECTED_OBJECTS",
  (e) => {
    let objects = (e as any).objects as PIXI.Container[];
    let fromClickOnAsset = (e as any).fromClickOnAsset as boolean;
    AssetHolderController.getInstance().draggingCanvas = false;
    SelectionManager.clearSelection();
    if (fromClickOnAsset) {
      let model = Model.getInstance();
      model.releaseInputFocus();
      model.dragTargetPanel = null;
    }



    let arr: PIXI.Container[] = objects;

    for (let i = 0; i < arr.length; i++) {
      let controller: BaseController | undefined = AssetsMap.get(arr[i]);
      if (controller) {
        SelectionManager.getInstance().addDragTarget(arr[i]);
      }
    }
    PanelsManager.getInstance().select();
  }
);

window.addEventListener("resize", resize);
window.addEventListener("mousemove", (event) => {
  model.mouseX = event.clientX;
  model.mouseY = event.clientY;
  model.mouseOverPanel = isMouseOverPanel(event.clientX, event.clientY);

});

/**
 * PIXI hit-tests a press against each object's stored worldTransform, which is only
 * refreshed when a frame renders. Code that measures bounds between frames (selection
 * drawing, hit areas, Spine toLocal) can leave those matrices stale, so a press could miss
 * the asset under the cursor and land on the root instead. PIXI only fires `click` when
 * press and release hit the same object, so that click was lost: typically the one right
 * after a selection, which broke double-click to drill in. Refresh transforms (the same
 * pass a render does) in the capture phase, before PIXI's own listeners hit-test.
 */
function refreshTransformsForHitTest(): void {
  const stage = model.stage;
  if (!stage) return;
  const cacheParent = stage.enableTempParent();
  stage.updateTransform();
  stage.disableTempParent(cacheParent);
}
// Before PIXI hit-tests the press (window capture runs before PIXI's canvas listener)...
window.addEventListener("pointerdown", refreshTransformsForHitTest, true);
// ...and again after the press handlers ran (bubble phase), so the release hit-tests the
// same object. A pointerup listener can't do this: PIXI registers its own on window first.
window.addEventListener("pointerdown", refreshTransformsForHitTest);

window.addEventListener("mousedown", (event) => {
  model.prevMouseDown = false;
  model.mouseDown = true;
});
window.addEventListener("mouseup", (event) => {
  model.prevMouseDown = true;
  model.mouseDown = false;
});

window.addEventListener("drop", (e) => {
  e.preventDefault();
  let model = Model.getInstance();
  model.mouseX = e.clientX;
  model.mouseY = e.clientY;
  model.mouseOverPanel = isMouseOverPanel(e.clientX, e.clientY);
  if (e.dataTransfer && e.dataTransfer.files.length > 0) {
    FileDragManager.getInstance().passToDragTargets(e.clientX, e.clientY, e.dataTransfer.files);
  }


  if (!model.mouseOverPanel && e.dataTransfer && e.dataTransfer.files.length > 0) {
    let lastEnt: PIXI.Container = HierarchyManager.getInstance().getTop();
    const draggedFiles: string[] = [];
    for (let i = 0; i < e.dataTransfer.files.length; i++) {
      draggedFiles.push(e.dataTransfer.files[i].path);
    }
    if (SpriteController.containsSprite(lastEnt) || ParticleController.containsParticle(lastEnt) || SpineController.containsSpine(lastEnt)) {
      FloatingToolTip.createTooltip("floatingToolTip.cannot_add_asset_inside_asset");
      return;
    }
    const dataToSend: MessageData = { message: "checkDraggedFiles", payload: draggedFiles };
    model.electron.fromBrowser(dataToSend);
  }
});

document.addEventListener("paste", (e) => {
  let model = Model.getInstance();
  if (model.isInputFocused()) {
    return;
  }
  e.preventDefault();

  model.mouseOverPanel = isMouseOverPanel(model.mouseX, model.mouseY);

  if (e.clipboardData && e.clipboardData.files.length > 0) {
    if (!model.mouseOverPanel) {
      let lastEnt: PIXI.Container = HierarchyManager.getInstance().getTop();
      if (SpriteController.containsSprite(lastEnt) || ParticleController.containsParticle(lastEnt) || SpineController.containsSpine(lastEnt)) {
        FloatingToolTip.createTooltip("floatingToolTip.cannot_add_asset_inside_asset");
        return;
      }
      let pastedFiles: string[] = [];
      let loadedCount = 0;
      const fileCount = e.clipboardData.files.length;
      const filesFromDisk: File[] = [];
      const filesFromWeb: File[] = [];
      for (let i = 0; i < fileCount; i++) {
        const file = e.clipboardData.files[i];
        if (file.path.trim() !== "") {
          filesFromDisk.push(file);
        }
        else {
          filesFromWeb.push(file);
        }
        /*
        
        */
      }
      if (filesFromDisk.length > 0) {
        const dataToSend: MessageData = { message: "checkDraggedFiles", payload: filesFromDisk.map(f => f.path) };
        model.electron.fromBrowser(dataToSend);
      }
      if (filesFromWeb.length > 0) {
        for (let webFile of filesFromWeb) {
          const reader = new FileReader();
          reader.onload = () => {
            pastedFiles.push(reader.result as string);
            loadedCount++;
            if (loadedCount === filesFromWeb.length) {
              const dataToSend: MessageData = { message: "savePastedImages", payload: pastedFiles };
              model.electron.fromBrowser(dataToSend);
            }
          };
          reader.readAsDataURL(webFile);
        }
      }
      // Send message to main process to clear the clipboard
      if (fileCount == 0) {
        return;
      }
      const clearClipboardData: MessageData = { message: "clearClipboard" };
      model.electron.fromBrowser(clearClipboardData);
    }
  }

});

/**/
window.addEventListener("dragover", (e) => {
  e.preventDefault();
});

//this is the right click event!!!
document.addEventListener("contextmenu", (event: MouseEvent) => {
  // Text fields (the AI chat, inputs) get the system text menu with spelling suggestions,
  // shown by the main process (TextContextMenu.ts). Every other right-click is the editor's.
  if (isTextEntryTarget(event.target)) return;
  event.preventDefault();

  // Fallback: right click always dismisses a stuck tooltip.
  ToolTip.hoveringOverTarget = null;

  const element = document.elementFromPoint(event.clientX, event.clientY);

  // Check if the element is a PIXI sprite
  if (element === view) {
    SelectionManager.clearSelection();
    let model = Model.getInstance();
    model.releaseInputFocus();
    model.dragTargetPanel = null;
  }
});

function isMouseOverPanel(x: number, y: number): Panel | null {
  let model = Model.getInstance();
  let topPanel = null;
  let topZIndex = -10000;
  for (let [key, value] of model.panelsMap) {

    let panel: Panel = value;
    if (!panel.view.visible) {
      continue;
    }
    let localPoint = panel.view.toLocal(new PIXI.Point(x, y));
    if (
      localPoint.x >= 0 &&
      localPoint.x <= panel.bgW &&
      localPoint.y >= 0 &&
      localPoint.y <= panel.bgH
    ) {
      let panelIndex = getPanelIndex(panel.view);
      if (panelIndex > topZIndex) {
        topZIndex = panelIndex;
        topPanel = panel;
      }
    }
  }

  return topPanel;
}

function getPanelIndex(view: PIXI.Container): number {
  let parent = view.parent;
  if (!parent) {
    return 0;
  }
  let children = parent.children;
  for (let i = 0; i < children.length; i++) {
    if (children[i] === view) {
      return i;
    }
  }
  return 0;
}


document.addEventListener("wheel", (event: WheelEvent) => {
  let x = event.clientX;
  let y = event.clientY;
  let currentPanel: Panel | null = isMouseOverPanel(x, y);
  let zoom: boolean = currentPanel == null;

  if (!zoom) {
    //scroll the panel in the right direction
    currentPanel!.scrollY(-event.deltaY);
    currentPanel!.scrollX(-event.deltaX);
  }
  if (zoom) {
    assetHolderController.zoom(event);
  }
});


update();
resize();
HierarchyManager.getInstance().addAsset(model.assetsHolder!);

window.electron?.onMessage((data) => {
  //DebugUtils.log("Message from webview:", data);
  switch (data?.message) {
    case "active_window":
      model.activeWindow = true;
      break;

    case "inactive_window":
      model.activeWindow = false;
      break;

    case "EXPOSE_ELECTRON":
      model.electron = window.electron;
      // Notify parent renderer that this webview is ready
      window.electron!.fromBrowser({ message: "rendererLoaded" });
      AssetHolderController.getInstance().setResolution(1136, 640);

      /*
        setTimeout(() => {
          
        }, 5000);
        */


      break;

    case "mcp-request":
      McpRenderer.handle(data.toolName, data.payload).then(result => {
        window.electron!.fromBrowser({ message: "mcp-reply", callId: data.callId, result });
      });
      break;

    default:
      MainMsgReceiver.receive(data);
      break;
  }
});

InputHandler.getInstance().addEventListener("copySelection", () => {
  Interactions.copySelection();
});
InputHandler.getInstance().addEventListener("pasteSelection", () => {
  Interactions.pasteSelection();
});
InputHandler.getInstance().addEventListener("cutSelection", () => {
  Interactions.cutSelection();
});
InputHandler.getInstance().addEventListener("undo", () => {
  UndoManager.undo();
});
InputHandler.getInstance().addEventListener("redo", () => {
  UndoManager.redo();
});
InputHandler.getInstance().addEventListener("selectAll", () => {
  Interactions.selectAll();
});
InputHandler.getInstance().addEventListener("duplicateTemplate", () => {
  Interactions.duplicateTemplate();
});
InputHandler.getInstance().addEventListener("raiseChildIndex", () => {
  Interactions.raiseChildIndex();
});
InputHandler.getInstance().addEventListener("lowerChildIndex", () => {
  Interactions.lowerChildIndex();
});
InputHandler.getInstance().addEventListener("breakSelection", () => {
  Interactions.breakSelection();
});
InputHandler.getInstance().addEventListener("saveScene", (exportScene: ExportType) => {
  Interactions.saveScene(exportScene, "saveScene");
});
InputHandler.getInstance().addEventListener("openDevTools", () => {
  window.electron!.fromBrowser({ message: "openDevTools" });
});
InputHandler.getInstance().addEventListener("debugUpgradePopup", () => {
  // Cmd/Ctrl+Shift+U — asks main to replay the real "upgradeRequired" notification
  // for the aiGeneration gate, so the actual production HTML upgrade modal
  // (index.html's #upgrade-modal, with its owned/locked feature marking) shows up —
  // the same surface a real user hits, not the PIXI fallback popup. No-op in packaged builds.
  window.electron!.fromBrowser({ message: "debugTriggerUpgradeModal", payload: { feature: "aiGeneration" } });
});