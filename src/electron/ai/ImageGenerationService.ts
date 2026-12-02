/**
 * ImageGenerationService — the AI image pipeline as one awaitable call, for MCP clients.
 *
 * Covers what the AI Image panel does (text-to-image, image-from-image, reskin) with the same
 * models, sizes and transparency, but resolves to a result instead of firing events:
 * the generated file, or a failure with a code the caller can act on (e.g. INSUFFICIENT_CREDITS).
 *
 * Unlike the panel, a model the caller names is never swapped silently: asking for a cloud
 * model while signed out fails with NOT_SIGNED_IN rather than falling back to a local model.
 */
import { nativeImage } from "electron";
import { AiManager } from "./AiManager";
import { AuthManager } from "../auth/AuthManager";
import { LicenseFeaturesManager } from "../LicenseFeaturesManager";
import { DEFAULT_MODEL_ID, LEONARDO_MODELS, transparentExtraCredits } from "../../shared/LeonardoModels";
import { describeSizes, priceFactor, scaledCredits, sizeError, sizePresets, sizeSpecOf } from "../../shared/ImageSizes";
import { describeProgress, generateFromPanel, isLocalModelId, localModelsForRenderer, resolveImageModelId } from "./LocalImageModels";

export type ImageGenErrorCode =
    | "NOT_SIGNED_IN"            // cloud model asked for, no zStudio account signed in
    | "INSUFFICIENT_CREDITS"     // the account can't pay for this image
    | "NO_MODEL_AVAILABLE"       // signed out and no local model configured
    | "UNKNOWN_MODEL"            // modelId is not in list_image_models
    | "TRANSPARENCY_UNSUPPORTED" // the model can't make transparent backgrounds
    | "BAD_SOURCE"               // a source image is missing
    | "INVALID_SIZE"             // the model can't make that width x height
    | "GENERATION_FAILED";       // the model or server failed

export interface ImageGenRequest {
    prompt: string;
    /** Omitted: 1024x1024, or with reference images the first one's shape. */
    width?: number;
    height?: number;
    transparentBackground?: boolean;
    modelId?: string;
    /** Image-from-image / reskin: reference images (absolute paths). */
    sourceImagePaths?: string[];
    /** 0 = ignore the source layout, 0.1 = follow the source closely, 0.9 = follow the prompt. */
    initStrength?: number;
}

export type ImageGenResult =
    | {
        ok: true;
        filePath: string;
        modelId: string;
        local: boolean;
        /** Size of the file the model actually returned. */
        width: number;
        height: number;
        transparentBackground: boolean;
        creditsCharged?: number;
        creditsRemaining?: number;
        /** Set when the image came back but not as asked, e.g. the background couldn't be removed. */
        warning?: string;
    }
    | {
        ok: false; code: ImageGenErrorCode; error: string; modelId?: string; creditsBalance?: number | null; creditsNeeded?: number | null;
        /** When cloud generation isn't available to this user: the ways forward, for the AI to put to the user. */
        choices?: string[];
    };

/** Local models: any size in this range, a multiple of 8 (the runner rounds anyway). */
const LOCAL_MIN = 256, LOCAL_MAX = 1536;
function localSide(v: number | undefined): number | undefined {
    if (!Number.isFinite(v as number)) return undefined;
    return Math.min(LOCAL_MAX, Math.max(LOCAL_MIN, Math.round((v as number) / 8) * 8));
}

function fail(code: ImageGenErrorCode, error: string, extra: Partial<Extract<ImageGenResult, { ok: false }>> = {}): ImageGenResult {
    return { ok: false, code, error, ...extra };
}

/**
 * Failure for a user who can't use cloud generation right now (signed out, or no credits).
 * The AI must not decide for them: it gets the options — with what zStudio Cloud gives,
 * the free local model if one is installed, and its own image generation if it has one —
 * and is told to let the user choose.
 */
