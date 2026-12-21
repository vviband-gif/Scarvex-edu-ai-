import type { Express, Request, Response } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { cleanGeminiError, generateContentResilient } from './serverAiHelper.ts';
import { assertSafePublicUrl, sanitizeErrorForClient, validateBase64Pdf } from './serverSecurity.ts';

const MODEL_LYRICS_PRIMARY = 'gemini-4-hydrogen';
const MODEL_TTS_SINGLE = 'gemini-3.8-flash-lite-tts';
const MODEL_TTS_MULTI = 'gemini-3.8-flash-tts';

const ALLOWED_GENRES = new Set([
  'Rap',
  'Hip-Hop',
  'Pop',
  'Lo-fi',
  'Classical',
  'Electronic',
  'Acoustic',
  'Rock',
  'Folk',
  'Cinematic',
]);

const ALLOWED_SONG_MODES = new Set([
  'concept',
  'exam_memory',
  'qa_song',
  'vocabulary',
  'revision',
  'hard_concept',
]);

const ALLOWED_VOCALS = new Set([
  'female',
  'male',
  'duet',
  'spoken_rhythmic',
  'instrumental_focus',
]);

let lyricsAiClient: GoogleGenAI | null = null;
let vocalTtsAiClient: GoogleGenAI | null = null;

function hasGeminiKey(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key.trim() && key !== 'MY_GEMINI_API_KEY');
}

function getLyricsAi(): GoogleGenAI {
  if (!hasGeminiKey()) {
    throw new Error('Server AI key is unavailable. Configure GEMINI_API_KEY in Settings > Secrets.');
  }
  if (!lyricsAiClient) {
    lyricsAiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY!,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return lyricsAiClient;
}

function getVocalTtsAi(): GoogleGenAI {
  if (!hasGeminiKey()) {
    throw new Error('Server AI key is unavailable. Configure GEMINI_API_KEY in Settings > Secrets.');
  }
  if (!vocalTtsAiClient) {
    vocalTtsAiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY!,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return vocalTtsAiClient;
}

function safeStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function safeParseJson<T>(raw: string, fallback: T): T {
  const cleaned = String(raw ?? '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return fallback;
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first !== -1 && last > first) {
      try {
        return JSON.parse(cleaned.slice(first, last + 1)) as T;
      } catch {
        // fall through
      }
    }
    return fallback;
  }
}

function extractPdfPart(raw: unknown): { inlineData: { mimeType: string; data: string } } | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as { mimeType?: unknown; data?: unknown };
  const claimedMime = typeof obj.mimeType === 'string' ? obj.mimeType.toLowerCase().trim() : '';
  if (claimedMime && claimedMime !== 'application/pdf') return null;
  const checked = validateBase64Pdf(obj.data, 15_000_000);
  if (!checked.ok) return null;
  return { inlineData: { mimeType: 'application/pdf', data: checked.base64 } };
}

function isSafePublicHttpsUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
      host.includes(':')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function getExternalMusicConfig() {
  const apiUrl = safeStr(process.env.MUSIC_API_URL, 500);
  const apiKey = safeStr(process.env.MUSIC_API_KEY, 400);
  const providerName = safeStr(process.env.MUSIC_PROVIDER_NAME, 100) || 'External Music API';
  const connected = Boolean(apiUrl && apiKey && isSafePublicHttpsUrl(apiUrl));
  return { apiUrl, apiKey, providerName, connected };
}

