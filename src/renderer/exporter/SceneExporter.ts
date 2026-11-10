import { DropShadowFilter } from "@pixi/filter-drop-shadow";
import * as PIXI from "pixi.js";
import { AssetHolderController, Orientation } from "../AssetHolderController";
import { BaseController } from "../../renderer/entities/BaseController";
import { ContainerController } from "../../renderer/entities/ContainerController";
import { SpriteController } from "../../renderer/entities/SpriteController";
import { EventDispatcher } from "../EventDispatcher";
import { AnimatedSpriteData, AnimTrackData, BaseAssetData, BitmapFontLocked, ExportType, InstanceData, NineSliceData, ParticleData, SceneData, SpineData, SpriteData, TemplateData, TextData, TextInputData } from "../../Interfaces";
import { AnimatedSpriteController } from "../entities/AnimatedSpriteController";
import { Model } from "../Model";
import { AssetProps, TimeLineAsset } from "../TimelineAsset";
import { ControllerObj, TemplatesManager } from "../utils/TemplatesManager";
import { UIUtils } from "../utils/UIUtils";
import { ExtraFontData, FontUtils } from "./FontUtils";
import { RectanglePacker } from "./RectanglePacker";
import { TextureData } from "./TextureData";
import { AnchorConsts } from "../../renderer/utils/AnchorUtils";
import { DebugUtils } from "../../DebugUtils";
import { SpineController } from "../../renderer/entities/SpineController";
import { ParticleController } from "../../renderer/entities/ParticleController";
import * as PIXISpine3 from "@pixi-spine/runtime-3.8";
import * as PIXISpine4 from "@pixi-spine/all-4.0";
import * as PIXISpine3Base from "@pixi-spine/base";
import TextInput from "../../renderer/components/text-input";
import { TextController } from "../entities/TextController";
import { AssetsMap } from "../utils/AssetsMap";
import { OrientationUtils } from "../utils/OrientationUtils";
import { MathUtils } from "../../renderer/utils/MathUtils";
import { StyleUtils } from "../../renderer/utils/StyleUtils";
import { BoneController } from "../entities/BoneController";
import { BonesMap } from "../utils/BonesMap";

//this.getImage and this.tryToPush take a really long time to execute!!! exports that do not create an atlas should be quick

export interface FontData {
  textureDataArray: TextureData[];
  uniqueFontName: string;
  charsAdvance: number[];
  textFormat: PIXI.TextStyle;
  letterSpacing: number;
  filters: PIXI.Filter[] | null;
  embeddedChars: string;
  lineHeight: number;
  id: string;
  extraData: ExtraFontData;

}

export interface ExporterResult {
  rects: Record<string, Partial<RectPackData>>
  hierarchy_json?: string;
  font_xmls: { xml: string; name: string }[];
  exportScene: ExportType;
  scenePath?: string;
  convertedImages?: Record<string, string>; // original filePath -> WebP data URL
}

export class RectPackData {

  imagesData: TextureData[] = [];
  taMC: PIXI.Container | null = new PIXI.Container();
  TAbitmapData: PIXI.RenderTexture | null = null;

  taPlacements: string = "";
  previewImgBase64?: string;
  ta_base64?: string;
  ta_json?: string;
  type: string = "default";

}

export class SceneExporter extends EventDispatcher {
  brk: string = "\n";
  rectPackData: Map<string, RectPackData> = new Map<string, RectPackData>();
  createAtlas: boolean = false;;
  view: PIXI.Container | null = null;


  //public let placementsXML:string = "";
  viewHeirarchyObj: SceneData | undefined;
  visitedTracks: any = {};

  private static mPacker: RectanglePacker | null = null; //RectanglePacker;
  fontsDataMap: Map<string, FontData> = new Map<string, FontData>();
  uniqueFontsMap: Map<string, FontData> = new Map<string, FontData>();
  textureDataArray: TextureData[] = [];

  convertToWebP: boolean = false;
  private response: ExporterResult = {
    rects: {},
    font_xmls: [],
    exportScene: { exportAtlas: false, exportImages: false, sameLocation: false }
  };
  private callback: (result: ExporterResult) => void = () => { };

  public async init(
    _view: PIXI.Container,
    exportObj: ExportType,
    callback: (result: ExporterResult) => void
  ) {
    this.createAtlas = exportObj.exportAtlas;
    this.rectPackData.set("default", new RectPackData());
    this.response.exportScene = exportObj;
    this.callback = callback;
    this.view = _view;
    let model = Model.getInstance();
    this.convertToWebP = model.exportFormat === 'webp';
    let resolution = AssetHolderController.getInstance().getResolution().clone();
    this.viewHeirarchyObj = {
      resolution: resolution,
      animTracks: {},
      stage: { children: [], type: "Container", name: "stage" },
      templates: {},
      fonts: [],
      fps: Model.targetFPS,
      cuePoints: {},
      atlas: this.createAtlas,
      stageColor: StyleUtils.StageColor,
      exportFormat: model.exportFormat,
      hasValidation: model.hasValidation
    };

    let resX = Math.max(this.viewHeirarchyObj.resolution.x, this.viewHeirarchyObj.resolution.y);
    let resY = Math.min(this.viewHeirarchyObj.resolution.x, this.viewHeirarchyObj.resolution.y);
    this.viewHeirarchyObj.resolution.x = resX;
    this.viewHeirarchyObj.resolution.y = resY;

    this.getAllCuePoints();

    //DebugUtils.log("parse");
    this.parse(this.view, this.viewHeirarchyObj.stage!);

    for (let [key, rectPackData] of this.rectPackData) {
      if (key !== "default") {
        const base64 = await this.createFontTA(rectPackData);
        await this.createFontsFile(key, rectPackData);
        this.response.rects[key] = { type: "bitmapFont" };
        if (base64) {
          this.response.rects[key]!.ta_base64 = base64!;
          //this.response.rects[key]!.ta_json = rectPackData!.taPlacements;
        }
      }
    }
    const defaultRectPackData = this.rectPackData.get("default");
    if (this.createAtlas) {
      //DebugUtils.log("createTA");

      const base64 = await this.createTA();
      this.response.rects["default"] = {};
      if (base64) {
        this.response.rects["default"]!.ta_base64 = base64!;
        this.response.rects["default"]!.ta_json = defaultRectPackData!.taPlacements;

      }
    }
    this.response!.hierarchy_json = JSON.stringify(
      this.viewHeirarchyObj,
      null,
      2
    );

    if (exportObj.exportImages) {
      if(this.convertToWebP){
          this.response.convertedImages = await this.collectAndConvertToWebP();
      }
      else
      {
        if (SceneExporter.watermarkEnabled()) {
          this.response.convertedImages = await this.collectAndConvertToPNGWithWatermark();
        }
      }
    } 

    callback(this.response);
  }

  /**
   * Single source of truth for whether exports get watermarked. Off in every
   * case except when the server-provided license explicitly sets
   * `watermarkExport: true`. In particular, a null/absent license (login failed,
   * offline with no cache, community with the flag unset) means NO watermark —
   * never fail closed here. Mirrors the main process's MainWatermark.shouldWatermark().
   */
  private static watermarkEnabled(): boolean {
    return Model.getInstance().licenseFeatures?.watermarkExport === true;
  }

  private async collectAndConvertToWebP(): Promise<Record<string, string>> {
    const result: Record<string, string> = {};
    const templates = this.viewHeirarchyObj?.templates ?? {};
    const filePaths = new Set<string>();

    const collectFromChildren = (children: BaseAssetData[]) => {
      for (const child of children) {
        if ((child.type === 'img' || child.type === '9slice') && (child as SpriteData).filePath) {
          filePaths.add((child as SpriteData).filePath);
        }
        if (child.type === 'animatedSprite') {
          for (const fp of (child as AnimatedSpriteData).framePaths ?? []) {
            if (fp) filePaths.add(fp);
          }
        }
        if ((child as any).children) {
          collectFromChildren((child as any).children);
        }
      }
    };

    for (const templateName in templates) {
      collectFromChildren(templates[templateName].children);
    }
    if (this.viewHeirarchyObj?.stage?.children) {
      collectFromChildren(this.viewHeirarchyObj.stage.children);
    }

    for (const fp of filePaths) {
      try {
        const useWatermark = SceneExporter.watermarkEnabled();
        const webpDataUrl = useWatermark
          ? await UIUtils.convertFileToWebPWithWatermark(fp)
          : await UIUtils.convertFileToWebP(fp);
        result[fp] = webpDataUrl;
      } catch (e) {
        console.warn('WebP conversion failed for', fp, e);
      }
    }
    return result;
  }

