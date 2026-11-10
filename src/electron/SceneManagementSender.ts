import { SceneData } from "../Interfaces";
import { MessageData } from "./PostMessageTypes";

export class SceneManagementSender{
    private static win: Electron.BrowserWindow | null = null;

    public static setWindow(win: Electron.BrowserWindow): void {
        this.win = win;
    }

    public static sendPasteAssetsToClipboard(data: SceneData):void{
        this.win?.webContents.send("data-from-main", { message: "pasteAssetsToClipboard", payload: data } as MessageData);
    }

    /** Like a paste, but the renderer first makes the component's names unique in the scene. */
    public static sendPasteComponent(data: SceneData):void{
        this.win?.webContents.send("data-from-main", { message: "pasteComponent", payload: data } as MessageData);
    }

    public static sendCopyAssetsToClipboard(data: SceneData | null):void{
        this.win?.webContents.send("data-from-main", { message: "copyAssetsToClipboard", payload: data } as MessageData);
    }

    public static sendMultiSelectPivotResets(value: boolean): void {
        this.win?.webContents.send("data-from-main", { message: "multiSelectPivotResets", payload: { val: value } } as MessageData);
    }
}