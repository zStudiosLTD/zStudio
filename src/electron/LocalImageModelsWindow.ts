import { BrowserWindow, dialog, ipcMain, nativeImage } from "electron";
import {
    ComponentRole, FAMILIES, LocalImageModel, ModelFamily,
    cancelLocalGeneration, describeProgress, findCompanions, generateLocalImage, getLocalModels, isRunnerAvailable,
    modelFromFile, removeLocalModel, sendLocalImageModels, upsertLocalModel, validateModel,
} from "./ai/LocalImageModels";
import { isolatedWebPreferences } from "./IsolatedWindow";

// Panels → Local Image Models…: add model files the user downloaded (e.g. from Hugging
// Face), fix their companion files, tune defaults, and test them. No license required.
// Same popup approach as SkillLibrariesWindow.

const CH = {
    list: "local-models:list",
    add: "local-models:add",
    update: "local-models:update",
    setFamily: "local-models:set-family",
    pickFile: "local-models:pick-file",
    remove: "local-models:remove",
    test: "local-models:test",
};

const ROLE_LABELS: Record<ComponentRole, string> = {
    model: "Checkpoint",
    diffusionModel: "Diffusion model",
    llm: "Text encoder (LLM)",
    clipL: "CLIP-L",
    clipG: "CLIP-G",
    t5xxl: "T5-XXL",
    vae: "VAE",
};

const MODEL_FILTERS = [{ name: "Model files", extensions: ["safetensors", "gguf", "ckpt", "sft"] }];

export class LocalImageModelsWindow {
    private static win: BrowserWindow | null = null;
    private static mainWin: BrowserWindow | null = null;
    private static handlersRegistered = false;
    private static testRunning = false;

    static listForDialog() {
        return {
            runnerAvailable: isRunnerAvailable(),
            families: Object.entries(FAMILIES).map(([id, f]) => ({ id, label: f.label })),
            roles: ROLE_LABELS,
            models: getLocalModels().map((m) => ({ ...m, problems: validateModel(m) })),
        };
    }

    static open(parent: BrowserWindow | null): void {
        this.mainWin = parent;
        if (this.win && !this.win.isDestroyed()) {
            this.win.focus();
            return;
        }
        this.registerHandlers();
        const width = 720;
        const height = 640;
        const bounds = parent && !parent.isDestroyed() ? parent.getBounds() : null;
        this.win = new BrowserWindow({
            width,
            height,
            title: "Local Image Models",
            minimizable: false,
            maximizable: false,
            webPreferences: isolatedWebPreferences(),
            ...(bounds && parent
                ? { parent, x: Math.round(bounds.x + (bounds.width - width) / 2), y: Math.round(bounds.y + (bounds.height - height) / 2) }
                : {}),
        });
        this.win.setMenu(null);
        this.win.on("closed", () => {
            this.win = null;
            // A test only matters to this window — stop it so it doesn't keep the runner busy
            // (only one local generation runs at a time).
            if (this.testRunning) cancelLocalGeneration();
        });
        this.win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(HTML));
    }

    /** Main window's image panel shows only usable models — refresh it after any change. */
    private static changed() {
        sendLocalImageModels(this.mainWin && !this.mainWin.isDestroyed() ? this.mainWin : null);
        return this.listForDialog();
    }

    private static registerHandlers(): void {
        if (this.handlersRegistered) return;
        this.handlersRegistered = true;

        const pickModelFile = async (title: string) => {
            const opts: Electron.OpenDialogOptions = { title, properties: ["openFile"], filters: MODEL_FILTERS };
            const r = this.win ? await dialog.showOpenDialog(this.win, opts) : await dialog.showOpenDialog(opts);
            return r.canceled ? null : r.filePaths[0] ?? null;
        };

        ipcMain.handle(CH.list, () => this.listForDialog());

        ipcMain.handle(CH.add, async () => {
            const file = await pickModelFile("Choose a model file (e.g. downloaded from Hugging Face)");
            if (!file) return this.listForDialog();
            upsertLocalModel(modelFromFile(file));
            return this.changed();
        });

        ipcMain.handle(CH.update, (_e, m: LocalImageModel) => {
            upsertLocalModel({
                ...m,
                steps: Math.max(1, Math.round(Number(m.steps) || 1)),
                cfgScale: Math.max(0, Number(m.cfgScale) || 0),
                defaultSize: Math.max(256, Math.min(2048, Math.round((Number(m.defaultSize) || 1024) / 16) * 16)),
            });
            return this.changed();
        });

        ipcMain.handle(CH.setFamily, (_e, id: string, family: ModelFamily) => {
            const m = getLocalModels().find((x) => x.id === id);
            if (!m) return this.listForDialog();
            const main = m.files.diffusionModel ?? m.files.model;
            const preset = FAMILIES[family];
            const files: LocalImageModel["files"] = main ? { [preset.mainRole]: main, ...findCompanions(main, family) } : {};
            upsertLocalModel({ ...m, family, files, steps: preset.steps, cfgScale: preset.cfgScale, sampler: preset.sampler, defaultSize: preset.defaultSize });
            return this.changed();
        });

        ipcMain.handle(CH.pickFile, async (_e, id: string, role: ComponentRole) => {
            const m = getLocalModels().find((x) => x.id === id);
            const file = await pickModelFile(`Choose the ${ROLE_LABELS[role]} file`);
            if (!m || !file) return this.listForDialog();
            upsertLocalModel({ ...m, files: { ...m.files, [role]: file } });
            return this.changed();
        });

        ipcMain.handle(CH.remove, (_e, id: string) => {
            removeLocalModel(id);
            return this.changed();
        });

        // Small, quick sample so users can confirm a model works before using it in a scene.
        ipcMain.handle(CH.test, async (e, id: string, prompt: string) => {
            const m = getLocalModels().find((x) => x.id === id);
            if (!m) return { error: "Model not found." };
            this.testRunning = true;
            try {
                const out = await generateLocalImage(m, { prompt: prompt || "a red apple on a white table, studio lighting", width: 512, height: 512 }, (p) => {
                    // The user may close this window mid-test; sending to it would throw.
                    if (!e.sender.isDestroyed()) e.sender.send("local-models:progress", describeProgress(p));
                });
                return { image: nativeImage.createFromPath(out).toDataURL() };
            } catch (err: any) {
                return { error: err?.message ?? String(err) };
            } finally {
                this.testRunning = false;
            }
        });
    }
}

