/** @jest-environment node */
jest.mock("electron", () => require("../../test-utils/mocks/electron"));
jest.mock("electron-log", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
const checkForUpdates = jest.fn();
jest.mock("../AppUpdater", () => ({ AppUpdater: { getInstance: () => ({ checkForUpdates }) } }));
jest.mock("./AuthWindow", () => ({ AuthWindow: { close: jest.fn(), sendMessage: jest.fn() } }));
jest.mock("../TopMenu", () => ({ TopMenu: { getMenu: () => [] } }));
jest.mock("../Analytics", () => ({ Analytics: {} }));
jest.mock("./AuthMessageSender", () => ({ AuthMessageSender: { sendAuthStatusChanged: jest.fn() } }));

import * as fs from "fs";
import { app } from "electron";
import { AuthManager, SERVER_URL } from "./AuthManager";
import { AuthWindow } from "./AuthWindow";
import { LicenseFeaturesManager } from "../LicenseFeaturesManager";
import { userDataDir } from "../../test-utils/mocks/electron";
import { SecureStore } from "../SecureStore";

// Routes fetch by URL path ("/login", "/user/me", ...) to a canned { status, body }.
type Route = { status?: number; body?: any } | ((init: any) => { status?: number; body?: any });
const routes = (table: Record<string, Route | Route[]>) => {
  const queues: Record<string, Route[]> = {};
  for (const [k, v] of Object.entries(table)) queues[k] = Array.isArray(v) ? [...v] : [v];
  global.fetch = jest.fn(async (url: string, init?: any) => {
    const p = new URL(url).pathname;
    const q = queues[p];
    if (!q) throw new Error("offline: " + p);
    const r = q.length > 1 ? q.shift()! : q[0];
    const { status = 200, body = {} } = typeof r === "function" ? r(init) : r;
    return { ok: status < 400, status, json: async () => body } as any;
  }) as any;
  return global.fetch as jest.Mock;
};

const jwt = (payload: object) => ["h", Buffer.from(JSON.stringify(payload)).toString("base64url"), "s"].join(".");
const TOKEN = "token-" + "x".repeat(20);

const wipeUserData = () => {
  for (const f of fs.readdirSync(userDataDir)) fs.rmSync(`${userDataDir}/${f}`, { recursive: true, force: true });
  SecureStore.resetForTests(); // the token and password are held in memory (decrypted at startup)
};

describe("AuthManager", () => {
  const realFetch = global.fetch;
  beforeEach(() => {
    wipeUserData();
    jest.clearAllMocks();
    LicenseFeaturesManager.setSignedIn(false);
    jest.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    global.fetch = realFetch;
    jest.restoreAllMocks();
    (app as any).isPackaged = false;
  });

  describe("local credential storage", () => {
    it("token: save/get/clear, and isLoggedIn follows it", () => {
      expect(AuthManager.getToken()).toBeNull();
      AuthManager.saveToken(TOKEN);
      expect(AuthManager.getToken()).toBe(TOKEN);
      expect(AuthManager.isLoggedIn()).toBe(true);
      AuthManager.clearToken();
      expect(AuthManager.isLoggedIn()).toBe(false);
    });

    it("treats implausibly short tokens as absent", () => {
      AuthManager.saveToken("short");
      expect(AuthManager.getToken()).toBeNull();
    });

    it.each([
      ["password", "savePassword", "getPassword", "clearPassword", "pw", null],
      ["email", "saveUserEmail", "getUserEmail", "clearUserEmail", "a@b.c", ""],
    ] as const)("%s round-trips and clears", (_l, save, get, clear, value, empty) => {
      (AuthManager as any)[save](value);
      expect((AuthManager as any)[get]()).toBe(value);
      (AuthManager as any)[clear]();
      expect((AuthManager as any)[get]()).toBe(empty);
    });

    it("an empty saved password counts as none", () => {
      AuthManager.savePassword("");
      expect(AuthManager.getPassword()).toBeNull();
    });

    it("corrupt files read as empty instead of throwing", () => {
      for (const f of ["zstudio_auth_token.json", "zstudio_auth_pw.json", "zstudio_user_email.json"]) {
        fs.writeFileSync(`${userDataDir}/${f}`, "{");
      }
      expect(AuthManager.getToken()).toBeNull();
      expect(AuthManager.getPassword()).toBeNull();
      expect(AuthManager.getUserEmail()).toBe("");
    });

    it("authHeaders uses the login token", () => {
      expect(AuthManager.authHeaders().Authorization).toBe("Bearer ");
      AuthManager.saveToken(TOKEN);
      expect(AuthManager.authHeaders().Authorization).toBe(`Bearer ${TOKEN}`);
    });
  });

  describe("isTokenExpired", () => {
    const now = Math.floor(Date.now() / 1000);
    it.each([
      ["future exp", jwt({ exp: now + 3600 }), false],
      ["past exp", jwt({ exp: now - 1 }), true],
      ["no exp claim", jwt({ sub: 1 }), false],
      ["not a jwt", "garbage", true],
      ["bad payload", "a.!!!.c", true],
    ])("%s", (_l, token, expected) => {
      expect(AuthManager.isTokenExpired(token)).toBe(expected);
    });
  });

  describe("email auth", () => {
    it("login saves token and password on success", async () => {
      routes({ "/login": { body: { success: true, token: TOKEN } } });
      expect(await AuthManager.emailLogin("a@b.c", "pw")).toBeNull();
      expect(AuthManager.getToken()).toBe(TOKEN);
      expect(AuthManager.getPassword()).toBe("pw");
    });

    it("login returns the server's error message", async () => {
      routes({ "/login": { status: 401, body: { success: false, error: "Wrong password" } } });
      expect(await AuthManager.emailLogin("a@b.c", "pw")).toBe("Wrong password");
      expect(AuthManager.getToken()).toBeNull();
    });

    it("register behaves like login", async () => {
      routes({ "/register": { body: { success: true, token: TOKEN } } });
      expect(await AuthManager.register("a@b.c", "pw")).toBeNull();
      expect(AuthManager.getToken()).toBe(TOKEN);
    });

    it("network failures return a friendly message", async () => {
      routes({});
      expect(await AuthManager.emailLogin("a", "b")).toMatch(/Could not connect/);
      expect(await AuthManager.register("a", "b")).toMatch(/Could not connect/);
      expect(await AuthManager.forgotPassword("a")).toMatch(/Could not connect/);
    });

    it("forgotPassword succeeds on ok and reports server errors", async () => {
      routes({ "/forgot-password": [{ body: { success: true } }, { status: 404, body: { error: "No such user" } }] });
      expect(await AuthManager.forgotPassword("a@b.c")).toBeNull();
      expect(await AuthManager.forgotPassword("a@b.c")).toBe("No such user");
    });
  });

  describe("silentReLogin", () => {
    it("logs in again with the saved email and password", async () => {
      AuthManager.saveUserEmail("a@b.c");
      AuthManager.savePassword("pw");
      const f = routes({ "/login": { body: { success: true, token: TOKEN } } });
      expect(await AuthManager.silentReLogin()).toBe(TOKEN);
      expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ email: "a@b.c", password: "pw" });
    });

    it("returns null with no stored credentials", async () => {
      expect(await AuthManager.silentReLogin()).toBeNull();
    });
  });

  describe("runAccountFlow (no plans: signing in only unlocks cloud features)", () => {
    const future = () => jwt({ exp: Math.floor(Date.now() / 1000) + 3600 });
    const past = () => jwt({ exp: Math.floor(Date.now() / 1000) - 3600 });

    it("signed out: local features on, cloud features off", async () => {
      routes({});
      expect(await AuthManager.runAccountFlow(null)).toEqual({ signedIn: false });
      expect(LicenseFeaturesManager.hasFeature("photoshopImporter")).toBe(true);
      expect(LicenseFeaturesManager.canUseAiGeneration()).toBe(false);
      expect(LicenseFeaturesManager.canUseAiChat()).toBe(false);
    });

    it("signed in with a valid token: cloud features on, no server licence call", async () => {
      AuthManager.saveToken(future());
      const f = routes({});
      expect(await AuthManager.runAccountFlow(null)).toEqual({ signedIn: true });
      expect(LicenseFeaturesManager.canUseAiGeneration()).toBe(true);
      expect(f).not.toHaveBeenCalled();
    });

    it("silently re-logs in when the token expired", async () => {
      AuthManager.saveToken(past());
      AuthManager.saveUserEmail("a@b.c");
      AuthManager.savePassword("pw");
      const fresh = future();
      routes({ "/login": { body: { success: true, token: fresh } } });
      expect(await AuthManager.runAccountFlow(null)).toEqual({ signedIn: true });
      expect(AuthManager.getToken()).toBe(fresh);
    });

    it("reports an expired login when re-login is not possible", async () => {
      AuthManager.saveToken(past());
      routes({});
      expect(await AuthManager.runAccountFlow(null)).toEqual({ signedIn: false, tokenExpired: true });
      expect(AuthManager.getToken()).toBeNull();
    });
  });

  describe("runCheckUpdateFlow", () => {
    it("asks the server's /check-update (no account needed), falling back to the public release file", async () => {
      await AuthManager.runCheckUpdateFlow(null, "1.0", true);
      expect(checkForUpdates).toHaveBeenCalledWith(expect.any(Function), true, SERVER_URL);
    });
  });

  describe("getUserInfo", () => {
    it("returns the user and clears the token on 401/403", async () => {
      AuthManager.saveToken(TOKEN);
      routes({ "/user/me": [{ body: { user: { email: "a@b.c" } } }, { status: 403 }] });
      expect(await AuthManager.getUserInfo()).toEqual({ email: "a@b.c" });
      expect(await AuthManager.getUserInfo()).toBeNull();
      expect(AuthManager.getToken()).toBeNull();
    });

    it("returns null with no credentials", async () => {
      routes({});
      expect(await AuthManager.getUserInfo()).toBeNull();
    });
  });

  describe("handleDeepLink", () => {
    it("saves the OAuth token, notifies the window and closes the auth window", async () => {
      routes({ "/user/me": { body: { user: { email: "a@b.c" } } } });
      const send = jest.fn();
      AuthManager.handleDeepLink(`zstudio://auth?token=${TOKEN}`, { webContents: { send } } as any);
      expect(AuthManager.getToken()).toBe(TOKEN);
      expect(LicenseFeaturesManager.canUseAiGeneration()).toBe(true);
      await new Promise((r) => setTimeout(r, 0));
      expect(send).toHaveBeenCalledWith("data-from-main", { message: "authStatusChanged", payload: { loggedIn: true, user: { email: "a@b.c" } } });
      expect(AuthWindow.close).toHaveBeenCalled();
    });

    it("forwards OAuth errors to the auth window", () => {
      AuthManager.handleDeepLink("zstudio://auth?error=denied");
      expect(AuthWindow.sendMessage).toHaveBeenCalledWith({ message: "authError", payload: "denied" });
    });

    it("ignores other hosts and unparseable URLs", () => {
      AuthManager.handleDeepLink("zstudio://other?token=" + TOKEN);
      AuthManager.handleDeepLink("not a url");
      expect(AuthManager.getToken()).toBeNull();
    });
  });
});
