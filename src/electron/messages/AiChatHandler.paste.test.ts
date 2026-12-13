/** @jest-environment node */
// Pasting a screenshot into the AI chat: the image is read from the clipboard.
// Electron's clipboard is async and ClipboardItem-based (readImage() was removed).
const clipboardRead = jest.fn();
jest.mock("electron", () => ({
  ...jest.requireActual("../../test-utils/mocks/electron"),
  clipboard: { read: clipboardRead, writeText: jest.fn(), readText: jest.fn(), clear: jest.fn() },
  nativeImage: {
    createFromBuffer: jest.fn((buf: Buffer) => ({ isEmpty: () => buf.length === 0, bytes: buf.toString() })),
    createFromPath: jest.fn(),
  },
}));
jest.mock("../auth/AuthManager", () => ({ AuthManager: { getToken: jest.fn() }, SERVER_URL: "https://server.test" }));
jest.mock("../LicenseFeaturesManager", () => ({ LicenseFeaturesManager: { canUseAiChat: jest.fn(() => true) } }));
jest.mock("@modelcontextprotocol/sdk/client/index.js", () => ({ Client: jest.fn() }));
jest.mock("@modelcontextprotocol/sdk/client/streamableHttp.js", () => ({ StreamableHTTPClientTransport: jest.fn() }));

import { readClipboardImage } from "./AiChatHandler";

const blob = (s: string) => ({ arrayBuffer: async () => new TextEncoder().encode(s).buffer }) as any;
const item = (entries: Record<string, string>) => ({
  types: Object.keys(entries),
  getType: jest.fn(async (t: string) => blob(entries[t])),
});

describe("readClipboardImage", () => {
  it("returns the clipboard's PNG", async () => {
    clipboardRead.mockResolvedValue([item({ "image/png": "png-data" })]);
    const img: any = await readClipboardImage();
    expect(img.bytes).toBe("png-data");
  });

  it("finds an image alongside text (an image copied from a browser)", async () => {
    clipboardRead.mockResolvedValue([item({ "text/html": "<img>", "image/jpeg": "jpg-data" })]);
    const img: any = await readClipboardImage();
    expect(img.bytes).toBe("jpg-data");
  });

  it("returns null when the clipboard holds only text", async () => {
    clipboardRead.mockResolvedValue([item({ "text/plain": "hello" })]);
    expect(await readClipboardImage()).toBeNull();
  });

  it("returns null for an empty clipboard or an unreadable image", async () => {
    clipboardRead.mockResolvedValue([]);
    expect(await readClipboardImage()).toBeNull();
    clipboardRead.mockResolvedValue([item({ "image/png": "" })]);
    expect(await readClipboardImage()).toBeNull();
  });
});
