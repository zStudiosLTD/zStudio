import { BrowserWindow, dialog, ipcMain, shell } from "electron";
import { addSource, getSources, removeSource } from "./UserComponents";
import { isolatedWebPreferences } from "./IsolatedWindow";

// Components → Add/Remove…: lists everything the user has attached, including sources that
// are currently missing or corrupt so they can be removed. Same popup approach as
// SkillLibrariesWindow: inline HTML talking to the main process over ipcMain.handle.

const CH = {
    list: "user-components:list",
    addFolder: "user-components:add-folder",
    addFile: "user-components:add-file",
    remove: "user-components:remove",
    reveal: "user-components:reveal",
};

export class UserComponentsWindow {
    private static win: BrowserWindow | null = null;
    private static handlersRegistered = false;
    private static onChange: () => void = () => {};

    /** @param onChange called after the list changes, so the Components menu can be rebuilt. */
    static open(parent: BrowserWindow | null, onChange: () => void): void {
        this.onChange = onChange;
        if (this.win && !this.win.isDestroyed()) {
            this.win.focus();
            return;
        }
        this.registerHandlers();
        const width = 560;
        const height = 460;
        const bounds = parent && !parent.isDestroyed() ? parent.getBounds() : null;
        this.win = new BrowserWindow({
            width,
            height,
            title: "Your Components",
            minimizable: false,
            maximizable: false,
            webPreferences: isolatedWebPreferences(),
            ...(bounds && parent
                ? { parent, x: Math.round(bounds.x + (bounds.width - width) / 2), y: Math.round(bounds.y + (bounds.height - height) / 2) }
                : {}),
        });
        this.win.setMenu(null);
        this.win.on("closed", () => (this.win = null));
        this.win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(HTML));
    }

    private static registerHandlers(): void {
        if (this.handlersRegistered) return;
        this.handlersRegistered = true;

        const pick = async (opts: Electron.OpenDialogOptions) => {
            const r = this.win ? await dialog.showOpenDialog(this.win, opts) : await dialog.showOpenDialog(opts);
            return r.canceled ? null : r.filePaths[0] ?? null;
        };
        const add = (p: string | null) => {
            const error = p ? addSource(p) : null;
            if (p && !error) this.onChange();
            return { error, sources: getSources() };
        };

        ipcMain.handle(CH.list, () => getSources());
        ipcMain.handle(CH.addFolder, async () =>
            add(await pick({ title: "Choose a component folder", properties: ["openDirectory"] })));
        ipcMain.handle(CH.addFile, async () =>
            add(await pick({ title: "Choose a placements.json file", properties: ["openFile"], filters: [{ name: "zStudio scene", extensions: ["json"] }] })));
        ipcMain.handle(CH.remove, (_e, p: string) => {
            removeSource(p);
            this.onChange();
            return getSources();
        });
        ipcMain.handle(CH.reveal, (_e, p: string) => shell.showItemInFolder(p));
    }
}

const HTML = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; background: #242424; color: #e8e8e8;
         height: 100vh; display: flex; flex-direction: column; padding: 16px; gap: 12px; font-size: 13px; }
  h2 { font-size: 15px; font-weight: 600; color: #fecc44; }
  p.sub { color: #aaa; }
  #list { flex: 1; overflow-y: auto; background: #1e1e1e; border: 1px solid #3d3d3d; border-radius: 6px; padding: 8px; }
  .source { padding: 8px; border-bottom: 1px solid #333; }
  .source:last-child { border-bottom: none; }
  .row { display: flex; align-items: center; gap: 8px; }
  .name { font-weight: 600; flex: 1; word-break: break-word; }
  .path { color: #888; font-size: 11px; word-break: break-all; margin-top: 2px; }
  .components { margin: 6px 0 0 14px; color: #ccc; }
  .warn { color: #e5a800; font-size: 11px; margin-top: 4px; }
  .empty { color: #888; padding: 20px; text-align: center; }
  .error { color: #ff6b6b; min-height: 16px; }
  .buttons { display: flex; gap: 8px; flex-wrap: wrap; }
  button { padding: 6px 14px; border-radius: 5px; border: none; font-size: 12px; cursor: pointer; background: #444; color: #fff; }
  button:hover { background: #555; }
  button.primary { background: #fbbb1a; color: #111; }
  button.primary:hover { background: #e5a800; }
  button.small { padding: 3px 8px; font-size: 11px; }
</style></head><body>
  <h2>Your Components</h2>
  <p class="sub">Use your own scenes as components. They stay on this computer, and appear in the Components menu. Choose a scene folder, a folder of scene folders, or a placements.json file.</p>
  <div id="list"></div>
  <div class="error" id="error"></div>
  <div class="buttons">
    <button class="primary" id="addFolder">Add Folder…</button>
    <button id="addFile">Add placements.json…</button>
  </div>
<script>
  const ipcRenderer = window.zsIpc; // popup-preload.ts: IPC on this window's channels only
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const STATUS = {
    missing: 'Not found on disk, so it isn\\u2019t in the Components menu.',
    invalid: 'Not a usable zStudio scene, so it isn\\u2019t in the Components menu.',
  };
  function render(sources) {
    const list = document.getElementById('list');
    list.textContent = '';
    if (!sources.length) { list.appendChild(el('div', 'empty', 'No components added yet.')); return; }
    for (const source of sources) {
      const box = el('div', 'source');
      const row = el('div', 'row');
      row.appendChild(el('span', 'name', source.name));
      if (source.status !== 'missing') {
        const reveal = el('button', 'small', 'Show');
        reveal.onclick = () => ipcRenderer.invoke('${CH.reveal}', source.path);
        row.appendChild(reveal);
      }
      const remove = el('button', 'small', 'Remove');
      remove.onclick = async () => render(await ipcRenderer.invoke('${CH.remove}', source.path));
      row.appendChild(remove);
      box.appendChild(row);
      box.appendChild(el('div', 'path', source.path));
      if (source.components.length > 1) {
        const ul = el('ul', 'components');
        for (const c of source.components) ul.appendChild(el('li', '', c.name));
        box.appendChild(ul);
      }
      if (STATUS[source.status]) box.appendChild(el('div', 'warn', '\\u26A0 ' + STATUS[source.status]));
      for (const f of source.invalidFolders) box.appendChild(el('div', 'warn', '\\u26A0 ' + f + ': not a usable zStudio scene, skipped.'));
      list.appendChild(box);
    }
  }
  async function add(channel) {
    const r = await ipcRenderer.invoke(channel);
    document.getElementById('error').textContent = r.error || '';
    render(r.sources);
  }
  document.getElementById('addFolder').onclick = () => add('${CH.addFolder}');
  document.getElementById('addFile').onclick = () => add('${CH.addFile}');
  ipcRenderer.invoke('${CH.list}').then(render);
</script>
</body></html>`;