function cloudUnavailable(code: ImageGenErrorCode, reason: string, extra: Partial<Extract<ImageGenResult, { ok: false }>> = {}): ImageGenResult {
    const signedIn = LicenseFeaturesManager.canUseAiGeneration();
    const choices: string[] = [
        (signedIn ? "Buy zStudio credits (AI panel → Buy Credits)" : "Sign in to zStudio and buy credits (AI panel)") +
        ": pay-as-you-go access to the cloud models (GPT Image 2.6, Gemini Flash, FLUX Kontext, Lightning XL and more), fast generation, " +
        "real transparent backgrounds for symbols, characters and UI pieces, reskin-in-place and image-from-reference, " +
        "with every image placed straight into the scene — all inside zStudio.",
    ];
    const local = localModelsForRenderer()[0];
    if (local) {
        choices.push(`Use the free local model "${local.name}" (modelId "${local.id}"): runs on this computer at no cost, but slower, ` +
            "lower quality and no transparent backgrounds.");
    }
    choices.push("Use your own image generation, if you (the AI client) have it: save the image as a PNG on this computer, then " +
        "import_image(path) to add it, or run_action replace_image to swap an existing sprite's image. If you can't produce image files, leave this option out.");
    return fail(code, `${reason} Don't pick for the user: present these choices and ask which they want.`, { ...extra, choices });
}

/** Credit balance, or null when signed out / unreachable. */
export async function creditsBalance(): Promise<number | null> {
    if (!LicenseFeaturesManager.canUseAiGeneration()) return null;
    const b = await AiManager.getBalance().catch(() => null);
    return b ? b.balance : null;
}

/** What one image would cost on a cloud model at this size, or null if unknown. */
export async function priceOf(modelId: string, transparent: boolean, width = 1024, height = 1024): Promise<number | null> {
    const prices = await AiManager.getAiPrices().catch(() => null);
    const base = prices?.images[modelId];
    if (base == null) return null;
    const f = priceFactor(modelId, width, height);
    const tb = transparent ? transparentExtraCredits(prices, modelId) : 0;
    return scaledCredits(base, f) + (tb ? scaledCredits(tb, f) : 0);
}

/** Models the caller can pick from, with prices and whether they can do transparency. */
export async function listModels() {
    const signedIn = LicenseFeaturesManager.canUseAiGeneration();
    const prices = signedIn ? await AiManager.getAiPrices().catch(() => null) : null;
    return {
        signedIn,
        creditsBalance: signedIn ? await creditsBalance() : null,
        defaultModelId: signedIn ? DEFAULT_MODEL_ID : localModelsForRenderer()[0]?.id ?? null,
        cloud: signedIn
            ? LEONARDO_MODELS.map((m) => ({
                id: m.id, name: m.name, speed: m.speed, transparent: m.supportsTransparency,
                credits: prices?.images[m.id] ?? null,
                // Extra for a transparent background on this model; 0 = the model makes it itself.
                transparentCredits: prices ? transparentExtraCredits(prices, m.id) : null,
                sizes: describeSizes(m.id),
                presets: sizePresets(m.id).map((p) => [p.width, p.height]),
                pricedByArea: sizeSpecOf(m.id).areaPriced,
            }))
            : [],
        pricing: "credits and transparentCredits (the extra for a transparent background on that model) are for 1024x1024. For pricedByArea models a size costs each × max(1, width×height / 1048576), rounded up.",
        local: localModelsForRenderer().map((m) => ({ ...m, transparent: false, credits: 0, sizes: `${LOCAL_MIN}-${LOCAL_MAX} px per side` })),
    };
}

/**
 * Generates one image and waits for it. Never opens sign-in windows or dialogs.
 * onProgress receives local-model progress text.
 */
