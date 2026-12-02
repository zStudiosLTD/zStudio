import { SpriteType } from './renderer/entities/SpriteController';
import { TextInputObj } from './renderer/utils/StyleUtils';
import { EmitterConfigV3 } from '@pixi/particle-emitter/lib/EmitterConfig';
import { BitmapTextGradientData, FillType } from './renderer/entities/TextController';
import { PhotoshopSpineJson } from './types/PhotoshopSpineData';
import { AnchorConsts } from './renderer/utils/AnchorUtils';
import * as PIXI from 'pixi.js';


export interface ExportType {
    exportImages: boolean;
    exportAtlas: boolean;
    sameLocation: boolean;

}

export interface ResolutionData {
    x: number;
    y: number;
}

export interface OrientationData {
    x: number;
    y: number;
    rotation: number;
    scaleX: number;
    scaleY: number;
    alpha: number;
    pivotX: number;
    pivotY: number;
    visible: boolean;
    isAnchored: boolean;
    anchorType?: AnchorConsts;
    anchorPercentage?: { x: number, y: number };
    skewX?: number;
    skewY?: number;
}

export interface BaseAssetData {
    type: string,
    name: string,
    filters: any,
}

export interface InstanceAttributes {
    fitToScreen?: boolean;
}

export interface InstanceData extends BaseAssetData {

    template: boolean,
    instanceName: string,
    guide: boolean,
    editorOnly: boolean;
    portrait: OrientationData;
    landscape: OrientationData;
    attrs?: InstanceAttributes;
    playOnStart?: boolean;
    looping?: boolean;
    mask?: string;
    usedInCode?: boolean;

}

export interface AiImageInterface {
    prompt: string;
    /** Output size. Omitted: 1024x1024, or for image-from-image the source's shape. */
    width?: number;
    height?: number;
    transparentBackground: boolean;
    /** Leonardo model ID to use for generation. */
    modelId?: string;
    /** Absolute path to a source image for style-transfer (image-to-image). */
    sourceImagePath?: string;
    /** Multiple source image paths for multi-image inspiration (image-to-image). When set, overrides sourceImagePath. */
    sourceImagePaths?: string[];
    /** How strongly the source image structure is preserved (0–1, default 0.35). */
    initStrength?: number;
}

export interface SpinePlayOnStart {
    value: boolean;
    animation: string;
    loop: boolean;
}

export interface SpineData extends BaseAssetData {
    name: string,
    spineJson: string;
    spineAtlas: string;
    /** Legacy scenes may store the atlas path under this name. */
    atlasPath?: string;
    pngFiles: string[];
    animations: string[];
    skin?: string;
    skins: string[];
    playOnStart: SpinePlayOnStart;
    slotAttachments?: Array<{ slotName: string; assetName: string; assetData: BaseAssetData }>;
};

export interface PhotoshopSceneData extends BaseAssetData {
    portraitJson: PhotoshopSpineJson | null;
    landscapeJson: PhotoshopSpineJson | null;
    pngFiles: string[];
    portraitJsonPath: string;
    landscapeJsonPath: string;
}


export interface ParticleData extends BaseAssetData {
    jsonPath: string;
    pngPaths: string[];
    name: string;
    emitterConfig: EmitterConfigV3;
}

export interface SpriteData extends BaseAssetData {
    name: string,
    type: SpriteType,
    width: number;
    height: number;
    filePath: string;
    x: number;
    y: number;
    pivotX: number;
    pivotY: number;
}

export interface NineSliceData extends SpriteData {
    top: number;
    bottom: number;
    left: number;
    right: number;
    origWidth: number;
    origHeight: number;
    portrait: OrientationData;
    landscape: OrientationData;
}

export interface ZStudioParams {
    currencySymbols: string[]
}

/**
 * What the editor can do. zStudio is open source with no plans or tiers:
 * every local feature is always on. Cloud AI (chat and cloud image models)
 * needs a signed-in account and is paid for with credits.
 */
