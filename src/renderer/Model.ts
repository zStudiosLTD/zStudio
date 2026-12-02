import * as PIXI from 'pixi.js';
import { featuresFor } from "../shared/OpenSourceFeatures";
import { BaseController } from "./entities/BaseController";
import { Panel } from "./panels/Panel";
import { GlobalEventDispatcher } from './GlobalEventDispatcher';

import { MessageData } from '../electron/PostMessageTypes';
import { LicenseFeatures, ZStudioParams } from '../Interfaces';
import { DebugUtils } from "../DebugUtils";



type KeysPressed = {
    [key: string]: boolean;
};

type KeysMap = {
    [key: string]: string;
}



export interface CreditPack {
    id: string;
    credits: number;
    priceUsdCents: number;
    label: string;
}

export class Model {

    public static PANEL_SECTIONS = {
        filters:true,
        orientation:true,
        transform:true,
        pivot:true,
        mask:true,
        fonts:true,
        textAnchors:true,
        textColor:true,
        textSpacing:true,
        wordWrap:true,
        strokeSection:true,
        textDropShadow:true
    };
    scenePath: string | undefined;
    exportFormat: 'png' | 'webp' = 'png';
    hasValidation: boolean = false;
    imageGenerationInProgress: boolean = false;
    aiHierarchyInProgress: boolean = false;
    reskinInProgress: boolean = false;
    reskinDone: number = 0;
    reskinTotal: number = 0;
    /** Paths of images currently being replaced by a reskin job, used to lock their controllers. */
    reskinPaths: Set<string> = new Set();
    static animsEnabled: boolean = true;

    // ── OAuth / credits ─────────────────────────────────────────────
    loggedIn: boolean = false;
    creditBalance: number = 0;
    userEmail: string = "";
    insufficientCredits: boolean = false;
    creditPacks: CreditPack[] = [];
    /** Live prices from the server: credits per cloud image model, the transparent-background
     *  extra, and typical credits per AI Chat step. Null until loaded. */
    aiPrices: {
        images: Record<string, number>; transparentByModel?: Record<string, number>; transparentBackgroundCredits: number | null; chatStep: Record<string, number>;
        /** AI Chat model menu from the server (empty from older servers). */
        chatModels?: { value: string; label: string; provider: string }[]; chatDefaultModelId?: string | null;
    } | null = null;
    static helpData: any;
    static hotkeysContent: any;
    static proFeatures: Array<{ key?: keyof LicenseFeatures; invert?: boolean; icon: string; label: string; desc: string }> = [];
    serverConfig: ZStudioParams | null = null;
    /** User's local image models (ids prefixed "local:"), sent by the main process. */
    localImageModels: { id: string; name: string; family: string }[] = [];
    /** Live status of a running local generation, e.g. "Generating: step 3 of 8". */
    localImageProgress: string = "";
    // Open source: local features are on from the start, before (or without) sign-in.
    licenseFeatures: LicenseFeatures | null = featuresFor(false);
    multiSelectPivotResets: boolean = false;
    static targetFPS: number = 60;
    static fps: number = 0;
    view: HTMLCanvasElement | undefined;
    mouseX = 0;
    mouseY = 0;
    mouseDown = false;
    prevMouseDown = false;
    static overGUI: boolean = false;
    draggingGuide: boolean = false;
    static savingInProgress: boolean = false;
    private _unsavedChanges: boolean = false;

    public showAssetGuides: boolean = false;

    set unsavedChanges(value: boolean) {
        if (this._unsavedChanges == value) {
            return; //no change
        }
        this._unsavedChanges = value;
        const dataToSend: MessageData = { message: "unsaved_changes", payload: value };
        this.electron.fromBrowser(dataToSend);
    }
    static defaultFontStyle: any =
        {
            fontFamily: "Arial",
            fontSize: 16,
            fontWeight: '600',
            fill: '#E5E7EB',
            lineJoin: 'round',
            wordWrap: false,
            breakWords: false
        };

    public get doubleClickThreshold(): number {
        // Adjust threshold based on FPS: higher FPS = lower threshold, lower FPS = higher threshold
        // Base threshold is 300ms at 60 FPS
        const baseThreshold = 500;
        const baseFps = 60;
        const fps = Model.fps || baseFps;
        return Math.round(baseThreshold * (baseFps / fps));
    }

