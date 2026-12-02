import { BrowserWindow } from "electron";
import { pathToFileURL } from "url";
import { LicenseFeaturesManager } from "./LicenseFeaturesManager";
const fs = require("fs");

export class MainWatermark {
    private static win: BrowserWindow | null = null;

    static setWindow(win: BrowserWindow): void {
        this.win = win;
    }

    static shouldWatermark(): boolean {
        return LicenseFeaturesManager.hasFeature("watermarkExport");
    }

    static async applyWatermarkToPng(filePath: string): Promise<void> {
        if (!this.win || this.win.isDestroyed()) return;
        const fileUrl = pathToFileURL(filePath).href;
        const js = `
            (function() {
                return new Promise(function(resolve, reject) {
                    var img = new Image();
                    img.onload = function() {
                        var canvas = document.createElement('canvas');
                        canvas.width = img.naturalWidth;
                        canvas.height = img.naturalHeight;
                        var ctx = canvas.getContext('2d');
                        ctx.drawImage(img, 0, 0);
                        var fontSize = Math.max(14, Math.min(canvas.width, canvas.height) * 0.04);
                        ctx.save();
                        ctx.globalAlpha = 0.5;
                        ctx.fillStyle = 'white';
                        ctx.font = 'bold ' + fontSize + 'px Arial';
                        var text = 'zStudio';
                        var colSpacing = ctx.measureText(text).width + fontSize * 0.8;
                        var rowSpacing = fontSize * 2.2;
                        for (var y = rowSpacing; y < canvas.height + rowSpacing; y += rowSpacing) {
                            for (var x = 0; x < canvas.width + colSpacing; x += colSpacing) {
                                ctx.fillText(text, x, y);
                            }
                        }
                        ctx.restore();
                        resolve(canvas.toDataURL('image/png'));
                    };
                    img.onerror = function(e) { reject(String(e)); };
                    img.src = ${JSON.stringify(fileUrl)};
                });
            })()
        `;
        try {
            const dataUrl: string = await this.win.webContents.executeJavaScript(js);
            const base64 = dataUrl.replace(/^data:image\/png;base64,/, "");
            fs.writeFileSync(filePath, Buffer.from(base64, "base64"));
        } catch (err) {
            console.error("[MainWatermark] Failed to watermark PNG:", filePath, err);
        }
    }
}
