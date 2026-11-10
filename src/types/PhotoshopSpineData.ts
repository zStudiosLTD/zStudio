/* =========================
   IK Constraints
========================= */

export interface IkConstraint {
    name: string;
    order?: number;

    bones: string[];
    target: string;

    mix?: number;
    softness?: number;

    bendPositive?: boolean;
    compress?: boolean;
    stretch?: boolean;

    uniform?: boolean;
}

/* =========================
   Transform Constraints
========================= */

export interface TransformConstraint {
    name: string;
    order?: number;

    bones: string[];
    target: string;

    rotateMix?: number;
    translateMix?: number;
    scaleMix?: number;
    shearMix?: number;

    offsetRotation?: number;
    offsetX?: number;
    offsetY?: number;
    offsetScaleX?: number;
    offsetScaleY?: number;
    offsetShearY?: number;

    relative?: boolean;
    local?: boolean;
}

/* =========================
   Path Constraints
========================= */

export interface PathConstraint {
    name: string;
    order?: number;

    bones: string[];
    target: string;

    positionMode?: 'fixed' | 'percent';
    spacingMode?: 'length' | 'fixed' | 'percent';
    rotateMode?: 'tangent' | 'chain' | 'chainScale';

    offsetRotation?: number;
    position?: number;
    spacing?: number;

    rotateMix?: number;
    translateMix?: number;
}


/** Root Spine JSON */
export interface PhotoshopSpineJson {
    skeleton: Skeleton;
    PhotoshopToSpine?: PhotoshopToSpineMeta;

    bones: Bone[];
    slots?: Slot[];

    skins: Skins;

    animations?: Animations;

    // Optional but very common
    events?: Record<string, SpineEvent>;
    constraints?: {
        ik?: IkConstraint[];
        transform?: TransformConstraint[];
        path?: PathConstraint[];
    };
}

/* =========================
   Skeleton
========================= */

export interface Skeleton {
    hash?: string;
    spine?: string;          // Spine editor version
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    fps?: number;

    images?: string;         // images directory
    audio?: string;
}

/* =========================
   Photoshop exporter meta
========================= */

export interface PhotoshopToSpineMeta {
    scale: number;
    padding: number;
    trim: boolean;
}

/* =========================
   Bones
========================= */

export interface Bone {
    name: string;
    parent?: string;
    width?: number;
    height?: number;
    length?: number;
    x?: number;
    y?: number;
    rotation?: number;
    scaleX?: number;
    scaleY?: number;
    shearX?: number;
    shearY?: number;
    transform?: 'normal' | 'onlyTranslation' | 'noRotationOrReflection' | 'noScale' | 'noScaleOrReflection';
}

/* =========================
   Slots
========================= */

export interface Slot {
    name: string;
    bone: string;

    color?: string;          // RGBA hex, e.g. "ffffffff"
    dark?: string;

    attachment?: string;
    blend?: 'normal' | 'additive' | 'multiply' | 'screen';
}

/* =========================
   Skins
========================= */

export interface Skins {
    [skinName: string]: Skin;
}

export interface Skin {
    [slotName: string]: {
        [attachmentName: string]: Attachment;
    };
}

/* =========================
   Attachments
========================= */

export interface Attachment {
    name?: string;
    path?: string;

    x?: number;
    y?: number;
    rotation?: number;

    width?: number;
    height?: number;

    scaleX?: number;
    scaleY?: number;

    color?: string;

    // mesh-specific (usually not from Photoshop exporter)
    type?: 'region' | 'mesh' | 'linkedmesh' | 'boundingbox' | 'path' | 'point' | 'clipping';
    vertices?: number[];
    uvs?: number[];
    triangles?: number[];
    hull?: number;
    edges?: number[];
}

/* =========================
   Animations
========================= */

export interface Animations {
    [animationName: string]: Animation;
}

export interface Animation {
    bones?: {
        [boneName: string]: BoneAnimation;
    };

    slots?: {
        [slotName: string]: SlotAnimation;
    };

    attachments?: {
        [slotName: string]: {
            [attachmentName: string]: AttachmentAnimation[];
        };
    };

    events?: SpineEventTimeline[];
    drawOrder?: DrawOrderTimeline[];
}

export interface BoneAnimation {
    translate?: TimelineVec2[];
    rotate?: TimelineNumber[];
    scale?: TimelineVec2[];
    shear?: TimelineVec2[];
}

export interface SlotAnimation {
    color?: TimelineColor[];
    attachment?: TimelineAttachment[];
}

/* =========================
   Timelines
========================= */

export interface TimelineBase {
    time: number;
    curve?: 'linear' | 'stepped' | number[];
}

export interface TimelineVec2 extends TimelineBase {
    x: number;
    y: number;
}

export interface TimelineNumber extends TimelineBase {
    value: number;
}

export interface TimelineColor extends TimelineBase {
    color: string;
}

export interface TimelineAttachment extends TimelineBase {
    name?: string;
}

export interface AttachmentAnimation {
    time: number;
}

/* =========================
   Draw order
========================= */

export interface DrawOrderTimeline {
    time: number;
    offsets?: {
        slot: string;
        offset: number;
    }[];
}

/* =========================
   Events
========================= */

export interface SpineEvent {
    int?: number;
    float?: number;
    string?: string;
    audio?: string;
    volume?: number;
    balance?: number;
}

export interface SpineEventTimeline {
    time: number;
    name: string;
    int?: number;
    float?: number;
    string?: string;
}
