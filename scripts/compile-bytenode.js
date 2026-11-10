'use strict';

/**
 * Compiles main-process JS files to V8 bytecode (.jsc) using bytenode.
 * Run via Electron for V8 version compatibility:
 *   ./node_modules/.bin/electron scripts/compile-bytenode.js
 *
 * Protects: main.js, preload.js, webview-preload.js, bin/electron/**
 * Skips:    renderer.js, bundle.js, zimporter-pixi.min.js (Chromium context)
 */

const bytenode = require('bytenode');
const fs = require('fs');
const path = require('path');

const BIN_DIR = path.resolve(__dirname, '../bin');

const SKIP_FILES = new Set(['renderer.js', 'bundle.js', 'zimporter-pixi.min.js']);
// preload.js and webview-preload.js run in Electron's sandboxed preload context
// which cannot resolve node_modules — leave them as plain JS
const ENTRY_POINTS = new Set(['main.js']);

function compileAndReplace(jsPath) {
    const jscPath = jsPath.replace(/\.js$/, '.jsc');
    const rel = path.relative(BIN_DIR, jsPath);

    bytenode.compileFile({ filename: jsPath, output: jscPath, compileAsModule: true });

    if (!fs.existsSync(jscPath)) {
        console.error(`  ✗ ${rel}: .jsc was not created`);
        process.exit(1);
    }

    if (ENTRY_POINTS.has(path.basename(jsPath))) {
        fs.writeFileSync(jsPath, `'use strict';\nrequire('bytenode');\nrequire('${'./' + path.basename(jscPath)}');\n`);
    } else {
        fs.unlinkSync(jsPath);
    }

    console.log(`  ✓ ${rel}`);
}

function walkAndCompile(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            walkAndCompile(fullPath);
        } else if (entry.isFile() && entry.name.endsWith('.js') && !SKIP_FILES.has(entry.name)) {
            compileAndReplace(fullPath);
        }
    }
}

console.log('Compiling main process to V8 bytecode...');
console.log(`BIN_DIR: ${BIN_DIR}`);

for (const name of ENTRY_POINTS) {
    const jsPath = path.join(BIN_DIR, name);
    if (fs.existsSync(jsPath)) compileAndReplace(jsPath);
}

walkAndCompile(path.join(BIN_DIR, 'electron'));

console.log('Done.');
process.exit(0);
