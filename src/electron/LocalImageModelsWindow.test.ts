/** @jest-environment node */
jest.mock("electron", () => require("../test-utils/mocks/electron"));

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { dialog, ipcMain, BrowserWindow } from "electron";
import { LocalImageModelsWindow } from "./LocalImageModelsWindow";
import { getLocalModels } from "./ai/LocalImageModels";
import { userDataDir } from "../test-utils/mocks/electron";

let tmp: string;
const touch = (rel: string) => {
  const f = path.join(tmp, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, "");
  return f;
};
const handlers = new Map<string, Function>();
// A live window's sender: handlers check isDestroyed() before sending progress
const call = (ch: string, ...args: any[]) => handlers.get(ch)!({ sender: { isDestroyed: () => false, send: jest.fn() } }, ...args);
const mainWin: any = { isDestroyed: () => false, getBounds: () => ({ x: 0, y: 0, width: 1000, height: 800 }), webContents: { send: jest.fn() } };

let windowOpened = false;
let onClosed: () => void;
beforeAll(() => {
  LocalImageModelsWindow.open(mainWin);
  windowOpened = (BrowserWindow as unknown as jest.Mock).mock.calls.length === 1;
  const dialogWin = (BrowserWindow as unknown as jest.Mock).mock.results[0].value;
  onClosed = dialogWin.on.mock.calls.find((c: any[]) => c[0] === "closed")[1];
  for (const [ch, fn] of (ipcMain.handle as jest.Mock).mock.calls) handlers.set(ch, fn);
});
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "zstudio-lmw-"));
  fs.rmSync(path.join(userDataDir, "zstudio_local_image_models.json"), { force: true });
  process.env.ZSTUDIO_SD_RUNNER = touch("sd-cli");
  mainWin.webContents.send.mockClear();
});
afterEach(() => {
  delete process.env.ZSTUDIO_SD_RUNNER;
  fs.rmSync(tmp, { recursive: true, force: true });
});

const pick = (file: string | null) =>
  (dialog.showOpenDialog as jest.Mock).mockResolvedValueOnce(file ? { canceled: false, filePaths: [file] } : { canceled: true, filePaths: [] });

describe("LocalImageModelsWindow", () => {
  it("opens a window and registers its actions", () => {
    expect(windowOpened).toBe(true);
    expect([...handlers.keys()].sort()).toEqual([
      "local-models:add", "local-models:list", "local-models:pick-file", "local-models:remove",
      "local-models:set-family", "local-models:test", "local-models:update",
    ]);
  });

  it("Add Model detects the family and companions, and refreshes the image panel", async () => {
    const main = touch("models/unet/z_image_turbo-Q8_0.gguf");
    touch("models/text_encoders/Qwen3-4B-Q8_0.gguf");
    touch("models/vae/ae.safetensors");
    pick(main);
    const r = await call("local-models:add");
    expect(r.runnerAvailable).toBe(true);
    expect(r.models[0]).toMatchObject({ family: "z-image", problems: [] });
    const sent = mainWin.webContents.send.mock.calls.find((c: any[]) => c[1].message === "localImageModels");
    expect(sent[1].payload).toEqual([expect.objectContaining({ family: "z-image" })]);
  });

  it("cancelled picker adds nothing", async () => {
    pick(null);
    expect((await call("local-models:add")).models).toEqual([]);
  });

  it("changing the family re-detects companions and defaults", async () => {
    const main = touch("models/diffusion_models/mystery.safetensors");
    touch("models/clip/clip_l.safetensors");
    touch("models/text_encoders/t5xxl_fp16.safetensors");
    touch("models/vae/ae.safetensors");
    pick(main);
    const { models } = await call("local-models:add");
    expect(models[0].family).toBe("custom");
    const r = await call("local-models:set-family", models[0].id, "flux");
    expect(r.models[0]).toMatchObject({ family: "flux", sampler: "euler", problems: [] });
    expect(Object.keys(r.models[0].files).sort()).toEqual(["clipL", "diffusionModel", "t5xxl", "vae"]);
  });

  it("Choose… sets one companion file", async () => {
    pick(touch("lonely/z_image.gguf"));
    const { models } = await call("local-models:add");
    const vae = touch("elsewhere/my_vae.safetensors");
    pick(vae);
    const r = await call("local-models:pick-file", models[0].id, "vae");
    expect(r.models[0].files.vae).toBe(vae);
    expect(r.models[0].problems).toEqual(["Missing llm file (needed for Z-Image)."]);
  });

  it("update clamps numbers to sane values", async () => {
    pick(touch("models/checkpoints/sd_xl_base.safetensors"));
    const { models } = await call("local-models:add");
    await call("local-models:update", { ...models[0], name: "My SDXL", steps: 0, cfgScale: -3, defaultSize: 5000 });
    expect(getLocalModels()[0]).toMatchObject({ name: "My SDXL", steps: 1, cfgScale: 0, defaultSize: 2048 });
  });

  it("remove deletes the model", async () => {
    pick(touch("models/checkpoints/a.safetensors"));
    const { models } = await call("local-models:add");
    expect((await call("local-models:remove", models[0].id)).models).toEqual([]);
  });

  it("test reports errors instead of throwing", async () => {
    pick(touch("lonely/z_image.gguf"));
    const { models } = await call("local-models:add");
    expect((await call("local-models:test", models[0].id, "")).error).toMatch(/Missing llm/);
    expect((await call("local-models:test", "nope", "")).error).toMatch(/not found/);
  });

  describe("test generation vs. the window closing", () => {
    // Fake runner: prints progress slowly, then writes the output file.
    const slowRunner = () => {
      const f = path.join(tmp, "slow-sd.sh");
      fs.writeFileSync(f, `#!/bin/sh
for i in 1 2 3; do printf '  |#| %s/3 - 1.0s/it\\n' "$i"; sleep 0.2; done
out=""; while [ $# -gt 0 ]; do [ "$1" = "--output" ] && out="$2"; shift; done; printf x > "$out"
`);
      fs.chmodSync(f, 0o755);
      process.env.ZSTUDIO_SD_RUNNER = f;
    };
    const readyModel = async () => {
      const main = touch("models/unet/z_image_turbo.gguf");
      touch("models/text_encoders/qwen3_4b.gguf");
      touch("models/vae/ae.safetensors");
      pick(main);
      return (await call("local-models:add")).models[0].id;
    };

    it("doesn't throw when the window was closed before progress arrives", async () => {
      slowRunner();
      const id = await readyModel();
      const sender = { isDestroyed: () => true, send: jest.fn() };
      const r = await handlers.get("local-models:test")!({ sender }, id, "");
      expect(r.image).toBeDefined();
      expect(sender.send).not.toHaveBeenCalled();
    });

    it("closing the window cancels a running test so the runner is free again", async () => {
      slowRunner();
      const id = await readyModel();
      const running = call("local-models:test", id, "");
      await new Promise((res) => setTimeout(res, 100));
      onClosed();
      expect((await running).error).toMatch(/cancelled/);
    });
  });
});
