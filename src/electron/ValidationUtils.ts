import { BrowserWindow, ipcMain } from "electron";
import { BaseAssetData, InstanceData, SceneData, SpineData, ValidationNode } from "../Interfaces";

export class ValidationUtils {

    /** Objects removed from / added to the scene between two saves. */
    static findSceneChanges(oldFileJson: SceneData, newFileJson: SceneData): { removed: string[]; added: string[] } {
        let oldFile_stageChildren = oldFileJson.stage?.children || [];
        let newFile_stageChildren = newFileJson.stage?.children || [];

        let removed: string[] = [];
        this.findMissingObjectsInNewScene(oldFile_stageChildren, newFile_stageChildren, oldFileJson, newFileJson, removed);
        let added: string[] = [];
        this.findMissingObjectsInNewScene(newFile_stageChildren, oldFile_stageChildren, newFileJson, oldFileJson, added);
        return { removed, added };
    }

    static async validateScene(oldFileJson: SceneData, newFileJson: SceneData, parentWin?: BrowserWindow | null): Promise<boolean> {
        try {
            const { removed: missingInNewScene, added: additionsToNewScene } = this.findSceneChanges(oldFileJson, newFileJson);

            if (missingInNewScene.length > 0 || additionsToNewScene.length > 0) {
                let total: string = "";
                if (missingInNewScene.length) {
                    total += "Objects missing in new scene:\n";
                    for (const item of missingInNewScene) total += "  • " + item + "\n";
                    total += "\n";
                }
                if (additionsToNewScene.length) {
                    total += "New objects added in new scene:\n";
                    for (const item of additionsToNewScene) total += "  • " + item + "\n";
                }

                return await ValidationUtils.withParentOutOfFullscreen(parentWin, () => ValidationUtils.showChangesDialog(total, parentWin));
            }
            return true;
        } catch (e) {
            return true;
        }
    }

    //On macOS, attaching a child window (parent: parentWin) to a window that's in native
    //fullscreen forces Cocoa to kick the parent out of fullscreen as an uncontrolled side
    //effect of creating the child — that's the "exiting fullscreen" flash the user sees.
    //Nothing then puts it back afterward, so it's left sitting on the black desktop/Space
    //instead of the app. Fix: drive the transition ourselves — explicitly leave fullscreen
    //*before* creating the dialog (so Cocoa doesn't do it for us mid-creation), run the
    //dialog, then explicitly re-enter fullscreen once it closes.
    private static waitForFullscreenEvent(win: BrowserWindow, event: "enter-full-screen" | "leave-full-screen", timeoutMs = 1500): Promise<void> {
        return new Promise((resolve) => {
            let done = false;
            const finish = () => {
                if (done) return;
                done = true;
                (win as any).removeListener(event, finish);
                resolve();
            };
            (win as any).once(event, finish);
            setTimeout(finish, timeoutMs);
        });
    }

    private static async withParentOutOfFullscreen<T>(parentWin: BrowserWindow | null | undefined, fn: () => Promise<T>): Promise<T> {
        const wasFullScreen = !!parentWin && !parentWin.isDestroyed() && parentWin.isFullScreen();
        if (wasFullScreen && parentWin) {
            parentWin.setFullScreen(false);
            await ValidationUtils.waitForFullscreenEvent(parentWin, "leave-full-screen");
        }
        try {
            return await fn();
        } finally {
            if (parentWin && !parentWin.isDestroyed()) {
                if (wasFullScreen) parentWin.setFullScreen(true);
                parentWin.focus();
            }
        }
    }

    //positions a popup window centered over parentWin (falls back to Electron defaults when absent),
    //so it always appears above the main window instead of stranded on whatever display last had focus
    private static popupOptions(width: number, height: number, parentWin?: BrowserWindow | null): { parent?: BrowserWindow, x?: number, y?: number } {
        if (!parentWin || parentWin.isDestroyed()) {
            return {};
        }
        const bounds = parentWin.getBounds();
        return {
            parent: parentWin,
            x: Math.round(bounds.x + (bounds.width - width) / 2),
            y: Math.round(bounds.y + (bounds.height - height) / 2),
        };
    }

