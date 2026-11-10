#!/usr/bin/env node
/**
 * strip-console-logs.js
 *
 * Replaces all bare `console.log(` calls in src/**\/*.ts with `DebugUtils.log(`
 * and ensures the DebugUtils import is present in every modified file.
 *
 * Usage:  node scripts/strip-console-logs.js
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const SRC_DIR = path.join(__dirname, '..', 'src');
const IMPORT_LINE = `import { DebugUtils } from "./utils/DebugUtils";`;
const IMPORT_LINE_RELATIVE_PREFIX = `import { DebugUtils } from "`;

// Recursively collect all .ts files under src/
function collectTs(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTs(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
      results.push(full);
    }
  }
  return results;
}

// Build the correct relative import path from file to src/utils/DebugUtils
function buildImport(filePath) {
  const fileDir = path.dirname(filePath);
  const utilsPath = path.join(SRC_DIR, 'utils', 'DebugUtils');
  let rel = path.relative(fileDir, utilsPath).replace(/\\/g, '/');
  if (!rel.startsWith('.')) rel = './' + rel;
  return `import { DebugUtils } from "${rel}";`;
}

const files = collectTs(SRC_DIR);
let totalFiles = 0;
let totalReplacements = 0;

for (const filePath of files) {
  // Skip DebugUtils itself
  if (filePath.endsWith('DebugUtils.ts')) continue;

  let src = fs.readFileSync(filePath, 'utf8');

  // Count how many console.log( occurrences exist
  const matches = src.match(/\bconsole\.log\(/g);
  if (!matches) continue;

  // Replace console.log( → DebugUtils.log(
  const updated = src.replace(/\bconsole\.log\(/g, 'DebugUtils.log(');
  totalReplacements += matches.length;

  // Ensure DebugUtils is imported
  const hasImport = updated.includes(IMPORT_LINE_RELATIVE_PREFIX + '') && 
                    updated.includes('DebugUtils');

  let final = updated;
  if (!hasImport || !updated.match(/import\s*\{\s*DebugUtils\s*\}/)) {
    const importLine = buildImport(filePath);
    // Insert after the last existing import block
    const lastImportIdx = [...updated.matchAll(/^import .+;$/gm)].pop();
    if (lastImportIdx) {
      const insertAt = lastImportIdx.index + lastImportIdx[0].length;
      final = updated.slice(0, insertAt) + '\n' + importLine + updated.slice(insertAt);
    } else {
      // No imports found, prepend
      final = importLine + '\n' + updated;
    }
  }

  fs.writeFileSync(filePath, final, 'utf8');
  console.log(`  ✓  ${path.relative(SRC_DIR, filePath)}  (${matches.length} replaced)`);
  totalFiles++;
}

console.log(`\nDone. ${totalReplacements} console.log calls replaced across ${totalFiles} files.`);
