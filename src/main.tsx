import { createRoot } from 'react-dom/client';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import App from './App.tsx';
import './index.css';
import { initCinematic3D } from './animations/cinematic3dEngine.ts';
import { initMotionEngine } from './animations/motionEngine.ts';
import { installNativeFetchShim, registerAndroidBackButton } from './lib/nativeBridge.ts';

installNativeFetchShim();
registerAndroidBackButton();

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    try {
      const key = 'scarvex_preload_reload_once';
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        event.preventDefault();
        window.location.reload();
      }
    } catch {
      // ignore storage errors in restricted iframes
    }
  });
}

const rootEl = document.getElementById('root');
if (rootEl) {
  try {
    createRoot(rootEl).render(<App />);
    try {
      window.sessionStorage?.removeItem('scarvex_preload_reload_once');
    } catch {
      // ignore storage errors
    }
  } catch (err) {
    console.error('[SCARVEX] Root render failed:', err);
    rootEl.innerHTML = '';
    const wrapper = document.createElement('div');
    wrapper.setAttribute(
      'style',
      'min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#000000;color:#FFFFFF;font-family:system-ui,sans-serif;padding:24px;text-align:center;',
    );
    const title = document.createElement('h1');
    title.textContent = 'SCARVEX EDU AI';
    title.setAttribute('style', 'font-size:20px;font-weight:600;letter-spacing:0.04em;margin:0 0 8px;');
    const msg = document.createElement('p');
    msg.textContent = 'A display error occurred while loading the workspace. Reload to recover.';
    msg.setAttribute('style', 'font-size:14px;color:#A1A1AA;margin:0 0 20px;max-width:360px;');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Reload App';
    btn.setAttribute(
      'style',
      'background:#FFFFFF;color:#000000;border:1px solid #FFFFFF;padding:10px 20px;font-size:14px;font-weight:600;border-radius:8px;cursor:pointer;',
    );
    btn.addEventListener('click', () => window.location.reload());
    wrapper.append(title, msg, btn);
    rootEl.appendChild(wrapper);
  }
}

try {
  initCinematic3D();
} catch (err) {
  console.warn('[SCARVEX] Cinematic 3D engine skipped:', err);
}

try {
  initMotionEngine();
} catch (err) {
  console.warn('[SCARVEX] Motion engine skipped:', err);
}
