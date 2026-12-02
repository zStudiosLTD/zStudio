jest.mock("electron", () => require("../../test-utils/mocks/electron"));
jest.mock("../auth/AuthManager", () => ({ AuthManager: { getToken: jest.fn() }, SERVER_URL: "https://server.test" }));

import { AiManager } from "./AiManager";

// The AI Chat model menu comes from the server, so changing models needs no app release.
describe("AiManager.getAiPrices: AI Chat model menu", () => {
    const respond = (chat: any) => {
        (global as any).fetch = jest.fn(async (url: string) => {
            const body = url.endsWith("/mcp-chat/models") ? chat : { models: [], transparentBackgroundCredits: 2 };
            return { ok: true, json: async () => body };
        });
    };
    afterEach(() => { delete (global as any).fetch; });

    it("builds the menu from the models the server offers, in its order, with its default", async () => {
        respond({
            defaultModelId: "claude-sonnet-5-5",
            models: [
                { modelId: "claude-opus-5-5", provider: "claude", typicalStepCredits: 9, offerInApp: true, menuLabel: "Opus (powerful)", menuOrder: 3 },
                { modelId: "claude-haiku-5-5", provider: "claude", typicalStepCredits: 1, offerInApp: true, menuLabel: "Haiku (fast)", menuOrder: 1 },
                { modelId: "claude-sonnet-4-6", provider: "claude", typicalStepCredits: 7, offerInApp: false },
                { modelId: "gpt-4o", provider: "openai", typicalStepCredits: 7 },
            ],
        });
        const prices = await AiManager.getAiPrices();
        expect(prices!.chatModels).toEqual([
            { value: "claude-haiku-5-5", label: "Haiku (fast)", provider: "claude" },
            { value: "claude-opus-5-5", label: "Opus (powerful)", provider: "claude" },
        ]);
        expect(prices!.chatDefaultModelId).toBe("claude-sonnet-5-5");
        // Step prices still cover every model, offered or not (older builds use them).
        expect(prices!.chatStep).toMatchObject({ "claude-sonnet-4-6": 7, "gpt-4o": 7 });
    });

    it("an older server without menu fields gives an empty menu, so the app uses its built-in list", async () => {
        respond({ models: [{ modelId: "claude-haiku-4-5-20251001", typicalStepCredits: 3 }] });
        const prices = await AiManager.getAiPrices();
        expect(prices!.chatModels).toEqual([]);
        expect(prices!.chatDefaultModelId).toBeNull();
    });
});