  private async collectAndConvertToPNGWithWatermark(): Promise<Record<string, string>> {
    const result: Record<string, string> = {};
    const templates = this.viewHeirarchyObj?.templates ?? {};
    const filePaths = new Set<string>();

    const collectFromChildren = (children: BaseAssetData[]) => {
      for (const child of children) {
        if ((child.type === 'img' || child.type === '9slice') && (child as SpriteData).filePath) {
          filePaths.add((child as SpriteData).filePath);
        }
        if (child.type === 'animatedSprite') {
          for (const fp of (child as AnimatedSpriteData).framePaths ?? []) {
            if (fp) filePaths.add(fp);
          }
        }
        if ((child as any).children) {
          collectFromChildren((child as any).children);
        }
      }
    };

    for (const templateName in templates) {
      collectFromChildren(templates[templateName].children);
    }
    if (this.viewHeirarchyObj?.stage?.children) {
      collectFromChildren(this.viewHeirarchyObj.stage.children);
    }

    for (const fp of filePaths) {
      try {
        result[fp] = await UIUtils.convertFileToPNGWithWatermark(fp);
      } catch (e) {
        console.warn('PNG watermark failed for', fp, e);
      }
    }
    return result;
  }

  private getAllCuePoints(): void {
    let allControllers: Map<string, ControllerObj> = TemplatesManager.get();
    for (let [templateName, controllerObj] of allControllers) {
      let cuePoints: Map<number, string> | undefined = controllerObj.cuePoints;
      if (cuePoints && cuePoints.size > 0) {
        this.viewHeirarchyObj!.cuePoints[templateName] = {};
        for (let [frame, cuePoint] of cuePoints) {
          this.viewHeirarchyObj!.cuePoints[templateName][frame] = cuePoint;
        }

      }
    }
  }

  private async createFontsFile(fontId: string, rectPackData: RectPackData = this.rectPackData.get("default")!): Promise<void> {
    var count: number = 0;
    if (this.textureDataArray.length > 0) {
      var fontsXML: XMLDocument = document.implementation.createDocument(
        "",
        "",
        null
      );
      var font: FontData | undefined = this.fontsDataMap.get(fontId);
      let fontName: string = fontId + ".fnt";
      if (!this.response.font_xmls.find(f => f.name === fontName)) {
        FontUtils.getFontXMLNode(
          fontId,
          font!,
          font!.textureDataArray,
          fontId + ".png",
          fontsXML,
          rectPackData!.taMC!.width,
          rectPackData!.taMC!.height
        );



        let xmlString = new XMLSerializer().serializeToString(fontsXML);
        xmlString = xmlString.replace(
          /xmlns="http:\/\/www\.w3\.org\/1999\/xhtml"/,
          ""
        );
        xmlString = xmlString.replace("<font >", "<font>");
        //DebugUtils.log("font xml", xmlString);
        this.response.font_xmls.push({ xml: xmlString, name: fontName });
        // saving the .fnt file.
        this.viewHeirarchyObj!.fonts.push(fontId);
        //saveFile(fontsXML.toXMLString(), fontId+".fnt");
        count++;


      }
    }
  }

  private async createFontTA(rectPackData: RectPackData = this.rectPackData.get("default")!): Promise<string | void> {
    if (rectPackData!.taMC) {
      rectPackData!.taPlacements = '{"frames":{';
      await this.displayFontImages(rectPackData);
      rectPackData!.taPlacements +=
        '},"meta":{"image": "ta.png","format": "RGBA8888","size": {"w":' +
        rectPackData!.taMC!.width +
        ',"h":' +
        rectPackData!.taMC!.height +
        '},"scale": "1"}}';

      let chosenArrLen: number = rectPackData!.imagesData.length;
      if (chosenArrLen > 0) {
        rectPackData!.TAbitmapData = PIXI.RenderTexture.create({
          width: rectPackData!.taMC!.width,
          height: rectPackData!.taMC!.height,
        });
        let model = Model.getInstance();
        let renderTexure: PIXI.RenderTexture = rectPackData!.TAbitmapData;
        // Step 2: Render the container to the RenderTexture
        if (model.renderer) {
          model.renderer.render(rectPackData!.taMC!, { renderTexture: renderTexure });
        } else {
          console.error("Renderer is undefined");
        }

        const base64 = await UIUtils.getBase64FromTexture(rectPackData!.TAbitmapData!);
        return base64;
        // Step 3: Convert the RenderTexture to a PNG image
      }
    }
  }

  private async createTA(rectPackData: RectPackData = this.rectPackData.get("default")!): Promise<string | void> {
    if (rectPackData!.taMC) {
      rectPackData!.taPlacements = '{"frames":{';
      await this.displayImages();
      const taImageName = this.convertToWebP ? 'ta.webp' : 'ta.png';
      rectPackData!.taPlacements +=
        '},"meta":{"image": "' + taImageName + '","format": "RGBA8888","size": {"w":' +
        rectPackData!.taMC!.width +
        ',"h":' +
        rectPackData!.taMC!.height +
        '},"scale": "1"}}';

      let chosenArrLen: number = rectPackData!.imagesData.length;
      if (chosenArrLen > 0) {
        rectPackData!.TAbitmapData = PIXI.RenderTexture.create({
          width: rectPackData!.taMC!.width,
          height: rectPackData!.taMC!.height,
        });
        let model = Model.getInstance();
        let renderTexure: PIXI.RenderTexture = rectPackData!.TAbitmapData;
        // Step 2: Render the container to the RenderTexture
        if (model.renderer) {
          model.renderer.render(rectPackData!.taMC!, { renderTexture: renderTexure });

          // Watermark overlay only when the license explicitly enables it; default off.
          if (SceneExporter.watermarkEnabled()) {
            const atW = rectPackData!.taMC!.width;
            const atH = rectPackData!.taMC!.height;
            const wmCanvas = document.createElement('canvas');
            wmCanvas.width = atW;
            wmCanvas.height = atH;
            UIUtils.drawTiledTextWatermark(wmCanvas.getContext('2d')!, atW, atH);
            const wmTexture = PIXI.Texture.from(wmCanvas);
            const wmSprite = new PIXI.Sprite(wmTexture);
            wmSprite.width = atW;
            wmSprite.height = atH;
            const wmContainer = new PIXI.Container();
            wmContainer.addChild(wmSprite);
            model.renderer.render(wmContainer, { renderTexture: renderTexure, clear: false });
            wmContainer.destroy(true);
            wmTexture.destroy(true);
          }
        } else {
          console.error("Renderer is undefined");
        }

        const imageFormat = this.convertToWebP ? 'image/webp' : 'image/png';
        const base64 = await UIUtils.getBase64FromTexture(rectPackData!.TAbitmapData!, imageFormat);
        return base64;
        // Step 3: Convert the RenderTexture to a PNG image

      }

    }
  }


  public static constructTextureAtlas(imagesData: TextureData[], width: number, height: number): void {
    if (this.mPacker === null) {
      //mPacker = new RectanglePacker(dimentionsW, dimentionsH, padding);
      this.mPacker = new RectanglePacker(width, height);
    } else {
      this.mPacker.reset(width, height);
    }
    let success: boolean = false;
    while (!success) {
      success = this.mPacker.insertRects(imagesData, "", 1);
      if (!success) {
        if (width < height) {
          width *= 2;
        }
        else {
          height *= 2;
        }
        this.mPacker.reset(width, height);
      }
    }
  }

