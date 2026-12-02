/** @jest-environment node */
jest.mock("electron", () => require("../test-utils/mocks/electron"));

import { ipcMain, BrowserWindow } from "electron";
import { ValidationUtils } from "./ValidationUtils";
import { SceneData, ValidationNode } from "../Interfaces";

const inst = (instanceName: string, name: string, type = "container", extra: any = {}) =>
  ({ instanceName, name, type, ...extra } as any);

const scene = (stageChildren: any[], templates: Record<string, any[]> = {}): SceneData =>
  ({
    stage: { children: stageChildren },
    templates: Object.fromEntries(Object.entries(templates).map(([k, v]) => [k, { children: v }])),
  } as any);

const missing = (oldScene: SceneData, newScene: SceneData) => {
  const out: string[] = [];
  ValidationUtils.findMissingObjectsInNewScene(oldScene.stage!.children, newScene.stage!.children, oldScene, newScene, out);
  return out;
};

const node = (id: string, type = "container", children: ValidationNode[] = [], extra: Partial<ValidationNode> = {}): ValidationNode =>
  ({ id, type, children, ...extra });

describe("ValidationUtils", () => {
  afterEach(() => jest.clearAllMocks());

  describe("find", () => {
    it("matches on both instance name and template name", () => {
      const children = [inst("a", "T1"), inst("a", "T2")];
      expect(ValidationUtils.find("a", "T2", children)).toBe(children[1]);
      expect(ValidationUtils.find("a", "T3", children)).toBeNull();
    });
  });

  describe("findMissingObjectsInNewScene", () => {
    it("reports nothing for identical scenes", () => {
      const s = scene([inst("btn", "Button")], { Button: [inst("label", "Label")] });
      expect(missing(s, s)).toEqual([]);
    });

    it("reports a removed instance", () => {
      expect(missing(scene([inst("btn", "Button")]), scene([]))).toEqual(["btn Button"]);
    });

    it("reports a type change", () => {
      expect(missing(scene([inst("a", "A", "container")]), scene([inst("a", "A", "sprite")]))).toEqual([
        "a A (type changed from container to sprite)",
      ]);
    });

    it("recurses into template children", () => {
      const oldS = scene([inst("btn", "Button")], { Button: [inst("label", "Label"), inst("icon", "Icon")] });
      const newS = scene([inst("btn", "Button")], { Button: [inst("label", "Label")] });
      expect(missing(oldS, newS)).toEqual(["icon Icon"]);
    });

    it("reports Spine animations that disappeared", () => {
      const oldS = scene([inst("hero", "Hero", "spine", { animations: ["run", "idle"], skins: [] })]);
      const newS = scene([inst("hero", "Hero", "spine", { animations: ["idle"], skins: [] })]);
      expect(missing(oldS, newS)).toEqual(["hero Hero (missing animation: run)"]);
    });

    // Regression: the skin check used to compare new→old (reversed vs animations), so
    // removed skins landed under "New objects added" and added skins under "missing".
    it("reports Spine skins that disappeared", () => {
      const oldS = scene([inst("hero", "Hero", "spine", { animations: [], skins: ["red", "blue"] })]);
      const newS = scene([inst("hero", "Hero", "spine", { animations: [], skins: ["red"] })]);
      expect(missing(oldS, newS)).toEqual(["hero Hero (missing skin: blue)"]);
    });
  });

  describe("findSceneChanges", () => {
    it("lists removed and added objects without opening a window", () => {
      const changes = ValidationUtils.findSceneChanges(scene([inst("a", "A")]), scene([inst("b", "B")]));
      expect(changes.removed).toHaveLength(1);
      expect(changes.removed[0]).toContain("a");
      expect(changes.added).toHaveLength(1);
      expect(changes.added[0]).toContain("b");
      expect(BrowserWindow).not.toHaveBeenCalled();
    });

    it("is empty when nothing changed", () => {
      const s = scene([inst("a", "A")]);
      expect(ValidationUtils.findSceneChanges(s, s)).toEqual({ removed: [], added: [] });
    });
  });

  describe("validateScene", () => {
    it("lists a removed skin as missing and an added skin as new", async () => {
      (ipcMain.once as jest.Mock).mockImplementation((_c, cb) => setTimeout(() => cb({}, true), 0));
      await ValidationUtils.validateScene(
        scene([inst("hero", "Hero", "spine", { animations: [], skins: ["red", "blue"] })]),
        scene([inst("hero", "Hero", "spine", { animations: [], skins: ["red", "green"] })])
      );
      const win = (BrowserWindow as unknown as jest.Mock).mock.results[0].value;
      const html = decodeURIComponent(win.loadURL.mock.calls[0][0]);
      const [missingPart, addedPart] = html.split("New objects added in new scene");
      expect(missingPart).toContain("missing skin: blue");
      expect(addedPart).toContain("missing skin: green");
    });

    it("returns true without a dialog when nothing changed", async () => {
      const s = scene([inst("a", "A")]);
      await expect(ValidationUtils.validateScene(s, s)).resolves.toBe(true);
      expect(BrowserWindow).not.toHaveBeenCalled();
    });

    it("shows a summary dialog on changes and resolves with the user's answer", async () => {
      (ipcMain.once as jest.Mock).mockImplementation((_channel, cb) => setTimeout(() => cb({}, false), 0));
      const result = await ValidationUtils.validateScene(scene([inst("a", "A")]), scene([inst("b", "B")]));
      expect(result).toBe(false);
      const win = (BrowserWindow as unknown as jest.Mock).mock.results[0].value;
      const html = decodeURIComponent(win.loadURL.mock.calls[0][0]);
      expect(html).toContain("Objects missing in new scene");
      expect(html).toContain("a A");
      expect(html).toContain("New objects added in new scene");
      expect(html).toContain("b B");
    });

    it("escapes HTML in object names", async () => {
      (ipcMain.once as jest.Mock).mockImplementation((_c, cb) => setTimeout(() => cb({}, true), 0));
      await ValidationUtils.validateScene(scene([inst("<script>", "A")]), scene([]));
      const win = (BrowserWindow as unknown as jest.Mock).mock.results[0].value;
      const html = decodeURIComponent(win.loadURL.mock.calls[0][0]);
      expect(html).toContain("&lt;script&gt;");
    });

    it("fails open (returns true) on malformed input", async () => {
      await expect(ValidationUtils.validateScene(null as any, null as any)).resolves.toBe(true);
    });
  });

  describe("isValidValidationFile", () => {
    it("accepts a well-formed ValidationNode tree", () => {
      expect(ValidationUtils.isValidValidationFile([node("a", "container", [node("b")])])).toBe(true);
      expect(ValidationUtils.isValidValidationFile([])).toBe(true);
    });

    it.each([
      ["non-array", {}],
      ["missing id", [{ type: "x", children: [] }]],
      ["non-string type", [{ id: "a", type: 1, children: [] }]],
      ["missing children", [{ id: "a", type: "x" }]],
      ["bad nested node", [{ id: "a", type: "x", children: [null] }]],
    ])("rejects %s", (_label, json) => {
      expect(ValidationUtils.isValidValidationFile(json)).toBe(false);
    });
  });

  describe("compareValidationTrees", () => {
    const compare = (expected: ValidationNode[], actual: ValidationNode[]) => {
      const r = { missing: [] as string[], extra: [] as string[], typeChanged: [] as string[], spine: [] as string[] };
      ValidationUtils.compareValidationTrees(expected, actual, "", r.missing, r.extra, r.typeChanged, r.spine);
      return r;
    };

    it("finds nothing for identical trees", () => {
      const t = [node("a", "container", [node("b")])];
      expect(compare(t, t)).toEqual({ missing: [], extra: [], typeChanged: [], spine: [] });
    });

    it("reports missing and extra nodes with dotted paths", () => {
      const r = compare([node("a", "container", [node("b")])], [node("a", "container", [node("c")])]);
      expect(r.missing).toEqual(["a.b"]);
      expect(r.extra).toEqual(["a.c"]);
    });

    it("reports type changes", () => {
      expect(compare([node("a", "btn")], [node("a", "container")]).typeChanged).toEqual(["a (expected btn, found container)"]);
    });

    it("reports missing spine animations and skins", () => {
      const r = compare(
        [node("hero", "container", [], { animations: ["run"], skins: ["red"] })],
        [node("hero", "container", [], {})]
      );
      expect(r.spine).toEqual(["hero (missing animation: run)", "hero (missing skin: red)"]);
    });
  });

  describe("validateSceneStructure", () => {
    const reportText = () => {
      const win = (BrowserWindow as unknown as jest.Mock).mock.results[0].value;
      return decodeURIComponent(win.loadURL.mock.calls[0][0]);
    };
    beforeEach(() => (ipcMain.once as jest.Mock).mockImplementation((_c, cb) => setTimeout(() => cb(), 0)));

    it("shows a 'no mismatches' report when trees match", async () => {
      await ValidationUtils.validateSceneStructure([node("a")], [node("a")]);
      expect(reportText()).toContain("No mismatches found");
    });

    it("lists every category of mismatch", async () => {
      await ValidationUtils.validateSceneStructure(
        [node("a", "btn", [], { animations: ["x"] }), node("gone")],
        [node("a", "container"), node("new")]
      );
      const html = reportText();
      expect(html).toContain("Missing instances");
      expect(html).toContain("Type changed");
      expect(html).toContain("Missing Spine animations/skins");
      expect(html).toContain("New instances");
    });
  });

  describe("fullscreen handling", () => {
    it("leaves fullscreen before showing a dialog and restores it afterwards", async () => {
      jest.useFakeTimers();
      (ipcMain.once as jest.Mock).mockImplementation((_c, cb) => setTimeout(() => cb(), 0));
      const parent: any = {
        isDestroyed: () => false,
        isFullScreen: () => true,
        setFullScreen: jest.fn(),
        focus: jest.fn(),
        once: jest.fn(),
        removeListener: jest.fn(),
        getBounds: () => ({ x: 100, y: 100, width: 1000, height: 800 }),
      };
      const p = ValidationUtils.showReport("t", ["s"], parent);
      await jest.runAllTimersAsync();
      await p;
      jest.useRealTimers();
      expect(parent.setFullScreen.mock.calls).toEqual([[false], [true]]);
      expect(parent.focus).toHaveBeenCalled();
      // dialog is centered over the parent
      expect((BrowserWindow as unknown as jest.Mock).mock.calls[0][0]).toMatchObject({ parent, x: 290, y: 250 });
    });
  });
});
