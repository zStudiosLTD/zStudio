import fs from "fs";
import * as path from "path";
import * as os from "os";
import { dialog } from "electron";
import { DebugUtils } from "../../DebugUtils";
import {
    LEONARDO_MODELS,
    DEFAULT_MODEL_ID,
    DEFAULT_TRANSPARENT_MODEL_ID,
} from "../../shared/LeonardoModels";
export type { LeonardoModel } from "../../shared/LeonardoModels";
export { LEONARDO_MODELS } from "../../shared/LeonardoModels";

const LEONARDO_BASE_URL = "https://cloud.leonardo.ai/api/rest/v1";
const LEONARDO_V2_BASE_URL = "https://cloud.leonardo.ai/api/rest/v2";
/** Style ID required by Leonardo v2 API for Gemini Flash generations */
const GEMINI_V2_STYLE_ID = "111dc692-d470-4eec-b791-3475abac4c46";
/** Model identifier for Leonardo's Gemini 2.5 Flash Image (v2 API only) */
export const GEMINI_V2_MODEL_ID = "gemini-2.5-flash-image";
/** Model identifier for OpenAI GPT Image 1.5 via Leonardo v2 API (pure text-to-image) */
export const GPT_IMAGE_V2_MODEL_ID = "gpt-image-1.5";
const POLL_INTERVAL_MS = 3000;
const MAX_POLL_ATTEMPTS = 60; // 3 min max

export class LeonardoImageGeneration {

    // ─── Text-to-image ───────────────────────────────────────────────────────

    static async generateImage(
        prompt: string,
        width: number,
        height: number,
        transparentBackground: boolean,
        apiKey: string,
        modelId?: string
    ): Promise<string> {
        try {
            DebugUtils.log("[Leonardo] Sending text-to-image request...");

            const resolvedModelId = modelId ?? DEFAULT_MODEL_ID;

            const resolvedPrompt = transparentBackground
                ? `${prompt}, isolated subject, clean edges, no background, no shadow`
                : prompt;

            const body: any = {
                modelId: resolvedModelId,
                prompt: resolvedPrompt,
                width: LeonardoImageGeneration.snapToMultiple8(width),
                height: LeonardoImageGeneration.snapToMultiple8(height),
                num_images: 1,
                negative_prompt: transparentBackground
                    ? "background, backdrop, floor, wall, shadow, scenery, gradient"
                    : undefined,
            };

            const generationId = await LeonardoImageGeneration.startGeneration(body, apiKey);
            if (!generationId) return "";

            const imageResult = await LeonardoImageGeneration.pollForImage(generationId, apiKey);
            if (!imageResult) return "";

            if (transparentBackground) {
                // Use Leonardo's dedicated background-removal endpoint for true transparency
                DebugUtils.log("[Leonardo] Removing background via /variations/nobg ...");
                const variationId = await LeonardoImageGeneration.removeBackground(imageResult.id, apiKey);
                if (variationId) {
                    const nobgUrl = await LeonardoImageGeneration.pollForVariation(variationId, apiKey);
                    if (nobgUrl) return await LeonardoImageGeneration.downloadImage(nobgUrl);
                }
                // Fall back to the original image if nobg failed
                console.warn("[Leonardo] Background removal failed, falling back to original.");
            }

            return await LeonardoImageGeneration.downloadImage(imageResult.url);

        } catch (err: any) {
            console.error("[Leonardo] Error:", err);
            dialog.showErrorBox("Leonardo API Error", err.message ?? String(err));
            return "";
        }
    }

    // ─── Image-to-image / Style Transfer ─────────────────────────────────────

