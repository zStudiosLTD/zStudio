/*
  git tag v1.0.3
  git push origin v1.0.3

  git tag -d v1.0.3
  git push --delete origin v1.0.3


  WE CAN NOT UPDATE ELECTRON BECAUSE THEY CANCELED THE ABILITY TO DRAG IN FILES!! THERE IS NO MORE ACCESS TO file.path
*/


interface UpdateInfo {
  version: string;
  files: Array<{ name: string; url: string; sha512: string; size: number }>;
  path: string;
  releaseName?: string;
  releaseNotes?: string;
  releaseDate?: string;
}

interface AutoUpdaterError {
  message: string;
  name?: string;
  stack?: string;
  code?: string | number;
  [key: string]: any;
}

interface DownloadProgress {
  bytesPerSecond: number;
  percent: number;
  total: number;
  transferred: number;
}

import {
  app,
  BrowserWindow,
  clipboard,
  ipcMain,
  Menu,
  protocol,
  screen,
  session,
  shell,
  webContents
} from "electron";

import * as path from "path";
import * as http from "http";
import * as os from "os";
import { FileUtils } from "./electron/FileUtils";
import { PastFiles } from "./electron/PastFiles";
import { PopupWindow } from "./electron/PopupWindow";
import { TopMenu } from "./electron/TopMenu";
import { DebugUtils } from "./DebugUtils";
import { AiImageInterface, ParticleData, PhotoshopSceneData, SceneData, SpineData, ZStudioParams, LicenseFeatures } from "./Interfaces";
import { AppUpdater } from "./electron/AppUpdater";
import { MessageData } from "./electron/PostMessageTypes";
import crypto from 'crypto';
import { PhotoshopToZStudioConverter } from "./renderer/utils/PhotoshopToZStudioConverter";
import { FontRetriever } from "./electron/FontRetriever";
import { Analytics } from "./electron/Analytics";
import { ServerValidator, VersionStatus } from "./electron/ServerValidator";
import { isOfficialBuild } from "./electron/BuildConfig";
import { ExporterResult } from "./renderer/exporter/SceneExporter";
import { LeonardoImageGeneration, GEMINI_V2_MODEL_ID, GPT_IMAGE_V2_MODEL_ID } from "./electron/ai/LeonardoImageGeneration";
import { AiHierarchyGeneration } from "./electron/ai/AiHierarchyGeneration";
import { AuthManager } from "./electron/auth/AuthManager";
import { AuthWindow } from "./electron/auth/AuthWindow";
import { AiManager } from "./electron/ai/AiManager";
import { AuthMessagesHandler } from "./electron/messages/AuthMessagesHandler";
import { AIMessagesHandler } from "./electron/messages/AIMessagesHandler";
import { SceneManagementHandler } from "./electron/messages/SceneManagementHandler";
import { AuthMessageSender } from "./electron/auth/AuthMessageSender";
import { LicenseFeaturesManager } from "./electron/LicenseFeaturesManager";
import { SceneManagementSender } from "./electron/SceneManagementSender";
import { MainWatermark } from "./electron/MainWatermark";
import { McpServer, handleMcpReply } from "./electron/McpServer";
import { AiChatHandler } from "./electron/messages/AiChatHandler";
import { CrashReporter } from "./electron/CrashReporter";
const log = require('electron-log');
log.transports.file.level = 'info';
////autoUpdater.logger = log;

const fs = require("fs");
const fsp = require("fs").promises;
require('dotenv').config();
app.setName("zStudio");
app.commandLine.appendSwitch('js-flags', '--jitless');
app.commandLine.appendSwitch("disable-accelerated-video-decode");
app.commandLine.appendSwitch("disable-accelerated-mjpeg-decode");
// Workaround for Electron 31.7.7 font rendering crash (use-after-free in fontations)
app.commandLine.appendSwitch('disable-font-subpixel-positioning');
app.commandLine.appendSwitch('disable-features', 'FontAccess');



//npm run build-and-start

let win: BrowserWindow | null = null;
let mcpServerInstance: import("./electron/McpServer").McpServer | null = null;
const sessionStart = Date.now();
let isQuitting = false;

const pixiDevtoolsExtensionPath = path.join(
  __dirname,
  "../extensions/pixiDevtools/2.9.2_0"
);

let versionStatus = VersionStatus.VALID;//APP_DOWN | CLIENT_OFFLINE | VERSION_BLOCKED | VALID
// Open source: a notice from config.json shown once, never a lock-out.
let serverNotice: VersionStatus | null = null;

process.on("uncaughtException", (error: Error) => {
  CrashReporter.report("main-uncaughtException", { message: error.message, stack: error.stack, name: error.name });
});

