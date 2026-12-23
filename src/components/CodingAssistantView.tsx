import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bug,
  Check,
  Code2,
  Copy,
  Download,
  FolderOpen,
  Globe,
  Loader2,
  Monitor,
  Play,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Tablet,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { runCodingAssistant } from '../lib/aiClient';

const LANGUAGES = ['Python', 'JavaScript', 'TypeScript', 'C++', 'Java', 'C', 'SQL', 'HTML/CSS'];
const ACTIONS: { id: 'write' | 'debug' | 'explain' | 'optimize'; label: string }[] = [
  { id: 'write', label: 'Write Code' },
  { id: 'debug', label: 'Debug & Fix' },
  { id: 'explain', label: 'Explain Line-by-Line' },
  { id: 'optimize', label: 'Optimize Complexity' },
];

interface ConsoleEntry {
  id: string;
  level: 'log' | 'warn' | 'error';
  text: string;
  ts: string;
}

interface SavedCodingProject {
  id: string;
  name: string;
  mode: 'web_sandbox' | 'ai_lab';
  language: string;
  html: string;
  css: string;
  js: string;
  code: string;
  prompt: string;
  updatedAtMs: number;
}

interface StarterTemplate {
  id: string;
  title: string;
  tag: string;
  mode: 'web_sandbox' | 'ai_lab';
  language?: string;
  prompt?: string;
  code?: string;
  html?: string;
  css?: string;
  js?: string;
}

