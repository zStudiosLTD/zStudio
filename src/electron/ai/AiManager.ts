import { app, nativeImage } from "electron";
import * as path from "path";
import * as os from "os";
import { AuthManager, SERVER_URL } from "../auth/AuthManager";
const fs = require("fs");

export interface GenerateServerPayload {
    prompt: string;
    width: number;
    height: number;
    transparentBackground: boolean;
    modelId?: string;
    initStrength?: number;
    sourceImageBase64?: string;        // single source image
    sourceImageBase64Arr?: string[];   // multi-image inspiration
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

export class AiManager {

    /**
     */
    static async callGenerate(
        payload: {
            prompt: string;
            width: number;
            height: number;
            transparentBackground: boolean;
            modelId?: string;
            initStrength?: number;
        },
        localSourcePath?: string,
        localSourcePaths?: string[]
    ): Promise<{ localPath: string; creditsRemaining: number } | null> {
        let token = AuthManager.getToken();
        if (!token) token = await AuthManager.silentReLogin();
        if (!token) return null;

        // Convert local paths → base64
        const body: GenerateServerPayload = {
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
            body.sourceImageBase64Arr = localSourcePaths.map(fileToBase64);
        }

        try {
            const res = await fetch(`${SERVER_URL}/generate`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify(body),
            });

            if (!res.ok) {
                const errJson = await res.json().catch(() => ({})) as any;
                const errMsg = errJson?.error ?? `HTTP ${res.status}`;
                console.error("[AuthManager] /generate error:", errMsg);
                // 402 = insufficient credits — bubble up so UI can show "Buy more" msg
                if (res.status === 402) throw new Error("INSUFFICIENT_CREDITS");
                throw new Error(errMsg);
            }

            const json = (await res.json()) as { success: boolean; imageUrl: string; creditsCharged: number; creditsRemaining: number };
            if (!json.success || !json.imageUrl) throw new Error("Server returned no imageUrl");

            const localPath = await downloadToTemp(json.imageUrl);
            return { localPath, creditsRemaining: json.creditsRemaining };
        } catch (err) {
            console.error("[AuthManager] callGenerate exception:", err);
            throw err; // re-throw so caller can handle INSUFFICIENT_CREDITS etc.
        }
    }

    /** Live AI prices from the server (both endpoints are public):
     *  credits per cloud image model, the transparent-background extra, and the typical
     *  credits per AI Chat step for each chat model. Null if the server can't be reached. */
    static async getAiPrices(): Promise<{ images: Record<string, number>; transparentBackgroundCredits: number | null; chatStep: Record<string, number> } | null> {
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
        for (const m of imgs?.models ?? []) if (m?.modelId && typeof m.credits === "number") images[m.modelId] = m.credits;
        const chatStep: Record<string, number> = {};
        for (const m of chat?.models ?? []) if (m?.modelId && typeof m.typicalStepCredits === "number") chatStep[m.modelId] = m.typicalStepCredits;
        const tb = imgs?.transparentBackgroundCredits;
        return { images, transparentBackgroundCredits: typeof tb === "number" ? tb : null, chatStep };
    }

    static async getCreditPacks(): Promise<Array<{ id: string; credits: number; priceUsdCents: number; label: string }> | null> {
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

