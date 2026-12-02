import * as nodePath from "path";
import { z } from "zod";
import { Analytics } from "../../Analytics";
import { FileUtils } from "../../FileUtils";
import { generateImageFile, ImageGenResult, listModels } from "../../ai/ImageGenerationService";
import { PhotoshopToZStudioConverter } from "../../../renderer/utils/PhotoshopToZStudioConverter";
import { progressHeartbeat } from "../Progress";
import { appNotOpen, IMPORT_OPTIONS, IMPORT_TIMEOUT, ImportOptions, RegisterCore, relay, toContent, ToolHost } from "../ToolHost";
import { CoreTool, RendererRequest } from "../ToolNames";

/** Core: importing images and Spine, and AI image generation (same pipeline as the AI Image panel). */
export function registerAssetTools(tool: RegisterCore, host: ToolHost) {

    // ── Import ───────────────────────────────────────────────────────────

    tool(CoreTool.IMPORT_IMAGE,
        {
            description: "Import an image from disk as a child of the current context and wait for it. Returns its name, templateName and path.",
            inputSchema: {
                path: z.string().describe("Absolute path to the image (.png, .jpg, .gif, .webp)"),
                ...IMPORT_OPTIONS,
            },
        },
        relay(host, CoreTool.IMPORT_IMAGE, IMPORT_TIMEOUT)
    );

    tool(CoreTool.IMPORT_SPINE,
        {
            description: "Import a Spine animation (or a Photoshop-to-Spine export) from a folder as a child of the current context and wait for it. Returns its name, templateName, path, animations and skins. name/templateName/x/y apply to Spine only.",
            inputSchema: {
                folderPath: z.string().describe("Absolute path to the Spine or Photoshop export folder"),
                ...IMPORT_OPTIONS,
            },
        },
        async ({ folderPath, ...opts }: { folderPath: string } & ImportOptions) => {
            if (!host.win) return appNotOpen();

            const spineCheck = FileUtils.checkIfSpineDirectory(folderPath);
            if (spineCheck.data) {
                return toContent(await host.call(CoreTool.IMPORT_SPINE, { spineData: spineCheck.data, ...opts }, IMPORT_TIMEOUT));
            }

            const photoshopCheck = FileUtils.checkIfPhotoshopDirectory(folderPath);
            if (photoshopCheck.data) {
                const converted = PhotoshopToZStudioConverter.convert(photoshopCheck.data);
                FileUtils.makeImagePathsAbsolute(converted, photoshopCheck.data.portraitJsonPath);
                host.win.webContents.send("data-from-main", { message: "pasteAssetsToClipboard", payload: converted, fromMcp: true });
                return toContent({ ok: true, data: { type: "photoshop" } });
            }

            return toContent({ ok: false, error: spineCheck.result });
        }
    );

    // ── AI image generation ──────────────────────────────────────────────
    // Each call waits for the image and returns it, or ok:false with a `code`
    // (INSUFFICIENT_CREDITS, NOT_SIGNED_IN, TRANSPARENCY_UNSUPPORTED, …) the client can act on.

    const MODEL_ID = z.string().optional().describe("From list_image_models; default if omitted");
    const SOURCES = z.array(z.string()).optional();
    const FROM_SELECTION = z.boolean().optional().describe("Use the images in the editor selection");
    const INIT_STRENGTH = z.number().min(0).max(0.9).optional().default(0.35).describe("0.1 keep source, 0.9 follow prompt, 0 style only");
    const SIZE = z.number().int().min(1).optional();
    const TRANSPARENT = z.boolean().optional().default(false).describe("Cut-out background; the model must support it");
    const PLACE = {
        addToScene: z.boolean().optional().default(true).describe("false = only write the file"),
        ...IMPORT_OPTIONS,
    };

    tool(CoreTool.LIST_IMAGE_MODELS,
        { description: "Image generation setup: signedIn, creditsBalance, defaultModelId, cloud models (credits per image, transparent support and its extra transparentCredits, speed), local models (free, no transparency) and the allowed sizes. Call before generating.", inputSchema: {} },
        async () => toContent({ ok: true, data: await listModels() })
    );

    tool(CoreTool.GENERATE_IMAGE,
        {
            description: "Text to image: a new image added to the scene. Returns the file and element, or ok:false with a code (and `choices` to put to the user). To change an image in place: reskin_images; from a reference: image_to_image. Skill image-generation.",
            inputSchema: {
                prompt: z.string().describe("Description of the image to generate"),
                width: SIZE.describe("px; sizes per model in list_image_models; default 1024"),
                height: SIZE,
                transparentBackground: TRANSPARENT,
                modelId: MODEL_ID,
                ...PLACE,
            },
        },
        async (p: any, extra: any) => toContent(await runImageGeneration(host, p, extra))
    );

    tool(CoreTool.IMAGE_TO_IMAGE,
        {
            description: "Image from image: a NEW image guided by references (style/layout), added to the scene; the references stay as they are. Same results and codes as generate_image. Skill image-generation.",
            inputSchema: {
                sources: SOURCES.describe("Reference images: file paths or element names"),
                fromSelection: FROM_SELECTION,
                prompt: z.string(),
                initStrength: INIT_STRENGTH,
                transparentBackground: TRANSPARENT,
                modelId: MODEL_ID,
                name: z.string().optional(),
            },
        },
        async (p: any, extra: any) => {
            const src = await resolveImageSources(host, p.sources, p.fromSelection);
            if (!src.ok) return toContent(src);
            return toContent(await runImageGeneration(host, { ...p, sourceImagePaths: src.paths }, extra));
        }
    );

    tool(CoreTool.RESKIN_IMAGES,
        {
            description: "Reskin in place (the AI panel's \"Reskin image\"): restyle existing images; every sprite using one switches to the new file at the same size. Undoable. Stops at the first failure, listing done/notDone.",
            inputSchema: {
                images: SOURCES.describe("Images to reskin: file paths or element names"),
                fromSelection: FROM_SELECTION,
                prompt: z.string(),
                initStrength: INIT_STRENGTH,
                transparentBackground: TRANSPARENT,
                modelId: MODEL_ID,
            },
        },
        async (p: any, extra: any) => {
            const win = host.win;
            if (!win) return appNotOpen();
            const src = await resolveImageSources(host, p.images, p.fromSelection);
            if (!src.ok) return toContent(src);
            const imagePaths = src.paths;
            const done: any[] = [];
            const stopHeartbeat = progressHeartbeat(extra, () => `Reskinned ${done.length} of ${imagePaths.length}`);
            try {
                for (const originalPath of imagePaths) {
                    const r = await generateImageFile({
                        prompt: p.prompt, transparentBackground: p.transparentBackground, modelId: p.modelId,
                        initStrength: p.initStrength, sourceImagePaths: [originalPath],
                    });
                    if (!r.ok) {
                        return toContent({ ...r, done, notDone: imagePaths.slice(done.length) });
                    }
                    win.webContents.send("data-from-main", { message: "reskinImageReady", payload: { originalPath, newPath: r.filePath } });
                    if (r.creditsRemaining !== undefined) win.webContents.send("data-from-main", { message: "creditsBalance", payload: r.creditsRemaining });
                    done.push({ originalPath, newPath: r.filePath, width: r.width, height: r.height, modelId: r.modelId, creditsRemaining: r.creditsRemaining });
                }
                win.webContents.send("data-from-main", { message: "reskinComplete", payload: null });
                return toContent({ ok: true, data: { done } });
            } finally {
                stopHeartbeat();
            }
        }
    );
}