  private async displayImages(): Promise<void> {
    const rectPackData = this.rectPackData.get("default");
    let chosenArrLen: number = rectPackData!.imagesData.length;
    let curr = 0;
    if (chosenArrLen === 0) {
      DebugUtils.log("No images to display");
      return;
    }
    let name: string;
    let index: number;
    let rect: PIXI.Rectangle;

    SceneExporter.constructTextureAtlas(rectPackData!.imagesData, 1024, 1024);

    for (index = 0; index < rectPackData!.imagesData.length; index++) {
      let imgData: TextureData = rectPackData!.imagesData[index];
      let bmp: PIXI.Sprite | null = imgData.img;
      name = imgData.parentLikage;
      if (imgData.textureRect) {
        rect = imgData.textureRect;
      } else {
        console.error("Texture rect is null for image data:", imgData);
        continue;
      }

      if (rectPackData!.taMC && bmp) {
        bmp.y = rect.y;
        bmp.x = rect.x;
        rectPackData!.taMC!.addChild(bmp);

        let comma: string = ",";
        if (index === chosenArrLen - 1) {
          comma = "";
        }

        rectPackData!.taPlacements +=
          '"' +
          name +
          '":{"frame":{"x":' +
          bmp.x +
          ',"y":' +
          bmp.y +
          ',"w":' +
          bmp.width +
          ',"h":' +
          bmp.height +
          "}," +
          this.brk;
        //taPlacements += '"rotated": false,' + brk;
        //taPlacements += '"trimmed": true,' + brk;
        //taPlacements += '"spriteSourceSize": {"x":0,"y":0,"w":' + bmp.width + ',"h":' + bmp.height + '}' + brk;
        rectPackData!.taPlacements +=
          '"sourceSize": {"w":' +
          bmp.width +
          ',"h":' +
          bmp.height +
          "}" +
          this.brk;
        rectPackData!.taPlacements += "}" + comma + "" + this.brk;
      } else {
        console.error("taMC is null");
      }

      curr++;
      DebugUtils.log("curr", curr);
      if (curr === chosenArrLen) {
        //resolve();
        return;
      }
    }
  }

  private async displayFontImages(rectPackData: RectPackData): Promise<void> {
    let chosenArrLen: number = rectPackData!.imagesData.length;
    let curr = 0;
    if (chosenArrLen === 0) {
      DebugUtils.log("No images to display");
      return;
    }
    let name: string;
    let index: number;
    let rect: PIXI.Rectangle;

    SceneExporter.constructTextureAtlas(rectPackData!.imagesData, 1024, 1024);

    for (index = 0; index < rectPackData!.imagesData.length; index++) {
      let imgData: TextureData = rectPackData!.imagesData[index];
      let bmp: PIXI.Sprite | null = imgData.img;
      name = imgData.parentLikage;
      if (imgData.textureRect) {
        rect = imgData.textureRect;
      } else {
        console.error("Texture rect is null for image data:", imgData);
        continue;
      }

      await this.setFontTextureRect(rect, name);
      if (rectPackData!.taMC && bmp) {
        bmp.y = rect.y;
        bmp.x = rect.x;
        rectPackData!.taMC!.addChild(bmp);

        let comma: string = ",";
        if (index === chosenArrLen - 1) {
          comma = "";
        }

        rectPackData!.taPlacements +=
          '"' +
          name +
          '":{"frame":{"x":' +
          bmp.x +
          ',"y":' +
          bmp.y +
          ',"w":' +
          bmp.width +
          ',"h":' +
          bmp.height +
          "}," +
          this.brk;
        //taPlacements += '"rotated": false,' + brk;
        //taPlacements += '"trimmed": true,' + brk;
        //taPlacements += '"spriteSourceSize": {"x":0,"y":0,"w":' + bmp.width + ',"h":' + bmp.height + '}' + brk;
        rectPackData!.taPlacements +=
          '"sourceSize": {"w":' +
          bmp.width +
          ',"h":' +
          bmp.height +
          "}" +
          this.brk;
        rectPackData.taPlacements += "}" + comma + "" + this.brk;
      } else {
        console.error("taMC is null");
      }

      curr++;
      DebugUtils.log("curr", curr);
      if (curr === chosenArrLen) {
        //resolve();
        return;
      }
    }
  }


  private async setFontTextureRect(
    rect: PIXI.Rectangle,
    name: string
  ): Promise<void> {
    return new Promise((resolve) => {
      let font: FontData | undefined;
      if (this.textureDataArray.length > 0) {
        this.fontsDataMap.forEach((value, fontId) => {
          font = this.fontsDataMap.get(fontId);
          if (font) {
            for (let i = 0; i < font!.textureDataArray.length; i++) {
              let extraData: ExtraFontData | null =
                font!.textureDataArray[i]!.extraData;
              if (extraData!.linkage === name) {
                font.textureDataArray[i].textureRect = new PIXI.Rectangle(
                  rect.x,
                  rect.y,
                  rect.width,
                  rect.height
                );
                resolve();
                return;
              }
            }
          }
        });
      } else {
        resolve();
      }
    });

  }

  private pupulateRagDollData(mcController: ContainerController): void {
    let ragDollDataMap:Record<string, string | null> = {};
    let children = mcController.getView()!.children;
    for (let i: number = 0; i < children.length; i++) {
      let child: PIXI.DisplayObject = children[i];
      let boneController: BoneController = BonesMap.get(child as PIXI.Container) as BoneController;
      if (boneController) {
        let boneName: string = child.name!;
        let parentBoneName: string | null = null;
          let parentController: BoneController | null = boneController.getParentBone();
          if (parentController) {
            parentBoneName = parentController.getView()!.name!;
          }
        ragDollDataMap[boneName] = parentBoneName;
      }
    }
    if(Object.keys(ragDollDataMap).length > 0)
    {
      if (!this.viewHeirarchyObj!.ragDolls) {
        this.viewHeirarchyObj!.ragDolls = {};
      }
      if(!this.viewHeirarchyObj!.ragDolls[mcController.templateName])
      {
          this.viewHeirarchyObj!.ragDolls[mcController.templateName] = {};
      }
      Object.assign(this.viewHeirarchyObj!.ragDolls[mcController.templateName], ragDollDataMap);
    }
  }

