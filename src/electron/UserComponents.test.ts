/** @jest-environment node */
jest.mock("electron", () => require("../test-utils/mocks/electron"));

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { userDataDir } from "../test-utils/mocks/electron";
import {
  addSource,
  getSourcePaths,
  getSources,
  getUserComponents,
  invalidateUserComponents,
  isUsableComponentFile,
  removeSource,
} from "./UserComponents";

const SCENE = { resolution: { x: 800, y: 600 }, templates: { T: { type: "asset", name: "T", children: [] } }, stage: { type: "asset", name: "stage", children: [{ type: "asset", name: "T", instanceName: "t" }] } };

let tmp: string;

const write = (rel: string, content: unknown = SCENE) => {
  const file = path.join(tmp, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
  return file;
};
const menuNames = () => getUserComponents().map((c) => c.name);

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "user-components-"));
  fs.rmSync(path.join(userDataDir, "zstudio_user_components.json"), { force: true });
  invalidateUserComponents();
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("what counts as a usable component", () => {
  it.each([
    ["a valid scene", SCENE, true],
    ["broken JSON", "{", false],
    ["no resolution (fails the app's scene check)", { templates: {}, stage: SCENE.stage }, false],
    ["nothing on the stage, which would paste nothing", { ...SCENE, stage: { children: [] } }, false],
    ["no stage", { resolution: SCENE.resolution, templates: SCENE.templates }, false],
    ["a template without a children list", { ...SCENE, templates: { T: {} } }, false],
  ])("%s → %p", (_label, content, usable) => {
    expect(isUsableComponentFile(write("c/placements.json", content))).toBe(usable);
  });
});

describe("adding", () => {
  it("adds a placements.json file, named after its folder", () => {
    expect(addSource(write("fancyButton/placements.json"))).toBeNull();
    expect(menuNames()).toEqual(["fancyButton"]);
  });

  it("adds a scene file with another name, named after the file", () => {
    expect(addSource(write("stuff/popup.json"))).toBeNull();
    expect(menuNames()).toEqual(["popup"]);
  });

  it("adds a scene folder", () => {
    write("hero/placements.json");
    expect(addSource(path.join(tmp, "hero"))).toBeNull();
    expect(menuNames()).toEqual(["hero"]);
  });

  it("adds a folder of scene folders, skipping unusable ones", () => {
    write("lib/a/placements.json");
    write("lib/b/placements.json");
    write("lib/broken/placements.json", "{");
    write("lib/notAComponent/readme.txt", "hi");
    expect(addSource(path.join(tmp, "lib"))).toBeNull();
    expect(menuNames()).toEqual(["a", "b"]);
    expect(getSources()[0].invalidFolders).toEqual(["broken"]);
  });

  it.each([
    ["a corrupt file", () => write("c/placements.json", "{")],
    ["a folder with no components", () => { write("empty/readme.txt", "hi"); return path.join(tmp, "empty"); }],
    ["a path that doesn't exist", () => path.join(tmp, "nope")],
  ])("refuses %s and saves nothing", (_label, make) => {
    expect(addSource(make())).toMatch(/\w/);
    expect(getSourcePaths()).toEqual([]);
  });

  it("refuses the same path twice", () => {
    const file = write("c/placements.json");
    addSource(file);
    expect(addSource(file)).toMatch(/already/);
    expect(getSourcePaths()).toHaveLength(1);
  });
});

describe("the Components menu list", () => {
  it("keeps paths in userData, so they survive a restart", () => {
    const file = write("c/placements.json");
    addSource(file);
    invalidateUserComponents();
    const saved = JSON.parse(fs.readFileSync(path.join(userDataDir, "zstudio_user_components.json"), "utf-8"));
    expect(saved.sources).toEqual([file]);
    expect(menuNames()).toEqual(["c"]);
  });

  it("hides a source deleted from disk, but keeps it so it can be removed or come back", () => {
    const file = write("c/placements.json");
    addSource(file);
    fs.rmSync(file);
    invalidateUserComponents();
    expect(menuNames()).toEqual([]);
    expect(getSources()[0]).toMatchObject({ path: file, status: "missing" });

    write("c/placements.json");
    invalidateUserComponents();
    expect(menuNames()).toEqual(["c"]);
  });

  it("hides a source that became corrupt", () => {
    const file = write("c/placements.json");
    addSource(file);
    fs.writeFileSync(file, "{");
    invalidateUserComponents();
    expect(menuNames()).toEqual([]);
    expect(getSources()[0].status).toBe("invalid");
  });

  it("lists a component once when both its file and its folder were added", () => {
    const file = write("c/placements.json");
    addSource(file);
    addSource(path.dirname(file));
    expect(menuNames()).toEqual(["c"]);
  });

  it("gives components with the same name distinct labels", () => {
    addSource(write("studioA/button/placements.json"));
    addSource(write("studioB/button/placements.json"));
    expect(menuNames()).toEqual(["button (studioA)", "button (studioB)"]);
  });

  it("drops a removed source", () => {
    const file = write("c/placements.json");
    addSource(file);
    expect(menuNames()).toEqual(["c"]);
    removeSource(file);
    expect(menuNames()).toEqual([]);
    expect(getSourcePaths()).toEqual([]);
  });

  it("is empty when the saved list is unreadable", () => {
    fs.writeFileSync(path.join(userDataDir, "zstudio_user_components.json"), "{");
    expect(menuNames()).toEqual([]);
  });
});
