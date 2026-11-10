import { BrowserWindow } from "electron";
import { FileUtils } from "./FileUtils";
import { SceneData } from "../Interfaces";

/** Built-in components under assets/zStudioComponents (Components menu / MCP create_component). */
export const COMPONENT_KINDS = ["simpleButton", "complexButton", "toggle", "slider", "scroll"] as const;
export type ComponentKind = typeof COMPONENT_KINDS[number];

export class Components {
  /** Loads a built-in component's placements.json. The renderer makes its names unique when pasting. */
  static load(kind: ComponentKind, win: BrowserWindow): SceneData | null {
    return Components.loadFile(FileUtils.getAssetPath("zStudioComponents", kind, "placements.json"), win);
  }

  /** The same, for any scene file on disk (the user's own components). */
  static loadFile(filePath: string, win: BrowserWindow): SceneData | null {
    let result: SceneData | null = null;
    // loadScene calls back synchronously (and shows its own error dialog on failure)
    FileUtils.loadScene(filePath, win, (data: SceneData) => {
      result = data;
    });
    return result;
  }
}
