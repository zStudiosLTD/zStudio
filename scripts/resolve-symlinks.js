/**
 * Resolves all symlinks in assets/tools/FlashToOutput.app in-place.
 * Run once: node scripts/resolve-symlinks.js
 * After running, commit the result — no symlinks will ever enter the asar.
 */
const fs = require("fs");
const path = require("path");

function resolveSymlinksRecursive(dir) {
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
      console.log("resolved:", fullPath);
    } else if (lstat.isDirectory()) {
      resolveSymlinksRecursive(fullPath);
    }
  }
}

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

const target = path.join(__dirname, "..", "assets", "tools", "FlashToOutput.app");
if (!fs.existsSync(target)) {
  console.log("Not found:", target);
  process.exit(1);
}
resolveSymlinksRecursive(target);
console.log("Done — all symlinks resolved in assets/tools/FlashToOutput.app");
