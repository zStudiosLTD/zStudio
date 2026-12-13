// Minimal stand-in for the `electron` module, for main-process unit tests.
// Use with:
//
//   jest.mock("electron", () => require("../test-utils/mocks/electron"));
//
// `app.getPath()` points at a per-run temp dir (see `userDataDir`) so code that
// persists settings to userData writes somewhere disposable. BrowserWindow is a
// jest.fn class so tests can inspect created windows via `BrowserWindow.mock`.
import * as os from "os";
import * as path from "path";
import * as fs from "fs";

export const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "zstudio-test-"));

export const app = {
  getPath: jest.fn(() => userDataDir),
  getVersion: jest.fn(() => "0.0.0-test"),
  isPackaged: false,
  on: jest.fn(),
  quit: jest.fn(),
};

export const ipcMain = {
  on: jest.fn(),
  once: jest.fn(),
  handle: jest.fn(),
  removeAllListeners: jest.fn(),
};

export const BrowserWindow = jest.fn().mockImplementation(() => ({
  setMenu: jest.fn(),
  on: jest.fn(),
  once: jest.fn(),
  loadURL: jest.fn(),
  close: jest.fn(),
  focus: jest.fn(),
  isDestroyed: jest.fn(() => false),
  isFullScreen: jest.fn(() => false),
  setFullScreen: jest.fn(),
  getBounds: jest.fn(() => ({ x: 0, y: 0, width: 800, height: 600 })),
  webContents: { send: jest.fn() },
}));

export const dialog = { showMessageBox: jest.fn(), showOpenDialog: jest.fn(), showSaveDialog: jest.fn() };
export const shell = { openExternal: jest.fn(), showItemInFolder: jest.fn() };
export const clipboard = { writeText: jest.fn(), readText: jest.fn() };
export const Menu = { buildFromTemplate: jest.fn(), setApplicationMenu: jest.fn() };
export const protocol = {};
export const screen = {};
export const session = {};
export const webContents = {};

export const nativeImage = {
  createFromPath: jest.fn(() => ({ getSize: () => ({ width: 0, height: 0 }), toDataURL: () => "data:image/png;base64,AAAA" })),
};

// safeStorage stand-in: "encrypts" by prefixing and base64-encoding, so tests can tell
// ciphertext from plain text. Flip isAsyncEncryptionAvailable to test the fallback.
export const safeStorage = {
  isAsyncEncryptionAvailable: jest.fn(async () => true),
  getSelectedStorageBackend: jest.fn(() => "gnome_libsecret"),
  encryptStringAsync: jest.fn(async (s: string) => Buffer.from("ENC:" + Buffer.from(s, "utf-8").toString("base64"))),
  decryptStringAsync: jest.fn(async (b: Buffer) => {
    const str = b.toString("utf-8");
    if (!str.startsWith("ENC:")) throw new Error("not encrypted by safeStorage");
    return { result: Buffer.from(str.slice(4), "base64").toString("utf-8"), shouldReEncrypt: false };
  }),
};