    /**
     * Takes a source image and returns a new image of the same dimensions in a
     * different style described by `stylePrompt`.
     *
     * @param sourceImagePath  Absolute path to the source image on disk.
     * @param stylePrompt      Text description of the desired style.
     * @param apiKey           Leonardo API key.
     * @param initStrength     0.1 → completely reimagined (pure text-to-image at source dims),
     *                         0.9 → stays very close to source image.
     *                         ~0.65 is a good balance for style transfer.
     */
    static async styleTransfer(
        sourceImagePath: string,
        stylePrompt: string,
        apiKey: string,
        initStrength: number = 0.35,
        modelId?: string,
        transparentBackground: boolean = false
    ): Promise<string> {
        try {
            DebugUtils.log("[Leonardo] Starting style transfer...");

            const resolvedModelId = modelId ?? DEFAULT_MODEL_ID;
            const sourceBuffer = fs.readFileSync(sourceImagePath);
            const ext = path.extname(sourceImagePath).replace(".", "").toLowerCase() || "png";

            // Get actual image dimensions via PNG/JPEG header parsing
            const { width, height } = LeonardoImageGeneration.getImageDimensions(sourceBuffer, ext);

            // Only skip to pure text-to-image when initStrength is explicitly 0
            // (the "Ignore source completely" toggle). Any other value, even 0.1 (the
            // API minimum), uses img2img which preserves the perspective/composition
            // of the source image while still dramatically changing the content.
            if (initStrength === 0) {
                DebugUtils.log("[Leonardo] initStrength=0 — switching to pure text-to-image at source dimensions.");
                return await LeonardoImageGeneration.generateImage(
                    stylePrompt,
                    LeonardoImageGeneration.snapToMultiple8(width),
                    LeonardoImageGeneration.snapToMultiple8(height),
                    transparentBackground,
                    apiKey,
                    resolvedModelId
                );
            }

            // 2. Upload the source image to Leonardo (get init-image presigned URL)
            const mimeType = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
            const initImageId = await LeonardoImageGeneration.uploadInitImage(sourceBuffer, ext, mimeType, apiKey);
            if (!initImageId) return "";

            // 3. Generate with init_image_id
            const body: any = {
                modelId: resolvedModelId,
                prompt: stylePrompt,
                width: LeonardoImageGeneration.snapToMultiple8(width),
                height: LeonardoImageGeneration.snapToMultiple8(height),
                num_images: 1,
                init_image_id: initImageId,
                init_strength: initStrength,
            };

            const generationId = await LeonardoImageGeneration.startGeneration(body, apiKey);
            if (!generationId) return "";

            const imageResult = await LeonardoImageGeneration.pollForImage(generationId, apiKey);
            if (!imageResult) return "";

            if (transparentBackground) {
                DebugUtils.log("[Leonardo] Removing background via /variations/nobg ...");
                const variationId = await LeonardoImageGeneration.removeBackground(imageResult.id, apiKey);
                if (variationId) {
                    const nobgUrl = await LeonardoImageGeneration.pollForVariation(variationId, apiKey);
                    if (nobgUrl) return await LeonardoImageGeneration.downloadImage(nobgUrl);
                }
                console.warn("[Leonardo] Background removal failed, falling back to original.");
            }

            return await LeonardoImageGeneration.downloadImage(imageResult.url);

        } catch (err: any) {
            console.error("[Leonardo] Style transfer error:", err);
            dialog.showErrorBox("Leonardo API Error", err.message ?? String(err));
            return "";
        }
    }

    // ─── Multi-image inspiration ──────────────────────────────────────────────