    private static showChangesDialog(total: string, parentWin?: BrowserWindow | null): Promise<boolean> {
        return new Promise((resolve) => {
            const channel = `validation-result-${Date.now()}-${Math.random()}`;

            const width = 620;
            const height = 500;
            const win = new BrowserWindow({
                width,
                height,
                resizable: true,
                minimizable: false,
                maximizable: false,
                title: "Operation Summary",
                webPreferences: {
                    nodeIntegration: true,
                    contextIsolation: false,
                },
                ...ValidationUtils.popupOptions(width, height, parentWin),
            });

            win.setMenu(null);

            let settled = false;
            const settle = (value: boolean) => {
                if (settled) return;
                settled = true;
                ipcMain.removeAllListeners(channel);
                if (!win.isDestroyed()) win.close();
                resolve(value);
            };

            ipcMain.once(channel, (_event, result: boolean) => settle(result));
            win.on("closed", () => settle(false));

            const escaped = total
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;");

            const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif;
    background: #2b2b2b; color: #e0e0e0;
    display: flex; flex-direction: column;
    height: 100vh; padding: 16px; gap: 12px;
  }
  h2 { font-size: 15px; font-weight: 600; flex-shrink: 0; }
  .scroll {
    flex: 1; overflow-y: auto;
    background: #1a1a1a; border: 1px solid #444; border-radius: 4px;
    padding: 10px 12px;
    font-family: 'Menlo', 'Consolas', monospace; font-size: 12px; line-height: 1.7;
    white-space: pre-wrap; word-break: break-all;
  }
  .scroll::-webkit-scrollbar { width: 8px; }
  .scroll::-webkit-scrollbar-track { background: #1a1a1a; }
  .scroll::-webkit-scrollbar-thumb { background: #555; border-radius: 4px; }
  .buttons { display: flex; justify-content: flex-end; gap: 8px; flex-shrink: 0; }
  button {
    padding: 7px 22px; border-radius: 5px; border: none;
    font-size: 13px; cursor: pointer; font-family: inherit;
  }
  .cancel  { background: #555; color: #fff; }
  .cancel:hover  { background: #666; }
  .proceed { background: #4c8bf5; color: #fff; }
  .proceed:hover { background: #3a7ae0; }
</style>
</head>
<body>
  <h2>Operation Summary</h2>
  <div class="scroll">${escaped}</div>
  <div class="buttons">
    <button class="cancel"  onclick="reply(false)">Cancel</button>
    <button class="proceed" onclick="reply(true)">Proceed</button>
  </div>
  <script>
    const { ipcRenderer } = require('electron');
    function reply(value) { ipcRenderer.send('${channel}', value); }
  </script>
</body>
</html>`;

            win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
        });
    }

    static findMissingObjectsInNewScene(oldFile_stageChildren: BaseAssetData[], newFile_stageChildren: BaseAssetData[], oldFileJson: SceneData, newFileJson: SceneData, missingInNewScene: string[]) {
        for (let i = 0; i < oldFile_stageChildren.length; i++) {
            let child = oldFile_stageChildren[i] as InstanceData;

            const instanceName = child.instanceName;
            const template = child.name;
            const parralelChildInNewFile = this.find(instanceName, template, newFile_stageChildren);
            if (parralelChildInNewFile) {

                if (child.type === parralelChildInNewFile.type) {
                    if (child.type === "spine") {
                        const oldSpineData = child as BaseAssetData as SpineData;
                        const newSpineData = parralelChildInNewFile as BaseAssetData as SpineData;
                        if (oldSpineData.animations && newSpineData.animations) {
                            oldSpineData.animations.sort();
                            newSpineData.animations.sort();

                            for (let j = 0; j < oldSpineData.animations.length; j++) {
                                if (newSpineData.animations.includes(oldSpineData.animations[j]) === false) {
                                    missingInNewScene.push(instanceName + " " + template + " (missing animation: " + oldSpineData.animations[j] + ")");
                                }
                            }
                        }

                        if (oldSpineData.skins && newSpineData.skins) {
                            oldSpineData.skins.sort();
                            newSpineData.skins.sort();
                            for (let j = 0; j < oldSpineData.skins.length; j++) {
                                if (newSpineData.skins.includes(oldSpineData.skins[j]) === false) {
                                    missingInNewScene.push(instanceName + " " + template + " (missing skin: " + oldSpineData.skins[j] + ")");
                                }
                            }
                        }
                    }
                }
                else {
                    missingInNewScene.push(instanceName + " " + template + " (type changed from " + child.type + " to " + parralelChildInNewFile.type + ")");
                }
                const oldTemplateData = oldFileJson.templates[template];
                const newTemplateData = newFileJson.templates[template];
                const oldChildren = oldTemplateData ? oldTemplateData.children : [];
                const newChildren = newTemplateData ? newTemplateData.children : [];
                if (oldChildren && newChildren) {
                    this.findMissingObjectsInNewScene(oldChildren, newChildren, oldFileJson, newFileJson, missingInNewScene);
                }
            }
            else {
                missingInNewScene.push(instanceName + " " + template);
            }
        }
    }

    static find(instanceName: string, templateName: string, children: BaseAssetData[]): InstanceData | null {
        for (let i = 0; i < children.length; i++) {
            const child = children[i] as InstanceData;
            if (child.instanceName === instanceName && child.name === templateName) {
                return child;
            }
        }
        return null;
    }

    //checks that parsed JSON matches the ValidationNode[] shape produced by ValidationTreeUtils.buildValidationTree
    static isValidValidationFile(json: any): boolean {
        if (!Array.isArray(json)) return false;
        const isNode = (node: any): boolean => {
            if (!node || typeof node !== "object") return false;
            if (typeof node.id !== "string" || typeof node.type !== "string") return false;
            if (!Array.isArray(node.children)) return false;
            return node.children.every(isNode);
        };
        return json.every(isNode);
    }

    //compares the "used in code" structure captured in a validation file (expected) against the live scene (actual)
    static async validateSceneStructure(expected: ValidationNode[], actual: ValidationNode[], parentWin?: BrowserWindow | null): Promise<void> {
        const missing: string[] = [];
        const extra: string[] = [];
        const typeChanged: string[] = [];
        const missingSpineData: string[] = [];
        this.compareValidationTrees(expected, actual, "", missing, extra, typeChanged, missingSpineData);

        if (missing.length === 0 && extra.length === 0 && typeChanged.length === 0 && missingSpineData.length === 0) {
            await this.showReport("Scene Validation", ["No mismatches found. The scene matches the validation file."], parentWin);
            return;
        }

        const sections: string[] = [];
        if (missing.length) {
            sections.push("Missing instances (present in validation file, not found in scene):\n" +
                missing.map(m => "  • " + m).join("\n"));
        }
        if (typeChanged.length) {
            sections.push("Type changed:\n" + typeChanged.map(m => "  • " + m).join("\n"));
        }
        if (missingSpineData.length) {
            sections.push("Missing Spine animations/skins (present in validation file, not found in scene):\n" +
                missingSpineData.map(m => "  • " + m).join("\n"));
        }
        if (extra.length) {
            sections.push("New instances (not present in validation file):\n" +
                extra.map(m => "  • " + m).join("\n"));
        }
        await this.showReport("Scene Validation", sections, parentWin);
    }

    static compareValidationTrees(
        expected: ValidationNode[],
        actual: ValidationNode[],
        pathPrefix: string,
        missing: string[],
        extra: string[],
        typeChanged: string[],
        missingSpineData: string[]
    ) {
        for (const node of expected) {
            const fullPath = pathPrefix ? pathPrefix + "." + node.id : node.id;
            const match = actual.find(a => a.id === node.id);
            if (!match) {
                missing.push(fullPath);
                continue;
            }
            if (match.type !== node.type) {
                typeChanged.push(fullPath + " (expected " + node.type + ", found " + match.type + ")");
            }
            for (const animation of node.animations ?? []) {
                if (!(match.animations ?? []).includes(animation)) {
                    missingSpineData.push(fullPath + " (missing animation: " + animation + ")");
                }
            }
            for (const skin of node.skins ?? []) {
                if (!(match.skins ?? []).includes(skin)) {
                    missingSpineData.push(fullPath + " (missing skin: " + skin + ")");
                }
            }
            this.compareValidationTrees(node.children, match.children, fullPath, missing, extra, typeChanged, missingSpineData);
        }
        for (const node of actual) {
            if (!expected.find(e => e.id === node.id)) {
                const fullPath = pathPrefix ? pathPrefix + "." + node.id : node.id;
                extra.push(fullPath);
            }
        }
    }

    //informational report popup (no Cancel/Proceed gating) — used by the validation runner
    static showReport(title: string, sections: string[], parentWin?: BrowserWindow | null): Promise<void> {
        return ValidationUtils.withParentOutOfFullscreen(parentWin, () => ValidationUtils.showReportDialog(title, sections, parentWin));
    }

    private static showReportDialog(title: string, sections: string[], parentWin?: BrowserWindow | null): Promise<void> {
        return new Promise((resolve) => {
            const channel = `report-closed-${Date.now()}-${Math.random()}`;

            const width = 620;
            const height = 500;
            const win = new BrowserWindow({
                width,
                height,
                resizable: true,
                minimizable: false,
                maximizable: false,
                title: title,
                webPreferences: {
                    nodeIntegration: true,
                    contextIsolation: false,
                },
                ...ValidationUtils.popupOptions(width, height, parentWin),
            });

            win.setMenu(null);

            let settled = false;
            const settle = () => {
                if (settled) return;
                settled = true;
                ipcMain.removeAllListeners(channel);
                if (!win.isDestroyed()) win.close();
                resolve();
            };

            ipcMain.once(channel, () => settle());
            win.on("closed", () => settle());

            const escaped = sections.join("\n\n")
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;");

            const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif;
    background: #2b2b2b; color: #e0e0e0;
    display: flex; flex-direction: column;
    height: 100vh; padding: 16px; gap: 12px;
  }
  h2 { font-size: 15px; font-weight: 600; flex-shrink: 0; }
  .scroll {
    flex: 1; overflow-y: auto;
    background: #1a1a1a; border: 1px solid #444; border-radius: 4px;
    padding: 10px 12px;
    font-family: 'Menlo', 'Consolas', monospace; font-size: 12px; line-height: 1.7;
    white-space: pre-wrap; word-break: break-all;
  }
  .scroll::-webkit-scrollbar { width: 8px; }
  .scroll::-webkit-scrollbar-track { background: #1a1a1a; }
  .scroll::-webkit-scrollbar-thumb { background: #555; border-radius: 4px; }
  .buttons { display: flex; justify-content: flex-end; gap: 8px; flex-shrink: 0; }
  button {
    padding: 7px 22px; border-radius: 5px; border: none;
    font-size: 13px; cursor: pointer; font-family: inherit;
  }
  .close { background: #4c8bf5; color: #fff; }
  .close:hover { background: #3a7ae0; }
</style>
</head>
<body>
  <h2>${title}</h2>
  <div class="scroll">${escaped}</div>
  <div class="buttons">
    <button class="close" onclick="reply()">Close</button>
  </div>
  <script>
    const { ipcRenderer } = require('electron');
    function reply() { ipcRenderer.send('${channel}'); }
  </script>
</body>
</html>`;

            win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
        });
    }

}
