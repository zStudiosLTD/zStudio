/** @jest-environment node */
jest.mock("electron", () => require("../test-utils/mocks/electron"));

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { dialog } from "electron";
import { FileUtils } from "./FileUtils";
import { userDataDir } from "../test-utils/mocks/electron";

// Each test gets a fresh temp folder to build fake asset directories in.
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

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "zstudio-fileutils-"));
  jest.clearAllMocks();
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("FileUtils", () => {
  it.each([
    ["a.png", true], ["A.JPG", true], ["clip.mp4", true], ["x.webm", true],
    ["scene.json", false], ["font.fnt", false], ["noext", false],
  ])("isImageOrVideo(%p) = %p", (f, expected) => {
    expect(FileUtils.isImageOrVideo(f)).toBe(expected);
  });

  it.each([
    ["/a/b/c.png", "/a/b/"],
    ["C:\\a\\b\\c.png", "C:\\a\\b\\"],
    ["c.png", ""],
  ])("getDirectoryPath(%p) = %p", (p, expected) => {
    expect(FileUtils.getDirectoryPath(p)).toBe(expected);
  });

  describe("checkIfBitmapFontDirectory", () => {
    it("parses a text-format .fnt (face name + chars)", async () => {
      const d = dir("Digits");
      file(path.join(d, "digits.fnt"), 'info face="Score" size=32\ncommon lineHeight=32\nchars count=2\nchar id=48 x=0\nchar id=49 x=10\n');
      file(path.join(d, "digits.png"));
      const r = await FileUtils.checkIfBitmapFontDirectory(d);
      expect(r).toMatchObject({ type: "bitmapFontLocked", fontName: "Score", name: "Digits", text: "01" });
      expect(r!.fntPath).toBe(path.join(d, "digits.fnt"));
    });

    it("handles single-line text .fnt files", async () => {
      const d = dir("OneLine");
      file(path.join(d, "f.fnt"), 'info face="Tiny" size=8 common lineHeight=8 chars count=1 char id=50 x=0');
      file(path.join(d, "f.png"));
      expect(await FileUtils.checkIfBitmapFontDirectory(d)).toMatchObject({ fontName: "Tiny", text: "2" });
    });

    it("parses an XML .fnt and uses a placeholder preview when it has letters", async () => {
      const d = dir("Letters");
      file(path.join(d, "f.fnt"), '<?xml version="1.0"?><font><info face="Title"/><chars count="2"><char id="65"/><char id="66"/></chars></font>');
      file(path.join(d, "f.png"));
      expect(await FileUtils.checkIfBitmapFontDirectory(d)).toMatchObject({ fontName: "Title", text: "my textfield" });
    });

    it("returns null without both a .fnt and a .png, or for a missing folder", async () => {
      const d = dir("Half");
      file(path.join(d, "f.fnt"), 'info face="x"');
      expect(await FileUtils.checkIfBitmapFontDirectory(d)).toBeNull();
      expect(await FileUtils.checkIfBitmapFontDirectory(path.join(tmp, "nope"))).toBeNull();
    });

    it("returns null for malformed XML", async () => {
      const d = dir("Bad");
      jest.spyOn(console, "error").mockImplementation(() => {});
      file(path.join(d, "f.fnt"), "<font><info");
      file(path.join(d, "f.png"));
      expect(await FileUtils.checkIfBitmapFontDirectory(d)).toBeNull();
    });
  });

  describe("checkIfParticleDirectory", () => {
    it("recognizes a particle emitter config", () => {
      const d = dir("Sparks");
      file(path.join(d, "sparks.json"), { lifetime: { min: 1, max: 2 }, frequency: 0.1 });
      file(path.join(d, "spark.png"));
      const r = FileUtils.checkIfParticleDirectory(d)!;
      expect(r).toMatchObject({ type: "particle", name: "Sparks", emitterConfig: { frequency: 0.1 } });
      expect(r.pngPaths).toEqual([path.join(d, "spark.png")]);
    });

    it.each([
      ["no png", { "a.json": { lifetime: 1, frequency: 1 } }],
      ["not an emitter", { "a.json": { foo: 1 }, "a.png": "" }],
      ["invalid json", { "a.json": "{", "a.png": "" }],
    ])("returns null for %s", (_l, files: any) => {
      const d = dir("P");
      for (const [n, c] of Object.entries(files)) file(path.join(d, n), c as any);
      expect(FileUtils.checkIfParticleDirectory(d)).toBeNull();
    });
  });

  describe("checkIfAnimatedSpriteDirectory", () => {
    it("returns frames sorted numerically", () => {
      const d = dir("Run");
      ["run10.png", "run2.png", "run1.png"].forEach((n) => file(path.join(d, n)));
      expect(FileUtils.checkIfAnimatedSpriteDirectory(d)).toEqual(["run1.png", "run2.png", "run10.png"].map((n) => path.join(d, n)));
    });

    it.each([
      ["a single frame", ["run1.png"]],
      ["mixed prefixes", ["run1.png", "walk2.png"]],
      ["a non-image file", ["run1.png", "run2.txt"]],
      ["no numeric suffix", ["run1.png", "run.png"]],
    ])("rejects %s", (_l, names) => {
      const d = dir("A");
      names.forEach((n) => file(path.join(d, n)));
      expect(FileUtils.checkIfAnimatedSpriteDirectory(d)).toBeNull();
    });

    it("rejects folders with subfolders", () => {
      const d = dir("A");
      file(path.join(d, "a1.png"));
      dir("A", "sub");
      expect(FileUtils.checkIfAnimatedSpriteDirectory(d)).toBeNull();
    });
  });

  describe("checkIfSpineDirectory", () => {
    const skeleton = { skeleton: { spine: "4.0" }, skins: [{ name: "default" }, { name: "red" }], animations: { run: {}, idle: {} } };

    it("recognizes a Spine export and lists animations and skins", () => {
      const d = dir("Hero");
      file(path.join(d, "hero.json"), skeleton);
      file(path.join(d, "hero.atlas"));
      file(path.join(d, "hero.png"));
      const { data, result } = FileUtils.checkIfSpineDirectory(d);
      expect(result).toBe("Success");
      expect(data).toMatchObject({ type: "spine", name: "Hero", spineAtlas: path.join(d, "hero.atlas"), skins: ["default", "red"] });
      expect(data!.animations.sort()).toEqual(["idle", "run"]);
      expect(data!.pngFiles).toEqual([path.join(d, "hero.png")]);
    });

    it("also accepts animations given as an array of {name}", () => {
      const d = dir("Hero");
      file(path.join(d, "hero.json"), { ...skeleton, animations: [{ name: "jump" }] });
      file(path.join(d, "hero.png"));
      expect(FileUtils.checkIfSpineDirectory(d).data!.animations).toEqual(["jump"]);
    });

    it("finds PNGs in an images/ subfolder and tolerates a missing atlas", () => {
      const d = dir("Hero");
      file(path.join(d, "hero.json"), skeleton);
      file(path.join(d, "images", "arm.png"));
      const { data } = FileUtils.checkIfSpineDirectory(d);
      expect(data!.pngFiles).toEqual([path.join(d, "images", "arm.png")]);
      expect(data!.spineAtlas).toBe("");
    });

    it.each([
      ["No JSON file found", {}],
      ["Multiple JSON files", { "a.json": skeleton, "b.json": skeleton }],
      ["Failed to parse JSON file", { "a.json": "{" }],
      ["Not a valid Spine JSON file", { "a.json": { foo: 1 } }],
      ["Photoshop export detected", { "a.json": { ...skeleton, PhotoshopToSpine: true } }],
      ["No PNG files found", { "a.json": skeleton }],
    ])("reports %p", (msg, files: any) => {
      const d = dir("S");
      for (const [n, c] of Object.entries(files)) file(path.join(d, n), c as any);
      const r = FileUtils.checkIfSpineDirectory(d);
      expect(r.data).toBeNull();
      expect(r.result).toContain(msg);
    });
  });

  describe("checkIfPhotoshopDirectory", () => {
    const psd = { PhotoshopToSpine: true, bones: [], slots: [], skins: {} };

    it("accepts a single json used for both orientations", () => {
      const d = dir("Psd");
      file(path.join(d, "layout.json"), psd);
      file(path.join(d, "images", "bg.png"));
      const { data, result } = FileUtils.checkIfPhotoshopDirectory(d);
      expect(result).toBe("Success");
      expect(data!.portraitJsonPath).toBe(data!.landscapeJsonPath);
      expect(data!.pngFiles).toEqual([path.join(d, "images", "bg.png")]);
    });

    it("picks portrait/landscape files by name", () => {
      const d = dir("Psd");
      file(path.join(d, "Landscape.json"), psd);
      file(path.join(d, "Portrait.json"), psd);
      file(path.join(d, "images", "bg.png"));
      const { data } = FileUtils.checkIfPhotoshopDirectory(d);
      expect(data!.portraitJsonPath).toBe(path.join(d, "Portrait.json"));
      expect(data!.landscapeJsonPath).toBe(path.join(d, "Landscape.json"));
    });

    it.each([
      ['"images" directory', { "a.json": psd }],
      ["No valid Photoshop JSON", { "a.json": psd, "b.json": psd, "images/x.png": "" }],
      ["missing PhotoshopToSpine", { "a.json": { bones: [] }, "images/x.png": "" }],
    ])("reports %p", (msg, files: any) => {
      const d = dir("Psd");
      for (const [n, c] of Object.entries(files)) file(path.join(d, n), c as any);
      const r = FileUtils.checkIfPhotoshopDirectory(d);
      expect(r.data).toBeNull();
      expect(r.result).toContain(msg);
    });
  });

  describe("isValidSceneFile", () => {
    it("requires an existing .json with templates and resolution", () => {
      expect(FileUtils.isValidSceneFile(file(path.join(tmp, "ok.json"), { templates: {}, resolution: { x: 1, y: 1 } }))).toBe(true);
      expect(FileUtils.isValidSceneFile(file(path.join(tmp, "partial.json"), { templates: {} }))).toBe(false);
      expect(FileUtils.isValidSceneFile(file(path.join(tmp, "bad.json"), "{"))).toBe(false);
      expect(FileUtils.isValidSceneFile(file(path.join(tmp, "s.txt"), { templates: {}, resolution: {} }))).toBe(false);
      expect(FileUtils.isValidSceneFile(path.join(tmp, "missing.json"))).toBe(false);
    });
  });

  describe("userData persistence", () => {
    afterEach(() => {
      for (const f of ["pastScenes.json", "defaultFont.json", "openai_api_key.json", "panelPositions.json"]) {
        fs.rmSync(path.join(userDataDir, f), { force: true });
      }
    });

    it("past scenes round-trip, dropping duplicates and invalid scenes", async () => {
      const good = file(path.join(tmp, "good.json"), { templates: {}, resolution: {} });
      await FileUtils.savePastScenes([good, good, path.join(tmp, "gone.json")]);
      expect(await FileUtils.loadPastScenes()).toEqual([good]);
    });

    it("loadPastScenes returns [] with no file or a corrupt file", async () => {
      expect(await FileUtils.loadPastScenes()).toEqual([]);
      jest.spyOn(console, "error").mockImplementation(() => {});
      fs.writeFileSync(path.join(userDataDir, "pastScenes.json"), "{");
      expect(await FileUtils.loadPastScenes()).toEqual([]);
    });

    it("default font round-trips and defaults to {}", async () => {
      expect(await FileUtils.loadDefaultFont()).toEqual({});
      await FileUtils.saveDefaultFont({ fontFamily: "Arial", fontSize: 12 });
      expect(await FileUtils.loadDefaultFont()).toEqual({ fontFamily: "Arial", fontSize: 12 });
    });

    it("savePanelPositions writes JSON to userData", async () => {
      await FileUtils.savePanelPositions({ timeline: { x: 1 } });
      expect(JSON.parse(fs.readFileSync(path.join(userDataDir, "panelPositions.json"), "utf-8"))).toEqual({ timeline: { x: 1 } });
    });

    describe("OpenAI API key", () => {
      beforeEach(() => jest.spyOn(console, "warn").mockImplementation(() => {}));
      const valid = "sk-" + "a".repeat(45);

      it("returns a saved key that looks valid", () => {
        FileUtils.saveOpenAiApiKey(valid);
        expect(FileUtils.getOpenAiApiKey()).toBe(valid);
      });

      it.each(["", "   ", "not-a-key", "sk-short"])("rejects %p", (k) => {
        FileUtils.saveOpenAiApiKey(k);
        expect(FileUtils.getOpenAiApiKey()).toBeNull();
      });

      it("returns null with no key file", () => {
        expect(FileUtils.getOpenAiApiKey()).toBeNull();
      });
    });

    it("deleteLegacyChatApiKeys removes old per-provider key files", () => {
      const legacy = ["claude", "openai", "gemini"].map((p) => file(path.join(userDataDir, `chat_api_key_${p}.json`), "{}"));
      FileUtils.deleteLegacyChatApiKeys();
      legacy.forEach((p) => expect(fs.existsSync(p)).toBe(false));
    });
  });

  describe("makeImagePathsRelative / makeImagePathsAbsolute", () => {
    it("round-trips asset paths through scene-relative form", () => {
      const sceneDir = dir("project");
      const scenePath = path.join(sceneDir, "scene.json");
      const img = file(path.join(sceneDir, "images", "bg.png"));
      const spineJson = file(path.join(sceneDir, "hero", "hero.json"), "{}");
      const spinePng = file(path.join(sceneDir, "hero", "hero.png"));
      const frame = file(path.join(sceneDir, "run", "run1.png"));
      const scene: any = {
        templates: {
          T: {
            children: [
              { type: "img", filePath: img },
              { type: "spine", spineJson, pngFiles: [spinePng] },
              { type: "animatedSprite", framePaths: [frame] },
            ],
          },
        },
      };
      FileUtils.makeImagePathsRelative(scene, scenePath);
      const [i, s, a] = scene.templates.T.children;
      expect(i.filePath).toBe(path.join("images", "bg.png"));
      expect(s.spineJson).toBe(path.join("hero", "hero.json"));
      expect(s.pngFiles).toEqual([path.join("hero", "hero.png")]);
      expect(a.framePaths).toEqual([path.join("run", "run1.png")]);

      FileUtils.makeImagePathsAbsolute(scene, scenePath);
      expect(i.filePath).toBe(img);
      expect(s.pngFiles).toEqual([spinePng]);
      expect(a.framePaths).toEqual([frame]);
    });

    it("drops (and reports) missing spine pngs and frames when making absolute", () => {
      const scenePath = path.join(dir("p"), "scene.json");
      const scene: any = {
        templates: { T: { children: [
          { type: "spine", pngFiles: ["gone.png"] },
          { type: "animatedSprite", framePaths: ["gone1.png", ""] },
        ] } },
      };
      FileUtils.makeImagePathsAbsolute(scene, scenePath);
      expect(scene.templates.T.children[0].pngFiles).toEqual([]);
      expect(scene.templates.T.children[1].framePaths).toEqual([]);
      expect(dialog.showMessageBox).toHaveBeenCalledTimes(2);
    });

    it("finds a spine png moved into an images/ subfolder", () => {
      const sceneDir = dir("p");
      const moved = file(path.join(sceneDir, "images", "arm.png"));
      const scene: any = { templates: { T: { children: [{ type: "spine", pngFiles: ["arm.png"] }] } } };
      FileUtils.makeImagePathsAbsolute(scene, path.join(sceneDir, "scene.json"));
      expect(scene.templates.T.children[0].pngFiles).toEqual([moved]);
    });

    it("strips absolute particle texture paths down to names in the emitter json", () => {
      const sceneDir = dir("p");
      const json = file(path.join(sceneDir, "fx", "fx.json"), {
        behaviors: [
          { type: "textureSingle", config: { texture: "/abs/path/spark.png" } },
          { type: "textureRandom", config: { textures: ["/a/one.png", "two"] } },
          { type: "animatedSingle", config: { anim: { textures: [{ texture: "/a/f1.png", count: 2 }] } } },
          { type: "animatedRandom", config: { anims: [{ textures: ["/a/g1.png"] }] } },
        ],
      });
      const png = file(path.join(sceneDir, "fx", "spark.png"));
      const scene: any = { templates: { T: { children: [{ type: "particle", jsonPath: json, pngPaths: [png] }] } } };
      FileUtils.makeImagePathsRelative(scene, path.join(sceneDir, "scene.json"));
      const b = JSON.parse(fs.readFileSync(json, "utf-8")).behaviors;
      expect(b[0].config.texture).toBe("spark");
      expect(b[1].config.textures).toEqual(["one", "two"]);
      expect(b[2].config.anim.textures).toEqual([{ texture: "f1", count: 2 }]);
      expect(b[3].config.anims[0].textures).toEqual(["g1"]);
      expect(scene.templates.T.children[0].pngPaths).toEqual([path.join("fx", "spark.png")]);
    });
  });

  describe("validateAllSpineFiles", () => {
    it("refreshes each spine child's png list from disk (root or images/)", () => {
      const base = dir("scene");
      file(path.join(base, "Hero", "hero.png"));
      file(path.join(base, "Boss", "images", "boss.png"));
      const scene: any = { templates: { T: { children: [
        { type: "spine", name: "Hero", pngFiles: [] },
        { type: "spine", name: "Boss", pngFiles: [] },
        { type: "spine", name: "Missing", pngFiles: ["keep.png"] },
      ] } } };
      FileUtils.validateAllSpineFiles(scene, base);
      const [hero, boss, missing] = scene.templates.T.children;
      expect(hero.pngFiles).toEqual([path.join("Hero", "hero.png")]);
      expect(boss.pngFiles).toEqual([path.join("Boss", "images", "boss.png")]);
      expect(missing.pngFiles).toEqual(["keep.png"]);
    });
  });

  describe("copyOveAllImages", () => {
    let dir: string;
    const art = (rel: string, content: string) => { const f = path.join(dir, "art", rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, content); return f; };
    const scene = (...paths: string[]) => ({ templates: { T: { children: paths.map((filePath) => ({ type: "img", filePath })) } } }) as any;
    const saved = (s: any) => s.templates.T.children.map((c: any) => fs.readFileSync(c.filePath, "utf8"));
    beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "copy-images-")); });
    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

    it("keeps different files that share a name apart", () => {
      const s = scene(art("Green/button.png", "green"), art("Grey/button.png", "grey"), art("Red/button.png", "red"));
      FileUtils.copyOveAllImages(s, dir);
      expect(saved(s)).toEqual(["green", "grey", "red"]);
      expect(fs.readdirSync(path.join(dir, "images")).sort()).toEqual(["button.png", "button_2.png", "button_3.png"]);
    });

    it("copies a file used twice only once", () => {
      const f = art("a/x.png", "x");
      const s = scene(f, f);
      FileUtils.copyOveAllImages(s, dir);
      expect(fs.readdirSync(path.join(dir, "images"))).toEqual(["x.png"]);
      expect(saved(s)).toEqual(["x", "x"]);
    });

    it("treats names differing only by case as the same, for case-insensitive disks", () => {
      const s = scene(art("a/Icon.png", "one"), art("b/icon.png", "two"));
      FileUtils.copyOveAllImages(s, dir);
      expect(saved(s)).toEqual(["one", "two"]);
    });

    it("gives stable names when saved again from images/", () => {
      const s = scene(art("Green/button.png", "green"), art("Grey/button.png", "grey"));
      FileUtils.copyOveAllImages(s, dir);
      const first = s.templates.T.children.map((c: any) => c.filePath);
      FileUtils.copyOveAllImages(s, dir);
      expect(s.templates.T.children.map((c: any) => c.filePath)).toEqual(first);
      expect(saved(s)).toEqual(["green", "grey"]);
    });
  });
});
