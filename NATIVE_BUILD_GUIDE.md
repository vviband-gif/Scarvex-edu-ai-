# SCARVEX EDU AI — Android APK & Windows EXE Build Guide

Developer: **SCARVEX LABS**  
Application: **SCARVEX EDU AI**

Because Google AI Studio's hosted sandbox runs on a headless Linux container without the Android SDK/JDK or Windows build tools, the binary installers (`SCARVEX_EDU_AI.apk` and `SCARVEX_EDU_AI.exe`) cannot be compiled directly inside this container. Everything required to compile both native apps is prepared and verified in this repository.

---

## Option A: One-Click Cloud Build via GitHub Actions (Recommended)

No Android Studio or Windows SDK installation required on your computer:

1. Push this repository to GitHub.
2. Open the **Actions** tab.
3. Select **Build Android APK & Windows EXE** → **Run workflow**.
4. Optionally enter your deployed HTTPS backend URL (defaults to the current production Cloud Run URL).
5. When the run finishes, download:
   - `SCARVEX_EDU_AI-android-apk` → **`SCARVEX_EDU_AI.apk`**
   - `SCARVEX_EDU_AI-windows-exe` → **`SCARVEX_EDU_AI.exe`** (installer) and **`SCARVEX_EDU_AI_Portable.exe`**

---

## Option B: Build Android APK Locally (`SCARVEX_EDU_AI.apk`)

### Prerequisites
- Node.js 20+ (22 LTS recommended)
- Java 17 or 21 (Temurin JDK)
- Android Studio (with Android SDK API 34+ & Build-Tools)

### Build Commands

```bash
# 1. Install web dependencies
npm install

# 2. (Optional) Point to your custom production backend URL (public origin only, NO secret keys)
export VITE_API_BASE_URL="https://YOUR-BACKEND-URL.run.app"

# 3. Build web bundle + scaffold/overlay Capacitor Android project
npm run build
npm run android:prepare

# 4. Compile installable APK
cd android
./gradlew assembleDebug        # macOS / Linux
# or on Windows PowerShell:
# .\gradlew.bat assembleDebug

# 5. Copy output
cp app/build/outputs/apk/debug/app-debug.apk ../SCARVEX_EDU_AI.apk
```

### Signed Release APK (Google Play / Distribution)

1. Generate an upload keystore (keep it secret, never commit it):
   ```bash
   keytool -genkey -v -keystore scarvex-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias scarvex
   ```
2. Open `./android` in Android Studio → **Build** → **Generate Signed Bundle / APK** → choose **APK** → select your keystore.
3. Rename the generated APK to **`SCARVEX_EDU_AI.apk`**.

### Optional: Native Firebase Push Notifications (FCM)
To enable background push alerts when the app is closed:
1. Add Android app `com.scarvexlabs.eduai` inside your Firebase Console project.
2. Download `google-services.json` and place it at `android/app/google-services.json`.
3. Re-run `npx @capacitor/cli@6 sync android` and rebuild.

### Included Android Capabilities
- Full phone & tablet responsive layout
- Hardware back-button navigation (closes dialogs first, then history, then exits)
- Splash screen & launcher icon (`#08080A` obsidian branding)
- Runtime permissions for Camera, Microphone, Notifications, and File/Media Picker
- HTTPS-enforced `network_security_config.xml`
- Unencrypted cloud backup disabled for auth/local storage
- Offline Service Worker cache + graceful reconnect handling

---

## Option C: Build Windows EXE Locally (`SCARVEX_EDU_AI.exe`)

### Prerequisites
- Windows 10 or Windows 11 (recommended)
- Node.js 20+ (22 LTS recommended)

### Build Commands

```bash
# 1. Install web dependencies
npm install

# 2. (Optional) Override backend origin (NO secret keys)
# Windows PowerShell:
#   $env:VITE_API_BASE_URL="https://YOUR-BACKEND-URL.run.app"
# macOS / Linux:
#   export VITE_API_BASE_URL="https://YOUR-BACKEND-URL.run.app"

# 3. Build web bundle + install isolated Electron toolchain + package EXEs
npm run windows:build
```

Outputs are generated in:
- `release/windows/SCARVEX_EDU_AI.exe` — Windows 10/11 NSIS installer (with Start Menu & Desktop shortcuts)
- `release/windows/SCARVEX_EDU_AI_Portable.exe` — Standalone portable executable

### Included Windows Desktop Capabilities
- Standalone desktop shell (single-instance lock, persistent window size/position, fullscreen `F11`)
- Branded obsidian splash screen & offline recovery page
- Bundled local app server with strict path confinement and server-side `/api/*` proxy (zero CORS issues, offline UI cache)
- Native Save/Open file dialogs with size limits and filename sanitization
- Native Windows toast notifications
- Sandboxed renderer (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`)
- Zero API keys or server secrets stored inside the executable
- Auto-update architecture wired to `electron-updater` (uncomment `publish:` in `electron-builder.yml` with your release host to activate)

### Optional: Windows Code Signing
To remove the Windows SmartScreen publisher warning, set standard Electron Builder signing environment variables (`CSC_LINK` and `CSC_KEY_PASSWORD`) in your CI/CD secrets before running `npm run windows:build`.

---

## Security Notes
- **Never** place `GEMINI_API_KEY`, `OPENAI_API_KEY`, `TURN_SECRET`, or other private server secrets inside `VITE_*` variables, `capacitor.config.ts`, or `electron/`.
- Both the Android APK and Windows EXE route `/api/*` and `/ws/*` calls to your secure backend server where all private keys live in environment variables.
