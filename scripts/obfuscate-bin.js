'use strict';

/**
 * Obfuscates all Chromium-context JS files in bin/ using javascript-obfuscator.
 * Skips:
 *   - bin/electron/         → already protected by bytenode (.jsc)
 *   - bin/main.js           → trivial bytenode loader (3 lines)
 *   - zimporter-pixi.min.js → third-party, already minified
 *
 * All files use the same BASE options: hexadecimal identifier renaming + compaction.
 * stringArray is OFF everywhere — with ~160 modules each running a rotation loop at
 * load time, the accumulated cost caused multi-second UI freezes on first panel open.
 * Identifier renaming already makes the code unreadable without the runtime penalty.
 *
 * controlFlowFlattening and deadCodeInjection are OFF — they bloat output and degrade
 * any tight loop.
 */

const JavaScriptObfuscator = require('javascript-obfuscator');
const fs = require('fs');
const path = require('path');

const BIN_DIR = path.resolve(__dirname, '../bin');

const SKIP_DIRS  = new Set([path.join(BIN_DIR, 'electron')]);
const SKIP_FILES = new Set(['main.js', 'zimporter-pixi.min.js']);

const HEAVY_FILES = new Set(['renderer.js', 'bundle.js']);

const BASE = {
    compact: true,
    controlFlowFlattening: false,
    deadCodeInjection: false,
    debugProtection: false,
    disableConsoleOutput: false,
    identifierNamesGenerator: 'hexadecimal',
    renameGlobals: false,
    selfDefending: false,
    simplify: true,
    stringArray: false,
    unicodeEscapeSequence: false,
};

const HEAVY_OPTIONS = { ...BASE };
const STANDARD_OPTIONS = { ...BASE };

function walkAndObfuscate(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (!SKIP_DIRS.has(fullPath)) walkAndObfuscate(fullPath);
        } else if (entry.isFile() && entry.name.endsWith('.js') && !SKIP_FILES.has(entry.name)) {
            const opts = HEAVY_FILES.has(entry.name) ? HEAVY_OPTIONS : STANDARD_OPTIONS;
            const src  = fs.readFileSync(fullPath, 'utf-8');
            const result = JavaScriptObfuscator.obfuscate(src, opts);
            fs.writeFileSync(fullPath, result.getObfuscatedCode(), 'utf-8');
            const tag = opts === HEAVY_OPTIONS ? '[light]' : '[full] ';
            console.log(`  ✓ ${tag} ${path.relative(BIN_DIR, fullPath)}`);
        }
    }
}

console.log('Obfuscating Chromium-context JS in bin/...');
walkAndObfuscate(BIN_DIR);
console.log('Done.');
