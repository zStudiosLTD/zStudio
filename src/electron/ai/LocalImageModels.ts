import { app, nativeImage } from "electron";
import { spawn, ChildProcess } from "child_process";
import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

// Local AI image generation: users download models themselves (e.g. from Hugging Face)
// and point zStudio at the files. zStudio runs them with a bundled stable-diffusion.cpp
// runner (`sd-cli`) — no server, no credits, no license gate.
//
// Many newer models ship as several files (diffusion model + text encoder + VAE), so a
// local model is a set of component files. When the user picks the main file we guess
// the family and look for companions in the usual folder layout (models/text_encoders,
// models/vae, models/clip — the layout ComfyUI and most guides use).

export type ModelFamily = "sd" | "sdxl" | "flux" | "z-image" | "qwen-image" | "custom";

/** sd-cli flag per component. */
export const COMPONENT_FLAGS = {
    model: "--model",                   // single-file checkpoint (SD 1.x / SDXL)
    diffusionModel: "--diffusion-model",
    llm: "--llm",                        // LLM text encoder (Z-Image: Qwen3, Qwen-Image: Qwen2.5-VL)
    clipL: "--clip_l",
    clipG: "--clip_g",
    t5xxl: "--t5xxl",
    vae: "--vae",
} as const;
export type ComponentRole = keyof typeof COMPONENT_FLAGS;

export interface LocalImageModel {
    id: string;
    name: string;
    family: ModelFamily;
    files: Partial<Record<ComponentRole, string>>;
    steps: number;
    cfgScale: number;
    sampler?: string;
    /** Size used when the panel doesn't ask for one; also caps very large requests. */
    defaultSize: number;
}

interface FamilyPreset {
    label: string;
    mainRole: ComponentRole;
    companions: Partial<Record<ComponentRole, RegExp>>;
    steps: number;
    cfgScale: number;
    sampler?: string;
    defaultSize: number;
}

export const FAMILIES: Record<ModelFamily, FamilyPreset> = {
    "sd": { label: "Stable Diffusion 1.x / 2.x", mainRole: "model", companions: {}, steps: 25, cfgScale: 7, defaultSize: 512 },
    "sdxl": { label: "Stable Diffusion XL", mainRole: "model", companions: {}, steps: 30, cfgScale: 6, defaultSize: 1024 },
    "flux": {
        label: "FLUX",
        mainRole: "diffusionModel",
        companions: { clipL: /clip_l/i, t5xxl: /t5xxl|t5_xxl|t5-xxl/i, vae: /^ae\.|flux.*vae|vae.*flux/i },
        steps: 20, cfgScale: 1, sampler: "euler", defaultSize: 1024,
    },
    "z-image": {
        label: "Z-Image",
        mainRole: "diffusionModel",
        companions: { llm: /qwen.?3.*4b|qwen3/i, vae: /^ae\.|flux.*vae/i },
        steps: 8, cfgScale: 1, defaultSize: 1024,
    },
    "qwen-image": {
        label: "Qwen-Image",
        mainRole: "diffusionModel",
        companions: { llm: /qwen.?2\.?5.*vl/i, vae: /qwen.*image.*vae|qwen_image_vae/i },
        steps: 20, cfgScale: 2.5, sampler: "euler", defaultSize: 1024,
    },
    "custom": { label: "Other (set files manually)", mainRole: "diffusionModel", companions: {}, steps: 20, cfgScale: 1, defaultSize: 1024 },
};

const MODEL_EXTENSIONS = [".safetensors", ".gguf", ".ckpt", ".sft"];
const COMPANION_DIRS = ["text_encoders", "clip", "vae", "llm"];
const MAIN_DIRS = ["checkpoints", "diffusion_models", "unet", "stable-diffusion"];

// ─── Family + companion detection ──────────────────────────────────────────

export function guessFamily(file: string): ModelFamily {
    const n = path.basename(file).toLowerCase();
    const dir = path.basename(path.dirname(file)).toLowerCase();
    if (/z[_-]?image/.test(n)) return "z-image";
    if (/qwen[_-]?image/.test(n)) return "qwen-image";
    if (/flux/.test(n)) return "flux";
    if (/sdxl|[_-]xl[_.-]|xl_base|juggernautxl|realvisxl|ponyxl|illustrious/.test(n)) return "sdxl";
    if (dir === "checkpoints" || /sd[_-]?1\.?5|v1-5|sd15/.test(n)) return "sd";
    return "custom";
}

/** The models/ root for a file inside models/<kind>/, or null. */
function modelsRoot(file: string): string | null {
    const dir = path.dirname(file);
    return MAIN_DIRS.includes(path.basename(dir).toLowerCase()) ? path.dirname(dir) : null;
}

