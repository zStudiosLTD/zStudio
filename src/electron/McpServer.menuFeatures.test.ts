/** @jest-environment node */
jest.mock("electron", () => require("../test-utils/mocks/electron"));
jest.mock("./FileUtils", () => ({
  FileUtils: {
    checkIfBitmapFontDirectory: jest.fn(),
    // Components.loadFile reads a scene through loadScene, which calls back synchronously
    loadScene: jest.fn((filePath: string, _win: any, cb: (d: any) => void) => cb(JSON.parse(require("fs").readFileSync(filePath, "utf8")))),
    isValidSceneFile: jest.fn((p: string) => require("fs").existsSync(p)),
    copiedAssets: undefined as string | undefined,
  },
}));
jest.mock("./LicenseFeaturesManager", () => ({ LicenseFeaturesManager: { hasFeature: jest.fn(() => true) } }));

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { McpServer, handleMcpReply } from "./McpServer";
import { FileUtils } from "./FileUtils";
import { LicenseFeaturesManager } from "./LicenseFeaturesManager";

// The actions behind menu items and panel buttons that run in the main process (files on
// disk, the scene clipboard, the user's components). The fake window plays the renderer.
type Responder = (message: string, payload: any) => any;

const parse = (r: any) => JSON.parse(r.content[0].text);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "zstudio-menu-"));

