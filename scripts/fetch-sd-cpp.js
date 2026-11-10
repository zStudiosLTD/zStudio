// Downloads the pinned stable-diffusion.cpp runner used for local AI image generation
// into vendor/sd-cpp/<os>/ (os = mac | win | linux, matching electron-builder's ${os}).
// The binary is not committed to git; packaging copies it into the app via `extraResources`.
//
//   node scripts/fetch-sd-cpp.js          # current platform
//   node scripts/fetch-sd-cpp.js mac      # explicit
//
// To upgrade: change RELEASE and the asset names, then update the sha256 values
// (the script prints the actual hash on mismatch).
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

const RELEASE = "master-1017-be48649";
const ASSETS = {
    mac: { file: "sd-master-be48649-bin-Darwin-macOS-26.6.2-arm64.zip", sha256: "6478d12a084b5d7f4158d45606e1fbbd56698e44bea60363e90709c9d6d9aaf1" },
    // Vulkan: one build that runs on NVIDIA, AMD and Intel graphics.
    win: { file: "sd-master-be48649-bin-win-vulkan-x64.zip", sha256: "833414dfe255d9709c6184e699017028ee8d5522058ad53b201d9602805c6b41" },
};

const os = process.argv[2] || { darwin: "mac", win32: "win", linux: "linux" }[process.platform];
const asset = ASSETS[os];
const outDir = path.join(__dirname, "..", "vendor", "sd-cpp", os);
if (!asset) {
    // Leave an empty folder so electron-builder's extraResources still resolves.
    fs.mkdirSync(outDir, { recursive: true });
    console.log(`[fetch-sd-cpp] No runner configured for "${os}" — local image generation will be unavailable there.`);
    process.exit(0);
}
const marker = path.join(outDir, ".release");
if (fs.existsSync(marker) && fs.readFileSync(marker, "utf-8").trim() === RELEASE) {
    console.log(`[fetch-sd-cpp] ${os} runner ${RELEASE} already present.`);
    process.exit(0);
}

(async () => {
    const url = `https://github.com/leejet/stable-diffusion.cpp/releases/download/${RELEASE}/${asset.file}`;
    console.log(`[fetch-sd-cpp] Downloading ${url}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Download failed: ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const hash = crypto.createHash("sha256").update(buf).digest("hex");
    if (hash !== asset.sha256) {
        throw new Error(`Checksum mismatch for ${asset.file}\n  expected ${asset.sha256}\n  actual   ${hash}`);
    }
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
    const zip = path.join(outDir, "runner.zip");
    fs.writeFileSync(zip, buf);
    if (process.platform === "win32") {
        // By full path: on CI runners a plain "tar" can be Git's GNU tar, which can't read zips.
        const tar = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe");
        execFileSync(tar, ["-xf", zip, "-C", outDir]);
    } else {
        execFileSync("unzip", ["-o", "-q", zip, "-d", outDir]);
    }
    fs.rmSync(zip);
    // Only the CLI runner and its library are needed.
    for (const f of fs.readdirSync(outDir)) {
        if (!/^(sd-cli(\.exe)?|.*\.(dylib|dll|so(\.\d+)*)|.*\.txt)$/.test(f)) fs.rmSync(path.join(outDir, f), { recursive: true, force: true });
    }
    fs.writeFileSync(marker, RELEASE);
    console.log(`[fetch-sd-cpp] ${os} runner ready in ${outDir}`);
})().catch((e) => {
    console.error(`[fetch-sd-cpp] ${e.message}`);
    process.exit(1);
});