    stage: PIXI.Container | undefined;
    private _currentFrame: number = 0;
    currentLayer: number = 0;
    frameWidth: number = 15;
    frameHeight: number = 30;
    currentCopiedContainers: BaseController[] = [];

    assetsHolder: PIXI.Container | undefined;
    linesHolder: PIXI.Graphics | undefined;
    isZKeyPressed = false;


    panelsMap = new Map<PIXI.Container, Panel>();
    nameToPanelMap = new Map<string, Panel>();

    timelineLength: number = 300;
    timelineLengthMin: number = 100;
    timelineLengthMax: number = 799;

    static KEYS: KeysMap = {
        ROTATE: "z",
        MOVE_AXIS: "x",
        RESIZE: "c",
        LEFT: "ArrowLeft",
        RIGHT: "ArrowRight",
        UP: "ArrowUp",
        DOWN: "ArrowDown",
        DELETE: "Backspace",
        ENTER: "Enter",
        SHIFT: "Shift",
        F5: "F5",
        F6: "F6",
        THREE: "3",
        FOUR: "4",
        FIVE: "5",
        SIX: "6",
        COMMAND: "Meta",
        CONTROL: "Control",
        SPACE: " ",
        ESCAPE: "Escape"
    }

    static keysPressed: KeysPressed = {
        "z": false,
        "x": false,
        "c": false,
        "ArrowUp": false,
        "ArrowDown": false,
        "ArrowLeft": false,
        "ArrowRight": false,
        "Backspace": false,
        "Enter": false,
        "Shift": false,
        "F5": false,
        "F6": false,
        "Meta": false,
        "Control": false
    };


    draggingPanel: boolean = false;
    dragTargetPanel: PIXI.Container | null = null;
    //inputFocus: boolean = false;
    renderer: PIXI.IRenderer<PIXI.ICanvas> | undefined;

    focusMap: Map<string, boolean> = new Map<string, boolean>();
    systemFonts: string[] = [];
    version: any;
    electron: any;
    activeWindow: boolean = false;
    isReleaseVersion: boolean = false;
    timelineHeadMoving: boolean = false;
    minZoomScale: number = 0.1;
    maxZoomScale: number = 7;
    mouseOverPanel: Panel | null = null;

    public get currentFrame(): number {
        return this._currentFrame;
    }

    public set currentFrame(value: number) {
        this._currentFrame = value;
        GlobalEventDispatcher.getInstance().dispatchEvent("frameChange");

    }

    static setHotkeysContent(hotkeysContent: any) {
        this.hotkeysContent = hotkeysContent;
    }


    isInputFocused(key?: string): boolean {

        if (!key) {
            for (let [key, value] of this.focusMap) {
                if (value) {
                    return true;
                }
            }
            return false;
        }
        else {
            let focused = this.focusMap.get(key);
            return focused || false;
        }

    }

    setInputFocused(key: string, value: boolean) {
        //this.releaseInputFocus();
        this.focusMap.set(key, value);
    }

    releaseInputFocus() {
        this.focusMap.clear();
    }

    static panelChangeMade: boolean;

    static getLinkageCount() {
        //return random string of 4 characters, numbers and letters
        let randomString = Math.random().toString(36).substring(2, 6);
        return randomString;
    }

    static getInstanceCount() {
        //return random string of 4 characters, numbers and letters
        let randomString = Math.random().toString(36).substring(2, 6);
        return randomString;
    }

    private static instance: Model;

    private constructor() {
        //DebugUtils.log("Model instance created");
    }

    public static getInstance(): Model {
        if (!Model.instance) {
            Model.instance = new Model();
            (window as any).Model = Model.instance;
        }
        return Model.instance;
    }

    public static initialize() {
        if (!Model.instance) {
            Model.instance = new Model();
            (window as any).Model = Model.instance;
        }
    }

    static setHelpContent(data: any) {
        this.helpData = data;
        //DebugUtils.log("Help content set in Model", data);
    }

    static getHelpContent(): any {
        return this.helpData;
    }

    static getHotkeysContent(): any {
        return this.hotkeysContent;
    }

    static isProFeatureOwned(
        feature: { key?: keyof LicenseFeatures; invert?: boolean },
        licenseFeatures: LicenseFeatures | null
    ): boolean {
        if (!feature.key || !licenseFeatures) return false;
        const raw = !!licenseFeatures[feature.key];
        return feature.invert ? !raw : raw;
    }
}