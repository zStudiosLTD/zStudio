import * as nodePath from "path";
import * as fs from "fs";
import { z } from "zod";
import { FileUtils } from "../../FileUtils";
import { appNotOpen, IMPORT_OPTIONS, IMPORT_TIMEOUT, ImportOptions, RegisterAction, relay, toContent, ToolHost } from "../ToolHost";
import { ActionTool } from "../ToolNames";

/** Actions: sprites (replace/trim/nine-slice), animated sprites, particles and Spine. */
export function registerMediaActions(action: RegisterAction, host: ToolHost) {

    // ── Sprites ───────────────────────────────────────────────────────────

    action(ActionTool.REPLACE_IMAGE,
        {
            description: "Replace the texture of a sprite element in-place. The element keeps its position, scale, rotation and other properties unless resetTransforms is set. Mirrors the image-replacement action in the Sprite section of the Properties panel. Returns the image's new name (it takes the new file's name), its art size, and the transforms inherited from before.",
            inputSchema: {
                name: z.string().describe("Name of the sprite element to replace"),
                path: z.string().describe("Absolute file-system path to the new image file"),
                resetTransforms: z.boolean().optional().describe("Also clear the offset, scale, rotation and pivot of the image and its wrapper, in both orientations. Use when skinning a component whose transforms suit the old art"),
            },
        }
    );

    action(ActionTool.TRIM_IMAGE,
        {
            description: "Trim transparent pixels from the source image file of a sprite element. Updates the texture on disk and reloads it. Mirrors the Trim Transparency button in the Sprite section of the Properties panel.",
            inputSchema: {
                name: z.string().describe("Name of the sprite element to trim"),
            },
        }
    );

    action(ActionTool.SET_SPRITE_TYPE,
        {
            description: "Change the rendering mode of a sprite element between normal ('img') and nine-slice ('9slice'). Nine-slice lets the texture scale without distorting its corners. Mirrors the type selector in the Sprite section of the Properties panel.",
            inputSchema: {
                name: z.string().describe("Name of the sprite element"),
                type: z.enum(["img", "9slice"]).describe("'img' for normal sprite, '9slice' for nine-slice rendering"),
            },
        }
    );

    action(ActionTool.SET_NINE_SLICE,
        {
            description: "Convert an image to nine-slice mode and set insets (left/top/right/bottom in source pixels) and display size.",
            inputSchema: {
                name:   z.string().describe("Name of the sprite element to convert"),
                left:   z.number().optional().describe("Left slice inset in source-texture pixels"),
                top:    z.number().optional().describe("Top slice inset in source-texture pixels"),
                right:  z.number().optional().describe("Right slice inset in source-texture pixels"),
                bottom: z.number().optional().describe("Bottom slice inset in source-texture pixels"),
                width:  z.number().optional().describe("Rendered width in scene units"),
                height: z.number().optional().describe("Rendered height in scene units"),
            },
        }
    );

    // ── Animated sprites ──────────────────────────────────────────────────

    action(ActionTool.IMPORT_ANIMATED_SPRITE,
        {
            description: "Import a frame-by-frame animation (an animated sprite) into the current context, from frame images or a folder of them (played in file-name order). Set fps/loop/frames with set_animated_sprite.",
            inputSchema: {
                frames: z.array(z.string()).optional().describe("Absolute paths to the frame images"),
                folder: z.string().optional().describe("Absolute path to a folder of frame images"),
                ...IMPORT_OPTIONS,
            },
        },
        async ({ frames, folder, ...opts }: { frames?: string[]; folder?: string } & ImportOptions) => {
            let filePaths = [...(frames ?? [])];
            if (folder) {
                try {
                    filePaths.push(...fs.readdirSync(folder).filter((f) => /\.(png|jpe?g|gif|webp)$/i.test(f)).map((f) => nodePath.join(folder, f)));
                } catch {
                    return toContent({ ok: false, error: `Can't read the folder ${folder}` });
                }
            }
            filePaths = filePaths.sort();
            const missing = filePaths.filter((f) => !fs.existsSync(f));
            if (missing.length) return toContent({ ok: false, error: `Not found: ${missing.join(", ")}` });
            if (filePaths.length < 2) return toContent({ ok: false, error: "An animated sprite needs at least 2 frame images" });
            return toContent(await host.call(ActionTool.IMPORT_ANIMATED_SPRITE, { filePaths, ...opts }, IMPORT_TIMEOUT));
        }
    );

    action(ActionTool.SET_ANIMATED_SPRITE,
        {
            description: "Change an animated sprite: fps, loop, playOnStart, and its frames (replace all, add, remove one by index, or move one). Returns the frame list.",
            inputSchema: {
                name: z.string(),
                fps: z.number().optional(),
                loop: z.boolean().optional(),
                playOnStart: z.boolean().optional(),
                frames: z.array(z.string()).optional().describe("Replace all frames with these images"),
                addFrames: z.array(z.string()).optional().describe("Append these images"),
                removeFrame: z.number().int().optional().describe("Index of a frame to remove"),
                moveFrame: z.object({ from: z.number().int(), to: z.number().int() }).optional(),
            },
        },
        relay(host, ActionTool.SET_ANIMATED_SPRITE, IMPORT_TIMEOUT)
    );

    // ── Particles ─────────────────────────────────────────────────────────

    action(ActionTool.IMPORT_PARTICLE,
        {
            description: "Import a Pixi particle emitter from a folder (must contain a particle .json and .png files) as a child of the current context and wait for it. Returns its name, templateName and path.",
            inputSchema: {
                folderPath: z.string().describe("Absolute path to the particle folder"),
                ...IMPORT_OPTIONS,
            },
        },
        async ({ folderPath, ...opts }: { folderPath: string } & ImportOptions) => {
            if (!host.win) return appNotOpen();
            const particleData = FileUtils.checkIfParticleDirectory(folderPath);
            if (!particleData) return toContent({ ok: false, error: "Not a valid particle directory. Must contain a particle .json (with lifetime/frequency) and .png files." });
            return toContent(await host.call(ActionTool.IMPORT_PARTICLE, { particleData, ...opts }, IMPORT_TIMEOUT));
        }
    );

    action(ActionTool.GET_PARTICLE_SETTINGS,
        {
            description: "Read a particle emitter's settings (lifetime, frequency, maxParticles…) and behaviours (alpha, scale, color, moveSpeed, spawnShape…), as the Particle section shows them.",
            inputSchema: { name: z.string() },
        }
    );

    action(ActionTool.SET_PARTICLE_SETTINGS,
        {
            description: "Change a particle emitter like the Particle section does. settings: lifetime {min,max}, frequency, spawnChance, particlesPerWave, emitterLifetime, maxParticles, addAtBack, pos, ease. behaviors: @pixi/particle-emitter v3 entries {type, config}, each added or replacing that type (read get_particle_settings first for the shapes). Textures can't change here.",
            inputSchema: {
                name: z.string(),
                settings: z.record(z.string(), z.any()).optional(),
                behaviors: z.array(z.object({ type: z.string(), config: z.any() })).optional(),
                removeBehaviors: z.array(z.string()).optional(),
            },
        }
    );

    // ── Spine ─────────────────────────────────────────────────────────────

    action(ActionTool.GET_SPINE_INFO,
        {
            description: "Get a Spine element's current animation/skin, its play-on-start settings, and the animations, skins and slots it has.",
            inputSchema: { name: z.string() },
        }
    );

    action(ActionTool.SET_SPINE_ANIMATION,
        {
            description: "Set the current animation on a Spine element.",
            inputSchema: {
                name: z.string().describe("Element name (container or spine asset)"),
                animation: z.string().describe("Animation name (get_spine_info lists them)"),
                loop: z.boolean().optional().default(true),
            },
        }
    );

    action(ActionTool.SET_SPINE_SKIN,
        {
            description: "Set the active skin on a Spine element.",
            inputSchema: {
                name: z.string().describe("Element name"),
                skin: z.string().describe("Skin name"),
            },
        }
    );

    action(ActionTool.SET_SPINE_PLAY_ON_START,
        {
            description: "Configure the play-on-start settings of a Spine element (whether it auto-plays on scene start, which animation, and whether it loops).",
            inputSchema: {
                name: z.string().describe("Element name (container or spine asset)"),
                playOnStart: z.boolean().optional().describe("Enable or disable play-on-start"),
                animation: z.string().optional().describe("Animation name to play on start"),
                loop: z.boolean().optional().describe("Whether the play-on-start animation loops"),
            },
        }
    );
}
