/** @jest-environment node */
// With an enterprise policy in force, nothing that the policy turns off may touch the
// network. fetch and the https/http modules are spies that fail the test if called.
jest.mock("electron", () => {
  const base = jest.requireActual("../test-utils/mocks/electron");
  return { ...base, app: { ...base.app, isPackaged: true } };
});
const httpsGet = jest.fn();
jest.mock("https", () => ({ ...jest.requireActual("https"), get: httpsGet }));
jest.mock("http", () => ({ ...jest.requireActual("http"), get: jest.fn() }));
jest.mock("@modelcontextprotocol/sdk/client/index.js", () => ({ Client: jest.fn() }));
jest.mock("@modelcontextprotocol/sdk/client/streamableHttp.js", () => ({ StreamableHTTPClientTransport: jest.fn() }));

import * as fs from "fs";
import * as path from "path";
import { dialog } from "electron";
import { userDataDir } from "../test-utils/mocks/electron";
import { ManagedPolicy } from "./ManagedPolicy";

const fetchSpy = jest.fn(async () => { throw new Error("network call made under policy"); });
(global as any).fetch = fetchSpy;

const ENV = ["ZSTUDIO_DISABLE_TELEMETRY", "ZSTUDIO_DISABLE_AUTO_UPDATE", "ZSTUDIO_DISABLE_MCP_SERVER", "ZSTUDIO_DISABLE_CLOUD_FEATURES"];
function setPolicy(env: Record<string, string>) {
  for (const k of ENV) delete process.env[k];
  Object.assign(process.env, env);
  ManagedPolicy.resetForTests();
}
afterEach(() => { setPolicy({}); jest.clearAllMocks(); });

