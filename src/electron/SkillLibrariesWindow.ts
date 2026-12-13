import { BrowserWindow, clipboard, dialog, ipcMain, shell } from "electron";
import { getSkills } from "./AiSkills";
import { addLibrary, getConnectedLibraries, removeLibrary, writeStarterLibrary } from "./SkillLibraries";
import { isolatedWebPreferences } from "./IsolatedWindow";

// Help → AI Skill Libraries: lists connected skill libraries and lets the user add
// (folder or single .md file), remove, reveal, or scaffold a starter library.
// Same popup approach as ValidationUtils: a small window with inline HTML talking to
// the main process over ipcMain.handle.

const CH = {
    list: "skill-libraries:list",
    addFolder: "skill-libraries:add-folder",
    addFile: "skill-libraries:add-file",
    remove: "skill-libraries:remove",
    reveal: "skill-libraries:reveal",
    starter: "skill-libraries:starter",
    copyPrompt: "skill-libraries:copy-prompt",
};

/**
 * A ready-to-paste prompt for any AI tool, asking it to build a skill library from the
 * user's existing scenes. The body is the built-in `skill-library-from-scenes` skill, so
 * this and what MCP clients read stay identical.
 */
export function buildLibraryPrompt(): string {
    const guide = getSkills(["skill-library-from-scenes"]).text.replace(/^<!-- skill: [^>]+ -->\n/, "");
    return [
        "Help me create a zStudio skill library from my existing zStudio scenes.",
        "",
        "- My scene files are in: <FOLDER WITH YOUR SCENES>",
        "- Write the library to: <NEW FOLDER FOR THE LIBRARY>",
        "- What the library should teach: <e.g. how we build slot machine scenes — hierarchy, image conventions, which container wraps each image>",
        "",
        "Read every scene first, then follow the guide below. When you're done, list the skills you wrote and any places where my scenes disagree with each other.",
        "",
        "---",
        "",
        guide,
    ].join("\n");
}

export class SkillLibrariesWindow {
    private static win: BrowserWindow | null = null;
    private static handlersRegistered = false;

    /** Plain data sent to the dialog — only connected (existing) libraries. */
    static listForDialog() {
        return getConnectedLibraries().map((l) => ({
            path: l.path,
            name: l.name,
            kind: l.kind,
            skills: l.skills.map((s) => ({ name: s.name, description: s.description })),
            warnings: l.warnings,
        }));
    }

    /** Re-reads the list if the dialog is open — libraries can also change over MCP. */
    static refresh(): void {
        if (this.win && !this.win.isDestroyed()) this.win.webContents.reload();
    }

