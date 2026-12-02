jest.mock("electron", () => require("../../test-utils/mocks/electron"));
jest.mock("../auth/AuthManager", () => ({ AuthManager: { getToken: jest.fn() }, SERVER_URL: "https://server.test" }));
jest.mock("../LicenseFeaturesManager", () => ({ LicenseFeaturesManager: { canUseAiChat: jest.fn(() => true) } }));
// The MCP client is only used by the chat loop, not by what's tested here (and its HTTP
// transport pulls in an ESM-only dependency Jest can't load).
jest.mock("@modelcontextprotocol/sdk/client/index.js", () => ({ Client: jest.fn() }));
jest.mock("@modelcontextprotocol/sdk/client/streamableHttp.js", () => ({ StreamableHTTPClientTransport: jest.fn() }));

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { nativeImage } from "electron";
import {
    attachmentsFromPaths,
    chatStateForTests,
    CORE_SYSTEM_PROMPT,
    pruneHistory,
    toToolResultContent,
    trimOldToolResults,
} from "./AiChatHandler";

// One tool round: the assistant's tool_use and the user message carrying its result.
const round = (i: number, content: any, tool = "list_elements") => [
    { role: "assistant", content: [{ type: "tool_use", id: `t${i}`, name: tool, input: {} }] },
    { role: "user", content: [{ type: "tool_result", tool_use_id: `t${i}`, content }] },
];
const resultOf = (history: any[], i: number) =>
    history.find((m) => m.role === "user" && Array.isArray(m.content) && m.content[0]?.tool_use_id === `t${i}`).content[0].content;

