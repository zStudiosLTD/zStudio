/**
 * afterSign hook for electron-builder.
 *
 * FlashToOutput.app is signed in afterPack[universal] — BEFORE the main
 * zStudio.app bundle is sealed by electron-builder's codesign step.
 * This ensures the outer bundle's CodeResources captures the correct
 * (already-signed) state of app.asar.unpacked/bin/assets/tools/FlashToOutput.app.
 *
 * Re-signing FlashToOutput.app here (after the seal) would invalidate
 * zStudio.app's CodeResources and cause notarytool to reject every inner binary
 * with "The signature of the binary is invalid." — so we do nothing here.
 */

const fs = require("fs");
const path = require("path");

exports.default = async function afterSign(context) {
  console.log("afterSign: invoked, platform =", context.electronPlatformName, "appOutDir =", context.appOutDir);

  // Windows: restore AIR binaries that were hidden from signing in afterPack.
  if (context.electronPlatformName === "win32") {
    const winTool = path.join(
      context.appOutDir, "resources", "app.asar.unpacked",
      "bin", "assets", "tools", "FlashToOutput_win"
    );
    if (fs.existsSync(winTool)) {
      renameAirBinaries(winTool, true);
      console.log("afterSign [win]: restored AIR binaries");
    }
    return;
  }

  console.log("afterSign: FlashToOutput.app was signed in afterPack[universal] — nothing to do here.");
};

function renameAirBinaries(dir, restore) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (fs.statSync(full).isDirectory()) {
      renameAirBinaries(full, restore);
    } else if (!restore && (entry.endsWith(".exe") || entry.endsWith(".dll"))) {
      fs.renameSync(full, full + ".nosign");
    } else if (restore && entry.endsWith(".nosign")) {
      fs.renameSync(full, full.slice(0, -".nosign".length));
    }
  }
}