const HTML = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; background: #242424; color: #e8e8e8;
         height: 100vh; display: flex; flex-direction: column; padding: 16px; gap: 10px; font-size: 13px; }
  h2 { font-size: 15px; font-weight: 600; color: #fecc44; }
  p.sub { color: #aaa; }
  #runner { font-size: 12px; }
  #list { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
  .model { background: #1e1e1e; border: 1px solid #3d3d3d; border-radius: 6px; padding: 10px; }
  .row { display: flex; align-items: center; gap: 8px; margin-top: 6px; }
  .row label { width: 130px; color: #aaa; flex-shrink: 0; }
  .file { flex: 1; color: #ccc; font-size: 11px; word-break: break-all; }
  .missing { color: #ff6b6b; }
  input, select { background: #161616; color: #e8e8e8; border: 1px solid #444; border-radius: 4px; padding: 4px 6px; font-size: 12px; }
  input.name { flex: 1; font-weight: 600; font-size: 13px; }
  input.num { width: 70px; }
  .problems { color: #e5a800; font-size: 11px; margin-top: 6px; }
  .ok { color: #86efac; font-size: 11px; margin-top: 6px; }
  .test { margin-top: 8px; display: flex; gap: 8px; align-items: center; }
  .test input { flex: 1; }
  .result img { margin-top: 8px; max-width: 256px; border-radius: 4px; }
  .status { color: #aaa; font-size: 11px; }
  .empty { color: #888; padding: 20px; text-align: center; }
  button { padding: 5px 12px; border-radius: 5px; border: none; font-size: 12px; cursor: pointer; background: #444; color: #fff; }
  button:hover { background: #555; }
  button.primary { background: #fbbb1a; color: #111; }
  button.small { padding: 3px 8px; font-size: 11px; }
  details { background: #1e1e1e; border: 1px solid #3d3d3d; border-radius: 6px; padding: 8px 10px; }
  summary { cursor: pointer; color: #fecc44; }
  details ul { margin: 8px 0 0 18px; color: #ccc; }
  details li { margin: 3px 0; }
  code { color: #fecc44; }
</style></head><body>
  <h2>Local Image Models</h2>
  <p class="sub">Generate images on this computer with models you download yourself. No credits or internet needed. Local models appear in the AI Image panel's model list.</p>
  <div id="runner"></div>
  <div id="list"></div>
  <div><button class="primary" id="add">Add Model…</button></div>
  <details>
    <summary>Where do I get models, and what do I need?</summary>
    <ul>
      <li>Download models from <b>Hugging Face</b> (or Civitai). Supported: Stable Diffusion 1.x/XL checkpoints, FLUX, Z-Image and Qwen-Image, as <code>.safetensors</code> or <code>.gguf</code>.</li>
      <li>Newer models come in parts: a <b>diffusion model</b> plus a <b>text encoder</b> and a <b>VAE</b>. Keep them in a <code>models/</code> folder with <code>diffusion_models/</code> (or <code>unet/</code>), <code>text_encoders/</code> and <code>vae/</code> subfolders and zStudio finds the parts automatically — or set each one here.</li>
      <li><code>.gguf</code> "Q8" or "Q4" versions are much smaller and need less memory, with little quality loss.</li>
      <li>Memory: SD 1.5 runs on most machines; SDXL, Z-Image and FLUX want about 12–24 GB (Apple Silicon unified memory or a GPU). On a weak machine an image can take minutes.</li>
      <li>Check each model's license — some (e.g. FLUX.1-dev) don't allow commercial use.</li>
    </ul>
  </details>
<script>
  const ipcRenderer = window.zsIpc; // popup-preload.ts: IPC on this window's channels only
  let state = null;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const save = async (m) => render(await ipcRenderer.invoke('${CH.update}', m));
  ipcRenderer.on('local-models:progress', (_e, msg) => { const s = document.querySelector('.status.active'); if (s) s.textContent = msg; });

  function render(s) {
    state = s;
    const runner = document.getElementById('runner');
    runner.textContent = s.runnerAvailable ? '' : '⚠ The local image runner is not available in this build, so local models cannot run.';
    runner.className = s.runnerAvailable ? '' : 'missing';
    const list = document.getElementById('list');
    list.textContent = '';
    if (!s.models.length) { list.appendChild(el('div', 'empty', 'No local models yet. Click "Add Model…" and choose a model file.')); return; }
    for (const m of s.models) {
      const box = el('div', 'model');
      const head = el('div', 'row');
      const name = el('input', 'name'); name.value = m.name; name.onchange = () => save({ ...m, name: name.value });
      const fam = el('select');
      for (const f of s.families) { const o = el('option', '', f.label); o.value = f.id; o.selected = f.id === m.family; fam.appendChild(o); }
      fam.onchange = async () => render(await ipcRenderer.invoke('${CH.setFamily}', m.id, fam.value));
      const rm = el('button', 'small', 'Remove'); rm.onclick = async () => render(await ipcRenderer.invoke('${CH.remove}', m.id));
      head.append(name, fam, rm);
      box.appendChild(head);

      const roles = Object.keys(s.roles).filter((r) => m.files[r] || needed(m, r));
      for (const r of roles) {
        const row = el('div', 'row');
        row.appendChild(el('label', '', s.roles[r]));
        row.appendChild(el('span', 'file' + (m.files[r] ? '' : ' missing'), m.files[r] || 'not set'));
        const pick = el('button', 'small', 'Choose…'); pick.onclick = async () => render(await ipcRenderer.invoke('${CH.pickFile}', m.id, r));
        row.appendChild(pick);
        box.appendChild(row);
      }

      const opts = el('div', 'row');
      const num = (label, key, step) => {
        opts.appendChild(el('label', '', label)); opts.lastChild.style.width = 'auto';
        const i = el('input', 'num'); i.type = 'number'; i.step = step; i.value = m[key];
        i.onchange = () => save({ ...m, [key]: Number(i.value) });
        opts.appendChild(i);
      };
      num('Steps', 'steps', 1); num('CFG', 'cfgScale', 0.5); num('Size', 'defaultSize', 64);
      box.appendChild(opts);

      if (m.problems.length) box.appendChild(el('div', 'problems', '⚠ ' + m.problems.join(' ')));
      else box.appendChild(el('div', 'ok', '✓ Ready — shown in the AI Image panel'));

      const test = el('div', 'test');
      const prompt = el('input'); prompt.placeholder = 'Test prompt (optional)';
      const btn = el('button', 'small', 'Test');
      const status = el('span', 'status');
      const result = el('div', 'result');
      btn.onclick = async () => {
        btn.disabled = true; status.classList.add('active'); status.textContent = 'Starting…'; result.textContent = '';
        const r = await ipcRenderer.invoke('${CH.test}', m.id, prompt.value);
        btn.disabled = false; status.classList.remove('active');
        if (r.error) status.textContent = '✗ ' + r.error;
        else { status.textContent = '✓ Done'; const img = el('img'); img.src = r.image; result.appendChild(img); }
      };
      btn.disabled = m.problems.length > 0 || !s.runnerAvailable;
      test.append(prompt, btn, status);
      box.append(test, result);
      list.appendChild(box);
    }
  }
  // Companion roles the family expects, so missing ones show up as "not set".
  const NEEDED = { flux: ['clipL', 't5xxl', 'vae'], 'z-image': ['llm', 'vae'], 'qwen-image': ['llm', 'vae'] };
  function needed(m, r) { return (NEEDED[m.family] || []).includes(r); }

  document.getElementById('add').onclick = async () => render(await ipcRenderer.invoke('${CH.add}'));
  ipcRenderer.invoke('${CH.list}').then(render);
</script>
</body></html>`;
