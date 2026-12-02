/**
 * Shared Leonardo model definitions — no Node.js / Electron dependencies.
 * Safe to import from both the main process and the webpack renderer bundle.
 */

export interface LeonardoModel {
    id: string;
    name: string;
    /** Whether this model accepts transparency: "foreground_only" */
    supportsTransparency: boolean;
    /** Speed hint for display */
    speed: "fast" | "medium" | "quality";
}

/**
 * Curated list of reliable platform models.
 * - Gemini Flash uses the v2 API with `image_reference` guidance — best for structure-preserving
 *   reskin/image-from-image (e.g. change soccer field to basketball court keeping perspective).
 * - FLUX.1 Kontext is a v1 SDXL model tuned for image editing.
 * - SDXL-based models (Lightning XL, Diffusion XL, AlbedoBase XL) work reliably for
 *   both text-to-image and init_image style transfer.
 * - Phoenix uses a different architecture and does NOT handle init_image well —
 *   it produces blobs of color in style-transfer mode. Listed last as an option
 *   for pure text-to-image only.
 */
export const LEONARDO_MODELS: LeonardoModel[] = [
    {
        /** Special: uses Leonardo v2 API with image_reference guidance */
        id: "gemini-2.5-flash-image",
        name: "Gemini Flash ✨ (best reskin)",
        supportsTransparency: true,
        speed: "quality",
    },
    {
        /** v2 API. Up to 4 references (server cap), makes transparent backgrounds itself. */
        id: "openai/gpt-image-2.6-sunburst",
        name: "GPT Image 2.6 Sunburst ✦ (detail)",
        supportsTransparency: true,
        speed: "quality",
    },
    {
        /** v2 API. Same as Sunburst (and the same price), faster: suits rounds of edits. */
        id: "openai/gpt-image-2.6-flare",
        name: "GPT Image 2.6 Flare ✦ (fast edits)",
        supportsTransparency: true,
        speed: "medium",
    },
    {
        id: "28aeddf8-bd19-4803-80fc-79602d1a9989",
        name: "FLUX.1 Kontext (editing)",
        supportsTransparency: false,
        speed: "medium",
    },
    {
        id: "b24e16ff-06e3-43eb-8d33-4416c2d75876",
        name: "Lightning XL  ⚡",
        supportsTransparency: true,
        speed: "fast",
    },
    {
        id: "1e60896f-3c26-4296-8ecc-53e2afecc132",
        name: "Leonardo Diffusion XL",
        supportsTransparency: true,
        speed: "medium",
    },
    {
        id: "2067ae52-33fd-4a82-bb92-c2c55e7d2786",
        name: "AlbedoBase XL",
        supportsTransparency: true,
        speed: "medium",
    },
    {
        id: "6bef9f1b-29cb-40c7-b9df-32b51c1f67d3",
        name: "Phoenix (text-to-image only)",
        supportsTransparency: true,
        speed: "fast",
    },
];

/** Lightning XL — default. Reliable SDXL model that works well for both T2I and style transfer. */
export const DEFAULT_MODEL_ID = "b24e16ff-06e3-43eb-8d33-4416c2d75876";

/** Same as DEFAULT_MODEL_ID — all models support transparency via nobg variation. */
export const DEFAULT_TRANSPARENT_MODEL_ID = DEFAULT_MODEL_ID;

/** Live image prices from the server (AiManager.getAiPrices). */
export interface AiImagePrices {
    /** Credits per 1024x1024 image, by model id. */
    images: Record<string, number>;
    /** Extra credits for a transparent background, by model id (0 where the model makes it itself). */
    transparentByModel?: Record<string, number>;
    /** The general transparent-background extra, for models the server doesn't list separately. */
    transparentBackgroundCredits: number | null;
}

/** Extra credits (at 1024x1024) for a transparent background on this model. */
export function transparentExtraCredits(prices: AiImagePrices | null | undefined, modelId: string): number {
    const own = prices?.transparentByModel?.[modelId];
    return typeof own === "number" ? own : prices?.transparentBackgroundCredits ?? 0;
}
