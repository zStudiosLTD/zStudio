import { userAlert } from "../utils/UserAlerts";
import { BehaviorEntry, Emitter, EmitterConfigV3 } from "@pixi/particle-emitter";
import { ParticleData } from "../../Interfaces";
import { SpriteController, SpriteType } from "./SpriteController";
import * as PIXI from 'pixi.js';
import { Updatables } from "../utils/Updatables";
import { SelectionManager } from "./SelectionManager";
import { PanelsManager } from "../PanelsManager";
import { GlobalEventDispatcher } from "../GlobalEventDispatcher";
import { AssetsMap } from "../utils/AssetsMap";
import { DebugUtils } from "../../DebugUtils";
import { StyleUtils } from "../utils/StyleUtils";

interface TimeValue<T> {
    time: number;
    value: T;
}

// Behavior types whose config holds a 2-entry {time, value} list, keyed by the
// property name under `config` that holds `{ list: TimeValue<T>[] }`.
const LIST_KEY_BY_BEHAVIOR_TYPE: Record<string, string> = {
    alpha: "alpha",
    scale: "scale",
    moveSpeed: "speed",
    movePath: "speed",
    color: "color",
};

// Flips the lowest bit of a hex color so it differs from another color by an
// imperceptible amount while remaining a distinct string.
function nudgeHexColor(hex: string): string {
    let n = parseInt(hex.replace("#", ""), 16);
    n = (n ^ 1) >>> 0;
    return "#" + n.toString(16).padStart(6, "0");
}

function nudgeInterpolationValue(value: number | string): number | string {
    return typeof value === "number" ? value + 1e-6 : nudgeHexColor(value);
}

// Keep the runtime-only config from producing a non-stepped PropertyList without a next node.
function sanitizeInterpolatedProperty(property: any): any {
    const list = property?.list;
    if (Array.isArray(list)) {
        if (property.isStepped) return property;
        if (list.length === 1) {
            return {
                ...property,
                list: [
                    list[0],
                    { ...list[0], time: 1, value: nudgeInterpolationValue(list[0].value) }
                ]
            };
        }
        if (list.length === 2 && list[0].value === list[1].value) {
            return {
                ...property,
                list: [
                    list[0],
                    { ...list[1], value: nudgeInterpolationValue(list[1].value) }
                ]
            };
        }
        return property;
    }

    if (property && "start" in property && "end" in property && property.start === property.end) {
        return { ...property, end: nudgeInterpolationValue(property.end) };
    }
    return property;
}

export function sanitizeParticleEmitterConfig(emitterConfig: EmitterConfigV3): EmitterConfigV3 {
    const behaviors = emitterConfig.behaviors.map((behavior) => {
        const key = LIST_KEY_BY_BEHAVIOR_TYPE[behavior.type];
        const property = key ? (behavior.config as any)[key] : undefined;
        if (!property) return behavior;
        const sanitizedProperty = sanitizeInterpolatedProperty(property);
        if (sanitizedProperty === property) return behavior;
        return {
            ...behavior,
            config: { ...behavior.config, [key]: sanitizedProperty }
        };
    });
    return { ...emitterConfig, behaviors } as EmitterConfigV3;
}


export type BehaviorEntryType = "rotationSpeed" | "rotationEase" | "moveAcceleration" | "alphaEase" | "alpha" | "scale" | "color" | "moveSpeed" | "acceleration" | "rotationStatic" | "spawnBurst" |
    "textureSingle" | "textureRandom" | "animatedSingle" | "animatedRandom" | "spawnShape" | "spawnPoint" | "movePath" | "blendMode";
/** RotationSpeed behavior */
export interface RotationSpeedBehavior extends BehaviorEntry {
    type: "rotationSpeed";
    config: {
        rotationSpeed: {
            list: TimeValue<number>[]; // rotation speed over particle lifetime (deg/sec)
        };
        minimumSpeedMultiplier?: number; // optional, scales the listed speeds randomly per particle
    };
}