  private parse(mc: PIXI.Container, parentObj: TemplateData): void {
    //spacer:string
    let mcController: ContainerController = AssetsMap.get(
      mc
    ) as ContainerController;
    
    if ( mcController.type === "animation") {
    //  let len: number = TemplatesManager.getTotalChildrenAnimsLength(
    //  mcController.templateName
    //);
      //if orientation has not been improved yet, we need to get the anim track for both orientations
      //OrientationUtils.copyOrientationPropsRecrsive(mcController);
      this.pupulateRagDollData(mcController);

      this.getAnimTrack(mcController);

    }

    for (let i: number = 0; i < mc.children.length; i++) {
      let child: PIXI.DisplayObject = mc.getChildAt(i);

      if (child instanceof PIXI.Graphics && child.name === "crosshair") {
        // Skip graphics for now
        continue;
      }
      let childBaseController: BaseController = AssetsMap.get(child as PIXI.Container) as BaseController;

      //"inputField" | "textField";
      let type: string = ""; //container, sprite, graphic
      if (childBaseController instanceof TextController) {
        type = childBaseController.type;
      }
      else if (childBaseController instanceof ParticleController) {
        type = "particle";
      }
      else if (SpineController.isSpine(child)) {//this needs to come before sprite
        type = "spine";
      }
      else if (childBaseController instanceof SpriteController) {//this needs to come before image
        type = childBaseController.type;
      }
      else if (childBaseController instanceof AnimatedSpriteController) {
        type = "animatedSprite";
      }
      else {
        type = "container";
      }
      if (type === "particle") {
        let child: PIXI.Container = mc.getChildAt(i) as PIXI.Container;
        let particleController: ParticleController = AssetsMap.get(child) as ParticleController;
        let name: string | undefined = particleController.loadData.name;
        let jsonPath: string | undefined = particleController.loadData.jsonPath;
        let pngPaths: string[] | undefined = particleController.loadData.pngPaths;
        //look for "?t=" in name and remove it and everything after it
        if (name && name.indexOf("?t=") != -1) {
          name = name.substring(0, name.indexOf("?t="));
        }
        if (jsonPath && jsonPath.indexOf("?t=") != -1) {
          jsonPath = jsonPath.substring(0, jsonPath.indexOf("?t="));
        }

        let obj: ParticleData = {
          type: "particle",
          name: name!,
          jsonPath: jsonPath!,
          pngPaths: pngPaths!,
          emitterConfig: particleController.emitterConfig,//we need to change the data itself, overwrite it
          filters: this.grabFilters(child),
        };
        this.addObj(parentObj, obj);
      }
      if (type === "animatedSprite") {
        const asc = childBaseController as AnimatedSpriteController;
        const animData: AnimatedSpriteData = {
          type: "animatedSprite",
          name: (child as PIXI.Container).name || "anim",
          framePaths: [...asc.framePaths],
          fps: asc.fps,
          x: child.x,
          y: child.y,
          filters: this.grabFilters(child as PIXI.Container),
        };
        this.addObj(parentObj, animData);
      }
      if (type === "container") {
        let child: PIXI.Container = mc.getChildAt(i) as PIXI.Container;
        if (
          !child.name ||
          child.name === "crosshair" ||
          child.name === "btmLinesHolder" ||
          child.name === "onionSkinGhosts"
        ) {
          continue;
        }

        let x = child.x;
        let y = child.y;
        let rotation: number = child.rotation;
        let scaleX: number = child.scale.x;
        let scaleY: number = child.scale.y;
        let alpha: number = child.alpha;
        let pivotX: number = child.pivot.x;
        let pivotY: number = child.pivot.y;
        let skewX: number = child.skew ? child.skew.x : 0;
        let skewY: number = child.skew ? child.skew.y : 0;

        //if this is an animation we need to get transfom from the first frame of the anim track
        
        let isInAnimTrack: boolean = false;
        if(childBaseController && childBaseController.parentIsAnimationItem !== undefined && childBaseController.parentIsAnimationItem()) {
          isInAnimTrack = true;
        }
      
        if (isInAnimTrack) {
          let ts: TimeLineAsset = TemplatesManager.getChildTimeline(
          mcController.templateName,
          child.name!
        )!;
          let frame: AssetProps | undefined = ts.getFrame(0);
          if (frame) {
            x = Math.floor(frame.x);
            y = Math.floor(frame.y);
            rotation = frame.rotation;
            scaleX = frame.scaleX;
            scaleY = frame.scaleY;
            alpha = frame.alpha;
            pivotX = frame.pivotX;
            pivotY = frame.pivotY;
            skewX = frame.skewX;
            skewY = frame.skewY;

          }
        }

        let CLSName: string = "";
        let template: boolean = true;
        let childController: ContainerController = AssetsMap.get(child) as ContainerController;
        if (!childController) {
          continue;
        }

        if (childController) {
          CLSName = childController.templateName;
          template = childController.isTemplate;
        }

        let nodeName: string | null = child.name; //everything is the same constructor!!
        if (nodeName === null) {
          nodeName = CLSName;
        }

        if (CLSName != "_Container2") {
          nodeName = CLSName;
        }
        //DebugUtils.log("CLSName ", CLSName);

        if (childController.type === "btn") {
          let portraitProps = OrientationUtils.getOrientationProps(childController, Orientation.PORTRAIT);
          let landscapeProps = OrientationUtils.getOrientationProps(childController, Orientation.LANDSCAPE);
          portraitProps.x = Math.floor(portraitProps.x);
          portraitProps.y = Math.floor(portraitProps.y);
          portraitProps.rotation = MathUtils.fixNumber(portraitProps.rotation);
          portraitProps.scaleX = MathUtils.fixNumber(portraitProps.scaleX);
          portraitProps.scaleY = MathUtils.fixNumber(portraitProps.scaleY);
          landscapeProps.x = MathUtils.fixNumber(landscapeProps.x);
          landscapeProps.y = MathUtils.fixNumber(landscapeProps.y);
          landscapeProps.rotation = MathUtils.fixNumber(landscapeProps.rotation);
          landscapeProps.scaleX = MathUtils.fixNumber(landscapeProps.scaleX);
          landscapeProps.scaleY = MathUtils.fixNumber(landscapeProps.scaleY);
          
          if(isInAnimTrack)
          {
            landscapeProps = {x: x, y: y, rotation: rotation, scaleX: scaleX, scaleY: scaleY, pivotX: pivotX, pivotY: pivotY, alpha: alpha, isAnchored: false, anchorType: AnchorConsts.NONE, anchorPercentage: {x: 0, y: 0}, visible: child.visible, skewX: skewX, skewY: skewY };
            portraitProps = {x: x, y: y, rotation: rotation, scaleX: scaleX, scaleY: scaleY, pivotX: pivotX, pivotY: pivotY, alpha: alpha, isAnchored: false, anchorType: AnchorConsts.NONE, anchorPercentage: {x: 0, y: 0}, visible: child.visible, skewX: skewX, skewY: skewY };
          }

          let maskName:string | string | undefined = undefined;
          if(child.mask)
          {
            maskName = (child.mask as PIXI.Container).name!;
          }


          //child.name.indexOf("BTN")
          let obj: InstanceData = {
            portrait: portraitProps,
            landscape: landscapeProps,
            type: childController.type,
            name: nodeName,
            guide: childController.guide,
            template: template,
            instanceName: child.name,
            editorOnly: childController.editorOnly,
            filters: this.grabFilters(child),
            playOnStart: childController.getPlayOnStartValue(),
            looping: childController.getLoopingValue() || undefined,
            mask: maskName,
            usedInCode: childController.getUsedInCode()
          };

          const _ascBtn = AnimatedSpriteController.getFromContainer(child);
          if (_ascBtn) {
            obj.playOnStart = _ascBtn.playOnStart;
            obj.looping = _ascBtn.loop;
          }

          if (!obj.portrait.isAnchored) {
            delete obj.portrait.anchorType;
            delete obj.portrait.anchorPercentage;
          }
          if (!obj.landscape.isAnchored) {
            delete obj.landscape.anchorType;
            delete obj.landscape.anchorPercentage;
          }

          if (obj.editorOnly) {
            obj.guide = true;//if something is editor only, it is by definition also a guide, since guide is not rendered on stage
          }

          let proceed = true;
          if (this.createAtlas && obj.editorOnly) {
            proceed = false;
          }

          if (!proceed) {
            continue;
          }
          this.addObj(parentObj, obj);


          if (template) {
            if (!this.viewHeirarchyObj!.templates[nodeName]) {

              let tmp: TemplateData = {
                type: childController.type,
                name: nodeName,
                children: [],
              }
              this.addTemplate(tmp);
              this.parse(child, tmp);
            }
          } else {
            if (!this.viewHeirarchyObj!.templates[obj.instanceName]) {
              let tmp: TemplateData = {
                type: childController.type,
                name: obj.instanceName,
                children: [],
              }
              this.addTemplate(tmp);
              this.parse(child, tmp);
            }
          }
        } else {
          //if Container
          let obj: TemplateData = {
            children: [],
            type: childController.type,
            name: nodeName,
          };


          let _alpha: number = 0;
          if ((child as any).prevAlpha != undefined) {
            _alpha = (child as any).prevAlpha;
          } else {
            _alpha = alpha;
          }

          let portraitProps = OrientationUtils.getOrientationProps(childController, Orientation.PORTRAIT);
          let landscapeProps = OrientationUtils.getOrientationProps(childController, Orientation.LANDSCAPE);
          portraitProps.x = Math.floor(portraitProps.x);
          portraitProps.y = Math.floor(portraitProps.y);
          portraitProps.rotation = MathUtils.fixNumber(portraitProps.rotation);
          portraitProps.scaleX = MathUtils.fixNumber(portraitProps.scaleX);
          portraitProps.scaleY = MathUtils.fixNumber(portraitProps.scaleY);
          landscapeProps.x = Math.floor(landscapeProps.x);
          landscapeProps.y = Math.floor(landscapeProps.y);
          landscapeProps.rotation = MathUtils.fixNumber(landscapeProps.rotation);
          landscapeProps.scaleX = MathUtils.fixNumber(landscapeProps.scaleX);
          landscapeProps.scaleY = MathUtils.fixNumber(landscapeProps.scaleY);

          if(isInAnimTrack)
          {
            landscapeProps = {x: x, y: y, rotation: rotation, scaleX: scaleX, scaleY: scaleY, pivotX: pivotX, pivotY: pivotY, alpha: alpha, isAnchored: false, anchorType: AnchorConsts.NONE, anchorPercentage: {x: 0, y: 0}, visible: child.visible, skewX: skewX, skewY: skewY };
            portraitProps = {x: x, y: y, rotation: rotation, scaleX: scaleX, scaleY: scaleY, pivotX: pivotX, pivotY: pivotY, alpha: alpha, isAnchored: false, anchorType: AnchorConsts.NONE, anchorPercentage: {x: 0, y: 0}, visible: child.visible, skewX: skewX, skewY: skewY };
          }

          let maskName:string | string | undefined = undefined;
          if(child.mask)
          {
            maskName = (child.mask as PIXI.Container).name!;
          }

          let childObj: InstanceData = {
            type: childController.type,
            editorOnly: childController.editorOnly,
            name: nodeName,
            template: template,
            guide: childController.guide,
            instanceName: child.name,
            filters: this.grabFilters(child),
            portrait: portraitProps,
            landscape: landscapeProps,
            playOnStart: childController.getPlayOnStartValue(),
            looping: childController.getLoopingValue() || undefined,
            mask:maskName,
            usedInCode: childController.getUsedInCode()
          };

          const _asc = AnimatedSpriteController.getFromContainer(child);
          if (_asc) {
            childObj.playOnStart = _asc.playOnStart;
            childObj.looping = _asc.loop;
          }

          if (childController.type === "fullScreen") {
            childObj.attrs = {
              fitToScreen: true
            };
          }

          if (!childObj.portrait.isAnchored) {
            delete childObj.portrait.anchorType;
            delete childObj.portrait.anchorPercentage;
          }
          if (!childObj.landscape.isAnchored) {
            delete childObj.landscape.anchorType;
            delete childObj.landscape.anchorPercentage;
          }

          if (childObj.editorOnly) {
            childObj.guide = true;//if something is editor only, it is by definition also a guide, since guide is not rendered on stage
          }

          let proceed = true;
          if (this.createAtlas && childObj.editorOnly) {
            proceed = false;
          }

          if (!proceed) {
            continue;
          }


          //check if this child has aniamtions in scene

          this.addObj(parentObj, childObj);
          let a = this.viewHeirarchyObj!.templates[nodeName];

          if (!a) {
            this.addTemplate(obj);
            this.parse(child, obj);
          }
        }
      }
      if (type === "spine") {
        let spine = mc.getChildAt(i) as PIXISpine3.Spine | PIXISpine4.Spine;
        let orig_sc: SpineController = AssetsMap.get(spine) as SpineController;
        let name: string | undefined = orig_sc.name;
        let json: string | undefined = orig_sc.spineData!.spineJson;
        let spineAtlas: string | undefined = orig_sc.spineData!.spineAtlas;
        let pngFiles: string[] = orig_sc.spineData!.pngFiles;
        if (json && json.indexOf("?t=") != -1) {
          json = json.substring(0, json.indexOf("?t="));
        }
        if (spineAtlas && spineAtlas.indexOf("?t=") != -1) {
          spineAtlas = spineAtlas.substring(0, spineAtlas.indexOf("?t="));
        }
        //look for "?t=" in name and remove it and everything after it
        if (name && name.indexOf("?t=") != -1) {
          name = name.substring(0, name.indexOf("?t="));
        }

        let obj: SpineData = {
          type: "spine",
          name: name!,
          spineJson: json!,
          spineAtlas: spineAtlas!,
          pngFiles: pngFiles!,
          filters: null,
          animations: orig_sc.getAnimations(),
          skin: orig_sc.spineData?.skin,
          skins: orig_sc.getSkinNames(),
          playOnStart: orig_sc.getPlayOnStartData()
        };

        // ── Slot attachments ─────────────────────────────────────────────────
        const slotAttachments: Array<{ slotName: string; assetName: string; assetData: BaseAssetData }> = [];
        for (const slotName of orig_sc.getSlotNames()) {
          const slotContainer = orig_sc.getSlotContainerByName(slotName);
          if (!slotContainer || slotContainer.children.length === 0) continue;
          for (const slotChild of Array.from(slotContainer.children)) {
            const slotChildAsset = slotChild as PIXI.Container;
            const slotChildController = AssetsMap.get(slotChildAsset) as BaseController;
            if (!slotChildController || !slotChildAsset.name) continue;
            const childName = slotChildAsset.name;
            let assetData: BaseAssetData | null = null;

            if (slotChildController instanceof ContainerController) {
              // Container/animation — register template + recurse exactly as main pipeline does
              const cc = slotChildController as ContainerController;
              const templateName = cc.templateName;
              const portraitProps = OrientationUtils.getOrientationProps(cc, Orientation.PORTRAIT);
              const landscapeProps = OrientationUtils.getOrientationProps(cc, Orientation.LANDSCAPE);
              portraitProps.x = Math.floor(portraitProps.x);
              portraitProps.y = Math.floor(portraitProps.y);
              landscapeProps.x = Math.floor(landscapeProps.x);
              landscapeProps.y = Math.floor(landscapeProps.y);

              let maskName:string | string | undefined = undefined;
              if(slotChildAsset.mask)
              {
                maskName = (slotChildAsset.mask as PIXI.Container).name!;
              }
              const instanceData: InstanceData = {
                type: cc.type,
                editorOnly: cc.editorOnly,
                name: templateName,
                template: cc.isTemplate,
                guide: cc.guide,
                instanceName: childName,
                portrait: portraitProps,
                landscape: landscapeProps,
                filters: this.grabFilters(slotChildAsset),
                playOnStart: cc.getPlayOnStartValue(),
                looping: cc.getLoopingValue() || undefined,
                mask:maskName,
                usedInCode: cc.getUsedInCode()
              };
              

              assetData = instanceData;
              if (!this.viewHeirarchyObj!.templates[templateName]) {
                const tmp: TemplateData = { type: cc.type, name: templateName, children: [] };
                this.addTemplate(tmp);
                // Also wire up anim tracks if this is an animation container
                //const len = TemplatesManager.getTotalChildrenAnimsLength(cc.templateName);
                if (cc.type === 'animation') {
                  //OrientationUtils.copyOrientationPropsRecrsive(cc);
                  this.pupulateRagDollData(cc);
                  this.getAnimTrack(cc);
                }
                this.parse(slotChildAsset, tmp);
              }
            } else if (slotChildController instanceof SpineController) {
              // Nested spine-in-slot
              const sc2 = slotChildController as SpineController;
              let nestedJson = sc2.spineData!.spineJson;
              let nestedAtlas = sc2.spineData!.spineAtlas;
              if (nestedJson?.indexOf('?t=') !== -1) nestedJson = nestedJson!.substring(0, nestedJson!.indexOf('?t='));
              if (nestedAtlas?.indexOf('?t=') !== -1) nestedAtlas = nestedAtlas!.substring(0, nestedAtlas!.indexOf('?t='));
              assetData = {
                type: 'spine',
                name: childName,
                spineJson: nestedJson!,
                spineAtlas: nestedAtlas!,
                pngFiles: sc2.spineData!.pngFiles,
                filters: null,
                animations: sc2.getAnimations(),
                skin: sc2.spineData?.skin,
                skins: sc2.getSkinNames(),
                playOnStart: sc2.getPlayOnStartData(),
              } as SpineData;
            } else if (slotChildController instanceof ParticleController) {
              // Particle-in-slot
              const pc = slotChildController as ParticleController;
              let pJsonPath = pc.loadData.jsonPath;
              if (pJsonPath?.indexOf('?t=') !== -1) pJsonPath = pJsonPath!.substring(0, pJsonPath!.indexOf('?t='));
              assetData = {
                type: 'particle',
                name: pc.loadData.name!,
                jsonPath: pJsonPath!,
                pngPaths: pc.loadData.pngPaths!,
                emitterConfig: pc.emitterConfig,
                filters: this.grabFilters(slotChildAsset),
              } as ParticleData;
            } else if (slotChildController instanceof SpriteController) {
              // Sprite/image-in-slot
              const sc3 = slotChildController as SpriteController;
              assetData = {
                type: sc3.type,
                name: childName,
                width: slotChildAsset.width,
                height: slotChildAsset.height,
                x: slotChildAsset.x,
                y: slotChildAsset.y,
                pivotX: slotChildAsset.pivot.x,
                pivotY: slotChildAsset.pivot.y,
                filePath: sc3.filePath!,
                filters: this.grabFilters(slotChildAsset),
              } as SpriteData;
            }

            if (assetData) {
              slotAttachments.push({ slotName, assetName: childName, assetData });
            }
          }
        }
        if (slotAttachments.length > 0) {
          obj.slotAttachments = slotAttachments;
        }

        this.addObj(parentObj, obj);
      }
      if (type === "img") {
        let shp: PIXI.Sprite = mc.getChildAt(i) as PIXI.Sprite;
        let parentController: ContainerController =
          AssetsMap.get(mc) as ContainerController;

        let parentTempName: string | null = parentController.templateName;
        let filePath: string | undefined = "";
        let sc: BaseController = AssetsMap.get(shp)!;
        if (sc) {
          let spC: SpriteController = sc as SpriteController;
          filePath = spC.filePath;
        }


        let obj: SpriteData = {
          type: "img",
          name: parentTempName + "_IMG",
          width: shp.width,
          height: shp.height,
          x: shp.x,
          y: shp.y,
          pivotX: shp.pivot.x,
          pivotY: shp.pivot.y,
          filePath: filePath!,//without file path we will not be able to reload the file!!!
          filters: this.grabFilters(shp)
        };



        if (parentTempName && this.createAtlas) {
          let element: PIXI.Sprite = this.getImage(shp.texture, shp.x, shp.y, shp.alpha, shp.width, shp.height);
          let alternative: any = this.tryToPush(element, parentTempName);
          if (alternative != null) {
            obj.name = alternative.name + "_IMG";
          }
        }

        this.addObj(parentObj, obj);
      }
      if (type === "9slice") {
        let shp: PIXI.NineSlicePlane = mc.getChildAt(i) as PIXI.NineSlicePlane;
        let parentController: ContainerController =
          AssetsMap.get(mc) as ContainerController;

        let parentTempName: string | null = parentController.templateName;
        let filePath: string | undefined = "";
        let sc: BaseController = AssetsMap.get(shp)!;
        if (sc) {
          let spC: SpriteController = sc as SpriteController;
          filePath = spC.filePath;
        }
        let origTexture = PIXI.Texture.from(filePath!);

        let portraitProps = OrientationUtils.getOrientationProps(sc, Orientation.PORTRAIT);
        let landscapeProps = OrientationUtils.getOrientationProps(sc, Orientation.LANDSCAPE);
        const originalWidth = shp.texture.orig.width;
        const originalHeight = shp.texture.orig.height;

        let obj: NineSliceData = {
          type: "9slice",
          name: parentTempName + "_9S",
          width: shp.width,
          height: shp.height,
          pivotX: shp.pivot.x,
          pivotY: shp.pivot.y,
          origWidth: originalWidth,
          origHeight: originalHeight,
          x: shp.x,
          y: shp.y,
          filePath: filePath!,//without file path we will not be able to reload the file!!!
          filters: this.grabFilters(shp),
          left: shp.leftWidth,
          right: shp.rightWidth,
          top: shp.topHeight,
          bottom: shp.bottomHeight,
          portrait: portraitProps,
          landscape: landscapeProps
        };

        if (parentTempName) {
          //i need the base texture, not the sliced one


          let element: PIXI.Sprite = this.getImage(origTexture, shp.x, shp.y, shp.alpha, origTexture.width, origTexture.height);
          let alternative: any = this.tryToPush(element, parentTempName);
          if (alternative != null) {
            obj.name = alternative.name + "_IMG";
          }
        }

        this.addObj(parentObj, obj);
      }
      if (type === "inputField") {
        let tf: TextInput = mc.getChildAt(i) as TextInput;
        let textController: TextController = AssetsMap.get(tf) as TextController;

        let obj: TextInputData = {
          text: tf.text,
          type: "inputField",
          name: tf.name as string,
          x: tf.x,
          y: tf.y,
          props: textController.getInputObj()!,
          filters: this.grabFilters(tf),
        };



        this.addObj(parentObj, obj);
      }
      if (type === "textField") {
        var tf: PIXI.Text = mc.getChildAt(i) as PIXI.Text;

        let obj: TextData = this.getTextObject(tf, i, undefined, "textField");

        this.addObj(parentObj, obj);
      }
      if (type === "bitmapText") {
        var tf: PIXI.Text = mc.getChildAt(i) as PIXI.Text;

        var font: FontData | undefined = this.createFont(tf, mc);
        var textureDataArray = font!.textureDataArray;
        for (var j: number = 0; j < textureDataArray.length; j++) {
          var bd: PIXI.Sprite | null = textureDataArray[j].img;
          var uniqueName: string = font!.uniqueFontName + j;

          if (!textureDataArray[j].extraData) {
            textureDataArray[j].extraData = new ExtraFontData();
          }
          textureDataArray[j].extraData!.linkage = uniqueName;
          if (!this.rectPackData.get(font!.uniqueFontName)) {
            this.rectPackData.set(font!.uniqueFontName, new RectPackData());
          }
          this.tryToPush(bd, uniqueName, this.rectPackData.get(font!.uniqueFontName));
        }

        let obj: TextData = this.getTextObject(tf, i, font, "bitmapText");

        this.addObj(parentObj, obj);
      }
      if (type === "bitmapFontLocked") {
        let tf: PIXI.BitmapText = mc.getChildAt(i) as PIXI.BitmapText;
        let textController: TextController = AssetsMap.get(tf) as TextController;
        let obj: BitmapFontLocked = textController.getBitmapFontLockedObject()!;
        this.viewHeirarchyObj!.fonts.push(obj.fontName);
        this.addObj(parentObj, obj);
      }
    }
  }

