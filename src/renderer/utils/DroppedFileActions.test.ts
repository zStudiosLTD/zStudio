// Inspector drop targets: an image dropped on the Sprite inspector's path field, and a
// font JSON dropped on (or picked with) the Text inspector's "Load font JSON" button.
import "../../test-utils/load-renderer";
import * as PIXI from "pixi.js";
import { ELECTRON_MODES, installElectronBridge, makeFile, makeFileList } from "../../test-utils/fileDrop";
import { loadFontJsonFromFile, replaceSpriteImageFromDrop } from "./DroppedFileActions";
import { LoaderUtils } from "./LoaderUtils";

describe.each(ELECTRON_MODES)("inspector drop targets (%s)", (mode) => {
  beforeEach(() => {
    installElectronBridge();
    jest.spyOn(LoaderUtils, "replaceImage").mockResolvedValue(undefined);
    jest.spyOn(LoaderUtils, "loadTextJson").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  describe("Sprite inspector: drop an image to replace the sprite's image", () => {
    it("replaces the image with the dropped file's path", () => {
      const sprite = new PIXI.Sprite();
      const done = jest.fn();
      replaceSpriteImageFromDrop(makeFileList([makeFile("/Users/me/art/new.png", mode)]), sprite, done);
      expect(LoaderUtils.replaceImage).toHaveBeenCalledWith("/Users/me/art/new.png", sprite, done);
    });

    it("uses the first file when several are dropped", () => {
      const sprite = new PIXI.Sprite();
      const files = makeFileList([makeFile("/a/first.png", mode), makeFile("/a/second.png", mode)]);
      replaceSpriteImageFromDrop(files, sprite, jest.fn());
      expect(LoaderUtils.replaceImage).toHaveBeenCalledTimes(1);
      expect((LoaderUtils.replaceImage as jest.Mock).mock.calls[0][0]).toBe("/a/first.png");
    });

    it("does nothing for an empty drop", () => {
      replaceSpriteImageFromDrop(makeFileList([]), new PIXI.Sprite(), jest.fn());
      expect(LoaderUtils.replaceImage).not.toHaveBeenCalled();
    });
  });

  describe("Text inspector: load a font-style JSON", () => {
    const tc = {} as any;

    it("loads a dropped .json by its path", () => {
      const cb = jest.fn();
      loadFontJsonFromFile(makeFile("/Users/me/fonts/title.json", mode), tc, cb);
      expect(LoaderUtils.loadTextJson).toHaveBeenCalledWith("/Users/me/fonts/title.json", tc, cb);
    });

    it("accepts a .json whose MIME type the OS didn't report", () => {
      loadFontJsonFromFile(makeFile("/a/style.json", mode, { type: "" }), tc, jest.fn());
      expect((LoaderUtils.loadTextJson as jest.Mock).mock.calls[0][0]).toBe("/a/style.json");
    });

    it("ignores files that aren't JSON", () => {
      loadFontJsonFromFile(makeFile("/a/font.ttf", mode), tc, jest.fn());
      expect(LoaderUtils.loadTextJson).not.toHaveBeenCalled();
    });
  });
});
