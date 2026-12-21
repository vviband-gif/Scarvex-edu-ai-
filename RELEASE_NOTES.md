# SCARVEX EDU AI — Release Notes v1.0.0

**Developer:** SCARVEX LABS  
**Targets:** Android (Phones & Tablets, APK) · Windows 10 / 11 (x64 Installer & Portable EXE) · Web / PWA  
**Brand Palette:** Obsidian Black (`#08080A`), Crisp White (`#F4F4F2`), Surgical Cobalt (`#0A7AFF`)

## What's Included

- **100% Feature Parity with Web Platform**: AI Tutor, Voice Tutor, PDF Document Lab, Flashcard Studio, Adaptive Quiz Engine, Paper Correction AI, Coding Playground, Study Planner, 84-Day Activity Heatmap, Badges, Leaderboards, Master Certificates, 3D Virtual Labs, and SCARVEX CONNECT Live Classrooms.
- **Native Runtime Bridge (`src/lib/nativeBridge.ts`)**: Automatically routes `/api/*` and `/ws/*` requests to your secure production backend when packaged inside Android or Windows while leaving the standard web app untouched.
- **Android Packaging (Capacitor 6)**:
  - Package ID: `com.scarvexlabs.eduai`
  - Phone and tablet responsive layouts, hardware back-button support, dark obsidian splash screen & launcher icons.
  - Scoped runtime permissions for Camera, Microphone, Notifications, and file uploads.
  - HTTPS-only network security configuration and backup protection for sensitive local preferences.
  - Offline Service Worker cache with graceful reconnect handling.
- **Windows Desktop Packaging (Electron + electron-builder)**:
  - Installer (`SCARVEX_EDU_AI.exe`) with Desktop & Start Menu shortcuts plus portable build (`SCARVEX_EDU_AI_Portable.exe`).
  - Branded obsidian splash screen, offline recovery view, single-instance lock, remembered window size/position, and `F11` fullscreen mode.
  - Built-in local loopback static server with strict path confinement and server-side `/api/*` proxying.
  - Native Windows file Open/Save dialogs, Windows toast notifications, and `electron-updater` auto-update hook.
  - Hardened Electron sandbox (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`).
- **Automated Cloud Build**: `.github/workflows/build-native.yml` builds both `SCARVEX_EDU_AI.apk` and `SCARVEX_EDU_AI.exe` directly on GitHub Actions.

## Security & Privacy
- Zero private API keys or server secrets are bundled inside the APK or EXE.
- External links open safely in the system browser; only `https:` and `http:` schemes are allowed.
- Keep server credentials strictly in your backend environment (Cloud Run / AI Studio Secrets).

## Known Environment Note
- This repository includes the full exportable Android and Windows projects, scripts, and CI/CD workflow. Because Google AI Studio's hosted sandbox does not include the Android SDK/JDK or Windows compiler toolchain, the `.apk` and `.exe` binaries must be compiled via the included GitHub Actions workflow or locally using `NATIVE_BUILD_GUIDE.md`.
