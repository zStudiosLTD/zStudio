// Dragging and pasting files onto the stage.
// Runs every case on Electron 31 (File.path) and Electron 32+ (webUtils only).
import "../test-utils/load-renderer";
import * as PIXI from "pixi.js";
import { setupModel } from "../test-utils/model";
import { ELECTRON_MODES, installElectronBridge, makeDropEvent, makeFile, makePasteEvent } from "../test-utils/fileDrop";
import { handleStageDrop, handleStagePaste } from "./FileDropHandlers";
import { HierarchyManager } from "./HierarchyManager";
import { SpriteController } from "./entities/SpriteController";
import { FloatingToolTip } from "./components/FloatingToolTip";
import { FileDragManager } from "./utils/FileDragManager";
import { Model } from "./Model";

const notOverPanel = () => null;
const overPanel = () => ({}) as any;

async function waitFor(check: () => boolean, ms = 2000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error("timed out waiting");
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe.each(ELECTRON_MODES)("stage file drop and paste (%s)", (mode) => {
  let bridge: ReturnType<typeof installElectronBridge>;
  let model: Model;
  const sent = (message: string) => bridge.fromBrowser.mock.calls.map((c: any[]) => c[0]).filter((d: any) => d.message === message);

  beforeEach(() => {
    model = setupModel();
    bridge = installElectronBridge();
    model.electron = bridge;
    jest.spyOn(HierarchyManager.getInstance(), "getTop").mockReturnValue(new PIXI.Container());
    jest.spyOn(FloatingToolTip, "createTooltip").mockImplementation(() => undefined as any);
    jest.spyOn(model, "isInputFocused").mockReturnValue(false);
  });
  afterEach(() => jest.restoreAllMocks());

  describe("drop", () => {
    it("sends a single dropped asset's path to the main process", () => {
      handleStageDrop(makeDropEvent([makeFile("/Users/me/art/hero.png", mode)]), notOverPanel);
      expect(sent("checkDraggedFiles")).toEqual([{ message: "checkDraggedFiles", payload: ["/Users/me/art/hero.png"] }]);
    });

    it("sends every path, in order, when several assets are dropped together", () => {
      const files = ["/a/one.png", "/a/two.jpg", "/a/clip.mp4"].map((p) => makeFile(p, mode));
      handleStageDrop(makeDropEvent(files), notOverPanel);
      expect(sent("checkDraggedFiles")).toEqual([{ message: "checkDraggedFiles", payload: ["/a/one.png", "/a/two.jpg", "/a/clip.mp4"] }]);
    });

    it("sends a dropped directory's path (the main process works out what it holds)", () => {
      handleStageDrop(makeDropEvent([makeFile("/Users/me/fx/explosion", mode)]), notOverPanel);
      expect(sent("checkDraggedFiles")).toEqual([{ message: "checkDraggedFiles", payload: ["/Users/me/fx/explosion"] }]);
    });

    it("sends directories and files dropped together", () => {
      const files = [makeFile("/a/spineBoy", mode), makeFile("/a/bg.png", mode), makeFile("/a/walkFrames", mode)];
      handleStageDrop(makeDropEvent(files), notOverPanel);
      expect(sent("checkDraggedFiles")[0].payload).toEqual(["/a/spineBoy", "/a/bg.png", "/a/walkFrames"]);
    });

    it("keeps Windows paths intact", () => {
      handleStageDrop(makeDropEvent([makeFile("C:\\Users\\me\\art\\hero.png", mode)]), notOverPanel);
      expect(sent("checkDraggedFiles")[0].payload).toEqual(["C:\\Users\\me\\art\\hero.png"]);
    });

    it("never sends an undefined or empty path", () => {
      handleStageDrop(makeDropEvent([makeFile("/a/one.png", mode), makeFile("/a/two.png", mode)]), notOverPanel);
      for (const p of sent("checkDraggedFiles")[0].payload) {
        expect(typeof p).toBe("string");
        expect(p.length).toBeGreaterThan(0);
      }
    });

    it("records where the drop happened", () => {
      handleStageDrop(makeDropEvent([makeFile("/a/one.png", mode)], 321, 654), notOverPanel);
      expect(model.mouseX).toBe(321);
      expect(model.mouseY).toBe(654);
    });

    it("does not import onto the stage when dropped over a panel", () => {
      handleStageDrop(makeDropEvent([makeFile("/a/one.png", mode)]), overPanel);
      expect(sent("checkDraggedFiles")).toEqual([]);
    });

    it("refuses to add an asset inside an image, particle or Spine asset", () => {
      jest.spyOn(SpriteController, "containsSprite").mockReturnValue(true);
      handleStageDrop(makeDropEvent([makeFile("/a/one.png", mode)]), notOverPanel);
      expect(sent("checkDraggedFiles")).toEqual([]);
      expect(FloatingToolTip.createTooltip).toHaveBeenCalledWith("floatingToolTip.cannot_add_asset_inside_asset");
    });

    it("does nothing when the drop carries no files", () => {
      handleStageDrop(makeDropEvent([]), notOverPanel);
      expect(bridge.fromBrowser).not.toHaveBeenCalled();
    });

    it("hands the dropped files to an inspector drop target under the pointer", () => {
      const target = new PIXI.Container();
      jest.spyOn(target, "getBounds").mockReturnValue(new PIXI.Rectangle(0, 0, 200, 50));
      const onFiles = jest.fn();
      FileDragManager.getInstance().addTarget(target, onFiles);
      const file = makeFile("/a/replacement.png", mode);
      handleStageDrop(makeDropEvent([file], 10, 10), overPanel);
      expect(onFiles).toHaveBeenCalledTimes(1);
      expect(onFiles.mock.calls[0][0][0]).toBe(file);
      (target as any).removeAllListeners();
    });

    it("does not call a drop target the pointer is not over", () => {
      const target = new PIXI.Container();
      jest.spyOn(target, "getBounds").mockReturnValue(new PIXI.Rectangle(0, 0, 200, 50));
      const onFiles = jest.fn();
      FileDragManager.getInstance().addTarget(target, onFiles);
      handleStageDrop(makeDropEvent([makeFile("/a/x.png", mode)], 500, 500), overPanel);
      expect(onFiles).not.toHaveBeenCalled();
      (target as any).removeAllListeners();
    });
  });

  describe("paste", () => {
    it("imports a file copied in Finder/Explorer by its path, then clears the clipboard", () => {
      handleStagePaste(makePasteEvent([makeFile("/Users/me/art/hero.png", mode)]), notOverPanel);
      expect(sent("checkDraggedFiles")).toEqual([{ message: "checkDraggedFiles", payload: ["/Users/me/art/hero.png"] }]);
      expect(sent("clearClipboard")).toHaveLength(1);
    });

    it("imports several copied files and folders", () => {
      const files = [makeFile("/a/one.png", mode), makeFile("/a/particles", mode)];
      handleStagePaste(makePasteEvent(files), notOverPanel);
      expect(sent("checkDraggedFiles")[0].payload).toEqual(["/a/one.png", "/a/particles"]);
    });

    it("saves an image copied from a browser (no file on disk) as data", async () => {
      handleStagePaste(makePasteEvent([makeFile("", mode, { type: "image/png", content: "png-bytes" })]), notOverPanel);
      await waitFor(() => sent("savePastedImages").length > 0);
      expect(sent("checkDraggedFiles")).toEqual([]);
      const [dataUrl] = sent("savePastedImages")[0].payload;
      expect(dataUrl).toMatch(/^data:image\/png;base64,/);
    });

    it("splits a paste of disk files and browser images", async () => {
      const files = [makeFile("/a/one.png", mode), makeFile("", mode, { type: "image/png" })];
      handleStagePaste(makePasteEvent(files), notOverPanel);
      expect(sent("checkDraggedFiles")[0].payload).toEqual(["/a/one.png"]);
      await waitFor(() => sent("savePastedImages").length > 0);
      expect(sent("savePastedImages")[0].payload).toHaveLength(1);
    });

    it("leaves pasting to a focused text input", () => {
      (model.isInputFocused as jest.Mock).mockReturnValue(true);
      handleStagePaste(makePasteEvent([makeFile("/a/one.png", mode)]), notOverPanel);
      expect(bridge.fromBrowser).not.toHaveBeenCalled();
    });
  });
});