describe("AiChatHandler", () => {
    beforeEach(() => chatStateForTests.reset());

    describe("toToolResultContent", () => {
        it("keeps a text-only result as one string", () => {
            expect(toToolResultContent({ content: [{ type: "text", text: "a" }, { type: "text", text: "b" }] })).toBe("a\nb");
        });

        it("passes images through as image blocks, not base64 text", () => {
            // Regression: images used to be JSON.stringify'd, so the model never saw capture_scene.
            const out = toToolResultContent({ content: [{ type: "image", data: "QUJD", mimeType: "image/jpeg" }, { type: "text", text: "{\"ok\":true}" }] });
            expect(out).toEqual([
                { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "QUJD" } },
                { type: "text", text: "{\"ok\":true}" },
            ]);
        });

        it("caps a huge result and says how to get the rest", () => {
            const out = toToolResultContent({ content: [{ type: "text", text: "x".repeat(100_000) }] }) as string;
            expect(out.length).toBeLessThan(41_000);
            expect(out).toMatch(/truncated .* list_elements\(parent=/);
        });
    });

    describe("history trimming (prompt-cache friendly)", () => {
        const build = (rounds: number) => {
            const h: any[] = [{ role: "user", content: "place the symbols" }];
            for (let i = 0; i < rounds; i++) h.push(...round(i, "r".repeat(5000)));
            return h;
        };

        it("leaves history untouched until untrimmed rounds pile up", () => {
            const h = build(8);
            const before = JSON.stringify(h);
            trimOldToolResults(h);
            expect(JSON.stringify(h)).toBe(before);
            expect(chatStateForTests.settledUpTo()).toBe(-1);
        });

        it("then trims all but the newest rounds in one batch and marks where history is settled", () => {
            const h = build(9);
            trimOldToolResults(h);
            for (let i = 0; i < 6; i++) expect(resultOf(h, i)).toMatch(/…\[trimmed]$/);
            for (let i = 6; i < 9; i++) expect(resultOf(h, i)).toHaveLength(5000);
            // The message before the oldest untrimmed result (round 6's user message is at index 14).
            expect(chatStateForTests.settledUpTo()).toBe(13);
        });

        it("doesn't rewrite anything between batches, so each step hits the cache", () => {
            const h = build(9);
            trimOldToolResults(h);
            const prefix = JSON.stringify(h);
            for (let i = 9; i < 14; i++) {
                h.push(...round(i, "r".repeat(5000)));
                trimOldToolResults(h);
                expect(JSON.stringify(h).startsWith(prefix.slice(0, -1))).toBe(true);
            }
            expect(chatStateForTests.settledUpTo()).toBe(13);
        });

        it("replaces old capture images with a short note", () => {
            const h: any[] = [{ role: "user", content: "go" }];
            h.push(...round(0, [{ type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } }, { type: "text", text: "ok" }]));
            for (let i = 1; i < 10; i++) h.push(...round(i, "small"));
            trimOldToolResults(h);
            const r0 = resultOf(h, 0);
            expect(r0.some((b: any) => b.type === "image")).toBe(false);
            expect(r0[0].text).toMatch(/capture_scene image removed/);
        });

        it("never trims loaded docs", () => {
            const h: any[] = [{ role: "user", content: "go" }];
            h.push(...round(0, "d".repeat(9000), "get_zstudio_docs"));
            for (let i = 1; i < 10; i++) h.push(...round(i, "r".repeat(5000)));
            trimOldToolResults(h);
            expect(resultOf(h, 0)).toHaveLength(9000);
            expect(resultOf(h, 1)).toMatch(/…\[trimmed]$/);
        });

        it("prunes old exchanges in one go, down to half the limit", () => {
            const h: any[] = [];
            for (let i = 0; i < 13; i++) h.push({ role: "user", content: `q${i}` }, { role: "assistant", content: `a${i}` });
            pruneHistory(h);
            expect(h).toHaveLength(12);
            expect(h[0]).toEqual({ role: "user", content: "q7" });
            const kept = JSON.stringify(h);
            h.push({ role: "user", content: "q13" }, { role: "assistant", content: "a13" });
            pruneHistory(h); // well under the limit again: nothing more is dropped
            expect(JSON.stringify(h).startsWith(kept.slice(0, -1))).toBe(true);
        });
    });

    describe("attachments", () => {
        let dir: string;
        beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "chat-att-")); });

        it("attaches text files with their path, and refuses big or unsupported files", () => {
            const md = path.join(dir, "spec.md");
            const big = path.join(dir, "huge.json");
            const exe = path.join(dir, "tool.exe");
            fs.writeFileSync(md, "# Reels\n5x3");
            fs.writeFileSync(big, "x".repeat(250_000));
            fs.writeFileSync(exe, "MZ");
            const { attachments, rejected } = attachmentsFromPaths([md, big, exe]);
            expect(attachments).toEqual([{ name: "spec.md", mimeType: "text/plain", data: "# Reels\n5x3", isImage: false, path: md }]);
            expect(rejected).toEqual([expect.stringMatching(/^huge\.json \(over/), "tool.exe (only images and text files)"]);
        });

        it("attaches images scaled for the model, keeping the original path", () => {
            const resize = jest.fn(() => ({ toPNG: () => Buffer.from("small") }));
            (nativeImage.createFromPath as jest.Mock).mockReturnValueOnce({
                isEmpty: () => false, getSize: () => ({ width: 2048, height: 1024 }), resize, toPNG: () => Buffer.from("big"),
            });
            const { attachments } = attachmentsFromPaths(["/art/mockup.png"]);
            expect(resize).toHaveBeenCalledWith({ width: 1024, height: 512 });
            expect(attachments[0]).toMatchObject({ name: "mockup.png", mimeType: "image/png", isImage: true, path: "/art/mockup.png", data: Buffer.from("small").toString("base64") });
        });
    });

    it("the system prompt carries the rules that fixed the in-app chat", () => {
        expect(CORE_SYSTEM_PROMPT).toMatch(/Never call get_scene/);
        expect(CORE_SYSTEM_PROMPT).toMatch(/Templates are shared/);
        expect(CORE_SYSTEM_PROMPT).toMatch(/Infer structure from geometry/);
        expect(CORE_SYSTEM_PROMPT).toMatch(/capture_scene once/);
        expect(CORE_SYSTEM_PROMPT).toMatch(/"choices"/);
    });
});