// Per-IP sliding-window rate limiter
const musicRateMap = new Map<string, number[]>();
function checkMusicRateLimit(req: Request, res: Response, maxPerMin = 25): boolean {
  const ip = String(req.ip || req.socket?.remoteAddress || 'anon').slice(0, 64);
  const now = Date.now();
  const bucket = (musicRateMap.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (bucket.length >= maxPerMin) {
    res.status(429).json({ error: 'Too many Music Studio requests. Please wait a few seconds and retry.' });
    return false;
  }
  bucket.push(now);
  musicRateMap.set(ip, bucket);
  return true;
}

const REQUIRED_SECTION_ORDER = [
  'Intro',
  'Verse 1',
  'Chorus',
  'Verse 2',
  'Bridge',
  'Final Chorus',
  'Outro',
] as const;

interface RawSectionInput {
  label?: string;
  lines?: string[];
  speaker?: string;
}

function normalizeTimedSections(
  rawSections: RawSectionInput[],
  durationTarget: 'short' | 'medium' | 'full',
) {
  const targetTotalSec = durationTarget === 'short' ? 50 : durationTarget === 'full' ? 140 : 92;

  const byLabel = new Map<string, RawSectionInput>();
  for (const s of rawSections) {
    const key = safeStr(s?.label, 40).toLowerCase();
    if (key) byLabel.set(key, s);
  }

  const ordered = REQUIRED_SECTION_ORDER.map((label, idx) => {
    const matched = byLabel.get(label.toLowerCase()) ?? rawSections[idx];
    const cleanLines = Array.isArray(matched?.lines)
      ? matched.lines.map((l) => safeStr(l, 220)).filter(Boolean).slice(0, 10)
      : [];
    const rawSpeaker = safeStr(matched?.speaker, 20);
    const speaker: 'Lead' | 'Echo' | 'Both' =
      rawSpeaker === 'Echo' || rawSpeaker === 'Both' ? rawSpeaker : 'Lead';
    return {
      id: `sec_${idx + 1}`,
      label,
      lines: cleanLines.length > 0 ? cleanLines : [`[${label}]`],
      speaker,
    };
  });

  const weights = ordered.map((sec) =>
    Math.max(
      4,
      sec.lines.reduce((acc, line) => acc + Math.max(3, line.split(/\s+/).length), 0),
    ),
  );
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

  let cursor = 0;
  const timed = ordered.map((sec, idx) => {
    const share = Math.max(4, Math.round((weights[idx] / totalWeight) * targetTotalSec));
    const startSec = cursor;
    const endSec = idx === ordered.length - 1 ? Math.max(startSec + 4, targetTotalSec) : startSec + share;
    cursor = endSec;
    return {
      ...sec,
      startSec,
      endSec,
    };
  });

  const plainLyrics = timed
    .map((sec) => `[${sec.label}]\n${sec.lines.join('\n')}`)
    .join('\n\n');

  return {
    sections: timed,
    plainLyrics,
    estimatedDurationSec: timed[timed.length - 1]?.endSec ?? targetTotalSec,
  };
}

function buildGenreVocalStyle(
  genre: string,
  mood: string,
  language: string,
  bpm: number,
  musicalKey: string,
  vocalPreference: string,
): string {
  const voiceQuality =
    vocalPreference === 'male'
      ? 'rich warm male lead singer'
      : vocalPreference === 'duet'
        ? 'expressive melodic lead vocalist'
        : vocalPreference === 'spoken_rhythmic'
          ? 'groovy rhythmic hip-hop/rap vocal performer'
          : vocalPreference === 'instrumental_focus'
            ? 'soft airy indie melodic vocalist'
            : 'bright expressive female lead singer';

  const map: Record<string, string> = {
    Rap: `Sing and perform with tight rhythmic rap-singing melodic flow, bouncy pocket cadence, crisp rhyme delivery, and catchy sung hook lifts locked around ${bpm} BPM`,
    'Hip-Hop': `Perform with smooth melodic R&B/hip-hop singing flow, laid-back groove, warm pitch inflections, and catchy chorus hooks around ${bpm} BPM`,
    Pop: `Sing melodically like an upbeat pop singer with bright rising chorus notes, catchy sing-along phrasing, joyful energy, and musical cadence in ${musicalKey} around ${bpm} BPM`,
    'Lo-fi': `Sing softly and melodically like an intimate indie lo-fi singer with warm breathy phrasing, gentle pitch glides, and cozy rhythmic flow around ${bpm} BPM`,
    Classical: `Sing with graceful lyrical melodic expression, resonant classical phrasing, smooth legato pitch rises, and warm musical dynamics in ${musicalKey}`,
    Electronic: `Sing with crisp futuristic electro-pop melody, bright energetic chorus lift, rhythmic syllables, and soaring vocal phrasing around ${bpm} BPM`,
    Acoustic: `Sing warmly like an acoustic singer-songwriter with heartfelt melodic lines, natural guitar-song phrasing, and memorable sing-along refrains`,
    Rock: `Sing boldly like an anthemic rock vocalist with soaring high-energy chorus projection, driving rhythmic phrasing, and passionate musical peaks`,
    Folk: `Sing melodically like a lively folk storyteller with lilting musical phrasing, warm rhythmic bounce, and a catchy sing-along chorus`,
    Cinematic: `Sing with sweeping emotional melodic phrasing, dramatic dynamic swells, and inspiring anthemic chorus delivery in ${musicalKey}`,
  };
  const base = map[genre] ?? map.Pop;
  return `You are a ${voiceQuality}. ${base}. Mood: ${mood || 'Inspiring & Catchy'}. Language: ${language || 'English'}. IMPORTANT: Perform every line with genuine musical singing cadence, varied melodic pitch contour, rhythmic bounce, and soaring chorus emphasis—never read flatly like a textbook or monotone prose.`;
}

function formatLyricalSingingScript(
  rawSections: Array<{ label?: string; lines?: string[]; speaker?: string }>,
  plainLyrics: string,
): string {
  if (rawSections.length > 0) {
    return rawSections
      .map((sec) => {
        const lines = Array.isArray(sec.lines)
          ? sec.lines
              .map((l) => safeStr(l, 200))
              .filter(Boolean)
              .map((line) => line.replace(/\.$/, ''))
          : [];
        if (lines.length === 0) return '';
        const isChorus = (sec.label || '').toLowerCase().includes('chorus');
        // Keep flowing line breaks & breath marks rather than flat period-terminated prose
        const joined = isChorus ? lines.join(',\n') + '!' : lines.join(',\n');
        return joined;
      })
      .filter(Boolean)
      .join('\n<breath>\n')
      .trim()
      .slice(0, 3200);
  }

  return plainLyrics
    .replace(/\[[^\]]+\]/g, '')
    .replace(/\s+\n/g, '\n')
    .trim()
    .slice(0, 3200);
}

