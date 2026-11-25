#!/usr/bin/env node
/**
 * FLARE Enterprise UI Governance — Strict Zero-Emoji Scanner (v2 Subatomic Hardened)
 * Blocks Extended_Pictographic, Emoji_Presentation, and Regional_Indicator (flag) sequences
 * across apps, services, packages, and scripts.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const TARGET_DIRS = ['apps', 'services', 'packages', 'scripts', 'infra'];
const CHECKED_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.css',
  '.html',
  '.go',
  '.proto',
  '.sql',
  '.json',
  '.yaml',
  '.yml',
]);
const IGNORED_FILES = new Set(['package-lock.json']);
const IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  '.next',
  '.turbo',
  '.expo',
  'coverage',
  '.git',
]);

const EMOJI_SEQUENCE_REGEX =
  /(\p{Extended_Pictographic}|\p{Emoji_Presentation}|\p{Regional_Indicator}|\u20E3)/gu;

const ALLOWED_NON_EMOJI_CODEPOINTS = new Set([
  0x00a9, // copyright
  0x00ae, // registered
  0x2122, // trademark
]);

/**
 * Scans arbitrary source text and returns any disallowed emoji occurrences.
 * @param {string} sourceText
 * @param {string} virtualPath
 */
export function scanTextForEmojiViolations(sourceText, virtualPath = '<inline>') {
  /** @type {Array<{file: string, line: number, column: number, char: string, snippet: string}>} */
  const found = [];
  const lines = sourceText.split(/\r?\n/);

  for (let idx = 0; idx < lines.length; idx++) {
    const lineText = lines[idx] ?? '';
    EMOJI_SEQUENCE_REGEX.lastIndex = 0;
    let match;
    while ((match = EMOJI_SEQUENCE_REGEX.exec(lineText)) !== null) {
      const cp = match[0].codePointAt(0) ?? 0;
      if (ALLOWED_NON_EMOJI_CODEPOINTS.has(cp)) continue;
      found.push({
        file: virtualPath,
        line: idx + 1,
        column: match.index + 1,
        char: `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`,
        snippet: lineText.trim().slice(0, 96),
      });
    }
  }
  return found;
}

/**
 * @param {string} rootDir
 */
export function scanWorkspaceForEmojis(rootDir = process.cwd()) {
  /** @type {Array<{file: string, line: number, column: number, char: string, snippet: string}>} */
  const violations = [];

  function walk(dirPath) {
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
        walk(fullPath);
        continue;
      }
      if (IGNORED_FILES.has(entry) || !CHECKED_EXTENSIONS.has(extname(entry))) continue;
      const content = readFileSync(fullPath, 'utf8');
      const rel = relative(rootDir, fullPath).replace(/\\/g, '/');
      violations.push(...scanTextForEmojiViolations(content, rel));
    }
  }

  for (const dir of TARGET_DIRS) {
    walk(join(rootDir, dir));
  }
  return violations;
}

const isDirectCli =
  process.argv[1] &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();

if (isDirectCli) {
  const violations = scanWorkspaceForEmojis(process.cwd());
  if (violations.length > 0) {
    console.error(
      '\n[FLARE-UI-GOVERNANCE] FAILED: Emoji characters detected in production source files.',
    );
    console.error('Use @flare/ui-tokens Lucide / Phosphor SVG icons exclusively.\n');
    for (const v of violations) {
      console.error(`  ${v.file}:${v.line}:${v.column} [${v.char}] -> ${v.snippet}`);
    }
    process.exit(1);
  }
  console.log(
    '[FLARE-UI-GOVERNANCE] PASSED: 0 emoji characters found across apps, services, packages, and scripts.',
  );
}
