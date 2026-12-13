import { app, BrowserWindow, dialog, Menu, shell } from "electron";
import { FileUtils } from "./FileUtils";
import { PastFiles } from "./PastFiles";
import * as path from "path";
import * as fs from "fs";
import { SpineData, ParticleData, SceneData, PhotoshopSceneData, ExportType,InstanceData } from "../Interfaces";
import { DebugUtils } from "../DebugUtils";
import { MessageData } from "./PostMessageTypes";
import { FontList } from "font-list";
import { PhotoshopToZStudioConverter } from "../renderer/utils/PhotoshopToZStudioConverter";
import { FontRetriever } from "./FontRetriever";
import { AuthManager } from "./auth/AuthManager";
import { AuthWindow } from "./auth/AuthWindow";
import { Analytics } from "./Analytics";
import { LicenseFeaturesManager } from "./LicenseFeaturesManager";
import { SceneManagementSender } from "./SceneManagementSender";
import { Components, ComponentKind } from "./Components";
import { SkillLibrariesWindow } from "./SkillLibrariesWindow";
import { LocalImageModelsWindow } from "./LocalImageModelsWindow";
import { UserComponent, getUserComponents, invalidateUserComponents, isUsableComponentFile } from "./UserComponents";
import { UserComponentsWindow } from "./UserComponentsWindow";
import { getUsableLocalModels } from "./ai/LocalImageModels";
import { ManagedPolicy } from "./ManagedPolicy";

interface ResolutionMenuItem extends Electron.MenuItemConstructorOptions {
  label: string;
  type: "radio";
  checked: boolean;
  click: () => void;
}



type ResolutionCategory = "Mobile" | "Tablet" | "Desktop";

interface Resolution {
  label: string;
  value: { width: number; height: number };
}



export class TopMenu {
  public static multiSelectPivotResets = false;
  public static showAssetGuides = false;
  static selectedResolution: { width: number; height: number } | null = null;
  

  
  static resolutions = {
    Mobile: [
      {
        label: "640 × 1136 (iPhone SE 1st Gen)",
        value: { width: 640, height: 1136 },
      },
      {
        label: "750 × 1334 (iPhone 6, 7, 8, SE 2nd/3rd Gen)",
        value: { width: 750, height: 1334 },
      },
      {
        label: "828 × 1792 (iPhone XR, 11)",
        value: { width: 828, height: 1792 },
      },
      {
        label: "1080 × 1920 (Pixel 2, Galaxy S5-S7)",
        value: { width: 1080, height: 1920 },
      },
      {
        label: "1170 × 2532 (iPhone 12, 13, 14, 15)",
        value: { width: 1170, height: 2532 },
      },
      {
        label: "1284 × 2778 (iPhone 12/13/14/15 Pro Max)",
        value: { width: 1284, height: 2778 },
      },
      {
        label: "1440 × 3200 (Galaxy S22 Ultra, OnePlus 8 Pro)",
        value: { width: 1440, height: 3200 },
      },
    ],
    Tablet: [
      {
        label: "768 × 1024 (iPad Mini 1st-5th Gen, iPad 1st-9th Gen)",
        value: { width: 768, height: 1024 },
      },
      {
        label: "810 × 1080 (iPad Mini 6th Gen)",
        value: { width: 810, height: 1080 },
      },
      {
        label: "834 × 1194 (iPad Air 3rd-5th Gen)",
        value: { width: 834, height: 1194 },
      },
      {
        label: "1024 × 1366 (iPad Pro 12.9”)",
        value: { width: 1024, height: 1366 },
      },
      {
        label: "1200 × 1920 (Galaxy Tab A7, Fire HD 10)",
        value: { width: 1200, height: 1920 },
      },
      {
        label: "1600 × 2560 (Galaxy Tab S7/S8/S9)",
        value: { width: 1600, height: 2560 },
      },
    ],
    Desktop: [
      {
        label: "1024 × 768 (Older CRT, legacy monitors)",
        value: { width: 1024, height: 768 },
      },
      {
        label: "1366 × 768 (Common budget laptops)",
        value: { width: 1366, height: 768 },
      },
      {
        label: "1920 × 1080 (Standard 1080p monitors)",
        value: { width: 1920, height: 1080 },
      },
      {
        label: "2560 × 1440 (2K monitors, gaming displays)",
        value: { width: 2560, height: 1440 },
      },
      {
        label: "3024 × 1964 (MacBook Pro 14” 2021+)",
        value: { width: 3024, height: 1964 },
      },
      {
        label: "3840 × 2160 (4K UHD monitors)",
        value: { width: 3840, height: 2160 },
      },
      {
        label: "6016 × 3384 (6K Apple Pro Display XDR)",
        value: { width: 6016, height: 3384 },
      },
    ],
  };


