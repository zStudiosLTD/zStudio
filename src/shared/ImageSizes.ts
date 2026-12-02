/**
 * Image sizes per cloud model, and how size changes the price.
 *
 * KEEP IN SYNC: the same file lives in zStudio (src/shared/ImageSizes.ts) and in the license
 * server (src/imageSizes.ts). The server is the authority: it validates every request and
 * charges with these rules; zStudio uses them to offer valid sizes and show the cost.
 *
 * Sizes come from Leonardo's API docs (Nov 2026):
 *  - v1 models (SDXL family, Phoenix, FLUX Kontext): any width/height in 32-1536, multiple of 8.
 *    We keep 512 as the minimum.
 *  - GPT Image 2.6 Flare / Sunburst: any width/height in 16-3840, multiple of 16, at most 3:1.
 *    We offer 512-1536 (which keeps within 3:1) so sizes match the other models.
 *  - Gemini 2.5 Flash Image: fixed values per side; we offer Gemini's aspect-ratio pairs.
 *
 * Price: the model's credits are for a 1024x1024 image. Leonardo bills most models by pixel
 * area, so bigger images cost credits x (width x height / 1024²), rounded up. Smaller images
 * never cost less than 1024x1024.
 */

export type SizeRule =
    | { kind: "range"; min: number; max: number; step: number }
    | { kind: "pairs"; pairs: [number, number][] };

export interface ModelSizeSpec {
    rule: SizeRule;
    /** True when Leonardo's price grows with pixel area. */
    areaPriced: boolean;
}

export const BASE_AREA = 1024 * 1024;

const V1_RANGE: SizeRule = { kind: "range", min: 512, max: 1536, step: 8 };
const GPT_RANGE: SizeRule = { kind: "range", min: 512, max: 1536, step: 16 };

export const MODEL_SIZES: Record<string, ModelSizeSpec> = {
    "b24e16ff-06e3-43eb-8d33-4416c2d75876": { rule: V1_RANGE, areaPriced: true },   // Lightning XL
    "1e60896f-3c26-4296-8ecc-53e2afecc132": { rule: V1_RANGE, areaPriced: true },   // Leonardo Diffusion XL
    "2067ae52-33fd-4a82-bb92-c2c55e7d2786": { rule: V1_RANGE, areaPriced: true },   // AlbedoBase XL
    "6bef9f1b-29cb-40c7-b9df-32b51c1f67d3": { rule: V1_RANGE, areaPriced: true },   // Phoenix
    "28aeddf8-bd19-4803-80fc-79602d1a9989": { rule: V1_RANGE, areaPriced: true },   // FLUX.1 Kontext
    "openai/gpt-image-2.6-flare": { rule: GPT_RANGE, areaPriced: true },
    "openai/gpt-image-2.6-sunburst": { rule: GPT_RANGE, areaPriced: true },
    "gemini-2.5-flash-image": {
        rule: {
            kind: "pairs",
            pairs: [[1024, 1024], [1248, 832], [832, 1248], [1184, 864], [864, 1184], [1152, 896], [896, 1152], [1344, 768], [768, 1344]],
        },
        areaPriced: false,
    },
};

/** Rule for a model; unknown models only get 1024x1024. */
export function sizeSpecOf(modelId: string): ModelSizeSpec {
    return MODEL_SIZES[modelId] ?? { rule: { kind: "pairs", pairs: [[1024, 1024]] }, areaPriced: false };
}

/** Human-readable list of the sizes a model accepts. */
export function describeSizes(modelId: string): string {
    const r = sizeSpecOf(modelId).rule;
    return r.kind === "range"
        ? `${r.min}-${r.max} px per side, multiple of ${r.step}`
        : r.pairs.map(([w, h]) => `${w}x${h}`).join(", ");
}

/** null when the model accepts width x height, else why not. */
export function sizeError(modelId: string, width: number, height: number): string | null {
    const r = sizeSpecOf(modelId).rule;
    if (!Number.isInteger(width) || !Number.isInteger(height)) return "Width and height must be whole numbers.";
    if (r.kind === "range") {
        const ok = (v: number) => v >= r.min && v <= r.max && v % r.step === 0;
        return ok(width) && ok(height) ? null : `This model takes ${describeSizes(modelId)}.`;
    }
    return r.pairs.some(([w, h]) => w === width && h === height) ? null : `This model takes ${describeSizes(modelId)}.`;
}

/** How many times the 1024x1024 price this size costs (never below 1). */
export function priceFactor(modelId: string, width: number, height: number): number {
    if (!sizeSpecOf(modelId).areaPriced) return 1;
    return Math.max(1, (width * height) / BASE_AREA);
}

/** Credits for a size, from the model's 1024x1024 credits. */
export function scaledCredits(baseCredits: number, factor: number): number {
    return Math.ceil(baseCredits * factor - 1e-9);
}

/**
 * Size to use when the result should follow a source image: its aspect ratio, as large as the
 * model allows (range models), or the closest supported pair.
 */
export function sizeForSource(modelId: string, srcWidth: number, srcHeight: number): [number, number] {
    const r = sizeSpecOf(modelId).rule;
    const aspect = srcWidth > 0 && srcHeight > 0 ? srcWidth / srcHeight : 1;
    if (r.kind === "pairs") {
        let best = r.pairs[0];
        for (const p of r.pairs) if (Math.abs(Math.log(p[0] / p[1] / aspect)) < Math.abs(Math.log(best[0] / best[1] / aspect))) best = p;
        return [best[0], best[1]];
    }
    // Keep the source size when it fits; otherwise scale it into [min, max].
    let w = srcWidth || 1024, h = srcHeight || 1024;
    const down = Math.min(1, r.max / Math.max(w, h));
    w *= down; h *= down;
    const up = Math.max(1, r.min / Math.min(w, h));
    w = Math.min(r.max, w * up); h = Math.min(r.max, h * up);
    const snap = (v: number) => Math.min(r.max, Math.max(r.min, Math.round(v / r.step) * r.step));
    return [snap(w), snap(h)];
}

/** Ready-made sizes to offer for a model (range models also accept any custom size). */
export function sizePresets(modelId: string): { label: string; width: number; height: number }[] {
    const r = sizeSpecOf(modelId).rule;
    // Label with the nearest common ratio (within 3%): Gemini's 1184x864 reads as 4:3.
    const RATIOS: [number, number][] = [[1, 1], [3, 2], [2, 3], [4, 3], [3, 4], [16, 9], [9, 16], [5, 4], [4, 5]];
    const name = (w: number, h: number) => {
        const shape = w === h ? "Square" : w > h ? "Landscape" : "Portrait";
        let best: [number, number] | null = null, bestErr = 0.03;
        for (const [a, b] of RATIOS) {
            const err = Math.abs(w / h - a / b) / (a / b);
            if (err < bestErr) { best = [a, b]; bestErr = err; }
        }
        return `${shape}${best ? ` ${best[0]}:${best[1]}` : ""} · ${w}×${h}`;
    };
    const list: [number, number][] = r.kind === "pairs"
        ? r.pairs
        : [[1024, 1024], [1536, 1024], [1024, 1536], [1536, 1536], [1536, 864], [864, 1536], [768, 768], [512, 512]];
    return list.map(([w, h]) => ({ label: name(w, h), width: w, height: h }));
}
