import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Edit3,
  Film,
  Loader2,
  Music,
  Pause,
  Play,
  Save,
  Sparkles,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import {
  generateStoryVideoProject,
  type StoryVideoProject,
  type StoryVideoScene,
} from '../../lib/nextGenClient';
import { recordVerifiedProgressEvent } from '../../lib/progressTracker';

interface StoryVideoStudioViewProps {
  initialSeed?: { title: string; text: string } | null;
  onConsumeSeed?: () => void;
}

export function StoryVideoStudioView({ initialSeed, onConsumeSeed }: StoryVideoStudioViewProps) {
  const { activeUid, pdfs, profile, saveEcosystemRecord, awardXp } = useStudy();

  const [sourceMode, setSourceMode] = useState<'topic' | 'pdf' | 'notes'>('topic');
  const [topic, setTopic] = useState('');
  const [subject, setSubject] = useState('Physics');
  const [selectedPdfId, setSelectedPdfId] = useState('');
  const [notesText, setNotesText] = useState('');
  const [style, setStyle] = useState<
    'historical' | 'scifi_educational' | 'concept_explainer' | 'character_story' | 'visual_revision'
  >('concept_explainer');
  const [language, setLanguage] = useState(profile?.preferredLanguage || 'English');

  const [project, setProject] = useState<StoryVideoProject | null>(null);
  const [activeSceneIdx, setActiveSceneIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [narrationOn, setNarrationOn] = useState(true);
  const [ambientMusicOn, setAmbientMusicOn] = useState(false);
  const [recordingWebm, setRecordingWebm] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);

  useEffect(() => {
    if (initialSeed) {
      setSourceMode('notes');
      setTopic(initialSeed.title);
      setNotesText(initialSeed.text.slice(0, 12000));
      onConsumeSeed?.();
    }
  }, [initialSeed, onConsumeSeed]);

  // Ambient subtle monochrome study drone (Web Audio API)
  useEffect(() => {
    if (ambientMusicOn && isPlaying) {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 174; // Calm low focus tone
        gain.gain.value = 0.035;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        audioCtxRef.current = ctx;
        oscRef.current = osc;
      } catch {
        // ignore audio errors
      }
    } else {
      try {
        oscRef.current?.stop();
        void audioCtxRef.current?.close();
      } catch {
        // ignore
      }
      oscRef.current = null;
      audioCtxRef.current = null;
    }
    return () => {
      try {
        oscRef.current?.stop();
        void audioCtxRef.current?.close();
      } catch {
        // ignore
      }
    };
  }, [ambientMusicOn, isPlaying]);

  // Animated HTML5 Canvas Storyboard Renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !project) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const scene: StoryVideoScene = project.scenes[activeSceneIdx] || project.scenes[0];
    let raf = 0;
    const startMs = performance.now();

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const t = (now - startMs) / 1000;
      const W = canvas.width;
      const H = canvas.height;

      // Pure black monochrome studio backdrop
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, W, H);

      // Subtle architectural grid
      ctx.strokeStyle = '#181818';
      ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 0; y < H; y += 48) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // Scene Header
      ctx.fillStyle = '#A1A1AA';
      ctx.font = '600 13px monospace';
      ctx.fillText(
        `SCENE ${activeSceneIdx + 1}/${project.scenes.length} · ${project.subject.toUpperCase()}${scene.pageRef ? ` · [${scene.pageRef}]` : ''}`,
        36,
        42,
      );
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 26px sans-serif';
      ctx.fillText(scene.heading.slice(0, 56), 36, 78);

      // Animated Educational Visual Metaphor
      const cx = W * 0.68;
      const cy = H * 0.46;
      ctx.save();
      if (scene.visualType === 'orbit_motion') {
        ctx.strokeStyle = '#52525B';
        ctx.lineWidth = 2;
        [52, 92, 130].forEach((r) => {
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        });
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(cx, cy, 18, 0, Math.PI * 2);
        ctx.fill();
        [52, 92, 130].forEach((r, idx) => {
          const ang = t * (1.2 - idx * 0.3) + idx * 2;
          ctx.fillStyle = idx === 0 ? '#FFFFFF' : '#D4D4D8';
          ctx.beginPath();
          ctx.arc(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, 7, 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (scene.visualType === 'wave_graph') {
        ctx.strokeStyle = '#52525B';
        ctx.beginPath();
        ctx.moveTo(cx - 150, cy);
        ctx.lineTo(cx + 150, cy);
        ctx.stroke();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let x = -140; x <= 140; x += 4) {
          const y = Math.sin((x + t * 80) * 0.045) * 58;
          if (x === -140) ctx.moveTo(cx + x, cy + y);
          else ctx.lineTo(cx + x, cy + y);
        }
        ctx.stroke();
      } else {
        // Diagram flow / concept cards geometric animation
        for (let i = 0; i < 3; i++) {
          const bx = cx - 125 + i * 95;
          const by = cy - 32 + Math.sin(t * 2 + i) * 8;
          ctx.fillStyle = i === 1 ? '#FFFFFF' : '#181818';
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.fillRect(bx, by, 72, 64);
          ctx.strokeRect(bx, by, 72, 64);
          ctx.fillStyle = i === 1 ? '#000000' : '#FFFFFF';
          ctx.font = '700 18px monospace';
          ctx.fillText(`0${i + 1}`, bx + 24, by + 38);
        }
      }
      ctx.restore();

      // Key points on the left column
      ctx.fillStyle = '#E4E4E7';
      ctx.font = '500 15px sans-serif';
      (scene.keyPoints || []).slice(0, 4).forEach((pt, idx) => {
        const y = 136 + idx * 46;
        ctx.fillStyle = '#181818';
        ctx.fillRect(36, y - 22, 340, 34);
        ctx.strokeStyle = '#292929';
        ctx.strokeRect(36, y - 22, 340, 34);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(`• ${pt.slice(0, 42)}`, 48, y);
      });

      // Synchronized Caption Bar at bottom
      ctx.fillStyle = '#111111';
      ctx.fillRect(0, H - 86, W, 86);
      ctx.strokeStyle = '#292929';
      ctx.beginPath();
      ctx.moveTo(0, H - 86);
      ctx.lineTo(W, H - 86);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '500 16px sans-serif';
      const cap = scene.caption || scene.narration;
      ctx.fillText(cap.slice(0, 92), 36, H - 48);
      if (cap.length > 92) {
        ctx.fillStyle = '#A1A1AA';
        ctx.fillText(cap.slice(92, 184), 36, H - 22);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [project, activeSceneIdx]);

  // Playback sequencing & Voiceover narration
  useEffect(() => {
    if (!isPlaying || !project) return;
    const scene = project.scenes[activeSceneIdx];
    if (!scene) {
      setIsPlaying(false);
      return;
    }

    if (narrationOn && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(scene.narration);
      u.rate = 1.0;
      window.speechSynthesis.speak(u);
    }

    const timer = window.setTimeout(() => {
      if (activeSceneIdx + 1 < project.scenes.length) {
        setActiveSceneIdx((i) => i + 1);
      } else {
        setIsPlaying(false);
        if (activeUid) {
          recordVerifiedProgressEvent(activeUid, {
            category: 'story_video',
            title: `Watched: ${project.title}`,
            subject: project.subject,
            durationSeconds: project.scenes.reduce((s, sc) => s + (sc.durationSec || 7), 0),
            completed: true,
          });
        }
        void awardXp(15, { lessonCompleted: true, reason: `Visual Story: ${project.title}` });
      }
    }, Math.max(4, Math.min(20, scene.durationSec || 7)) * 1000);

    return () => {
      window.clearTimeout(timer);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [isPlaying, activeSceneIdx, project, narrationOn, activeUid, awardXp]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsPlaying(false);
    setError(null);
    setNotice(null);

    let sourceText = '';
    let resolvedTopic = topic.trim();
    if (sourceMode === 'pdf') {
      const pdf = pdfs.find((p) => p.id === selectedPdfId);
      if (!pdf) {
        setError('Select an uploaded PDF first.');
        return;
      }
      sourceText = pdf.extractedPages.join('\n\n') || pdf.studyPack?.fullSummary || pdf.title;
      if (!resolvedTopic) resolvedTopic = pdf.title;
    } else if (sourceMode === 'notes') {
      if (!notesText.trim()) {
        setError('Paste notes or chapter content first.');
        return;
      }
      sourceText = notesText.trim();
    } else if (!resolvedTopic) {
      setError('Enter a topic or concept to create an educational story & video.');
      return;
    }

    setGenerating(true);
    try {
      const res = await generateStoryVideoProject({
        topic: resolvedTopic || 'Educational Story',
        subject,
        sourceText: sourceText || undefined,
        style,
        language,
      });
      setProject({ ...res.story, id: `sv_${Date.now()}`, createdAt: Date.now() });
      setActiveSceneIdx(0);
      setNotice(`Created "${res.story.title}" with ${res.story.scenes.length} editable visual scenes.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Story & Video generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleUpdateScene = (idx: number, patch: Partial<StoryVideoScene>) => {
    if (!project) return;
    setProject({
      ...project,
      scenes: project.scenes.map((sc, i) => (i === idx ? { ...sc, ...patch } : sc)),
    });
  };

  const handleExportWebm = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !project) return;
    if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
      setError('WebM video recording is not supported in this browser. Use Export Script (.md) instead.');
      return;
    }
    setRecordingWebm(true);
    setNotice('Recording animated storyboard video (.webm)...');
    const stream = canvas.captureStream(24);
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40)}.webm`;
      a.click();
      URL.revokeObjectURL(url);
      setRecordingWebm(false);
      setNotice('Downloaded .webm animated video!');
    };
    recorder.start();

    for (let i = 0; i < project.scenes.length; i++) {
      setActiveSceneIdx(i);
      await new Promise((r) => setTimeout(r, 2500));
    }
    recorder.stop();
  };

  const handleSaveProject = async () => {
    if (!project) return;
    await saveEcosystemRecord({
      category: 'project',
      title: `Story Video: ${project.title}`,
      summary: `${project.subject} · ${project.style} · ${project.scenes.length} scenes`,
      status: 'story_video',
      score: project.scenes.length,
    });
    setNotice('Saved Story & Video project to your workspace.');
  };

  const activeScene = project?.scenes[activeSceneIdx] || null;

  return (
    <div className="space-y-5 pb-10">
      <div className="rounded-2xl bg-[#111111] border border-[#292929] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#FFFFFF] flex items-center gap-2">
            <Film className="w-5 h-5" />
            AI Story &amp; Video Generator
          </h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Turn PDFs, topics, and study notes into factually grounded animated educational storyboards with captions, voiceover, and WebM video export.
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-lg bg-[#181818] border border-[#292929] text-[11px] font-mono text-[#E4E4E7]">
          HTML5 Canvas Video Renderer + Script Editor
        </span>
      </div>

      {/* Generator Form */}
      <form onSubmit={handleGenerate} className="rounded-2xl bg-[#111111] border border-[#292929] p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'topic', label: 'Topic / Chapter' },
              { id: 'pdf', label: 'Uploaded PDF' },
              { id: 'notes', label: 'Study Notes' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setSourceMode(m.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                sourceMode === m.id
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                  : 'bg-[#181818] text-[#A1A1AA] border-[#292929]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Lesson title or topic..."
            className="rounded-xl bg-[#000000] border border-[#292929] px-3 py-2.5 text-xs text-[#FFFFFF]"
          />
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject (e.g. Biology, History)"
            className="rounded-xl bg-[#000000] border border-[#292929] px-3 py-2.5 text-xs text-[#FFFFFF]"
          />
          <select
            value={style}
            onChange={(e) => setStyle(e.target.value as typeof style)}
            className="rounded-xl bg-[#000000] border border-[#292929] px-3 py-2.5 text-xs text-[#FFFFFF]"
          >
            <option value="concept_explainer">Concept Explainer</option>
            <option value="historical">Historical Narrative</option>
            <option value="scifi_educational">Sci-Fi Educational</option>
            <option value="character_story">Character-Based Story</option>
            <option value="visual_revision">Visual Revision Sprint</option>
          </select>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="rounded-xl bg-[#000000] border border-[#292929] px-3 py-2.5 text-xs text-[#FFFFFF]"
          >
            {['English', 'Hindi', 'Spanish', 'French', 'German'].map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </div>

        {sourceMode === 'pdf' && (
          <select
            value={selectedPdfId}
            onChange={(e) => setSelectedPdfId(e.target.value)}
            className="w-full rounded-xl bg-[#000000] border border-[#292929] px-3 py-2.5 text-xs text-[#FFFFFF]"
          >
            <option value="">Select a PDF from your library...</option>
            {pdfs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        )}

        {sourceMode === 'notes' && (
          <textarea
            rows={4}
            value={notesText}
            onChange={(e) => setNotesText(e.target.value)}
            placeholder="Paste accurate textbook excerpts or study notes..."
            className="w-full rounded-xl bg-[#000000] border border-[#292929] p-3 text-xs text-[#FFFFFF]"
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="submit"
            disabled={generating}
            className="px-4 py-2.5 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-bold inline-flex items-center gap-2 hover:bg-[#E4E4E7] disabled:opacity-50"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {generating ? 'Building Storyboard...' : 'Generate Story & Video'}
          </button>
          {notice && <span className="text-xs text-[#E4E4E7]">{notice}</span>}
        </div>
        {error && (
          <div className="rounded-xl bg-[#181818] border border-[#52525B] px-3.5 py-2 text-xs text-[#FFFFFF]">
            {error}
          </div>
        )}
      </form>

      {/* Canvas Video Preview & Scene Editor */}
      {project && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 rounded-2xl bg-[#111111] border border-[#292929] overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-[#292929] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#FFFFFF]">{project.title}</h2>
                {project.sourceFidelityNote && (
                  <p className="text-[11px] text-[#A1A1AA]">{project.sourceFidelityNote}</p>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  className="px-3 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-bold inline-flex items-center gap-1"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {isPlaying ? 'Pause' : 'Play Video'}
                </button>
                <button
                  type="button"
                  onClick={() => setNarrationOn((n) => !n)}
                  className="p-1.5 rounded-lg bg-[#181818] border border-[#292929] text-[#FFFFFF]"
                  title="Toggle voice narration"
                >
                  {narrationOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setAmbientMusicOn((m) => !m)}
                  className={`px-2 py-1.5 rounded-lg border text-xs inline-flex items-center gap-1 ${
                    ambientMusicOn
                      ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                      : 'bg-[#181818] text-[#A1A1AA] border-[#292929]'
                  }`}
                >
                  <Music className="w-3.5 h-3.5" /> Music
                </button>
              </div>
            </div>

            <div className="p-3 bg-[#000000]">
              <canvas
                ref={canvasRef}
                width={800}
                height={450}
                className="w-full h-auto rounded-xl border border-[#292929]"
              />
            </div>

            {/* Scene Strip + Export Controls */}
            <div className="px-4 py-3 border-t border-[#292929] space-y-3">
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {project.scenes.map((sc, idx) => (
                  <button
                    key={sc.id || idx}
                    type="button"
                    onClick={() => setActiveSceneIdx(idx)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap border ${
                      activeSceneIdx === idx
                        ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF] font-semibold'
                        : 'bg-[#181818] text-[#A1A1AA] border-[#292929]'
                    }`}
                  >
                    Scene {idx + 1}: {sc.heading.slice(0, 18)}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={recordingWebm}
                  onClick={() => void handleExportWebm()}
                  className="px-3 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Video className="w-3.5 h-3.5" />
                  {recordingWebm ? 'Exporting .webm...' : 'Export Video (.webm)'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveProject()}
                  className="px-3 py-1.5 rounded-lg bg-[#181818] border border-[#292929] hover:border-[#FFFFFF] text-xs text-[#FFFFFF] inline-flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" /> Save to Workspace
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 36)}_storyboard.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#181818] border border-[#292929] hover:border-[#FFFFFF] text-xs text-[#FFFFFF] inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> Export Storyboard
                </button>
              </div>
            </div>
          </div>

          {/* Right Panel: Script & Scene Editor */}
          {activeScene && (
            <div className="lg:col-span-5 rounded-2xl bg-[#111111] border border-[#292929] p-5 space-y-3">
              <h3 className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA] flex items-center gap-1.5">
                <Edit3 className="w-3.5 h-3.5" /> Script &amp; Scene Editor (Scene {activeSceneIdx + 1})
              </h3>
              <div className="space-y-2.5">
                <label className="block text-xs text-[#A1A1AA]">
                  Scene Heading
                  <input
                    type="text"
                    value={activeScene.heading}
                    onChange={(e) => handleUpdateScene(activeSceneIdx, { heading: e.target.value })}
                    className="mt-1 w-full rounded-lg bg-[#000000] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
                  />
                </label>
                <label className="block text-xs text-[#A1A1AA]">
                  Voiceover Narration
                  <textarea
                    rows={3}
                    value={activeScene.narration}
                    onChange={(e) => handleUpdateScene(activeSceneIdx, { narration: e.target.value })}
                    className="mt-1 w-full rounded-lg bg-[#000000] border border-[#292929] p-2.5 text-xs text-[#FFFFFF]"
                  />
                </label>
                <label className="block text-xs text-[#A1A1AA]">
                  On-Screen Caption
                  <input
                    type="text"
                    value={activeScene.caption}
                    onChange={(e) => handleUpdateScene(activeSceneIdx, { caption: e.target.value })}
                    className="mt-1 w-full rounded-lg bg-[#000000] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-xs text-[#A1A1AA]">
                    Visual Style
                    <select
                      value={activeScene.visualType}
                      onChange={(e) =>
                        handleUpdateScene(activeSceneIdx, {
                          visualType: e.target.value as StoryVideoScene['visualType'],
                        })
                      }
                      className="mt-1 w-full rounded-lg bg-[#000000] border border-[#292929] px-2.5 py-2 text-xs text-[#FFFFFF]"
                    >
                      <option value="diagram_flow">Diagram Flow</option>
                      <option value="orbit_motion">Orbital Motion</option>
                      <option value="wave_graph">Wave / Signal Graph</option>
                      <option value="timeline">Timeline Cards</option>
                      <option value="concept_cards">Concept Cards</option>
                    </select>
                  </label>
                  <label className="block text-xs text-[#A1A1AA]">
                    Duration (sec)
                    <input
                      type="number"
                      min={4}
                      max={20}
                      value={activeScene.durationSec}
                      onChange={(e) =>
                        handleUpdateScene(activeSceneIdx, { durationSec: Number(e.target.value) || 7 })
                      }
                      className="mt-1 w-full rounded-lg bg-[#000000] border border-[#292929] px-2.5 py-2 text-xs font-mono text-[#FFFFFF]"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default StoryVideoStudioView;