function listModelFiles(dir: string): string[] {
    try {
        return fs.readdirSync(dir)
            .filter((f) => MODEL_EXTENSIONS.includes(path.extname(f).toLowerCase()))
            .map((f) => path.join(dir, f));
    } catch {
        return [];
    }
}

/** Picks companion files for `family`, preferring the same format as the main file (gguf with gguf). */
export function findCompanions(mainFile: string, family: ModelFamily): Partial<Record<ComponentRole, string>> {
    const preset = FAMILIES[family];
    const root = modelsRoot(mainFile);
    const searchDirs = root
        ? COMPANION_DIRS.map((d) => path.join(root, d))
        : [path.dirname(mainFile)];
    const candidates = searchDirs.flatMap(listModelFiles).filter((f) => f !== mainFile);
    const preferGguf = path.extname(mainFile).toLowerCase() === ".gguf";
    const found: Partial<Record<ComponentRole, string>> = {};
    for (const [role, pattern] of Object.entries(preset.companions) as [ComponentRole, RegExp][]) {
        const matches = candidates.filter((f) => pattern.test(path.basename(f)));
        matches.sort((a, b) => score(b) - score(a));
        if (matches[0]) found[role] = matches[0];
    }
    return found;

    function score(f: string): number {
        const isGguf = path.extname(f).toLowerCase() === ".gguf";
        return isGguf === preferGguf ? 1 : 0;
    }
}

/** Builds a new model config from the file the user picked. */
export function modelFromFile(mainFile: string, family: ModelFamily = guessFamily(mainFile)): LocalImageModel {
    const preset = FAMILIES[family];
    const base = path.basename(mainFile).replace(/\.(safetensors|gguf|ckpt|sft)$/i, "");
    return {
        id: crypto.createHash("sha1").update(mainFile).digest("hex").slice(0, 10),
        name: base.replace(/[_-]+/g, " ").trim(),
        family,
        files: { [preset.mainRole]: mainFile, ...findCompanions(mainFile, family) },
        steps: preset.steps,
        cfgScale: preset.cfgScale,
        sampler: preset.sampler,
        defaultSize: preset.defaultSize,
    };
}

/** Problems that would stop the model from running (missing/unset files). */
export function validateModel(m: LocalImageModel): string[] {
    const problems: string[] = [];
    const preset = FAMILIES[m.family];
    if (!m.files[preset.mainRole] && !m.files.model && !m.files.diffusionModel) problems.push("No model file set.");
    for (const role of Object.keys(preset.companions) as ComponentRole[]) {
        if (!m.files[role]) problems.push(`Missing ${role} file (needed for ${preset.label}).`);
    }
    for (const [role, f] of Object.entries(m.files)) {
        if (f && !fs.existsSync(f)) problems.push(`${role} file not found: ${f}`);
    }
    return problems;
}

// ─── Storage ───────────────────────────────────────────────────────────────

function storePath(): string {
    return path.join(app.getPath("userData"), "zstudio_local_image_models.json");
}

/**
 * Saved local models. Entries whose main model file no longer exists on disk are dropped
 * from the saved list (the user deleted or moved the model). A missing companion file
 * (text encoder, VAE…) keeps the entry, flagged by validateModel, so it can be re-pointed.
 */
export function getLocalModels(): LocalImageModel[] {
    let models: LocalImageModel[];
    try {
        const json = JSON.parse(fs.readFileSync(storePath(), "utf-8"));
        models = Array.isArray(json.models) ? json.models : [];
    } catch {
        return [];
    }
    const present = models.filter((m) => {
        const main = m.files?.diffusionModel ?? m.files?.model;
        return !!main && fs.existsSync(main);
    });
    if (present.length !== models.length) saveLocalModels(present);
    return present;
}

export function saveLocalModels(models: LocalImageModel[]): void {
    fs.writeFileSync(storePath(), JSON.stringify({ models }, null, 2), "utf-8");
}

export function upsertLocalModel(m: LocalImageModel): void {
    const models = getLocalModels().filter((x) => x.id !== m.id);
    saveLocalModels([...models, m]);
}

export function removeLocalModel(id: string): void {
    saveLocalModels(getLocalModels().filter((m) => m.id !== id));
}

/** Models whose files all exist — the ones offered in the image panel. */
export function getUsableLocalModels(): LocalImageModel[] {
    return getLocalModels().filter((m) => validateModel(m).length === 0);
}

export const LOCAL_MODEL_PREFIX = "local:";

// ─── Runner ────────────────────────────────────────────────────────────────

const RUNNER_OS: Record<string, string> = { darwin: "mac", win32: "win", linux: "linux" };

