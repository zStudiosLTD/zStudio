// Files dropped or pasted onto the stage (the window-level handlers registered in
// renderer.ts). Kept in their own module so they can be unit tested without loading
// the whole renderer.
//
// Dropped/pasted files are sent to the main process as absolute paths
// ("checkDraggedFiles"), which decides what each one is: an image or video, or a
// directory holding a particle, bitmap font, Spine, Photoshop export or animated sprite.
import * as PIXI from "pixi.js";
import { Model } from "./Model";
import { Panel } from "./panels/Panel";
import { HierarchyManager } from "./HierarchyManager";
import { SpriteController } from "./entities/SpriteController";
import { ParticleController } from "./entities/ParticleController";
import { SpineController } from "./entities/SpineController";
import { FloatingToolTip } from "./components/FloatingToolTip";
import { FileDragManager } from "./utils/FileDragManager";
import { MessageData } from "../electron/PostMessageTypes";
import { pathOf } from "./utils/FilePaths";

export type PanelHitTest = (x: number, y: number) => Panel | null;

export function handleStageDrop(e: DragEvent, isMouseOverPanel: PanelHitTest): void {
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
      draggedFiles.push(pathOf(e.dataTransfer.files[i]));
    }
    if (SpriteController.containsSprite(lastEnt) || ParticleController.containsParticle(lastEnt) || SpineController.containsSpine(lastEnt)) {
      FloatingToolTip.createTooltip("floatingToolTip.cannot_add_asset_inside_asset");
      return;
    }
    const dataToSend: MessageData = { message: "checkDraggedFiles", payload: draggedFiles };
    model.electron.fromBrowser(dataToSend);
  }
}

export function handleStagePaste(e: ClipboardEvent, isMouseOverPanel: PanelHitTest): void {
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
        if (pathOf(file).trim() !== "") {
          filesFromDisk.push(file);
        }
        else {
          filesFromWeb.push(file);
        }
      }
      if (filesFromDisk.length > 0) {
        const dataToSend: MessageData = { message: "checkDraggedFiles", payload: filesFromDisk.map(f => pathOf(f)) };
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
}