/** RotationEase behavior */
export interface RotationEaseBehavior extends BehaviorEntry {
    type: "rotationEase";
    config: {
        rotation: {
            list: TimeValue<number>[]; // rotation over particle lifetime
        };
        ease?: SimpleEase; // optional easing function
    };
}

export interface MoveAccelerationBehavior extends BehaviorEntry {
    type: "moveAcceleration";
    config: {
        accel: {
            x: number;
            y: number;
        };
        minStart: number;
        maxStart: number;
        rotate: boolean;
    };
}

/** AlphaEase behavior */
interface AlphaEaseBehavior extends BehaviorEntry {
    type: "alphaEase";
    config: {
        alpha: {
            list: TimeValue<number>[]; // alpha values over particle lifetime
        };
        ease?: SimpleEase; // optional easing function
    };
}

/** Example easing function type */
type SimpleEase = (t: number) => number;

/** Alpha behavior */
export interface AlphaBehavior extends BehaviorEntry {
    type: "alpha";
    config: {
        alpha: {
            list: TimeValue<number>[];
        };
        // Inspector-only: which UI the property panel should show for this list —
        // "static" (fixed Start/End at time 0/1) or "list" (arbitrary steps). Ignored by the engine.
        editorMode?: "static" | "list";
    };
}

/** Scale behavior */
export interface ScaleBehavior extends BehaviorEntry {
    type: "scale";
    config: {
        scale: {
            list: TimeValue<number>[];
        };
        // Matches the real @pixi/particle-emitter ScaleBehavior config field name —
        // NOT "minimumScaleMultiplier", which the engine doesn't read at all.
        minMult: number;
        // Inspector-only, see AlphaBehavior.config.editorMode.
        editorMode?: "static" | "list";
    };
}

/** Color behavior */
export interface ColorBehavior extends BehaviorEntry {
    type: "color";
    config: {
        color: {
            list: TimeValue<string>[];
        };
        // Inspector-only, see AlphaBehavior.config.editorMode.
        editorMode?: "static" | "list";
    };
}

/** Move speed behavior */
export interface MoveSpeedBehavior extends BehaviorEntry {
    type: "moveSpeed";
    config: {
        speed: {
            list: TimeValue<number>[];
        };
        minMult: number;
    };
}

/** Acceleration behavior */
export interface AccelerationBehavior {
    type: "acceleration";
    config: {
        accel: {
            x: number;
            y: number;
        };
        minStart: number;
        maxStart: number;
    };
}

/** Rotation static behavior */
export interface RotationStaticBehavior extends BehaviorEntry {
    type: "rotationStatic";
    config: {
        min: number;
        max: number;
    };
}

/** Spawn burst behavior */
export interface SpawnBurstBehavior extends BehaviorEntry {
    type: "spawnBurst";
    config: {
        start: number;
        spacing: number;
        angle: {
            min: number;
            max: number;
        };
        radius: number;
        particlesPerWave: number;
    };
}

/** Spawn point behavior — spawns every particle from a single point (the emitter's own position) */
export interface SpawnPointBehavior extends BehaviorEntry {
    type: "spawnPoint";
    config: {};
}

/** Spawn shape behavior — spawns particles within a rectangle, or a circle/ring ("torus": innerRadius 0 = filled circle, >0 = ring) */
export interface SpawnShapeBehavior extends BehaviorEntry {
    type: "spawnShape";
    config: {
        type: "rect" | "torus";
        data: {
            x: number;
            y: number;
            w?: number;            // rect only
            h?: number;            // rect only
            radius?: number;       // torus only — outer/max radius
            innerRadius?: number;  // torus only — inner/min radius (0 = filled circle)
            affectRotation?: boolean; // torus only
        };
    };
}

/** Blend mode behavior — applies a PIXI.BLEND_MODES key (e.g. "normal", "add", "multiply") to every particle at spawn */
export interface BlendModeBehavior extends BehaviorEntry {
    type: "blendMode";
    config: {
        blendMode: string;
    };
}

