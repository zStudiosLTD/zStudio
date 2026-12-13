#!/usr/bin/env node
// Writes a CycloneDX SBOM (software bill of materials) of what ships in zStudio:
// the production npm dependencies, plus Electron (a devDependency in package.json, but
// its runtime, Chromium and Node.js, is bundled into every installer).
//
//   npm run sbom                      → dist/zStudio-sbom.cdx.json
//   node scripts/generate-sbom.js out.json
//
// The release workflow attaches it to every GitHub release, with SHA256SUMS.txt.
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const out = path.resolve(root, process.argv[2] || "dist/zStudio-sbom.cdx.json");
fs.mkdirSync(path.dirname(out), { recursive: true });

const bin = path.join(root, "node_modules", ".bin", process.platform === "win32" ? "cyclonedx-npm.cmd" : "cyclonedx-npm");
execFileSync(bin, ["--omit", "dev", "--output-format", "JSON", "--output-file", out], { cwd: root, stdio: "inherit", shell: process.platform === "win32" });

const bom = JSON.parse(fs.readFileSync(out, "utf-8"));
const electron = require(path.join(root, "node_modules", "electron", "package.json")).version;
const ref = `pkg:npm/electron@${electron}`;
if (!bom.components.some((c) => c.name === "electron")) {
    bom.components.push({
        type: "framework",
        name: "electron",
        version: electron,
        purl: ref,
        "bom-ref": ref,
        description: "Runtime bundled in the app (includes Chromium and Node.js)",
        licenses: [{ license: { id: "MIT" } }],
    });
}
fs.writeFileSync(out, JSON.stringify(bom, null, 2));
console.log(`SBOM: ${bom.components.length} components (Electron ${electron}) → ${path.relative(root, out)}`);