const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: 'flashcard_widget',
    title: 'Interactive Study Card',
    tag: 'HTML / CSS / JS',
    mode: 'web_sandbox',
    html: `<div class="card" id="card">
  <span class="tag">PHYSICS · NEWTON'S 2ND LAW</span>
  <h2 id="question">What is the relationship between Force, Mass, and Acceleration?</h2>
  <p id="answer" class="hidden">F = m × a — Net force equals mass multiplied by acceleration (measured in Newtons).</p>
  <button id="toggleBtn">Reveal Answer</button>
</div>`,
    css: `body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: #0A0A0A;
  color: #FFFFFF;
  font-family: system-ui, -apple-system, sans-serif;
}
.card {
  width: min(380px, 88vw);
  padding: 24px;
  border-radius: 18px;
  background: #141414;
  border: 1px solid rgba(208, 208, 208, 0.35);
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
}
.tag {
  font-size: 11px;
  letter-spacing: 0.1em;
  color: #D0D0D0;
  font-weight: 700;
}
h2 { font-size: 18px; line-height: 1.4; margin: 12px 0; }
p { font-size: 14px; color: #D0D0D0; line-height: 1.5; }
.hidden { display: none; }
button {
  margin-top: 14px;
  width: 100%;
  padding: 11px 16px;
  border-radius: 10px;
  border: none;
  background: #D0D0D0;
  color: #FFFFFF;
  font-weight: 600;
  cursor: pointer;
}
button:hover { background: #808080; }`,
    js: `const btn = document.getElementById('toggleBtn');
const ans = document.getElementById('answer');
let shown = false;

btn.addEventListener('click', () => {
  shown = !shown;
  ans.classList.toggle('hidden', !shown);
  btn.textContent = shown ? 'Hide Answer' : 'Reveal Answer';
  console.log(shown ? 'Answer revealed by student.' : 'Answer hidden for recall.');
});

console.log('Interactive Study Card initialized.');`,
  },
  {
    id: 'projectile_sim',
    title: 'Projectile Trajectory Lab',
    tag: 'Canvas Physics',
    mode: 'web_sandbox',
    html: `<div class="wrap">
  <div class="bar">
    <label>Angle <input id="angle" type="range" min="15" max="80" value="45" /> <span id="angleVal">45°</span></label>
    <label>Speed <input id="speed" type="range" min="20" max="60" value="42" /> <span id="speedVal">42 m/s</span></label>
    <button id="launch">Launch</button>
  </div>
  <canvas id="sim" width="460" height="220"></canvas>
  <p id="stats"></p>
</div>`,
    css: `body { margin: 0; padding: 16px; background: #0A0A0A; color: #FFFFFF; font-family: system-ui, sans-serif; }
.wrap { max-width: 480px; margin: 0 auto; }
.bar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 10px; font-size: 12px; }
button { background: #D0D0D0; color: #FFFFFF; border: 0; padding: 6px 14px; border-radius: 8px; cursor: pointer; font-weight: 600; }
canvas { width: 100%; background: #141414; border: 1px solid #303030; border-radius: 12px; }
#stats { font-size: 12px; color: #D0D0D0; font-family: monospace; margin-top: 8px; }`,
    js: `const canvas = document.getElementById('sim');
const ctx = canvas.getContext('2d');
const angleEl = document.getElementById('angle');
const speedEl = document.getElementById('speed');
const statsEl = document.getElementById('stats');
const g = 9.81;

function draw() {
  const deg = Number(angleEl.value);
  const v = Number(speedEl.value);
  document.getElementById('angleVal').textContent = deg + '°';
  document.getElementById('speedVal').textContent = v + ' m/s';
  const rad = (deg * Math.PI) / 180;
  const tTotal = (2 * v * Math.sin(rad)) / g;
  const range = v * Math.cos(rad) * tTotal;
  const maxH = (v * v * Math.sin(rad) ** 2) / (2 * g);

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#D0D0D0';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let i = 0; i <= 80; i++) {
    const t = (tTotal * i) / 80;
    const x = v * Math.cos(rad) * t;
    const y = v * Math.sin(rad) * t - 0.5 * g * t * t;
    const px = 20 + x * 1.15;
    const py = canvas.height - 20 - y * 1.15;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  statsEl.textContent = \`Range: \${range.toFixed(1)} m | Max Height: \${maxH.toFixed(1)} m | Flight: \${tTotal.toFixed(2)} s\`;
  console.log(\`Computed trajectory: \${deg}°, \${v} m/s -> Range \${range.toFixed(1)} m\`);
}

angleEl.addEventListener('input', draw);
speedEl.addEventListener('input', draw);
document.getElementById('launch').addEventListener('click', draw);
draw();`,
  },
  {
    id: 'bubble_sort_viz',
    title: 'Sorting Visualizer',
    tag: 'Algorithms JS',
    mode: 'web_sandbox',
    html: `<div class="box">
  <div class="top">
    <strong>Bubble Sort Visualizer</strong>
    <button id="run">Sort Array</button>
  </div>
  <div id="bars" class="bars"></div>
</div>`,
    css: `body { margin: 0; padding: 18px; background: #0A0A0A; color: #FFFFFF; font-family: system-ui, sans-serif; }
.box { max-width: 460px; margin: 0 auto; background: #141414; border: 1px solid #303030; border-radius: 14px; padding: 16px; }
.top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
button { background: #D0D0D0; color: #FFFFFF; border: none; padding: 7px 14px; border-radius: 8px; cursor: pointer; font-weight: 600; }
.bars { display: flex; align-items: flex-end; gap: 8px; height: 160px; padding-top: 12px; }
.bar { flex: 1; background: #D0D0D0; border-radius: 6px 6px 0 0; text-align: center; font-size: 11px; padding-top: 4px; transition: height 0.2s; }`,
    js: `let arr = [64, 28, 85, 19, 52, 91, 37, 44];
const barsEl = document.getElementById('bars');

function render(active = -1) {
  barsEl.innerHTML = '';
  arr.forEach((val, idx) => {
    const d = document.createElement('div');
    d.className = 'bar';
    d.style.height = val + '%';
    d.style.background = idx === active ? '#D0D0D0' : '#D0D0D0';
    d.textContent = String(val);
    barsEl.appendChild(d);
  });
}

document.getElementById('run').addEventListener('click', async () => {
  arr = Array.from({ length: 8 }, () => Math.floor(Math.random() * 80) + 18);
  render();
  for (let i = 0; i < arr.length; i++) {
    for (let j = 0; j < arr.length - i - 1; j++) {
      if (arr[j] > arr[j + 1]) {
        [arr[j], arr[j + 1]] = [arr[j + 1], arr[j]];
        render(j + 1);
        await new Promise((r) => setTimeout(r, 120));
      }
    }
  }
  render();
  console.log('Sorted array:', arr.join(', '));
});

render();`,
  },
  {
    id: 'python_dsa',
    title: 'Python Binary Search Drill',
    tag: 'Python Lab',
    mode: 'ai_lab',
    language: 'Python',
    prompt: 'Explain time complexity and check for off-by-one bugs in this binary search implementation.',
    code: `def binary_search(nums, target):
    left, right = 0, len(nums) - 1
    while left <= right:
        mid = left + (right - left) // 2
        if nums[mid] == target:
            return mid
        elif nums[mid] < target:
            left = mid + 1
        else:
            right = mid - 1
    return -1

print(binary_search([2, 5, 9, 14, 21, 33], 14))`,
  },
];