/** Path movement behavior — moves particles along an algebraic expression in terms of "x", e.g. "sin(x/50) * 10" */
export interface MovePathBehavior extends BehaviorEntry {
    type: "movePath";
    config: {
        path: string;
        speed: {
            list: TimeValue<number>[];
        };
        minMult: number;
    };
}


interface TextureSingleBehaviorConfig extends BehaviorEntry {
    type: string;
    config: {
        texture: string | PIXI.Texture;
    };
}

interface TextureRandomBehaviorConfig extends BehaviorEntry {
    type: string;
    config: {
        textures: string[];
    };
}

interface AnimatedSingleBehaviorConfig extends BehaviorEntry {
    type: string;
    config: {
        anim: AnimatedConfig;
    };
}

interface AnimatedRandomBehaviorConfig extends BehaviorEntry {
    type: string;
    config: {
        anims: AnimatedConfig[];
    };
}

interface AnimatedConfig {
    textures: string[];
    loop: boolean;
    framerate: number;
}



export class ParticleController extends SpriteController {


    public emitterConfig: EmitterConfigV3;
    public loadData: ParticleData;
    public emitter: Emitter | undefined;
    private playing: boolean = false;
    private usedParticlesMap: Map<BehaviorEntryType, BehaviorEntry> = new Map();

    static emitterConfig: EmitterConfigV3 = {
        lifetime: { min: 1, max: 1 },
        frequency: 0.1,
        emitterLifetime: -1,
        maxParticles: 100,
        addAtBack: false,
        autoUpdate: true,
        behaviors: [
            {
                type: 'textureSingle',
                config: {
                    texture: '"./assets/btns/rotate.png"' // path or PIXI.Texture
                }
            }
        ],
        pos: {
            x: 0,
            y: 0
        }
    };

    public static getDefaultParticleConfig(): EmitterConfigV3 {
        return JSON.parse(JSON.stringify(ParticleController.emitterConfig));
    }

    public static containsParticle(lastEnt: PIXI.Container<PIXI.DisplayObject>): boolean {
        return lastEnt && lastEnt.children.some(child => AssetsMap.get(child as PIXI.Container) instanceof ParticleController);
    }

    constructor(loadData: ParticleData, textures: PIXI.Texture[], emitterConfig: EmitterConfigV3) {
        super(textures[0], loadData.name, loadData.jsonPath, "img");
        this.loadData = loadData;
        this.emitterConfig = emitterConfig;
        this.emitterConfig.autoUpdate = true; // Enable auto-update for the emitter
        this.view = new PIXI.Container();
        this.view.name = loadData.name;

        this.setTexture(textures, this.emitterConfig);



        try {


            // Then pass it to the emitter:

            this.play();


            this.setView(this.view);
        } catch (error) {
            console.error("Error creating ParticleController:", error);
            userAlert(error + "\nFailed to load particle effect. Please make sure you're using the new Pixi JSON format (with 'behaviors'). Legacy configs with 'alpha', 'scale', 'speed', etc. are no longer supported in the latest version of the particle system.");

            console.warn(
                "⚠️ Particle config may be in legacy format.\n" +
                "New versions of @pixi/particle-emitter require 'behaviors' instead of 'alpha', 'speed', etc.\n" +
                "Convert your old config or use pixi-particles@4 if you must keep the old format.\n\n" +
                "Docs: https://github.com/pixijs/particle-emitter#emitterconfig"
            );

        }

    }

    public static isParticle(target: PIXI.Container): boolean {
        return AssetsMap.get(target) instanceof ParticleController;
    }

    public replaceImage(filePath: string, texture: PIXI.Texture, type: SpriteType, force: boolean) {
        super.replaceImage(filePath, texture, type, force);
        this.loadData.pngPaths = [filePath]; // Update the loadData path
        this.setTexture([texture], this.emitterConfig);
        this.forceChange();
    }