  getTextObject(tf: PIXI.Text, i: number, font: FontData | undefined, type: string): TextData {
    let textController: TextController = AssetsMap.get(tf) as TextController;
    let obj: TextData = {
      text: tf.text,
      type: type,
      name: tf.name as string,
      x: tf.x,
      y: tf.y,
      rotation: tf.rotation,
      width: tf.width,
      height: tf.height,
      alpha: tf.alpha,
      size: tf.style.fontSize,
      align: tf.style.align,
      fontName: tf.style.fontFamily,
      z: i,
      stroke: tf.style.stroke,
      strokeThickness: tf.style.strokeThickness,
      wordWrap: tf.style.wordWrap,
      wordWrapWidth: tf.style.wordWrapWidth,
      breakWords: tf.style.breakWords,
      leading: tf.style.leading,
      letterSpacing: tf.style.letterSpacing,
      padding: tf.style.padding,
      textAnchorX: tf.anchor.x,
      textAnchorY: tf.anchor.y,
      lineHeight: tf.style.lineHeight,
      pivotX: tf.pivot.x,
      pivotY: tf.pivot.y,
      lineJoin: tf.style.lineJoin || "round",
      fontWeight: tf.style.fontWeight,
      uniqueFontName: font?.uniqueFontName,
      dropShadow: tf.style.dropShadow,
      dropShadowAngle: tf.style.dropShadowAngle,
      dropShadowBlur: tf.style.dropShadowBlur,
      dropShadowColor: tf.style.dropShadowColor,
      dropShadowDistance: tf.style.dropShadowDistance,
      fillType: textController.getCurrentFillType(),
      filters: this.grabFilters(tf)
    };

    if (textController.getCurrentFillType() === "gradient") {
      obj.gradientData = textController.getGradientData()!;
    }
    else {
      obj.color = tf.style.fill;
    }
    return obj;
  }

