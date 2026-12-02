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
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import * as http from "http";
import { ACTION_TOOLS, CORE_TOOLS, DispatchTool, McpServer, handleMcpReply, ipcTimeoutMessage, toPortableSchema } from "./McpServer";
import { FileUtils } from "./FileUtils";
import { LicenseFeaturesManager } from "./LicenseFeaturesManager";
import { addLibrary, removeLibrary } from "./SkillLibraries";
import { McpSaveTracker } from "./McpSaveTracker";
import { Analytics } from "./Analytics";
import { mcpSources, namesIn } from "../test-utils/mcpSources";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

// End-to-end over real HTTP: SDK client → McpServer → fake BrowserWindow. The fake
// window plays the renderer: "mcp-request" messages are answered through
// handleMcpReply (as main.ts wires ipcMain "mcp-reply"), everything else is recorded.
type Responder = (message: string, payload: any) => any;

const fakeWindow = (respond: Responder) => {
  const sent: { channel: string; data: any }[] = [];
  const win: any = {
    webContents: {
      send: jest.fn((channel: string, data: any) => {
        sent.push({ channel, data });
        if (channel === "mcp-request") {
          // The tab host: one scene tab, always in front (scene-tab behaviour has its own tests)
          if (String(data.message).startsWith("host:")) {
            const tabs = [{ id: 1, name: "scene", path: null, type: "scene", unsaved: false, active: true }];
            setImmediate(() => handleMcpReply(null, { callId: data.callId, result: { ok: true, data: tabs } }));
            return;
          }
          const result = respond(data.message, data.payload);
          if (result !== undefined) setImmediate(() => handleMcpReply(null, { callId: data.callId, result }));
        }
      }),
    },
  };
  return { win, sent };
};

const waitForPort = async (server: McpServer) => {
  for (let i = 0; i < 100 && server.getPort() === null; i++) await new Promise((r) => setTimeout(r, 10));
  return server.getPort()!;
};

/** Waits until `cond()` is true (up to `ms`), so slow CI machines don't fail on a fixed sleep. */
const until = async (cond: () => boolean, ms = 2000) => {
  for (let waited = 0; !cond() && waited < ms; waited += 10) await new Promise((r) => setTimeout(r, 10));
};

const parse = (r: any) => JSON.parse(r.content[0].text);

// Raw request with explicit headers (fetch won't let us forge Host).
const raw = (method: string, p: string, headers: Record<string, string>, body?: string) =>
  new Promise<{ status: number }>((resolve, reject) => {
    const port = Number(headers.host.split(":")[1]);
    const req = http.request({ host: "127.0.0.1", port, path: p, method, headers: { "content-type": "application/json", ...headers } }, (res) => {
      res.resume();
      resolve({ status: res.statusCode! });
    });
    req.on("error", reject);
    req.end(body);
  });