    /**
     * Re-applies freshly-loaded PNG textures (e.g. after the source files were edited
     * externally) and rebuilds the emitter with them. Callers must have already
     * re-pointed PIXI's texture cache at these `textures` under the clean pngPaths
     * (see LoaderUtils.reloadAllImages) — @pixi/particle-emitter resolves texture
     * paths via PIXI.Texture.from(path) again on every play()/forceChange(), so the
     * cache itself is what needs to be fresh, not just this call's config values.
     */
    public reloadTexturesFromDisk(textures: PIXI.Texture[]): void {
        this.texture = textures[0];
        this.setTexture(textures, this.emitterConfig);
        this.forceChange();
    }

    public setTexture(textures: PIXI.Texture[], emitterConfig: EmitterConfigV3) {
        let found = false;
        let behaviors = emitterConfig.behaviors;


        let arr: string[] = [];
        for (let i = 0; i < textures.length; i++) {
            if (textures[i] instanceof PIXI.Texture) {
                arr.push(textures[i].textureCacheIds[0]);
            } else {
                console.warn("Texture is not a valid PIXI.Texture instance:", textures[i]);
            }
        }

        arr.sort((a, b) => a.localeCompare(b)); // Sort the texture names alphabetically

        for (var k in behaviors) {
            if (behaviors[k].type === "textureSingle") {
                found = true;
                let behaviorConfig = behaviors[k] as TextureSingleBehaviorConfig;
                behaviorConfig.config.texture = arr[0];
            }
            if (behaviors[k].type === "textureRandom") {
                found = true;
                let behaviorConfig = behaviors[k] as TextureRandomBehaviorConfig;
                behaviorConfig.config.textures = arr;
            }
            if (behaviors[k].type === "animatedSingle") {
                found = true;
                let behaviorConfig = behaviors[k] as AnimatedSingleBehaviorConfig;
                behaviorConfig.config.anim.textures = arr;
            }
            if (behaviors[k].type === "animatedRandom") {
                found = true;
                let behaviorConfig = behaviors[k] as AnimatedRandomBehaviorConfig;
                for (let i = 0; i < arr.length; i++) {
                    if (!behaviorConfig.config.anims[i]) {
                        behaviorConfig.config.anims[i] = { textures: arr, loop: true, framerate: 15 };//this is wrong...
                    }
                    behaviorConfig.config.anims[i].textures = arr;
                }
            }
        }

        if (!found) {
            // If no textureSingle behavior is found, add one
            emitterConfig.behaviors.unshift({
                type: "textureSingle",
                config: { texture: textures[0] }
            });
        }
    }

    public forceChange(): void {
        this.stop();
        this.play();
    }