    static open(parent: BrowserWindow | null): void {
        if (this.win && !this.win.isDestroyed()) {
            this.win.focus();
            return;
        }
        this.registerHandlers();
        const width = 640;
        const height = 560;
        const bounds = parent && !parent.isDestroyed() ? parent.getBounds() : null;
        this.win = new BrowserWindow({
            width,
            height,
            title: "AI Skill Libraries",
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

        const pick = async (properties: ("openFile" | "openDirectory" | "createDirectory")[], title: string) => {
            const opts: Electron.OpenDialogOptions = {
                title,
                properties,
                ...(properties.includes("openFile") ? { filters: [{ name: "Markdown skill", extensions: ["md"] }] } : {}),
            };
            const r = this.win ? await dialog.showOpenDialog(this.win, opts) : await dialog.showOpenDialog(opts);
            return r.canceled ? null : r.filePaths[0] ?? null;
        };
        const add = (p: string | null) => ({ error: p ? addLibrary(p) : null, libraries: this.listForDialog() });

        ipcMain.handle(CH.list, () => this.listForDialog());
        ipcMain.handle(CH.addFolder, async () => add(await pick(["openDirectory"], "Choose a skill library folder")));
        ipcMain.handle(CH.addFile, async () => add(await pick(["openFile"], "Choose a skill file (.md)")));
        ipcMain.handle(CH.remove, (_e, p: string) => {
            removeLibrary(p);
            return this.listForDialog();
        });
        ipcMain.handle(CH.reveal, (_e, p: string) => shell.showItemInFolder(p));
        ipcMain.handle(CH.copyPrompt, async () => {
            await clipboard.writeText(buildLibraryPrompt());
            return true;
        });
        ipcMain.handle(CH.starter, async () => {
            const dir = await pick(["openDirectory", "createDirectory"], "Choose where to create a starter library");
            if (!dir) return { error: null, libraries: this.listForDialog() };
            writeStarterLibrary(dir);
            const result = add(dir);
            shell.showItemInFolder(dir);
            return result;
        });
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
  .lib { padding: 8px; border-bottom: 1px solid #333; }
  .lib:last-child { border-bottom: none; }
  .row { display: flex; align-items: center; gap: 8px; }
  .name { font-weight: 600; flex: 1; }
  .path { color: #888; font-size: 11px; word-break: break-all; margin-top: 2px; }
  .skills { margin: 6px 0 0 14px; color: #ccc; }
  .skills li { margin: 2px 0; }
  .skills .d { color: #888; }
  .warn { color: #e5a800; font-size: 11px; margin-top: 4px; }
  .empty { color: #888; padding: 20px; text-align: center; }
  .error { color: #ff6b6b; min-height: 16px; }
  .buttons { display: flex; gap: 8px; flex-wrap: wrap; }
  button { padding: 6px 14px; border-radius: 5px; border: none; font-size: 12px; cursor: pointer; background: #444; color: #fff; }
  button:hover { background: #555; }
  button.primary { background: #fbbb1a; color: #111; }
  button.primary:hover { background: #e5a800; }
  button.small { padding: 3px 8px; font-size: 11px; }
  details { background: #1e1e1e; border: 1px solid #3d3d3d; border-radius: 6px; padding: 8px 10px; }
  summary { cursor: pointer; color: #fecc44; }
  details p, details pre, details ul { margin-top: 8px; color: #ccc; }
  details ul { margin-left: 18px; }
  pre { background: #161616; padding: 8px; border-radius: 4px; font-size: 11px; white-space: pre-wrap; }
  code { color: #fecc44; }
</style></head><body>
  <h2>AI Skill Libraries</h2>
  <p class="sub">Skills teach the AI your own conventions (e.g. how to structure a slot machine). Connected skills are offered to the AI through MCP alongside zStudio's built-in docs.</p>
  <div id="list"></div>
  <div class="error" id="error"></div>
  <div class="buttons">
    <button class="primary" id="addFolder">Add Library Folder…</button>
    <button id="addFile">Add Single Skill File…</button>
    <button id="starter">Create Starter Library…</button>
  </div>
  <details>
    <summary>How should a skill library be structured?</summary>
    <p>A library is a folder of Markdown files, or a single <code>.md</code> file. Every <code>.md</code> file is one skill; subfolders are fine and <code>README.md</code> files are ignored.</p>
    <pre>my-studio-skills/
  README.md                 ← notes for people (ignored)
  slot-machine-structure.md
  popups/
    win-popup.md
  reel-symbol/
    SKILL.md                ← named "reel-symbol" after its folder</pre>
    <p>Start each skill with a header so the AI knows when to load it:</p>
    <pre>---
name: slot-machine-structure
description: The container hierarchy we use for slot machines. Load before building a slot game.
---

# Slot machine structure
…</pre>
    <ul>
      <li>Without a header, the file name becomes the name and the first heading the description.</li>
      <li>Keep each skill to one topic and under ~1,500 words — the AI loads only the skills it needs, so small focused files work best. Very long files are cut off.</li>
      <li>Refer to zStudio tools by name (e.g. <code>wrap_elements</code>, <code>set_element_flags</code>) and container types (<code>btn</code>, <code>state</code>, <code>animation</code>…).</li>
      <li>Edits to connected files are picked up automatically — no need to reconnect.</li>
    </ul>
    <p>Not sure where to start? <b>Create Starter Library…</b> writes an example you can edit.</p>
  </details>
  <details>
    <summary>Generate a library from your existing scenes with AI</summary>
    <p>Your existing scenes already encode your conventions. Copy this prompt into an AI tool that can read files on your computer (Claude Code, Antigravity, Cursor…), fill in the three folders/goals at the top, and it will study your scenes and write the skill files. Then add the folder here.</p>
    <p><button id="copyPrompt">Copy prompt for your AI tool</button> <span id="copied" style="color:#86efac;"></span></p>
  </details>
<script>
  const ipcRenderer = window.zsIpc; // popup-preload.ts: IPC on this window's channels only
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  function render(libs) {
    const list = document.getElementById('list');
    list.textContent = '';
    if (!libs.length) { list.appendChild(el('div', 'empty', 'No skill libraries connected yet.')); return; }
    for (const lib of libs) {
      const box = el('div', 'lib');
      const row = el('div', 'row');
      row.appendChild(el('span', 'name', lib.name + '  (' + lib.skills.length + ' skill' + (lib.skills.length === 1 ? '' : 's') + ')'));
      const reveal = el('button', 'small', 'Show'); reveal.onclick = () => ipcRenderer.invoke('${CH.reveal}', lib.path);
      const remove = el('button', 'small', 'Remove'); remove.onclick = async () => render(await ipcRenderer.invoke('${CH.remove}', lib.path));
      row.appendChild(reveal); row.appendChild(remove);
      box.appendChild(row);
      box.appendChild(el('div', 'path', lib.path));
      const ul = el('ul', 'skills');
      for (const s of lib.skills) {
        const li = el('li', '', s.name);
        if (s.description) li.appendChild(el('span', 'd', ' — ' + s.description));
        ul.appendChild(li);
      }
      box.appendChild(ul);
      for (const w of lib.warnings) box.appendChild(el('div', 'warn', '⚠ ' + w));
      list.appendChild(box);
    }
  }
  async function act(channel) {
    const r = await ipcRenderer.invoke(channel);
    document.getElementById('error').textContent = r.error || '';
    render(r.libraries);
  }
  document.getElementById('addFolder').onclick = () => act('${CH.addFolder}');
  document.getElementById('addFile').onclick = () => act('${CH.addFile}');
  document.getElementById('starter').onclick = () => act('${CH.starter}');
  document.getElementById('copyPrompt').onclick = async () => {
    await ipcRenderer.invoke('${CH.copyPrompt}');
    document.getElementById('copied').textContent = 'Copied!';
    setTimeout(() => (document.getElementById('copied').textContent = ''), 2000);
  };
  ipcRenderer.invoke('${CH.list}').then(render);
</script>
</body></html>`;
