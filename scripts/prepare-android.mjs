#!/usr/bin/env node
/**
 * Prepares the native Capacitor Android project for SCARVEX EDU AI.
 *
 * Usage:
 *   node scripts/prepare-android.mjs
 *
 * Safe to run repeatedly — preserves existing Android Studio gradle files while
 * applying SCARVEX EDU AI's Manifest, MainActivity, branding resources, and icons.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OVERLAY_DIR = path.join(ROOT, 'native', 'android');
const ANDROID_DIR = path.join(ROOT, 'android');

const isWindows = process.platform === 'win32';
const npmCliPath = process.env.npm_execpath && fs.existsSync(process.env.npm_execpath)
  ? process.env.npm_execpath
  : null;

function run(cmd, args, opts = {}) {
  console.log(`\n> ${cmd} ${args.join(' ')}`);
  execFileSync(cmd, args, {
    cwd: ROOT,
    stdio: 'inherit',
    ...opts,
  });
}

function runNpm(args) {
  if (npmCliPath) {
    run(process.execPath, [npmCliPath, ...args]);
  } else {
    run(isWindows ? 'npm.cmd' : 'npm', args, isWindows ? { shell: true } : {});
  }
}

function runCap(args) {
  const capBin = path.join(ROOT, 'node_modules', '@capacitor', 'cli', 'bin', 'capacitor');
  if (fs.existsSync(capBin)) {
    run(process.execPath, [capBin, ...args]);
  } else {
    run(isWindows ? 'npx.cmd' : 'npx', ['cap', ...args], isWindows ? { shell: true } : {});
  }
}

function copyRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

console.log('=== SCARVEX EDU AI — Android APK Project Preparation ===');

// 1. Validate capacitor.config.json
const capConfigPath = path.join(ROOT, 'capacitor.config.json');
if (!fs.existsSync(capConfigPath)) {
  console.error('ERROR: Missing capacitor.config.json at repository root.');
  process.exit(1);
}
const capConfig = JSON.parse(fs.readFileSync(capConfigPath, 'utf8'));
if (!capConfig.appId || !capConfig.appName || !capConfig.webDir) {
  console.error('ERROR: capacitor.config.json must define appId, appName, and webDir.');
  process.exit(1);
}

// 2. Build production web bundle (skip only when caller already ran vite build)
const webDir = path.join(ROOT, capConfig.webDir);
const skipWebBuild = process.env.SKIP_WEB_BUILD === '1';
if (!skipWebBuild || !fs.existsSync(path.join(webDir, 'index.html'))) {
  console.log('Building production web bundle (dist/)...');
  runNpm(['run', 'build']);
}
if (!fs.existsSync(path.join(webDir, 'index.html'))) {
  console.error(`ERROR: Web build output missing: ${path.relative(ROOT, webDir)}/index.html`);
  process.exit(1);
}

// 3. Install compatible Capacitor 6 packages without bloating Cloud Run package.json
if (
  !fs.existsSync(path.join(ROOT, 'node_modules', '@capacitor', 'android')) ||
  !fs.existsSync(path.join(ROOT, 'node_modules', '@capacitor', 'browser'))
) {
  console.log('Installing Capacitor 6 Android packages locally (no-save, keeps web package.json clean)...');
  runNpm([
    'install',
    '--no-save',
    '--no-audit',
    '--no-fund',
    '--legacy-peer-deps',
    '@capacitor/core@6',
    '@capacitor/android@6',
    '@capacitor/app@6',
    '@capacitor/browser@6',
    '@capacitor/cli@6',
  ]);
}

// 4. Scaffold Capacitor Android project if missing
if (!fs.existsSync(path.join(ANDROID_DIR, 'settings.gradle')) &&
    !fs.existsSync(path.join(ANDROID_DIR, 'settings.gradle.kts'))) {
  console.log('Scaffolding Capacitor Android project...');
  runCap(['add', 'android']);
}

// 5. Apply SCARVEX EDU AI native overlay & branding resources
console.log('Applying SCARVEX EDU AI native Android configuration & resources...');
copyRecursive(OVERLAY_DIR, ANDROID_DIR);

const resDir = path.join(ANDROID_DIR, 'app', 'src', 'main', 'res');

// Remove Capacitor's default blue-X adaptive icon vectors so Android 12+ never falls back to them
for (const staleRel of [
  path.join('drawable', 'ic_launcher_background.xml'),
  path.join('drawable', 'ic_launcher_foreground.xml'),
  path.join('drawable-v24', 'ic_launcher_foreground.xml'),
]) {
  const stalePath = path.join(resDir, staleRel);
  if (fs.existsSync(stalePath)) {
    fs.unlinkSync(stalePath);
  }
}

const iconSrc = path.join(ROOT, 'public', 'pwa-512x512.png');
const splashSrc = path.join(ROOT, 'public', 'pwa-maskable-512x512.png');
if (fs.existsSync(iconSrc)) {
  const mipmapDirs = [
    'mipmap-mdpi',
    'mipmap-hdpi',
    'mipmap-xhdpi',
    'mipmap-xxhdpi',
    'mipmap-xxxhdpi',
  ];
  for (const dir of mipmapDirs) {
    const targetDir = path.join(resDir, dir);
    fs.mkdirSync(targetDir, { recursive: true });
    fs.copyFileSync(iconSrc, path.join(targetDir, 'ic_launcher.png'));
    fs.copyFileSync(iconSrc, path.join(targetDir, 'ic_launcher_round.png'));
    if (fs.existsSync(splashSrc)) {
      fs.copyFileSync(splashSrc, path.join(targetDir, 'ic_launcher_foreground.png'));
    }
  }
}
if (fs.existsSync(splashSrc)) {
  const drawableDir = path.join(resDir, 'drawable');
  fs.mkdirSync(drawableDir, { recursive: true });
  fs.copyFileSync(splashSrc, path.join(drawableDir, 'splash.png'));
  fs.copyFileSync(splashSrc, path.join(drawableDir, 'scarvex_splash_logo.png'));

  // Replace Capacitor's default portrait/landscape density splash.png files too
  for (const entry of fs.readdirSync(resDir, { withFileTypes: true })) {
    if (entry.isDirectory() && /^drawable-(port|land)-/.test(entry.name)) {
      const targetSplash = path.join(resDir, entry.name, 'splash.png');
      if (fs.existsSync(targetSplash)) {
        fs.copyFileSync(splashSrc, targetSplash);
      }
    }
  }
}

// 6. Sync Capacitor web assets & plugins
console.log('Syncing web assets into Android project...');
runCap(['sync', 'android']);

// 7. Ensure local.properties points to ANDROID_SDK_ROOT / ANDROID_HOME when available
const sdkDir = (process.env.ANDROID_SDK_ROOT || process.env.ANDROID_HOME || '').trim();
const localPropsPath = path.join(ANDROID_DIR, 'local.properties');
if (sdkDir && fs.existsSync(sdkDir) && !fs.existsSync(localPropsPath)) {
  const escapedSdkDir = sdkDir.replace(/\\/g, '\\\\').replace(/:/g, '\\:');
  fs.writeFileSync(localPropsPath, `sdk.dir=${escapedSdkDir}\n`, 'utf8');
  console.log(`Wrote android/local.properties (sdk.dir=${sdkDir})`);
}

// 8. Validate Gradle wrapper & Android application configuration
const gradlewPath = path.join(ANDROID_DIR, 'gradlew');
if (!isWindows && fs.existsSync(gradlewPath)) {
  const gradlewContent = fs.readFileSync(gradlewPath, 'utf8');
  if (gradlewContent.includes('\r\n')) {
    fs.writeFileSync(gradlewPath, gradlewContent.replace(/\r\n/g, '\n'), 'utf8');
  }
  fs.chmodSync(gradlewPath, 0o755);
}

const requiredFiles = [
  'gradlew',
  'gradlew.bat',
  path.join('gradle', 'wrapper', 'gradle-wrapper.properties'),
  path.join('gradle', 'wrapper', 'gradle-wrapper.jar'),
  path.join('app', 'src', 'main', 'AndroidManifest.xml'),
  path.join('app', 'src', 'main', 'res', 'xml', 'data_extraction_rules.xml'),
  path.join('app', 'src', 'main', 'res', 'xml', 'network_security_config.xml'),
  path.join('app', 'src', 'main', 'res', 'values', 'styles.xml'),
  path.join('app', 'src', 'main', 'res', 'values-v31', 'styles.xml'),
  path.join('app', 'src', 'main', 'res', 'drawable', 'scarvex_splash_icon.xml'),
  path.join('app', 'src', 'main', 'res', 'drawable', 'scarvex_splash_logo.png'),
  path.join('app', 'src', 'main', 'res', 'mipmap-anydpi-v26', 'ic_launcher.xml'),
  path.join('app', 'src', 'main', 'java', 'com', 'scarvexlabs', 'eduai', 'MainActivity.java'),
  path.join('app', 'src', 'main', 'assets', 'public', 'index.html'),
];
const missing = requiredFiles.filter((rel) => !fs.existsSync(path.join(ANDROID_DIR, rel)));
const hasAppGradle =
  fs.existsSync(path.join(ANDROID_DIR, 'app', 'build.gradle')) ||
  fs.existsSync(path.join(ANDROID_DIR, 'app', 'build.gradle.kts'));
if (!hasAppGradle) {
  missing.push(path.join('app', 'build.gradle'));
}
if (missing.length > 0) {
  console.error('ERROR: Android project validation failed. Missing files:');
  for (const rel of missing) {
    console.error(`  - android/${rel}`);
  }
  process.exit(1);
}

console.log('\nAndroid project is ready and validated in ./android');
console.log('Next steps to compile SCARVEX_EDU_AI.apk:');
console.log('  1. cd android');
console.log(isWindows ? '  2. .\\gradlew.bat assembleDebug' : '  2. ./gradlew assembleDebug');
console.log('  3. Copy android/app/build/outputs/apk/debug/app-debug.apk -> SCARVEX_EDU_AI.apk');
console.log('  (For a Play Store signed release APK, see NATIVE_BUILD_GUIDE.md)');
