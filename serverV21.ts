import type { Express, Request, Response } from 'express';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  cleanGeminiError,
  getMultiAiProvidersStatus,
  parseAiJsonSafe,
  routeAiRequest,
  type AiProviderPreference,
} from './serverAiHelper.ts';
import { getClientIp, validateBase64Image } from './serverSecurity.ts';

function getAiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeProviderPref(val: unknown): AiProviderPreference {
  if (
    val === 'gemini_primary' ||
    val === 'gemini_fast' ||
    val === 'openai' ||
    val === 'openrouter'
  ) {
    return val;
  }
  return 'auto';
}

function parseDataUrlImage(dataUrl: string): { mimeType: string; data: string } | null {
  const checked = validateBase64Image(dataUrl, undefined, { maxBytes: 6 * 1024 * 1024, allowGif: false });
  if (!checked.ok) return null;
  return { mimeType: checked.mimeType, data: checked.base64 };
}

const v21RateBuckets = new Map<string, number[]>();
function checkV21RateLimit(req: Request, res: Response, maxPerMin = 35): boolean {
  const ip = getClientIp(req);
  const now = Date.now();
  const list = (v21RateBuckets.get(ip) ?? []).filter((ts) => now - ts < 60_000);
  if (list.length >= maxPerMin) {
    const retryAfterSec = Math.max(1, Math.ceil((60_000 - (now - list[0])) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(429).json({ error: `Rate limit reached. Retry in ${retryAfterSec}s.` });
    return false;
  }
  list.push(now);
  v21RateBuckets.set(ip, list);
  if (v21RateBuckets.size > 4000) {
    for (const [k, v] of v21RateBuckets) {
      if (!v.length || now - v[v.length - 1] > 60_000) v21RateBuckets.delete(k);
    }
  }
  return true;
}

function serializeContextCompact(ctx: unknown): string {
  if (!ctx || typeof ctx !== 'object') return 'No shared context enabled.';
  try {
    return JSON.stringify(ctx).slice(0, 12_000);
  } catch {
    return 'No shared context enabled.';
  }
}

const AGENT_DEFINITIONS: Record<
  string,
  { name: string; domain: string; systemInstruction: string; taskProfile: 'reasoning' | 'stem' | 'fast' }
> = {
  math_architect: {
    name: 'Mathematics Proof & Problem Agent',
    domain: 'Mathematics',
    taskProfile: 'stem',
    systemInstruction:
      'You are SCARVEX Mathematics Proof & Problem Agent. Deliver rigorous, step-by-step derivations, intuitive checks, edge cases, and exam-ready practice drills.',
  },
  science_lab: {
    name: 'STEM Physics, Chemistry & Biology Agent',
    domain: 'Science',
    taskProfile: 'stem',
    systemInstruction:
      'You are SCARVEX STEM Science Agent. Explain physical laws, chemical mechanisms, and biological pathways clearly with SI units, real-world analogies, and lab observations.',
  },
  coding_mentor: {
    name: 'Algorithms, Systems & Coding Agent',
    domain: 'Computer Science',
    taskProfile: 'stem',
    systemInstruction:
      'You are SCARVEX Coding & Systems Agent. Provide clean idiomatic code, Big-O time/space complexity analysis, debugging insights, and edge-case tests.',
  },
  research_scholar: {
    name: 'Academic Research & Synthesis Agent',
    domain: 'Research',
    taskProfile: 'reasoning',
    systemInstruction:
      'You are SCARVEX Academic Research Agent. Synthesize evidence across sources, surface research gaps, structure literature reviews, and suggest crisp outlines.',
  },
  exam_strategist: {
    name: 'Exam & Weak-Topic Strategist',
    domain: 'Exam Prep',
    taskProfile: 'reasoning',
    systemInstruction:
      'You are SCARVEX Exam Strategist Agent. Diagnose weak concepts from student quiz history, prioritize high-yield syllabus targets, and build rapid score-recovery drills.',
  },
  formula_specialist: {
    name: 'Formula & Units Specialist',
    domain: 'STEM Reference',
    taskProfile: 'stem',
    systemInstruction:
      'You are SCARVEX Formula Specialist Agent. Break down every symbol, dimensional analysis, derivation sketch, and common exam mistake.',
  },
  language_master: {
    name: 'Language, Essay & Vocabulary Agent',
    domain: 'Languages',
    taskProfile: 'fast',
    systemInstruction:
      'You are SCARVEX Language & Rhetoric Agent. Strengthen academic writing, multilingual comprehension, grammar clarity, and active vocabulary retention.',
  },
  teacher_curriculum: {
    name: 'Teacher Lesson & Rubric Architect',
    domain: 'Educators',
    taskProfile: 'reasoning',
    systemInstruction:
      'You are SCARVEX Teacher Curriculum Agent. Design differentiated lesson plans, grading rubrics, classroom discussion prompts, and group project briefs.',
  },
};

export function registerV21Routes(app: Express): void {
  app.use('/api/v21', (req, res, next) => {
    if (req.method === 'POST' && !checkV21RateLimit(req, res, 35)) return;
    next();
  });

  // 1. Multi-AI Brain Provider Status (no secrets ever returned)
  app.get('/api/v21/providers', (_req: Request, res: Response) => {
    const providers = getMultiAiProvidersStatus();
    res.json({
      version: '2.1.0',
      routingMode: 'adaptive_multi_engine',
      activeCount: providers.filter((p) => p.configured).length,
      providers,
    });
  });

  // 2. Central SCARVEX AI Agent System — Multi-Module Ecosystem Orchestrator
  app.post('/api/v21/brain/orchestrate', async (req: Request, res: Response) => {
    const goal = clampString(req.body?.goal, 2000);
    const role = req.body?.role === 'teacher' ? 'teacher' : 'student';
    const language = clampString(req.body?.language, 40) || 'English';
    const preferredProvider = sanitizeProviderPref(req.body?.preferredProvider);
    const studentContext = serializeContextCompact(req.body?.studentContext);

    if (!goal) {
      res.status(400).json({ error: 'Please enter a learning goal or instruction for the SCARVEX AI Brain.' });
      return;
    }

    const ai = getAiClient();
    const prompt = `User role: ${role}
Preferred output language: ${language}
User goal: ${goal}

Shared permission-controlled student ecosystem context (JSON):
${studentContext}

Coordinate the 6 SCARVEX ecosystem agents (Notebook AI, AI Tutor, Exam AI, Planner AI, Music Studio AI, Analytics AI) to produce a cohesive, executable multi-module plan.
Return STRICT JSON with this exact shape:
{
  "headline": "concise strategic title",
  "executiveSummary": "2-4 sentence diagnosis and plan grounded in the shared student context",
  "detectedWeakTopics": ["topic 1", "topic 2"],
  "agentContributions": [
    {
      "agent": "Notebook AI" | "AI Tutor" | "Exam AI" | "Planner AI" | "Music Studio AI" | "Analytics AI",
      "insight": "specific concrete finding or recommendation referencing the user's real notes/quizzes/goals when available",
      "priority": "high" | "medium" | "low"
    }
  ],
  "recommendedActions": [
    {
      "id": "act-1",
      "type": "create_note" | "schedule_revision" | "create_flashcards" | "create_song" | "ask_tutor" | "open_quiz" | "open_3d_lab",
      "label": "short action button label",
      "description": "1-sentence explanation of what this executes",
      "subject": "subject name",
      "topic": "specific topic",
      "noteContent": "optional rich markdown note if type is create_note",
      "durationMin": 35,
      "flashcards": [{ "front": "question", "back": "answer", "hint": "short hint" }]
    }
  ]
}
Include 4 to 6 diverse executable recommendedActions spanning multiple modules (notes, planner, flashcards, music song, tutor).`;

    try {
      const routed = await routeAiRequest(ai, {
        task: 'orchestrator',
        preferredProvider,
        contents: prompt,
        plainPromptForFallback: prompt,
        systemInstruction:
          'You are the central SCARVEX AI Brain coordinating all educational modules. Return only valid JSON with realistic, accurate, actionable educational outputs.',
        expectJson: true,
        thinkingLevel: ThinkingLevel.LOW,
      });

      const parsed = parseAiJsonSafe(routed.text, {
        headline: 'Coordinated Learning Strategy',
        executiveSummary: routed.text.slice(0, 600),
        detectedWeakTopics: [] as string[],
        agentContributions: [] as Array<{ agent: string; insight: string; priority: string }>,
        recommendedActions: [] as Array<Record<string, unknown>>,
      });

      res.json({
        ...parsed,
        meta: {
          providerId: routed.providerId,
          providerLabel: routed.providerLabel,
          model: routed.model,
          latencyMs: routed.latencyMs,
        },
      });
    } catch (err) {
      res.status(502).json({ error: cleanGeminiError(err, 'AI Brain orchestration failed. Please retry.') });
    }
  });

  // 3. Specialized AI Agent Marketplace Runner
  app.post('/api/v21/agents/run', async (req: Request, res: Response) => {
    const agentId = clampString(req.body?.agentId, 64);
    const taskPrompt = clampString(req.body?.prompt, 4000);
    const subject = clampString(req.body?.subject, 80) || 'General';
    const difficulty = clampString(req.body?.difficulty, 32) || 'Intermediate';
    const language = clampString(req.body?.language, 40) || 'English';
    const preferredProvider = sanitizeProviderPref(req.body?.preferredProvider);
    const studentContext = serializeContextCompact(req.body?.studentContext);

    const def = AGENT_DEFINITIONS[agentId];
    if (!def) {
      res.status(400).json({ error: 'Unknown specialized agent selected.' });
      return;
    }
    if (!taskPrompt) {
      res.status(400).json({ error: 'Please enter a prompt or problem for the agent.' });
      return;
    }

    const ai = getAiClient();
    const prompt = `Agent: ${def.name} (${def.domain})
Subject: ${subject}
Difficulty calibration: ${difficulty}
Language: ${language}
Shared student context: ${studentContext}

User request:
${taskPrompt}

Return STRICT JSON:
{
  "title": "clear concise title",
  "answerMarkdown": "thorough, well-structured Markdown answer with headings, formulas/code where appropriate, and clear steps",
  "keyTakeaways": ["takeaway 1", "takeaway 2", "takeaway 3"],
  "followUpDrill": "one active-recall question to verify mastery",
  "suggestedFlashcards": [
    { "front": "concept question", "back": "concise answer", "hint": "memory cue" }
  ]
}`;

    try {
      const routed = await routeAiRequest(ai, {
        task: def.taskProfile,
        preferredProvider,
        contents: prompt,
        plainPromptForFallback: prompt,
        systemInstruction: `${def.systemInstruction} Always return valid JSON only.`,
        expectJson: true,
        thinkingLevel: ThinkingLevel.LOW,
      });

      const parsed = parseAiJsonSafe(routed.text, {
        title: `${def.name} Output`,
        answerMarkdown: routed.text,
        keyTakeaways: [] as string[],
        followUpDrill: '',
        suggestedFlashcards: [] as Array<{ front: string; back: string; hint: string }>,
      });

      res.json({
        agentId,
        agentName: def.name,
        domain: def.domain,
        ...parsed,
        meta: {
          providerId: routed.providerId,
          providerLabel: routed.providerLabel,
          model: routed.model,
          latencyMs: routed.latencyMs,
        },
      });
    } catch (err) {
      res.status(502).json({ error: cleanGeminiError(err, 'Specialized agent run failed.') });
    }
  });

  // 4. Cross-Subject Knowledge Graph AI
  app.post('/api/v21/knowledge-graph', async (req: Request, res: Response) => {
    const focusTopic = clampString(req.body?.focusTopic, 200);
    const preferredProvider = sanitizeProviderPref(req.body?.preferredProvider);
    const studentContext = serializeContextCompact(req.body?.studentContext);

    const ai = getAiClient();
    const prompt = `Build a cross-subject educational Knowledge Graph connecting related topics across the student's subjects, notes, uploaded PDFs, quizzes, and focus topic.
Focus topic (optional): ${focusTopic || 'Synthesize across all active subjects in student context'}
Shared student context: ${studentContext}

Return STRICT JSON:
{
  "graphTitle": "concise title",
  "nodes": [
    {
      "id": "n1",
      "label": "Topic Name (2-4 words)",
      "subject": "Subject",
      "mastery": "mastered" | "developing" | "needs_focus",
      "summary": "2-sentence explanation of the concept",
      "prerequisites": ["Prereq 1"]
    }
  ],
  "edges": [
    { "from": "n1", "to": "n2", "relation": "enables" | "applies_to" | "contrasts_with" | "prerequisite_for" }
  ],
  "crossSubjectBridges": [
    { "fromSubject": "Physics", "toSubject": "Mathematics", "connection": "How these concepts reinforce each other" }
  ]
}
Produce 8 to 12 well-connected nodes and 10 to 16 meaningful edges.`;

    try {
      const routed = await routeAiRequest(ai, {
        task: 'reasoning',
        preferredProvider,
        contents: prompt,
        plainPromptForFallback: prompt,
        systemInstruction: 'You are SCARVEX Knowledge Graph AI. Return only valid JSON.',
        expectJson: true,
      });

      const parsed = parseAiJsonSafe(routed.text, {
        graphTitle: focusTopic || 'Personal Knowledge Graph',
        nodes: [],
        edges: [],
        crossSubjectBridges: [],
      });

      res.json({
        ...parsed,
        meta: {
          providerId: routed.providerId,
          providerLabel: routed.providerLabel,
          model: routed.model,
          latencyMs: routed.latencyMs,
        },
      });
    } catch (err) {
      res.status(502).json({ error: cleanGeminiError(err, 'Knowledge graph generation failed.') });
    }
  });

  // 5. Adaptive Learning Engine
  app.post('/api/v21/adaptive-profile', async (req: Request, res: Response) => {
    const targetSubject = clampString(req.body?.subject, 80) || 'All Subjects';
    const preferredProvider = sanitizeProviderPref(req.body?.preferredProvider);
    const studentContext = serializeContextCompact(req.body?.studentContext);

    const ai = getAiClient();
    const prompt = `Analyze this student's real learning telemetry and calibrate an Adaptive Learning Plan.
Focus subject: ${targetSubject}
Telemetry & context: ${studentContext}

Return STRICT JSON:
{
  "recommendedTier": "Foundational" | "Standard" | "Mastery" | "Olympiad",
  "explanationStyle": "short description of ideal depth, pacing, and analogy density",
  "readinessScore": 74,
  "subjectMastery": [
    { "subject": "Subject Name", "masteryPct": 68, "recommendedDifficulty": "Intermediate", "nextMilestone": "specific concept to master next" }
  ],
  "adaptiveDrills": [
    {
      "id": "d1",
      "subject": "Subject",
      "difficulty": "Foundational" | "Standard" | "Mastery",
      "question": "tailored practice question",
      "hint": "guided scaffold hint",
      "answer": "clear step-by-step solution"
    }
  ]
}
Provide 3 to 5 subjectMastery items and 3 adaptiveDrills.`;

    try {
      const routed = await routeAiRequest(ai, {
        task: 'reasoning',
        preferredProvider,
        contents: prompt,
        plainPromptForFallback: prompt,
        systemInstruction: 'You are SCARVEX Adaptive Learning Engine. Return strictly valid JSON.',
        expectJson: true,
      });
      const parsed = parseAiJsonSafe(routed.text, {
        recommendedTier: 'Standard',
        explanationStyle: 'Structured step-by-step explanations with worked examples.',
        readinessScore: 70,
        subjectMastery: [],
        adaptiveDrills: [],
      });
      res.json({
        ...parsed,
        meta: {
          providerId: routed.providerId,
          providerLabel: routed.providerLabel,
          model: routed.model,
          latencyMs: routed.latencyMs,
        },
      });
    } catch (err) {
      res.status(502).json({ error: cleanGeminiError(err, 'Adaptive calibration failed.') });
    }
  });

  // 6. AI Textbook Chapter Converter
  app.post('/api/v21/study-tools/textbook-convert', async (req: Request, res: Response) => {
    const title = clampString(req.body?.title, 180) || 'Textbook Chapter';
    const subject = clampString(req.body?.subject, 80) || 'General';
    const chapterText = clampString(req.body?.chapterText, 30_000);
    const language = clampString(req.body?.language, 40) || 'English';

    if (chapterText.length < 40) {
      res.status(400).json({ error: 'Please paste at least 40 characters of textbook chapter text or select a PDF.' });
      return;
    }

    const ai = getAiClient();
    const prompt = `Convert this textbook chapter into a complete structured study pack in ${language}.
Chapter Title: ${title}
Subject: ${subject}
Chapter Content:
${chapterText}

Return STRICT JSON:
{
  "chapterTitle": "refined chapter title",
  "subject": "${subject}",
  "executiveSummary": "clear 3-5 sentence synthesis",
  "structuredNotesMarkdown": "comprehensive markdown notes with headings, bullet points, definitions, and examples",
  "keyConcepts": [{ "term": "Concept", "definition": "Clear definition" }],
  "keyFormulas": [{ "expression": "formula or rule", "usage": "when and how to apply it" }],
  "examQuestions": [{ "question": "exam-style question", "modelAnswer": "concise marking-scheme answer" }],
  "flashcards": [{ "front": "prompt", "back": "answer", "hint": "short clue" }],
  "songTopicSeed": "concise 1-line topic brief for turning this chapter into a memory song"
}`;

    try {
      const routed = await routeAiRequest(ai, {
        task: 'reasoning',
        contents: prompt,
        plainPromptForFallback: prompt,
        systemInstruction: 'You are SCARVEX Textbook Chapter Converter. Return strictly valid JSON.',
        expectJson: true,
      });
      const parsed = parseAiJsonSafe(routed.text, {
        chapterTitle: title,
        subject,
        executiveSummary: '',
        structuredNotesMarkdown: routed.text,
        keyConcepts: [],
        keyFormulas: [],
        examQuestions: [],
        flashcards: [],
        songTopicSeed: title,
      });
      res.json({
        ...parsed,
        meta: {
          providerId: routed.providerId,
          providerLabel: routed.providerLabel,
          model: routed.model,
          latencyMs: routed.latencyMs,
        },
      });
    } catch (err) {
      res.status(502).json({ error: cleanGeminiError(err, 'Textbook chapter conversion failed.') });
    }
  });

  // 7. Automatic Handwritten Notes Recognition (Multimodal Vision OCR)
  app.post('/api/v21/study-tools/handwriting-ocr', async (req: Request, res: Response) => {
    const imageDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';
    const subject = clampString(req.body?.subject, 80) || 'General';
    const language = clampString(req.body?.language, 40) || 'English';

    const parsedImg = parseDataUrlImage(imageDataUrl);
    if (!parsedImg) {
      res.status(400).json({ error: 'Please upload a valid PNG, JPG, or WEBP image (max 6 MB) of handwritten notes.' });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: 'Vision recognition requires a configured Gemini API key on the server.' });
      return;
    }

    const textPrompt = `Carefully transcribe ALL handwritten text, equations, diagrams/labels, and bullet lists from this image.
Subject hint: ${subject}
Output language: ${language}

Return STRICT JSON:
{
  "suggestedTitle": "clear title for the transcribed notes",
  "subject": "${subject}",
  "confidenceNote": "brief note on legibility (e.g., High clarity or noted unclear words)",
  "rawTranscript": "faithful line-by-line transcription",
  "cleanedMarkdown": "cleanly formatted Markdown study notes with headings, equations, and corrected spelling",
  "extractedFormulas": ["formula 1"],
  "keyTakeaways": ["point 1", "point 2"],
  "flashcards": [{ "front": "question", "back": "answer", "hint": "cue" }]
}`;

    try {
      const routed = await routeAiRequest(ai, {
        task: 'multimodal',
        preferredProvider: 'gemini_primary',
        contents: {
          parts: [
            { inlineData: { mimeType: parsedImg.mimeType, data: parsedImg.data } },
            { text: textPrompt },
          ],
        },
        systemInstruction:
          'You are SCARVEX Handwritten Notes OCR Engine. Transcribe handwriting accurately without inventing unseen facts. Return valid JSON only.',
        expectJson: true,
      });

      const parsed = parseAiJsonSafe(routed.text, {
        suggestedTitle: `${subject} Handwritten Notes`,
        subject,
        confidenceNote: 'Transcribed from uploaded image',
        rawTranscript: routed.text,
        cleanedMarkdown: routed.text,
        extractedFormulas: [],
        keyTakeaways: [],
        flashcards: [],
      });

      res.json({
        ...parsed,
        meta: {
          providerId: routed.providerId,
          providerLabel: routed.providerLabel,
          model: routed.model,
          latencyMs: routed.latencyMs,
        },
      });
    } catch (err) {
      res.status(502).json({ error: cleanGeminiError(err, 'Handwriting recognition failed.') });
    }
  });

  // 8. AI Educational Diagram Generator (Safe Structured Monochrome SVG Spec)
  app.post('/api/v21/study-tools/diagram', async (req: Request, res: Response) => {
    const topic = clampString(req.body?.topic, 200);
    const diagramType = clampString(req.body?.diagramType, 40) || 'flowchart';
    const subject = clampString(req.body?.subject, 80) || 'Science';

    if (!topic) {
      res.status(400).json({ error: 'Please enter a concept or process to diagram.' });
      return;
    }

    const ai = getAiClient();
    const prompt = `Create a precise, clean educational diagram layout for: "${topic}" (Subject: ${subject}, Style: ${diagramType}).
Coordinate canvas: width 900, height 520. Keep nodes evenly spaced with zero overlap (x between 90 and 810, y between 70 and 450).
Return STRICT JSON:
{
  "title": "Diagram Title",
  "diagramType": "flowchart" | "cycle" | "hierarchy" | "architecture" | "anatomy_map",
  "caption": "2-sentence educational explanation of the visual",
  "nodes": [
    {
      "id": "n1",
      "label": "Short Label (max 24 chars)",
      "sublabel": "Brief detail (max 34 chars)",
      "x": 180,
      "y": 140,
      "shape": "rect" | "rounded" | "circle" | "diamond",
      "emphasis": "primary" | "secondary" | "muted"
    }
  ],
  "edges": [
    { "from": "n1", "to": "n2", "label": "short arrow label", "dashed": false }
  ],
  "walkthroughSteps": ["Step 1 explanation", "Step 2 explanation"]
}
Create 5 to 9 crisp nodes and 5 to 11 clear edges.`;

    try {
      const routed = await routeAiRequest(ai, {
        task: 'stem',
        contents: prompt,
        plainPromptForFallback: prompt,
        systemInstruction: 'You are SCARVEX Educational Diagram Architect. Produce non-overlapping coordinates inside 900x520. Return valid JSON only.',
        expectJson: true,
      });

      const parsed = parseAiJsonSafe(routed.text, {
        title: topic,
        diagramType,
        caption: '',
        nodes: [],
        edges: [],
        walkthroughSteps: [],
      });

      res.json({
        ...parsed,
        meta: {
          providerId: routed.providerId,
          providerLabel: routed.providerLabel,
          model: routed.model,
          latencyMs: routed.latencyMs,
        },
      });
    } catch (err) {
      res.status(502).json({ error: cleanGeminiError(err, 'Educational diagram generation failed.') });
    }
  });

  // 9. Formula Explanation Engine
  app.post('/api/v21/study-tools/formula-explain', async (req: Request, res: Response) => {
    const formula = clampString(req.body?.formula, 300);
    const subject = clampString(req.body?.subject, 80) || 'Physics / Math';
    const level = clampString(req.body?.level, 40) || 'High School / Undergraduate';

    if (!formula) {
      res.status(400).json({ error: 'Please enter a formula or theorem to explain.' });
      return;
    }

    const ai = getAiClient();
    const prompt = `Explain this formula thoroughly for a ${level} student.
Formula: ${formula}
Subject: ${subject}

Return STRICT JSON:
{
  "formulaName": "Official Name",
  "canonicalForm": "clean text/unicode representation",
  "subject": "${subject}",
  "variables": [{ "symbol": "v", "meaning": "what it represents", "siUnit": "m/s" }],
  "physicalIntuition": "clear plain-English intuition of why the relationship behaves this way",
  "derivationSteps": ["step 1", "step 2", "step 3"],
  "workedExample": {
    "problem": "realistic numeric exam problem",
    "steps": ["step 1", "step 2"],
    "answer": "final answer with units"
  },
  "commonMistakes": ["trap 1", "trap 2"],
  "relatedFormulas": ["related formula 1", "related formula 2"]
}`;

    try {
      const routed = await routeAiRequest(ai, {
        task: 'stem',
        contents: prompt,
        plainPromptForFallback: prompt,
        systemInstruction: 'You are SCARVEX Formula Explanation Engine. Be mathematically and dimensionally exact. Return valid JSON only.',
        expectJson: true,
      });
      const parsed = parseAiJsonSafe(routed.text, {
        formulaName: formula,
        canonicalForm: formula,
        subject,
        variables: [],
        physicalIntuition: routed.text,
        derivationSteps: [],
        workedExample: { problem: '', steps: [], answer: '' },
        commonMistakes: [],
        relatedFormulas: [],
      });
      res.json({
        ...parsed,
        meta: {
          providerId: routed.providerId,
          providerLabel: routed.providerLabel,
          model: routed.model,
          latencyMs: routed.latencyMs,
        },
      });
    } catch (err) {
      res.status(502).json({ error: cleanGeminiError(err, 'Formula explanation failed.') });
    }
  });

  // 10. Interactive Mathematics Solver (Text + Optional Problem Image)
  app.post('/api/v21/study-tools/math-solve', async (req: Request, res: Response) => {
    const problem = clampString(req.body?.problem, 3000);
    const level = clampString(req.body?.level, 40) || 'Intermediate';
    const imageDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';
    const parsedImg = imageDataUrl ? parseDataUrlImage(imageDataUrl) : null;

    if (!problem && !parsedImg) {
      res.status(400).json({ error: 'Please enter a math problem or upload an image of an equation.' });
      return;
    }

    const ai = getAiClient();
    const promptText = `Solve this mathematics problem step-by-step at a ${level} level. Double-check every arithmetic and algebraic step.
Problem text: ${problem || 'Read and solve the math problem shown in the attached image.'}

Return STRICT JSON:
{
  "problemRestated": "clean statement of the problem",
  "topic": "e.g., Quadratic Equations / Calculus / Linear Algebra",
  "difficulty": "Foundational" | "Intermediate" | "Advanced",
  "steps": [
    {
      "stepNumber": 1,
      "title": "Action taken in this step",
      "expression": "clean algebraic/mathematical expression",
      "explanation": "why this step works",
      "hint": "progressive hint if the student wants to try this step themselves"
    }
  ],
  "finalAnswer": "exact final answer",
  "verification": "independent substitution or sanity check proving the answer is right",
  "alternativeMethod": "brief description of another valid approach",
  "followUpPractice": {
    "question": "similar practice problem for the student to solve next",
    "answer": "solution to the practice problem"
  }
}`;

    try {
      const routed = await routeAiRequest(ai, {
        task: parsedImg ? 'multimodal' : 'stem',
        contents: parsedImg
          ? { parts: [{ inlineData: { mimeType: parsedImg.mimeType, data: parsedImg.data } }, { text: promptText }] }
          : promptText,
        plainPromptForFallback: promptText,
        systemInstruction: 'You are SCARVEX Interactive Mathematics Solver. Verify every calculation rigorously. Return valid JSON only.',
        expectJson: true,
        thinkingLevel: ThinkingLevel.LOW,
      });

      const parsed = parseAiJsonSafe(routed.text, {
        problemRestated: problem,
        topic: 'Mathematics',
        difficulty: 'Intermediate',
        steps: [],
        finalAnswer: routed.text,
        verification: '',
        alternativeMethod: '',
        followUpPractice: { question: '', answer: '' },
      });

      res.json({
        ...parsed,
        meta: {
          providerId: routed.providerId,
          providerLabel: routed.providerLabel,
          model: routed.model,
          latencyMs: routed.latencyMs,
        },
      });
    } catch (err) {
      res.status(502).json({ error: cleanGeminiError(err, 'Math solver failed.') });
    }
  });

  // 11. Editable AI Mind-Map Generator & Node Expander
  app.post('/api/v21/study-tools/mind-map', async (req: Request, res: Response) => {
    const topic = clampString(req.body?.topic, 240);
    const contextText = clampString(req.body?.contextText, 8000);
    const expandNodeLabel = clampString(req.body?.expandNodeLabel, 140);

    if (!topic && !expandNodeLabel) {
      res.status(400).json({ error: 'Please provide a central topic or node label.' });
      return;
    }

    const ai = getAiClient();
    const prompt = expandNodeLabel
      ? `Generate 3 to 4 crisp sub-branches expanding the mind-map node "${expandNodeLabel}" within the topic "${topic || expandNodeLabel}".
Return STRICT JSON:
{
  "children": [
    { "label": "Sub-concept (2-5 words)", "note": "concise 1-sentence study note" }
  ]
}`
      : `Build a hierarchical study mind-map tree for "${topic}".
Optional notes context: ${contextText || 'None'}
Return STRICT JSON:
{
  "title": "${topic}",
  "root": {
    "id": "root",
    "label": "${topic}",
    "note": "Core overarching idea",
    "children": [
      {
        "id": "b1",
        "label": "Major Branch",
        "note": "Branch summary",
        "children": [
          { "id": "b1-1", "label": "Subtopic", "note": "Key detail", "children": [] }
        ]
      }
    ]
  }
}
Include 4 to 5 major branches, each with 2 to 3 child nodes.`;

    try {
      const routed = await routeAiRequest(ai, {
        task: 'fast',
        contents: prompt,
        plainPromptForFallback: prompt,
        systemInstruction: 'You are SCARVEX AI Mind-Map Engine. Return strictly valid JSON.',
        expectJson: true,
      });

      const parsed = parseAiJsonSafe(routed.text, expandNodeLabel ? { children: [] } : { title: topic, root: null });
      res.json({
        ...parsed,
        meta: {
          providerId: routed.providerId,
          providerLabel: routed.providerLabel,
          model: routed.model,
          latencyMs: routed.latencyMs,
        },
      });
    } catch (err) {
      res.status(502).json({ error: cleanGeminiError(err, 'Mind-map generation failed.') });
    }
  });

  // 12. AI Vocabulary Trainer
  app.post('/api/v21/study-tools/vocabulary', async (req: Request, res: Response) => {
    const topic = clampString(req.body?.topic, 160) || 'Academic English';
    const level = clampString(req.body?.level, 40) || 'Intermediate';
    const language = clampString(req.body?.language, 40) || 'English';
    const count = Math.min(12, Math.max(4, Number(req.body?.count) || 8));

    const ai = getAiClient();
    const prompt = `Generate ${count} high-value vocabulary terms for "${topic}" (${level} level, language: ${language}).
Return STRICT JSON:
{
  "deckTitle": "Vocabulary Deck Title",
  "terms": [
    {
      "term": "word or domain term",
      "phonetic": "/pronunciation/",
      "partOfSpeech": "noun | verb | adjective",
      "definition": "clear student-friendly definition",
      "etymology": "brief word root or origin",
      "exampleSentence": "contextual academic sentence",
      "synonyms": ["syn1", "syn2"],
      "antonyms": ["ant1"],
      "memoryHook": "vivid mnemonic device",
      "quizQuestion": "fill-in-the-blank or usage question",
      "quizOptions": ["option A", "option B", "option C", "option D"],
      "correctIndex": 0
    }
  ]
}`;

    try {
      const routed = await routeAiRequest(ai, {
        task: 'fast',
        contents: prompt,
        plainPromptForFallback: prompt,
        systemInstruction: 'You are SCARVEX AI Vocabulary Trainer. Return strictly valid JSON.',
        expectJson: true,
      });
      const parsed = parseAiJsonSafe(routed.text, { deckTitle: `${topic} Vocabulary`, terms: [] });
      res.json({
        ...parsed,
        meta: {
          providerId: routed.providerId,
          providerLabel: routed.providerLabel,
          model: routed.model,
          latencyMs: routed.latencyMs,
        },
      });
    } catch (err) {
      res.status(502).json({ error: cleanGeminiError(err, 'Vocabulary generation failed.') });
    }
  });

  // 13. Multi-Document Comparison
  app.post('/api/v21/study-tools/compare-docs', async (req: Request, res: Response) => {
    const rawDocs = Array.isArray(req.body?.documents) ? req.body.documents : [];
    const docs = rawDocs
      .slice(0, 4)
      .map((d: { title?: unknown; content?: unknown }, idx: number) => ({
        title: clampString(d?.title, 140) || `Document ${idx + 1}`,
        content: clampString(d?.content, 9000),
      }))
      .filter((d: { content: string }) => d.content.length >= 20);

    if (docs.length < 2) {
      res.status(400).json({ error: 'Please select or paste at least 2 documents to compare.' });
      return;
    }

    const ai = getAiClient();
    const prompt = `Compare these ${docs.length} study documents rigorously.
${docs.map((d: { title: string; content: string }, i: number) => `=== DOCUMENT ${i + 1}: ${d.title} ===\n${d.content}`).join('\n\n')}

Return STRICT JSON:
{
  "executiveSynthesis": "3-4 sentence comparative overview",
  "agreements": ["shared fact or core principle across documents"],
  "contradictionsOrDifferences": ["difference in scope, emphasis, formula, or viewpoint"],
  "comparisonMatrix": [
    {
      "dimension": "Comparison criteria (e.g., Core Thesis, Depth, Key Formulas, Examples)",
      "values": ["Doc 1 summary", "Doc 2 summary"]
    }
  ],
  "uniqueInsights": [
    { "documentTitle": "Doc title", "uniquePoints": ["point only in this doc"] }
  ],
  "examTakeaways": ["high-yield compare-and-contrast takeaway"]
}`;

    try {
      const routed = await routeAiRequest(ai, {
        task: 'reasoning',
        contents: prompt,
        plainPromptForFallback: prompt,
        systemInstruction: 'You are SCARVEX Multi-Document Comparison Engine. Stay grounded in the provided texts. Return strictly valid JSON.',
        expectJson: true,
      });
      const parsed = parseAiJsonSafe(routed.text, {
        executiveSynthesis: routed.text,
        agreements: [],
        contradictionsOrDifferences: [],
        comparisonMatrix: [],
        uniqueInsights: [],
        examTakeaways: [],
      });
      res.json({
        documentTitles: docs.map((d: { title: string }) => d.title),
        ...parsed,
        meta: {
          providerId: routed.providerId,
          providerLabel: routed.providerLabel,
          model: routed.model,
          latencyMs: routed.latencyMs,
        },
      });
    } catch (err) {
      res.status(502).json({ error: cleanGeminiError(err, 'Document comparison failed.') });
    }
  });

  // 14. Smart Revision Scheduler (Ebbinghaus Spaced Review)
  app.post('/api/v21/productivity/revision-schedule', async (req: Request, res: Response) => {
    const topicsRaw = Array.isArray(req.body?.topics) ? req.body.topics : [];
    const topics = topicsRaw
      .slice(0, 12)
      .map((t: unknown) => clampString(t, 120))
      .filter(Boolean);
    const examDate = clampString(req.body?.examDate, 20) || '';
    const dailyMinutes = Math.min(360, Math.max(20, Number(req.body?.dailyMinutes) || 60));
    const startDate = clampString(req.body?.startDate, 20) || new Date().toISOString().slice(0, 10);

    if (topics.length === 0) {
      res.status(400).json({ error: 'Please add at least one topic to build a smart revision schedule.' });
      return;
    }

    const ai = getAiClient();
    const prompt = `Build an Ebbinghaus spaced-repetition revision schedule (Day 1, 3, 7, 14 intervals adapted to the exam window).
Start date: ${startDate}
Target exam date: ${examDate || '14 days from start'}
Daily study budget: ${dailyMinutes} minutes
Topics to master: ${topics.join(', ')}

Return STRICT JSON:
{
  "strategySummary": "2-sentence overview of how intervals and active recall are paced",
  "sessions": [
    {
      "title": "Revision session title",
      "subject": "Subject or Topic Group",
      "date": "YYYY-MM-DD",
      "startTime": "18:00",
      "durationMin": 30,
      "intervalTag": "Day 1 Recall" | "Day 3 Reinforcement" | "Day 7 Mastery" | "Final Mock",
      "method": "Active recall method (e.g., Blurting + Flashcards + 10-Q drill)"
    }
  ]
}
Produce 8 to 14 concrete dated sessions starting from ${startDate}.`;

    try {
      const routed = await routeAiRequest(ai, {
        task: 'fast',
        contents: prompt,
        plainPromptForFallback: prompt,
        systemInstruction: 'You are SCARVEX Smart Revision Scheduler. Use valid YYYY-MM-DD dates and HH:MM times. Return strictly valid JSON.',
        expectJson: true,
      });
      const parsed = parseAiJsonSafe(routed.text, { strategySummary: '', sessions: [] });
      res.json({
        ...parsed,
        meta: {
          providerId: routed.providerId,
          providerLabel: routed.providerLabel,
          model: routed.model,
          latencyMs: routed.latencyMs,
        },
      });
    } catch (err) {
      res.status(502).json({ error: cleanGeminiError(err, 'Smart revision scheduling failed.') });
    }
  });

  // 15. AI Timetable Optimizer
  app.post('/api/v21/productivity/timetable', async (req: Request, res: Response) => {
    const subjects = clampString(req.body?.subjects, 600);
    const dailyHours = Math.min(12, Math.max(1, Number(req.body?.dailyHours) || 3));
    const peakWindow = clampString(req.body?.peakWindow, 40) || 'Morning (07:00 - 11:00)';
    const weakAreas = clampString(req.body?.weakAreas, 400);
    const startDate = clampString(req.body?.startDate, 20) || new Date().toISOString().slice(0, 10);

    if (!subjects) {
      res.status(400).json({ error: 'Please list your subjects so the AI can optimize your timetable.' });
      return;
    }

    const ai = getAiClient();
    const prompt = `Design an optimal 7-day study timetable starting ${startDate}.
Subjects: ${subjects}
Daily study budget: ${dailyHours} hours
Peak cognitive energy window: ${peakWindow}
Weak / high-priority topics: ${weakAreas || 'Balanced across all subjects'}

Place hardest STEM/weak subjects in the peak energy window, interleave subjects to boost retention, and include recovery breaks.
Return STRICT JSON:
{
  "optimizationNotes": "2-3 sentence rationale explaining energy-window alignment and interleaving",
  "days": [
    {
      "dayLabel": "Mon",
      "date": "YYYY-MM-DD",
      "blocks": [
        {
          "startTime": "08:00",
          "durationMin": 45,
          "subject": "Mathematics",
          "title": "Focused block title",
          "focusType": "Deep Work" | "Active Recall" | "Practice Test" | "Light Review"
        }
      ]
    }
  ]
}`;

    try {
      const routed = await routeAiRequest(ai, {
        task: 'fast',
        contents: prompt,
        plainPromptForFallback: prompt,
        systemInstruction: 'You are SCARVEX AI Timetable Optimizer. Return strictly valid JSON.',
        expectJson: true,
      });
      const parsed = parseAiJsonSafe(routed.text, { optimizationNotes: '', days: [] });
      res.json({
        ...parsed,
        meta: {
          providerId: routed.providerId,
          providerLabel: routed.providerLabel,
          model: routed.model,
          latencyMs: routed.latencyMs,
        },
      });
    } catch (err) {
      res.status(502).json({ error: cleanGeminiError(err, 'Timetable optimization failed.') });
    }
  });

  // 16. Homework Organizer & Smart Deadline Detector
  app.post('/api/v21/productivity/deadlines', async (req: Request, res: Response) => {
    const rawText = clampString(req.body?.rawText, 12_000);
    const todayIso = clampString(req.body?.todayIso, 20) || new Date().toISOString().slice(0, 10);

    if (rawText.length < 10) {
      res.status(400).json({ error: 'Please paste a syllabus, announcement, or homework notes to detect deadlines.' });
      return;
    }

    const ai = getAiClient();
    const prompt = `Extract every homework task, project, lab, exam, or assignment and detect explicit or relative deadlines (today is ${todayIso}).
Input text:
${rawText}

Return STRICT JSON:
{
  "summary": "1-2 sentence overview of detected workload",
  "tasks": [
    {
      "title": "Actionable task title",
      "subject": "Subject",
      "dueDate": "YYYY-MM-DD",
      "priority": "urgent" | "high" | "normal",
      "estimatedMinutes": 45,
      "checklist": ["substep 1", "substep 2"],
      "sourceSnippet": "exact phrase mentioning this deadline"
    }
  ]
}`;

    try {
      const routed = await routeAiRequest(ai, {
        task: 'fast',
        contents: prompt,
        plainPromptForFallback: prompt,
        systemInstruction: 'You are SCARVEX Smart Deadline Detector & Homework Organizer. Resolve relative dates accurately from todayIso. Return strictly valid JSON.',
        expectJson: true,
      });
      const parsed = parseAiJsonSafe(routed.text, { summary: '', tasks: [] });
      res.json({
        ...parsed,
        meta: {
          providerId: routed.providerId,
          providerLabel: routed.providerLabel,
          model: routed.model,
          latencyMs: routed.latencyMs,
        },
      });
    } catch (err) {
      res.status(502).json({ error: cleanGeminiError(err, 'Deadline detection failed.') });
    }
  });

  // 17. Voice-to-Notes Structurer
  app.post('/api/v21/productivity/voice-to-notes', async (req: Request, res: Response) => {
    const transcript = clampString(req.body?.transcript, 18_000);
    const subject = clampString(req.body?.subject, 80) || 'General';
    const language = clampString(req.body?.language, 40) || 'English';

    if (transcript.length < 12) {
      res.status(400).json({ error: 'Please record or enter a longer voice transcript first.' });
      return;
    }

    const ai = getAiClient();
    const prompt = `Transform this spoken voice transcript into crisp, publication-grade study notes in ${language}.
Subject: ${subject}
Transcript:
${transcript}

Return STRICT JSON:
{
  "title": "Clean Note Title",
  "subject": "${subject}",
  "tags": ["tag1", "tag2", "tag3"],
  "markdownContent": "Structured Markdown notes with clear headings, bullet summaries, definitions, and cleaned grammar",
  "actionItems": ["follow-up study task 1"],
  "flashcards": [{ "front": "question", "back": "answer", "hint": "cue" }]
}`;

    try {
      const routed = await routeAiRequest(ai, {
        task: 'fast',
        contents: prompt,
        plainPromptForFallback: prompt,
        systemInstruction: 'You are SCARVEX Voice-to-Notes Engine. Clean filler words while preserving every academic fact. Return strictly valid JSON.',
        expectJson: true,
      });
      const parsed = parseAiJsonSafe(routed.text, {
        title: `${subject} Voice Note`,
        subject,
        tags: ['voice-note'],
        markdownContent: transcript,
        actionItems: [],
        flashcards: [],
      });
      res.json({
        ...parsed,
        meta: {
          providerId: routed.providerId,
          providerLabel: routed.providerLabel,
          model: routed.model,
          latencyMs: routed.latencyMs,
        },
      });
    } catch (err) {
      res.status(502).json({ error: cleanGeminiError(err, 'Voice-to-notes formatting failed.') });
    }
  });

  // 18. Personal Learning Report Generator
  app.post('/api/v21/productivity/learning-report', async (req: Request, res: Response) => {
    const studentName = clampString(req.body?.studentName, 100) || 'Student';
    const role = req.body?.role === 'teacher' ? 'teacher' : 'student';
    const periodLabel = clampString(req.body?.periodLabel, 60) || 'Current Term';
    const studentContext = serializeContextCompact(req.body?.studentContext);

    const ai = getAiClient();
    const prompt = `Generate a thorough Personal Academic Learning Report for ${studentName} (${role}, Period: ${periodLabel}).
Grounded metrics & study records:
${studentContext}

Return STRICT JSON:
{
  "reportTitle": "Personal Academic Intelligence Report",
  "periodLabel": "${periodLabel}",
  "overallStanding": "Distinction" | "Proficient" | "Advancing" | "Building Momentum",
  "executiveNarrative": "3-4 sentence evidence-based evaluation referencing real XP, quizzes, notes, and streaks",
  "strengths": ["strength 1", "strength 2", "strength 3"],
  "growthAreas": ["specific gap or habit to improve 1", "gap 2"],
  "subjectBreakdown": [
    { "subject": "Subject", "status": "Strong" | "On Track" | "Priority Focus", "scoreEstimate": 82, "recommendation": "concrete next step" }
  ],
  "fourteenDayPlan": [
    { "week": "Week 1" | "Week 2", "focus": "objective", "actions": ["action 1", "action 2"] }
  ],
  "mentorNote": "concise motivating closing note"
}`;

    try {
      const routed = await routeAiRequest(ai, {
        task: 'reasoning',
        contents: prompt,
        plainPromptForFallback: prompt,
        systemInstruction: 'You are SCARVEX Analytics & Personal Learning Report AI. Ground every claim in the provided student telemetry. Return strictly valid JSON.',
        expectJson: true,
      });
      const parsed = parseAiJsonSafe(routed.text, {
        reportTitle: `Learning Report — ${studentName}`,
        periodLabel,
        overallStanding: 'Building Momentum',
        executiveNarrative: routed.text,
        strengths: [],
        growthAreas: [],
        subjectBreakdown: [],
        fourteenDayPlan: [],
        mentorNote: '',
      });
      res.json({
        ...parsed,
        generatedAtIso: new Date().toISOString(),
        meta: {
          providerId: routed.providerId,
          providerLabel: routed.providerLabel,
          model: routed.model,
          latencyMs: routed.latencyMs,
        },
      });
    } catch (err) {
      res.status(502).json({ error: cleanGeminiError(err, 'Learning report generation failed.') });
    }
  });
}