export function getRunnerPath(): string {
    // Override for tests and for developers trying their own sd.cpp build.
    if (process.env.ZSTUDIO_SD_RUNNER) return process.env.ZSTUDIO_SD_RUNNER;
    const exe = process.platform === "win32" ? "sd-cli.exe" : "sd-cli";
    const dir = app.isPackaged
        ? path.join(process.resourcesPath, "sd-cpp")
        : path.join(__dirname, "..", "..", "..", "vendor", "sd-cpp", RUNNER_OS[process.platform] ?? process.platform);
    return path.join(dir, exe);
}

export function isRunnerAvailable(): boolean {
    return fs.existsSync(getRunnerPath());
}

export interface LocalGenerateRequest {
    prompt: string;
    width?: number;
    height?: number;
    /** img2img source image; with `strength` 0..1 (higher = changes more). */
    initImage?: string;
    strength?: number;
    seed?: number;
    negativePrompt?: string;
}

/** Models work in multiples of 16; very large sizes are capped to keep memory sane. */
export function snapSize(v: number | undefined, fallback: number): number {
    const n = Math.round((v || fallback) / 16) * 16;
    return Math.max(256, Math.min(2048, n));
}

export function buildArgs(m: LocalImageModel, req: LocalGenerateRequest, outFile: string): string[] {
    const args: string[] = [];
    for (const [role, file] of Object.entries(m.files) as [ComponentRole, string][]) {
        if (file) args.push(COMPONENT_FLAGS[role], file);
    }
    args.push("--prompt", req.prompt);
    if (req.negativePrompt) args.push("--negative-prompt", req.negativePrompt);
    args.push("--width", String(snapSize(req.width, m.defaultSize)), "--height", String(snapSize(req.height, m.defaultSize)));
    args.push("--steps", String(m.steps), "--cfg-scale", String(m.cfgScale));
    if (m.sampler) args.push("--sampling-method", m.sampler);
    args.push("--seed", String(req.seed ?? Math.floor(Math.random() * 2 ** 31)));
    if (req.initImage) {
        args.push("--init-img", req.initImage, "--strength", String(Math.max(0.05, Math.min(1, req.strength ?? 0.65))));
    }
    args.push("--output", outFile);
    return args;
}

export interface GenerateProgress {
    phase: "loading" | "sampling" | "decoding";
    step?: number;
    total?: number;
}

/** Turns one line of sd-cli output into a progress update, if it is one. */
export function parseProgress(line: string): GenerateProgress | null {
    const bar = line.match(/\|\s*(\d+)\/(\d+)\s*-\s*[\d.]+\s*(s\/it|it\/s|MB\/s)/);
    if (bar) {
        return bar[3] === "MB/s"
            ? { phase: "loading", step: Number(bar[1]), total: Number(bar[2]) }
            : { phase: "sampling", step: Number(bar[1]), total: Number(bar[2]) };
    }
    if (/decoding \d+ latents/.test(line)) return { phase: "decoding" };
    return null;
}

let current: ChildProcess | null = null;

/** Cancels the generation in progress, if any. */
export function cancelLocalGeneration(): void {
    current?.kill();
}

/** Runs one generation; resolves to the PNG path. Only one runs at a time. */
export function generateLocalImage(
    m: LocalImageModel,
    req: LocalGenerateRequest,
    onProgress: (p: GenerateProgress) => void = () => {}
): Promise<string> {
    return new Promise((resolve, reject) => {
        if (current) return reject(new Error("A local generation is already running."));
        const problems = validateModel(m);
        if (problems.length) return reject(new Error(problems.join(" ")));
        const runner = getRunnerPath();
        if (!fs.existsSync(runner)) return reject(new Error("The local image runner is missing from this build of zStudio."));

        const outFile = path.join(os.tmpdir(), `zs_local_${Date.now()}.png`);
        const child = spawn(runner, buildArgs(m, req, outFile), { cwd: path.dirname(runner) });
        current = child;
        let tail = "";
        const onData = (chunk: Buffer) => {
            const text = chunk.toString();
            tail = (tail + text).slice(-4000);
            // Progress bars redraw with \r; error/info lines end with \n.
            for (const line of text.split(/[\r\n]+/)) {
                const p = parseProgress(line);
                if (p) onProgress(p);
            }
        };
        child.stdout.on("data", onData);
        child.stderr.on("data", onData);
        child.on("error", (e) => {
            current = null;
            reject(e);
        });
        child.on("close", (code, signal) => {
            current = null;
            if (signal) return reject(new Error("Generation cancelled."));
            if (code === 0 && fs.existsSync(outFile)) return resolve(outFile);
            const lastError = tail.split("\n").reverse().find((l) => /\[E\]|error|failed/i.test(l));
            reject(new Error(lastError?.replace(/\s*---.*$/, "").trim() || `The local runner exited with code ${code}.`));
        });
    });
}

