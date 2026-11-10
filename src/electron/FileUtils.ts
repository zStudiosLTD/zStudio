const fs = require("fs");
const fsp = require("fs").promises;
import { BrowserWindow, app, dialog } from "electron";
import * as path from "path";
import { ExporterResult } from "../renderer/exporter/SceneExporter";
import { DebugUtils } from "../DebugUtils";
import { AnimatedSpriteData, BaseAssetData, BitmapFontLocked, ExportType, ParticleData, PhotoshopSceneData, SceneData, SpineData, SpriteData, TemplateData } from "../Interfaces";
import { ValidationUtils } from "./ValidationUtils";
import { McpSaveTracker } from "./McpSaveTracker";
import { PhotoshopSpineJson } from "../types/PhotoshopSpineData";
import { PastFiles } from "./PastFiles";
import { MessageData } from "./PostMessageTypes";
import { MainWatermark } from "./MainWatermark";
import { Analytics } from "./Analytics";


export class FileUtils {
  static copiedAssets: string = "";
  static isImageOrVideo(filePath: string): boolean {
    const imageExtensions = ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp'];
    const videoExtensions = ['.mp4', '.mov', '.avi', '.webm', '.mkv'];
    const ext = require('path').extname(filePath).toLowerCase();
    return imageExtensions.includes(ext) || videoExtensions.includes(ext);
  }

  /** Parses a BMFont text-format .fnt string (key=value, not XML). */
  private static parseBmFontText(raw: string): { fontName: string; charIds: number[] } {
    // Insert newlines before each section keyword so regex line anchors work correctly.
    const text = raw
      .replace(/(?=(?:info|common|page|chars|char|kernings|kerning|distanceField)\s)/g, '\n')
      .trim();

    const infoMatch = text.match(/^info\s[^\n]*face="([^"]+)"/m);
    const fontName = infoMatch ? infoMatch[1] : '';

    const charIds: number[] = [];
    const charRegex = /^char\s[^\n]*\bid=(\d+)/gm;
    let m: RegExpExecArray | null;
    while ((m = charRegex.exec(text)) !== null) {
      charIds.push(parseInt(m[1], 10));
    }