process.on("unhandledRejection", (reason: unknown) => {
  const err = reason instanceof Error ? reason : new Error(String(reason));
  CrashReporter.report("main-unhandledRejection", { message: err.message, stack: err.stack, name: err.name });
});


// Register zstudio:// as a deep-link protocol (used for OAuth callbacks).
// Must be called before app.whenReady().
// In dev mode, pass the app path explicitly so macOS routes to THIS instance
// rather than any other Electron project on the machine.
if (process.defaultApp) {
  app.setAsDefaultProtocolClient("zstudio", process.execPath, [path.resolve(process.argv[1])]);
} else {
  app.setAsDefaultProtocolClient("zstudio");
}

// On Windows / Linux only one app instance should handle deep links.
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}




ipcMain.on("data-from-browser", (event, data: MessageData) => {
  _handleDataFromBrowser(event, data).catch((err) => {
    console.error("[ipc data-from-browser] Unhandled error:", err);
  });
});

async function _handleDataFromBrowser(event: Parameters<Parameters<typeof ipcMain.on>[1]>[0], data: MessageData): Promise<void> {
  if (data.message === "rendererError") {
    CrashReporter.report(data.payload?.source ?? "renderer", data.payload);
    return;
  }
  // A scene tab is shown and listening — lets MCP new_scene/load_scene return only once it is
  if (data.message === "rendererLoaded" || data.message === "sceneTabReady") {
    mcpServerInstance?.notifySceneTabReady();
    if (data.message === "sceneTabReady") return;
  }
  // ── End auth messages ─────────────────────────────────────────────────────

  if (versionStatus !== VersionStatus.VALID) {
    return;
  }
  AuthMessagesHandler.handle(data, win);
  AIMessagesHandler.handle(data, win);
  SceneManagementHandler.handle(data, win);
  AiChatHandler.handle(data, win);
  // ── Auth messages — bypass version check ──────────────────────────────────

  if (data.message === "openDevTools") {
    if (!app.isPackaged) {
      const dataToSend: MessageData = {
        message: "openDevTools",
      };
      win?.webContents.send("data-from-main", dataToSend);
    }

    //win?.webContents.openDevTools();
  }
  if (data.message === "debugTriggerUpgradeModal") {
    if (!app.isPackaged) {
      // Replays the real "upgradeRequired" notification a locked feature gate sends,
      // so the actual production HTML upgrade modal (index.html) can be previewed on demand.
      const dataToSend: MessageData = {
        message: "upgradeRequired",
        payload: { feature: data.payload?.feature ?? "aiGeneration" },
      };
      win?.webContents.send("data-from-main", dataToSend);
    }
  }
  if (data.message === "installPixiDevTools") {
    const { webContentsId } = data;
    if (typeof webContentsId === "number") {
      const target = webContents.fromId(webContentsId);
      if (target) {
        target.session.loadExtension(pixiDevtoolsExtensionPath, {
          allowFileAccess: true,
        });
        DebugUtils.log("Pixi DevTools installed for webview:", webContentsId);
      }
    }
  }
}


//this is the startup funciton. it loads up the window and handles the auth flow on app launch
async function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;

  win = new BrowserWindow({
    width: width,
    height: height,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true
    },
    icon: path.join(__dirname, "assets", "logo.webp"),
    // macOS: after dropping a file from Finder the window is inactive, and by default the
    // first click only activates it — so clicking the just-imported asset did nothing.
    acceptFirstMouse: true,
  });
  AuthMessageSender.setWindow(win);
  LicenseFeaturesManager.setWindow(win);
  SceneManagementSender.setWindow(win);
  MainWatermark.setWindow(win);

  win.on("closed", () => {
    win = null;
  });

  win.webContents.on("render-process-gone", (event, details) => {
    CrashReporter.report("render-process-gone", {
      message: `Renderer process gone: ${details.reason}`,
      reason: details.reason,
      exitCode: details.exitCode,
    });
  });

  if (app.isPackaged) {
    win.webContents.on("before-input-event", (event, input) => {
      if (input.key === "F12" || (input.control && input.shift && input.key === "I")) {
        event.preventDefault();
      }
    });
    win.webContents.on("devtools-opened", () => {
      win?.webContents.closeDevTools();
    });
  }

  app.on("window-all-closed", () => {
    // if (process.platform !== 'darwin') {
    app.quit();
    //}
  });

  // Load PIXI DevTools Extension
  try {
    await session.defaultSession.loadExtension(pixiDevtoolsExtensionPath, {
      allowFileAccess: true,
    });
    //DebugUtils.log("✅ PIXI extension loaded successfully");
  } catch (err) {
    console.error("❌ Failed to load PIXI extension:", err);
  }

  // Load your app
  win.loadFile(path.join(__dirname, "index.html"));

  // ── Auth + license flow on startup (runs when index.html finishes loading) ──
  win.webContents.once("did-finish-load", async () => {
    await AuthManager.checkUserAuthOnStartup(win);
    AuthManager.runCheckUpdateFlow(win); // fire-and-forget: server decides whether to offer update
    // Send proFeatures immediately so the welcome screen upgrade modal is populated
    const proFeaturesPath = FileUtils.getAssetPath("proFeatures.json");
    fs.readFile(proFeaturesPath, "utf-8", (err: NodeJS.ErrnoException | null, data: string) => {
      if (!err) {
        win!.webContents.send("data-from-main", { message: "proFeatures", payload: JSON.parse(data) });
      }
    });
  });
  // ── End auth + license flow ───────────────────────────────────────────────

  ipcMain.on("show-context-menu", (event) => {
    const menu = Menu.buildFromTemplate([
      { role: "undo" },
      { role: "redo" },
      { type: "separator" },
      { role: "cut" },
      { role: "copy" },
      { role: "paste" },
      { role: "delete" },
      { type: "separator" },
      { role: "selectAll" },
    ]);
    menu.popup();
  });



  /* */

}