  grabFilters(tf: PIXI.Container): any {

    let filters: any = {};

    if (tf!.filters) {
      tf!.filters.forEach((filter) => {
        if (filter instanceof PIXI.BlurFilter) {
          let blurObj: any = {
            type: "blur",
            blur: filter.blur,
          };
          filters.blur = blurObj;
          //DebugUtils.log("Container has a Blur Filter");
        } else if (filter instanceof PIXI.ColorMatrixFilter) {
          let colorMatrixObj: any = {
            type: "colorMatrix",
            matrix: filter.matrix,
          };
          filters.colorMatrix = colorMatrixObj;
          //DebugUtils.log("Container has a ColorMatrix Filter");
        } else if (filter instanceof DropShadowFilter) {
          let dropShadowObj: any = {
            type: "dropShadow",
            color: filter.color,
            alpha: filter.alpha,
            blur: filter.blur,
            distance: filter.distance,
            rotation: filter.rotation,
            resolution: filter.resolution,
          };
          filters.dropShadow = dropShadowObj;
          //DebugUtils.log("Container has a Drop Shadow Filter");
        }
      });

      //obj.filters = tf!.filters;
    }
    return filters;

  }

  protected createFont(
    tf: PIXI.Text,
    textItem: PIXI.Container,
    fontId: string = ""
  ): FontData | undefined {
    DebugUtils.log("createFont", textItem, fontId);
    var uniqueFontName: string;
    if (tf) {
      var text: string = tf.text;
      var scaleX: number = textItem.scale.x;
      var scaleY: number = textItem.scale.y;
      var textItemX: number = textItem.x;
      var textItemY: number = textItem.y;
      var rot: number = textItem.rotation;
      var tfX: number = tf.x;
      var tfY: number = tf.y;

      tf.x = 0;
      tf.y = 0;
      textItem.x = 0;
      textItem.y = 0;
      textItem.rotation = 0;
      textItem.scale.x = 1;
      textItem.scale.y = 1;
      let effects = null;
      if (tf.filters) {
        effects = [];
        for (let i = 0; i < tf.filters.length; i++) {
          effects.push(tf.filters[i]);
        }
      }
      tf.filters = null;
      tf.updateText(true);

      var spaces: RegExp = / /gi; // match "spaces" in a string
      var format: PIXI.TextStyle = tf.style;
      let fillColor: string = format.fill.toString();
      fillColor = fillColor.replace("#", "");
      // This is a unique font name based on the font, color and size, to make sure that we add each font to the texture only once.
      uniqueFontName =
        format.fontFamily +
        "_" +
        fillColor +
        "_" +
        parseInt(format.fontSize.toString());
      uniqueFontName = uniqueFontName.replace(spaces, "");

      if (!this.fontsDataMap.get(uniqueFontName)) {
        DebugUtils.log("uniqueFontName " + uniqueFontName + " is null");
        var textureData: TextureData;
        var embeddedChars: string = FontUtils.getEmbeddedChars(
          tf.text.replace(spaces, "")
        );

        var font: FontData | undefined;

        // If the font hasn't been created yet, we will create it and add it to the map.
        if (!this.uniqueFontsMap.get(uniqueFontName)) {
          DebugUtils.log(uniqueFontName + " not yet created");
          font = FontUtils.createFont(
            textItem,
            tf,
            embeddedChars,
            "",
            uniqueFontName
          );
          //remove special chars from uniqueFontName
          uniqueFontName = uniqueFontName.replace(/[^a-zA-Z0-9_]/g, "");
          font!.uniqueFontName = uniqueFontName;
          this.uniqueFontsMap.set(uniqueFontName, font!);
          let model = Model.getInstance();
          font!.textureDataArray = [];
          font!.charsAdvance = [];
          var char: string;
          var bmpObject: PIXI.Sprite;

          // going over all the embedded characters and creating a textureData for them
          for (var i: number = 0; i < embeddedChars.length; ++i) {
            char = embeddedChars.charAt(i);

            tf.text = char;
            tf.updateText(true); // Force an update to ensure correct bounds

            let bounds = tf.getLocalBounds();
            const renderTexture = PIXI.RenderTexture.create({
              width: Math.ceil(bounds.width),
              height: Math.ceil(bounds.height),
            });

            // Adjust tf position to account for negative bounds
            const originalX = tf.x;
            const originalY = tf.y;
            tf.x -= bounds.x;
            tf.y -= bounds.y;

            model.renderer!.render(tf, { renderTexture });

            // Restore tf position
            tf.x = originalX;
            tf.y = originalY;

            bmpObject = new PIXI.Sprite(renderTexture);

            // Get the true typographic advance width using TextMetrics with a clean
            // style (no stroke, no shadow, no padding) so that drop shadows and borders
            // do not inflate the xadvance stored in the .fnt file.
            const cleanStyle = new PIXI.TextStyle({
              fontFamily: tf.style.fontFamily,
              fontSize: tf.style.fontSize,
              fontWeight: tf.style.fontWeight,
              fontStyle: tf.style.fontStyle,
              fontVariant: tf.style.fontVariant,
              letterSpacing: 0,
              padding: 0,
            });
            const charMetrics = PIXI.TextMetrics.measureText(char === " " ? " " : char, cleanStyle);
            const cleanWidth = charMetrics.maxLineWidth || charMetrics.width;
            const cleanHeight = charMetrics.lineHeight;

            if (bmpObject) {
              textureData = new TextureData(bmpObject, uniqueFontName);
              textureData.extraData = new ExtraFontData();
              textureData.extraData.realWidth = cleanWidth;
              textureData.extraData.realHeight = cleanHeight;
              //this is what goes in the fnt file
              font!.textureDataArray.push(textureData);
              this.textureDataArray.push(textureData);

              var xadvance: number = textureData.extraData.realWidth;
              font!.charsAdvance.push(xadvance);
            }
          }
        } else {
          // This means that we already created this font, take the CFont object from the map, for re-use.
          DebugUtils.log(uniqueFontName + " already exists ");
          font = this.uniqueFontsMap.get(uniqueFontName);
        }

        this.fontsDataMap.set(uniqueFontName, font!);
      } else {
        font = this.fontsDataMap.get(uniqueFontName);
        DebugUtils.log("uniqueFontName " + uniqueFontName + " already exists");
      }

      textItem.x = textItemX;
      textItem.y = textItemY;
      textItem.rotation = rot;
      textItem.scale.x = scaleX;
      textItem.scale.y = scaleY;
      tf.text = text;
      tf.filters = effects;
      tf.x = tfX;
      tf.y = tfY;
    } else {
      DebugUtils.log("no textfield found");
    }
    //DebugUtils.log("font", font);
    return font;
  }