describe("McpServer: menu and panel actions", () => {
  let server: McpServer;
  let client: Client;
  let respond: jest.Mock;
  let requests: { message: string; payload: any }[];
  let renderer: Record<string, Responder>;

  beforeEach(async () => {
    jest.spyOn(console, "log").mockImplementation(() => {});
    requests = [];
    renderer = {};
    respond = jest.fn((message: string, payload: any) => {
      requests.push({ message, payload });
      return renderer[message] ? renderer[message](message, payload) : { ok: true, data: { echo: message } };
    });
    const win: any = {
      webContents: {
        send: jest.fn((channel: string, data: any) => {
          if (channel !== "mcp-request") return;
          const result = respond(data.message, data.payload);
          if (result !== undefined) setImmediate(() => handleMcpReply(null, { callId: data.callId, result }));
        }),
      },
    };
    server = new McpServer(0);
    server.start(win);
    for (let i = 0; i < 100 && server.getPort() === null; i++) await new Promise((r) => setTimeout(r, 10));
    client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.getPort()}/mcp`)));
    (LicenseFeaturesManager.hasFeature as jest.Mock).mockReturnValue(true);
    (FileUtils as any).copiedAssets = undefined;
  });

  afterEach(async () => {
    await client.close();
    server.stop();
    jest.restoreAllMocks();
  });

  const act = async (action: string, args?: any) =>
    parse(await client.callTool({ name: "run_action", arguments: { action, ...(args !== undefined ? { args: JSON.stringify(args) } : {}) } }));
  const sentTo = (message: string) => requests.filter((r) => r.message === message);

  describe("scene validation", () => {
    let dir: string;
    const tree = [{ id: "spinBtn", type: "btn", children: [{ id: "label", type: "asset", children: [] }] }];
    beforeEach(() => {
      dir = tmp();
      renderer.validation_tree = () => ({ ok: true, data: { scenePath: path.join(dir, "placements.json"), tree } });
    });

    it("needs a saved scene", async () => {
      renderer.validation_tree = () => ({ ok: true, data: { scenePath: null, tree } });
      expect((await act("validate_scene")).error).toMatch(/Save the scene first/);
      expect((await act("generate_validation_file")).error).toMatch(/Save the scene first/);
    });

    it("generate_validation_file writes validation.json beside the scene and tells the panel", async () => {
      const r = await act("generate_validation_file");
      expect(r).toMatchObject({ ok: true, data: { path: path.join(dir, "validation.json"), topLevelElements: 1 } });
      expect(JSON.parse(fs.readFileSync(path.join(dir, "validation.json"), "utf8"))).toEqual(tree);
      expect(sentTo("validation_attached")).toHaveLength(1);
    });

    it("validate_scene reports what the code would no longer find", async () => {
      expect((await act("validate_scene")).error).toMatch(/No validation.json/);
      await act("generate_validation_file");
      expect((await act("validate_scene")).data).toMatchObject({ matches: true, missing: [], typeChanged: [] });
      // The label was renamed and the button retyped; something new was added
      renderer.validation_tree = () => ({
        ok: true,
        data: { scenePath: path.join(dir, "placements.json"), tree: [{ id: "spinBtn", type: "asset", children: [{ id: "caption", type: "asset", children: [] }] }, { id: "logo", type: "asset", children: [] }] },
      });
      const r = await act("validate_scene");
      expect(r.data).toMatchObject({
        matches: false,
        missing: ["spinBtn.label"],
        typeChanged: ["spinBtn (expected btn, found asset)"],
        newElements: expect.arrayContaining(["logo", "spinBtn.caption"]),
      });
    });

    it("attach_validation_file checks the file and won't silently replace an existing one", async () => {
      const bad = path.join(dir, "bad.json");
      fs.writeFileSync(bad, "{\"not\":\"a tree\"}");
      expect((await act("attach_validation_file", { path: bad })).error).toMatch(/not a zStudio validation file/);
      const good = path.join(tmp(), "contract.json");
      fs.writeFileSync(good, JSON.stringify(tree));
      expect((await act("attach_validation_file", { path: good })).ok).toBe(true);
      expect((await act("attach_validation_file", { path: good })).error).toMatch(/already has a validation.json.*replace=true/);
      expect((await act("attach_validation_file", { path: good, replace: true })).ok).toBe(true);
    });
  });

  describe("imports", () => {
    it("import_animated_sprite takes a folder of frames, in file-name order, ignoring other files", async () => {
      const dir = tmp();
      for (const f of ["walk_03.png", "walk_01.png", "walk_02.png", "notes.txt"]) fs.writeFileSync(path.join(dir, f), "x");
      expect((await act("import_animated_sprite", { folder: dir, name: "walker" })).ok).toBe(true);
      expect(sentTo("import_animated_sprite")[0].payload).toEqual({
        filePaths: ["walk_01.png", "walk_02.png", "walk_03.png"].map((f) => path.join(dir, f)),
        name: "walker",
      });
    });

    it("import_animated_sprite refuses missing files and single frames without asking the renderer", async () => {
      const dir = tmp();
      fs.writeFileSync(path.join(dir, "only.png"), "x");
      expect((await act("import_animated_sprite", { folder: dir })).error).toMatch(/at least 2 frame/);
      expect((await act("import_animated_sprite", { frames: ["/no/a.png", "/no/b.png"] })).error).toMatch(/Not found/);
      expect(sentTo("import_animated_sprite")).toHaveLength(0);
    });

    it("import_bitmap_font checks the folder first", async () => {
      (FileUtils.checkIfBitmapFontDirectory as jest.Mock).mockResolvedValueOnce(null);
      expect((await act("import_bitmap_font", { folderPath: "/fonts/none" })).error).toMatch(/needs a .fnt file/);
      const fontData = { fontName: "Gold", fntPath: "/fonts/gold/gold.fnt" };
      (FileUtils.checkIfBitmapFontDirectory as jest.Mock).mockResolvedValueOnce(fontData);
      await act("import_bitmap_font", { folderPath: "/fonts/gold", name: "score" });
      expect(sentTo("import_bitmap_font")[0].payload).toEqual({ fontData, name: "score" });
    });
  });

  describe("scene clipboard", () => {
    it("copies in one scene and pastes in another, sharing the menu's clipboard", async () => {
      expect((await act("paste_scene_clipboard")).error).toMatch(/Nothing has been copied/);
      const scene = { templates: { Btn: {} }, stage: { children: [] } };
      renderer.copy_to_scene_clipboard = () => ({ ok: true, data: { json: JSON.stringify(scene) } });
      expect(await act("copy_to_scene_clipboard", { names: ["spinBtn"] })).toEqual({ ok: true, data: { copied: ["spinBtn"] } });
      expect((FileUtils as any).copiedAssets).toBe(JSON.stringify(scene)); // the menu's Paste Asset between Scenes sees it too
      await act("paste_scene_clipboard");
      expect(sentTo("paste_scene_clipboard")[0].payload).toEqual({ sceneData: scene });
    });

    it("respects the license feature", async () => {
      (LicenseFeaturesManager.hasFeature as jest.Mock).mockReturnValue(false);
      expect((await act("copy_to_scene_clipboard", { names: ["a"] })).error).toMatch(/isn't available/);
      expect((await act("paste_scene_clipboard")).error).toMatch(/isn't available/);
    });
  });

  describe("the user's components", () => {
    it("adds, lists, creates and removes them, rebuilding the Components menu", async () => {
      const lib = tmp();
      fs.mkdirSync(path.join(lib, "winPopup"));
      const scene = { templates: { Popup: { children: [] } }, resolution: { x: 1, y: 1 }, stage: { children: [{ instanceName: "popup" }] } };
      fs.writeFileSync(path.join(lib, "winPopup", "placements.json"), JSON.stringify(scene));
      const changed = jest.fn();
      server.onUserComponentsChanged = changed;

      const added = await act("add_user_components", { path: lib });
      expect(added.data.components.map((c: any) => c.name)).toContain("winPopup");
      expect(changed).toHaveBeenCalledTimes(1);
      expect((await act("add_user_components", { path: lib })).error).toMatch(/already/);

      await act("create_user_component", { component: "winPopup", name: "popup1" });
      expect(sentTo("create_component")[0].payload).toEqual({ component: "winPopup", sceneData: scene, name: "popup1" });
      expect((await act("create_user_component", { component: "nope" })).error).toMatch(/No component named "nope"/);

      expect((await act("remove_user_components", { path: "/not/added" })).error).toMatch(/not one of the user's component sources/);
      await act("remove_user_components", { path: lib });
      expect(changed).toHaveBeenCalledTimes(2);
      expect((await act("list_user_components")).data.components.map((c: any) => c.name)).not.toContain("winPopup");
    });
  });

  it("save_scene saves PNG without an atlas by default, and passes other choices through", async () => {
    renderer.save_scene = () => ({ ok: false, error: "stop here" }); // just the hand-off
    await client.callTool({ name: "save_scene", arguments: {} });
    expect(sentTo("save_scene")[0].payload).toEqual({ exportFormat: "png", atlas: false });
    await client.callTool({ name: "save_scene", arguments: { exportFormat: "webp", atlas: true } });
    expect(sentTo("save_scene")[1].payload).toEqual({ exportFormat: "webp", atlas: true });
  });

  it("the broken generate_from_prompt is gone", async () => {
    expect((await act("generate_from_prompt", { prompt: "x" })).error).toMatch(/Unknown action/);
  });
});