function pickPrebuiltVoice(vocalPreference: string): string {
  switch (vocalPreference) {
    case 'male':
      return 'Fenrir';
    case 'spoken_rhythmic':
      return 'Puck';
    case 'instrumental_focus':
      return 'Zephyr';
    case 'duet':
      return 'Kore';
    case 'female':
    default:
      return 'Kore';
  }
}

export function registerMusicRoutes(app: Express): void {
  // 1. Report available & connected audio providers (zero secrets leaked)
  app.get('/api/music/providers', (_req, res) => {
    const geminiReady = hasGeminiKey();
    const ext = getExternalMusicConfig();

    res.json({
      providers: [
        {
          id: 'gemini_vocal',
          name: 'SCARVEX AI Song Studio (Vocals + Music Mix)',
          kind: 'full_track_music',
          connected: geminiReady,
          description:
            'Expressive Gemini 3.8 melodic vocal performance automatically mastered with a genre-authentic stereo beat, bassline, chords, chorus hook, and studio reverb.',
          outputFormat: 'Stereo WAV',
          note: geminiReady
            ? 'Connected and 100% free for all SCARVEX students — includes Full Song, Karaoke Beat, and Vocals-Only mix modes.'
            : 'Configure GEMINI_API_KEY in server secrets to enable.',
        },
        {
          id: 'external_music_api',
          name: ext.providerName,
          kind: 'full_track_music',
          connected: ext.connected,
          description:
            'Configurable external full-track music API (Suno-compatible, ElevenLabs Music, or custom REST provider) configured via backend secrets.',
          outputFormat: 'MP3 / WAV',
          note: ext.connected
            ? `Connected securely on backend (${ext.providerName}).`
            : 'Not connected yet — set MUSIC_API_URL and MUSIC_API_KEY in server environment secrets. Audio is never simulated when disconnected.',
        },
      ],
    });
  });

  // 2. Steps 1-4: Topic / Note / PDF / Chapter -> Educational Concepts + Structured Original Song Lyrics
  app.post('/api/music/generate-lyrics', async (req, res) => {
    if (!checkMusicRateLimit(req, res, 30)) return;
    try {
      const topic = safeStr(req.body?.topic, 200);
      const subject = safeStr(req.body?.subject, 80) || 'General Science';
      const classLevel = safeStr(req.body?.classLevel, 80) || 'High School (Grade 11-12)';
      const language = safeStr(req.body?.language, 60) || 'English';
      const genreRaw = safeStr(req.body?.genre, 32);
      const genre = ALLOWED_GENRES.has(genreRaw) ? genreRaw : 'Pop';
      const songModeRaw = safeStr(req.body?.songMode, 32);
      const songMode = ALLOWED_SONG_MODES.has(songModeRaw) ? songModeRaw : 'concept';
      const sourceTypeRaw = safeStr(req.body?.sourceType, 24);
      const sourceType = ['topic', 'note', 'pdf', 'chapter'].includes(sourceTypeRaw)
        ? sourceTypeRaw
        : 'topic';
      const sourceTitle = safeStr(req.body?.sourceTitle, 200);
      const sourceText = safeStr(req.body?.sourceText, 24000);
      const durationTargetRaw = safeStr(req.body?.durationTarget, 16);
      const durationTarget: 'short' | 'medium' | 'full' =
        durationTargetRaw === 'short' || durationTargetRaw === 'full'
          ? durationTargetRaw
          : 'medium';
      const vocalRaw = safeStr(req.body?.vocalPreference, 32);
      const vocalPreference = ALLOWED_VOCALS.has(vocalRaw) ? vocalRaw : 'female';
      const difficultyRaw = safeStr(req.body?.difficulty, 24);
      const difficulty = ['Beginner', 'Intermediate', 'Advanced'].includes(difficultyRaw)
        ? difficultyRaw
        : 'Intermediate';
      const pdfPart = extractPdfPart(req.body?.pdfFile);

      if (!topic && !sourceText && !pdfPart) {
        res.status(400).json({
          error: 'Enter an educational topic, select a study note, upload a PDF, or paste a textbook chapter.',
        });
        return;
      }

      const modeInstructions: Record<string, string> = {
        concept:
          'Explain the core mechanism, cause-and-effect steps, and key facts clearly through memorable rhythmic lines.',
        exam_memory:
          'Pack high-yield exam formulas, mnemonic memory hooks, dates/rules, and common exam traps into catchy, unforgettable chorus lines.',
        qa_song:
          'Structure Verses and Bridge as crisp Question-and-Answer call-and-response lines (alternate Lead asking the study question and Echo singing the accurate answer).',
        vocabulary:
          'Highlight 8–10 essential domain vocabulary terms with accurate, rhythmically memorable definitions and examples.',
        revision:
          'Deliver a fast, dense, high-retention exam revision recap covering every key point cleanly.',
        hard_concept:
          'Demystify a challenging topic using vivid analogies, step-by-step progressions, and crystal-clear chorus takeaways.',
      };

      const lengthGuidance =
        durationTarget === 'short'
          ? 'Keep each section tight (2–3 concise lines per section, ~45–55 seconds spoken/sung).'
          : durationTarget === 'full'
            ? 'Write rich, full-length verses (4–6 lines per verse, 4 lines per chorus, ~130–150 seconds).'
            : 'Write balanced medium-length sections (3–4 lines per verse, 3–4 lines per chorus, ~85–100 seconds).';

      const promptText = `You are SCARVEX AI MUSIC STUDIO — an award-winning educational songwriter and curriculum specialist.
Transform the educational topic/source below into a 100% ORIGINAL, FACTUALLY ACCURATE educational song.

PARAMETERS:
- Topic: ${topic || sourceTitle || 'Source Material Song'}
- Subject: ${subject}
- Class / Grade Level: ${classLevel}
- Learning Difficulty: ${difficulty}
- Language: ${language} (Write ALL song lyrics naturally and fluently in ${language}; keep scientific symbols/formulas clear!)
- Music Genre: ${genre}
- Song Mode: ${songMode} — ${modeInstructions[songMode]}
- Vocal Preference: ${vocalPreference}
- Duration Target: ${lengthGuidance}
${sourceTitle ? `- Source Document Title: ${sourceTitle}` : ''}
${sourceText ? `\nSOURCE MATERIAL TO GROUND EVERY FACT IN:\n${sourceText}` : ''}
${pdfPart ? '\nCRITICAL: Read the attached PDF document thoroughly and ground every concept and lyric line in its real content.' : ''}

STRICT RULES:
1. 100% original lyrics — NEVER copy, paraphrase, or reference copyrighted song lyrics or imitate specific real-world artists.
2. Preserve strict academic & factual accuracy calibrated to ${classLevel} (${difficulty}).
3. Extract 5–8 essential educational concepts ("keyConcepts") and 3 concise "learningObjectives".
4. Provide realistic musical arrangement metadata: bpm (integer 65–160 matching ${genre}), musicalKey (e.g. "A minor", "C major"), mood, 3–5 instruments, and brief arrangementNotes.
5. Structure "sections" with EXACTLY these 7 labels in order:
   "Intro", "Verse 1", "Chorus", "Verse 2", "Bridge", "Final Chorus", "Outro".
6. Each section must contain an array of singable/rhythmic "lines" (no markdown asterisks or numbering inside lines) and "speaker" ("Lead", "Echo", or "Both").`;

      const contents = pdfPart ? { parts: [pdfPart, { text: promptText }] } : promptText;
      const ai = getLyricsAi();

      const lyricsResp = await generateContentResilient(ai, {
        model: MODEL_LYRICS_PRIMARY,
        contents,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              resolvedTopic: { type: Type.STRING },
              keyConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
              learningObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
              musicalBlueprint: {
                type: Type.OBJECT,
                properties: {
                  bpm: { type: Type.INTEGER },
                  musicalKey: { type: Type.STRING },
                  mood: { type: Type.STRING },
                  instruments: { type: Type.ARRAY, items: { type: Type.STRING } },
                  arrangementNotes: { type: Type.STRING },
                },
                required: ['bpm', 'musicalKey', 'mood', 'instruments', 'arrangementNotes'],
              },
              sections: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    speaker: { type: Type.STRING },
                    lines: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ['label', 'speaker', 'lines'],
                },
              },
            },
            required: ['title', 'keyConcepts', 'learningObjectives', 'musicalBlueprint', 'sections'],
          },
        },
      });

      const parsed = safeParseJson<{
        title?: string;
        resolvedTopic?: string;
        keyConcepts?: string[];
        learningObjectives?: string[];
        musicalBlueprint?: {
          bpm?: number;
          musicalKey?: string;
          mood?: string;
          instruments?: string[];
          arrangementNotes?: string;
        };
        sections?: RawSectionInput[];
      }>(lyricsResp.text ?? '', {});

      const { sections, plainLyrics, estimatedDurationSec } = normalizeTimedSections(
        Array.isArray(parsed.sections) ? parsed.sections : [],
        durationTarget,
      );

      const bpmRaw = Number(parsed.musicalBlueprint?.bpm);
      const bpm = Number.isFinite(bpmRaw) ? Math.min(180, Math.max(60, Math.round(bpmRaw))) : 104;

      res.json({
        title: safeStr(parsed.title, 180) || `${topic || sourceTitle || subject} Anthem`,
        topic: safeStr(parsed.resolvedTopic, 200) || topic || sourceTitle || subject,
        subject,
        classLevel,
        language,
        genre,
        songMode,
        sourceType,
        sourceTitle: sourceTitle || topic || 'Original Topic',
        durationTarget,
        vocalPreference,
        difficulty,
        keyConcepts: (Array.isArray(parsed.keyConcepts) ? parsed.keyConcepts : [])
          .map((c) => safeStr(c, 160))
          .filter(Boolean)
          .slice(0, 12),
        musicalBlueprint: {
          bpm,
          musicalKey: safeStr(parsed.musicalBlueprint?.musicalKey, 40) || 'A minor',
          mood: safeStr(parsed.musicalBlueprint?.mood, 80) || 'Focused & Inspiring',
          instruments: (Array.isArray(parsed.musicalBlueprint?.instruments)
            ? parsed.musicalBlueprint?.instruments
            : ['Synth Pad', 'Percussion', 'Bass']
          )
            .map((i) => safeStr(i, 60))
            .filter(Boolean)
            .slice(0, 6),
          arrangementNotes:
            safeStr(parsed.musicalBlueprint?.arrangementNotes, 500) ||
            `${genre} educational arrangement built for active recall.`,
          learningObjectives: (Array.isArray(parsed.learningObjectives)
            ? parsed.learningObjectives
            : []
          )
            .map((o) => safeStr(o, 220))
            .filter(Boolean)
            .slice(0, 5),
        },
        sections,
        plainLyrics,
        estimatedDurationSec,
      });
    } catch (err) {
      const msg = cleanGeminiError(err, 'Unable to compose educational song lyrics right now.');
      console.error('[/api/music/generate-lyrics]', msg);
      res.status(503).json({ error: msg });
    }
  });

  // 3. Steps 5-6: Real Audio Generation via Configurable Backend Provider (NEVER simulated when unconnected)
  app.post('/api/music/generate-audio', async (req, res) => {
    if (!checkMusicRateLimit(req, res, 15)) return;
    try {
      const providerId = safeStr(req.body?.providerId, 40) || 'gemini_vocal';
      const title = safeStr(req.body?.title, 180) || 'SCARVEX Study Song';
      const genre = safeStr(req.body?.genre, 32) || 'Pop';
      const language = safeStr(req.body?.language, 60) || 'English';
      const vocalPreference = safeStr(req.body?.vocalPreference, 32) || 'female';
      const songMode = safeStr(req.body?.songMode, 32) || 'concept';
      const mood = safeStr(req.body?.mood, 80) || 'Energetic & Clear';
      const musicalKey = safeStr(req.body?.musicalKey, 40) || 'A minor';
      const bpm = Math.min(180, Math.max(60, Math.round(Number(req.body?.bpm) || 104)));
      const durationTarget = safeStr(req.body?.durationTarget, 16) || 'medium';
      const rawSections: Array<{ label?: string; lines?: string[]; speaker?: string }> = Array.isArray(
        req.body?.sections,
      )
        ? req.body.sections.slice(0, 10)
        : [];
      const plainLyrics = safeStr(req.body?.plainLyrics, 8000);

      if (rawSections.length === 0 && !plainLyrics) {
        res.status(400).json({ error: 'Generated song lyrics are required before generating audio.' });
        return;
      }

      // Option A: Configurable External Full-Track Music Generation Provider (strictly never simulated!)
      if (providerId === 'external_music_api') {
        const ext = getExternalMusicConfig();
        if (!ext.connected) {
          res.status(422).json({
            code: 'PROVIDER_NOT_CONFIGURED',
            error:
              'No external full-track music provider is connected on the backend. Configure MUSIC_API_URL and MUSIC_API_KEY in server secrets, or switch to SCARVEX AI Song Studio.',
          });
          return;
        }

        const apiUrlCheck = await assertSafePublicUrl(ext.apiUrl, { httpsOnly: true, resolveDns: true });
        if (!apiUrlCheck.ok) {
          res.status(400).json({ error: 'Configured external music endpoint failed security validation.' });
          return;
        }

        const durationSec = durationTarget === 'short' ? 45 : durationTarget === 'full' ? 140 : 90;
        const upstreamController = new AbortController();
        const upstreamTimer = setTimeout(() => upstreamController.abort(), 25_000);
        let upstream: globalThis.Response;
        try {
          upstream = await fetch(apiUrlCheck.url.toString(), {
            method: 'POST',
            redirect: 'error',
            signal: upstreamController.signal,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${ext.apiKey}`,
            },
            body: JSON.stringify({
              title,
              genre,
              language,
              vocalPreference,
              songMode,
              mood,
              bpm,
              musicalKey,
              durationSec,
              lyrics:
                plainLyrics ||
                rawSections
                  .map((s) => `[${safeStr(s.label, 30)}]\n${(s.lines || []).join('\n')}`)
                  .join('\n\n'),
              prompt: `${genre} educational song in ${language}, ${bpm} BPM, ${musicalKey}, ${mood} mood, ${vocalPreference} vocal.`,
            }),
          });
        } finally {
          clearTimeout(upstreamTimer);
        }

        if (!upstream.ok) {
          res.status(502).json({
            error: sanitizeErrorForClient(
              `External music provider (${ext.providerName}) returned HTTP ${upstream.status}.`,
              'External music provider request failed.',
            ),
          });
          return;
        }

        const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
        const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
        if (contentType.startsWith('audio/')) {
          const contentLen = Number(upstream.headers.get('content-length') || '0');
          if (contentLen > MAX_AUDIO_BYTES) {
            res.status(502).json({ error: 'External audio file exceeded the 15 MB safety limit.' });
            return;
          }
          const buf = Buffer.from(await upstream.arrayBuffer());
          if (buf.length > MAX_AUDIO_BYTES) {
            res.status(502).json({ error: 'External audio file exceeded the 15 MB safety limit.' });
            return;
          }
          res.json({
            audioBase64: buf.toString('base64'),
            mimeType: contentType.split(';')[0] || 'audio/mpeg',
            providerId: 'external_music_api',
            providerName: ext.providerName,
          });
          return;
        }

        const jsonBody = (await upstream.json().catch(() => ({}))) as {
          audioBase64?: string;
          audio_base64?: string;
          mimeType?: string;
          mime_type?: string;
          audioUrl?: string;
          audio_url?: string;
        };

        const b64 = jsonBody.audioBase64 || jsonBody.audio_base64;
        if (typeof b64 === 'string' && b64.length > 100 && b64.length <= MAX_AUDIO_BYTES * 1.4) {
          res.json({
            audioBase64: b64.replace(/^data:[^;]+;base64,/, ''),
            mimeType: jsonBody.mimeType || jsonBody.mime_type || 'audio/mpeg',
            providerId: 'external_music_api',
            providerName: ext.providerName,
          });
          return;
        }

        const remoteUrl = jsonBody.audioUrl || jsonBody.audio_url;
        if (typeof remoteUrl === 'string' && isSafePublicHttpsUrl(remoteUrl)) {
          const remoteCheck = await assertSafePublicUrl(remoteUrl, { httpsOnly: true, resolveDns: true });
          if (remoteCheck.ok) {
            const audioController = new AbortController();
            const audioTimer = setTimeout(() => audioController.abort(), 20_000);
            try {
              const audioResp = await fetch(remoteCheck.url.toString(), {
                redirect: 'error',
                signal: audioController.signal,
              });
              const audioLen = Number(audioResp.headers.get('content-length') || '0');
              if (audioResp.ok && audioLen <= MAX_AUDIO_BYTES) {
                const audioBuf = Buffer.from(await audioResp.arrayBuffer());
                if (audioBuf.length <= MAX_AUDIO_BYTES) {
                  const rawMime = (audioResp.headers.get('content-type') || 'audio/mpeg').split(';')[0].trim().toLowerCase();
                  const audioMime = rawMime.startsWith('audio/') ? rawMime : 'audio/mpeg';
                  res.json({
                    audioBase64: audioBuf.toString('base64'),
                    mimeType: audioMime,
                    providerId: 'external_music_api',
                    providerName: ext.providerName,
                  });
                  return;
                }
              }
            } finally {
              clearTimeout(audioTimer);
            }
          }
        }

        res.status(502).json({
          error: `External music provider (${ext.providerName}) did not return playable audio data.`,
        });
        return;
      }

      // Option B: Built-in Free Expressive Singing Vocal Studio (Gemini 3.8 Flash TTS -> mixed with Studio Beat on client)
      const ttsAi = getVocalTtsAi();
      const styleInstruction = buildGenreVocalStyle(
        genre,
        mood,
        language,
        bpm,
        musicalKey,
        vocalPreference,
      );
      const isDuet = vocalPreference === 'duet' || songMode === 'qa_song';

      if (isDuet && rawSections.length > 0) {
        const parts: Array<{
          text: string;
          speechMetadata: { speaker: string; style: string };
        }> = [];

        for (let i = 0; i < rawSections.length; i++) {
          const sec = rawSections[i];
          const secLines = Array.isArray(sec.lines)
            ? sec.lines
                .map((l) => safeStr(l, 200))
                .filter(Boolean)
                .map((line) => line.replace(/\.$/, ''))
            : [];
          if (secLines.length === 0) continue;

          const isChorus = (sec.label || '').toLowerCase().includes('chorus');
          const speaker = sec.speaker === 'Echo' || i % 2 === 1 ? 'Echo' : 'Lead';
          const textChunk = `${speaker}: ${secLines.join(',\n')}${isChorus ? '!' : ''}`;
          parts.push({
            text: textChunk.slice(0, 650),
            speechMetadata: {
              speaker,
              style:
                speaker === 'Lead'
                  ? `${styleInstruction}${isChorus ? ' Sing this chorus brighter, higher-energy, and super catchy!' : ''}`
                  : `Expressive harmony & call-and-response singer singing melodically in ${genre} style at ${bpm} BPM (${musicalKey}). ${isChorus ? 'Soaring joyful chorus energy!' : mood}`,
            },
          });
        }

        const cappedParts = parts.slice(0, 7);
        if (cappedParts.length >= 2) {
          const response = await ttsAi.models.generateContent({
            model: MODEL_TTS_MULTI,
            contents: [{ role: 'user', parts: cappedParts as never }],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                multiSpeakerVoiceConfig: {
                  speakerVoiceConfigs: [
                    { speaker: 'Lead', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
                    { speaker: 'Echo', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } } },
                  ],
                },
              },
            },
          });

          const audioPart = response.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
          if (audioPart?.inlineData?.data) {
            res.json({
              audioBase64: audioPart.inlineData.data,
              mimeType: audioPart.inlineData.mimeType || 'audio/wav',
              providerId: 'gemini_vocal',
              providerName: 'SCARVEX AI Song Studio (Duet + Music Mix)',
            });
            return;
          }
        }
      }

      // Single-voice expressive singing vocal performance (prefer flagship gemini-3.8-flash-tts, fallback to flash-lite-tts)
      const lyricalScript = formatLyricalSingingScript(rawSections, plainLyrics);
      const voiceName = pickPrebuiltVoice(vocalPreference);

      let audioPart: { inlineData?: { data?: string; mimeType?: string } } | undefined;
      for (const ttsModel of [MODEL_TTS_MULTI, MODEL_TTS_SINGLE]) {
        try {
          const response = await ttsAi.models.generateContent({
            model: ttsModel,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: lyricalScript,
                    speechMetadata: {
                      style: styleInstruction,
                    },
                  } as never,
                ],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
            },
          });
          audioPart = response.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
          if (audioPart?.inlineData?.data) break;
        } catch (ttsErr) {
          if (ttsModel === MODEL_TTS_SINGLE) throw ttsErr;
          console.warn('[serverMusic] Falling back to flash-lite-tts:', ttsErr);
        }
      }

      if (!audioPart?.inlineData?.data) {
        res.status(502).json({
          error: 'Audio provider returned an empty audio stream. Please retry generation.',
        });
        return;
      }

      res.json({
        audioBase64: audioPart.inlineData.data,
        mimeType: audioPart.inlineData.mimeType || 'audio/wav',
        providerId: 'gemini_vocal',
        providerName: 'SCARVEX AI Song Studio (Vocals + Music Mix)',
      });
    } catch (err) {
      const msg = cleanGeminiError(err, 'Audio generation failed. Please try again.');
      console.error('[/api/music/generate-audio]', msg);
      res.status(503).json({ error: msg });
    }
  });
}
