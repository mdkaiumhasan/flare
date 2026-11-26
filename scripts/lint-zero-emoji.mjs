#!/usr/bin/env node
/**
 * FLARE Enterprise UI Governance — Strict Zero-Emoji Scanner (v3 Escape & Entity Hardened)
 * Blocks literal Extended_Pictographic, Emoji_Presentation, Regional_Indicator, Keycap sequences,
 * JS/TS Unicode escape sequences (\u{1F...}, surrogate pairs), and HTML/JSX numeric entities.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const TARGET_DIRS = ['apps', 'services', 'packages', 'scripts', 'infra', 'docs', '.github'];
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
  '.tf',
  '.md',
]);
const IGNORED_FILES = new Set(['package-lock.json']);
const IGNORED_REAL_PATHS = new Set(['scripts/lint-zero-emoji.mjs']);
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

const UNICODE_BRACE_ESCAPE_REGEX = /\\u\{([0-9a-fA-F]{1,6})\}/g;
const SURROGATE_ESCAPE_REGEX = /\\u(d[89ab][0-9a-f]{2})\\u(d[c-f][0-9a-f]{2})/gi;
const BMP_ESCAPE_REGEX = /\\u([0-9a-fA-F]{4})/g;
const HTML_HEX_ENTITY_REGEX = /&#x([0-9a-fA-F]{1,6});/g;
const HTML_DEC_ENTITY_REGEX = /&#(\d{2,7});/g;

const ALLOWED_NON_EMOJI_CODEPOINTS = new Set([
  0x00a9, // copyright
  0x00ae, // registered
  0x2122, // trademark
]);

function isDisallowedEmojiCodePoint(cp) {
  if (!Number.isInteger(cp) || cp < 0 || cp > 0x10ffff) return false;
  if (ALLOWED_NON_EMOJI_CODEPOINTS.has(cp)) return false;
  if (cp === 0x20e3) return true;
  try {
    const ch = String.fromCodePoint(cp);
    EMOJI_SEQUENCE_REGEX.lastIndex = 0;
    return EMOJI_SEQUENCE_REGEX.test(ch);
  } catch {
    return false;
  }
}

/**
 * Scans arbitrary source text and returns any disallowed literal or escaped emoji occurrences.
 * @param {string} sourceText
 * @param {string} virtualPath
 */
export function scanTextForEmojiViolations(sourceText, virtualPath = '<inline>') {
  /** @type {Array<{file: string, line: number, column: number, char: string, snippet: string}>} */
  const found = [];
  const lines = sourceText.split(/\r?\n/);

  for (let idx = 0; idx < lines.length; idx++) {
    const lineText = lines[idx] ?? '';
    const recordHit = (col, cp) => {
      found.push({
        file: virtualPath,
        line: idx + 1,
        column: col + 1,
        char: `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`,
        snippet: lineText.trim().slice(0, 96),
      });
    };

    EMOJI_SEQUENCE_REGEX.lastIndex = 0;
    let match;
    while ((match = EMOJI_SEQUENCE_REGEX.exec(lineText)) !== null) {
      const cp = match[0].codePointAt(0) ?? 0;
      if (!ALLOWED_NON_EMOJI_CODEPOINTS.has(cp)) {
        recordHit(match.index, cp);
      }
    }

    UNICODE_BRACE_ESCAPE_REGEX.lastIndex = 0;
    while ((match = UNICODE_BRACE_ESCAPE_REGEX.exec(lineText)) !== null) {
      const cp = Number.parseInt(match[1], 16);
      if (isDisallowedEmojiCodePoint(cp)) recordHit(match.index, cp);
    }

    SURROGATE_ESCAPE_REGEX.lastIndex = 0;
    while ((match = SURROGATE_ESCAPE_REGEX.exec(lineText)) !== null) {
      const hi = Number.parseInt(match[1], 16);
      const lo = Number.parseInt(match[2], 16);
      const cp = (hi - 0xd800) * 0x400 + (lo - 0xdc00) + 0x10000;
      if (isDisallowedEmojiCodePoint(cp)) recordHit(match.index, cp);
    }

    BMP_ESCAPE_REGEX.lastIndex = 0;
    while ((match = BMP_ESCAPE_REGEX.exec(lineText)) !== null) {
      const cp = Number.parseInt(match[1], 16);
      if (isDisallowedEmojiCodePoint(cp)) recordHit(match.index, cp);
    }

    HTML_HEX_ENTITY_REGEX.lastIndex = 0;
    while ((match = HTML_HEX_ENTITY_REGEX.exec(lineText)) !== null) {
      const cp = Number.parseInt(match[1], 16);
      if (isDisallowedEmojiCodePoint(cp)) recordHit(match.index, cp);
    }

    HTML_DEC_ENTITY_REGEX.lastIndex = 0;
    while ((match = HTML_DEC_ENTITY_REGEX.exec(lineText)) !== null) {
      const cp = Number.parseInt(match[1], 10);
      if (isDisallowedEmojiCodePoint(cp)) recordHit(match.index, cp);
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
      const rel = relative(rootDir, fullPath).replace(/\\/g, '/');
      if (IGNORED_REAL_PATHS.has(rel) || rel.endsWith('.test.ts') || rel.endsWith('_test.go')) {
        // Scan test files for literal emojis, while allowing explicit escape-scanner unit tests in contracts.test.ts
        if (rel === 'packages/proto/src/contracts.test.ts') continue;
      }
      if (IGNORED_REAL_PATHS.has(rel)) continue;
      const content = readFileSync(fullPath, 'utf8');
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
