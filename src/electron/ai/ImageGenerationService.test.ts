jest.mock("electron", () => require("../../test-utils/mocks/electron"));
jest.mock("../LicenseFeaturesManager", () => ({ LicenseFeaturesManager: { canUseAiGeneration: jest.fn(() => false) } }));
jest.mock("../auth/AuthManager", () => ({ AuthManager: { getToken: jest.fn(() => "token"), silentReLogin: jest.fn(async () => false) } }));
jest.mock("./AiManager", () => ({
    AiManager: {
        callGenerate: jest.fn(),
        getBalance: jest.fn(async () => ({ balance: 3 })),
        getAiPrices: jest.fn(async () => null),
    },
}));
jest.mock("./LocalImageModels", () => ({
    isLocalModelId: (id?: string) => !!id && id.startsWith("local:"),
    localModelsForRenderer: jest.fn(() => []),
    resolveImageModelId: jest.fn(),
    generateFromPanel: jest.fn(),
    describeProgress: jest.fn(() => ""),
}));

import { generateImageFile } from "./ImageGenerationService";
import { LicenseFeaturesManager } from "../LicenseFeaturesManager";
import { AiManager } from "./AiManager";
import { localModelsForRenderer, resolveImageModelId } from "./LocalImageModels";
import { LEONARDO_MODELS } from "../../shared/LeonardoModels";

const signedIn = (v: boolean) => (LicenseFeaturesManager.canUseAiGeneration as jest.Mock).mockReturnValue(v);
const localModel = { id: "local:abc", name: "z image turbo", family: "z-image" };

// When cloud generation isn't available to the user, the AI must get the options to put to
// the user — never a dead end, and never a choice made for them.
describe("ImageGenerationService: no cloud access", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (localModelsForRenderer as jest.Mock).mockReturnValue([]);
    });

    it("signed out with no local model: sign in and buy credits, or the AI's own image generation", async () => {
        signedIn(false);
        (resolveImageModelId as jest.Mock).mockReturnValue(null);
        const r: any = await generateImageFile({ prompt: "a gold coin" });
        expect(r).toMatchObject({ ok: false, code: "NO_MODEL_AVAILABLE" });
        expect(r.error).toMatch(/Don't pick for the user/);
        expect(r.choices).toHaveLength(2);
        expect(r.choices[0]).toMatch(/^Sign in to zStudio and buy credits/);
        expect(r.choices[0]).toMatch(/transparent backgrounds/);
        expect(r.choices[1]).toMatch(/your own image generation.*import_image/);
    });

    it("asking for a cloud model while signed out offers the installed local model by id", async () => {
        signedIn(false);
        (localModelsForRenderer as jest.Mock).mockReturnValue([localModel]);
        const r: any = await generateImageFile({ prompt: "a gold coin", modelId: LEONARDO_MODELS[0].id });
        expect(r.code).toBe("NOT_SIGNED_IN");
        expect(r.choices).toHaveLength(3);
        expect(r.choices[1]).toMatch(/free local model "z image turbo" \(modelId "local:abc"\)/);
    });

    it("signed in without enough credits: buy credits, the local model, or the AI's own — with the balance and price", async () => {
        signedIn(true);
        (localModelsForRenderer as jest.Mock).mockReturnValue([localModel]);
        (resolveImageModelId as jest.Mock).mockReturnValue("");
        (AiManager.callGenerate as jest.Mock).mockRejectedValue(new Error("INSUFFICIENT_CREDITS"));
        const r: any = await generateImageFile({ prompt: "a gold coin" });
        expect(r).toMatchObject({ ok: false, code: "INSUFFICIENT_CREDITS", creditsBalance: 3 });
        expect(r.error).toMatch(/balance 3/);
        expect(r.choices[0]).toMatch(/^Buy zStudio credits/);
        expect(r.choices.some((c: string) => c.includes("local:abc"))).toBe(true);
        expect(r.choices[r.choices.length - 1]).toMatch(/own image generation/);
    });
});