describe("disableCloudFeatures", () => {
  beforeEach(() => setPolicy({ ZSTUDIO_DISABLE_CLOUD_FEATURES: "1" }));

  it("refuses sign-in, registration and password reset without contacting the server", async () => {
    const { AuthManager } = require("./auth/AuthManager");
    expect(await AuthManager.emailLogin("a@b.c", "pw")).toBe(ManagedPolicy.DISABLED_MESSAGE);
    expect(await AuthManager.register("a@b.c", "pw")).toBe(ManagedPolicy.DISABLED_MESSAGE);
    expect(await AuthManager.forgotPassword("a@b.c")).toBe(ManagedPolicy.DISABLED_MESSAGE);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("ignores a saved login token and stays signed out on startup", async () => {
    fs.writeFileSync(path.join(userDataDir, "zstudio_auth_token.json"), JSON.stringify({ token: "x".repeat(40) }));
    const { AuthManager } = require("./auth/AuthManager");
    const { LicenseFeaturesManager } = require("./LicenseFeaturesManager");
    expect(AuthManager.getToken()).toBeNull();
    expect(await AuthManager.runAccountFlow(null)).toEqual({ signedIn: false });
    expect(LicenseFeaturesManager.canUseAiChat()).toBe(false);
    expect(LicenseFeaturesManager.canUseAiGeneration()).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    fs.rmSync(path.join(userDataDir, "zstudio_auth_token.json"));
  });

  it("never marks the app signed in, even from a sign-in link", () => {
    const { AuthManager } = require("./auth/AuthManager");
    const { LicenseFeaturesManager } = require("./LicenseFeaturesManager");
    LicenseFeaturesManager.setSignedIn(true);
    expect(LicenseFeaturesManager.isSignedIn()).toBe(false);
    AuthManager.handleDeepLink("zstudio://auth?token=" + "x".repeat(40));
    expect(LicenseFeaturesManager.isSignedIn()).toBe(false);
  });

  it("skips the zstudiosltd.com config check", async () => {
    const { ServerValidator } = require("./ServerValidator");
    await ServerValidator.validateServer();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("blocks direct OpenAI calls with the user's own key", async () => {
    const { OpenAiImageGeneration } = require("./ai/OpenAiImageGeneration");
    const { AiHierarchyGeneration } = require("./ai/AiHierarchyGeneration");
    await expect(OpenAiImageGeneration.generateImage("cat", 64, 64, false, "sk-x")).rejects.toThrow(ManagedPolicy.DISABLED_MESSAGE);
    await expect(AiHierarchyGeneration.generateHierarchy("a menu", "sk-x")).rejects.toThrow(ManagedPolicy.DISABLED_MESSAGE);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("doesn't fetch AI prices, credit packs, balance or checkout, or generate", async () => {
    const { AiManager } = require("./ai/AiManager");
    expect(await AiManager.getAiPrices()).toBeNull();
    expect(await AiManager.getCreditPacks()).toBeNull();
    expect(await AiManager.getBalance()).toBeNull();
    expect(await AiManager.getPurchaseCheckoutUrl("pack")).toBeNull();
    expect(await AiManager.callGenerate({ prompt: "x", transparentBackground: false })).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("doesn't send crash reports", () => {
    const { CrashReporter } = require("./CrashReporter");
    CrashReporter.report("main-uncaughtException", { message: "boom-cloud", stack: "at x" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("also stops update checks (they go to zstudiosltd.com)", async () => {
    expect(ManagedPolicy.autoUpdateAllowed()).toBe(false);
  });
});

describe("disableTelemetry", () => {
  beforeEach(() => setPolicy({ ZSTUDIO_DISABLE_TELEMETRY: "1" }));

  it("turns usage statistics off and keeps them off if the user tries to re-enable", () => {
    const { Analytics } = require("./Analytics");
    expect(Analytics.isUserEnabled()).toBe(false);
    Analytics.setUserEnabled(true);
    expect(Analytics.isUserEnabled()).toBe(false);
  });

  it("doesn't send crash reports", () => {
    const { CrashReporter } = require("./CrashReporter");
    CrashReporter.report("main-uncaughtException", { message: "boom-telemetry", stack: "at y" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("crash reports without any policy", () => {
  it("respect the user's usage-statistics opt-out", () => {
    setPolicy({});
    const { Analytics } = require("./Analytics");
    const { CrashReporter } = require("./CrashReporter");
    Analytics.setUserEnabled(false);
    CrashReporter.report("main-uncaughtException", { message: "boom-optout", stack: "at z" });
    expect(fetchSpy).not.toHaveBeenCalled();
    Analytics.setUserEnabled(true);
  });

  it("are still sent when the user allows usage statistics", () => {
    setPolicy({});
    const { Analytics } = require("./Analytics");
    const { CrashReporter } = require("./CrashReporter");
    Analytics.setUserEnabled(true);
    CrashReporter.report("main-uncaughtException", { message: "boom-allowed", stack: "at w" });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

describe("disableAutoUpdate", () => {
  beforeEach(() => setPolicy({ ZSTUDIO_DISABLE_AUTO_UPDATE: "1" }));

  it("never checks, downloads or offers updates", async () => {
    const { AppUpdater } = require("./AppUpdater");
    const updater = AppUpdater.getInstance();
    await updater.checkForUpdates(undefined, false, "https://server.test");
    updater.checkForUpdatesPublic(undefined, false);
    updater.offerUpdate("https://example.test/zStudio.dmg", "9.9.9");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(httpsGet).not.toHaveBeenCalled();
    expect(dialog.showMessageBox).not.toHaveBeenCalled();
  });

  it("tells the user updates are managed when they check from the menu", async () => {
    const { AppUpdater } = require("./AppUpdater");
    await AppUpdater.getInstance().checkForUpdates(undefined, true, "https://server.test");
    expect(dialog.showMessageBox).toHaveBeenCalledWith(expect.objectContaining({ message: "Updates are managed by your organisation." }));
  });
});

describe("disableMcpServer", () => {
  beforeEach(() => setPolicy({ ZSTUDIO_DISABLE_MCP_SERVER: "1" }));

  it("doesn't open the local MCP port", () => {
    const { McpServer } = require("./McpServer");
    const server = new McpServer(0);
    server.start({ webContents: { send: jest.fn() } } as any);
    expect(server.isRunning()).toBe(false);
    expect(server.getPort()).toBeFalsy();
  });
});