export interface LicenseFeatures {
    watermarkExport: boolean;
    aiGeneration: boolean;       // cloud AI chat + cloud image models (signed in, uses credits)
    copyBetweenScenes: boolean;
    photoshopImporter: boolean;
    spineImporter: boolean;
    mcpServer: boolean;
    validationSupport: boolean;
}


export interface TextInputData extends BaseAssetData {
    x: number;
    y: number;
    text: string;
    props: TextInputObj;
}

export interface BitmapFontLocked extends BaseAssetData {

    fntPath: string;
    pngPath: string;
    fontName: string;
    x?: number;
    y?: number;
    text?: string;
    align?: string;
    textAnchorX?: number;
    textAnchorY?: number;
    pivotX?: number;
    pivotY?: number;
    xOffsetDelta?: number;
    yOffsetDelta?: number;
    xAdvanceDelta?: number;
    lineHeightDelta?: number;
}


export interface TextData extends BaseAssetData {
    x: number;
    y: number;
    rotation: number;
    width: number;
    height: number;
    alpha: number;
    size: number | string;
    color?: PIXI.TextStyleFill;
    align: string;
    lineJoin: PIXI.TextStyleLineJoin;
    text: string;
    fontName: string | string[];
    lineHeight?: number;
    z: number;
    stroke?: string | number;
    strokeThickness?: number;
    wordWrap?: boolean;
    wordWrapWidth?: number;
    breakWords?: boolean;
    leading?: number;
    letterSpacing?: number;
    padding?: number | number[];
    textAnchorX: number;
    textAnchorY: number;
    pivotX: number;
    pivotY: number;
    fontWeight: string;
    uniqueFontName?: string;
    fillType: FillType;
    dropShadow?: boolean,
    dropShadowAngle?: number,
    dropShadowBlur?: number,
    dropShadowColor?: string | number,
    dropShadowDistance?: number,
    gradientData?: BitmapTextGradientData;
}
/*
dropShadow: boolean,
    dropShadowAlpha: number,
    dropShadowAngle: number,
    dropShadowBlur: number,
    dropShadowColor: string | number,
    dropShadowDistance: number,
    fillGradientType: PIXI.TEXT_GRADIENT,
    lineHeight: number,
    lineJoin: PIXI.TextStyleLineJoin,
    miterLimit: style.miterLimit,
    textBaseline: style.textBaseline,
    trim: style.trim,
    whiteSpace: style.whiteSpace,
*/

export interface AnimatedSpriteData extends BaseAssetData {
    type: "animatedSprite";
    framePaths: string[];
    fps: number;
    loop?: boolean;
    playOnStart?: boolean;
    x?: number;
    y?: number;
}

export interface TemplateData {
    type: string,
    name: string,
    children: BaseAssetData[],
}

export interface AnimTrackData {
    chilName?: string;
    parentTemplate?: string;
    x?: number;
    y?: number;
    alpha?: number;
    keyFrame?: boolean;
    currentFrame?: number;
    endFrame?: number;
    pivotX?: number;
    pivotY?: number;
    rotation?: number;
    scaleX?: number;
    scaleY?: number;
    skewX?: number;
    skewY?: number;
    easing?: string;
}

export interface SceneData {
    fps: number;
    resolution: ResolutionData;
    cuePoints: Record<string, Record<number, string>>;
    animTracks?: Record<string, AnimTrackData[]>;
    //tempalte name to child->parent
    ragDolls?: Record<string, Record<string, string | null>>;
    stage: TemplateData | undefined;
    templates: Record<string, TemplateData>;
    fonts: string[];
    atlas: boolean;
    scenePath?: string;
    stageColor?: number;
    exportFormat?: 'png' | 'webp';
    hasValidation?: boolean;
}

//structural node used by the scene validation mechanism: only instances flagged "used in code" appear here
export interface ValidationNode {
    id: string;
    type: string;
    children: ValidationNode[];
    // Union of animation/skin names found across any Spine descendants nested under this
    // node (up to, but not inside, a nested qualifying node of its own). Omitted when none.
    animations?: string[];
    skins?: string[];
}