app.whenReady().then(async () => {
  FileUtils.deleteLegacyChatApiKeys();

  await protocol.handle("local", async (request) => {
    try {
      const url = new URL(request.url);
      const filePath = path.join(__dirname, url.pathname);

      // Check if the path is a valid file
      if (!fs.existsSync(filePath) || fs.lstatSync(filePath).isDirectory()) {
        throw new Error(`File not found or is a directory: ${filePath}`);
      }

      return new Response(fs.readFileSync(filePath), {
        headers: { "Content-Type": "text/html" },
      });
    } catch (error) {
      console.error("Failed to load local file:", error);
      return new Response("File Not Found", { status: 404 });
    }
  });
  ipcMain.on("mcp-reply", handleMcpReply);

  //do not check server if this is a build version
  await createWindow();
  mcpServerInstance = new McpServer();

  const startMcpIfEnabled = () => {
    if (mcpServerInstance && !mcpServerInstance.isRunning() && LicenseFeaturesManager.hasFeature("mcpServer")) {
      mcpServerInstance.start(win!);
      // Give the server a tick to bind before reading the port
      setTimeout(() => {
        const port = mcpServerInstance!.getPort();
        if (port) AiChatHandler.setMcpPort(port);
      }, 500);
    }
  };

  LicenseFeaturesManager.onFeaturesChanged = () => {
    startMcpIfEnabled();
    // Plan-dependent menu items (e.g. AI Chat) follow the current license.
    AuthManager.rebuildMenu(win);
  };

  // Start immediately if cached features already grant access
  startMcpIfEnabled();

  if (app.isPackaged) {
    // Open source: config.json can only *warn*, never lock anyone out of their
    // own editor. Offline, "app down" and "version blocked" all keep the app
    // working; the latter two show a dismissible notice.
    const serverStatus = await ServerValidator.validateServer();
    if (serverStatus === VersionStatus.APP_DOWN || serverStatus === VersionStatus.VERSION_BLOCKED) {
      serverNotice = serverStatus;
    }
    versionStatus = VersionStatus.VALID;
  }

  try {
    await FontRetriever.getCurrentFonts(win!);
  }
  catch (error) {
    DebugUtils.log("Error initializing past scenes or fonts:", error);
  }
  finally {
    if (versionStatus == VersionStatus.VALID) {
      let m = TopMenu.getMenu(win!);
      const menu = Menu.buildFromTemplate(m);
      Menu.setApplicationMenu(menu);
    }
  }

  Analytics.trackAppOpen();

  // Notices from zstudiosltd.com are for official builds only, never forks.
  if (serverNotice !== null && isOfficialBuild()) {

    let txt = "";
    if (serverNotice === VersionStatus.APP_DOWN) {
      txt = "<p>zStudio's online services (sign-in and cloud AI) are temporarily unavailable. Everything else keeps working.</p>";
    }
    else if (serverNotice === VersionStatus.VERSION_BLOCKED) {
      txt = "<p>This version of zStudio has a known problem. We recommend updating from <a href=\"https://zstudiosltd.com\">zstudiosltd.com</a>. You can keep working in the meantime.</p>";
    }

    const dataToSend: MessageData = {
      message: "blockerPopup",
      payload: txt
    };
    win!.webContents.send("data-from-main", dataToSend);

  }
  else {
    // Auth flow is triggered from rendererLoaded once the renderer is ready.
  }

  // Updates: AuthManager.runCheckUpdateFlow → server /check-update, falling back to latest-release.json.
  // No separate direct check needed.

});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", (event) => {
  // Electron kills the process shortly after this handler returns, which was
  // cutting off the analytics request mid-flight. Defer the actual quit until
  // the (timeout-bounded) send finishes, then quit for real.
  if (isQuitting) return;
  event.preventDefault();
  isQuitting = true;
  const durationSeconds = Math.round((Date.now() - sessionStart) / 1000);
  Analytics.trackSessionEnd(durationSeconds).finally(() => {
    app.quit();
  });
});

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  // if file is json
  if (filePath.endsWith(".json")) {
    if (win) {
      FileUtils.loadScene(filePath, win, (data: SceneData) => {
        TopMenu.selectedResolution = { width: data.resolution.x, height: data.resolution.y };
        DebugUtils.log("selectedResolution", TopMenu.selectedResolution);
        const dataToSend: MessageData = { message: "sceneLoaded", payload: data, fileName: filePath.slice(-50) };
        win!.webContents.send("data-from-main", dataToSend);
        Analytics.trackSceneOpened();
      });
    }
  }
});

