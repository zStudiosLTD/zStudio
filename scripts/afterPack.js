/**
 * afterPack hook for electron-builder.
 *
 * The wrong-platform tool is already excluded from each build via per-platform
 * "files" exclusions in package.json, so it never enters the asar.
 *
 * This hook's only job on macOS:
 *   Resolve all symlinks inside FlashToOutput.app into real files so that
 *   @electron/universal's asar merger doesn't hit EEXIST when it encounters
 *   the same symlinks in both the x64 and arm64 packages.
 *
 * Note: the source FlashToOutput.app has no symlinks (flat copies of the
 * Adobe AIR framework). afterSign restores the proper symlink structure after
 * the universal merge, so codesign can sign the framework correctly.
 */

const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

// electron-builder Arch enum values (from builder-util/out/arch.js)
const Arch = { ia32: 0, x64: 1, armv7l: 2, arm64: 3, universal: 4 };

exports.default = async function afterPack(context) {
  const platform = context.electronPlatformName;
  const arch = context.arch;

  // Windows: rename AIR binaries so electron-builder doesn't over-sign them.
  // (Adobe AIR verifies its own internal signatures; re-signing breaks the license check.)
  if (platform === "win32") {
    const winTool = path.join(
      context.appOutDir, "resources", "app.asar.unpacked",
      "bin", "assets", "tools", "FlashToOutput_win"
    );
    if (fs.existsSync(winTool)) {
      renameAirBinaries(winTool, false);
      console.log("afterPack [win]: hid AIR binaries from signing");
    }
    return;
  }

  // Only needed for macOS builds.
  if (platform !== "darwin") return;

  const appName = context.packager.appInfo.productFilename;
  const macTool = path.join(
    context.appOutDir,
    `${appName}.app`,
    "Contents",
    "Resources",
    "app.asar.unpacked",
    "bin",
    "assets",
    "tools",
    "FlashToOutput.app"
  );

  if (!fs.existsSync(macTool)) return;

  if (arch === Arch.universal) {
    // Step 1: restore proper framework symlinks (required for codesign).
    restoreAirFrameworkSymlinks(macTool);
    console.log("afterPack [universal]: restored framework symlinks in FlashToOutput.app");

    // Step 2: sign FlashToOutput.app NOW, before the main bundle is sealed.
    signFlashToOutputApp(macTool);
    console.log("afterPack [universal]: signed FlashToOutput.app with Developer ID");
  } else {
    // For x64 / arm64 individual builds: flatten symlinks to real copies so
    // @electron/universal doesn't hit EEXIST when merging the two builds.
    resolveSymlinksRecursive(macTool);
    console.log(
      `afterPack [${arch === Arch.x64 ? "x64" : "arm64"}]: resolved symlinks in FlashToOutput.app`
    );
  }
};

/**
 * Rename (or restore) all .exe and .dll files inside the FlashToOutput_win
 * folder so electron-builder's Windows code-signing step skips them.
 *
 * hide=true  : foo.exe → foo.exe.nosign  (called in afterPack, before signing)
 * hide=false : foo.exe.nosign → foo.exe  (called in afterSign, after signing)
 */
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

/**
 * Sign FlashToOutput.app with the Developer ID identity, hardened runtime,
 * and a secure timestamp, inside-out:
 *   1. Sign the binary inside Adobe AIR.framework/Versions/1.0/
 *   2. Sign the Adobe AIR.framework bundle
 *   3. Sign the main FlashToOutput binary
 *   4. Sign the FlashToOutput.app bundle (seals Info.plist + CodeResources)
 */