    return { fontName, charIds };
  }

  static async checkIfBitmapFontDirectory(dirPath: string): Promise<BitmapFontLocked | null> {
    // Check if the directory exists
    if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory()) {
      return null; // Not a valid directory
    }
    // Check if the directory contains a .fnt file
    const files = fs.readdirSync(dirPath);
    const fntFiles: string[] = files.filter((file: string) => file.endsWith('.fnt'));
    const pngFiles = files.filter((file: string) => file.endsWith('.png'));
    if (fntFiles.length === 0 || pngFiles.length === 0) {
      return null; // Not a valid Bitmap Font directory
    }
    let fontFntPath = dirPath + path.sep + fntFiles[0];
    let fontPngPath = dirPath + path.sep + pngFiles[0];

    const rawFnt = fs.readFileSync(fontFntPath, 'utf8');
    let fontName: string = "";
    let charIds: number[] = [];
    let str = "";

    const isXml = rawFnt.trimStart().startsWith('<');

    if (isXml) {
      const xml2js = require('xml2js');
      const parser = new xml2js.Parser();
      let xmlDoc: any;
      try {
        xmlDoc = await parser.parseStringPromise(rawFnt);
      } catch (err) {
        console.error("Error parsing bitmap font XML:", err);
        return null;
      }
      if (xmlDoc?.font?.info?.[0]?.$?.face) {
        fontName = xmlDoc.font.info[0].$.face;
        const chars = xmlDoc.font.chars[0].char;
        charIds = chars.map((c: any) => parseInt(c.$.id, 10)).filter((id: number) => !isNaN(id));
      }
    } else {
      ({ fontName, charIds } = FileUtils.parseBmFontText(rawFnt));
    }

    // Build preview string: letters → "my textfield", numbers-only → sample digits.
    let hasLetters = false;
    for (const id of charIds) {
      str += String.fromCharCode(id);
      if ((id >= 65 && id <= 90) || (id >= 97 && id <= 122)) {
        hasLetters = true;
      }
    }
    if (hasLetters) {
      str = "my textfield";
    }

    return {
      type: "bitmapFontLocked",
      fntPath: fontFntPath,
      pngPath: fontPngPath,
      text: str,
      filters: null,
      name: path.basename(dirPath),
      fontName: fontName + ""
    };
  }


  static checkIfParticleDirectory(dirPath: string): ParticleData | null {
    // Check if the directory exists
    if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory()) {
      return null; // Not a valid directory
    }
    // Check if the directory contains a .json file
    const files = fs.readdirSync(dirPath);
    const jsonFiles: string[] = files.filter((file: string) => file.endsWith('.json'));
    const pngFiles = files.filter((file: string) => file.endsWith('.png'));

    if (jsonFiles.length === 0 || pngFiles.length === 0) {
      return null; // Not a valid Spine directory
    }

    let particleJson: any;
    try {
      particleJson = JSON.parse(fs.readFileSync(dirPath + path.sep + jsonFiles[0], 'utf8'));
    } catch (e) {
      return null; // Not valid JSON, so not a particle directory
    }
    if (!particleJson || !particleJson.lifetime || !particleJson.frequency) {
      return null; // Not a valid Particle JSON file
    }

    for (let i = 0; i < pngFiles.length; i++) {
      pngFiles[i] = dirPath + path.sep + pngFiles[i];
    }

    // Check if there is at least one .json, .atlas, and .png file
    return {
      type: "particle",
      filters: null,
      jsonPath: dirPath + path.sep + jsonFiles[0],
      pngPaths: pngFiles,
      emitterConfig: particleJson,
      name: path.basename(dirPath)
    };

  }

  /** Returns sorted frame paths if dirPath contains only images sharing a common prefix + numeric suffix, else null. */
  static checkIfAnimatedSpriteDirectory(dirPath: string): string[] | null {
    if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory()) {
      return null; // Not a valid directory
    }
    const entries: string[] = fs.readdirSync(dirPath);
    if (entries.length < 2) {
      return null; // Need at least 2 frames to be an animated sprite
    }

    const imageExtensions = ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp'];
    const frameRegex = /^(.*?)(\d+)$/;
    let prefix: string | null = null;
    const frames: { filePath: string; num: number }[] = [];

    for (const entry of entries) {
      const fullPath = dirPath + path.sep + entry;
      if (!fs.statSync(fullPath).isFile()) {
        return null; // Directory must contain only images, no subfolders
      }
      const ext = path.extname(entry).toLowerCase();
      if (!imageExtensions.includes(ext)) {
        return null; // Directory must contain only images
      }
      const match = path.basename(entry, ext).match(frameRegex);
      if (!match) {
        return null; // Filename must end in a numeric frame index
      }
      const [, filePrefix, numStr] = match;
      if (prefix === null) {
        prefix = filePrefix;
      } else if (filePrefix !== prefix) {
        return null; // All frames must share the same prefix
      }
      frames.push({ filePath: fullPath, num: parseInt(numStr, 10) });
    }

    frames.sort((a, b) => a.num - b.num);
    return frames.map((f) => f.filePath);
  }

  static checkIfPhotoshopDirectory(dirPath: string): { data: PhotoshopSceneData | null, result: string } {
    let data: PhotoshopSceneData = {
      type: "photoshop",
      portraitJson: null,
      landscapeJson: null,
      pngFiles: [],
      name: "",
      filters: null,
      portraitJsonPath: "",
      landscapeJsonPath: ""
    };
    if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory()) {
      return { data: null, result: "Not a valid directory" };
    }
    const files = fs.readdirSync(dirPath);
    if (!fs.existsSync(dirPath + path.sep + "images")) {
      return { data: null, result: 'Photoshop export folder must contain an "images" directory with PNG files.' };
    }
    const jsonFiles: string[] = files.filter((file: string) => file.endsWith('.json'));
    if (jsonFiles.length === 1 || (jsonFiles.length === 2 && jsonFiles.some(file => file.toLowerCase().includes("portrait")) && jsonFiles.some(file => file.toLowerCase().includes("landscape")))) {

      data.portraitJsonPath = dirPath + path.sep + jsonFiles[0];
      data.landscapeJsonPath = dirPath + path.sep + jsonFiles[0];

      let portrait = jsonFiles.find(file => file.toLowerCase().includes("portrait"));
      if (portrait) {
        data.portraitJsonPath = dirPath + path.sep + portrait;
      }
      let landscape = jsonFiles.find(file => file.toLowerCase().includes("landscape"));
      if (landscape) {
        data.landscapeJsonPath = dirPath + path.sep + landscape;
      }

      if (jsonFiles.length === 2) {
        if (!portrait || !landscape) {
          return { data: null, result: 'When passing in a photosop export folder with 2 json files, one must include "portrait" in the name and the other must include "landscape". Please rename your files and try again.' };
        }
      }
      const imagesDir = fs.readdirSync(dirPath + path.sep + "images");
      const pngFiles = imagesDir.filter((file: string) => file.endsWith('.png'));
      if (pngFiles.length > 0) {
        data.portraitJson = JSON.parse(fs.readFileSync(data.portraitJsonPath, 'utf8')) as PhotoshopSpineJson;
        data.landscapeJson = JSON.parse(fs.readFileSync(data.landscapeJsonPath, 'utf8')) as PhotoshopSpineJson;
        if (data.portraitJson.PhotoshopToSpine === undefined) {
          return { data: null, result: "Invalid Photoshop JSON file: missing PhotoshopToSpine property" };
        }
        for (let i = 0; i < pngFiles.length; i++) {
          data.pngFiles.push(dirPath + path.sep + "images" + path.sep + pngFiles[i]);
        }
      }
      return { data, result: "Success" };
    }
    return { data: null, result: "No valid Photoshop JSON files found" };
  }


  static checkIfSpineDirectory(dirPath: string): { data: SpineData | null, result: string } {
    if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory()) {
      return { data: null, result: "Not a valid directory" };
    }

    const files = fs.readdirSync(dirPath);
    const jsonFiles: string[] = files.filter((file: string) => file.endsWith('.json'));
    const atlasFiles = files.filter((file: string) => file.endsWith('.atlas'));

    if (jsonFiles.length === 0) {
      return { data: null, result: "No JSON file found" };
    }

    if (jsonFiles.length > 1) {
      return { data: null, result: `Multiple JSON files found (${jsonFiles.join(', ')}). A Spine directory should contain exactly one JSON file.` };
    }

    let spineJson: any;
    try {
      spineJson = JSON.parse(fs.readFileSync(dirPath + path.sep + jsonFiles[0], 'utf8'));
    } catch {
      return { data: null, result: "Failed to parse JSON file" };
    }

    if (!spineJson || !spineJson.skeleton) {
      return { data: null, result: "Not a valid Spine JSON file" };
    }

    // Photoshop exports also contain a skeleton property — distinguish via PhotoshopToSpine
    if (spineJson.PhotoshopToSpine !== undefined) {
      return { data: null, result: "Photoshop export detected" };
    }

    // Look for PNGs flat in the root first, then fall back to an images/ subfolder
    let pngFiles = files.filter((file: string) => file.endsWith('.png'));
    if (pngFiles.length === 0) {
      const imagesSubdir = dirPath + path.sep + "images";
      if (fs.existsSync(imagesSubdir) && fs.statSync(imagesSubdir).isDirectory()) {
        const imagesFiles = fs.readdirSync(imagesSubdir);
        pngFiles = imagesFiles
          .filter((file: string) => file.endsWith('.png'))
          .map((f: string) => dirPath + path.sep + "images" + path.sep + f);
      }
    } else {
      pngFiles = pngFiles.map((f: string) => dirPath + path.sep + f);
    }

    if (pngFiles.length === 0) {
      return { data: null, result: "No PNG files found" };
    }

    let atlasPath = dirPath + path.sep + atlasFiles[0];
    if (!fs.existsSync(atlasPath)) {
      atlasPath = "";
    }

    // Spine JSON stores animations as an object keyed by animation name; accept the
    // array-of-{name} shape too for any exporter that emits it.
    let animations: string[] = [];
    if (Array.isArray(spineJson.animations)) {
      for (let anim of spineJson.animations) {
        if (anim.name) {
          animations.push(anim.name);
        }
      }
    } else if (spineJson.animations && typeof spineJson.animations === "object") {
      animations = Object.keys(spineJson.animations);
    }

    let skins: string[] = [];
    if (spineJson.skins && Array.isArray(spineJson.skins)) {
      for (let skin of spineJson.skins) {
        if (skin.name) {
          skins.push(skin.name);
        }
      }
    }

    return {
      data: {
        type: "spine",
        pngFiles: pngFiles,
        spineJson: dirPath + path.sep + jsonFiles[0],
        spineAtlas: atlasPath,
        filters: null,
        name: path.basename(dirPath),
        animations: animations,
        skins: skins,
        playOnStart: {
          value: false,
          animation: "",
          loop: false
        }
      },
      result: "Success"
    };
  }




  static async saveHierarchyJson(exportScene: ExportType, json: string, title: string, scenePath: string = "", test: boolean = false, convertedImages?: Record<string, string>, parentWin?: BrowserWindow | null): Promise<{ selectedDir: string, filePath: string } | null> {
    let filePath1 = "";
    let selectedDir = "";
    // Show save dialog and get the file path
    if (test) {
      const { app } = require('electron');
      const path = require('path');
      const documentsPath = app.getPath("documents");
      // Create your custom folder inside Documents
      const zStudioPath = path.join(documentsPath, "zStudioTest");

      // Ensure the folder exists
      if (!fs.existsSync(zStudioPath)) {
        fs.mkdirSync(zStudioPath, { recursive: true });
      }
      selectedDir = zStudioPath;

      // Final file path
      filePath1 = path.join(zStudioPath, "placements.json");
    }
    else {
      if (scenePath === "") {
        const result = await dialog.showSaveDialog({
          title: title,
          defaultPath: "placements.json", // Default file name
          filters: [
            { name: "JSON Files", extensions: ["json"] },
            { name: "All Files", extensions: ["*"] },
          ],
          showsTagField: false, // Prevents the user from changing the file name
          properties: ['createDirectory'], // Ensures only the directory can be changed
          buttonLabel: "Save", // Changes the button label to "Save"
        });
        result.filePath = path.join(path.dirname(result.filePath || ""), "placements.json"); // Force the file name to be placements.json

        if (result.canceled || result.filePath === "") return null;

        filePath1 = result.filePath;
      }
      else {
        filePath1 = scenePath;
      }

      selectedDir = this.getDirectoryPath(filePath1);

    }

    if (filePath1) {
      try {
        let newFileJson: SceneData = JSON.parse(json) as SceneData;
        if (fs.existsSync(filePath1) && !test) {
          const jsonData = fs.readFileSync(filePath1, "utf8"); // Read the file synchronously
          const oldFileJson: SceneData = JSON.parse(jsonData);
          if (McpSaveTracker.active) {
            // An agent can't answer the confirmation — save, and hand it the change list instead.
            try { McpSaveTracker.changes = ValidationUtils.findSceneChanges(oldFileJson, newFileJson); } catch { /* unreadable old file */ }
          } else {
            const success = await ValidationUtils.validateScene(oldFileJson, newFileJson, parentWin);
            if (!success) {
              return null;
            }
          }
        }
        this.overwriteParticleData(newFileJson, selectedDir); // Overwrite particle data if needed
        if (exportScene.exportAtlas) {
          await this.copySpineFiles(newFileJson, selectedDir);
          await this.copyOverBitmapFonts(newFileJson, selectedDir);
        }
        if (exportScene.exportImages) {
          selectedDir = this.getDirectoryPath(filePath1);
          this.copyOveAllImages(newFileJson, selectedDir, convertedImages);
          await this.copySpineFiles(newFileJson, selectedDir);
          await this.copyOverBitmapFonts(newFileJson, selectedDir);
        }
        //this is regular save
        if (!exportScene.exportAtlas && !exportScene.exportImages) {
          selectedDir = this.getDirectoryPath(filePath1);
        }
        // Unlike images/spine (which only get copied into a self-contained folder
        // during a full export), the particle's json must always end up scene-relative —
        // a stale/misplaced one means the emitter can't be found or loads bad data.
        // Runs on every save, including Test Scene.
        this.copyParticleFiles(newFileJson, selectedDir);
        this.makeImagePathsRelative(newFileJson, filePath1);
        json = JSON.stringify(newFileJson, null, 2);
        await fsp.writeFile(filePath1, json, "utf8");
        return { selectedDir: selectedDir, filePath: filePath1 }; // Return the file path
      } catch (err) {
        console.error("Failed to save the file:", err);
        return null;
      }
    } else {
      return null;
    }
  }

  static getDirectoryPath(filePath: String): string {
    // Normalize Windows backslashes to slashes
    const normalized = filePath.replace(/\\/g, '/');
    const lastSlashIndex = normalized.lastIndexOf('/');
    if (lastSlashIndex === -1) return ''; // no path separator found
    const match = filePath.match(/[\\/]/);
    return filePath.substring(0, filePath.lastIndexOf(filePath.includes('\\') ? '\\' : '/')) + (match ? match[0] : '');
  }

  public static overwriteParticleData(obj: any, selectedDir: string) {
    let templates: any = obj.templates;
    //let arr = [];
    for (let template in templates) {
      let children = templates[template].children;
      for (let child in children) {
        if (children[child].type === "particle") {
          let particleData: ParticleData = children[child] as ParticleData;
          if (particleData.jsonPath !== undefined) {
            DebugUtils.log("copyParticleFiles", "jsonPath", particleData.jsonPath);
            const filePath = particleData.jsonPath;
            if (fs.existsSync(filePath)) {
              if (particleData.emitterConfig) {
                //load in jsonPath and overwrite it with  particleData.emitterConfig
                const newJsonData = JSON.stringify(particleData.emitterConfig, null, 2);
                fs.writeFileSync(filePath, newJsonData, "utf8");
              }
            }
            else {
              //save the particleData.emitterConfig to the jsonPath
              const newJsonData = JSON.stringify(particleData.emitterConfig, null, 2);
              fs.mkdirSync(selectedDir + path.sep + particleData.name, { recursive: true });
              let newPath = selectedDir + path.sep + particleData.name + path.sep + "emitter.json";
              fs.writeFileSync(newPath, newJsonData, "utf8");
              particleData.jsonPath = newPath;
            }
          }
        }
      }
    }
  }

  public static async copyOverBitmapFonts(obj: any, selectedDir: string): Promise<void> {
    let templates: any = obj.templates;
    for (let template in templates) {
      let children = templates[template].children;
      for (let child in children) {
        if (children[child].type === "bitmapFontLocked") {
          let bitmapFontLocked: BitmapFontLocked = children[child] as BitmapFontLocked;
          let fontName = bitmapFontLocked.fontName;
          if (bitmapFontLocked.fntPath) {
            DebugUtils.log("copyOverBitmapFonts", "fntPath", bitmapFontLocked.fntPath);
            const filePath = bitmapFontLocked.fntPath;
            if (fs.existsSync(filePath)) {

              let fileName = path.basename(filePath);
              fileName = fontName + ".fnt";//overide with font name
              let destPath = path.join(selectedDir, "bitmapFonts");//children[child].name
              // Ensure the destination directory exists
              fs.mkdirSync(destPath, { recursive: true });
              destPath = path.join(destPath, fileName);
              DebugUtils.log("copyOverBitmapFonts", destPath);
              fs.copyFileSync(filePath, destPath);
              children[child]["fntPath"] = destPath;
            }
            else {
              DebugUtils.warn(`File does not exist: ${filePath}`);
            }
          }
          if (bitmapFontLocked && bitmapFontLocked.pngPath) {
            const pngFilePath = bitmapFontLocked.pngPath;
            if (fs.existsSync(pngFilePath)) {
              let fileName = path.basename(pngFilePath);
              fileName = fontName + ".png";//overide with font name
              let destPath = path.join(selectedDir, "bitmapFonts");
              // Ensure the destination directory exists
              fs.mkdirSync(destPath, { recursive: true });
              destPath = path.join(destPath, fileName);
              DebugUtils.log("copyParticleFiles", destPath);
              fs.copyFileSync(pngFilePath, destPath);
              if (MainWatermark.shouldWatermark()) await MainWatermark.applyWatermarkToPng(destPath);
              bitmapFontLocked.pngPath = destPath;
            }
          }
        }
      }
    }
  }


  public static copyParticleFiles(obj: any, selectedDir: string) {
    let templates: any = obj.templates;
    //let arr = [];
    for (let template in templates) {
      let children = templates[template].children;
      for (let child in children) {
        if (children[child].type === "particle") {
          let particleData: ParticleData = children[child] as ParticleData;
          if (particleData.jsonPath) {
            DebugUtils.log("copyParticleFiles", "jsonPath", particleData.jsonPath);
            const filePath = particleData.jsonPath;
            if (fs.existsSync(filePath)) {

              const fileName = path.basename(filePath);
              let destPath = path.join(selectedDir, children[child].name);
              // Ensure the destination directory exists
              fs.mkdirSync(destPath, { recursive: true });
              destPath = path.join(destPath, fileName);
              DebugUtils.log("copyParticleFiles", destPath);
              // Write out the live (already-upgraded) emitterConfig instead of copying the
              // original file's bytes verbatim — the source file may still be in the legacy
              // pixi-particles format (e.g. imported from the pixijs.io particle-emitter-editor),
              // and a raw copy would ship that legacy format to the exported test/build package.
              if (particleData.emitterConfig) {
                fs.writeFileSync(destPath, JSON.stringify(particleData.emitterConfig, null, 2), "utf8");
              } else {
                fs.copyFileSync(filePath, destPath);
              }
              children[child]["jsonPath"] = destPath;
            }
            else {
              DebugUtils.warn(`File does not exist: ${filePath}`);
            }
          }
          if (particleData.pngPaths && particleData.pngPaths.length > 0) {
            for (let i = 0; i < particleData.pngPaths.length; i++) {
              const pngFilePath = particleData.pngPaths[i];
              if (fs.existsSync(pngFilePath)) {
                const fileName = path.basename(pngFilePath);
                let destPath = path.join(selectedDir, children[child].name);
                // Ensure the destination directory exists
                fs.mkdirSync(destPath, { recursive: true });
                destPath = path.join(destPath, fileName);
                DebugUtils.log("copyParticleFiles", destPath);
                fs.copyFileSync(pngFilePath, destPath);
                particleData.pngPaths[i] = destPath;
              }
            }
          }
        }
      }
    }
  }

  public static async copySpineFiles(obj: any, selectedDir: string): Promise<void> {
    let templates: any = obj.templates;
    let arr = ["spineJson", "spineAtlas", "atlasPath"];
    for (let template in templates) {
      let children = templates[template].children;
      for (let child in children) {
        //for (let i = 0; i < arr.length; i++) {
        //let key = arr[i];
        if (children[child].type === "spine") {
          let spineData: SpineData = children[child] as SpineData;
          // Capture source spine dir before spineJson path gets overwritten
          const sourceSpineDir = spineData.spineJson ? path.dirname(spineData.spineJson) : null;
          if (spineData.spineJson) {
            DebugUtils.log("copySpineFiles", "spineJson", spineData.spineJson);
            const filePath = spineData.spineJson;
            if (fs.existsSync(filePath)) {
              const fileName = path.basename(filePath);
              let destPath = path.join(selectedDir, children[child].name);
              // Ensure the destination directory exists
              fs.mkdirSync(destPath, { recursive: true });
              destPath = path.join(destPath, fileName);
              DebugUtils.log("copySpineFiles", destPath);
              fs.copyFileSync(filePath, destPath);
              spineData.spineJson = destPath;
            }
            else {
              console.warn(`File does not exist: ${filePath}`);
            }
          }
          if (spineData.spineAtlas) {
            DebugUtils.log("copySpineFiles", "spineJson", spineData.spineAtlas);
            const filePath = spineData.spineAtlas;
            if (fs.existsSync(filePath)) {
              const fileName = path.basename(filePath);
              let destPath = path.join(selectedDir, children[child].name);
              // Ensure the destination directory exists
              fs.mkdirSync(destPath, { recursive: true });
              destPath = path.join(destPath, fileName);
              DebugUtils.log("copySpineFiles", destPath);
              fs.copyFileSync(filePath, destPath);
              spineData.spineAtlas = destPath;
            }
            else {
              console.warn(`File does not exist: ${filePath}`);
            }
          }
          if (spineData.pngFiles && spineData.pngFiles.length > 0) {
            for (let i = 0; i < spineData.pngFiles.length; i++) {
              const pngFilePath = spineData.pngFiles[i];
              if (fs.existsSync(pngFilePath)) {
                const relPath = sourceSpineDir
                  ? path.relative(sourceSpineDir, pngFilePath)
                  : path.basename(pngFilePath);
                const destFilePath = path.join(selectedDir, children[child].name, relPath);
                fs.mkdirSync(path.dirname(destFilePath), { recursive: true });
                DebugUtils.log("copySpineFiles", destFilePath);
                fs.copyFileSync(pngFilePath, destFilePath);
                if (MainWatermark.shouldWatermark()) await MainWatermark.applyWatermarkToPng(destFilePath);
                spineData.pngFiles[i] = destFilePath;
              }
            }
          }
        }
      }
    }
  }

  static async saveSceneFiles(responseObject: ExporterResult, test: boolean = false, callback?: Function, parentWin?: BrowserWindow | null) {
    DebugUtils.log("saveSceneFiles", responseObject);
    let font_xml = responseObject.font_xmls;
    let hierarchy_json = responseObject.hierarchy_json;
    let defaultRectPackData = responseObject.rects["default"];
    let exportScene: ExportType = responseObject.exportScene;
    let scenePath = responseObject.scenePath;
    let previewImgBase64 = defaultRectPackData?.previewImgBase64 || null;

    let obj: { selectedDir: string, filePath: string } | null = null;
    if (hierarchy_json && hierarchy_json.length > 0) {
      obj = await this.saveHierarchyJson(exportScene, hierarchy_json, "Save Hierarchy", scenePath, test, responseObject.convertedImages, parentWin);
      if (obj === null) {
        return false;
      }
    }

    if (font_xml && font_xml.length > 0) {
      for (let i = 0; i < font_xml.length; i++) {
        let font = font_xml[i];
        let bitmapFontsDir: string = obj?.filePath.substring(0, obj?.filePath.lastIndexOf(path.sep) || 0) + path.sep + "bitmapFonts";
        if (!fs.existsSync(bitmapFontsDir)) {
          fs.mkdirSync(bitmapFontsDir, { recursive: true });
        }
        let filePath = bitmapFontsDir + path.sep + font.name;
        await fsp.writeFile(filePath, font.xml, "utf8");

        /*
       let { filePath } = await dialog.showSaveDialog({
         title: "Save Font",
         defaultPath: font.name, // Default file name
         filters: [
           { name: "Font Files", extensions: ["fnt"] },
           { name: "All Files", extensions: ["*"] },
         ],
       });
       if (filePath) {
         try {
           // Write the JSON string to the file
           await fsp.writeFile(filePath, font.xml, "utf8");
         } catch (err) {
           console.error("Failed to save the file:", err);
         }
       }
         */
      }
    }

    if (previewImgBase64) {
      PastFiles.savePastSceneThumbnail(obj?.filePath || "", previewImgBase64); // Save the thumbnail for the recently saved scene
    }

    for (let key in responseObject.rects) {
      if (key !== "default") {
        let rectPackData = responseObject.rects[key];
        let type = rectPackData.type;
        let ta_base64 = rectPackData.ta_base64;
        let selectedDir = obj?.selectedDir!;
        //let ta_json = rectPackData.ta_json;
        if (ta_base64 && ta_base64.length > 0) {
          DebugUtils.log("saveSceneFiles", "path", selectedDir);
          if (type === "bitmapFont") {
            selectedDir = selectedDir + path.sep + "bitmapFonts";
            if (!fs.existsSync(selectedDir)) {
              fs.mkdirSync(selectedDir, { recursive: true });
            }
          }
          await this.saveBase64ToPNG(selectedDir, ta_base64, undefined, key);
        }
      }
    }

    let ta_base64 = defaultRectPackData?.ta_base64 || null;
    let ta_json = defaultRectPackData?.ta_json || null;
    if (exportScene.exportAtlas && ta_base64 && ta_base64.length > 0) {
      DebugUtils.log("saveSceneFiles", "path", obj?.selectedDir);
      await this.saveBase64ToPNG(obj!.selectedDir, ta_base64, ta_json!);
    }



    if (callback) {
      DebugUtils.log("2 Scene saved at:", obj?.filePath);
      callback(obj?.filePath);
    }

  }

  static async saveBase64ToPNG(
    myPath: string | null,
    base64String: string,
    json?: string,
    fileName: string = "ta"
  ) {
    let filePath1 = "";

    const filePath = path.join(myPath as string, fileName + '.json');
    filePath1 = filePath;

    if (filePath1 && json) {
      try {
        // Write the JSON string to the file
        await fsp.writeFile(filePath1, json, "utf8");
      } catch (err) {
        console.error("Failed to save the file:", err);
      }
    }
    // Detect image format from data URI prefix
    const isWebP = base64String.startsWith("data:image/webp;base64,");
    const imageExt = isWebP ? ".webp" : ".png";
    const base64Data = base64String.replace(/^data:image\/(png|webp);base64,/, "");

    // Convert Base64 to a Buffer
    const buffer = Buffer.from(base64Data, "base64");

    filePath1 = filePath1.replace(".json", imageExt);
    // Write the buffer to a file
    fs.writeFileSync(filePath1, buffer);
  }

  //open folder dialog
  static openFolderDialog(win: BrowserWindow, callback: Function) {
    dialog
      .showOpenDialog(win, {
        title: "Select a Spine Folder",
        defaultPath: path.join(app.getPath("home")),
        buttonLabel: "Open",
        properties: ["openDirectory"],
      })
      .then((result) => {
        if (!result.canceled && result.filePaths.length > 0) {
          const selectedFolder = result.filePaths[0];
          callback(selectedFolder);
          // You can send this folder path to the renderer process or handle it in the main process
        }
      })
      .catch((err) => {
        console.error("Failed to open folder dialog:", err);
      });
  }
  /*
  [
          //{ name: 'All Files', extensions: ['*'] },
          // { name: 'Text Files', extensions: ['txt', 'md'] },
          // { name: 'Images', extensions: ['jpg', 'png', 'gif'] }
          { name: "Scenes", extensions: ["json"] },
        ]
  */
  static openFileDialog(win: BrowserWindow, callback: Function, filters: any[]) {
    dialog
      .showOpenDialog(win, {
        title: "Select a Scene",
        defaultPath: path.join(app.getPath("home")),
        buttonLabel: "Open",
        properties: ["openFile"],
        filters: filters,
      })
      .then((result) => {
        if (!result.canceled && result.filePaths.length > 0) {
          const selectedFile = result.filePaths[0];
          callback(selectedFile);
          // You can send this file path to the renderer process or handle it in the main process
        }
      })
      .catch((err) => {
        console.error("Failed to open file dialog:", err);
      });
  }
  static loadScene(selectedFile: string, win: BrowserWindow, callback: Function) {
    const jsonData = fs.readFileSync(selectedFile, "utf8"); // Read the file synchronously
    let data: SceneData;
    try {
      data = JSON.parse(jsonData);
    } catch (e) {
      dialog.showMessageBox({
        type: 'error',
        message: 'Failed to load scene. Please ensure the file is a valid zStudio scene file.' + selectedFile
      });
      return;
    }
    if (!data || !data.templates || !data.resolution) {
      dialog.showMessageBox({
        type: 'error',
        message: 'Failed to load scene. Please ensure the file is a valid zStudio scene file.' + selectedFile
      });
      return;
    }
    let basePath = path.dirname(selectedFile);
    this.validateAllSpineFiles(data, basePath);
    this.makeImagePathsAbsolute(data, selectedFile);

    // Live check, not a trust-the-saved-flag one — a validation.json can be added,
    // removed, or attached outside of what got embedded in the scene JSON at last save.
    data.hasValidation = fs.existsSync(path.join(basePath, "validation.json"));

    callback(data);

  }

  static validateAllSpineFiles(data: SceneData, basePath: string) {
    let templates:  Record<string, TemplateData> = data.templates;
    for (let template in templates) {
      let children = templates[template].children;
      if (!children) continue;
      for (let i = 0; i < children.length; i++) {
        let child = children[i] as SpineData;
        if (child.type === "spine") {
          const spineDir = basePath + path.sep + child.name;
          if (!fs.existsSync(spineDir)) continue;
          try {
            const files = fs.readdirSync(spineDir);
            let pngFiles = files.filter((file: string) => file.endsWith('.png'));

            if (pngFiles.length === 0) {
              // Images may be in an images/ subfolder
              const imagesDir = spineDir + path.sep + "images";
              if (fs.existsSync(imagesDir)) {
                const imagesFiles = fs.readdirSync(imagesDir);
                pngFiles = imagesFiles
                  .filter((file: string) => file.endsWith('.png'))
                  .map((file: string) => child.name + path.sep + "images" + path.sep + file);
              }
            } else {
              pngFiles = pngFiles.map((file: string) => child.name + path.sep + file);
            }

            child.pngFiles = pngFiles;
          } catch (err) {
            // A directory can exist but be unreadable — e.g. the scene was opened from
            // inside ~/.Trash, where macOS denies scandir with EPERM. Skip this spine's
            // png discovery rather than letting the whole scene load reject.
            console.warn(`validateAllSpineFiles: could not read "${spineDir}":`, err);
          }
        }
      }
    }
  }

  static getDefaultPanelPositions(win: BrowserWindow): any[] {
    let screenWidth = win.getContentBounds().width;
    let screenHeight = win.getContentBounds().height;

    let animWidth = 1500.5;
    let animHeight = 222.5;
    let templateWidth = 279;
    let templateHeight = 361.5;
    let attributesWidth = 281;
    let attributesHeight = 351;
    let hierarchyWidth = 213;
    let hierarchyHeight = 449.5;


    let panelPositions = [

      {
        name: "Animation",
        x: screenWidth * 0.05,
        y: screenHeight - animHeight - 50,
        width: animWidth,
        height: animHeight,
        visible: false
      },/**/

      { name: "Templates", x: screenWidth - templateWidth, y: 440, width: templateWidth, height: templateHeight, visible: true },
      { name: "Attributes", x: screenWidth - attributesWidth, y: 57, width: attributesWidth, height: attributesHeight, visible: true },
      { name: "Hierarchy", x: screenWidth * 0.05, y: 78, width: hierarchyWidth, height: hierarchyHeight, visible: true },
      { name: "Undo", x: screenWidth * 0.05, y: 78 + hierarchyHeight + 10, width: hierarchyWidth, height: hierarchyHeight, visible: true },
      { name: "AI", x: screenWidth * 0.05 + hierarchyWidth + 15, y: 78, width: 285, height: 500, visible: false }
    ];

    return panelPositions;
  }

  static async savePanelPositions(panelPositions: object) {
    //DebugUtils.log("main Saving panel positions:", panelPositions);
    const panelPositionsPath = path.join(
      app.getPath("userData"),
      "panelPositions.json"
    );

    try {
      await fsp.writeFile(
        panelPositionsPath,
        JSON.stringify(panelPositions, null, 2),
        "utf8"
      );
      //DebugUtils.log("Panel positions saved successfully");
    } catch (err) {
      console.error("Failed to save panel positions:", err);
    }
  }

  static async savePastScenes(files: string[]) {
    //DebugUtils.log("main Saving past scenes",files);
    const pastScenesPath = path.join(
      app.getPath("userData"),
      "pastScenes.json"
    );
    try {
      await fsp.writeFile
        (
          pastScenesPath,
          JSON.stringify(files, null, 2),
          "utf8"
        );
      //DebugUtils.log("Past scenes saved successfully");
    } catch (err) {
      console.error("Failed to save past scenes:", err);
    }
  }

  static async loadDefaultFont(): Promise<any> {
    const defaultFontPath = path.join(
      app.getPath("userData"),
      "defaultFont.json"
    );
    if (!fs.existsSync(defaultFontPath)) {
      //DebugUtils.log("FilewUtils:Past scenes file does not exist");
      return {};
    }
    try {
      const data = await fsp.readFile(defaultFontPath, "utf8");
      //DebugUtils.log("FilewUtils:Past scenes loaded:", data);
      let obj: any = JSON.parse(data);
      //remove duplicates
      return obj;


    } catch (err) {
      console.error("FilewUtils:Failed to load loadDefaultFont", err);
    }

    return {};
  }

  static async saveDefaultFont(fontObject: any): Promise<void> {
    const defaultFontPath = path.join(
      app.getPath("userData"),
      "defaultFont.json"
    );
    try {
      await fsp.writeFile(defaultFontPath, JSON.stringify(fontObject, null, 2), "utf8");
    } catch (err) {
      console.error("FilewUtils:Failed to save default font", err);
    }
  }

  static async loadPastScenes(): Promise<any> {
    const pastScenesPath = path.join(
      app.getPath("userData"),
      "pastScenes.json"
    );
    if (!fs.existsSync(pastScenesPath)) {
      //DebugUtils.log("FilewUtils:Past scenes file does not exist");
      return [];
    }
    try {
      const data = await fsp.readFile(pastScenesPath, "utf8");
      //DebugUtils.log("FilewUtils:Past scenes loaded:", data);
      let list: string[] = JSON.parse(data);
      //remove duplicates
      list = list.filter((item, index) => list.indexOf(item) === index);
      let goodList = [];
      for (let i = 0; i < list.length; i++) {
          // Validate that it's a valid scene file
          try {
             if (FileUtils.isValidSceneFile(list[i])) {
              goodList.push(list[i]);
            }
          } catch (err) {
            // Invalid scene file, skip it
            console.warn(`Invalid scene file skipped: ${list[i]}`);
          }
      }
      return goodList;
    } catch (err) {
      console.error("FilewUtils:Failed to load past scenes:", err);
      return [];
    }
  }

  static isValidSceneFile(filePath: string): boolean {
    if (!fs.existsSync(filePath)) {
      return false;
    }
    try {
      //if file is json
      if (path.extname(filePath).toLowerCase() !== ".json") {
        return false;
      }
      const sceneData = fs.readFileSync(filePath, "utf8");
      const scene: SceneData = JSON.parse(sceneData);
      return (scene && scene.templates && scene.resolution) ? true : false;
    } catch (err) {
      return false;
    }
  }

  static async loadPanelPositions(win: BrowserWindow) {
    //DebugUtils.log("main Loading panel positions");
    const panelPositionsPath = path.join(
      app.getPath("userData"),
      "panelPositions.json"
    );

    if (!fs.existsSync(panelPositionsPath)) {
      const defaultPanelPositions = FileUtils.getDefaultPanelPositions(win);
      await FileUtils.savePanelPositions(defaultPanelPositions);
    }

    try {
      const data = await fsp.readFile(panelPositionsPath, "utf8");
      const savedPositions: any[] = JSON.parse(data);

      // Merge with defaults: any panel in the defaults that is missing from the
      // saved file gets added (handles newly-added panels like AI on existing installs)
      const defaults = FileUtils.getDefaultPanelPositions(win);
      const savedNames = new Set(savedPositions.map((p: any) => p.name));
      for (const def of defaults) {
        if (!savedNames.has(def.name)) {
          savedPositions.push(def);
        }
      }

      const dataToSend = {
        message: "panelPositionsLoaded",
        payload: savedPositions,
      };
      // Send the panel positions to the renderer process
      if (win) {
        win.webContents.send("data-from-main", dataToSend);
        win.webContents.send("data-from-main", {
          message: "setVersion",
          payload: app.getVersion(),
        });
      }
    } catch (err) {
      console.error("Failed to load panel positions:", err);
    }
  }


  private static isPathLikeTexture(value: string): boolean {
    return !!value && (value.includes(path.sep) || value.includes("/") || value.includes(".png") || value.includes(".jpg") || value.includes(".jpeg"));
  }

  private static stripToTextureName(value: string): string {
    const normalized = value.split(path.sep).join("/");
    const lastSlash = normalized.lastIndexOf("/");
    const lastDot = normalized.lastIndexOf(".");
    const start = lastSlash + 1;
    const end = lastDot > lastSlash ? lastDot : normalized.length;
    return normalized.substring(start, end);
  }

  // A texture ref is either a bare string, or (for animatedSingle/animatedRandom)
  // a `{ texture, count }` object repeating one frame for `count` ticks.
  private static normalizeTextureRef(ref: any): any {
    if (typeof ref === "string") {
      return this.isPathLikeTexture(ref) ? this.stripToTextureName(ref) : ref;
    }
    if (ref && typeof ref === "object" && typeof ref.texture === "string") {
      return { ...ref, texture: this.isPathLikeTexture(ref.texture) ? this.stripToTextureName(ref.texture) : ref.texture };
    }
    return ref;
  }

  // Strips absolute/path-shaped texture references down to bare names across every
  // texture-holding particle behavior (textureSingle/textureRandom/animatedSingle/
  // animatedRandom) so the saved particle json stays portable when the project folder
  // moves. Previously only textureSingle's `config.texture` was handled here, leaving
  // textureRandom's `config.textures` and the animated variants' nested `textures`
  // stuck with whatever absolute path was live in the runtime emitterConfig.
  private static normalizeParticleBehaviorTextures(behaviors: any[]): void {
    if (!behaviors) return;
    for (const behavior of behaviors) {
      if (behavior.type === "textureSingle" && behavior.config?.texture) {
        behavior.config.texture = this.normalizeTextureRef(behavior.config.texture);
      }
      if (behavior.type === "textureRandom" && Array.isArray(behavior.config?.textures)) {
        behavior.config.textures = behavior.config.textures.map((t: any) => this.normalizeTextureRef(t));
      }
      if (behavior.type === "animatedSingle" && behavior.config?.anim?.textures) {
        behavior.config.anim.textures = behavior.config.anim.textures.map((t: any) => this.normalizeTextureRef(t));
      }
      if (behavior.type === "animatedRandom" && Array.isArray(behavior.config?.anims)) {
        for (const anim of behavior.config.anims) {
          if (anim?.textures) {
            anim.textures = anim.textures.map((t: any) => this.normalizeTextureRef(t));
          }
        }
      }
    }
  }

  //this handles file path for images, and spine files
  static makeImagePathsRelative(obj: SceneData, srcPath: string) {
    const sceneDir = path.dirname(srcPath);
    let tempaltes: any = obj.templates;
    let arr = ["filePath", "spineJson", "spineAtlas", "atlasPath", "jsonPath", "pngPath", "fntPath"];
    for (let tempalte in tempaltes) {
      let children = tempaltes[tempalte].children;
      for (let child in children) {
        let instance: BaseAssetData = children[child];
        for (let i = 0; i < arr.length; i++) {
          let key = arr[i];
          if (children[child][key]) {
            // Get scene file's folder
            let relativePath = path.relative(sceneDir, children[child][key]);
            //DebugUtils.log("makeImagePathsRelative", key, children[child][key], relativePath);
            children[child][key] = relativePath;
          }
        }
        if (instance.type === "spine") {
          {
            let spineData: SpineData = instance as SpineData;
            if (spineData.pngFiles && spineData.pngFiles.length > 0) {
              for (let i = 0; i < spineData.pngFiles.length; i++) {
                const pngFilePath = spineData.pngFiles[i];
                const relativePath = path.relative(sceneDir, pngFilePath);
                spineData.pngFiles[i] = relativePath;
              }
            }
          }
        }
        if (instance.type === "particle") {
          {
            let particleData: ParticleData = instance as ParticleData;
            if (particleData.pngPaths && particleData.pngPaths.length > 0) {
              const assetsBase = this.getAssetPath();
              for (let i = 0; i < particleData.pngPaths.length; i++) {
                const pngFilePath = particleData.pngPaths[i];
                const relativeToAssets = path.relative(assetsBase, pngFilePath);
                if (relativeToAssets && !relativeToAssets.startsWith("..") && !path.isAbsolute(relativeToAssets)) {
                  // Bundled app asset (e.g. the default particle placeholder texture
                  // set in Interactions.createParticle) — store an app-relative path,
                  // not one relative to the scene folder, so it still resolves after
                  // the scene is moved or shared to another machine.
                  particleData.pngPaths[i] = "./assets/" + relativeToAssets.split(path.sep).join("/");
                } else {
                  particleData.pngPaths[i] = path.relative(sceneDir, pngFilePath);
                }
              }
            }
            const absPath = path.resolve(sceneDir, particleData.jsonPath);
            if (fs.existsSync(absPath)) {
              try {
                const particleJson = fs.readFileSync(absPath, "utf-8");
                const particleJsonObj = JSON.parse(particleJson);
                if (particleJsonObj && particleJsonObj.behaviors) {
                  this.normalizeParticleBehaviorTextures(particleJsonObj.behaviors);
                  fs.writeFileSync(absPath, JSON.stringify(particleJsonObj, null, 2));
                }
              } catch (e) {
                DebugUtils.log("makeImagePathsRelative", "invalid particle JSON, skipping normalization", absPath);
              }
            }

          }
        }
        if (instance.type === "animatedSprite") {
          const animData = instance as AnimatedSpriteData;
          if (animData.framePaths && animData.framePaths.length > 0) {
            for (let i = 0; i < animData.framePaths.length; i++) {
              if (animData.framePaths[i]) {
                animData.framePaths[i] = path.relative(sceneDir, animData.framePaths[i]);
              }
            }
          }
        }
      }
    }
  }

  static getAssetPath(...segments: string[]): string {
    const basePath = app.isPackaged
      ? path.join(process.resourcesPath, "app.asar.unpacked", "bin", "assets")
      : path.join(__dirname, "..", "..", "assets");       // dev build (adjust if needed)

    return path.join(basePath, ...segments);
  }

  static makeImagePathsAbsolute(obj: SceneData, srcPath: string) {
    //DebugUtils.log("makeImagePathsAbsolute", srcPath);
    const sceneDir = path.dirname(srcPath); // Get scene file's folder
    let templates: any = obj.templates;//any on purpose
    let arr = ["filePath", "spineJson", "spineAtlas", "atlasPath", "jsonPath", "pngPath", "fntPath"];
    for (let template in templates) {
      let children = templates[template].children;
      for (let child in children) {
        let instance: BaseAssetData = children[child];
        for (let i = 0; i < arr.length; i++) {
          let key = arr[i];
          if (children[child][key]) {
            let absPath = path.resolve(sceneDir, children[child][key]);
            children[child][key] = absPath;
          }
        }
        if (instance.type === "spine") {
          {
            let spineData: SpineData = instance as SpineData;
            if (spineData.pngFiles && spineData.pngFiles.length > 0) {
              for (let i = spineData.pngFiles.length - 1; i >= 0; i--) {
                const pngFilePath = spineData.pngFiles[i];
                let absPath = path.resolve(sceneDir, pngFilePath);
                if (fs.existsSync(absPath)) {
                  spineData.pngFiles[i] = absPath;
                } else {
                  // Try images/ subfolder fallback (flat → images/filename.png)
                  const inImages = path.join(path.dirname(absPath), 'images', path.basename(absPath));
                  if (fs.existsSync(inImages)) {
                    spineData.pngFiles[i] = inImages;
                  } else {
                    dialog.showMessageBox({
                      type: 'info',
                      message: absPath + ' missing'
                    });
                    spineData.pngFiles.splice(i, 1);
                  }
                }
              }
            }
          }
        }
        if (instance.type === "particle") {
          {
            let particleData: ParticleData = instance as ParticleData;
            if (particleData.pngPaths && particleData.pngPaths.length > 0) {
              for (let i = particleData.pngPaths.length - 1; i >= 0; i--) {
                const pngFilePath = particleData.pngPaths[i];
                let absPath = path.resolve(sceneDir, pngFilePath);
                if (!fs.existsSync(absPath)) {
                  // Fall back to the app's own bundled assets — the default particle
                  // placeholder texture ("./assets/btns/btm.png") lives with the app
                  // install, not next to the scene file, so scene-relative resolution
                  // can't find it (especially once the scene folder has been moved).
                  const bundledSubPath = pngFilePath.replace(/^(\.\.[\/\\])+/, "").replace(/^\.[\/\\]/, "");
                  if (bundledSubPath.startsWith("assets/") || bundledSubPath.startsWith("assets" + path.sep)) {
                    const bundledAbs = this.getAssetPath(...bundledSubPath.split(/[\/\\]/).slice(1));
                    if (fs.existsSync(bundledAbs)) {
                      absPath = bundledAbs;
                    }
                  }
                }
                if (fs.existsSync(absPath)) {
                  particleData.pngPaths[i] = absPath;
                }
                else {
                  dialog.showMessageBox({
                    type: 'info',
                    message: absPath + ' missing'
                  })
                  particleData.pngPaths.splice(i, 1);
                }
              }
            }
            let absPath = path.resolve(sceneDir, particleData.jsonPath);
            if (fs.existsSync(absPath)) {
              try {
                const particleJson = fs.readFileSync(absPath, "utf-8");
                const particleJsonObj = JSON.parse(particleJson);
                if (particleJsonObj && particleJsonObj.behaviors) {
                  this.normalizeParticleBehaviorTextures(particleJsonObj.behaviors);
                  fs.writeFileSync(absPath, JSON.stringify(particleJsonObj, null, 2));
                }
              } catch (e) {
                dialog.showMessageBox({
                  type: 'info',
                  message: absPath + ' is not valid particle JSON'
                });
              }
            } else {
              dialog.showMessageBox({
                type: 'info',
                message: absPath + ' missing'
              });
            }
          }
        }
        if (instance.type === "animatedSprite") {
          const animData = instance as AnimatedSpriteData;
          if (animData.framePaths && animData.framePaths.length > 0) {
            for (let i = animData.framePaths.length - 1; i >= 0; i--) {
              const fp = animData.framePaths[i];
              if (!fp) { animData.framePaths.splice(i, 1); continue; }
              const absPath = path.resolve(sceneDir, fp);
              if (fs.existsSync(absPath)) {
                animData.framePaths[i] = absPath;
              } else {
                dialog.showMessageBox({ type: 'info', message: absPath + ' missing' });
                animData.framePaths.splice(i, 1);
              }
            }
          }
        }
      }
    }
  }

  // Copies all images referenced by filePath in templates to the selectedDir
  static copyOveAllImages(obj: SceneData, selectedDir: string, convertedImages?: Record<string, string>) {
    const convertToWebP = obj.exportFormat === 'webp' && !!convertedImages;
    const hasPNGWatermark = obj.exportFormat !== 'webp' && !!convertedImages;
    let imagesPath = path.join(selectedDir, "images");
    fs.mkdirSync(imagesPath, { recursive: true });
    // images/ is flat, but sources may share a file name across folders (Green/button.png,
    // Grey/button.png). Each different source gets its own name, or the last copy would
    // silently replace the others.
    const sourceByName = new Map<string, string>();
    const uniqueName = (source: string, ext: string = path.extname(source)): string => {
      const base = path.basename(source, path.extname(source));
      for (let n = 1; ; n++) {
        const candidate = (n === 1 ? base : `${base}_${n}`) + ext;
        const owner = sourceByName.get(candidate.toLowerCase());
        if (owner === undefined || owner === source) {
          sourceByName.set(candidate.toLowerCase(), source);
          return candidate;
        }
      }
    };
    let templates: Record<string, TemplateData> = obj.templates;
    for (let template in templates) {
      let children = templates[template].children;
      for (let child in children) {
        let childObj: BaseAssetData = children[child];
        if (childObj.type === "img" || childObj.type === "9slice") {
          let spriteData: SpriteData = childObj as SpriteData;
          if (spriteData.filePath) {
            const filePath = spriteData.filePath;
            if (convertToWebP && convertedImages![filePath]) {
              const destPath = path.join(imagesPath, uniqueName(filePath, '.webp'));
              const base64Data = convertedImages![filePath].replace(/^data:image\/webp;base64,/, '');
              fs.writeFileSync(destPath, Buffer.from(base64Data, 'base64'));
              spriteData.filePath = destPath;
            } else if (hasPNGWatermark && convertedImages![filePath]) {
              const destPath = path.join(imagesPath, uniqueName(filePath));
              const base64Data = convertedImages![filePath].replace(/^data:image\/png;base64,/, '');
              fs.writeFileSync(destPath, Buffer.from(base64Data, 'base64'));
              spriteData.filePath = destPath;
            } else if (fs.existsSync(filePath)) {
              const destPath = path.join(imagesPath, uniqueName(filePath));
              fs.copyFileSync(filePath, destPath);
              spriteData.filePath = destPath;
            } else {
              DebugUtils.warn(`Image file does not exist: ${filePath}`);
            }
          }
        }

        if (childObj.type === "animatedSprite") {
          const animData = childObj as AnimatedSpriteData;
          if (animData.framePaths && animData.framePaths.length > 0) {
            for (let i = 0; i < animData.framePaths.length; i++) {
              const filePath = animData.framePaths[i];
              if (!filePath) continue;
              if (convertToWebP && convertedImages && convertedImages[filePath]) {
                const destPath = path.join(imagesPath, uniqueName(filePath, '.webp'));
                const base64Data = convertedImages[filePath].replace(/^data:image\/webp;base64,/, '');
                fs.writeFileSync(destPath, Buffer.from(base64Data, 'base64'));
                animData.framePaths[i] = destPath;
              } else if (hasPNGWatermark && convertedImages && convertedImages[filePath]) {
                const destPath = path.join(imagesPath, uniqueName(filePath));
                const base64Data = convertedImages[filePath].replace(/^data:image\/png;base64,/, '');
                fs.writeFileSync(destPath, Buffer.from(base64Data, 'base64'));
                animData.framePaths[i] = destPath;
              } else if (fs.existsSync(filePath)) {
                const destPath = path.join(imagesPath, uniqueName(filePath));
                fs.copyFileSync(filePath, destPath);
                animData.framePaths[i] = destPath;
              } else {
                DebugUtils.warn(`Animated sprite frame does not exist: ${filePath}`);
              }
            }
          }
        }

      }
    }
  }

  static getOpenAiApiKey(): string | null {
    const userData = app.getPath('userData');
    const apiKeyPath = path.join(userData, "openai_api_key.json");
    let apiKey: string | undefined;
    if (fs.existsSync(apiKeyPath)) {
      const data = fs.readFileSync(apiKeyPath, "utf-8");
      try {
        const json = JSON.parse(data);
        apiKey = json.apiKey;

        //check that key is valid
        if (typeof apiKey !== "string" || apiKey.trim() === "") {
          console.warn("API key is empty or not a string.");
          return null;
        }
        if (apiKey.startsWith("sk-") && apiKey.length > 40) {
          return apiKey;
        }
        else {
          console.warn("API key does not appear to be valid.");
          return null;
        }
      } catch (err) {
        console.error("Failed to parse API key JSON:", err);
      }
    }
    return apiKey || null;
  }

  static saveOpenAiApiKey(apiKey: string): void {
    const userData = app.getPath('userData');
    const apiKeyPath = path.join(userData, "openai_api_key.json");
    const data = { apiKey: apiKey };
    try {
      fs.writeFileSync(apiKeyPath, JSON.stringify(data, null, 2), "utf-8");
    } catch (err) {
      console.error("Failed to save API key:", err);
    }
  }

  static deleteLegacyChatApiKeys(): void {
    const userData = app.getPath('userData');
    for (const provider of ["claude", "openai", "gemini"]) {
      const keyPath = path.join(userData, `chat_api_key_${provider}.json`);
      try { if (fs.existsSync(keyPath)) fs.unlinkSync(keyPath); } catch { /* ignore */ }
    }
  }

  static getFlashToOutputBinaryPath(): string {
    let relPath: string;
    if (process.platform === "win32") {
      relPath = path.join("bin", "assets", "tools", "FlashToOutput_win", "FlashToOutput.exe");
    } else {
      relPath = path.join("bin", "assets", "tools", "FlashToOutput.app", "Contents", "MacOS", "FlashToOutput");
    }
    if (app.isPackaged) {
      return path.join(process.resourcesPath, "app.asar.unpacked", relPath);
    }
    return path.join(app.getAppPath(), relPath);
  }

  static convertSwfAndLoadScene(swfPath: string, win: BrowserWindow): void {
    if (process.platform !== "darwin" && process.platform !== "win32") {
      dialog.showMessageBox(win, {
        type: "error",
        title: "SWF Import Not Supported",
        message: "SWF import is only supported on macOS and Windows."
      });
      return;
    }
    const { spawn } = require("child_process");
    const binaryPath = FileUtils.getFlashToOutputBinaryPath();
    const binaryDir = path.dirname(binaryPath);
    const outputDir = path.join(path.dirname(swfPath), "output");
    const placementsPath = path.join(outputDir, "placements.json");

    const proc = spawn(binaryPath, [`-swf:${swfPath}`], { cwd: binaryDir });

    let stderr = "";
    proc.stderr?.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });

    proc.on("error", (err: Error) => {
      dialog.showMessageBox(win, {
        type: "error",
        title: "SWF Import Failed",
        message: `Failed to launch FlashToOutput:\n${err.message}`
      });
    });

    proc.on("close", (code: number) => {
      if (code !== 0) {
        dialog.showMessageBox(win, {
          type: "error",
          title: "SWF Import Failed",
          message: `FlashToOutput exited with code ${code}.${stderr ? "\n" + stderr : ""}`
        });
        return;
      }
      if (!fs.existsSync(placementsPath)) {
        dialog.showMessageBox(win, {
          type: "error",
          title: "SWF Import Failed",
          message: `Conversion finished but output/placements.json was not found at:\n${placementsPath}`
        });
        return;
      }
      FileUtils.loadScene(placementsPath, win, (data: SceneData) => {
        data.scenePath = placementsPath;
        const dataToSend: MessageData = { message: "sceneLoaded", payload: data, fileName: placementsPath.slice(-50) };
        win.webContents.send("data-from-main", dataToSend);
        Analytics.trackAssetImported('swf');
      });
    });
  }

}