function buildIsolatedSandboxDocument(html: string, css: string, js: string, sessionNonce: string): string {
  // Strictly isolated document executed inside <iframe sandbox="allow-scripts"> (NO allow-same-origin).
  const safeJs = js.replace(/<\/script>/gi, '<\\/script>');
  const safeCss = css.replace(/<\/style>/gi, '<\\/style>');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>${safeCss}</style>
</head>
<body>
${html}
<script>
(function () {
  var NONCE = ${JSON.stringify(sessionNonce)};
  function emit(level, args) {
    try {
      var text = Array.prototype.slice.call(args).map(function (item) {
        if (typeof item === 'string') return item;
        try { return JSON.stringify(item); } catch (e) { return String(item); }
      }).join(' ');
      parent.postMessage({ source: 'scarvex-sandbox', nonce: NONCE, level: level, text: text.slice(0, 1200) }, '*');
    } catch (e) {}
  }
  ['log', 'warn', 'error'].forEach(function (lvl) {
    var orig = console[lvl];
    console[lvl] = function () {
      emit(lvl, arguments);
      if (orig) orig.apply(console, arguments);
    };
  });
  window.onerror = function (message, _src, lineno, colno) {
    emit('error', [String(message) + ' (line ' + lineno + ':' + colno + ')']);
    return false;
  };
  window.addEventListener('unhandledrejection', function (ev) {
    emit('error', ['Unhandled Promise Rejection: ' + String(ev.reason || 'unknown')]);
  });
})();
</script>
<script>
try {
${safeJs}
} catch (err) {
  console.error(err && err.message ? err.message : String(err));
}
</script>
</body>
</html>`;
}

export function CodingAssistantView() {
  const { activeUid, offlineMode, awardXp } = useStudy();

  const [playgroundMode, setPlaygroundMode] = useState<'web_sandbox' | 'ai_lab'>('web_sandbox');

  // Web Sandbox State
  const [activeFileTab, setActiveFileTab] = useState<'html' | 'css' | 'js'>('html');
  const [htmlCode, setHtmlCode] = useState(STARTER_TEMPLATES[0].html || '');
  const [cssCode, setCssCode] = useState(STARTER_TEMPLATES[0].css || '');
  const [jsCode, setJsCode] = useState(STARTER_TEMPLATES[0].js || '');
  const [autoRun, setAutoRun] = useState(true);
  const [previewWidth, setPreviewWidth] = useState<'full' | 'tablet' | 'mobile'>('full');
  const [runCounter, setRunCounter] = useState(1);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([]);
  const sandboxNonceRef = useRef<string>(
    (() => {
      if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        return `scx_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
      }
      return `scx_${Date.now().toString(36)}`;
    })(),
  );

  // Multi-Language AI Code Lab State
  const [language, setLanguage] = useState('Python');
  const [action, setAction] = useState<'write' | 'debug' | 'explain' | 'optimize'>('write');
  const [prompt, setPrompt] = useState('');
  const [code, setCode] = useState('');
  const [output, setOutput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Saved Projects State (localStorage per user)
  const storageKey = `scarvex_coding_projects_v1_${activeUid || 'guest'}`;
  const [projectName, setProjectName] = useState('Interactive Study Card');
  const [savedProjects, setSavedProjects] = useState<SavedCodingProject[]>([]);
  const [showProjects, setShowProjects] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedCodingProject[];
        if (Array.isArray(parsed)) setSavedProjects(parsed);
      }
    } catch {
      // ignore storage errors
    }
  }, [storageKey]);

  const persistProjects = (next: SavedCodingProject[]) => {
    setSavedProjects(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next.slice(0, 30)));
    } catch {
      // ignore quota errors
    }
  };

  // Listen to isolated sandbox console messages (opaque origin 'null' + cryptographic nonce)
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== 'null') return;
      const data = ev.data as { source?: string; nonce?: string; level?: string; text?: string } | null;
      if (!data || data.source !== 'scarvex-sandbox' || data.nonce !== sandboxNonceRef.current) return;
      const lvl = data.level === 'error' || data.level === 'warn' ? data.level : 'log';
      const entry: ConsoleEntry = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        level: lvl,
        text: String(data.text || ''),
        ts: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      };
      setConsoleLogs((prev) => [...prev.slice(-49), entry]);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const [debouncedHtml, setDebouncedHtml] = useState(htmlCode);
  const [debouncedCss, setDebouncedCss] = useState(cssCode);
  const [debouncedJs, setDebouncedJs] = useState(jsCode);

  useEffect(() => {
    if (!autoRun) return;
    const t = window.setTimeout(() => {
      setDebouncedHtml(htmlCode);
      setDebouncedCss(cssCode);
      setDebouncedJs(jsCode);
    }, 420);
    return () => window.clearTimeout(t);
  }, [htmlCode, cssCode, jsCode, autoRun]);

  const triggerManualRun = () => {
    setConsoleLogs([]);
    setDebouncedHtml(htmlCode);
    setDebouncedCss(cssCode);
    setDebouncedJs(jsCode);
    setRunCounter((c) => c + 1);
  };

  const sandboxSrcDoc = useMemo(
    () => buildIsolatedSandboxDocument(debouncedHtml, debouncedCss, debouncedJs, sandboxNonceRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [debouncedHtml, debouncedCss, debouncedJs, runCounter],
  );

  const loadTemplate = (tpl: StarterTemplate) => {
    setProjectName(tpl.title);
    setConsoleLogs([]);
    setOutput('');
    setError(null);
    if (tpl.mode === 'web_sandbox') {
      setPlaygroundMode('web_sandbox');
      setHtmlCode(tpl.html || '');
      setCssCode(tpl.css || '');
      setJsCode(tpl.js || '');
      setDebouncedHtml(tpl.html || '');
      setDebouncedCss(tpl.css || '');
      setDebouncedJs(tpl.js || '');
      setRunCounter((c) => c + 1);
    } else {
      setPlaygroundMode('ai_lab');
      setLanguage(tpl.language || 'Python');
      setCode(tpl.code || '');
      setPrompt(tpl.prompt || '');
      setAction('explain');
    }
  };

  const handleSaveProject = () => {
    const cleanName = projectName.trim() || 'Untitled Code Project';
    const existingIdx = savedProjects.findIndex((p) => p.name.toLowerCase() === cleanName.toLowerCase());
    const entry: SavedCodingProject = {
      id: existingIdx >= 0 ? savedProjects[existingIdx].id : `proj_${Date.now().toString(36)}`,
      name: cleanName,
      mode: playgroundMode,
      language,
      html: htmlCode,
      css: cssCode,
      js: jsCode,
      code,
      prompt,
      updatedAtMs: Date.now(),
    };
    const next =
      existingIdx >= 0
        ? savedProjects.map((p, idx) => (idx === existingIdx ? entry : p))
        : [entry, ...savedProjects];
    persistProjects(next);
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 2000);
  };

  const handleExportHtml = () => {
    const fullDoc = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${projectName.replace(/[<>]/g, '')}</title>
<style>
${cssCode}
</style>
</head>
<body>
${htmlCode}
<script>
${jsCode}
</script>
</body>
</html>`;
    const blob = new Blob([fullDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'scarvex-sandbox'}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const runAiOnSandbox = async (aiAction: 'debug' | 'explain' | 'optimize') => {
    setBusy(true);
    setError(null);
    try {
      const combined = `<!-- index.html -->\n${htmlCode}\n\n/* styles.css */\n${cssCode}\n\n// script.js\n${jsCode}`;
      const res = await runCodingAssistant({
        language: 'HTML/CSS/JavaScript',
        action: aiAction,
        prompt:
          aiAction === 'debug'
            ? 'Inspect this web sandbox project for HTML, CSS, or JavaScript bugs and console errors.'
            : aiAction === 'explain'
              ? 'Explain how this HTML, CSS, and JavaScript project works step by step for a student.'
              : 'Suggest clean accessibility, performance, and code-quality improvements for this web project.',
        code: combined,
        offlineMode,
      });
      setOutput(res.output);
      await awardXp(20);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI assistant failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunAiLab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() && !code.trim()) {
      setError('Enter a coding prompt or paste source code.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await runCodingAssistant({
        language,
        action,
        prompt,
        code,
        offlineMode,
      });
      setOutput(res.output);
      await awardXp(20);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Coding request failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!output) return;
    await navigator.clipboard.writeText(output);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const activeSandboxValue =
    activeFileTab === 'html' ? htmlCode : activeFileTab === 'css' ? cssCode : jsCode;
  const setActiveSandboxValue = (val: string) => {
    if (activeFileTab === 'html') setHtmlCode(val);
    else if (activeFileTab === 'css') setCssCode(val);
    else setJsCode(val);
  };

  return (
    <div className="space-y-5">
      {/* Studio Header & Mode Switcher */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#222222] border border-[#292929] flex items-center justify-center text-[#D0D0D0] shrink-0">
              <Code2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg sm:text-xl font-semibold text-[var(--text-primary)]">
                SCARVEX AI Coding Playground
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Sandboxed browser HTML/CSS/JS live preview + Multi-language AI code generator, debugger &amp; explainer
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => setPlaygroundMode('web_sandbox')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  playgroundMode === 'web_sandbox'
                    ? 'bg-[#FFFFFF] text-[#000000]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                Live Web Sandbox
              </button>
              <button
                type="button"
                onClick={() => setPlaygroundMode('ai_lab')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  playgroundMode === 'ai_lab'
                    ? 'bg-[#FFFFFF] text-[#000000]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Multi-Language AI Lab
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowProjects((v) => !v)}
              className="min-h-[38px] px-3 rounded-xl bg-[var(--bg-canvas)] hover:border-[#52525B] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#D0D0D0]" />
              Saved ({savedProjects.length})
            </button>
          </div>
        </div>

        {/* Starter Tutorials & Project Save Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pt-3 border-t border-[var(--border-hairline)]">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="text-[11px] font-medium text-[var(--text-muted)] inline-flex items-center gap-1 shrink-0 mr-1">
              <BookOpen className="w-3.5 h-3.5 text-[#D0D0D0]" />
              Templates:
            </span>
            {STARTER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => loadTemplate(tpl)}
                className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-canvas)] hover:border-[#52525B] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0 transition-colors"
              >
                {tpl.title} <span className="text-[10px] text-[#D0D0D0] ml-1">{tpl.tag}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              maxLength={60}
              aria-label="Project title"
              placeholder="Project title..."
              className="min-h-[34px] w-44 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
            />
            <button
              type="button"
              onClick={handleSaveProject}
              className="min-h-[34px] px-3 rounded-lg bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
            >
              {savedToast ? <Check className="w-3.5 h-3.5 text-[#D0D0D0]" /> : <Save className="w-3.5 h-3.5 text-[#D0D0D0]" />}
              {savedToast ? 'Saved' : 'Save'}
            </button>
            {playgroundMode === 'web_sandbox' && (
              <button
                type="button"
                onClick={handleExportHtml}
                className="min-h-[34px] px-3 rounded-lg bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
                Export HTML
              </button>
            )}
          </div>
        </div>

        {/* Saved Projects List Drawer */}
        {showProjects && (
          <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-2">
            <p className="text-xs font-semibold text-[var(--text-primary)]">Saved Coding Projects</p>
            {savedProjects.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                No projects saved yet. Click Save above to store your current sandbox or algorithm lab locally.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {savedProjects.map((proj) => (
                  <div
                    key={proj.id}
                    className="p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setProjectName(proj.name);
                        setPlaygroundMode(proj.mode);
                        setLanguage(proj.language);
                        setHtmlCode(proj.html);
                        setCssCode(proj.css);
                        setJsCode(proj.js);
                        setDebouncedHtml(proj.html);
                        setDebouncedCss(proj.css);
                        setDebouncedJs(proj.js);
                        setCode(proj.code);
                        setPrompt(proj.prompt);
                        setRunCounter((c) => c + 1);
                        setShowProjects(false);
                      }}
                      className="text-left min-w-0 flex-1"
                    >
                      <p className="text-xs font-semibold text-[var(--text-primary)] truncate">{proj.name}</p>
                      <p className="text-[10px] text-[var(--text-muted)]">
                        {proj.mode === 'web_sandbox' ? 'Web Sandbox' : proj.language} ·{' '}
                        {new Date(proj.updatedAtMs).toLocaleDateString()}
                      </p>
                    </button>
                    <button
                      type="button"
                      aria-label="Delete project"
                      onClick={() => persistProjects(savedProjects.filter((p) => p.id !== proj.id))}
                      className="p-1.5 text-[var(--text-muted)] hover:text-[#FFFFFF]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* MODE 1: LIVE ISOLATED WEB SANDBOX */}
      {playgroundMode === 'web_sandbox' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* Code Editor Pane */}
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden flex flex-col min-h-[470px]">
              <div className="px-3 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 flex-wrap bg-[var(--bg-canvas)]">
                <div className="flex items-center gap-1">
                  {(
                    [
                      ['html', 'index.html'],
                      ['css', 'styles.css'],
                      ['js', 'script.js'],
                    ] as const
                  ).map(([tab, filename]) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setActiveFileTab(tab)}
                      className={`min-h-[32px] px-3 rounded-lg text-xs font-mono transition-colors ${
                        activeFileTab === tab
                          ? 'bg-[#FFFFFF] text-[#000000] font-semibold'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                      }`}
                    >
                      {filename}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoRun}
                      onChange={(e) => setAutoRun(e.target.checked)}
                      className="accent-[#FFFFFF]"
                    />
                    Auto-Run
                  </label>
                  <button
                    type="button"
                    onClick={triggerManualRun}
                    className="min-h-[32px] px-3 rounded-lg bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    Run
                  </button>
                </div>
              </div>

              <textarea
                value={activeSandboxValue}
                onChange={(e) => setActiveSandboxValue(e.target.value)}
                spellCheck={false}
                aria-label={`${activeFileTab.toUpperCase()} source code`}
                className="flex-1 w-full min-h-[340px] p-4 bg-[#111111] text-[#FFFFFF] font-mono text-xs leading-relaxed focus:outline-none resize-none"
              />

              {/* AI Sandbox Copilot Bar */}
              <div className="px-3 py-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] text-[var(--text-muted)] font-mono">
                  {activeSandboxValue.split('\n').length} lines · Browser-only isolated execution
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runAiOnSandbox('debug')}
                    className="min-h-[30px] px-2.5 rounded-lg bg-[var(--bg-surface)] hover:border-[#52525B] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Bug className="w-3 h-3 text-[#D0D0D0]" />
                    AI Debug
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runAiOnSandbox('explain')}
                    className="min-h-[30px] px-2.5 rounded-lg bg-[var(--bg-surface)] hover:border-[#52525B] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3 text-[#D0D0D0]" />
                    AI Explain
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runAiOnSandbox('optimize')}
                    className="min-h-[30px] px-2.5 rounded-lg bg-[var(--bg-surface)] hover:border-[#52525B] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Wrench className="w-3 h-3 text-[#D0D0D0]" />
                    AI Optimize
                  </button>
                </div>
              </div>
            </div>

            {/* Sandboxed Live Preview & Console */}
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden flex flex-col min-h-[470px]">
              <div className="px-3 py-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">Isolated Live Preview</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#181818] text-[#D0D0D0] border border-[#292929]">
                    sandbox=allow-scripts
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {(
                    [
                      ['full', Monitor, 'Desktop'],
                      ['tablet', Tablet, 'Tablet'],
                      ['mobile', Smartphone, 'Mobile'],
                    ] as const
                  ).map(([mode, Icon, label]) => (
                    <button
                      key={mode}
                      type="button"
                      title={label}
                      onClick={() => setPreviewWidth(mode)}
                      className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                        previewWidth === mode
                          ? 'bg-[#FFFFFF] text-[#000000]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  ))}
                  <button
                    type="button"
                    title="Reload Preview"
                    onClick={triggerManualRun}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 bg-[#111111] flex justify-center overflow-auto p-2">
                <iframe
                  key={runCounter}
                  title="SCARVEX Isolated Code Sandbox Preview"
                  sandbox="allow-scripts"
                  srcDoc={sandboxSrcDoc}
                  className={`h-full min-h-[280px] rounded-xl border border-white/10 bg-[#111111] transition-all ${
                    previewWidth === 'mobile'
                      ? 'w-[360px]'
                      : previewWidth === 'tablet'
                        ? 'w-[640px]'
                        : 'w-full'
                  }`}
                />
              </div>

              {/* Sandbox Console Output */}
              <div className="border-t border-[var(--border-hairline)] bg-[#111111]">
                <div className="px-3 py-1.5 border-b border-white/10 flex items-center justify-between text-[11px]">
                  <span className="font-mono text-[#A1A1AA] inline-flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5 text-[#D0D0D0]" />
                    Console ({consoleLogs.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setConsoleLogs([])}
                    className="text-[#A1A1AA] hover:text-[#FFFFFF] text-[10px]"
                  >
                    Clear
                  </button>
                </div>
                <div className="max-h-28 overflow-y-auto px-3 py-2 font-mono text-[11px] space-y-1">
                  {consoleLogs.length === 0 ? (
                    <p className="text-[#A1A1AA]">Console output from your sandbox script will appear here...</p>
                  ) : (
                    consoleLogs.map((entry) => (
                      <div
                        key={entry.id}
                        className={`flex items-start gap-2 ${
                          entry.level === 'error'
                            ? 'text-[#D0D0D0]'
                            : entry.level === 'warn'
                              ? 'text-[#FFFFFF]'
                              : 'text-[#FFFFFF]'
                        }`}
                      >
                        <span className="text-[#A1A1AA] shrink-0">{entry.ts}</span>
                        <span className="break-all">{entry.text}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {error && <p className="text-xs text-[#D0D0D0]">{error}</p>}

          {(busy || output) && (
            <section className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-[#D0D0D0] inline-flex items-center gap-1.5">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  AI Code Mentor Analysis
                </h3>
                {output && (
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="min-h-[34px] px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1.5"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-[#D0D0D0]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                )}
              </div>
              <pre className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] whitespace-pre-wrap overflow-x-auto leading-relaxed font-mono">
                {busy ? 'Analyzing your HTML, CSS, and JavaScript code...' : output}
              </pre>
            </section>
          )}
        </div>
      ) : (
        /* MODE 2: MULTI-LANGUAGE AI CODE LAB (Preserved & Upgraded) */
        <div className="space-y-5">
          <form
            onSubmit={handleRunAiLab}
            className="p-5 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-4"
          >
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {LANGUAGES.map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setLanguage(lang)}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-mono border whitespace-nowrap transition-colors ${
                    language === lang
                      ? 'bg-[#FFFFFF] text-[#000000] border-[#808080]'
                      : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {ACTIONS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setAction(a.id)}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-medium border transition-colors ${
                    action === a.id
                      ? 'bg-[#222222] text-[#D0D0D0] border-[#808080]'
                      : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              <input
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe what you want to build, debug, or understand (e.g. Dijkstra shortest path in Python)..."
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
              />
              <textarea
                rows={8}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                spellCheck={false}
                placeholder="// Optional: Paste existing code to debug, explain, or optimize..."
                className="w-full p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
              />
            </div>

            {error && <p className="text-xs text-[#D0D0D0]">{error}</p>}

            <button
              type="submit"
              disabled={busy}
              className="min-h-[46px] px-5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {busy ? 'Analyzing Code...' : `Run ${ACTIONS.find((a) => a.id === action)?.label}`}
            </button>
          </form>

          {output && (
            <section className="p-5 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  AI Solution &amp; Explanation
                </h3>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="min-h-[36px] px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1.5"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#D0D0D0]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] whitespace-pre-wrap overflow-x-auto leading-relaxed font-mono">
                {output}
              </pre>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
