/** @jest-environment node */
jest.mock("electron", () => require("../test-utils/mocks/electron"));

import * as fs from "fs";
import * as path from "path";
import { safeStorage } from "electron";
import { userDataDir } from "../test-utils/mocks/electron";
import { SecureStore } from "./SecureStore";
import { AuthManager } from "./auth/AuthManager";
import { FileUtils } from "./FileUtils";

const f = (name: string) => path.join(userDataDir, name);
const exists = (name: string) => fs.existsSync(f(name));
const raw = (name: string) => fs.readFileSync(f(name), "utf-8");
const FILES = ["zstudio_auth_token.json", "zstudio_auth_pw.json", "openai_api_key.json", "zstudio_auth_token.enc", "zstudio_auth_pw.enc", "openai_api_key.enc"];
const TOKEN = "eyJhbGciOiJIUzI1NiJ9." + "t".repeat(40);
const KEY = "sk-" + "k".repeat(45);

beforeEach(async () => {
  FILES.forEach((n) => { try { fs.unlinkSync(f(n)); } catch { /* none */ } });
  (safeStorage.isAsyncEncryptionAvailable as jest.Mock).mockResolvedValue(true);
  (safeStorage.getSelectedStorageBackend as jest.Mock).mockReturnValue("gnome_libsecret");
  await SecureStore.init();
});

describe("SecureStore", () => {
  it("encrypts secrets at rest: nothing readable on disk", async () => {
    AuthManager.saveToken(TOKEN);
    AuthManager.savePassword("hunter2-password");
    FileUtils.saveOpenAiApiKey(KEY);
    await SecureStore.flush();
    for (const [file, secret] of [["zstudio_auth_token.enc", TOKEN], ["zstudio_auth_pw.enc", "hunter2-password"], ["openai_api_key.enc", KEY]]) {
      expect(exists(file)).toBe(true);
      expect(raw(file)).not.toContain(secret);
    }
    expect(exists("zstudio_auth_token.json")).toBe(false);
    expect(exists("zstudio_auth_pw.json")).toBe(false);
    expect(exists("openai_api_key.json")).toBe(false);
  });

  it("writes the encrypted files readable only by the user", async () => {
    AuthManager.saveToken(TOKEN);
    await SecureStore.flush();
    if (process.platform !== "win32") expect(fs.statSync(f("zstudio_auth_token.enc")).mode & 0o077).toBe(0);
  });

  it("returns saved secrets immediately and after a restart", async () => {
    AuthManager.saveToken(TOKEN);
    FileUtils.saveOpenAiApiKey(KEY);
    expect(AuthManager.getToken()).toBe(TOKEN);
    await SecureStore.flush();
    await SecureStore.init(); // next launch
    expect(AuthManager.getToken()).toBe(TOKEN);
    expect(FileUtils.getOpenAiApiKey()).toBe(KEY);
  });

  it("migrates plain-text secrets from older versions, then deletes them", async () => {
    fs.writeFileSync(f("zstudio_auth_token.json"), JSON.stringify({ token: TOKEN, savedAt: 1 }));
    fs.writeFileSync(f("zstudio_auth_pw.json"), JSON.stringify({ password: "old-pw" }));
    fs.writeFileSync(f("openai_api_key.json"), JSON.stringify({ apiKey: KEY }, null, 2));
    await SecureStore.init();
    expect(AuthManager.getToken()).toBe(TOKEN);
    expect(AuthManager.getPassword()).toBe("old-pw");
    expect(FileUtils.getOpenAiApiKey()).toBe(KEY);
    expect(exists("zstudio_auth_token.json")).toBe(false);
    expect(exists("zstudio_auth_pw.json")).toBe(false);
    expect(exists("openai_api_key.json")).toBe(false);
    expect(raw("zstudio_auth_token.enc")).not.toContain(TOKEN);
  });

  it("deletes an unreadable plain-text file instead of keeping it", async () => {
    fs.writeFileSync(f("zstudio_auth_pw.json"), "{ broken");
    await SecureStore.init();
    expect(AuthManager.getPassword()).toBeNull();
    expect(exists("zstudio_auth_pw.json")).toBe(false);
  });

  it("removes secrets on sign-out, including a write still in progress", async () => {
    AuthManager.saveToken(TOKEN);
    AuthManager.clearToken();
    await SecureStore.flush();
    expect(AuthManager.getToken()).toBeNull();
    expect(exists("zstudio_auth_token.enc")).toBe(false);
    await SecureStore.init();
    expect(AuthManager.getToken()).toBeNull();
  });

  it("ignores a corrupted encrypted file", async () => {
    fs.writeFileSync(f("zstudio_auth_token.enc"), "garbage");
    jest.spyOn(console, "error").mockImplementation(() => {});
    await SecureStore.init();
    expect(AuthManager.getToken()).toBeNull();
  });

  it("keeps validating the OpenAI key format", () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    FileUtils.saveOpenAiApiKey("not-a-key");
    expect(FileUtils.getOpenAiApiKey()).toBeNull();
  });

  describe.each([
    ["no OS encryption", () => (safeStorage.isAsyncEncryptionAvailable as jest.Mock).mockResolvedValue(false)],
    ["Linux basic_text backend (not real encryption)", () => {
      Object.defineProperty(process, "platform", { value: "linux" });
      (safeStorage.getSelectedStorageBackend as jest.Mock).mockReturnValue("basic_text");
    }],
  ])("without real encryption (%s)", (_label, setup) => {
    const platform = process.platform;
    beforeEach(async () => {
      jest.spyOn(console, "warn").mockImplementation(() => {});
      setup();
      await SecureStore.init();
    });
    afterEach(() => Object.defineProperty(process, "platform", { value: platform }));

    it("never writes a secret to disk, in any form", async () => {
      AuthManager.saveToken(TOKEN);
      AuthManager.savePassword("pw");
      FileUtils.saveOpenAiApiKey(KEY);
      await SecureStore.flush();
      FILES.forEach((n) => expect(exists(n)).toBe(false));
      expect(SecureStore.isEncrypted()).toBe(false);
    });

    it("still works for this session", () => {
      AuthManager.saveToken(TOKEN);
      expect(AuthManager.getToken()).toBe(TOKEN);
    });

    it("reads an older plain-text file but leaves it (no sign-out every launch)", async () => {
      fs.writeFileSync(f("zstudio_auth_token.json"), JSON.stringify({ token: TOKEN }));
      await SecureStore.init();
      expect(AuthManager.getToken()).toBe(TOKEN);
      expect(exists("zstudio_auth_token.json")).toBe(true);
    });
  });
});
