#!/usr/bin/env node
/**
 * Writes THIRD-PARTY-NOTICES.md: the licence of every production dependency
 * that ships inside the app, plus components that do not come from npm.
 *
 * Run after changing dependencies:  node scripts/generate-third-party-notices.js
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const root = path.join(__dirname, "..");
const out = path.join(root, "THIRD-PARTY-NOTICES.md");

// Components that are not npm packages.
const MANUAL = [
    {
        name: "stable-diffusion.cpp",
        version: (fs.readFileSync(path.join(__dirname, "fetch-sd-cpp.js"), "utf-8").match(/const RELEASE = "([^"]+)"/) || [])[1] || "",
        license: "MIT",
        url: "https://github.com/leejet/stable-diffusion.cpp",
        note: "Prebuilt runner downloaded at build time and shipped with the app for local image models.",
        text: fs.readFileSync(path.join(root, "extensions", "pixiDevtools", "LICENSE"), "utf-8")
            .replace(/^PixiJS Devtools[\s\S]*?MIT License/, "MIT License")
            .replace("Copyright (c) 2015 Bob Fanger", "Copyright (c) 2023 leejet"),
    },
    {
        name: "PixiJS Devtools (pixi-inspector)",
        version: "2.9.2",
        license: "MIT",
        url: "https://github.com/bfanger/pixi-inspector",
        note: "Browser extension in extensions/pixiDevtools, loaded in development builds only.",
        text: fs.readFileSync(path.join(root, "extensions", "pixiDevtools", "LICENSE"), "utf-8")
            .replace(/^PixiJS Devtools[\s\S]*?MIT License/, "MIT License"),
    },
];

const LICENSE_FILE = /^(licen[cs]e|copying|notice|spine-license)(\.(md|txt|markdown))?$|^licen[cs]e[-_.]/i;

function collect(node, seen) {
    for (const [name, dep] of Object.entries(node.dependencies || {})) {
        if (!dep.path || dep.missing) continue;
        const key = `${name}@${dep.version}`;
        if (seen.has(key)) continue;
        seen.set(key, { name, version: dep.version, dir: dep.path });
        collect(dep, seen);
    }
}

const tree = JSON.parse(execFileSync("npm", ["ls", "--omit=dev", "--all", "--long", "--json"], {
    cwd: root, encoding: "utf-8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"],
}));
const pkgs = new Map();
collect(tree, pkgs);

const MIT_TEXT = (holder) => `MIT License

Copyright (c) ${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

// The @pixi-spine packages carry no licence file except all-4.0, which ships SPINE-LICENSE.
const spineLicensePath = path.join(root, "node_modules", "@pixi-spine", "all-4.0", "SPINE-LICENSE");
const SPINE_TEXT = fs.existsSync(spineLicensePath) ? fs.readFileSync(spineLicensePath, "utf-8").trim() : "";

const authorName = (a) => (typeof a === "string" ? a : a?.name || "").replace(/\s*<[^>]*>/g, "").replace(/\s*\([^)]*\)/g, "").trim();

const entries = [...pkgs.values()].map(({ name, version, dir }) => {
    const pj = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf-8"));
    let license = pj.license || (pj.licenses || []).map((l) => l.type || l).join(" OR ") || "UNKNOWN";
    if (typeof license === "object") license = license.type || "UNKNOWN";
    const repo = typeof pj.repository === "string" ? pj.repository : pj.repository?.url;
    const files = fs.readdirSync(dir).filter((f) => LICENSE_FILE.test(f)).sort();
    let text = files.map((f) => fs.readFileSync(path.join(dir, f), "utf-8").trim()).join("\n\n");
    if (/SPINE-LICENSE/i.test(license)) license = "Spine Runtimes License";
    if (name === "jszip") license = "MIT (chosen from MIT OR GPL-3.0-or-later)";
    if (!text && name.startsWith("@pixi-spine/")) {
        text = SPINE_TEXT;
        license = "Spine Runtimes License";
    } else if (!text && license === "MIT" && authorName(pj.author)) {
        text = MIT_TEXT(authorName(pj.author));
    }
    return { name, version, license, url: pj.homepage || repo || "", text };
}).sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));

const fence = (t) => "```\n" + t.replace(/```/g, "'''").trim() + "\n```";
let md = `# Third-party notices

zStudio includes the third-party software listed below. Each component is
licensed under its own terms, reproduced here. zStudio's own licence is in
[LICENSE](LICENSE) and [LICENSE-EXCEPTION.md](LICENSE-EXCEPTION.md).

Electron and Chromium ship their own notices inside the app
(LICENSE and LICENSES.chromium.html).

This file is generated by \`scripts/generate-third-party-notices.js\`.

## Summary

| Component | Version | Licence |
|---|---|---|
`;
for (const e of [...MANUAL, ...entries]) md += `| ${e.name} | ${e.version} | ${e.license} |\n`;
md += "\n## Licence texts\n";
for (const e of [...MANUAL, ...entries]) {
    md += `\n### ${e.name} ${e.version}\n\n`;
    md += `Licence: ${e.license}${e.url ? `  \nSource: ${e.url.replace(/^git\+/, "").replace(/\.git$/, "")}` : ""}\n`;
    if (e.note) md += `\n${e.note}\n`;
    md += "\n" + (e.text ? fence(e.text) : `_No licence file in the package; licence declared in package.json: ${e.license}._`) + "\n";
}
fs.writeFileSync(out, md);
const missing = entries.filter((e) => !e.text).map((e) => `${e.name}@${e.version} (${e.license})`);
console.log(`[third-party-notices] ${entries.length} packages + ${MANUAL.length} other components -> ${path.relative(root, out)}`);
if (missing.length) console.log(`[third-party-notices] no licence file in: ${missing.join(", ")}`);