    /**
     * Generates an image using multiple source images as style/subject references.
     * Each image is uploaded and added to `imagePromptObjects` with equal weight.
     * When only one path is given, falls back to `styleTransfer`.
     */
    static async styleTransferMulti(
        sourcePaths: string[],
        stylePrompt: string,
        apiKey: string,
        initStrength: number = 0.35,
        modelId?: string,
        transparentBackground: boolean = false
    ): Promise<string> {
        if (sourcePaths.length === 0) return "";
        if (sourcePaths.length === 1) {
            return LeonardoImageGeneration.styleTransfer(sourcePaths[0], stylePrompt, apiKey, initStrength, modelId, transparentBackground);
        }
        try {
            DebugUtils.log(`[Leonardo] Starting multi-image inspiration with ${sourcePaths.length} images...`);
            const resolvedModelId = modelId ?? DEFAULT_MODEL_ID;

            // Read all source buffers
            const sources = sourcePaths.map(p => {
                const buf = fs.readFileSync(p);
                const ext = path.extname(p).replace(".", "").toLowerCase() || "png";
                return { buf, ext };
            });

            // Dimensions from first image
            const { width, height } = LeonardoImageGeneration.getImageDimensions(sources[0].buf, sources[0].ext);
            const snapW = LeonardoImageGeneration.snapToMultiple8(width);
            const snapH = LeonardoImageGeneration.snapToMultiple8(height);

            // When influence slider is at minimum, ignore images entirely → pure T2I
            // Only skip to pure T2I when explicitly 0.
            if (initStrength === 0) {
                DebugUtils.log("[Leonardo] initStrength=0 — switching to pure text-to-image.");
                return await LeonardoImageGeneration.generateImage(stylePrompt, snapW, snapH, transparentBackground, apiKey, resolvedModelId);
            }

            // Upload all images in parallel
            const imageIds = await Promise.all(
                sources.map(({ buf, ext }) => {
                    const mimeType = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
                    return LeonardoImageGeneration.uploadInitImage(buf, ext, mimeType, apiKey);
                })
            );
            const validIds = imageIds.filter((id): id is string => id !== null);
            if (validIds.length === 0) return "";

            const weight = Math.max(0.1, Math.min(1.0, initStrength));

            const body: any = {
                modelId: resolvedModelId,
                prompt: stylePrompt,
                width: snapW,
                height: snapH,
                num_images: 1,
                imagePrompts: validIds,
                imagePromptWeight: weight,
            };

            const generationId = await LeonardoImageGeneration.startGeneration(body, apiKey);
            if (!generationId) return "";

            const imageResult = await LeonardoImageGeneration.pollForImage(generationId, apiKey);
            if (!imageResult) return "";

            if (transparentBackground) {
                DebugUtils.log("[Leonardo] Removing background via /variations/nobg ...");
                const variationId = await LeonardoImageGeneration.removeBackground(imageResult.id, apiKey);
                if (variationId) {
                    const nobgUrl = await LeonardoImageGeneration.pollForVariation(variationId, apiKey);
                    if (nobgUrl) return await LeonardoImageGeneration.downloadImage(nobgUrl);
                }
                console.warn("[Leonardo] Background removal failed, falling back to original.");
            }

            return await LeonardoImageGeneration.downloadImage(imageResult.url);
        } catch (err: any) {
            console.error("[Leonardo] Multi-image style transfer error:", err);
            dialog.showErrorBox("Leonardo API Error", err.message ?? String(err));
            return "";
        }
    }

