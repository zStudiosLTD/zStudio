import { EventDispatcher } from "../EventDispatcher";
import { ExportType } from "../../Interfaces";
import { Model } from "../Model";

export class InputHandler extends EventDispatcher {
  private static instance: InputHandler;
  private keyListeners: any = {};

  constructor() {
    super();

    /**/
    window.addEventListener("keydown", async (event: KeyboardEvent) => {
      let str: string = event.key;

      if (event.ctrlKey || event.metaKey) {
        let message: string | null = null;
        switch (event.key.toLowerCase()) {
          case "c": this.dispatchEvent("copySelection"); break;
          case "v": this.dispatchEvent("pasteSelection"); break;
          case "x": this.dispatchEvent("cutSelection"); break;
          case "z": if (event.shiftKey) { this.dispatchEvent("redo"); } else { this.dispatchEvent("undo"); } break;
          case "y": this.dispatchEvent("redo"); break;
          case "a": this.dispatchEvent("selectAll"); break;
          case "d": this.dispatchEvent("duplicateTemplate"); break;
          case "]": this.dispatchEvent("raiseChildIndex"); break;
          case "[": this.dispatchEvent("lowerChildIndex"); break;
          case "b": this.dispatchEvent("breakSelection"); break;
          case "t": this.dispatchEvent("openDevTools"); break;
          case "s": this.dispatchEvent("saveScene", { exportImages: true, exportAtlas: false, sameLocation: true } as ExportType); break;
          //case "u": if (event.shiftKey) this.dispatchEvent("debugUpgradePopup"); break;
          // add the rest...
        }
        if (message) {
          event.preventDefault(); // prevent default browser behavior
        }
      }
      //DebugUtils.log("keydown", str);
      Model.keysPressed[str] = true;
      this.dispatchEvent("keyDown", str);
    });

    window.addEventListener("keyup", (event) => {
      let str: string = event.key;
      Model.keysPressed[str] = false;
      this.dispatchEvent("keyup", str);
      if (this.keyListeners[str]) {
        this.keyListeners[str].forEach((callback: (key: string) => void) => {
          callback(str);
        });
      }

      if (event.code === "MetaLeft" || event.code === "MetaRight") {
        Model.keysPressed = {};
      }
    });


    window.addEventListener("blur", () => {
      //DebugUtils.log("Window lost focus, resetting keys...");
      Model.keysPressed = {}; // Clear all pressed keys
    });
  }

  regiterForKeyUp(
    key: string,
    callback: (key: string) => void
  ): void {
    if (!this.keyListeners[key]) {
      this.keyListeners[key] = [];
    }
    this.keyListeners[key].push(callback);
  }

  unregisterForKeyUp(
    key: string,
    callback: (key: string) => void
  ): void {
    if (this.keyListeners[key]) {
      const index = this.keyListeners[key].indexOf(callback);
      if (index > -1) {
        this.keyListeners[key].splice(index, 1);
      }
    }
  }

  public static getInstance(): InputHandler {
    if (!InputHandler.instance) {
      InputHandler.instance = new InputHandler();
    }
    return InputHandler.instance;
  }
}