  private addTemplate(obj: TemplateData): void {
    this.viewHeirarchyObj!.templates[obj.name] = obj;
  }

  private addObj(parentObj: TemplateData, obj: BaseAssetData): void {
    if (parentObj.children === undefined) {
      parentObj.children = [];
    }
    parentObj.children.push(obj);
  }

  private getAnimTrack(controller: ContainerController): void {
    let layers = this.viewHeirarchyObj!.animTracks;
    let lastPlacements: { [key: string]: any } = {};
    let mc: PIXI.Container = controller.getView()!;

    for (let i: number = 0; i < mc.children.length; i++) {
      let child: PIXI.DisplayObject = mc.children[i];
      if (child instanceof PIXI.Graphics || child instanceof PIXI.Sprite) {
        continue;
      }
      let c1: PIXI.Container = child as PIXI.Container;
      let sc: ContainerController | null = AssetsMap.get(
        c1!
      ) as ContainerController;
      var trackName: string = child.name + "_" + controller.templateName;
      if (sc && !this.visitedTracks[trackName]) {
        let ts: TimeLineAsset = TemplatesManager.getChildTimeline(
          controller.templateName,
          sc.getView()!.name!
        )!;
        if (ts) {
          let len: number = TemplatesManager.getChildAnimationLength(
            controller.templateName,
            sc.getView()!.name!
          );

          for (let frame: number = 0; frame <= len; frame++) {
            //need to replace this with interpolation later!

            let props: AssetProps | undefined = ts.getPrevKeyFrame(frame);
            if (props) {
              let isKeyFrame: boolean = ts.getFrame(frame) != undefined;
              let pivotX: number = props.pivotX;
              let pivotY: number = props.pivotY;
              let rotation: number = props.rotation;
              let scaleX: number = props.scaleX;
              let scaleY: number = props.scaleY;
              let currX: number = props.x;
              let currY: number = props.y;
              let _alpha: number = props.alpha;
              let endFrame = props.endFrame;
              let nextProps: AssetProps | undefined = ts.getNextKeyFrame(
                frame
              );

              let interpolate = true;
              if (!nextProps) {
                interpolate = false;
              }
              if (nextProps && nextProps.startFrame === props.startFrame) {
                interpolate = false;
              }
              if (isKeyFrame) {
                interpolate = false;
              }

              let skewX: number = props.skewX;
              let skewY: number = props.skewY;
              if (interpolate && nextProps && props.easing != "none") {
                endFrame = nextProps.startFrame;
                UIUtils.interpolate(child as PIXI.Container, props.startFrame, endFrame, frame, props, nextProps, props.easing);

                pivotX = child.pivot.x;
                pivotY = child.pivot.y;
                rotation = child.rotation;
                scaleX = child.scale.x;
                scaleY = child.scale.y;
                currX = child.x;
                currY = child.y;
                _alpha = child.alpha;
                skewY = child.rotation + child.skew.y;  // recover Flash skewY from PIXI
                skewX = child.rotation - child.skew.x;  // recover Flash skewX from PIXI
              }

              //////

              let firstTime: boolean = false;
              let o: AnimTrackData = {};

              if (!layers![trackName]) {
                layers![trackName] = [];
              }

              if (lastPlacements[trackName] === undefined) {
                firstTime = true;
                lastPlacements[trackName] = {
                  x: currX,
                  y: currY,
                  alpha: _alpha,
                  pivotX: pivotX,
                  pivotY: pivotY,
                  rotation: rotation,
                  scaleX: scaleX,
                  scaleY: scaleY,
                  skewX: skewX,
                  skewY: skewY
                };
                layers![trackName].push(
                  {
                    chilName: child.name ?? undefined,
                    parentTemplate: controller.templateName,
                    x: currX,
                    y: currY,
                    alpha: _alpha,
                    keyFrame: true,
                    currentFrame: props.startFrame,
                    endFrame: props.endFrame,
                    pivotX: pivotX,
                    pivotY: pivotY,
                    rotation: rotation,
                    scaleX: scaleX,
                    scaleY: scaleY,
                    skewX: skewX,
                    skewY: skewY,
                    easing: props.easing
                  });
              } else {


                //position
                if (lastPlacements[trackName].x != currX) {
                  o.x = currX;
                  lastPlacements[trackName].x = currX;
                }
                if (lastPlacements[trackName].y != currY) {
                  o.y = currY;
                  lastPlacements[trackName].y = currY;
                }
                if (lastPlacements[trackName].alpha != _alpha) {
                  o.alpha = _alpha;
                  lastPlacements[trackName].alpha = _alpha;
                }
                if (lastPlacements[trackName].pivotX != pivotX) {
                  o.pivotX = pivotX;
                  lastPlacements[trackName].pivotX = pivotX;
                }
                if (lastPlacements[trackName].pivotY != pivotY) {
                  o.pivotY = pivotY;
                  lastPlacements[trackName].pivotY = pivotY;
                }
                if (lastPlacements[trackName].rotation != rotation) {
                  o.rotation = rotation;
                  lastPlacements[trackName].rotation = rotation;
                }
                if (lastPlacements[trackName].scaleX != scaleX) {
                  o.scaleX = scaleX;
                  lastPlacements[trackName].scaleX = scaleX;
                }
                if (lastPlacements[trackName].scaleY != scaleY) {
                  o.scaleY = scaleY;
                  lastPlacements[trackName].scaleY = scaleY;
                }
                if (lastPlacements[trackName].skewX != skewX) {
                  o.skewX = skewX;
                  lastPlacements[trackName].skewX = skewX;
                }
                if (lastPlacements[trackName].skewY != skewY) {
                  o.skewY = skewY;
                  lastPlacements[trackName].skewY = skewY;
                }

                if (isKeyFrame) {
                  o.keyFrame = true;
                  o.currentFrame = props.startFrame;
                  o.endFrame = props.endFrame;
                  o.easing = props.easing;
                }
                layers![trackName].push(o);

                DebugUtils.log(trackName, layers![trackName].length);
              }

              if (frame === len - 1) {
                this.visitedTracks[trackName] = true;
              }
            }
          }
          //at the end we need to revert to frame 0
          let props: AssetProps | undefined = ts.getFrame(0);
          if (props) {
            /*
            let a: number = props.a;
            let b: number = props.b;
            let c: number = props.c;
            let d: number = props.d;
            let tx: number = props.tx;
            let ty: number = props.ty;
            */
            let pivotX: number = props.pivotX;
            let pivotY: number = props.pivotY;
            let rotation: number = props.rotation;
            let scaleX: number = props.scaleX;
            let scaleY: number = props.scaleY;
            let currX: number = props.x;
            let currY: number = props.y;

            child.pivot.x = pivotX;
            child.pivot.y = pivotY;
            /*
            child.transform.localTransform.a = a;
            child.transform.localTransform.b = b;
            child.transform.localTransform.c = c;
            child.transform.localTransform.d = d;
            child.transform.localTransform.tx = tx;
            child.transform.localTransform.ty = ty;
            */
            child.scale.x = scaleX;
            child.scale.y = scaleY;
            child.rotation = rotation;
            child.x = currX;
            child.y = currY;
            child.alpha = props.alpha;
          }
        }
      }
    }
  }