describe("McpServer (end-to-end over HTTP)", () => {
  let server: McpServer;
  let client: Client;
  let sent: { channel: string; data: any }[];
  let respond: jest.Mock;

  beforeEach(async () => {
    jest.spyOn(console, "log").mockImplementation(() => {});
    respond = jest.fn((message: string, payload: any) => ({ ok: true, data: { echo: message, payload } }));
    const fw = fakeWindow(respond);
    sent = fw.sent;
    server = new McpServer(0); // fresh OS-assigned port per test — no stale keep-alive reuse
    server.start(fw.win);
    const port = await waitForPort(server);
    client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`)));
  });

  // Actions (tools outside CORE_TOOLS) are reached through run_action
  const act = (action: string, args?: any) =>
    client.callTool({ name: "run_action", arguments: { action, ...(args !== undefined ? { args: JSON.stringify(args) } : {}) } });

  afterEach(async () => {
    await client.close();
    server.stop();
    jest.restoreAllMocks();
  });

  it("stop() disconnects already-connected clients, not just new ones", async () => {
    server.stop();
    await expect(client.listTools()).rejects.toThrow();
  });

  it("reports running and announces its port to the renderer", () => {
    expect(server.isRunning()).toBe(true);
    expect(sent.find((s) => s.data?.message === "mcpPortReady")?.data.payload).toBe(server.getPort());
  });

  it("sends server instructions pointing clients at the skill index", () => {
    expect(client.getInstructions()).toMatch(/get_zstudio_docs/);
  });

  it("still validates arguments with the original (strict) schemas", async () => {
    const r: any = await client.callTool({ name: "set_size", arguments: { name: "box", width: 0 } });
    expect(r.isError).toBe(true);
    expect(respond).not.toHaveBeenCalledWith("set_size", expect.anything());
  });

  it("set_mask can be cleared by omitting maskName", async () => {
    await act("set_mask", { name: "box" });
    expect(respond).toHaveBeenCalledWith("set_mask", { name: "box" });
  });

  describe("legacy SSE transport (older clients)", () => {
    it("connects, lists tools and forwards calls", async () => {
      const sse = new Client({ name: "legacy", version: "1" });
      await sse.connect(new SSEClientTransport(new URL(`http://127.0.0.1:${server.getPort()}/sse`)));
      expect((await sse.listTools()).tools.map((t) => t.name)).toContain("set_transform");
      const r = await sse.callTool({ name: "get_element", arguments: { name: "x" } });
      expect(parse(r)).toMatchObject({ ok: true });
      await sse.close();
    });

    it("rejects messages for unknown sessions", async () => {
      expect((await raw("POST", "/messages?sessionId=nope", { host: `127.0.0.1:${server.getPort()}` }, "{}")).status).toBe(404);
    });
  });

  describe("DNS-rebinding protection", () => {
    const port = () => server.getPort();
    it("rejects requests whose Host isn't local", async () => {
      expect((await raw("POST", "/mcp", { host: `evil.example:${port()}` }, "{}")).status).toBe(403);
    });
    it("rejects browser requests from a non-local Origin", async () => {
      expect((await raw("POST", "/mcp", { host: `127.0.0.1:${port()}`, origin: "https://evil.example" }, "{}")).status).toBe(403);
    });
    it("allows localhost Host and local Origins", async () => {
      expect((await raw("GET", "/nothing", { host: `localhost:${port()}` })).status).toBe(404);
      expect((await raw("GET", "/nothing", { host: `127.0.0.1:${port()}`, origin: `http://localhost:${port()}` })).status).toBe(404);
    });
  });

  it("lists the scene-editing tools", async () => {
    const names = (await client.listTools()).tools.map((t) => t.name);
    for (const t of ["get_scene", "create_container", "set_transform", "set_keyframe", "undo", "save_scene", "run_action", "describe_actions"]) {
      expect(names).toContain(t);
    }
  });

  it("every tool has a description", async () => {
    for (const t of (await client.listTools()).tools) expect(t.description?.length).toBeGreaterThan(10);
  });

  it("forwards a tool call to the renderer and returns its reply", async () => {
    const r = await client.callTool({ name: "set_transform", arguments: { name: "btn", x: 5, y: 6 } });
    expect(respond).toHaveBeenCalledWith("set_transform", expect.objectContaining({ name: "btn", x: 5, y: 6 }));
    expect(parse(r)).toMatchObject({ ok: true, data: { echo: "set_transform" } });
  });

  it("applies schema defaults before forwarding", async () => {
    await client.callTool({ name: "create_container", arguments: { name: "box" } });
    expect(respond).toHaveBeenCalledWith("create_container", { name: "box", x: 0, y: 0 });
  });

  it("rejects arguments that fail the schema without contacting the renderer", async () => {
    const r: any = await client.callTool({ name: "set_alpha", arguments: { name: "box", alpha: 5 } });
    expect(r.isError).toBe(true);
    expect(respond).not.toHaveBeenCalledWith("set_alpha", expect.anything());
  });

  describe("capture_scene", () => {
    const capture = { ok: true, data: { base64: "QUJD", mimeType: "image/jpeg", image: { width: 512, height: 256 }, frame: 0 } };

    it("returns a real image block, with the base64 kept out of the text", async () => {
      respond.mockImplementation((m: string) => (m === "capture_scene" ? capture : { ok: true }));
      const r: any = await client.callTool({ name: "capture_scene", arguments: {} });
      expect(respond).toHaveBeenCalledWith("capture_scene", { maxSize: 512 });
      expect(r.content[0]).toEqual({ type: "image", data: "QUJD", mimeType: "image/jpeg" });
      expect(JSON.parse(r.content[1].text)).toEqual({ ok: true, data: { image: { width: 512, height: 256 }, frame: 0 } });
      expect(r.content[1].text).not.toContain("QUJD");
    });

    it("passes an error through without an image", async () => {
      respond.mockImplementation(() => ({ ok: false, error: "No scene loaded" }));
      const r: any = await client.callTool({ name: "capture_scene", arguments: {} });
      expect(r.content).toHaveLength(1);
      expect(parse(r)).toEqual({ ok: false, error: "No scene loaded" });
    });

    it("refuses sizes outside the small range", async () => {
      const r: any = await client.callTool({ name: "capture_scene", arguments: { maxSize: 4096 } });
      expect(r.isError).toBe(true);
      expect(respond).not.toHaveBeenCalledWith("capture_scene", expect.anything());
    });

    it("only capture_scene and preview_animation request or return an image", () => {
      // Images are costly, so one must never arrive unless the AI asked for it by name
      const src = mcpSources();
      expect(namesIn(src, /host\.call\((CoreTool|ActionTool|RendererRequest)\.([A-Z_]+)/g).filter((n) => n === "capture_scene")).toHaveLength(1);
      expect([...src.matchAll(/type: "image"/g)]).toHaveLength(1);
      expect(namesIn(src, /imageResult\(await host\.call\((CoreTool|ActionTool)\.([A-Z_]+)/g).sort()).toEqual(["capture_scene", "preview_animation"]);
      const renderer = fs.readFileSync(path.join(__dirname, "../renderer/McpRenderer.ts"), "utf-8");
      expect(renderer.match(/_capture_scene/g)).toHaveLength(1);
    });
  });

  describe("usage tracking", () => {
    let tracked: jest.SpyInstance;
    beforeEach(() => {
      tracked = jest.spyOn(Analytics, "trackMcpToolCalled").mockImplementation(() => {});
    });

    it("records a core tool's name and success", async () => {
      await client.callTool({ name: "set_alpha", arguments: { name: "secret-layer", alpha: 0.5 } });
      expect(tracked.mock.calls).toEqual([["set_alpha", "ok"]]);
    });

    it("records a failure reported by the renderer", async () => {
      respond.mockReturnValueOnce({ ok: false, error: "No element" });
      await client.callTool({ name: "set_alpha", arguments: { name: "missing", alpha: 0.5 } });
      expect(tracked.mock.calls).toEqual([["set_alpha", "error"]]);
    });

    it("treats text merely mentioning a failure as success", async () => {
      respond.mockReturnValueOnce({ ok: true, data: { label: '"ok":false' } });
      await client.callTool({ name: "set_alpha", arguments: { name: "box", alpha: 0.5 } });
      expect(tracked.mock.calls).toEqual([["set_alpha", "ok"]]);
    });

    it("records an action once, under its own name", async () => {
      await act("set_spine_animation", { name: "hero", animation: "run" });
      expect(tracked.mock.calls).toEqual([["set_spine_animation", "ok"]]);
    });

    it("records rejected action arguments as an error", async () => {
      await act("set_resolution", { width: -5, height: 10 });
      expect(tracked.mock.calls).toEqual([["set_resolution", "error"]]);
    });

    it("never sends an unknown action's name, which is free text from the client", async () => {
      await act("my private prompt text");
      expect(tracked.mock.calls).toEqual([["run_action", "error"]]);
    });
  });

  describe("run_action", () => {
    it("only advertises core tools; every core tool exists", async () => {
      const names = (await client.listTools()).tools.map((t) => t.name);
      expect(names).not.toContain("set_blur_filter");
      expect([...CORE_TOOLS].filter((n) => !names.includes(n))).toEqual([]);
    });

    it("advertises exactly CoreTool (+ the dispatch tools) and serves exactly ActionTool as actions", async () => {
      const advertised = (await client.listTools()).tools.map((t) => t.name).sort();
      expect(advertised).toEqual([...CORE_TOOLS, ...Object.values(DispatchTool)].sort());
      const listed: string[] = parse(await client.callTool({ name: "describe_actions", arguments: {} })).data;
      expect(listed.map((line) => line.split(":")[0]).sort()).toEqual([...ACTION_TOOLS].sort());
    });

    it("forwards an action with its schema defaults applied", async () => {
      const r = await act("set_spine_animation", { name: "hero", animation: "run" });
      expect(respond).toHaveBeenCalledWith("set_spine_animation", { name: "hero", animation: "run", loop: true });
      expect(parse(r)).toMatchObject({ ok: true, data: { echo: "set_spine_animation" } });
    });

    it("runs actions that need no arguments with args omitted", async () => {
      await act("list_cue_points");
      expect(respond).toHaveBeenCalledWith("list_cue_points", {});
    });

    it("rejects invalid args with the expected argument spec, without contacting the renderer", async () => {
      const r = parse(await act("set_resolution", { width: -5, height: 10 }));
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/width/);
      expect(r.expected).toMatchObject({ action: "set_resolution", required: ["width", "height"] });
      expect(respond).not.toHaveBeenCalledWith("set_resolution", expect.anything());
      const bad = parse(await client.callTool({ name: "run_action", arguments: { action: "set_resolution", args: "{width:" } }));
      expect(bad.error).toMatch(/JSON/);
    });

    it("explains unknown actions, including core tools called the wrong way", async () => {
      expect(parse(await act("nope")).error).toMatch(/describe_actions/);
      expect(parse(await act("set_transform", {})).error).toMatch(/regular tool/);
    });

    it("describe_actions lists actions, and gives argument schemas by name", async () => {
      const list = parse(await client.callTool({ name: "describe_actions", arguments: {} })).data as string[];
      expect(list.some((l) => l.startsWith("set_blur_filter: "))).toBe(true);
      const r = parse(await client.callTool({ name: "describe_actions", arguments: { actions: ["set_blur_filter", "ghost"] } }));
      expect(r.data[0]).toMatchObject({ action: "set_blur_filter", required: ["name"], args: { blur: { type: "number" } } });
      expect(r.error).toMatch(/ghost/);
    });
  });

  it("keeps concurrent calls' replies matched to the right request", async () => {
    respond.mockImplementation((message: string, payload: any) => ({ ok: true, data: payload.name }));
    const [a, b] = await Promise.all([
      client.callTool({ name: "get_element", arguments: { name: "a" } }),
      client.callTool({ name: "get_element", arguments: { name: "b" } }),
    ]);
    expect([parse(a).data, parse(b).data]).toEqual(["a", "b"]);
  });

  it("serves the full docs resource", async () => {
    const r = await client.readResource({ uri: "zstudio://docs/reference" });
    expect((r.contents[0] as any).text).toContain("Button Construction");
  });

  describe("get_zstudio_docs", () => {
    const docs = async (args: any) => ((await client.callTool({ name: "get_zstudio_docs", arguments: args })) as any).content[0].text as string;

    it("returns the compact skill index by default", async () => {
      const t = await docs({});
      expect(t).toContain("- buttons: ");
      expect(t.length / 4).toBeLessThan(1500);
    });

    it("loads several skills in one call, as plain markdown", async () => {
      const t = await docs({ skills: ["pivot", "buttons"] });
      expect(t).toContain("Registration and Pivot");
      expect(t).toContain("Button Construction");
      expect(t).not.toContain("\\n"); // not JSON-escaped
    });

    it("names unknown skills and includes the index so the AI can recover", async () => {
      const t = await docs({ skills: ["nope"] });
      expect(t).toContain("Unknown skill(s): nope");
      expect(t).toContain("# zStudio skills");
    });

    it("includes skills from the user's connected libraries", async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zstudio-mcp-skills-"));
      fs.writeFileSync(path.join(dir, "slots.md"), "---\nname: slots\ndescription: Our slot hierarchy.\n---\n\n# Slots\n\nFive reels.");
      expect(addLibrary(dir)).toBeNull();
      expect(await docs({})).toContain("- slots: Our slot hierarchy.");
      expect(await docs({ skills: ["slots"] })).toContain("Five reels.");
      removeLibrary(dir);
      fs.rmSync(dir, { recursive: true, force: true });
    });

    it("skill libraries can be connected, listed and disconnected over MCP", async () => {
      const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "zstudio-mcp-lib-")));
      fs.writeFileSync(path.join(dir, "reels.md"), "---\nname: reels\ndescription: How our reels are laid out.\n---\n\n# Reels\n\nThree rows.");
      try {
        expect(parse(await act("add_skill_library", { path: dir }))).toMatchObject({ ok: true, data: { skills: ["reels"] } });
        expect(await docs({})).toContain("- reels: How our reels are laid out.");
        const list = parse(await act("list_skill_libraries")).data;
        expect(list.libraries.map((l: any) => l.path)).toContain(dir);
        expect(parse(await act("add_skill_library", { path: dir })).error).toMatch(/already connected/);
        expect(parse(await act("add_skill_library", { path: path.join(dir, "nope") })).error).toMatch(/does not exist/);
        expect(parse(await act("remove_skill_library", { path: dir }))).toEqual({ ok: true });
        expect(await docs({})).not.toContain("- reels:");
        expect(parse(await act("remove_skill_library", { path: dir })).error).toMatch(/Not a connected library/);
        expect(fs.existsSync(path.join(dir, "reels.md"))).toBe(true); // files untouched
      } finally {
        removeLibrary(dir);
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    it("still accepts the deprecated single `section` argument", async () => {
      expect(await docs({ section: "spine" })).toContain("Spine");
      expect(await docs({ section: "index" })).toContain("# zStudio skills");
    });
  });

  it("serves the scene resource from the renderer", async () => {
    respond.mockImplementation(() => ({ ok: true, data: { templates: { A: {} } } }));
    const r = await client.readResource({ uri: "zstudio://scene" });
    expect(JSON.parse((r.contents[0] as any).text)).toEqual({ templates: { A: {} } });
  });

  describe("tools handled in the main process", () => {
    // The default responder echoes { echo: message, payload } — i.e. what reached the renderer
    const tool = async (name: string, args: any) => parse(await client.callTool({ name, arguments: args }));

    it("import_image forwards the path and naming options to the renderer and returns its answer", async () => {
      const r = await tool("import_image", { path: "/x/a.png", name: "logo", templateName: "LogoTemplate", x: 5 });
      expect(r).toEqual({ ok: true, data: { echo: "import_image", payload: { path: "/x/a.png", name: "logo", templateName: "LogoTemplate", x: 5 } } });
    });

    it("import_spine is a regular tool that hands the detected Spine data to the renderer", async () => {
      const spineData = { name: "Hero", animations: ["run"], skins: ["default"] };
      (FileUtils.checkIfSpineDirectory as jest.Mock).mockReturnValue({ data: spineData, result: "Success" });
      const r = await tool("import_spine", { folderPath: "/hero", name: "hero" });
      expect(r.data).toEqual({ echo: "import_spine", payload: { spineData, name: "hero" } });
    });

    it("import_spine is free: no plan gate, even if a feature check would say no", async () => {
      (FileUtils.checkIfSpineDirectory as jest.Mock).mockReturnValue({ data: { name: "Hero" }, result: "Success" });
      (LicenseFeaturesManager.hasFeature as jest.Mock).mockReturnValueOnce(false);
      expect(await tool("import_spine", { folderPath: "/hero" })).toMatchObject({ ok: true });
      expect(sent.find((s) => s.data?.message === "upgradeRequired")).toBeUndefined();
    });

    it("import_spine falls back to a Photoshop export and pastes the converted scene", async () => {
      (FileUtils.checkIfSpineDirectory as jest.Mock).mockReturnValue({ data: null, result: "Photoshop export detected" });
      (FileUtils.checkIfPhotoshopDirectory as jest.Mock).mockReturnValue({ data: { portraitJsonPath: "/p/a.json" }, result: "Success" });
      expect(await tool("import_spine", { folderPath: "/p" })).toEqual({ ok: true, data: { type: "photoshop" } });
      expect(sent.map((s) => s.data?.message)).toContain("pasteAssetsToClipboard");
    });

    it("import_spine reports why a folder was rejected", async () => {
      (FileUtils.checkIfSpineDirectory as jest.Mock).mockReturnValue({ data: null, result: "No JSON file found" });
      (FileUtils.checkIfPhotoshopDirectory as jest.Mock).mockReturnValue({ data: null, result: "x" });
      expect(await tool("import_spine", { folderPath: "/e" })).toEqual({ ok: false, error: "No JSON file found" });
    });

    it("import_particle validates the folder, then hands it to the renderer", async () => {
      (FileUtils.checkIfParticleDirectory as jest.Mock).mockReturnValueOnce(null).mockReturnValueOnce({ name: "Sparks" });
      expect(parse(await act("import_particle", { folderPath: "/bad" })).ok).toBe(false);
      expect(parse(await act("import_particle", { folderPath: "/fx", name: "fx" })).data).toEqual({ echo: "import_particle", payload: { particleData: { name: "Sparks" }, name: "fx" } });
    });

    // The shell reports a scene tab ready (rendererLoaded / sceneTabReady) once it is shown and listening
    const tabReadySoon = () => setTimeout(() => server.notifySceneTabReady(), 20);

    it("load_scene loads the file, sends it with its path, and returns once the tab is ready", async () => {
      (FileUtils.loadScene as jest.Mock).mockImplementation((_p, _w, cb) => cb({ templates: {} }));
      tabReadySoon();
      const r = await client.callTool({ name: "load_scene", arguments: { path: "/games/level1.json" } });
      expect(parse(r)).toEqual({ ok: true });
      const msg = sent.find((s) => s.data?.message === "sceneLoaded")!.data;
      expect(msg).toMatchObject({ fileName: "level1.json", payload: { scenePath: "/games/level1.json" } });
    });

    it("load_scene reports a file loadScene rejected, without waiting for a tab", async () => {
      (FileUtils.loadScene as jest.Mock).mockImplementation(() => {});
      const r = await client.callTool({ name: "load_scene", arguments: { path: "/games/broken.json" } });
      expect(parse(r)).toEqual({ ok: false, error: "Not a valid zStudio scene file" });
    });

    it("new_scene opens a new canvas and waits until its tab is ready", async () => {
      let settled = false;
      const p = act("new_scene").then((r) => { settled = true; return r; });
      await until(() => sent.some((s) => s.data?.message === "newCanvas"));
      expect(sent.map((s) => s.data?.message)).toContain("newCanvas");
      expect(settled).toBe(false); // still waiting on the tab
      server.notifySceneTabReady();
      expect(parse(await p)).toEqual({ ok: true });
    });

    // The renderer only starts a save; the main process writes it (no confirmation window
    // while an MCP save is pending) and reports back through McpSaveTracker.
    const finishSaveSoon = (outcome: any, changes?: any) =>
      setTimeout(() => { if (changes) McpSaveTracker.changes = changes; McpSaveTracker.finish(outcome); }, 20);

    it("save_scene waits for the file to be written and returns the path and change list", async () => {
      let settled = false;
      const p = client.callTool({ name: "save_scene", arguments: {} }).then((r) => { settled = true; return r; });
      await until(() => respond.mock.calls.some((c: any[]) => c[0] === "save_scene"));
      expect(respond).toHaveBeenCalledWith("save_scene", { exportFormat: "png", atlas: false });
      expect(settled).toBe(false); // renderer replied, but nothing is written yet
      finishSaveSoon({ ok: true, path: "/games/placements.json" }, { removed: ["oldBtn"], added: ["logo"] });
      expect(parse(await p)).toEqual({ ok: true, data: { path: "/games/placements.json", changes: { removed: ["oldBtn"], added: ["logo"] } } });
      expect(McpSaveTracker.active).toBe(false);
    });

    it("save_scene with a path saves placements.json into that folder, creating it", async () => {
      const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "zs-save-")), "new", "level");
      let target: string | null = null;
      respond.mockImplementation((message: string) => {
        if (message === "save_scene") { target = McpSaveTracker.targetPath; finishSaveSoon({ ok: true, path: target }); }
        return { ok: true };
      });
      const r = parse(await client.callTool({ name: "save_scene", arguments: { path: path.join(dir, "scene.json") } }));
      expect(target).toBe(path.join(dir, "placements.json"));
      expect(fs.existsSync(dir)).toBe(true);
      expect(r).toEqual({ ok: true, data: { path: target, changes: { removed: [], added: [] } } });
    });

    it("save_scene passes on a save failure from the main process", async () => {
      respond.mockImplementation(() => {
        finishSaveSoon({ ok: false, error: "This scene has no file yet (or is a bundled example). Call save_scene with a path — a folder to save placements.json into." });
        return { ok: true };
      });
      const r = parse(await client.callTool({ name: "save_scene", arguments: {} }));
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/Call save_scene with a path/);
    });

    it("save_scene returns a renderer refusal and leaves no save pending", async () => {
      respond.mockImplementation(() => ({ ok: false, error: "No scene is open." }));
      const r = parse(await client.callTool({ name: "save_scene", arguments: {} }));
      expect(r).toEqual({ ok: false, error: "No scene is open." });
      expect(McpSaveTracker.active).toBe(false);
    });
  });
});

