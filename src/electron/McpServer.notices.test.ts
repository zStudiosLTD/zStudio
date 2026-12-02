/** @jest-environment node */
jest.mock("electron", () => require("../test-utils/mocks/electron"));
jest.mock("./FileUtils", () => ({
  FileUtils: { checkIfSpineDirectory: jest.fn(), checkIfPhotoshopDirectory: jest.fn(), checkIfParticleDirectory: jest.fn(), makeImagePathsAbsolute: jest.fn(), loadScene: jest.fn() },
}));
jest.mock("./LicenseFeaturesManager", () => ({ LicenseFeaturesManager: { hasFeature: jest.fn(() => true) } }));
jest.mock("../renderer/utils/PhotoshopToZStudioConverter", () => ({ PhotoshopToZStudioConverter: { convert: jest.fn(() => ({ templates: {} })) } }));

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { dialog } from "electron";
import { McpServer, NOTICE_SETTLE_MS, appendNotices, handleMcpReply } from "./McpServer";
import { McpActivity, notify, userNoticesForTests } from "./UserNotices";

// What the renderer does on a load error: main receives "userNotice" and calls notify().
type Scene = (message: string) => { result: any; noticeAfterMs?: number; notice?: string };

describe("McpServer: popups become tool-result messages", () => {
  let server: McpServer;
  let client: Client;
  let scene: Scene;

  beforeEach(async () => {
    jest.spyOn(console, "log").mockImplementation(() => {});
    userNoticesForTests.reset();
    (dialog.showMessageBox as jest.Mock).mockReset().mockResolvedValue({ response: 0 });
    scene = () => ({ result: { ok: true } });
    const win: any = {
      webContents: {
        send: jest.fn((channel: string, data: any) => {
          if (channel !== "mcp-request") return;
          if (String(data.message).startsWith("host:")) {
            setImmediate(() => handleMcpReply(null, { callId: data.callId, result: { ok: false } }));
            return;
          }
          const s = scene(data.message);
          if (s.notice) setTimeout(() => notify({ type: "error", message: s.notice! }), s.noticeAfterMs ?? 0);
          setImmediate(() => handleMcpReply(null, { callId: data.callId, result: s.result }));
        }),
      },
    };
    server = new McpServer(0);
    server.start(win);
    for (let i = 0; i < 100 && server.getPort() === null; i++) await new Promise((r) => setTimeout(r, 10));
    client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.getPort()}/mcp`)));
  });

  afterEach(async () => {
    await client.close();
    server.stop();
    userNoticesForTests.reset();
    jest.restoreAllMocks();
  });

  const texts = (r: any) => r.content.filter((c: any) => c.type === "text").map((c: any) => c.text);

  it("a popup raised during a call is returned with it, not shown", async () => {
    scene = () => ({ result: { ok: true }, notice: "Error loading Spine Region not found in atlas: coin_high_gold" });
    const r: any = await client.callTool({ name: "import_image", arguments: { path: "/a.png" } });
    const t = texts(r);
    expect(JSON.parse(t[0]).ok).toBe(true); // the result itself is untouched
    expect(t[1]).toMatch(/instead of showing popups[\s\S]*coin_high_gold/);
    expect(dialog.showMessageBox).not.toHaveBeenCalled();
  });

  it("asset tools wait briefly for load errors that arrive after the reply", async () => {
    scene = () => ({ result: { ok: true }, notice: "late spine error", noticeAfterMs: NOTICE_SETTLE_MS / 3 });
    const r: any = await client.callTool({ name: "import_image", arguments: { path: "/a.png" } });
    expect(texts(r).join("\n")).toMatch(/late spine error/);
  });

  it("repeats are folded, and a message left over goes with the next call", async () => {
    scene = (m) => (m === "set_alpha" ? { result: { ok: true }, notice: "missing.png", noticeAfterMs: 50 } : { result: { ok: true } });
    const first: any = await client.callTool({ name: "set_alpha", arguments: { name: "a", alpha: 1 } });
    expect(texts(first)).toHaveLength(1); // set_alpha doesn't wait for loads
    await new Promise((r) => setTimeout(r, 80));
    notify({ message: "missing.png" });
    const next: any = await client.callTool({ name: "list_elements", arguments: {} });
    expect(texts(next)[1]).toMatch(/missing\.png \(×2\)/);
    const after: any = await client.callTool({ name: "list_elements", arguments: {} });
    expect(texts(after)).toHaveLength(1);
  });

  it("MCP stays active between calls, so a popup right after one is still queued", async () => {
    await client.callTool({ name: "list_elements", arguments: {} });
    expect(McpActivity.isActive()).toBe(true);
    notify({ message: "between calls" });
    expect(dialog.showMessageBox).not.toHaveBeenCalled();
  });

  it("appendNotices leaves results without content alone", () => {
    notify({ message: "x" }); // not active: shown, nothing queued
    expect(appendNotices(undefined)).toBeUndefined();
    expect(appendNotices({ content: [] })).toEqual({ content: [] });
  });
});