  private static currentWebviewType: string | null = null;
  static setCurrentWebviewType(type: string, win: BrowserWindow | null = null) {
    this.currentWebviewType = type;
    DebugUtils.log("Current webview type set to:", type);
    let m = TopMenu.getMenu(win!);
    const menu = Menu.buildFromTemplate(m);
    Menu.setApplicationMenu(menu);
  }

  static getMenu(
    win: BrowserWindow
  ): Array<Electron.MenuItemConstructorOptions | Electron.MenuItem> {

    let zStudioMenu = {
      label: "zStudio",
      submenu: [
        {
          label: "New Canvas",
          click: () => {
            //DebugUtils.log("New Canvas clicked");
            const dataToSend: MessageData = { message: "newCanvas" };
            win?.webContents.send("data-from-main", dataToSend);
            Analytics.trackNewCanvas();
          }
        },
        {
          label: "Open",
          click: () => {
            //DebugUtils.log("Open clicked");
            if (win) {
              FileUtils.openFileDialog(win, async (file: string,) => {
                await PastFiles.add(file);
                //DebugUtils.log("File selected:", file);
                FileUtils.loadScene(file, win, (data: SceneData) => {

                  TopMenu.selectedResolution = { width: data.resolution.x, height: data.resolution.y };
                  DebugUtils.log("selectedResolution", TopMenu.selectedResolution);
                  data.scenePath = file;
                  const dataToSend: MessageData = { message: "sceneLoaded", payload: data, fileName: file.slice(-50) };
                  win.webContents.send("data-from-main", dataToSend);
                  Analytics.trackSceneOpened();


                });
              }, [{ name: "Scenes", extensions: ["json"] }]);
            }
          },
        },

        {
          label: "Open Recent",
          submenu: this.getRecentSubMenu(win),
        },
        {
          label: "Test Scene",
          click: () => {
            const dataToSend: MessageData = { message: "saveSceneTest", payload: { exportImages: true, exportAtlas: false } };
            win?.webContents.send("data-from-main", dataToSend);
            
          }
        },
        /*
        //this is dangerous. this keeps images in place. very risky.
        {
          label: "Save",
          click: () => {
            const dataToSend: MessageData = { message: "saveScene", payload: { exportImages: false, exportAtlas: false } };
            win?.webContents.send("data-from-main", dataToSend);
          },
        },
        */
        {
          label: "Save",
          click: () => {
            //DebugUtils.log("Save & Export clicked");
            let obj: ExportType = { exportImages: true, exportAtlas: false, sameLocation: true };
            const dataToSend: MessageData = { message: "saveScene", payload: obj };
            win?.webContents.send("data-from-main", dataToSend);
            Analytics.trackSceneSaved('save');
          },
        },
        {
          label: "Save As",
          click: () => {
            //DebugUtils.log("Save & Export clicked");
            let obj: ExportType = { exportImages: true, exportAtlas: false, sameLocation: false };
            const dataToSend: MessageData = { message: "saveScene", payload: obj };
            win?.webContents.send("data-from-main", dataToSend);
            Analytics.trackSceneSaved('save_as');
          },
        },
        {
          label: "Save & Export Atlas",
          click: () => {
            //DebugUtils.log("Save & Export clicked");
            let obj: ExportType = { exportImages: false, exportAtlas: true, sameLocation: false };
            const dataToSend: MessageData = { message: "saveScene", payload: obj };
            win?.webContents.send("data-from-main", dataToSend);
            Analytics.trackSceneSaved('save_atlas');
          },
        },
        {
          label: "Exit",
          click: () => {
            app.quit();
          },
        }

      ],
    };
    let importMenu = {
      label: "Import",
      submenu: [

        {
          label: "Import Instructions",
          click: () => {
            if (win) {
              const dataToSend: MessageData = { message: "displayImportInstructions" };
              win.webContents.send("data-from-main", dataToSend);
            }
          }
        },
        //divider
        { type: "separator" },

        {
          label: "Import Image",
          click: () => {
            FileUtils.openFileDialog(win, (file: string) => {
              const dataToSend: MessageData = { message: "imageImported", payload: file };
              win?.webContents.send("data-from-main", dataToSend);
              Analytics.trackAssetImported('image');
            }, [{ name: 'Images', extensions: ['jpg', 'png', 'gif', 'webp'] }]);
          },
        },
        {
          label: "Import Animated Sprite",
          click: () => {
            dialog.showOpenDialog(win, {
              title: "Select Frames",
              buttonLabel: "Import",
              properties: ["openFile", "multiSelections"],
              filters: [{ name: "Images", extensions: ["jpg", "jpeg", "png", "gif", "webp"] }],
            }).then((result) => {
              if (!result.canceled && result.filePaths.length > 0) {
                const sorted = [...result.filePaths].sort();
                const dataToSend: MessageData = { message: "importAnimatedSprite", payload: sorted };
                win?.webContents.send("data-from-main", dataToSend);
              }
            });
          },
        },
        {
          label: "Import Spine Folder",
          click: () => {
            FileUtils.openFolderDialog(win, (file: string) => {
              let spineCheck = FileUtils.checkIfSpineDirectory(file);
              if (spineCheck.data) {
                const dataToSend: MessageData = { message: "loadSpine", payload: spineCheck.data };
                win!.webContents.send("data-from-main", dataToSend);
                Analytics.trackAssetImported('spine');
              }
              else {
                dialog.showMessageBox({
                  type: 'error',
                  message: spineCheck.result.startsWith("Multiple JSON files found")
                    ? spineCheck.result
                    : 'The selected folder is invalid. Please ensure the directory contains spine images and a single JSON file.'
                });
              }
            });
          },
        },
        {
          label: "Import Pixi Particle Folder",
          click: () => {
            FileUtils.openFolderDialog(win, (file: string) => {
              let particleData: ParticleData | null = FileUtils.checkIfParticleDirectory(file);
              if (particleData) {
                const dataToSend: MessageData = { message: "loadParticle", payload: particleData };
                win!.webContents.send("data-from-main", dataToSend);
                Analytics.trackAssetImported('particle');
              }
              else {
                dialog.showMessageBox({
                  type: 'error',
                  message: 'The selected folder is invalid. Please ensure the directory contains a json and png file.'
                });
              }
            });
          },
        },
        {
          label: "Import Bitmap Font",
          click: () => {
            FileUtils.openFolderDialog(win, async (dirPath: string) => {
              let bitmapFontData = await FileUtils.checkIfBitmapFontDirectory(dirPath);
              if (bitmapFontData) {
                const dataToSend: MessageData = { message: "loadBitmapFont", payload: bitmapFontData };
                win!.webContents.send("data-from-main", dataToSend);
                Analytics.trackAssetImported('bitmap_font');
              }
              else {
                dialog.showMessageBox({
                  type: 'error',
                  message: 'The selected folder is invalid. Please ensure the directory contains a .fnt file and its associated image.'
                });
              }
            });
          },
        },
        {
          label: "Import Photoshop Export",
          click: () => {
            FileUtils.openFolderDialog(win, (file: string) => {
              let photoshopData: { data: PhotoshopSceneData | null, result: string } | null = FileUtils.checkIfPhotoshopDirectory(file);
              if (photoshopData.data) {
                const data = PhotoshopToZStudioConverter.convert(photoshopData.data!);
                FileUtils.makeImagePathsAbsolute(data, photoshopData.data!.portraitJsonPath);
                SceneManagementSender.sendPasteAssetsToClipboard(data);
                Analytics.trackAssetImported('photoshop');
              }
              else {
                dialog.showMessageBox({
                  type: 'error',
                  message: photoshopData.result
                });
              }
            });
          }
        },
        { type: "separator" },
        {
          label: "Reload All Images",
          click: () => {
            const dataToSend: MessageData = { message: "reloadAllImages" };
            win?.webContents.send("data-from-main", dataToSend);
          },
        }
      ]
    };
    let panelsMenu = {
      label: "Panels",
      submenu: [
        {
          label: "Panel Defaults",
          click: () => {
            let panelPositions = FileUtils.getDefaultPanelPositions(win);

            const dataToSend: MessageData = {
              message: "panelPositionsLoaded",
              payload: panelPositions,
            };
            if (win) {
              win.webContents.send("data-from-main", dataToSend);
            }
          },
        },
        { type: "separator" },
        {
          label: "Show Attributes",
          click: () => {
            const dataToSend: MessageData = {
              message: "showPanel",
              payload: "Attributes",
            };
            win?.webContents.send("data-from-main", dataToSend);
          },
        },
        {
          label: "Show Templates",
          click: () => {
            const dataToSend: MessageData = { message: "showPanel", payload: "Templates" };
            win?.webContents.send("data-from-main", dataToSend);
          },
        },
        {
          label: "Show Hierarchy",
          click: () => {
            const dataToSend: MessageData = { message: "showPanel", payload: "Hierarchy" };
            win?.webContents.send("data-from-main", dataToSend);
          },
        },
        {
          label: "Show Undo",
          click: () => {
            const dataToSend: MessageData = { message: "showPanel", payload: "Undo" };
            win?.webContents.send("data-from-main", dataToSend);
          },
        },
        {
          label: "Show AI Image Generation",
          click: () => {
            // Local models don't need a license — only gate when there are none to use.
            if (!LicenseFeaturesManager.canUseAiGeneration() && getUsableLocalModels().length === 0) {
              win?.webContents.send("data-from-main", { message: "upgradeRequired", payload: { feature: "aiGeneration" } } as MessageData);
              return;
            }
            const dataToSend: MessageData = { message: "showPanel", payload: "AI" };
            win?.webContents.send("data-from-main", dataToSend);
          },
        },
        {
          // No license gate: local models run on the user's own machine and cost us nothing.
          label: "Local Image Models…",
          click: () => LocalImageModelsWindow.open(win),
        },
        {
          label: "Show AI Chat",
          // Cloud chat: any signed-in account, paid with credits.
          click: () => {
            if (!LicenseFeaturesManager.canUseAiChat()) {
              win?.webContents.send("data-from-main", { message: "upgradeRequired", payload: { feature: "mcpServer" } } as MessageData);
              return;
            }
            const dataToSend: MessageData = { message: "toggleAiChat" };
            win?.webContents.send("data-from-main", dataToSend);
          },
        }
        /*,
        {
          label: "Show Animation",
          click: () => {
            const dataToSend: MessageData = { message: "showPanel", payload: "Animation" };
            win?.webContents.send("data-from-main", dataToSend);
          },
        },*/
      ],
    };
    let selectionMenu = {
      label: "Selection",

      submenu: [
        {
          label: "Undo",
          click: () => {
            if (win) {
              const dataToSend: MessageData = { message: "undo" };
              win.webContents.send("data-from-main", dataToSend);
            }
          },
        },
        {
          label: "Redo",
          click: () => {
            if (win) {
              const dataToSend: MessageData = { message: "redo" };
              win.webContents.send("data-from-main", dataToSend);
            }
          },
        },
        {
          label: "Cut",
          click: () => {
            if (win) {
              const dataToSend: MessageData = { message: "cutSelection" };
              win.webContents.send("data-from-main", dataToSend);
            }
          },
        },
        {
          label: "Select All",
          accelerator: "CmdOrCtrl+A",
          click: () => {
            if (win) {
              const dataToSend: MessageData = { message: "selectAll" };
              win.webContents.send("data-from-main", dataToSend);
            }
          },
        },
        {
          label: "Copy",
          click: () => {
            if (win) {
              const dataToSend: MessageData = { message: "copySelection" };
              win.webContents.send("data-from-main", dataToSend);
            }
          },
        },
        {
          label: "Paste",
          click: () => {
            if (win) {
              const dataToSend: MessageData = { message: "pasteSelection" };
              win.webContents.send("data-from-main", dataToSend);
            }
          },
        },
        {
          label: "Wrap with parent",
          click: () => {
            if (win) {
              const dataToSend: MessageData = { message: "wrapSelection" };
              win.webContents.send("data-from-main", dataToSend);
            }
          }
        },
        {
          label: "Break Apart",
          click: () => {
            if (win) {
              const dataToSend: MessageData = { message: "breakSelection" };
              win.webContents.send("data-from-main", dataToSend);
            }
          }
        },
        {
          label: "Duplicate Template",
          click: () => {
            if (win) {
              const dataToSend: MessageData = { message: "duplicateTemplate" };
              win.webContents.send("data-from-main", dataToSend);
            }
          }
        },
        {
          label: "Delete",
          click: () => {
            if (win) {
              const dataToSend: MessageData = { message: "deleteSelection" };
              win.webContents.send("data-from-main", dataToSend);
            }
          },
        },
        {
          label: "Copy Asset between Scenes",
          visible: LicenseFeaturesManager.hasFeature("copyBetweenScenes"),
          click: () => {
            if (win) {
              SceneManagementSender.sendCopyAssetsToClipboard(null);
            }
          },
        },
        {
          label: "Paste Asset between Scenes",
          visible: LicenseFeaturesManager.hasFeature("copyBetweenScenes"),
          click: () => {
            if (win) {
              DebugUtils.log("FileUtils.copiedAssets", FileUtils.copiedAssets);
              const data = JSON.parse(FileUtils.copiedAssets);
              SceneManagementSender.sendPasteAssetsToClipboard(data);
            }
          },
        },
        {
          label: "Reset Pivot on deselect",
          type: "checkbox",
          checked: this.multiSelectPivotResets,
          click: (menuItem: { checked: boolean; }) => {
            this.multiSelectPivotResets = menuItem.checked; // keeps in sync
            SceneManagementSender.sendMultiSelectPivotResets(this.multiSelectPivotResets); // update sender value
          }
        }

      ]
    };
    let componentsMenu = {
      label: "Components",
      submenu: [
        {
          label: "Container",
          click: () => {
            const dataToSend: MessageData = { message: "createContainer" };
            win.webContents.send("data-from-main", dataToSend);
            
          },
        },
        {
          label: "Text Field",
          click: () => {
            const dataToSend: MessageData = { message: "createText" };
            win.webContents.send("data-from-main", dataToSend);
            
          },
        },
        {
          label: "Particle",
          click: () => {
            const dataToSend: MessageData = { message: "createParticle" };
            win.webContents.send("data-from-main", dataToSend);
            Analytics.trackComponentCreated('particle');
          },
        },
        {
          label: "Simple Button",
          click: () => {
            TopMenu.pasteComponent(win, "simpleButton", "simple_button");
          },

        },
        {
          label: "Complex Button",
          click: () => {
            TopMenu.pasteComponent(win, "complexButton", "complex_button");
          },
        },
        {
          label: "Toggle",
          click: () => {
            TopMenu.pasteComponent(win, "toggle", "toggle");
          },
        },
        {
          label: "Slider",
          click: () => {
            TopMenu.pasteComponent(win, "slider", "slider");
          },
        },
        {
          label: "Scroll",
          click: () => {
            TopMenu.pasteComponent(win, "scroll", "scroll");
          },
        },
        { type: "separator" as const },
        ...getUserComponents().map((component) => ({
          label: component.name,
          click: () => TopMenu.pasteUserComponent(win, component),
        })),
        {
          label: "Add/Remove…",
          click: () => UserComponentsWindow.open(win, () => TopMenu.rebuildMenu(win)),
        },
      ]
    };
    let textsMenu = {
      label: "Texts",
      submenu: [
        {
          label: "Undo",
          role: "undo"

        },
        { label: "Redo", role: "redo" },
        { type: "separator" },
        {
          label: "Cut",
          role: "cut"

        },
        //add select all cmd+a
        {
          label: "Select All",
        },
        {
          label: "Copy",
          role: "copy",

        },
        {
          label: "Paste",
          role: "paste"
        },
        {
          label: "Default Font",
          submenu: this.createFontSelectionMenu(win, "Default Font"),

        }

      ],
    };
    let resolutionsMenu = {
      label: "Screen Resolutions",
      submenu: [
        {
          label: "Rotate Screen",
          click: () => {
            const dataToSend: MessageData = { message: "rotateScreen" };
            win?.webContents.send("data-from-main", dataToSend);
          },
        },
        { type: "separator" },
        {
          label: "Mobile",
          submenu: this.createResolutionMenu(win, "Mobile"),
        },
        {
          label: "Tablet",
          submenu: this.createResolutionMenu(win, "Tablet"),
        },
        {
          label: "Desktop",
          submenu: this.createResolutionMenu(win, "Desktop"),
        },
        {
          label: "Custom Resolution",
          click: () => {
            if (win) {
              const dataToSend: MessageData = { message: "customResolution" };
              win.webContents.send("data-from-main", dataToSend);
              
            }
          },
        }
      ],
    };
    let guidesMenu = {
      label: "Guides",
      submenu: [
        {
          label: "Show Guides",
          click: () => {
            const dataToSend: MessageData = { message: "showGuides" };
            win?.webContents.send("data-from-main", dataToSend);
          },
        },
        {
          label: "Hide Guides",
          click: () => {
            const dataToSend: MessageData = { message: "hideGuides" };
            win?.webContents.send("data-from-main", dataToSend);
          },
        },
        {
          label: "Add Horizontal Guide",
          click: () => {
            const dataToSend: MessageData = { message: "addHorizontalGuide" };
            win?.webContents.send("data-from-main", dataToSend);
          },
        },
        {
          label: "Add Vertical Guide",
          click: () => {
            const dataToSend: MessageData = { message: "addVerticalGuide" };
            win?.webContents.send("data-from-main", dataToSend);
          },
        },

        {
          label: "Clear Guides",
          click: () => {
            const dataToSend: MessageData = { message: "clearGuides" };
            win?.webContents.send("data-from-main", dataToSend);
          },
        },
        {
          label: "Show Asset Guides",
          type: "checkbox",
          checked: this.showAssetGuides,
          click: (menuItem: { checked: boolean; }) => {
            this.showAssetGuides = menuItem.checked; // keeps in sync
            const dataToSend: MessageData = { message: "showAssetGuides", payload: { val: this.showAssetGuides } };
            win?.webContents.send("data-from-main", dataToSend);
          }
        }
      ],
    };

    let zImportersMenu = {
      label: "zImporter",

      submenu: [

        {
          label: "Help",
          click: () => { shell.openExternal("https://zstudiosltd.com/z-importer"); }
        },
         { type: "separator" },

        {
          label: "Phaser",
          submenu: [
            {
              label: "Documentation",
              click: () => { shell.openExternal("https://zstudiosltd.com/docs/phaser/index.html"); }
            },
            {
              label: "Importer",
              click: () => { shell.openExternal("https://github.com/zStudiosLTD/zImporter_Phaser"); }
            }
          ],
          
        },
        {
          label: "HTML",
          submenu: [
            {
              label: "Documentation",
              click: () => { shell.openExternal("https://zstudiosltd.com/docs/html/index.html"); }
            },
            {
              label: "Importer",
              click: () => { shell.openExternal("https://github.com/zStudiosLTD/zImporter_html"); }
            }
          ]
        },
        {
          label: "Pixi 8",
          submenu: [
            {
              label: "Documentation",
              click: () => { shell.openExternal("https://zstudiosltd.com/docs/pixi/index.html"); }
            },
            {
              label: "Importer",
              click: () => { shell.openExternal("https://github.com/zStudiosLTD/zImporter_PIXI8"); }
            }
          ]
        },
        {
          label: "Pixi 7",
          submenu: [
            {
              label: "Documentation",
              click: () => { shell.openExternal("https://zstudiosltd.com/docs/pixi/index.html"); }
            },
            {
              label: "Importer",
              click: () => { shell.openExternal("https://github.com/zStudiosLTD/zImporter_PIXI7"); }
            }
          ]
        },
      
    ]};

    let menuTemplate: Electron.MenuItemConstructorOptions[] = [zStudioMenu];

    if (this.currentWebviewType === "scene") {
      menuTemplate.push(importMenu as any);
      menuTemplate.push(panelsMenu as any);
      menuTemplate.push(selectionMenu as any);
      menuTemplate.push(componentsMenu);
      menuTemplate.push(textsMenu as any);
      menuTemplate.push(resolutionsMenu as any);
      menuTemplate.push(guidesMenu as any);
      
    }
    menuTemplate.push(zImportersMenu as any);
    menuTemplate.push({
      //about panel
      label: "Help",
      submenu: this.createHelpMenu(win),
    });
    return menuTemplate;
  }