describe("McpServer port selection", () => {
  const listening = async (srv: McpServer) => {
    for (let i = 0; i < 100 && srv.getPort() === null; i++) await new Promise((r) => setTimeout(r, 10));
    return srv.getPort();
  };
  const fakeWin: any = { webContents: { send: jest.fn() } };
  beforeEach(() => jest.spyOn(console, "log").mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it("falls back to the next port when the preferred one is taken", async () => {
    // Grab a free port, keep it busy, and ask the MCP server to start there.
    const blocker = http.createServer();
    await new Promise<void>((r) => blocker.listen(0, "127.0.0.1", () => r()));
    const busy = (blocker.address() as any).port;
    const server = new McpServer(busy);
    server.start(fakeWin);
    const port = await listening(server);
    server.stop();
    blocker.close();
    expect(port).toBe(busy + 1);
  });

  it("port 0 gives each server its own free port", async () => {
    const a = new McpServer(0);
    const b = new McpServer(0);
    a.start(fakeWin);
    b.start(fakeWin);
    const [pa, pb] = [await listening(a), await listening(b)];
    a.stop();
    b.stop();
    expect(pa).toBeGreaterThan(0);
    expect(pb).toBeGreaterThan(0);
    expect(pa).not.toBe(pb);
  });
});

describe("McpServer IPC timeout", () => {
  afterEach(() => jest.useRealTimers());

  /** A tool's registered handler (wrapped like the SDK calls it), on a server whose window never replies. */
  const silentTool = (name: string) => {
    const { win } = fakeWindow(() => undefined);
    const server = new McpServer(0);
    (server as any).win = win;
    return (server as any).makeMcp()._registeredTools[name].handler;
  };
  const progressExtra = () => ({ _meta: { progressToken: "t" }, sendNotification: jest.fn((_n: any) => Promise.resolve()) });

  it("fails a call the renderer never answers after 30s", async () => {
    jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick"] });
    const { win } = fakeWindow(() => undefined); // never replies
    const server = new McpServer(0); // fresh OS-assigned port per test — no stale keep-alive reuse
    (server as any).win = win;
    const p = (server as any).call("get_scene", {});
    p.catch(() => {});
    jest.advanceTimersByTime(29_999);
    await Promise.resolve();
    jest.advanceTimersByTime(1);
    await expect(p).rejects.toThrow("MCP IPC timeout: zStudio didn't respond to get_scene within 30s");
  });

  it("tells the AI not to retry and what to check instead", () => {
    const named = ipcTimeoutMessage("import_image", { path: "/a.png", name: "hero" }, 60_000);
    expect(named).toMatch(/within 60s/);
    expect(named).toMatch(/don't retry/);
    expect(named).toMatch(/get_element\("hero"\)/);
    expect(named).toMatch(/stop and tell the user/);
    expect(named).not.toMatch(/pass a name/);
    const unnamed = ipcTimeoutMessage("create_container", {}, 30_000);
    expect(unnamed).toMatch(/with list_elements;/);
    expect(unnamed).toMatch(/pass a name so a duplicate is refused/);
  });

  it("sends progress heartbeats while waiting on the renderer, and stops on timeout", async () => {
    jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick"] });
    jest.spyOn(Analytics, "trackMcpToolCalled").mockImplementation(() => {});
    const extra = progressExtra();
    const p = silentTool("set_transform")({ name: "hero", x: 1 }, extra);
    p.catch(() => {});
    jest.advanceTimersByTime(15_000);
    expect(extra.sendNotification.mock.calls.map((c: any) => c[0].params.progress)).toEqual([1, 2, 3]);
    expect((extra.sendNotification.mock.calls[0] as any)[0].params.message).toMatch(/set_transform/);
    jest.advanceTimersByTime(15_000);
    await expect(p).rejects.toThrow(/get_element\("hero"\)/);
    const sent = extra.sendNotification.mock.calls.length;
    jest.advanceTimersByTime(20_000);
    expect(extra.sendNotification.mock.calls.length).toBe(sent);
  });

  it("works through run_action too (heartbeat reaches the action's call)", async () => {
    jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick"] });
    jest.spyOn(Analytics, "trackMcpToolCalled").mockImplementation(() => {});
    const extra = progressExtra();
    const p = silentTool("run_action")({ action: "set_blur_filter", args: '{"name":"logo","blur":4}' }, extra);
    p.catch(() => {});
    jest.advanceTimersByTime(5_000);
    expect(extra.sendNotification).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(25_000);
    await expect(p).rejects.toThrow(/set_blur_filter.*get_element\("logo"\)/);
  });

  it("sends no heartbeat when the client didn't ask for progress", async () => {
    jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick"] });
    jest.spyOn(Analytics, "trackMcpToolCalled").mockImplementation(() => {});
    const extra = { sendNotification: jest.fn((_n: any) => Promise.resolve()) };
    const p = silentTool("set_transform")({ name: "hero" }, extra);
    p.catch(() => {});
    jest.advanceTimersByTime(30_000);
    await expect(p).rejects.toThrow();
    expect(extra.sendNotification).not.toHaveBeenCalled();
  });

  it("answers 'App not open' when there is no window", async () => {
    await expect((new McpServer() as any).call("get_scene", {})).resolves.toEqual({ ok: false, error: "App not open" });
  });

  it("ignores replies for unknown call ids", () => {
    expect(() => handleMcpReply(null, { callId: "nope", result: {} })).not.toThrow();
  });
});

describe("toPortableSchema", () => {
  it("drops $schema and additionalProperties", () => {
    expect(toPortableSchema({ $schema: "x", type: "object", additionalProperties: false, properties: {} })).toEqual({ type: "object", properties: {} });
  });
  it("turns exclusive bounds into inclusive ones", () => {
    expect(toPortableSchema({ type: "integer", exclusiveMinimum: 0 })).toEqual({ type: "integer", minimum: 1 });
    expect(toPortableSchema({ type: "number", exclusiveMaximum: 1 })).toEqual({ type: "number", maximum: 1 });
  });
  it("collapses nullable anyOf unions and recurses", () => {
    expect(toPortableSchema({ properties: { a: { anyOf: [{ type: "string" }, { type: "null" }], description: "d" } } }))
      .toEqual({ properties: { a: { type: "string", description: "d" } } });
  });
  it("keeps real unions it can't simplify", () => {
    const u = { anyOf: [{ type: "string" }, { type: "number" }] };
    expect(toPortableSchema(u)).toEqual(u);
  });
});
