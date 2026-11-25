#!/usr/bin/env node
/**
 * FLARE Enterprise UI Governance — Strict Zero-Emoji Scanner
 * Enforces 0% emoji characters across all production TypeScript, TSX, CSS, Proto, and Go files.
 * All iconography MUST use @flare/ui-tokens unified Lucide / Phosphor vector components.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

const ROOT_DIR = process.cwd();
const TARGET_DIRS = ['apps', 'services', 'packages'];
const CHECKED_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.css', '.go', '.proto']);
const IGNORED_DIRS = new Set(['node_modules', 'dist', '.next', '.turbo', '.expo', 'coverage', '.git']);

// Matches Extended_Pictographic Unicode emoji sequences while allowing standard ASCII/box-drawing/math symbols
const EMOJI_REGEX = /\p{Extended_Pictographic}/gu;

/** @type {Array<{file: string, line: number, column: number, char: string, snippet: string}>} */
const violations = [];

/**
 * @param {string} dirPath
 */
function walkDirectory(dirPath) {
  let entries;
  try {
    entries = readdirSync(dirPath);
  } catch {
    return;
  }

  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry)) continue;
    const fullPath = join(dirPath, entry);
    const st = statSync(fullPath);

    if (st.isDirectory()) {
      walkDirectory(fullPath);
      continue;
    }

    if (!CHECKED_EXTENSIONS.has(extname(entry))) continue;

    const content = readFileSync(fullPath, 'utf8');
    const lines = content.split(/\r?\n/);

    for (let idx = 0; idx < lines.length; idx++) {
      const lineText = lines[idx] ?? '';
      EMOJI_REGEX.lastIndex = 0;
      let match;
      while ((match = EMOJI_REGEX.exec(lineText)) !== null) {
        // Exclude copyright/trademark/registered symbols that overlap Unicode blocks in some engines
        const codePoint = match[0].codePointAt(0) ?? 0;
        if (codePoint === 0x00a9 || codePoint === 0x00ae || codePoint === 0x2122) {
          continue;
        }
        violations.push({
          file: relative(ROOT_DIR, fullPath).replace(/\\/g, '/'),
          line: idx + 1,
          column: match.index + 1,
          char: `U+${codePoint.toString(16).toUpperCase().padStart(4, '0')}`,
          snippet: lineText.trim().slice(0, 96),
        });
      }
    }
  }
}

for (const dir of TARGET_DIRS) {
  walkDirectory(join(ROOT_DIR, dir));
}

if (violations.length > 0) {
  console.error('\n[FLARE-UI-GOVERNANCE] FAILED: Emoji characters detected in production source files.');
  console.error('Use @flare/ui-tokens Lucide / Phosphor SVG icons exclusively.\n');
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line}:${v.column} [${v.char}] -> ${v.snippet}`);
  }
  process.exit(1);
}

console.log('[FLARE-UI-GOVERNANCE] PASSED: 0 emoji characters found across apps, services, and packages.');
