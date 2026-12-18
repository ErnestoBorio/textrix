#!/usr/bin/env node
/**
 * Zero-dependency single-HTML bundler for Textrix.
 *
 * Resolves the ES module graph from src/main.js into a self-contained module
 * registry IIFE (works from file:// with no server or CORS issues), inlines
 * src/styles.css into src/index.html, and writes dist/textrix.html.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFont } from './build-font.mjs';
import { buildSprites } from './build-sprites.mjs';
import { buildTitle } from './build-title.mjs';
import { buildSongs } from './build-songs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');
const DIST_DIR = path.join(ROOT, 'dist');
const OUT_HTML = path.join(DIST_DIR, 'textrix.html');

function resolveBuildMode() {
  const args = process.argv.slice(2);
  if (args.includes('--debug') || args.includes('-d')) return 'debug';
  if (args.includes('--release') || args.includes('-r')) return 'release';
  const env = (process.env.BUILD_MODE || '').toLowerCase();
  if (env === 'debug') return 'debug';
  return 'release';
}

const BUILD_MODE = resolveBuildMode();
const IS_DEBUG = BUILD_MODE === 'debug';

const PREPROCESS_PATTERNS = {
  js: {
    ifRe: /^\s*\/\/\s*#if\s+(!?)DEBUG\s*$/,
    elseRe: /^\s*\/\/\s*#else\s*$/,
    endifRe: /^\s*\/\/\s*#endif\s*$/,
  },
  html: {
    ifRe: /^\s*<!--\s*#if\s+(!?)DEBUG\s*-->\s*$/,
    elseRe: /^\s*<!--\s*#else\s*-->\s*$/,
    endifRe: /^\s*<!--\s*#endif\s*-->\s*$/,
  },
  css: {
    ifRe: /^\s*\/\*\s*#if\s+(!?)DEBUG\s*\*\/\s*$/,
    elseRe: /^\s*\/\*\s*#else\s*\*\/\s*$/,
    endifRe: /^\s*\/\*\s*#endif\s*\*\/\s*$/,
  },
};

function preprocess(source, style, filename) {
  const patterns = PREPROCESS_PATTERNS[style];
  const lines = source.split(/\r?\n/);
  const out = [];
  const stack = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const parentActive = stack.length === 0 ? true : stack[stack.length - 1].active;

    const ifMatch = line.match(patterns.ifRe);
    if (ifMatch) {
      const negated = ifMatch[1] === '!';
      const cond = negated ? !IS_DEBUG : IS_DEBUG;
      stack.push({ active: parentActive && cond, parentActive, seenElse: false });
      continue;
    }

    if (patterns.elseRe.test(line)) {
      if (stack.length === 0 || stack[stack.length - 1].seenElse) {
        throw new Error(`Unexpected #else in ${filename}:${i + 1}`);
      }
      const top = stack[stack.length - 1];
      top.seenElse = true;
      top.active = top.parentActive && !top.active;
      continue;
    }

    if (patterns.endifRe.test(line)) {
      if (stack.length === 0) {
        throw new Error(`Unexpected #endif in ${filename}:${i + 1}`);
      }
      stack.pop();
      continue;
    }

    if (parentActive) {
      out.push(line);
    }
  }

  if (stack.length > 0) {
    throw new Error(`Unclosed #if DEBUG block in ${filename}`);
  }

  let result = out.join('\n');
  if (style === 'js') {
    result = result.replace(/\b__DEBUG__\b/g, IS_DEBUG ? 'true' : 'false');
  }
  return result;
}

const modules = new Map(); // normalizedRelPath -> { id, transformedCode }
const order = [];

function relId(absPath) {
  return path.relative(SRC_DIR, absPath).split(path.sep).join('/');
}

function collectAndTransform(absPath) {
  const id = relId(absPath);
  if (modules.has(id)) return id;

  // Placeholder to guard against cycles
  modules.set(id, null);

  let code = preprocess(fs.readFileSync(absPath, 'utf8'), 'js', id);
  const dir = path.dirname(absPath);

  // 1. Transform static named imports (single or multi-line)
  const importRegex = /^import\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"];?\s*$/gm;
  code = code.replace(importRegex, (_, specifiers, specPath) => {
    const depAbs = path.resolve(dir, specPath);
    const depId = collectAndTransform(depAbs);
    const cleaned = specifiers
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => s.replace(/\s+as\s+/, ': '))
      .join(', ');
    return `const { ${cleaned} } = __req(${JSON.stringify(depId)});`;
  });

  // 2. Transform named exports (const/let/var/function/async function/class)
  const exportedNames = [];
  code = code.replace(
    /^export\s+(async\s+function|function|class|const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)/gm,
    (_, decl, name) => {
      exportedNames.push(name);
      return `${decl} ${name}`;
    }
  );

  if (exportedNames.length > 0) {
    code += '\n' + exportedNames.map((n) => `__exp.${n} = ${n};`).join('\n') + '\n';
  }

  modules.set(id, { id, code });
  order.push(id);
  return id;
}

function buildBundleJs(entryAbs) {
  const entryId = collectAndTransform(entryAbs);
  const parts = [];

  parts.push('(function () {');
  parts.push("'use strict';");
  parts.push('const __mods = Object.create(null);');
  parts.push('const __cache = Object.create(null);');
  parts.push('function __req(id) {');
  parts.push('  if (__cache[id]) return __cache[id].exports;');
  parts.push('  const mod = { exports: {} };');
  parts.push('  __cache[id] = mod;');
  parts.push('  __mods[id](mod.exports, __req);');
  parts.push('  return mod.exports;');
  parts.push('}');

  for (const id of order) {
    const m = modules.get(id);
    parts.push(`__mods[${JSON.stringify(id)}] = function (__exp, __req) {\n${m.code}\n};`);
  }

  parts.push(`__req(${JSON.stringify(entryId)});`);
  parts.push('})();');
  return parts.join('\n');
}

function main() {
  buildFont();
  buildSprites();
  buildTitle();
  buildSongs();
  const entryAbs = path.join(SRC_DIR, 'main.js');
  const htmlTemplate = preprocess(fs.readFileSync(path.join(SRC_DIR, 'index.html'), 'utf8'), 'html', 'index.html');
  const css = preprocess(fs.readFileSync(path.join(SRC_DIR, 'styles.css'), 'utf8'), 'css', 'styles.css');
  const bundleJs = buildBundleJs(entryAbs);

  // Syntax-check bundled JS before emitting HTML
  try {
    // eslint-disable-next-line no-new-func
    new Function(bundleJs);
  } catch (err) {
    console.error('Bundled JS syntax check failed:', err);
    process.exit(1);
  }

  // Safely avoid closing </script> inside inline script
  const safeJs = bundleJs.replace(/<\/script>/gi, '<\\/script>');
  const finalHtml = htmlTemplate
    .replace('<!-- INLINE_CSS -->', `<style>\n${css}\n  </style>`)
    .replace('<!-- INLINE_JS -->', `<script>\n${safeJs}\n  </script>`);

  fs.mkdirSync(DIST_DIR, { recursive: true });
  fs.writeFileSync(OUT_HTML, finalHtml, 'utf8');

  const sizeKB = (Buffer.byteLength(finalHtml, 'utf8') / 1024).toFixed(1);
  console.log(
    `Built ${path.relative(ROOT, OUT_HTML)} [${BUILD_MODE.toUpperCase()}] (${order.length} modules, ${sizeKB} KB total)`
  );
}

main();