  static getRecentSubMenu(win: BrowserWindow):
    Electron.MenuItemConstructorOptions[] | Electron.Menu | undefined {
    //DebugUtils.log("getRecentSubMenu");
    let pastScenes = PastFiles.getFiles();
    let menu: any = [];
    if (pastScenes) {
      for (let i = 0; i < pastScenes.length; i++) {
        menu[i] = {
          label: pastScenes[i],
          click: () => {
            FileUtils.loadScene(pastScenes[i], win, (data: SceneData) => {
              TopMenu.selectedResolution = { width: data.resolution.x, height: data.resolution.y };
              DebugUtils.log("selectedResolution", TopMenu.selectedResolution);
              data.scenePath = pastScenes[i];
              const dataToSend: MessageData = { message: "sceneLoaded", payload: data, fileName: pastScenes[i].slice(-50) };
              win.webContents.send("data-from-main", dataToSend);
              Analytics.trackSceneOpened();
            });
            //DebugUtils.log("Open Recent File 1 clicked");
          },
        };
      }
    }
    //DebugUtils.log("menu", menu);
    return menu;
  }

  static createHelpMenu(win: BrowserWindow): any[] {
    let res = [];
    if (!app.isPackaged) {
      res.push({
        label: "Dev Tools",
        click: () => {
          const dataToSend: MessageData = { message: "openDevTools" };
          win.webContents.send("data-from-main", dataToSend);
          win?.webContents.openDevTools();
        },
      });
    }
    res.push({
      label: "About",
      click: () => {
        if (win) {
          const dataToSend: MessageData = { message: "displayAbout" };
          win.webContents.send("data-from-main", dataToSend);
        }
      },
    });
    res.push({
      // Anonymous usage statistics (Google Analytics). See README / privacy policy.
      label: "Send Anonymous Usage Statistics",
      type: "checkbox",
      checked: Analytics.isUserEnabled(),
      enabled: ManagedPolicy.telemetryAllowed(), // greyed out when the organisation turned it off
      click: (item: Electron.MenuItem) => Analytics.setUserEnabled(item.checked),
    });
    res.push({
      label: "Privacy Policy",
      click: () => { shell.openExternal("https://zstudiosltd.com/privacy"); },
    });
    res.push({
      label: "Connect AI (MCP)",
      click: () => {
        if (win) {
          if (!LicenseFeaturesManager.hasFeature("mcpServer")) {
            win.webContents.send("data-from-main", { message: "upgradeRequired", payload: { feature: "mcpServer" } } as MessageData);
            return;
          }
          const dataToSend: MessageData = { message: "displayMcpSetup" };
          win.webContents.send("data-from-main", dataToSend);
        }
      },
    });
    // Skill libraries only feed the MCP server, so hide them on plans without it.
    if (LicenseFeaturesManager.hasFeature("mcpServer")) {
      res.push({
        label: "AI Skill Libraries…",
        click: () => SkillLibrariesWindow.open(win),
      });
    }


    res.push({
      label: "Learn",
      click: () => {
        if (win) {
          const dataToSend: MessageData = { message: "displayLearn" };
          win.webContents.send("data-from-main", dataToSend);
        }
      },
    });
    res.push({
      label: "Welcome",
      click: () => {
        if (win) {
          const dataToSend: MessageData = { message: "displayWelcome" };
          win.webContents.send("data-from-main", dataToSend);
        }
      },
    });
    res.push({
      label: "Photohshop importer",
      click: () => {
        if (win) {
          let url = "https://github.com/EsotericSoftware/spine-scripts/tree/master/photoshop";

          const dataToSend: MessageData = { message: "open_site", payload: url };
          win.webContents.send("data-from-main", dataToSend);
        }
      }
    });
    res.push({
      label: "SWF Import Instructions",
      click: () => {
        shell.openExternal("https://github.com/zStudiosLTD/FlashToZStudio");
      }
    });
    
    res.push({
      label: "Interactions and Hot Keys",
      click: () => {
        if (win) {
          const dataToSend: MessageData = { message: "displayHotKeys" };
          win.webContents.send("data-from-main", dataToSend);
        }
      },
    });
    res.push({
      label: "Open AI Images Folder",
      click: () => {
        const aiImagesDir = path.join(app.getPath("userData"), "ai_images");
        // Create directory if it doesn't exist
        if (!fs.existsSync(aiImagesDir)) {
          fs.mkdirSync(aiImagesDir, { recursive: true });
        }
        // Open in system file manager
        shell.openPath(aiImagesDir);
      },
    });
    if (!process.mas) {
      res.push({
        label: "Check for Updates",
        enabled: ManagedPolicy.autoUpdateAllowed(), // IT deploys updates under enterprise policy
        click: () => {
          AuthManager.runCheckUpdateFlow(win, app.getVersion(), true);
        },
      });
    }

    return res;
  }