/**
 * Image files to work from: explicit paths, plus the images inside named elements and/or
 * the editor selection (what the AI Image panel uses). Errors name what's missing.
 */
async function resolveImageSources(host: ToolHost, sources: string[] | undefined, fromSelection: boolean | undefined)
    : Promise<{ ok: true; paths: string[] } | { ok: false; error: string; code: string }> {
    // Each source is a file path (absolute) or an element name, whose sprites' images are used.
    const paths = (sources ?? []).filter((s) => nodePath.isAbsolute(s));
    const elements = (sources ?? []).filter((s) => !nodePath.isAbsolute(s));
    if (elements.length || fromSelection) {
        const r = await host.call(RendererRequest.IMAGE_PATHS, { elements, fromSelection });
        if (!r?.ok) return { ok: false, code: "BAD_SOURCE", error: r?.error ?? "Could not resolve the images" };
        paths.push(...r.data.paths);
    }
    const unique = [...new Set(paths)];
    if (!unique.length) return { ok: false, code: "BAD_SOURCE", error: "No source images: pass file paths or element names, or fromSelection=true" };
    return { ok: true, paths: unique };
}

/** generate_image / image_to_image: generate, then (optionally) add the file to the scene. */
async function runImageGeneration(host: ToolHost, p: any, extra: any): Promise<any> {
    const win = host.win;
    if (!win) return { ok: false, error: "App not open" };
    let progressText = "Generating image…";
    const stopHeartbeat = progressHeartbeat(extra, () => progressText);
    let r: ImageGenResult;
    try {
        r = await generateImageFile(
            {
                prompt: p.prompt, width: p.width, height: p.height,
                transparentBackground: p.transparentBackground, modelId: p.modelId,
                sourceImagePaths: p.sourceImagePaths, initStrength: p.initStrength,
            },
            (text) => { progressText = text; }
        );
    } finally {
        stopHeartbeat();
    }
    if (!r.ok) return r;
    Analytics.trackAiImageGenerated(r.local ? "local" : r.modelId);
    if (r.creditsRemaining !== undefined) {
        win.webContents.send("data-from-main", { message: "creditsBalance", payload: r.creditsRemaining });
    }
    const { ok: _ok, ...image } = r;
    if (p.addToScene === false) return { ok: true, data: image };
    const placed = await host.call(CoreTool.IMPORT_IMAGE, { path: r.filePath, name: p.name, templateName: p.templateName, x: p.x, y: p.y }, IMPORT_TIMEOUT)
        .catch((e: any) => ({ ok: false, error: e?.message ?? String(e) }));
    if (!placed?.ok) {
        // The image exists (and was paid for): hand back the file so the client can import it.
        return { ok: true, data: { ...image, element: null, addToSceneError: placed?.error ?? "import failed" } };
    }
    return { ok: true, data: { ...image, element: placed.data } };
}
