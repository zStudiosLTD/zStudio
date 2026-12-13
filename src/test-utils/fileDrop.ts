// Helpers for testing files dragged or pasted into the app.
//
// Electron exposes a dropped file's absolute path in two ways, depending on version:
//   - Electron <= 31: `File.path` (non-standard, removed in Electron 32), and also
//     `webUtils.getPathForFile(file)` (available since Electron 29).
//   - Electron >= 32: only `webUtils.getPathForFile(file)`. `File.path` is undefined.
// The preload exposes webUtils.getPathForFile as `window.electron.getPathForFile`.
//
// Each test runs in both modes (see ELECTRON_MODES) so the drop code is proven to work
// on the new API and not only on the removed `File.path`.

export type ElectronMode = "electron31" | "electron32plus";
export const ELECTRON_MODES: ElectronMode[] = ["electron31", "electron32plus"];

/** Absolute OS path of each fake file, as webUtils.getPathForFile would report it. */
const osPaths = new WeakMap<File, string>();

export interface FakeFileOptions {
  /** MIME type. Default: guessed from the extension for images, else "". */
  type?: string;
  /** File contents. Default: a single byte. */
  content?: string;
}

/**
 * A File as Electron hands it to a drop or paste handler.
 * `osPath` is where it lives on disk: a file, or a directory (Electron gives a dropped
 * folder as a File whose path is the folder). Pass "" for data with no file behind it,
 * such as an image copied from a browser or a screenshot.
 */
export function makeFile(osPath: string, mode: ElectronMode, options: FakeFileOptions = {}): File {
  const name = osPath ? osPath.split(/[\\/]/).filter(Boolean).pop()! : "image.png";
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  const guessed = ["png", "jpg", "jpeg", "gif", "webp"].includes(ext) ? `image/${ext === "jpg" ? "jpeg" : ext}` : ext === "json" ? "application/json" : "";
  const file = new File([options.content ?? "x"], name, { type: options.type ?? guessed });
  osPaths.set(file, osPath);
  if (mode === "electron31") {
    Object.defineProperty(file, "path", { value: osPath, configurable: true, enumerable: true });
  }
  return file;
}

/** A FileList (jsdom can't construct one) holding the given files. */
export function makeFileList(files: File[]): FileList {
  const list: any = [...files];
  list.item = (i: number) => files[i] ?? null;
  return list as FileList;
}

/** The webUtils.getPathForFile stand-in: "" for files with no path, like Electron. */
export function getPathForFile(file: File): string {
  return osPaths.get(file) ?? "";
}

/**
 * Installs `window.electron` as the preload exposes it, with jest.fn stubs.
 * Returns the stub so tests can assert on `fromBrowser` calls.
 */
export function installElectronBridge() {
  const bridge = {
    fromBrowser: jest.fn(),
    onMessage: jest.fn(),
    fromMain: jest.fn(() => () => {}),
    showContextMenu: jest.fn(),
    getPathForFile: jest.fn(getPathForFile),
  };
  (window as any).electron = bridge;
  return bridge;
}

/** A drop event as the window receives it. jsdom has no DragEvent/DataTransfer. */
export function makeDropEvent(files: File[], x = 100, y = 100): DragEvent {
  const e = new Event("drop", { bubbles: true, cancelable: true }) as any;
  Object.defineProperty(e, "clientX", { value: x });
  Object.defineProperty(e, "clientY", { value: y });
  Object.defineProperty(e, "dataTransfer", { value: { files: makeFileList(files), items: [], types: ["Files"] } });
  return e as DragEvent;
}

/** A paste event carrying files (Finder copy) and/or clipboard items (screenshots). */
export function makePasteEvent(files: File[], items: Array<{ kind: string; type: string }> = []): ClipboardEvent {
  const e = new Event("paste", { bubbles: true, cancelable: true }) as any;
  Object.defineProperty(e, "clipboardData", { value: { files: makeFileList(files), items } });
  return e as ClipboardEvent;
}