// ─── Panel requests → local generation ─────────────────────────────────────

export function isLocalModelId(modelId: string | undefined): boolean {
    return !!modelId && modelId.startsWith(LOCAL_MODEL_PREFIX);
}

export function findLocalModel(modelId: string): LocalImageModel | undefined {
    const id = modelId.startsWith(LOCAL_MODEL_PREFIX) ? modelId.slice(LOCAL_MODEL_PREFIX.length) : modelId;
    return getLocalModels().find((m) => m.id === id);
}

/** Output size for image-to-image: the source's aspect ratio, longest side = the model's native size. */
export function sizeForSource(srcWidth: number, srcHeight: number, longest: number): { width: number; height: number } {
    if (!srcWidth || !srcHeight) return { width: longest, height: longest };
    const scale = longest / Math.max(srcWidth, srcHeight);
    return { width: snapSize(srcWidth * scale, longest), height: snapSize(srcHeight * scale, longest) };
}

/**
 * Runs a request from the AI image panel on a local model.
 * `initStrength` follows the Leonardo convention (how much of the source to keep, 0..1);
 * 0 means "ignore the source, generate fresh at its size" (reskin full replacement).
 */
export async function generateFromPanel(
    modelId: string,
    req: { prompt: string; width?: number; height?: number; sourceImagePath?: string; initStrength?: number },
    onProgress?: (p: GenerateProgress) => void
): Promise<string> {
    const m = findLocalModel(modelId);
    if (!m) throw new Error("That local model is no longer configured.");
    let { width, height } = req;
    let initImage: string | undefined;
    let strength: number | undefined;
    if (req.sourceImagePath) {
        const size = nativeImage.createFromPath(req.sourceImagePath).getSize();
        ({ width, height } = sizeForSource(size.width, size.height, m.defaultSize));
        if (req.initStrength !== 0) {
            initImage = req.sourceImagePath;
            strength = panelStrengthToLocal(req.initStrength ?? 0.35);
        }
    }
    return generateLocalImage(m, { prompt: req.prompt, width, height, initImage, strength }, onProgress);
}

/**
 * The panel's "prompt influence" slider (0.1 = keep source … 0.9 = full new image) arrives
 * as Leonardo-style initStrength = 1 - influence. Local runners take a denoising strength,
 * and fast few-step models (Z-Image Turbo, FLUX schnell, SDXL Turbo) barely change the
 * image below ~0.6 — measured with Z-Image: 0.6 ≈ unchanged, 0.8 = reskin keeping the
 * layout, 0.95 = mostly new. So the slider is spread over 0.5–0.97 instead.
 */
export function panelStrengthToLocal(initStrength: number): number {
    const influence = 1 - initStrength;
    const t = Math.max(0, Math.min(1, (influence - 0.1) / 0.8));
    return Math.round((0.5 + 0.47 * t) * 1000) / 1000;
}

/** Short human-readable progress for the panel. */
export function describeProgress(p: GenerateProgress): string {
    if (p.phase === "loading") return "Loading model…";
    if (p.phase === "decoding") return "Finishing image…";
    return `Generating: step ${p.step} of ${p.total}`;
}

/** What the renderer's image panel needs to list local models (usable ones only). */
export function localModelsForRenderer(): { id: string; name: string; family: ModelFamily }[] {
    if (!isRunnerAvailable()) return [];
    return getUsableLocalModels().map((m) => ({ id: LOCAL_MODEL_PREFIX + m.id, name: m.name, family: m.family }));
}

export function sendLocalImageModels(win: { webContents: { send: (ch: string, data: any) => void } } | null | undefined): void {
    win?.webContents.send("data-from-main", { message: "localImageModels", payload: localModelsForRenderer() });
}

/**
 * Picks the model to actually use for a request. Users whose plan has no cloud image
 * generation (signed out) can only use local models: a cloud or missing
 * model id falls back to their first usable local model. Returns null if there is none.
 */
export function resolveImageModelId(requested: string | undefined, canUseCloud: boolean): string | null {
    if (isLocalModelId(requested) || canUseCloud) return requested ?? "";
    const first = getUsableLocalModels()[0];
    return first ? LOCAL_MODEL_PREFIX + first.id : null;
}

export const NO_CLOUD_MESSAGE = "Cloud image generation isn't included in your plan. Add a model you've downloaded in Panels → Local Image Models… to generate images locally.";
