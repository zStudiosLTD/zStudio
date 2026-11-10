/** @jest-environment node */
jest.mock("electron", () => require("../test-utils/mocks/electron"));
jest.mock("./FileUtils", () => ({
  FileUtils: {
    loadPastScenes: jest.fn(),
    savePastScenes: jest.fn(),
    isValidSceneFile: jest.fn(() => true),
  },
}));

import * as fs from "fs";
import * as path from "path";
import { PastFiles } from "./PastFiles";
import { FileUtils } from "./FileUtils";
import { userDataDir } from "../test-utils/mocks/electron";

const fu = FileUtils as jest.Mocked<typeof FileUtils>;
const thumbsDir = path.join(userDataDir, "images", "thumbnails");
const scenesDir = path.join(userDataDir, "scenes");

// Real files on disk, since add() drops entries that no longer exist.
const sceneFile = (name: string) => {
  fs.mkdirSync(scenesDir, { recursive: true });
  const p = path.join(scenesDir, name + ".json");
  fs.writeFileSync(p, "{}");
  return p;
};
const thumbName = (scenePath: string) => scenePath.replace(".json", "").split(path.sep).join(">") + ".png";

describe("PastFiles", () => {
  beforeEach(() => {
    PastFiles.files = [];
    jest.clearAllMocks();
    fu.isValidSceneFile.mockReturnValue(true);
  });
  afterEach(() => {
    fs.rmSync(thumbsDir, { recursive: true, force: true });
    fs.rmSync(scenesDir, { recursive: true, force: true });
  });

  describe("remove", () => {
    it("takes only that scene off the saved list", async () => {
      fu.loadPastScenes.mockResolvedValue(["a", "b", "c"] as any);
      await PastFiles.remove("b");
      expect(fu.savePastScenes).toHaveBeenCalledWith(["a", "c"]);
      expect(PastFiles.getFiles()).toEqual(["a", "c"]);
    });

    it("works from the saved list, not a stale in-memory one", async () => {
      PastFiles.files = ["old"];
      fu.loadPastScenes.mockResolvedValue(["a", "b"] as any);
      await PastFiles.remove("a");
      expect(PastFiles.getFiles()).toEqual(["b"]);
    });

    it("keeps the list unchanged for a scene that isn't on it", async () => {
      fu.loadPastScenes.mockResolvedValue(["a"] as any);
      await PastFiles.remove("ghost");
      expect(fu.savePastScenes).toHaveBeenCalledWith(["a"]);
    });

    it("leaves the scene file on disk", async () => {
      const file = sceneFile("kept");
      fu.loadPastScenes.mockResolvedValue([file] as any);
      await PastFiles.remove(file);
      expect(fs.existsSync(file)).toBe(true);
    });

    it("lets the next thumbnail lookup clean up the removed scene's image", async () => {
      const [kept, gone] = [sceneFile("kept"), sceneFile("gone")];
      fs.mkdirSync(thumbsDir, { recursive: true });
      fs.writeFileSync(path.join(thumbsDir, thumbName(kept)), "x");
      fs.writeFileSync(path.join(thumbsDir, thumbName(gone)), "x");
      fu.loadPastScenes.mockResolvedValue([kept, gone] as any);
      await PastFiles.remove(gone);
      PastFiles.retrievePastSceneThumbnails();
      expect(fs.readdirSync(thumbsDir)).toEqual([thumbName(kept)]);
    });
  });

  describe("getPastScenes", () => {
    it("loads the list", async () => {
      fu.loadPastScenes.mockResolvedValue(["a", "b"] as any);
      await PastFiles.getPastScenes();
      expect(PastFiles.getFiles()).toEqual(["a", "b"]);
    });

    it("treats a non-array result as empty", async () => {
      fu.loadPastScenes.mockResolvedValue({} as any);
      await PastFiles.getPastScenes();
      expect(PastFiles.getFiles()).toEqual([]);
    });

    it("retries failures and gives up with an empty list after 3 attempts", async () => {
      fu.loadPastScenes.mockRejectedValue(new Error("disk"));
      await PastFiles.getPastScenes();
      expect(fu.loadPastScenes).toHaveBeenCalledTimes(3);
      expect(PastFiles.getFiles()).toEqual([]);
    });

    it("succeeds on a later attempt", async () => {
      fu.loadPastScenes.mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce(["ok"] as any);
      await PastFiles.getPastScenes();
      expect(PastFiles.getFiles()).toEqual(["ok"]);
    });
  });

  describe("add", () => {
    it("appends the file as most recent and saves", async () => {
      const a = sceneFile("a");
      const b = sceneFile("b");
      fu.loadPastScenes.mockResolvedValue([a] as any);
      await PastFiles.add(b);
      expect(PastFiles.getFiles()).toEqual([a, b]);
      expect(fu.savePastScenes).toHaveBeenCalledWith([a, b]);
    });

    it("moves an existing entry to the end instead of duplicating it", async () => {
      const a = sceneFile("a");
      const b = sceneFile("b");
      fu.loadPastScenes.mockResolvedValue([a, b] as any);
      await PastFiles.add(a);
      expect(PastFiles.getFiles()).toEqual([b, a]);
    });

    it("keeps at most 5 entries, dropping the oldest", async () => {
      const files = ["1", "2", "3", "4", "5", "6"].map(sceneFile);
      fu.loadPastScenes.mockResolvedValue(files.slice(0, 5) as any);
      await PastFiles.add(files[5]);
      expect(PastFiles.getFiles()).toEqual(files.slice(1));
    });

    it("drops entries that no longer exist or aren't valid scenes", async () => {
      const a = sceneFile("a");
      const invalid = sceneFile("invalid");
      fu.isValidSceneFile.mockImplementation((f: string) => f !== invalid);
      fu.loadPastScenes.mockResolvedValue(["/nope/gone.json", invalid] as any);
      await PastFiles.add(a);
      expect(PastFiles.getFiles()).toEqual([a]);
    });

    it("does nothing if the list can't be loaded", async () => {
      fu.loadPastScenes.mockResolvedValue(undefined as any);
      await PastFiles.add("x");
      expect(fu.savePastScenes).not.toHaveBeenCalled();
    });
  });

  describe("thumbnails", () => {
    const png = "data:image/png;base64," + Buffer.from("fake-png").toString("base64");

    it("savePastSceneThumbnail writes a decoded png named after the scene path", () => {
      const scene = path.join(path.sep, "projects", "game", "level.json");
      PastFiles.savePastSceneThumbnail(scene, png);
      const out = path.join(thumbsDir, thumbName(scene));
      expect(fs.readFileSync(out, "utf-8")).toBe("fake-png");
    });

    it("retrievePastSceneThumbnails pairs scenes with thumbnails ('' when missing)", () => {
      const withThumb = path.join(path.sep, "p", "a.json");
      const without = path.join(path.sep, "p", "b.json");
      PastFiles.savePastSceneThumbnail(withThumb, png);
      PastFiles.files = [withThumb, without];
      const { pastScenes, thumbnails } = PastFiles.retrievePastSceneThumbnails();
      expect(pastScenes).toEqual([withThumb, without]);
      expect(thumbnails).toEqual([path.join(thumbsDir, thumbName(withThumb)), ""]);
    });

    it("deletes orphaned thumbnails for scenes no longer in the list", () => {
      const keep = path.join(path.sep, "p", "keep.json");
      const orphan = path.join(path.sep, "p", "orphan.json");
      PastFiles.savePastSceneThumbnail(keep, png);
      PastFiles.savePastSceneThumbnail(orphan, png);
      PastFiles.files = [keep];
      PastFiles.retrievePastSceneThumbnails();
      expect(fs.readdirSync(thumbsDir)).toEqual([thumbName(keep)]);
    });

    it("returns no thumbnails when the folder doesn't exist", () => {
      PastFiles.files = ["/a.json"];
      expect(PastFiles.retrievePastSceneThumbnails()).toEqual({ pastScenes: ["/a.json"], thumbnails: [] });
    });
  });
});
