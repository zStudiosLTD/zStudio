import { app, nativeImage } from "electron";
import * as path from "path";
import * as os from "os";
import { AuthManager, SERVER_URL } from "../auth/AuthManager";
import { ManagedPolicy } from "../ManagedPolicy";

const fs = require("fs");

export interface GenerateServerPayload {
    prompt: string;
    /** Omitted: the server picks 1024x1024, or the source image's shape. */
    width?: number;
    height?: number;
    sizeMode?: "exact";
    transparentBackground: boolean;
    modelId?: string;
    initStrength?: number;
    sourceImageBase64?: string;        // single source image
    sourceImagesBase64?: string[];     // multi-image inspiration (must match the server's field name)
}
/**
 * Reads a local file, resizes it so the longest side is at most MAX_IMAGE_DIM,
 * and returns a base64-encoded PNG data URL.
 * AI models don't benefit from images larger than ~1536px, so capping here
 * reduces payload size and upload time without hurting generation quality.
 */
const MAX_IMAGE_DIM = 1536;
function fileToBase64(filePath: string): string {
    const img = nativeImage.createFromPath(filePath);
    const { width, height } = img.getSize();
    const maxSide = Math.max(width, height);

    if (maxSide > MAX_IMAGE_DIM) {
        const scale = MAX_IMAGE_DIM / maxSide;
        const scaled = img.resize({
            width: Math.round(width * scale),
            height: Math.round(height * scale),
            quality: "best",
        });
        //DebugUtils.log(`[AuthManager] Resized image ${width}x${height} → ${Math.round(width * scale)}x${Math.round(height * scale)}`);
        return scaled.toDataURL(); // data:image/png;base64,...
    }

    // Already small enough — encode as-is
    const buf = fs.readFileSync(filePath) as Buffer;
    const ext = path.extname(filePath).replace(".", "").toLowerCase() || "png";
    const mime = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
    return `data:${mime};base64,${buf.toString("base64")}`;
}

/** Downloads a remote image URL to a temp file and returns the local path. */
async function downloadToTemp(imageUrl: string): Promise<string> {
    const res = await fetch(imageUrl);
    if (!res.ok) throw new Error(`Failed to download image from server (${res.status})`);
    const buffer = Buffer.from(await res.arrayBuffer());
    const tempDir = os.tmpdir();
    const filePath = path.join(tempDir, "zs_gen_" + Date.now() + ".png");
    fs.writeFileSync(filePath, buffer);
    //("[AuthManager] Image saved to:", filePath);
    return filePath;
}


/** One entry of the AI Chat model menu, as the server offers it. */
export interface ChatMenuModel { value: string; label: string; provider: string }

export class AiManager {

