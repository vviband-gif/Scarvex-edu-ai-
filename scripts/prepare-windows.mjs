#!/usr/bin/env node
/**
 * Builds the Windows desktop executable (SCARVEX_EDU_AI.exe) using Electron Builder.
 *
 * Usage:
 *   node scripts/prepare-windows.mjs
 *
 * Keeps Electron binaries inside ./desktop/node_modules so the web/Cloud Run deployment
 * remains fast and lightweight.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DESKTOP_DIR = path.join(ROOT, 'desktop');

const isWindows = process.platform === 'win32';
const npmCliPath = process.env.npm_execpath && fs.existsSync(process.env.npm_execpath)
  ? process.env.npm_execpath
  : null;

function run(cmd, args, cwd, opts = {}) {
  console.log(`\n> ${cmd} ${args.join(' ')} (in ${path.relative(ROOT, cwd) || '.'})`);
  execFileSync(cmd, args, { cwd, stdio: 'inherit', ...opts });
}

function runNpm(args, cwd) {
  if (npmCliPath) {
    run(process.execPath, [npmCliPath, ...args], cwd);
  } else {
    run(isWindows ? 'npm.cmd' : 'npm', args, cwd, isWindows ? { shell: true } : {});
  }
}

console.log('=== SCARVEX EDU AI — Windows EXE Build ===');

// Pre-flight check for required desktop source & configuration files
const requiredSources = [
  'electron/main.cjs',
  'electron/preload.cjs',
  'electron-builder.yml',
  'desktop/package.json',
];
const missingSources = requiredSources.filter((rel) => !fs.existsSync(path.join(ROOT, rel)));
if (missingSources.length > 0) {
  console.error('ERROR: Missing required Windows build files:', missingSources.join(', '));
  process.exit(1);
}

// 1. Ensure production web bundle exists
if (process.env.SKIP_WEB_BUILD !== '1' || !fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) {
  console.log('Step 1/3: Building production web bundle (dist/)...');
  runNpm(['run', 'build'], ROOT);
}
if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) {
  console.error('ERROR: Web build output missing: dist/index.html');
  process.exit(1);
}

// 2. Install isolated Electron dependencies inside ./desktop
if (!fs.existsSync(path.join(DESKTOP_DIR, 'node_modules', 'electron-builder'))) {
  console.log('Step 2/3: Installing Electron & electron-builder in ./desktop...');
  runNpm(['install', '--no-audit', '--no-fund', '--legacy-peer-deps'], DESKTOP_DIR);
} else {
  console.log('Step 2/3: Electron toolchain already installed.');
}

// 3. Stage app files inside ./desktop so electron-builder resolves all paths and bundles electron-updater cleanly
function syncDir(src, dest) {
  if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(src, dest, { recursive: true });
}

const iconPath = path.join(ROOT, 'build-resources', 'icon.png');
if (!fs.existsSync(iconPath)) {
  const rgbaIcon = path.join(ROOT, 'public', 'android-chrome-512x512.png');
  const pwaIcon = path.join(ROOT, 'public', 'pwa-512x512.png');
  const srcIcon = fs.existsSync(rgbaIcon) ? rgbaIcon : pwaIcon;
  fs.mkdirSync(path.dirname(iconPath), { recursive: true });
  fs.copyFileSync(srcIcon, iconPath);
}

console.log('Staging dist/, electron/, and build-resources/ into ./desktop...');
syncDir(path.join(ROOT, 'dist'), path.join(DESKTOP_DIR, 'dist'));
syncDir(path.join(ROOT, 'electron'), path.join(DESKTOP_DIR, 'electron'));
syncDir(path.join(ROOT, 'build-resources'), path.join(DESKTOP_DIR, 'build-resources'));

// 4. Build Windows NSIS installer + Portable EXE
console.log('Step 3/3: Packaging SCARVEX_EDU_AI.exe and SCARVEX_EDU_AI_Portable.exe...');
const buildEnv = {
  ...process.env,
  CSC_IDENTITY_AUTO_DISCOVERY:
    process.env.CSC_LINK ? process.env.CSC_IDENTITY_AUTO_DISCOVERY || 'true' : 'false',
};
const ebCli = path.join(DESKTOP_DIR, 'node_modules', 'electron-builder', 'cli.js');
if (fs.existsSync(ebCli)) {
  run(
    process.execPath,
    [
      ebCli,
      '--config',
      path.join(ROOT, 'electron-builder.yml'),
      '--win',
      'nsis',
      'portable',
      '--publish',
      'never',
    ],
    DESKTOP_DIR,
    { env: buildEnv },
  );
} else {
  runNpm(['run', 'build:exe'], DESKTOP_DIR);
}

// Copy outputs to release/windows at repo root for convenience
const stageOut = path.join(DESKTOP_DIR, 'release', 'windows');
const rootOut = path.join(ROOT, 'release', 'windows');
if (fs.existsSync(stageOut)) {
  syncDir(stageOut, rootOut);
}

// Verify expected binaries actually exist and are non-empty
const installerPath = path.join(rootOut, 'SCARVEX_EDU_AI.exe');
const portablePath = path.join(rootOut, 'SCARVEX_EDU_AI_Portable.exe');
const missing = [];
for (const [label, filePath] of [
  ['release/windows/SCARVEX_EDU_AI.exe', installerPath],
  ['release/windows/SCARVEX_EDU_AI_Portable.exe', portablePath],
]) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
    missing.push(label);
  }
}
if (missing.length > 0) {
  console.error('ERROR: Missing or empty Windows build outputs:', missing.join(', '));
  if (fs.existsSync(rootOut)) {
    console.error('Found in release/windows:', fs.readdirSync(rootOut).join(', '));
  }
  process.exit(1);
}

console.log('\nWindows build complete!');
console.log('Installer: release/windows/SCARVEX_EDU_AI.exe');
console.log('Portable:  release/windows/SCARVEX_EDU_AI_Portable.exe');