  static compareResolutions(res1: { width: number, height: number }, res2: { width: number, height: number }): boolean {
    if (res1.width === res2.width && res1.height === res2.height) {
      return true;
    }
    else if (res1.width === res2.height && res1.height === res2.width) {
      return true;
    }
    return false;
  }

  static createResolutionMenu(
    win: BrowserWindow,
    category: ResolutionCategory
  ): ResolutionMenuItem[] {
    return this.resolutions[category].map((res: Resolution) => ({
      label: res.label,
      type: "radio",
      checked: TopMenu.compareResolutions(TopMenu.selectedResolution || { width: 0, height: 0 }, res.value),
      click: () => {
        TopMenu.selectedResolution = res.value;
        //DebugUtils.log(
        //  `Selected Resolution: ${res.value.width}x${res.value.height}`
        //);
        if (win) {
          const dataToSend: MessageData = {
            message: "setResolution",
            payload: res.value,
          };
          win.webContents.send("data-from-main", dataToSend);
        }
        
        let m = TopMenu.getMenu(win!);
        const menu = Menu.buildFromTemplate(m);
        Menu.setApplicationMenu(menu);
      },
    }));
  }

  static createFontSelectionMenu(
    win: BrowserWindow,
    category: string
  ): Electron.MenuItemConstructorOptions[] {
    let fontsMenu: Electron.MenuItemConstructorOptions[] = [];
    if (!FontRetriever.availableFonts) {
      return fontsMenu;
    }
    FontRetriever.availableFonts.forEach((fontName: string) => {
      fontsMenu.push({
        label: fontName,
        type: "radio",
        checked: FontRetriever.defaultFont === fontName,
        click: async () => {
          if (win) {

            const defaultFontObject = await FileUtils.loadDefaultFont();
            defaultFontObject.fontFamily = fontName;
            FileUtils.saveDefaultFont(defaultFontObject);
            FontRetriever.defaultFont = fontName;
            const dataToSend: MessageData = {
              message: "defaultFont",
              payload: defaultFontObject,
            };
            win.webContents.send("data-from-main", dataToSend);
          }
        },
      });
    });

    return fontsMenu;
  }

  private static pasteComponent(win: BrowserWindow, kind: ComponentKind, analyticsName: string) {
    const data = Components.load(kind, win);
    if (data) {
      SceneManagementSender.sendPasteComponent(data);
      Analytics.trackComponentCreated(analyticsName);
    }
  }

  private static pasteUserComponent(win: BrowserWindow, component: UserComponent) {
    // The menu is built from a scan at launch, and the file may have changed since.
    if (!isUsableComponentFile(component.filePath)) {
      invalidateUserComponents();
      TopMenu.rebuildMenu(win);
      dialog.showMessageBox(win, {
        type: "error",
        message: `"${component.name}" can't be used`,
        detail: `It's missing or is no longer a valid zStudio scene, so it has been taken off the menu:\n${component.filePath}`,
      });
      return;
    }
    const data = Components.loadFile(component.filePath, win);
    if (data) {
      SceneManagementSender.sendPasteComponent(data);
      Analytics.trackComponentCreated("user_component");
    }
  }

  static rebuildMenu(win: BrowserWindow) {
    Menu.setApplicationMenu(Menu.buildFromTemplate(TopMenu.getMenu(win)));
  }
}