    /**
     */
    static async callGenerate(
        payload: {
            prompt: string;
            width?: number;
            height?: number;
            transparentBackground: boolean;
            modelId?: string;
            initStrength?: number;
        },
        localSourcePath?: string,
        localSourcePaths?: string[]
    ): Promise<{ localPath: string; creditsRemaining: number; creditsCharged?: number; width?: number; height?: number; transparentBackground?: boolean } | null> {
        if (!ManagedPolicy.cloudAllowed()) return null; // enterprise policy: no zStudio server
        let token = AuthManager.getToken();
        if (!token) token = await AuthManager.silentReLogin();
        if (!token) return null;

        // Convert local paths → base64
        const body: GenerateServerPayload = {
            // Ask the server for the exact size (and area pricing); older apps don't send this.
            sizeMode: "exact",
            prompt: payload.prompt,
            width: payload.width,
            height: payload.height,
            transparentBackground: payload.transparentBackground,
            modelId: payload.modelId,
            initStrength: payload.initStrength,
        };

        if (localSourcePath) {
            body.sourceImageBase64 = fileToBase64(localSourcePath);
        }
        if (localSourcePaths && localSourcePaths.length > 0) {
            body.sourceImagesBase64 = localSourcePaths.map(fileToBase64);
        }

        try {
            const res = await fetch(`${SERVER_URL}/generate`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify(body),
            });

            if (!res.ok) {
                const errJson = await res.json().catch(() => ({})) as any;
                const errMsg = errJson?.message ?? errJson?.error ?? `HTTP ${res.status}`;
                console.error("[AuthManager] /generate error:", errMsg);
                // 402 = insufficient credits — bubble up so UI can show "Buy more" msg
                if (res.status === 402) throw new Error("INSUFFICIENT_CREDITS");
                // The size isn't one this model makes (shared/ImageSizes.ts).
                if (errJson?.error === "invalid_size") throw Object.assign(new Error(errMsg), { code: "INVALID_SIZE" });
                throw new Error(errMsg);
            }

            const json = (await res.json()) as { success: boolean; imageUrl: string; creditsCharged: number; creditsRemaining: number; width?: number; height?: number; transparentBackground?: boolean };
            if (!json.success || !json.imageUrl) throw new Error("Server returned no imageUrl");

            const localPath = await downloadToTemp(json.imageUrl);
            return {
                localPath, creditsRemaining: json.creditsRemaining, creditsCharged: json.creditsCharged, width: json.width, height: json.height,
                // What the server actually delivered: background removal can fail after the image is made.
                ...(typeof json.transparentBackground === "boolean" ? { transparentBackground: json.transparentBackground } : {}),
            };
        } catch (err) {
            console.error("[AuthManager] callGenerate exception:", err);
            throw err; // re-throw so caller can handle INSUFFICIENT_CREDITS etc.
        }
    }

    /** Live AI prices from the server (both endpoints are public):
     *  credits per cloud image model, the transparent-background extra, the typical
     *  credits per AI Chat step for each chat model, and the AI Chat model menu (the server
     *  decides which models are offered, so a model change needs no app release).
     *  Null if the server can't be reached. */
    static async getAiPrices(): Promise<({ images: Record<string, number>; transparentByModel: Record<string, number>; transparentBackgroundCredits: number | null; chatStep: Record<string, number> ; chatModels: ChatMenuModel[]; chatDefaultModelId: string | null }) | null> {
        if (!ManagedPolicy.cloudAllowed()) return null; // enterprise policy: no zStudio server
        const get = async (path: string): Promise<any | null> => {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 8000);
            try {
                const res = await fetch(`${SERVER_URL}${path}`, { signal: controller.signal });
                return res.ok ? await res.json() : null;
            } catch {
                return null;
            } finally {
                clearTimeout(timer);
            }
        };
        const [imgs, chat] = await Promise.all([get("/credits/models"), get("/mcp-chat/models")]);
        if (!imgs && !chat) return null;
        const images: Record<string, number> = {};
        const transparentByModel: Record<string, number> = {};
        for (const m of imgs?.models ?? []) {
            if (m?.modelId && typeof m.credits === "number") images[m.modelId] = m.credits;
            // Servers that predate per-model transparency don't send it: the general extra applies.
            if (m?.modelId && typeof m.transparentCredits === "number") transparentByModel[m.modelId] = m.transparentCredits;
        }
        const chatStep: Record<string, number> = {};
        for (const m of chat?.models ?? []) if (m?.modelId && typeof m.typicalStepCredits === "number") chatStep[m.modelId] = m.typicalStepCredits;
        // Older servers don't send menu fields: chatModels stays empty and the app uses its built-in list.
        const chatModels: ChatMenuModel[] = (chat?.models ?? [])
            .filter((m: any) => m?.offerInApp && typeof m.modelId === "string" && typeof m.menuLabel === "string")
            .sort((a: any, b: any) => (a.menuOrder ?? 0) - (b.menuOrder ?? 0))
            .map((m: any) => ({ value: m.modelId, label: m.menuLabel, provider: m.provider ?? "claude" }));
        const chatDefaultModelId = typeof chat?.defaultModelId === "string" ? chat.defaultModelId : null;
        const tb = imgs?.transparentBackgroundCredits;
        return { images, transparentByModel, transparentBackgroundCredits: typeof tb === "number" ? tb : null, chatStep, chatModels, chatDefaultModelId };
    }

    static async getCreditPacks(): Promise<Array<{ id: string; credits: number; priceUsdCents: number; label: string }> | null> {
        if (!ManagedPolicy.cloudAllowed()) return null; // enterprise policy: no zStudio server
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 8000);
            let res: Response;
            try {
                res = await fetch(`${SERVER_URL}/credits/packs`, { signal: controller.signal });
            } finally {
                clearTimeout(timer);
            }
            console.log("[AuthManager] getCreditPacks response:", res);
            if (!res.ok) return null;
            const json = await res.json();
            return Array.isArray(json.packs) ? json.packs : null;
        } catch (err: any) {
            if (err?.name !== "AbortError") console.error("[AuthManager] getCreditPacks error:", err);
            return null;
        }
    }

    static async getPurchaseCheckoutUrl(packId?: string): Promise<string | null> {
        if (!ManagedPolicy.cloudAllowed()) return null; // enterprise policy: no zStudio server
        let token = AuthManager.getToken();
        if (!token) token = await AuthManager.silentReLogin();
        if (!token) return null;
        try {
            const res = await fetch(`${SERVER_URL}/credits/purchase-checkout`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ packId: packId ?? "pro" }),
            });
            if (res.status === 403) {
                const json = await res.json().catch(() => ({}));
            }
            if (!res.ok) return null;
            const json = await res.json();
            return typeof json.url === "string" ? json.url : null;
        } catch (err) {
            console.error("[AuthManager] getPurchaseCheckoutUrl error:", err);
            return null;
        }
    }

    static async getBalance(): Promise<{ balance: number } | null> {
        if (!ManagedPolicy.cloudAllowed()) return null; // enterprise policy: no zStudio server
            let token = AuthManager.getToken();
            if (!token) token = await AuthManager.silentReLogin();
            if (!token) {
                console.error("[AiManager] getBalance: no token available");
                return null;
            }
            try {
                let obj = {
                    headers: { Authorization: `Bearer ${token}` },
                };
                const res = await fetch(`${SERVER_URL}/credits/balance`, obj);
                if (!res.ok) {
                    const body = await res.text().catch(() => "");
                    console.error(`[AiManager] getBalance: server returned ${res.status}`, body);
                    if (res.status === 401) AuthManager.clearToken();
                    if (res.status === 401 || res.status === 403) {
                        // Stale or insufficient JWT — get a fresh one and retry once
                        const newToken = await AuthManager.silentReLogin();
                        if (newToken) {
                            try {
                                const retry = await fetch(`${SERVER_URL}/credits/balance`, {
                                    headers: { Authorization: `Bearer ${newToken}` },
                                });
                                if (retry.ok) {
                                    const retryJson = await retry.json();
                                    const retryRaw = retryJson.balance;
                                    const retryBalance = typeof retryRaw === "number" ? retryRaw : parseFloat(retryRaw);
                                    if (!isNaN(retryBalance)) {
                                        return { balance: retryBalance };
                                    }
                                }
                            } catch { /* fall through */ }
                        }
                    }
                    return null;
                }
                const json = await res.json();
                const raw = json.balance;
                const balance = typeof raw === "number" ? raw : parseFloat(raw);
                if (isNaN(balance)) {
                    console.error("[AiManager] getBalance: unexpected balance value", raw);
                    return null;
                }
                return { balance };
            } catch (err) {
                console.error("[AiManager] getBalance error:", err);
                return null;
            }
        }

}