    /**
     * Leonardo v2 API: structure-preserving image transformation using
     * `guidances.image_reference`.  Requires `gemini-2.5-flash-image` model.
     * Uses v1 upload + v2 generate + v1 poll (confirmed working).
     */
    static async styleTransferV2(
        sourcePath: string,
        stylePrompt: string,
        apiKey: string,
        initStrength: number = 0.5,
        transparentBackground: boolean = false
    ): Promise<string> {
        try {
            DebugUtils.log(`[Leonardo v2] Starting Gemini Flash style transfer...`);

            const sourceBuffer = fs.readFileSync(sourcePath);
            const ext = path.extname(sourcePath).replace(".", "").toLowerCase() || "png";
            const mimeType = ext === "jpg" ? "image/jpeg" : `image/${ext}`;

            const { width, height } = LeonardoImageGeneration.getImageDimensions(sourceBuffer, ext);
            // v2 Gemini only accepts 1024×1024 — it generates at that size and the
            // result is later scaled/placed into the original asset bounds by the caller.
            const snapW = 1024;
            const snapH = 1024;

            if (initStrength === 0) {
                DebugUtils.log("[Leonardo v2] initStrength=0 — switching to pure text-to-image.");
                return await LeonardoImageGeneration.generateImage(stylePrompt, snapW, snapH, transparentBackground, apiKey, DEFAULT_MODEL_ID);
            }

            // Upload source image via v1 (v2 upload endpoint doesn't exist)
            const initImageId = await LeonardoImageGeneration.uploadInitImage(sourceBuffer, ext, mimeType, apiKey);
            if (!initImageId) throw new Error("Failed to upload init image for v2 generation.");

            // Map float strength to v2 enum
            let strengthStr: string;
            if (initStrength <= 0.4) strengthStr = "LOW";
            else if (initStrength <= 0.7) strengthStr = "MID";
            else strengthStr = "HIGH";

            const body = {
                model: GEMINI_V2_MODEL_ID,
                public: false,
                parameters: {
                    prompt: stylePrompt,
                    prompt_enhance: "OFF",
                    quantity: 1,
                    style_ids: [GEMINI_V2_STYLE_ID],
                    width: snapW,
                    height: snapH,
                    guidances: {
                        image_reference: [{
                            image: { id: initImageId, type: "UPLOADED" },
                            strength: strengthStr,
                        }],
                    },
                },
            };

            DebugUtils.log("[Leonardo v2] POST /v2/generations body:\n" + JSON.stringify(body, null, 2));

            const res = await fetch(`${LEONARDO_V2_BASE_URL}/generations`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${apiKey}`,
                    "Accept": "application/json",
                },
                body: JSON.stringify(body),
            });

            if (!res.ok) {
                const errText = await res.text();
                throw new Error(`Leonardo v2 /generations failed (${res.status}): ${errText}`);
            }

            const json: any = await res.json();
            // v2 response: { generate: { generationId: "...", cost: {...} } }
            const generationId: string | undefined = json?.generate?.generationId;
            if (!generationId) {
                throw new Error("No generationId in Leonardo v2 response: " + JSON.stringify(json));
            }
            DebugUtils.log("[Leonardo v2] Generation started, id:", generationId);

            // Poll via v1 endpoint (confirmed working for v2 generationIds)
            const imageResult = await LeonardoImageGeneration.pollForImage(generationId, apiKey);
            if (!imageResult) return "";

            if (transparentBackground) {
                DebugUtils.log("[Leonardo v2] Removing background via /variations/nobg ...");
                const variationId = await LeonardoImageGeneration.removeBackground(imageResult.id, apiKey);
                if (variationId) {
                    const nobgUrl = await LeonardoImageGeneration.pollForVariation(variationId, apiKey);
                    if (nobgUrl) return await LeonardoImageGeneration.downloadImage(nobgUrl);
                }
                console.warn("[Leonardo v2] Background removal failed, falling back to original.");
            }

            return await LeonardoImageGeneration.downloadImage(imageResult.url);
        } catch (err: any) {
            console.error("[Leonardo v2] styleTransferV2 error:", err);
            dialog.showErrorBox("Leonardo API Error", err.message ?? String(err));
            return "";
        }
    }

    /**
     * Leonardo v2 API: GPT Image 1.5 model.
     * Supports both pure text-to-image and structure-preserving image+prompt
     * via `guidances.image_reference` (same as Gemini Flash).
     * Always generates at 1024×1024.
     */
    static async generateImageV2(
        prompt: string,
        transparentBackground: boolean = false,
        apiKey: string,
        sourcePath?: string,
        initStrength: number = 0.5
    ): Promise<string> {
        try {
            const hasSource = !!sourcePath && initStrength > 0;
            DebugUtils.log(`[Leonardo v2] Starting GPT Image 1.5 ${hasSource ? "image+prompt" : "text-to-image"}...`);

            let initImageId: string | null = null;
            if (hasSource) {
                const sourceBuffer = fs.readFileSync(sourcePath!);
                const ext = path.extname(sourcePath!).replace(".", "").toLowerCase() || "png";
                const mimeType = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
                initImageId = await LeonardoImageGeneration.uploadInitImage(sourceBuffer, ext, mimeType, apiKey);
                if (!initImageId) throw new Error("Failed to upload init image for GPT Image v2 generation.");
            }

            let strengthStr: string;
            if (initStrength <= 0.4) strengthStr = "LOW";
            else if (initStrength <= 0.7) strengthStr = "MID";
            else strengthStr = "HIGH";

            const parameters: any = {
                prompt,
                prompt_enhance: "OFF",
                quantity: 1,
                style_ids: [GEMINI_V2_STYLE_ID],
                width: 1024,
                height: 1024,
            };

            if (initImageId) {
                parameters.guidances = {
                    image_reference: [{
                        image: { id: initImageId, type: "UPLOADED" },
                        strength: strengthStr,
                    }],
                };
            }

            const body = { model: GPT_IMAGE_V2_MODEL_ID, public: false, parameters };

            DebugUtils.log("[Leonardo v2] POST /v2/generations body:\n" + JSON.stringify(body, null, 2));

            const res = await fetch(`${LEONARDO_V2_BASE_URL}/generations`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${apiKey}`,
                    "Accept": "application/json",
                },
                body: JSON.stringify(body),
            });

