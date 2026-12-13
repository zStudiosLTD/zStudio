/** @jest-environment node */
// The tool windows' preload: window.zsIpc, limited to the windows' own IPC channels.
import * as fs from "fs";
import * as path from "path";

const exposed: Record<string, any> = {};
const ipc = { invoke: jest.fn(async () => "ok"), send: jest.fn(), on: jest.fn() };
jest.mock("electron", () => ({
  contextBridge: { exposeInMainWorld: (key: string, api: any) => { exposed[key] = api; } },
  ipcRenderer: ipc,
}));

const WINDOWS = ["SkillLibrariesWindow", "LocalImageModelsWindow", "UserComponentsWindow", "ValidationUtils"];
const source = (name: string) => fs.readFileSync(path.join(__dirname, "electron", `${name}.ts`), "utf-8");

beforeAll(() => { require("./popup-preload.js"); });
beforeEach(() => jest.clearAllMocks());

describe("popup-preload", () => {
  it("exposes only window.zsIpc with invoke, send and on", () => {
    expect(Object.keys(exposed)).toEqual(["zsIpc"]);
    expect(Object.keys(exposed.zsIpc).sort()).toEqual(["invoke", "on", "send"]);
  });

  it("passes calls on the windows' channels through", async () => {
    await expect(exposed.zsIpc.invoke("skill-libraries:list")).resolves.toBe("ok");
    exposed.zsIpc.invoke("local-models:test", "id", "a prompt");
    exposed.zsIpc.send("validation-result-1765650000000-0.123456", true);
    exposed.zsIpc.send("report-closed-1765650000000-4.2e-7");
    expect(ipc.invoke).toHaveBeenCalledWith("local-models:test", "id", "a prompt");
    expect(ipc.send).toHaveBeenCalledWith("validation-result-1765650000000-0.123456", true);
    expect(ipc.send).toHaveBeenCalledWith("report-closed-1765650000000-4.2e-7");
  });

  it.each([
    "data-from-browser", "mcp-reply", "show-context-menu", "skill-libraries:list;x", "SKILL-LIBRARIES:list",
    "local-models", "validation-result-", "validation-result-abc", "", 42,
  ])("refuses other channels: %p", (channel) => {
    expect(() => exposed.zsIpc.invoke(channel)).toThrow(/not allowed/);
    expect(() => exposed.zsIpc.send(channel)).toThrow(/not allowed/);
    expect(() => exposed.zsIpc.on(channel, () => {})).toThrow(/not allowed/);
    expect(ipc.invoke).not.toHaveBeenCalled();
    expect(ipc.send).not.toHaveBeenCalled();
  });

  it("calls listeners like ipcRenderer, but without exposing the IPC event", () => {
    const listener = jest.fn();
    exposed.zsIpc.on("local-models:progress", listener);
    const [, wrapped] = (ipc.on.mock.calls as any[])[0];
    wrapped({ sender: "secret" }, "50%");
    expect(listener).toHaveBeenCalledWith(null, "50%");
  });

  it("is plain, self-contained JavaScript (sandboxed preloads can't load our modules)", () => {
    const code = fs.readFileSync(path.join(__dirname, "popup-preload.js"), "utf-8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(code).not.toMatch(/\bexports\b|\bimport\s/);
    expect([...code.matchAll(/require\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1])).toEqual(["electron"]);
  });

  it("is copied into the build by both build scripts", () => {
    const scripts = require("../package.json").scripts;
    expect(scripts.build).toContain("shx cp src/popup-preload.js bin/");
    expect(scripts["build-prod"]).toContain("shx cp src/popup-preload.js bin/");
  });
});

describe("tool windows", () => {
  it.each(WINDOWS)("%s: every IPC channel it uses is allowed by the preload", (name) => {
    const src = source(name);
    const channels = [...src.matchAll(/["'`]((?:skill-libraries|local-models|user-components):[a-z-]+)["'`]/g)].map((m) => m[1]);
    for (const ch of channels) expect(() => exposed.zsIpc.send(ch)).not.toThrow();
    // ValidationUtils builds its channels from a prefix, a timestamp and Math.random()
    for (const [, prefix] of src.matchAll(/`((?:validation-result|report-closed))-\$\{Date\.now\(\)\}-\$\{Math\.random\(\)\}`/g)) {
      for (const r of [Math.random(), 1e-7, 0.5]) expect(() => exposed.zsIpc.send(`${prefix}-${Date.now()}-${r}`)).not.toThrow();
    }
  });

  it.each(WINDOWS)("%s: page has no Node.js and uses isolated webPreferences", (name) => {
    const src = source(name);
    expect(src).not.toMatch(/nodeIntegration:\s*true|contextIsolation:\s*false/);
    expect(src).toContain("webPreferences: isolatedWebPreferences()");
    const html = src.slice(src.indexOf("<script"));
    expect(html).not.toMatch(/require\(/);
    expect(html).toContain("window.zsIpc");
  });

  it("no window anywhere in the app turns Node.js on in its page", () => {
    const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [path.join(dir, e.name)] : []);
    const offenders = walk(__dirname).filter((f) => /nodeIntegration:\s*true|contextIsolation:\s*false/.test(fs.readFileSync(f, "utf-8")));
    expect(offenders).toEqual([]);
  });
});