function signFlashToOutputApp(flashApp) {
  const identity =
    process.env.CSC_NAME ||
    process.env.APPLE_SIGNING_IDENTITY ||
    "Developer ID Application: Yonathan Zohar (8U7MH9YFG4)";
  const entitlements = path.resolve(__dirname, "..", "entitlements.plist");

  const sign = (target) => {
    const cmd = `codesign --sign "${identity}" --force --timestamp --options runtime --entitlements "${entitlements}" "${target}"`;
    try {
      execSync(cmd, { stdio: "pipe" });
      console.log("  signed:", path.relative(flashApp, target) || path.basename(target));
    } catch (e) {
      const msg = (e.stderr || e.stdout || e.message || "").toString().trim().split("\n")[0];
      console.warn("  WARN:", path.relative(flashApp, target) || path.basename(target), "-", msg);
    }
  };

  // 1. Sign binary inside versioned framework (must be signed before the bundle).
  const airBinary = path.join(
    flashApp, "Contents", "Frameworks", "Adobe AIR.framework", "Versions", "1.0", "Adobe AIR"
  );
  if (fs.existsSync(airBinary)) sign(airBinary);

  // 2. Sign Adobe AIR.framework bundle.
  const airFramework = path.join(flashApp, "Contents", "Frameworks", "Adobe AIR.framework");
  if (fs.existsSync(airFramework)) sign(airFramework);

  // 3. Sign the FlashToOutput.app bundle last — this seals the main binary
  //    with the proper Info.plist binding and seals all resources.
  sign(flashApp);

  // Verify.
  try {
    execSync(`codesign --verify --deep --strict "${flashApp}"`, { stdio: "pipe" });
    console.log("  verification passed");
  } catch (e) {
    console.warn("  verification warning:", (e.stderr || e.message || "").toString().trim().split("\n")[0]);
  }
}

/**
 * Restore the canonical macOS versioned-framework symlink structure inside
 * Adobe AIR.framework so codesign can sign it as a proper framework bundle.
 *
 *   Adobe AIR.framework/
 *     Adobe AIR    → symlink → Versions/Current/Adobe AIR
 *     Resources    → symlink → Versions/Current/Resources
 *     Versions/
 *       1.0/       (real files)
 *       Current    → symlink → 1.0
 */
function restoreAirFrameworkSymlinks(flashApp) {
  const airFramework = path.join(
    flashApp, "Contents", "Frameworks", "Adobe AIR.framework"
  );
  if (!fs.existsSync(airFramework)) return;

  const versionsDir = path.join(airFramework, "Versions");

  // Versions/Current → symlink → 1.0
  const currentPath = path.join(versionsDir, "Current");
  if (fs.existsSync(currentPath) && !fs.lstatSync(currentPath).isSymbolicLink()) {
    fs.rmSync(currentPath, { recursive: true });
    fs.symlinkSync("1.0", currentPath);
  }

  const rootBinary = path.join(airFramework, "Adobe AIR");
  if (fs.existsSync(rootBinary) && !fs.lstatSync(rootBinary).isSymbolicLink()) {
    fs.unlinkSync(rootBinary);
    fs.symlinkSync(path.join("Versions", "Current", "Adobe AIR"), rootBinary);
  }

  const rootResources = path.join(airFramework, "Resources");
  if (fs.existsSync(rootResources) && !fs.lstatSync(rootResources).isSymbolicLink()) {
    fs.rmSync(rootResources, { recursive: true });
    fs.symlinkSync(path.join("Versions", "Current", "Resources"), rootResources);
  }
}

/**
 * Walk a directory tree and replace every symlink with a real copy of its
 * resolved target (file copy or recursive directory copy).
 */
function resolveSymlinksRecursive(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir)) {
    const fullPath = path.join(dir, entry);
    const lstat = fs.lstatSync(fullPath);
    if (lstat.isSymbolicLink()) {
      const realPath = fs.realpathSync(fullPath);
      fs.unlinkSync(fullPath);
      const realStat = fs.statSync(realPath);
      if (realStat.isDirectory()) {
        copyDirSync(realPath, fullPath);
      } else {
        fs.copyFileSync(realPath, fullPath);
        fs.chmodSync(fullPath, realStat.mode);
      }
    } else if (lstat.isDirectory()) {
      resolveSymlinksRecursive(fullPath);
    }
  }
}

/**
 * Recursively copy a directory, resolving any symlinks along the way.
 */
function copyDirSync(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src)) {
    const srcPath = path.join(src, entry);
    const destPath = path.join(dest, entry);
    const lstat = fs.lstatSync(srcPath);
    if (lstat.isSymbolicLink()) {
      const realPath = fs.realpathSync(srcPath);
      const realStat = fs.statSync(realPath);
      if (realStat.isDirectory()) {
        copyDirSync(realPath, destPath);
      } else {
        fs.copyFileSync(realPath, destPath);
        fs.chmodSync(destPath, realStat.mode);
      }
    } else if (lstat.isDirectory()) {
      copyDirSync(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
      fs.chmodSync(destPath, lstat.mode);
    }
  }
}
