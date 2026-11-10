export type PostMessageType = "open_site" | "restartAndInstallUpdate" | "lowerChildIndex" | "raiseChildIndex" | "setVersion" |
    "updateDownloaded" | "updateAvailable" | "displayHotKeys" | "displayLearn" | "displayAbout" | "wrapSelection" |
    "rotateScreen" | "createParticle" | "createText" | "createContainer" | "alignToPivot" | "multiSelectPivotResets" | "enterOpenAiKey" | "saveOpenAiKey" | "openApiKeySet" |
    "pasteAssetsToClipboard" | "pasteComponent" | "copyAssetsToClipboard" | "deleteSelection" | "duplicateTemplate" | "breakSelection" | "imageGenerationFailed" |
    "pasteSelection" | "copySelection" | "selectAll" | "cutSelection" | "undo" | "redo" | "panelPositionsLoaded" | "showPanel" | "imagePrompt" |
    "imageImported" | "saveScene" | "saveSceneTest" | "sceneLoaded" | "newCanvas" | "installPixiDevTools" | "unsaved_changes" |
    "openDevTools" | "copyAssetComplete" | "checkDraggedFiles" | "loadParticle" | "loadSpine" | "loadImageOrVideo" | "clearClipboard" |
    "savedScene" | "savedSceneTest" | "panelPositions" | "rendererLoaded" | "releaseVersion" | "helpContent" | "loadBitmapFont" | "blockerPopup" |
    "setResolution" | "contextParams" | "appUpdating" | "sceneSaved" | "customResolution" | "showGuides" | "hideGuides" | "showAssetGuides" |
    "addHorizontalGuide" | "addVerticalGuide" | "clearGuides" | "pastScenes" | "displayWelcome" | "retrievePastScenes" | "removePastScene" | "hotkeysContent" | "displayImportInstructions" | "refreshWelcomeThumbnails" |
    "openScene" | "requestNewScene" | "openImageReplaceDialog" | "imageReplacementSelected" | "defaultFont" | "updateDefaultFontData" | "webview-shown" | "savePastedImages" | "openExampleScene" |
    "aiHierarchyPrompt" | "aiHierarchyResult" | "aiHierarchyFailed" |
    "trimImage" | "trimImageComplete" |
    "openStyleSourceImageDialog" | "styleSourceImageSelected" |
    "reskinSelection" | "reskinImageReady" | "reskinComplete" | "reskinFailed" |
    "loginWithOAuth" | "logout" | "openAuthWindow" | "getAuthStatus" | "authStatusChanged" |
    "getCreditsBalance" | "creditsBalance" | "buyCredits" | "insufficientCredits" |
    "getCreditPacks" | "creditPacksLoaded" | "getAiPrices" | "aiPricesLoaded" |
    "emailLogin" | "registerUser" | "authError" | "forgotPassword" | "forgotPasswordError" | "forgotPasswordSent" | "convertSwf" |
    "licenseFeatures" | "upgradeRequired" |  "authRequired" |  "logoutFromAuthWindow" | 
    "displayMcpSetup" | "mcpPortReady" | "proFeatures" |
    "chatMessage" | "chatStop" | "chatClear" | "chatRequestFileAttach" |
    "chatToken" | "chatDone" | "chatError" | "chatToolCall" | "chatFileAttached" |
    "toggleAiChat" |
    "importAnimatedSprite" | "openAnimatedSpriteFrameDialog" | "animatedSpriteFramesSelected" |
    "generateValidationFile" | "validationFileGenerated" | "attachValidationFile" | "validationFileAttached" |
    "runSceneValidation" |
    "debugTriggerUpgradeModal" |
    "reloadAllImages" |
    "getLocalImageModels" | "localImageModels" | "localImageProgress" |
    "rendererError" | "sceneTabReady";

export interface MessageData {
    message: PostMessageType;
    payload?: any;
    webContentsId?: number | undefined;
    fileName?: string | undefined;
};
