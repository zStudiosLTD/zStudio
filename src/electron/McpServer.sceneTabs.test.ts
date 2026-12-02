/** @jest-environment node */
jest.mock("electron", () => require("../test-utils/mocks/electron"));
jest.mock("./FileUtils", () => ({
  FileUtils: {
    checkIfSpineDirectory: jest.fn(),
    checkIfPhotoshopDirectory: jest.fn(),
    checkIfParticleDirectory: jest.fn(),
    makeImagePathsAbsolute: jest.fn(),
    loadScene: jest.fn(),
  },
}));
jest.mock("./LicenseFeaturesManager", () => ({ LicenseFeaturesManager: { hasFeature: jest.fn(() => true) } }));
jest.mock("../renderer/utils/PhotoshopToZStudioConverter", () => ({
  PhotoshopToZStudioConverter: { convert: jest.fn(() => ({ templates: {} })) },
}));

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { McpServer, handleMcpReply } from "./McpServer";
import { FileUtils } from "./FileUtils";
import { SceneTab } from "./SceneTabs";

const parse = (r: any) => JSON.parse(r.content[0].text);

// The fake window plays both the tab host (host:* requests, from `tabs`) and the scene in front.
describe("McpServer: scene tabs", () => {
  let server: McpServer;
  let tabs: SceneTab[];
  let sceneCalls: string[];
  let win: any;

  const show = (id: number) => { tabs = tabs.map((t) => ({ ...t, active: t.id === id })); };
  const connect = async () => {
    const c = new Client({ name: "test", version: "1.0.0" });
    await c.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.getPort()}/mcp`)));
    return c;
  };

  beforeEach(async () => {
    jest.spyOn(console, "log").mockImplementation(() => {});
    tabs = [
      { id: 1, name: "Welcome", path: null, type: "welcome", unsaved: false, active: false },
      { id: 2, name: "lobby.json", path: "/proj/lobby.json", type: "scene", unsaved: false, active: true },
      { id: 3, name: "New Scene", path: null, type: "scene", unsaved: true, active: false },
    ];
    sceneCalls = [];
    win = {
      webContents: {
        send: jest.fn((channel: string, data: any) => {
          if (channel === "data-from-main" && data?.message === "sceneLoaded") {
            // the host opens a tab and the renderer reports ready
            tabs = [...tabs.map((t) => ({ ...t, active: false })), { id: 4, name: data.fileName, path: data.payload.scenePath, type: "scene", unsaved: false, active: true }];
            setImmediate(() => server.notifySceneTabReady());
            return;
          }
          if (channel !== "mcp-request") return;
          let result: any;
          if (data.message === "host:list_tabs") result = { ok: true, data: tabs };
          else if (data.message === "host:show_tab") { show(data.payload.id); result = { ok: true, data: tabs }; }
          else {
            sceneCalls.push(data.message);
            result = data.message === "get_context"
              ? { ok: true, data: { currentContainer: "main", hierarchy: ["main"], selected: [] } }
              : { ok: true, data: { done: data.message } };
          }
          setImmediate(() => handleMcpReply(null, { callId: data.callId, result }));
        }),
      },
    };
    server = new McpServer(0);
    server.start(win);
    for (let i = 0; i < 100 && server.getPort() === null; i++) await new Promise((r) => setTimeout(r, 10));
  });

  afterEach(() => {
    server.stop();
    jest.restoreAllMocks();
  });

  it("advertises list_scenes and switch_scene", async () => {
    const c = await connect();
    const names = (await c.listTools()).tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["list_scenes", "switch_scene"]));
    await c.close();
  });

  it("get_context names the scene in front and counts the others", async () => {
    const c = await connect();
    const r = parse(await c.callTool({ name: "get_context", arguments: {} }));
    expect(r.data.currentContainer).toBe("main");
    expect(r.data.scene).toEqual({ id: 2, name: "lobby.json", path: "/proj/lobby.json", unsaved: false, active: true });
    expect(r.data.otherOpenScenes).toBe(1);
    await c.close();
  });

  it("list_scenes lists scene tabs only and marks the one this session works in", async () => {
    const c = await connect();
    await c.callTool({ name: "set_alpha", arguments: { name: "box", alpha: 0.5 } });
    const r = parse(await c.callTool({ name: "list_scenes", arguments: {} }));
    expect(r.data.map((t: any) => t.id)).toEqual([2, 3]);
    expect(r.data[0].yours).toBe(true);
    expect(r.data[1].yours).toBeUndefined();
    await c.close();
  });

  it("refuses an edit after the user switches tabs, then continues after switch_scene", async () => {
    const c = await connect();
    expect(parse(await c.callTool({ name: "set_alpha", arguments: { name: "box", alpha: 0.5 } })).ok).toBe(true);
    show(3); // the user clicks the other tab
    const refused = parse(await c.callTool({ name: "set_alpha", arguments: { name: "box", alpha: 0.2 } }));
    expect(refused.ok).toBe(false);
    expect(refused.code).toBe("SCENE_CHANGED");
    expect(sceneCalls.filter((m) => m === "set_alpha")).toHaveLength(1); // the refused one never reached a scene
    // reads still work
    expect(parse(await c.callTool({ name: "list_elements", arguments: {} })).ok).toBe(true);
    // go back to the scene it was working in
    const sw = parse(await c.callTool({ name: "switch_scene", arguments: { scene: "lobby" } }));
    expect(sw.data.scene.id).toBe(2);
    expect(tabs.find((t) => t.active)?.id).toBe(2);
    expect(parse(await c.callTool({ name: "set_alpha", arguments: { name: "box", alpha: 0.2 } })).ok).toBe(true);
    await c.close();
  });

  it("switch_scene to the scene already in front confirms it without a tab change", async () => {
    const c = await connect();
    await c.callTool({ name: "set_alpha", arguments: { name: "box", alpha: 0.5 } });
    show(3);
    const sw = parse(await c.callTool({ name: "switch_scene", arguments: { scene: "3" } }));
    expect(sw.ok).toBe(true);
    expect(win.webContents.send.mock.calls.some((c: any[]) => c[1]?.message === "host:show_tab")).toBe(false);
    expect(parse(await c.callTool({ name: "set_alpha", arguments: { name: "box", alpha: 0.2 } })).ok).toBe(true);
    await c.close();
  });

  it("switch_scene explains an unknown or ambiguous scene", async () => {
    const c = await connect();
    const r = parse(await c.callTool({ name: "switch_scene", arguments: { scene: "reels" } }));
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/No open scene matches "reels".*load_scene/);
    await c.close();
  });

  it("load_scene adopts the scene it opened", async () => {
    (FileUtils.loadScene as jest.Mock).mockImplementation((_p: string, _w: any, cb: any) => cb({ templates: {} }));
    const c = await connect();
    await c.callTool({ name: "set_alpha", arguments: { name: "box", alpha: 0.5 } });
    expect(parse(await c.callTool({ name: "load_scene", arguments: { path: "/proj/reels.json" } })).ok).toBe(true);
    expect(parse(await c.callTool({ name: "set_alpha", arguments: { name: "box", alpha: 0.2 } })).ok).toBe(true);
    await c.close();
  });

  it("each session has its own scene; a new session starts with the scene in front", async () => {
    const a = await connect();
    await a.callTool({ name: "set_alpha", arguments: { name: "box", alpha: 0.5 } });
    show(3);
    const b = await connect();
    expect(parse(await b.callTool({ name: "set_alpha", arguments: { name: "box", alpha: 0.5 } })).ok).toBe(true);
    expect(parse(await a.callTool({ name: "set_alpha", arguments: { name: "box", alpha: 0.5 } })).code).toBe("SCENE_CHANGED");
    await a.close();
    await b.close();
  });
});