// ─── OAuth deep-link handler (macOS) ─────────────────────────────────────────
// The server redirects to  zstudio://auth?token=JWT  after a successful login.
app.on("open-url", (event, url) => {
  event.preventDefault();
  AuthManager.handleDeepLink(url);
});

// ─── OAuth deep-link via second-instance (Windows / Linux) ───────────────────
app.on("second-instance", (_event, argv) => {
  // Bring the existing window to the foreground
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
  // The deep-link URL is the last argv that starts with "zstudio://"
  const deepLinkUrl = argv.find((arg) => arg.startsWith("zstudio://"));
  if (deepLinkUrl) AuthManager.handleDeepLink(deepLinkUrl);
});


async function generateImage(
  payload: AiImageInterface,
  apiKey: string
): Promise<void> {
  let imagePath: string;

  const isGeminiV2 = payload.modelId === GEMINI_V2_MODEL_ID;
  const isGptImageV2 = payload.modelId === GPT_IMAGE_V2_MODEL_ID;

  // GPT Image 1.5 — v2 API, supports both T2I and image+prompt via image_reference
  if (isGptImageV2) {
    const gptSource =
      payload.sourceImagePath ??
      (payload.sourceImagePaths && payload.sourceImagePaths.length > 0
        ? payload.sourceImagePaths[0]
        : undefined);
    imagePath = await LeonardoImageGeneration.generateImageV2(
      payload.prompt,
      payload.transparentBackground,
      apiKey,
      gptSource,
      payload.initStrength ?? 0.5
    );
  } else if (isGeminiV2) {
    const v2Source =
      payload.sourceImagePath ??
      (payload.sourceImagePaths && payload.sourceImagePaths.length > 0
        ? payload.sourceImagePaths[0]
        : undefined);
    if (v2Source) {
      // Gemini Flash v2 API — structure-preserving image_reference guidance
      imagePath = await LeonardoImageGeneration.styleTransferV2(
        v2Source,
        payload.prompt,
        apiKey,
        payload.initStrength ?? 0.5,
        payload.transparentBackground
      );
    } else {
      // No source image — fall back to v1 T2I with default model
      imagePath = await LeonardoImageGeneration.generateImage(
        payload.prompt,
        payload.width,
        payload.height,
        payload.transparentBackground,
        apiKey,
        undefined  // use DEFAULT_MODEL_ID inside generateImage
      );
    }
  } else if (payload.sourceImagePaths && payload.sourceImagePaths.length > 0) {
    // Multi-image inspiration
    imagePath = await LeonardoImageGeneration.styleTransferMulti(
      payload.sourceImagePaths,
      payload.prompt,
      apiKey,
      payload.initStrength ?? 0.35,
      payload.modelId,
      payload.transparentBackground
    );
  } else if (payload.sourceImagePath) {
    // Style-transfer (image-to-image)
    imagePath = await LeonardoImageGeneration.styleTransfer(
      payload.sourceImagePath,
      payload.prompt,
      apiKey,
      payload.initStrength ?? 0.35,
      payload.modelId,
      payload.transparentBackground
    );
  } else {
    // Text-to-image
    imagePath = await LeonardoImageGeneration.generateImage(
      payload.prompt,
      payload.width,
      payload.height,
      payload.transparentBackground,
      apiKey,
      payload.modelId
    );
  }

  if (!imagePath) {
    const dataToSend: MessageData = {
      message: "imageGenerationFailed"
    };
    win!.webContents.send("data-from-main", dataToSend);
    return;
  }
  const dataToSend: MessageData = {
    message: "loadImageOrVideo",
    payload: [imagePath, "imageGenerationReady"]
  };
  win!.webContents.send("data-from-main", dataToSend);
}



/*
app.on('ready', createWindow);
app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
    }
});
*/