  private tryToPush(bd: PIXI.Sprite | null, _parentLikage: string, rectPackData: RectPackData = this.rectPackData.get("default")!): any | null {
    let exists: boolean = false;
    let alternateLinkage: string = "";
    let model = Model.getInstance();

    //if this linkage exists, don't bother
    for (let i: number = 0; i < rectPackData.imagesData.length; i++) {
      if (_parentLikage === rectPackData.imagesData[i].parentLikage) {
        DebugUtils.log(_parentLikage + " exists by name, ignoring");
        exists = true;
        alternateLinkage = rectPackData.imagesData[i].parentLikage;
        if (rectPackData.imagesData[i].img) {
          bd = rectPackData.imagesData[i].img;
        }
        break;
      }
    }
    /*
    //this is simply meant to check if the pixels are the same, if they are, we can use the same image
    //this takes a lot of time, so we will not use it for now
    for (let i = 0; i < this.imagesData.length; i++) {
      const base64_1 = extract.base64(bd);
      const base64_2 = extract.base64(this.imagesData[i].img);
   
      if (base64_1 === base64_2) {
        exists = true;
        bd = this.imagesData[i].img;
        alternateLinkage = this.imagesData[i].parentLikage;
        //DebugUtils.log(_parentLikage + " exists by shape, ignoring");
        break;
      } else {
        //DebugUtils.log("Sprites have different pixels");
      }
    }
    */

    if (exists === false) {
      rectPackData.imagesData.push(new TextureData(bd, _parentLikage));
    } else {
      DebugUtils.log("true, new object");
      let obj = { name: "" };
      obj.name = alternateLinkage;
      return obj;
    }
    return null;
  }

  compareImageData(imageData1: ImageData, imageData2: ImageData): boolean {
    // Check if the pixel data arrays are the same
    if (imageData1.data.length !== imageData2.data.length) {
      return false;
    }

    // Compare each pixel value (RGBA)
    for (let i = 0; i < imageData1.data.length; i++) {
      if (imageData1.data[i] !== imageData2.data[i]) {
        return false; // Found a difference
      }
    }

    return true; // No differences found
  }

  getImage(orig: PIXI.Texture, x: number, y: number, alpha: number, width: number, height: number): PIXI.Sprite {

    let copy: PIXI.Sprite = new PIXI.Sprite(orig);
    copy.x = x;
    copy.y = y;
    copy.width = width;
    copy.height = height;
    let _alpha: number = 0;
    if ((orig as any).prevAlpha != undefined) {
      _alpha = (orig as any).prevAlpha;
    } else {
      _alpha = alpha;
    }
    copy.alpha = _alpha;
    return copy;
  }

  /*
    private deleteOutputfolder():void
    {
      let directory:File = outputDir.resolvePath("output");
      if(directory.exists)
      {
        directory.deleteDirectory(true);
      }
    }
  	
    private saveOutTA(_bd:PIXI.RenderTexture, fileName:string):File
    {
      let directoryToCreate:File = outputDir.resolvePath("output");
      if(!directoryToCreate.exists)
      {
        directoryToCreate.createDirectory();
      }
    	
      // use adobe’s encoder to create a byteArray
      let byteArray:ByteArray = PNGEncoder.encode(_bd);
      let file:File = directoryToCreate.resolvePath(fileName);
      let wr:File = new File(file.nativePath);
      let stream:FileStream = new FileStream();
      stream.open( wr , FileMode.UPDATE);
      stream.writeBytes( byteArray, 0, byteArray.length );
      return file;

    }
  	
    //you need to install cwebp through homebrew and place it in /opt/homebrew/bin/
    private webPConvert(pngFile:File):void
    {
    	
      let imageDir:File = outputDir.resolvePath("output");
      let outputImageFile: string = imageDir.nativePath + File.separator +  "ta.webp";
    	
      let fileToRun:File = appDir;
    	
      let args:string[] = [];
      args.push("-q");
      args.push("90");
      args.push(pngFile.nativePath);
      args.push("-o");
      args.push(outputImageFile);
      //DebugUtils.log(appDir.nativePath);
      //DebugUtils.log(args);
    	
      ExternalProcessRunner.runProcess("/opt/homebrew/bin/", "cwebp", args, function(){
        pngFile.deleteFile();
      });

      	
    }
  	
  	
    private saveFile(str:string, fileName:string):File
    {
      let directoryToCreate:File = outputDir.resolvePath("output");
      if(!directoryToCreate.exists)
      {
        directoryToCreate.createDirectory();
      }
      let wr:File = directoryToCreate.resolvePath(fileName);
      let stream:FileStream = new FileStream();
      stream.open( wr , FileMode.WRITE);
      stream.writeUTFBytes(str);
      stream.close();
      return wr;
    }*/
}