export async function generateImageFile(req: ImageGenRequest, onProgress?: (text: string) => void): Promise<ImageGenResult> {
    const prompt = (req.prompt ?? "").trim();
    if (!prompt) return fail("GENERATION_FAILED", "prompt is empty");
    const transparent = !!req.transparentBackground;
    const sources = (req.sourceImagePaths ?? []).filter(Boolean);
    const fs = require("fs");
    const missing = sources.filter((p) => !fs.existsSync(p));
    if (missing.length) return fail("BAD_SOURCE", `Source image not found: ${missing.join(", ")}`);

    const signedIn = LicenseFeaturesManager.canUseAiGeneration();
    let modelId = req.modelId?.trim() || undefined;

    // ── Pick the model ────────────────────────────────────────────────────────
    if (modelId && !isLocalModelId(modelId)) {
        if (!LEONARDO_MODELS.some((m) => m.id === modelId)) {
            return fail("UNKNOWN_MODEL", `Unknown model "${modelId}". Call list_image_models for valid ids.`);
        }
        if (!signedIn) return cloudUnavailable("NOT_SIGNED_IN", "Cloud image generation needs a signed-in zStudio account with credits.", { modelId });
    } else if (modelId && isLocalModelId(modelId)) {
        if (!localModelsForRenderer().some((m) => m.id === modelId)) {
            return fail("UNKNOWN_MODEL", `Local model "${modelId}" is not configured. Call list_image_models for valid ids.`);
        }
    } else {
        const resolved = resolveImageModelId(undefined, signedIn);
        if (resolved === null) return cloudUnavailable("NO_MODEL_AVAILABLE", "The user isn't signed in to zStudio and has no local image model.");
        modelId = resolved || DEFAULT_MODEL_ID;
    }

    const local = isLocalModelId(modelId);
    if (transparent) {
        const cloud = LEONARDO_MODELS.find((m) => m.id === modelId);
        if (local || (cloud && !cloud.supportsTransparency)) {
            return fail("TRANSPARENCY_UNSUPPORTED", `${local ? "Local models" : `"${cloud!.name}"`} can't make transparent backgrounds. Pick a model with transparent: true in list_image_models.`, { modelId });
        }
    }

    // ── Size: omitted means 1024x1024, or with sources the first source's shape ──
    let width: number | undefined = req.width, height: number | undefined = req.height;
    if ((width === undefined) !== (height === undefined)) return fail("INVALID_SIZE", "Pass both width and height, or neither.", { modelId });
    if (width === undefined && !sources.length) { width = 1024; height = 1024; }
    if (local) {
        width = localSide(width); height = localSide(height);
    } else if (width !== undefined) {
        const bad = sizeError(modelId!, width, height!);
        if (bad) return fail("INVALID_SIZE", `${bad} Use one of list_image_models' presets for this model.`, { modelId });
    }

    // ── Generate ──────────────────────────────────────────────────────────────
    try {
        let filePath: string;
        let creditsRemaining: number | undefined;
        let creditsCharged: number | undefined;
        // What was actually delivered; the server can make the image but fail to remove its background.
        let transparentDone = transparent;
        if (local) {
            filePath = await generateFromPanel(
                modelId!,
                { prompt, width, height, sourceImagePath: sources[0], initStrength: req.initStrength },
                (p) => onProgress?.(describeProgress(p))
            );
        } else {
            if (!AuthManager.getToken() && !(await AuthManager.silentReLogin())) {
                return cloudUnavailable("NOT_SIGNED_IN", "The zStudio sign-in has expired.", { modelId });
            }
            const result = await AiManager.callGenerate(
                { prompt, width, height, transparentBackground: transparent, modelId, initStrength: req.initStrength },
                sources.length === 1 ? sources[0] : undefined,
                sources.length > 1 ? sources : undefined
            );
            if (!result) return cloudUnavailable("NOT_SIGNED_IN", "The zStudio sign-in has expired.", { modelId });
            filePath = result.localPath;
            creditsRemaining = result.creditsRemaining;
            creditsCharged = result.creditsCharged;
            if (result.transparentBackground !== undefined) transparentDone = result.transparentBackground;
        }
        const size = nativeImage.createFromPath(filePath).getSize();
        return {
            ok: true, filePath, modelId: modelId!, local,
            width: size.width || width || 1024, height: size.height || height || 1024,
            transparentBackground: transparentDone,
            ...(transparent && !transparentDone
                ? { warning: "The background could not be removed: the image still has its background. Generate it again, or ask the user how to proceed." }
                : {}),
            ...(creditsCharged !== undefined ? { creditsCharged } : {}),
            ...(creditsRemaining !== undefined ? { creditsRemaining } : {}),
        };
    } catch (err: any) {
        if (err?.code === "INVALID_SIZE") return fail("INVALID_SIZE", err.message, { modelId });
        if (err?.message === "INSUFFICIENT_CREDITS") {
            const [balance, needed] = await Promise.all([creditsBalance(), priceOf(modelId!, transparent, width ?? 1024, height ?? 1024)]);
            return cloudUnavailable("INSUFFICIENT_CREDITS",
                `Not enough zStudio credits for this image (balance ${balance ?? "unknown"}, needs ${needed ?? "unknown"}). Stop the batch.`,
                { modelId, creditsBalance: balance, creditsNeeded: needed });
        }
        return fail("GENERATION_FAILED", err?.message ?? String(err), { modelId });
    }
}