            if (!res.ok) {
                const errText = await res.text();
                throw new Error(`Leonardo v2 /generations failed (${res.status}): ${errText}`);
            }

            const json: any = await res.json();
            const generationId: string | undefined = json?.generate?.generationId;
            if (!generationId) {
                throw new Error("No generationId in Leonardo v2 response: " + JSON.stringify(json));
            }
            DebugUtils.log("[Leonardo v2] Generation started, id:", generationId);

            const imageResult = await LeonardoImageGeneration.pollForImage(generationId, apiKey);
            if (!imageResult) return "";

            if (transparentBackground) {
                DebugUtils.log("[Leonardo v2] Removing background via /variations/nobg ...");
                const variationId = await LeonardoImageGeneration.removeBackground(imageResult.id, apiKey);
                if (variationId) {
                    const nobgUrl = await LeonardoImageGeneration.pollForVariation(variationId, apiKey);
                    if (nobgUrl) return await LeonardoImageGeneration.downloadImage(nobgUrl);
                }
                console.warn("[Leonardo v2] Background removal failed, falling back to original.");
            }

            return await LeonardoImageGeneration.downloadImage(imageResult.url);
        } catch (err: any) {
            console.error("[Leonardo v2] generateImageV2 error:", err);
            dialog.showErrorBox("Leonardo API Error", err.message ?? String(err));
            return "";
        }
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    private static async startGeneration(body: any, apiKey: string): Promise<string | null> {
        DebugUtils.log("[Leonardo v1] POST /v1/generations body:\n" + JSON.stringify(body, null, 2));
        const res = await fetch(`${LEONARDO_BASE_URL}/generations`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${apiKey}`,
                "Accept": "application/json",
            },
            body: JSON.stringify(body),
        });

        if (!res.ok) {
            const errText = await res.text();
            throw new Error(`Leonardo /generations failed (${res.status}): ${errText}`);
        }

        const json: any = await res.json();
        const generationId: string | undefined = json?.sdGenerationJob?.generationId;
        if (!generationId) {
            throw new Error("No generationId in Leonardo response: " + JSON.stringify(json));
        }
        DebugUtils.log("[Leonardo] Generation started, id:", generationId);
        return generationId;
    }

    private static async pollForImage(
        generationId: string,
        apiKey: string
    ): Promise<{ url: string; id: string } | null> {
        for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt++) {
            await LeonardoImageGeneration.sleep(POLL_INTERVAL_MS);

            const res = await fetch(`${LEONARDO_BASE_URL}/generations/${generationId}`, {
                headers: {
                    "Authorization": `Bearer ${apiKey}`,
                    "Accept": "application/json",
                },
            });

            if (!res.ok) {
                const errText = await res.text();
                throw new Error(`Leonardo poll failed (${res.status}): ${errText}`);
            }

            const json: any = await res.json();
            const generation = json?.generations_by_pk;

            if (!generation) {
                throw new Error("Unexpected poll response: " + JSON.stringify(json));
            }

            const status: string = generation.status;
            DebugUtils.log(`[Leonardo] Poll attempt ${attempt + 1}, status: ${status}`);

            if (status === "COMPLETE") {
                const images: any[] = generation.generated_images ?? [];
                if (images.length === 0) {
                    throw new Error("Generation complete but no images returned.");
                }
                const img = images[0];
                DebugUtils.log("[Leonardo] Image ready, id:", img.id, "url:", img.url);
                return { url: img.url as string, id: img.id as string };
            }

            if (status === "FAILED") {
                throw new Error("Leonardo generation failed.");
            }

            // PENDING or PROCESSING – keep polling
        }

        throw new Error("Leonardo generation timed out after polling.");
    }

    /**
     * Submits a generated image ID to Leonardo's background-removal endpoint.
     * Returns the variation ID to poll, or null on failure.
     */
    private static async removeBackground(imageId: string, apiKey: string): Promise<string | null> {
        const res = await fetch(`${LEONARDO_BASE_URL}/variations/nobg`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${apiKey}`,
                "Accept": "application/json",
            },
            body: JSON.stringify({ id: imageId }),
        });

        if (!res.ok) {
            const errText = await res.text();
            console.error(`[Leonardo] /variations/nobg failed (${res.status}): ${errText}`);
            return null;
        }

        const json: any = await res.json();
        DebugUtils.log("[Leonardo] nobg response:", JSON.stringify(json));
        // Response shape: { sdNobgJob: { id: string } } or { id: string }
        const variationId: string | undefined =
            json?.sdNobgJob?.id ?? json?.id ?? json?.variationId;
        if (!variationId) {
            console.error("[Leonardo] No variation ID in nobg response:", JSON.stringify(json));
            return null;
        }
        DebugUtils.log("[Leonardo] nobg variation started, id:", variationId);
        return variationId;
    }

    /**
     * Polls GET /variations/{id} until the variation is ready and returns its URL.
     */
    private static async pollForVariation(variationId: string, apiKey: string): Promise<string | null> {
        for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt++) {
            await LeonardoImageGeneration.sleep(POLL_INTERVAL_MS);

            const res = await fetch(`${LEONARDO_BASE_URL}/variations/${variationId}`, {
                headers: {
                    "Authorization": `Bearer ${apiKey}`,
                    "Accept": "application/json",
                },
            });

            if (!res.ok) {
                const errText = await res.text();
                throw new Error(`Leonardo variation poll failed (${res.status}): ${errText}`);
            }

            const json: any = await res.json();
            DebugUtils.log(`[Leonardo] Variation poll attempt ${attempt + 1}:`, JSON.stringify(json).slice(0, 200));

            // The response can be nested under different keys — try common shapes
            const variation =
                json?.generated_image_variation_generic?.[0] ??
                json?.variation ??
                json;

            const status: string | undefined = variation?.status;
            const url: string | undefined = variation?.url;

            if (url && (!status || status === "COMPLETE")) {
                DebugUtils.log("[Leonardo] nobg image ready:", url);
                return url;
            }

            if (status === "FAILED") {
                throw new Error("Leonardo nobg variation failed.");
            }

            // Still processing
        }

        throw new Error("Leonardo nobg variation timed out.");
    }

    private static async downloadImage(imageUrl: string): Promise<string> {
        const res = await fetch(imageUrl);
        if (!res.ok) {
            throw new Error(`Failed to download generated image (${res.status})`);
        }
        const buffer = Buffer.from(await res.arrayBuffer());
        const tempDir = os.tmpdir();
        const filePath = path.join(tempDir, "leonardo_" + Date.now() + ".png");
        fs.writeFileSync(filePath, buffer);
        DebugUtils.log("[Leonardo] Image saved to:", filePath);
        return filePath;
    }

    /**
     * Uploads a source image to Leonardo via their presigned S3 URL flow and
     * returns the init-image `id` to use in generation requests.
     */
    private static async uploadInitImage(
        imageBuffer: Buffer,
        ext: string,
        mimeType: string,
        apiKey: string
    ): Promise<string | null> {
        // Step 1: Request a presigned upload URL
        const presignRes = await fetch(`${LEONARDO_BASE_URL}/init-image`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${apiKey}`,
                "Accept": "application/json",
            },
            body: JSON.stringify({ extension: ext === "jpg" ? "jpg" : "png" }),
        });

        if (!presignRes.ok) {
            const errText = await presignRes.text();
            throw new Error(`Leonardo /init-image failed (${presignRes.status}): ${errText}`);
        }

        const presignJson: any = await presignRes.json();
        const { id, url, fields } = presignJson?.uploadInitImage ?? {};
        if (!id || !url) {
            throw new Error("No presigned URL returned: " + JSON.stringify(presignJson));
        }

        // Step 2: Upload to S3 using the returned presigned fields.
        // We build the multipart body manually as a Buffer so that Node's fetch
        // can set an accurate Content-Length — without it S3 times out.
        const parsedFields: Record<string, string> = typeof fields === "string"
            ? JSON.parse(fields)
            : (fields ?? {});

        const boundary = `----FormBoundary${Date.now().toString(16)}`;
        const parts: Buffer[] = [];

        for (const [key, value] of Object.entries(parsedFields)) {
            parts.push(Buffer.from(
                `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`,
                "utf-8"
            ));
        }

        // "file" field must be last in S3 presigned POST
        const fileHeader = Buffer.from(
            `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="upload.${ext}"\r\nContent-Type: ${mimeType}\r\n\r\n`,
            "utf-8"
        );
        const fileFooter = Buffer.from(`\r\n--${boundary}--\r\n`, "utf-8");
        parts.push(fileHeader, imageBuffer, fileFooter);

        const body = Buffer.concat(parts);

        const s3Res = await fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": `multipart/form-data; boundary=${boundary}`,
                "Content-Length": String(body.byteLength),
            },
            body,
        });

        if (!s3Res.ok && s3Res.status !== 204) {
            const errText = await s3Res.text();
            throw new Error(`S3 upload failed (${s3Res.status}): ${errText}`);
        }

        DebugUtils.log("[Leonardo] Init image uploaded, id:", id);
        return id as string;
    }

    /** Snap dimension to the nearest multiple of 8, with a minimum of 512 (SDXL requirement). */
    private static snapToMultiple8(value: number): number {
        return Math.max(512, Math.round(value / 8) * 8);
    }

    /** Snap dimension to the nearest multiple of 64, with a minimum of 1024 (v2 API requirement). */
    private static snapToMultiple64(value: number): number {
        return Math.max(1024, Math.round(value / 64) * 64);
    }

    private static sleep(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Quick dimension parser for PNG and JPEG buffers.
     * Falls back to 1024×1024 if parsing fails.
     */
    private static getImageDimensions(buf: Buffer, ext: string): { width: number; height: number } {
        try {
            if (ext === "png") {
                // PNG: width at offset 16 (4 bytes), height at offset 20 (4 bytes)
                const width = buf.readUInt32BE(16);
                const height = buf.readUInt32BE(20);
                return { width, height };
            }
            if (ext === "jpg" || ext === "jpeg") {
                // JPEG: scan for SOFn markers
                let i = 2;
                while (i < buf.length) {
                    if (buf[i] !== 0xff) break;
                    const marker = buf[i + 1];
                    // SOF markers: 0xC0-0xC3, 0xC5-0xC7, 0xC9-0xCB, 0xCD-0xCF
                    if ((marker >= 0xc0 && marker <= 0xc3) ||
                        (marker >= 0xc5 && marker <= 0xc7) ||
                        (marker >= 0xc9 && marker <= 0xcb) ||
                        (marker >= 0xcd && marker <= 0xcf)) {
                        const height = buf.readUInt16BE(i + 5);
                        const width = buf.readUInt16BE(i + 7);
                        return { width, height };
                    }
                    const segLength = buf.readUInt16BE(i + 2);
                    i += 2 + segLength;
                }
            }
        } catch (e) {
            console.warn("[Leonardo] Could not parse image dimensions, defaulting to 1024×1024", e);
        }
        return { width: 1024, height: 1024 };
    }
}
