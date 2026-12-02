import { BrowserWindow } from "electron";
import { DebugUtils } from "../DebugUtils";

const { app } = require('electron');
const path = require('path');

export class PopupWindow {
  public static popup: any | null = null;

  static openPopup(w: number, h: number, parentWin?: BrowserWindow | null) {
    const windowOptions: any = {
      width: w,
      height: h,
      modal: false,
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        devTools: true,
        sandbox: false,
      },
    };
    //keeps the test window above the main window and on the same display, instead of
    //stranded on whatever monitor last had OS focus (an issue on multi-monitor setups)
    if (parentWin && !parentWin.isDestroyed()) {
      windowOptions.parent = parentWin;
      const bounds = parentWin.getBounds();
      windowOptions.x = Math.round(bounds.x + (bounds.width - w) / 2);
      windowOptions.y = Math.round(bounds.y + (bounds.height - h) / 2);
    }
    this.popup = new BrowserWindow(windowOptions);

    const documentsPath = app.getPath("documents");
    const zStudioPath = path.join(documentsPath, "zStudioTest");
    const popupHtmlPath = path.join(__dirname, "popup.html");

    DebugUtils.log("PopupWindow.openPopup", popupHtmlPath);
    // Use loadURL to pass query parameters
    const urlWithParams = `file://${popupHtmlPath}?path=${encodeURIComponent(zStudioPath + "/")}`;
    this.popup.loadURL(urlWithParams);

    //this.popup.webContents.openDevTools();

    this.popup.setMenu(null);

    this.popup.once("ready-to-show", () => {
      this.popup.show();
    });

    this.popup.on("closed", () => {
      this.popup = null;
    });
  }
}
