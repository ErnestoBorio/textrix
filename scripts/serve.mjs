#!/usr/bin/env node
/**
 * Builds dist/textrix.html, watches src/ for changes to auto-rebuild,
 * and serves the compiled single HTML file over localhost.
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');
const ASSETS_DIR = path.join(ROOT, 'assets');
const BUILD_SCRIPT = path.join(__dirname, 'build.mjs');
const DIST_HTML = path.join(ROOT, 'dist', 'textrix.html');

const cliArgs = process.argv.slice(2);
const BUILD_MODE = cliArgs.includes('--debug') || cliArgs.includes('-d')
  ? 'debug'
  : cliArgs.includes('--release') || cliArgs.includes('-r')
    ? 'release'
    : (process.env.BUILD_MODE || 'release').toLowerCase();
const portArg = cliArgs.find((a) => /^\d+$/.test(a));
const PORT = Number(process.env.PORT || portArg || 3000);
const HOST = process.env.HOST || '127.0.0.1';

function runBuild() {
  try {
    execFileSync(process.execPath, [BUILD_SCRIPT, `--${BUILD_MODE}`], { cwd: ROOT, stdio: 'inherit' });
    return true;
  } catch (err) {
    console.error('Build failed:', err.message);
    return false;
  }
}

// Initial build
if (!runBuild()) {
  process.exit(1);
}

// Watch src/ and assets/ for edits and auto-rebuild (debounced)
const IGNORED_GENERATED = new Set([
  'data/font8x8.js',
  'data/generated-sprites.js',
  'data/generated-dicts.js',
  'data/generated-songs.js',
]);
let rebuildTimer = null;
for (const [label, dir] of [['src', SRC_DIR], ['assets', ASSETS_DIR]]) {
  try {
    fs.watch(dir, { recursive: true }, (_eventType, filename) => {
      if (!filename) return;
      const normalized = String(filename).replace(/\\/g, '/');
      if (label === 'src' && IGNORED_GENERATED.has(normalized)) return;
      clearTimeout(rebuildTimer);
      rebuildTimer = setTimeout(() => {
        console.log(`Changed ${label}/${filename} — rebuilding...`);
        runBuild();
      }, 120);
    });
  } catch {
    // Fallback if recursive fs.watch is unavailable
  }
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/' || urlPath === '/index.html' || urlPath === '/textrix.html') {
    try {
      const html = fs.readFileSync(DIST_HTML);
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(html);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Failed to read ${DIST_HTML}: ${err.message}`);
    }
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
});

server.listen(PORT, HOST, () => {
  console.log(`Textrix [${BUILD_MODE.toUpperCase()}] serving at http://localhost:${PORT} (watching src/ for changes)`);
});