    public createOrGetBehaviour(type: BehaviorEntryType): BehaviorEntry | null {

        if (this.usedParticlesMap.has(type)) {
            return this.usedParticlesMap.get(type)!;
        }
        if (type === "alpha") {
            return {
                type: "alpha", config: {
                    alpha: {
                        list: [
                            { time: 0, value: 1 },
                            { time: 1, value: 0.1 }
                        ]
                    }
                }
            };
        }

        if (type === "scale") {
            return {
                type: "scale",
                config: {
                    scale: {
                        list: [
                            { time: 0, value: 1 },
                            { time: 1, value: 0.1 }
                        ]
                    },
                    minMult: 0.5
                }
            };
        }
        if (type === "moveSpeed") {
            return {
                type: "moveSpeed",
                config: {
                    speed: {
                        list: [
                            { time: 0, value: 1 },
                            { time: 1, value: 1 }
                        ]
                    },
                    minMult: 1
                }
            };
        }
        if (type === "spawnBurst") {
            return {
                type: "spawnBurst",
                config: {
                    start: 0,
                    spacing: 0,
                    angle: {
                        min: 0,
                        max: 0
                    },
                    radius: 0,
                    particlesPerWave: 0
                }
            };
        }
        if (type === "moveAcceleration") {
            return {
                type: "moveAcceleration",
                config: {
                    accel: {
                        x: 0,
                        y: 2000
                    },
                    minStart: 600,
                    maxStart: 600,
                    rotate: true
                }
            };
        }
        if (type === "rotationStatic") {
            return {
                type: "rotationStatic",
                config: {
                    min: 0,
                    max: 0
                }

            };
        }
        if (type === "spawnPoint") {
            return {
                type: "spawnPoint",
                config: {}
            };
        }
        if (type === "spawnShape") {
            return {
                type: "spawnShape",
                config: {
                    type: "torus",
                    data: {
                        x: 0,
                        y: 0,
                        radius: 100,
                        innerRadius: 0,
                        affectRotation: false
                    }
                }
            };
        }
        if (type === "movePath") {
            return {
                type: "movePath",
                config: {
                    path: "sin(x/10) * 20",
                    speed: {
                        list: [
                            { time: 0, value: 100 },
                            { time: 1, value: 100 }
                        ]
                    },
                    minMult: 1
                }
            };
        }
        if (type === "color") {
            return {
                type: "color",
                config: {
                    color: {
                        list: [
                            { time: 0, value: "#ffffff" },
                            { time: 1, value: "#ffffff" }
                        ]
                    }
                }
            };
        }
        if (type === "blendMode") {
            return {
                type: "blendMode",
                config: {
                    blendMode: "normal"
                }
            };
        }
        return null;
    }

    public getExistingBehaviour(type: BehaviorEntryType): BehaviorEntry | undefined {
        return this.emitterConfig.behaviors.find(b => b.type === type);
    }

    public addBehaviour(type: BehaviorEntryType, behavior: BehaviorEntry) {
        if (this.getExistingBehaviour(type)) {
            console.warn(`Behavior of type ${type} already exists. Skipping addition.`);
            return;
        }
        this.emitterConfig.behaviors.push(behavior);
    }

    public removeBehavior(type: BehaviorEntryType) {
        const index = this.emitterConfig.behaviors.findIndex(b => b.type === type);
        if (index !== -1) {
            this.usedParticlesMap.set(type, this.emitterConfig.behaviors[index]);
            this.emitterConfig.behaviors.splice(index, 1);
        } else {
            console.warn(`Behavior of type ${type} not found. Cannot remove.`);
        }
    }

    protected onDoubleClick(e: any): void {
    }

    protected createSprite(texture: PIXI.Texture, name: string, filePath: string) { }

    public override isVisual(): boolean {
        return true; // SpriteController is always a visual
    }


    toggleEmitter() {
        if (this.playing) {
            this.stop();
        }
        else {
            this.play();
        }
    }

    play() {
        DebugUtils.log("behaviours", this.emitterConfig.behaviors);
        this.emitter = new Emitter(this.view!, sanitizeParticleEmitterConfig(this.emitterConfig));
        this.emitter!.emit = true;
        this.playing = true;
        let crosshair = this.view!.getChildByName("crosshair");
        if (crosshair) {
            this.view!.removeChild(crosshair);
        }
    }

    stop() {
        this.emitter!.emit = false;
        this.playing = false;

        let crosshair = this.view!.getChildByName("crosshair");
        if (crosshair) {
            this.view!.removeChild(crosshair);
        }
        let graphics = new PIXI.Graphics();
        graphics.beginFill(StyleUtils.DefaultColor, 0.01);
        graphics.drawRect(0, 0, 25, 25);
        graphics.endFill();
        graphics.name = "crosshair";
        graphics.eventMode = "static";
        this.view!.addChildAt(graphics, 0);
        this.emitter?.destroy();

    }




    public destroy(): void {
        // The emitter registers itself on PIXI.Ticker.shared via autoUpdate — if we don't
        // explicitly destroy it here, a deleted/replaced particle asset keeps simulating
        // forever on that shared ticker even though its view is detached from the stage.
        this.emitter?.destroy();
        this.emitter = undefined;
        this.playing = false;
        super.destroy();
    }

    public dragging() { }


}