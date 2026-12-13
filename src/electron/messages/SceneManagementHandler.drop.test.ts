/** @jest-environment node */
// What the main process does with dropped/pasted paths ("checkDraggedFiles"):
// images and videos load as sprites, and a dropped directory is recognised by what it
// holds (particle, bitmap font, Spine, Photoshop export or animated sprite frames).
// FileUtils.test.ts covers each detector's edge cases; this covers the routing.
jest.mock("electron", () => ({
  ...jest.requireActual("../../test-utils/mocks/electron"),
  clipboard: { writeText: jest.fn(), readText: jest.fn(), clear: jest.fn() },
}));
jest.mock("../../renderer/utils/PhotoshopToZStudioConverter", () => ({
  PhotoshopToZStudioConverter: { convert: jest.fn(() => ({ converted: true })) },
}));

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { clipboard } from "electron";
import { SceneManagementHandler } from "./SceneManagementHandler";
import { FileUtils } from "../FileUtils";
import { Analytics } from "../Analytics";

let tmp: string;
const dir = (...parts: string[]) => {
  const p = path.join(tmp, ...parts);
  fs.mkdirSync(p, { recursive: true });
  return p;
};
const file = (p: string, content: string | object = "") => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, typeof content === "string" ? content : JSON.stringify(content));
  return p;
};

const win = { webContents: { send: jest.fn() }, isDestroyed: () => false } as any;
const sent = () => win.webContents.send.mock.calls.map((c: any[]) => c[1]);
const drop = (paths: string[]) => SceneManagementHandler.handle({ message: "checkDraggedFiles", payload: paths } as any, win);

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "zstudio-drop-"));
  jest.clearAllMocks();
  jest.spyOn(Analytics, "trackAssetImported").mockImplementation(() => undefined as any);
  jest.spyOn(FileUtils, "makeImagePathsAbsolute").mockImplementation(() => undefined as any);
});
afterEach(() => {
  jest.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("checkDraggedFiles: single assets", () => {
  it("loads a single image", async () => {
    const img = file(path.join(tmp, "hero.png"));
    await drop([img]);
    expect(sent()).toEqual([{ message: "loadImageOrVideo", payload: [img] }]);
    expect(clipboard.clear).toHaveBeenCalled();
  });

  it.each(["jpg", "jpeg", "gif", "webp", "bmp", "mp4", "mov", "webm"])("loads a .%s", async (ext) => {
    const f = file(path.join(tmp, `clip.${ext}`));
    await drop([f]);
    expect(sent()).toEqual([{ message: "loadImageOrVideo", payload: [f] }]);
  });

  it("matches extensions case-insensitively", async () => {
    const f = file(path.join(tmp, "HERO.PNG"));
    await drop([f]);
    expect(sent()[0].payload).toEqual([f]);
  });

  it("ignores unsupported files", async () => {
    await drop([file(path.join(tmp, "notes.txt")), file(path.join(tmp, "doc.pdf"))]);
    expect(sent()).toEqual([]);
  });
});

describe("checkDraggedFiles: multiple assets", () => {
  it("loads several images in one message, in drop order", async () => {
    const a = file(path.join(tmp, "b.png"));
    const b = file(path.join(tmp, "a.png"));
    const c = file(path.join(tmp, "c.mp4"));
    await drop([a, b, c]);
    expect(sent()).toEqual([{ message: "loadImageOrVideo", payload: [a, b, c] }]);
  });

  it("skips unsupported files among supported ones", async () => {
    const a = file(path.join(tmp, "a.png"));
    await drop([file(path.join(tmp, "x.txt")), a]);
    expect(sent()).toEqual([{ message: "loadImageOrVideo", payload: [a] }]);
  });
});

describe("checkDraggedFiles: directories", () => {
  it("loads a particle emitter folder", async () => {
    const d = dir("Sparks");
    file(path.join(d, "sparks.json"), { lifetime: { min: 1, max: 2 }, frequency: 0.1 });
    file(path.join(d, "spark.png"));
    await drop([d]);
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({ message: "loadParticle", payload: { type: "particle", name: "Sparks" } });
  });

  it("loads a bitmap font folder", async () => {
    const d = dir("Font");
    const src = path.join(__dirname, "../../../assets/examples/spaceShooter/bitmapFonts");
    fs.copyFileSync(path.join(src, "LilitaOne_ffffff_90.fnt"), path.join(d, "LilitaOne_ffffff_90.fnt"));
    fs.copyFileSync(path.join(src, "LilitaOne_ffffff_90.png"), path.join(d, "LilitaOne_ffffff_90.png"));
    await drop([d]);
    expect(sent()).toHaveLength(1);
    expect(sent()[0].message).toBe("loadBitmapFont");
  });

  it("loads a Spine export folder", async () => {
    const d = dir("Hero");
    file(path.join(d, "hero.json"), { skeleton: { spine: "4.0" }, skins: [{ name: "default" }], animations: { run: {} } });
    file(path.join(d, "hero.atlas"));
    file(path.join(d, "hero.png"));
    await drop([d]);
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({ message: "loadSpine", payload: { type: "spine", name: "Hero" } });
  });

  it("reports a Spine-like folder with several JSON files instead of guessing", async () => {
    const d = dir("Broken");
    file(path.join(d, "a.json"), { skeleton: {} });
    file(path.join(d, "b.json"), { skeleton: {} });
    await drop([d]);
    expect(sent().some((m: any) => m.message === "loadSpine")).toBe(false);
  });

  it("converts a Photoshop export folder", async () => {
    const d = dir("Psd");
    file(path.join(d, "layout.json"), { PhotoshopToSpine: true, skeleton: {}, bones: [], slots: [], skins: {} });
    file(path.join(d, "images", "bg.png"));
    await drop([d]);
    expect(sent()).toEqual([{ message: "pasteAssetsToClipboard", payload: { converted: true } }]);
  });

  it("imports a folder of numbered frames as an animated sprite, frames in numeric order", async () => {
    const d = dir("Walk");
    const f10 = file(path.join(d, "walk_10.png"));
    const f2 = file(path.join(d, "walk_2.png"));
    const f1 = file(path.join(d, "walk_1.png"));
    await drop([d]);
    expect(sent()).toEqual([{ message: "importAnimatedSprite", payload: [f1, f2, f10] }]);
  });

  it("ignores a folder it doesn't recognise", async () => {
    const d = dir("Misc");
    file(path.join(d, "readme.txt"));
    await drop([d]);
    expect(sent()).toEqual([]);
  });
});

describe("checkDraggedFiles: mixed drops", () => {
  it("handles directories and files dropped together", async () => {
    const walk = dir("Walk");
    file(path.join(walk, "f1.png"));
    file(path.join(walk, "f2.png"));
    const bg = file(path.join(tmp, "bg.png"));
    const fx = dir("Fx");
    file(path.join(fx, "fx.json"), { lifetime: { min: 1, max: 1 }, frequency: 1 });
    file(path.join(fx, "p.png"));
    await drop([walk, bg, fx]);
    expect(sent().map((m: any) => m.message)).toEqual(["importAnimatedSprite", "loadParticle", "loadImageOrVideo"]);
    expect(sent()[2].payload).toEqual([bg]);
  });
});
