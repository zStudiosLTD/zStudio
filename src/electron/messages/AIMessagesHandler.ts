
import { BrowserWindow } from "electron";
import { MessageData } from "../PostMessageTypes";
import { AuthManager } from "../auth/AuthManager";
import * as http from "http";
import {
    app,
    clipboard,
    ipcMain,
    Menu,
    protocol,
    screen,
    session,
    shell,
    webContents
} from "electron";
import { AuthWindow } from "../auth/AuthWindow";
import { TopMenu } from "../TopMenu";
import { AiImageInterface } from "../../Interfaces";
import { AiHierarchyGeneration } from "../ai/AiHierarchyGeneration";
import { FileUtils } from "../FileUtils";
import { Analytics } from "../Analytics";
import { AiManager } from "../ai/AiManager";
import { describeProgress, generateFromPanel, isLocalModelId, NO_CLOUD_MESSAGE, resolveImageModelId, sendLocalImageModels } from "../ai/LocalImageModels";
import { LicenseFeaturesManager } from "../LicenseFeaturesManager";
import { ManagedPolicy } from "../ManagedPolicy";
import { notify } from "../UserNotices";

export class AIMessagesHandler {
    static async handle(data: MessageData, win: BrowserWindow | null = null): Promise<void> {
        if (data.message === "getCreditPacks") {
            const packs = await AiManager.getCreditPacks();
            win!.webContents.send("data-from-main", { message: "creditPacksLoaded", payload: packs ?? [] } as MessageData);
            return;
        }
        if (data.message === "getAiPrices") {
            const prices = await AiManager.getAiPrices();
            if (prices) win!.webContents.send("data-from-main", { message: "aiPricesLoaded", payload: prices } as MessageData);
            return;
        }
        if (data.message === "getCreditsBalance") {
            const result = await AiManager.getBalance();
            if (result === null) {
                // Fetch failed — do not send a zero balance; leave whatever is displayed intact.
                return;
            }
            win!.webContents.send("data-from-main", { message: "creditsBalance", payload: result } as MessageData);
            return;
        }
        if (data.message === "buyCredits") {
            const packId = data.payload as string | undefined;
            const result = await AiManager.getPurchaseCheckoutUrl(packId);
            if (result) {
                shell.openExternal(result);
            } else {
                console.error("[AuthManager] Could not get purchase URL");
            }
            return;
        }
        if (data.message === "getLocalImageModels") {
            sendLocalImageModels(win);
            return;
        }
        if (data.message === "imagePrompt") {
            const imagePayload = data.payload as AiImageInterface;
            const resolved = resolveImageModelId(imagePayload.modelId, LicenseFeaturesManager.canUseAiGeneration());
            if (resolved === null) {
                win!.webContents.send("data-from-main", { message: "imageGenerationFailed", payload: { message: NO_CLOUD_MESSAGE } } as MessageData);
                return;
            }
            if (resolved) imagePayload.modelId = resolved;
            // ── Local model (user's own files, no server/credits/license) ─────────
            if (isLocalModelId(imagePayload.modelId)) {
                try {
                    const localPath = await generateFromPanel(
                        imagePayload.modelId!,
                        {
                            prompt: imagePayload.prompt,
                            width: imagePayload.width,
                            height: imagePayload.height,
                            sourceImagePath: imagePayload.sourceImagePaths?.[0] ?? imagePayload.sourceImagePath,
                            initStrength: imagePayload.initStrength,
                        },
                        (p) => { if (win && !win.isDestroyed()) win.webContents.send("data-from-main", { message: "localImageProgress", payload: describeProgress(p) } as MessageData); }
                    );
                    win!.webContents.send("data-from-main", {
                        message: "loadImageOrVideo",
                        payload: [localPath, "imageGenerationReady"],
                    } as MessageData);
                    Analytics.trackAiImageGenerated("local");
                } catch (err: any) {
                    console.error("Local image generation failed:", err);
                    win!.webContents.send("data-from-main", { message: "imageGenerationFailed", payload: { message: err?.message ?? String(err) } } as MessageData);
                }
                return;
            }
            try {

                let token = AuthManager.getToken();

                // ── Server-side generation (credit-based) ─────────────────────────────
                if (token) {
                    const sourceImagePath = imagePayload.sourceImagePath;
                    const sourceImagePaths =
                        imagePayload.sourceImagePaths && imagePayload.sourceImagePaths.length > 0
                            ? imagePayload.sourceImagePaths
                            : undefined;
                    const result = await AiManager.callGenerate(
                        {
                            prompt: imagePayload.prompt,
                            width: imagePayload.width,
                            height: imagePayload.height,
                            transparentBackground: imagePayload.transparentBackground,
                            modelId: imagePayload.modelId,
                            initStrength: imagePayload.initStrength,
                        },
                        sourceImagePath,
                        sourceImagePaths
                    );
                    if (!result) {
                        win!.webContents.send("data-from-main", { message: "imageGenerationFailed" } as MessageData);
                        return;
                    }
                    win!.webContents.send("data-from-main", {
                        message: "loadImageOrVideo",
                        payload: [result.localPath, "imageGenerationReady"],
                    } as MessageData);
                    win!.webContents.send("data-from-main", {
                        message: "creditsBalance",
                        payload: result.creditsRemaining,
                    } as MessageData);
                    Analytics.trackAiImageGenerated(imagePayload.modelId ?? 'server');
                    return;
                }
                // ── Not logged in — prompt sign-in ──────────────────────────────────────
                if (win) AuthWindow.open(win);
            } catch (error: any) {
                console.error("Error generating image:", error);
                if (error?.message === "INSUFFICIENT_CREDITS") {
                    win!.webContents.send("data-from-main", {
                        message: "insufficientCredits",
                        payload: null,
                    } as MessageData);
                } else {
                    win!.webContents.send("data-from-main", { message: "imageGenerationFailed" } as MessageData);
                }
            }
        }
        if (data.message === "aiHierarchyPrompt") {
            const prompt: string = data.payload;
            if (!ManagedPolicy.cloudAllowed()) {
                notify({ type: "info", message: ManagedPolicy.DISABLED_MESSAGE }, win);
                win!.webContents.send("data-from-main", { message: "aiHierarchyFailed" } as MessageData);
                return;
            }
            try {
                let openAiKey = FileUtils.getOpenAiApiKey();
                if (!openAiKey) {
                    const dataToSend: MessageData = { message: "enterOpenAiKey" };
                    win!.webContents.send("data-from-main", dataToSend);
                } else {
                    const hierarchyNode = await AiHierarchyGeneration.generateHierarchy(prompt, openAiKey);
                    if (hierarchyNode) {
                        const dataToSend: MessageData = { message: "aiHierarchyResult", payload: hierarchyNode };
                        win!.webContents.send("data-from-main", dataToSend);
                        Analytics.trackAiHierarchyGenerated();
                    } else {
                        const dataToSend: MessageData = { message: "aiHierarchyFailed" };
                        win!.webContents.send("data-from-main", dataToSend);
                    }
                }
            } catch (error) {
                console.error("Error generating hierarchy:", error);
                const dataToSend: MessageData = { message: "aiHierarchyFailed" };
                win!.webContents.send("data-from-main", dataToSend);
            }
        }
    }
}