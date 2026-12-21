import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Calculator,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileStack,
  GitBranch,
  Image as ImageIcon,
  Layers,
  Loader2,
  Music,
  NotebookPen,
  Plus,
  RefreshCw,
  Save,
  ScanText,
  Sigma,
  Sparkles,
  Trash2,
  Upload,
  Workflow,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { saveV21AgentRun } from '../../lib/v21Store';
import { MonoMarkdown as MarkdownRenderer } from './MonoMarkdown';
import type { MusicStudioLaunchSeed } from '../../types/music';
import type { NavSection } from '../../types/study';
import type {
  AiResponseMeta,
  DiagramSpecResponse,
  MindMapNodeItem,
} from '../../types/v21';

interface AdvancedStudyToolsViewProps {
  onNavigate: (section: NavSection) => void;
  onOpenMusicStudio: (seed?: MusicStudioLaunchSeed) => void;
  onOpenDeck?: (deckId: string) => void;
}

type ToolTab =
  | 'textbook'
  | 'handwriting'
  | 'diagram'
  | 'formula'
  | 'math'
  | 'mindmap'
  | 'vocab'
  | 'compare';

interface TextbookConvertResult {
  chapterTitle: string;
  subject: string;
  executiveSummary: string;
  structuredNotesMarkdown: string;
  keyConcepts: Array<{ term: string; definition: string }>;
  keyFormulas: Array<{ expression: string; usage: string }>;
  examQuestions: Array<{ question: string; modelAnswer: string }>;
  flashcards: Array<{ front: string; back: string; hint: string }>;
  songTopicSeed: string;
  meta?: AiResponseMeta;
}

interface HandwritingOcrResult {
  suggestedTitle: string;
  subject: string;
  confidenceNote: string;
  rawTranscript: string;
  cleanedMarkdown: string;
  extractedFormulas: string[];
  keyTakeaways: string[];
  flashcards: Array<{ front: string; back: string; hint: string }>;
  meta?: AiResponseMeta;
}

interface FormulaExplainResult {
  formulaName: string;
  canonicalForm: string;
  subject: string;
  variables: Array<{ symbol: string; meaning: string; siUnit: string }>;
  physicalIntuition: string;
  derivationSteps: string[];
  workedExample: {
    problem: string;
    steps: string[];
    answer: string;
  };
  commonMistakes: string[];
  relatedFormulas: string[];
  meta?: AiResponseMeta;
}

interface MathSolveResult {
  problemRestated: string;
  topic: string;
  difficulty: string;
  steps: Array<{
    stepNumber: number;
    title: string;
    expression: string;
    explanation: string;
    hint: string;
  }>;
  finalAnswer: string;
  verification: string;
  alternativeMethod: string;
  followUpPractice: {
    question: string;
    answer: string;
  };
  meta?: AiResponseMeta;
}

interface VocabTerm {
  term: string;
  phonetic: string;
  partOfSpeech: string;
  definition: string;
  etymology: string;
  exampleSentence: string;
  synonyms: string[];
  antonyms: string[];
  memoryHook: string;
  quizQuestion: string;
  quizOptions: string[];
  correctIndex: number;
}

interface VocabTrainerResult {
  deckTitle: string;
  terms: VocabTerm[];
  meta?: AiResponseMeta;
}

interface DocCompareResult {
  documentTitles: string[];
  executiveSynthesis: string;
  agreements: string[];
  contradictionsOrDifferences: string[];
  comparisonMatrix: Array<{ dimension: string; values: string[] }>;
  uniqueInsights: Array<{ documentTitle: string; uniquePoints: string[] }>;
  examTakeaways: string[];
  meta?: AiResponseMeta;
}

const TOOL_TABS: Array<{ id: ToolTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'textbook', label: 'Textbook Converter', icon: BookOpen },
  { id: 'handwriting', label: 'Handwriting OCR', icon: ScanText },
  { id: 'diagram', label: 'Diagram Studio', icon: Workflow },
  { id: 'formula', label: 'Formula Engine', icon: Sigma },
  { id: 'math', label: 'Math Solver', icon: Calculator },
  { id: 'mindmap', label: 'Mind-Map Editor', icon: GitBranch },
  { id: 'vocab', label: 'Vocabulary Trainer', icon: Sparkles },
  { id: 'compare', label: 'Compare Docs', icon: FileStack },
];

const LANGUAGES = ['English', 'Hindi', 'Telugu', 'Tamil', 'Kannada', 'Malayalam', 'Spanish', 'French'];

const FORMULA_PRESETS = [
  { label: "Newton's Second Law", formula: 'F = m * a', subject: 'Physics' },
  { label: 'Quadratic Formula', formula: 'x = (-b ± √(b² - 4ac)) / (2a)', subject: 'Mathematics' },
  { label: 'Ideal Gas Law', formula: 'PV = nRT', subject: 'Chemistry' },
  { label: "Ohm's Law & Power", formula: 'V = IR, P = V² / R', subject: 'Physics' },
  { label: 'Kinetic Energy', formula: 'KE = 1/2 m v²', subject: 'Physics' },
  { label: "Bayes' Theorem", formula: 'P(A|B) = [P(B|A) * P(A)] / P(B)', subject: 'Statistics' },
];

function makeNodeId(): string {
  return `mm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function updateMindMapTree(
  node: MindMapNodeItem,
  targetId: string,
  updater: (n: MindMapNodeItem) => MindMapNodeItem,
): MindMapNodeItem {
  if (node.id === targetId) return updater(node);
  return {
    ...node,
    children: (node.children || []).map((c) => updateMindMapTree(c, targetId, updater)),
  };
}

function deleteMindMapNode(node: MindMapNodeItem, targetId: string): MindMapNodeItem {
  return {
    ...node,
    children: (node.children || [])
      .filter((c) => c.id !== targetId)
      .map((c) => deleteMindMapNode(c, targetId)),
  };
}

function mindMapToMarkdown(node: MindMapNodeItem, depth = 0): string {
  const indent = '  '.repeat(depth);
  const bullet = depth === 0 ? `# ${node.label}\n${node.note ? `${node.note}\n` : ''}` : `${indent}- **${node.label}**${node.note ? ` — ${node.note}` : ''}\n`;
  const childrenMd = (node.children || []).map((c) => mindMapToMarkdown(c, depth + 1)).join('');
  return bullet + childrenMd;
}

function normalizeMindMapNode(raw: unknown): MindMapNodeItem {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const childrenRaw = Array.isArray(obj.children) ? obj.children : [];
  return {
    id: typeof obj.id === 'string' && obj.id ? obj.id : makeNodeId(),
    label: typeof obj.label === 'string' && obj.label ? obj.label : 'Concept',
    note: typeof obj.note === 'string' ? obj.note : '',
    children: childrenRaw.map((c) => normalizeMindMapNode(c)),
  };
}

function readImageFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      reject(new Error('Please select a PNG, JPG, or WEBP image.'));
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      reject(new Error('Image exceeds the 6 MB upload limit.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.readAsDataURL(file);
  });
}

export const AdvancedStudyToolsView: React.FC<AdvancedStudyToolsViewProps> = ({
  onNavigate,
  onOpenMusicStudio,
  onOpenDeck,
}) => {
  const {
    activeUid,
    isGuest,
    notes,
    pdfs,
    saveNote,
    createDeck,
    awardXp,
  } = useStudy();

  const [activeTab, setActiveTab] = useState<ToolTab>('textbook');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const notify = (msg: string) => {
    setErrorBanner(null);
    setStatusBanner(msg);
  };

  const fail = (msg: string) => {
    setStatusBanner(null);
    setErrorBanner(msg);
  };

  // =========================================================================
  // 1. TEXTBOOK CHAPTER CONVERTER
  // =========================================================================
  const [tbTitle, setTbTitle] = useState('');
  const [tbSubject, setTbSubject] = useState('Biology');
  const [tbLanguage, setTbLanguage] = useState('English');
  const [tbText, setTbText] = useState('');
  const [tbLoading, setTbLoading] = useState(false);
  const [tbResult, setTbResult] = useState<TextbookConvertResult | null>(null);
  const [tbOpenQ, setTbOpenQ] = useState<Record<number, boolean>>({});

  const loadPdfIntoTextbook = (pdfId: string) => {
    const found = pdfs.find((p) => p.id === pdfId);
    if (!found) return;
    setTbTitle(found.title);
    const combinedText = (found.extractedPages || []).join('\n\n');
    setTbText(combinedText.slice(0, 28_000));
    notify(`Loaded "${found.title}" into the Textbook Chapter Converter.`);
  };

  const handleConvertTextbook = async () => {
    if (tbText.trim().length < 40) {
      fail('Paste at least 40 characters of textbook chapter text or pick an uploaded PDF.');
      return;
    }
    setTbLoading(true);
    setErrorBanner(null);
    try {
      const resp = await fetch('/api/v21/study-tools/textbook-convert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: tbTitle.trim() || 'Textbook Chapter',
          subject: tbSubject,
          language: tbLanguage,
          chapterText: tbText,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Textbook conversion failed.');
      setTbResult(data as TextbookConvertResult);
      setTbOpenQ({});
      await awardXp(30, { reason: 'Converted textbook chapter with AI Study Lab' });
      notify('Chapter converted into structured notes, exam questions, and flashcards.');
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Textbook conversion failed.');
    } finally {
      setTbLoading(false);
    }
  };

  const handleSaveTextbookNote = async () => {
    if (!tbResult) return;
    const formulasMd = tbResult.keyFormulas.length
      ? `\n\n## Key Formulas & Rules\n${tbResult.keyFormulas.map((f) => `- **${f.expression}** — ${f.usage}`).join('\n')}`
      : '';
    const qaMd = tbResult.examQuestions.length
      ? `\n\n## Exam Practice Q&A\n${tbResult.examQuestions.map((q, i) => `**Q${i + 1}. ${q.question}**\n${q.modelAnswer}`).join('\n\n')}`
      : '';
    await saveNote({
      title: tbResult.chapterTitle,
      subject: tbResult.subject || tbSubject,
      folder: 'Study Lab',
      tags: ['textbook-converter', 'v2.1'],
      content: `> ${tbResult.executiveSummary}\n\n${tbResult.structuredNotesMarkdown}${formulasMd}${qaMd}`,
    });
    notify(`Saved "${tbResult.chapterTitle}" to Study Notes.`);
  };

  const handleSaveTextbookFlashcards = async () => {
    if (!tbResult || !tbResult.flashcards.length) return;
    const deck = await createDeck({
      title: `${tbResult.chapterTitle} — Flashcards`,
      subject: tbResult.subject || tbSubject,
      description: tbResult.executiveSummary.slice(0, 180),
      tags: ['textbook-converter', 'v2.1'],
      initialCards: tbResult.flashcards.map((c) => ({
        front: c.front,
        back: c.back,
        hint: c.hint || '',
      })),
    });
    notify(`Created flashcard deck "${deck.title}" with ${tbResult.flashcards.length} cards.`);
    if (onOpenDeck) onOpenDeck(deck.id);
  };

  // =========================================================================
  // 2. HANDWRITING OCR
  // =========================================================================
  const [hwSubject, setHwSubject] = useState('General');
  const [hwLanguage, setHwLanguage] = useState('English');
  const [hwImageDataUrl, setHwImageDataUrl] = useState<string>('');
  const [hwFileName, setHwFileName] = useState<string>('');
  const [hwLoading, setHwLoading] = useState(false);
  const [hwResult, setHwResult] = useState<HandwritingOcrResult | null>(null);
  const hwInputRef = useRef<HTMLInputElement | null>(null);

  const handleHandwritingFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await readImageFileAsDataUrl(file);
      setHwImageDataUrl(url);
      setHwFileName(file.name);
      setErrorBanner(null);
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Unable to load image.');
    }
  };

  const handleRunHandwritingOcr = async () => {
    if (!hwImageDataUrl) {
      fail('Upload a photo or scan of handwritten notes first.');
      return;
    }
    setHwLoading(true);
    setErrorBanner(null);
    try {
      const resp = await fetch('/api/v21/study-tools/handwriting-ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: hwImageDataUrl,
          subject: hwSubject,
          language: hwLanguage,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Handwriting OCR failed.');
      setHwResult(data as HandwritingOcrResult);
      await awardXp(25, { reason: 'Digitized handwritten notes via OCR' });
      notify('Handwritten notes recognized and converted into clean Markdown.');
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Handwriting recognition failed.');
    } finally {
      setHwLoading(false);
    }
  };

  // =========================================================================
  // 3. AI DIAGRAM GENERATOR (SAFE MONOCHROME SVG JSX)
  // =========================================================================
  const [diagTopic, setDiagTopic] = useState('Photosynthesis Light and Calvin Cycle');
  const [diagSubject, setDiagSubject] = useState('Biology');
  const [diagType, setDiagType] = useState('flowchart');
  const [diagZoom, setDiagZoom] = useState(1);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagResult, setDiagResult] = useState<DiagramSpecResponse | null>(null);
  const diagSvgRef = useRef<SVGSVGElement | null>(null);

  const handleGenerateDiagram = async () => {
    if (!diagTopic.trim()) {
      fail('Enter a concept, cycle, or system to diagram.');
      return;
    }
    setDiagLoading(true);
    setErrorBanner(null);
    try {
      const resp = await fetch('/api/v21/study-tools/diagram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: diagTopic.trim(),
          subject: diagSubject,
          diagramType: diagType,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Diagram generation failed.');
      setDiagResult(data as DiagramSpecResponse);
      await awardXp(20, { reason: 'Generated educational diagram' });
      notify('Monochrome vector diagram generated.');
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Diagram generation failed.');
    } finally {
      setDiagLoading(false);
    }
  };

  const handleDownloadDiagramSvg = () => {
    if (!diagSvgRef.current || !diagResult) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(diagSvgRef.current);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${diagResult.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'scarvex-diagram'}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Downloaded SVG vector diagram.');
  };

  // =========================================================================
  // 4. FORMULA EXPLANATION ENGINE
  // =========================================================================
  const [formulaInput, setFormulaInput] = useState('F = G * (m1 * m2) / r^2');
  const [formulaSubject, setFormulaSubject] = useState('Physics');
  const [formulaLevel, setFormulaLevel] = useState('High School / Undergraduate');
  const [formulaLoading, setFormulaLoading] = useState(false);
  const [formulaResult, setFormulaResult] = useState<FormulaExplainResult | null>(null);

  const handleExplainFormula = async () => {
    if (!formulaInput.trim()) {
      fail('Enter a formula, law, or theorem.');
      return;
    }
    setFormulaLoading(true);
    setErrorBanner(null);
    try {
      const resp = await fetch('/api/v21/study-tools/formula-explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          formula: formulaInput.trim(),
          subject: formulaSubject,
          level: formulaLevel,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Formula explanation failed.');
      setFormulaResult(data as FormulaExplainResult);
      await awardXp(20, { reason: 'Explored formula derivation' });
      notify('Formula breakdown and worked example ready.');
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Formula explanation failed.');
    } finally {
      setFormulaLoading(false);
    }
  };

  // =========================================================================
  // 5. INTERACTIVE MATHEMATICS SOLVER
  // =========================================================================
  const [mathProblem, setMathProblem] = useState('Solve for x: 2x² - 7x + 3 = 0');
  const [mathLevel, setMathLevel] = useState('Intermediate');
  const [mathImageUrl, setMathImageUrl] = useState('');
  const [mathImageName, setMathImageName] = useState('');
  const [mathLoading, setMathLoading] = useState(false);
  const [mathResult, setMathResult] = useState<MathSolveResult | null>(null);
  const [revealedHints, setRevealedHints] = useState<Record<number, boolean>>({});
  const [revealedSteps, setRevealedSteps] = useState<Record<number, boolean>>({});
  const [showPracticeAns, setShowPracticeAns] = useState(false);
  const mathFileRef = useRef<HTMLInputElement | null>(null);

  const handleMathImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await readImageFileAsDataUrl(file);
      setMathImageUrl(url);
      setMathImageName(file.name);
      setErrorBanner(null);
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Unable to load equation image.');
    }
  };

  const handleSolveMath = async () => {
    if (!mathProblem.trim() && !mathImageUrl) {
      fail('Type a math problem or upload a photo of an equation.');
      return;
    }
    setMathLoading(true);
    setErrorBanner(null);
    try {
      const resp = await fetch('/api/v21/study-tools/math-solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problem: mathProblem.trim(),
          level: mathLevel,
          imageDataUrl: mathImageUrl || undefined,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Math solver failed.');
      const parsed = data as MathSolveResult;
      setMathResult(parsed);
      setRevealedHints({});
      setRevealedSteps({ 0: true });
      setShowPracticeAns(false);
      await awardXp(25, { reason: 'Solved mathematics problem step-by-step' });
      notify('Interactive step-by-step solution ready. Reveal hints or steps at your own pace.');
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Math solver failed.');
    } finally {
      setMathLoading(false);
    }
  };

  // =========================================================================
  // 6. EDITABLE AI MIND-MAP EDITOR
  // =========================================================================
  const [mmTopic, setMmTopic] = useState('Human Nervous System');
  const [mmContext, setMmContext] = useState('');
  const [mmRoot, setMmRoot] = useState<MindMapNodeItem | null>(null);
  const [mmSelectedId, setMmSelectedId] = useState<string>('root');
  const [mmEditLabel, setMmEditLabel] = useState('');
  const [mmEditNote, setMmEditNote] = useState('');
  const [mmNewChildLabel, setMmNewChildLabel] = useState('');
  const [mmLoading, setMmLoading] = useState(false);
  const [mmExpandingId, setMmExpandingId] = useState<string | null>(null);

  const selectedMindNode = useMemo(() => {
    if (!mmRoot) return null;
    const find = (n: MindMapNodeItem): MindMapNodeItem | null => {
      if (n.id === mmSelectedId) return n;
      for (const c of n.children || []) {
        const res = find(c);
        if (res) return res;
      }
      return null;
    };
    return find(mmRoot) || mmRoot;
  }, [mmRoot, mmSelectedId]);

  const selectMindNode = (node: MindMapNodeItem) => {
    setMmSelectedId(node.id);
    setMmEditLabel(node.label);
    setMmEditNote(node.note);
  };

  const handleGenerateMindMap = async () => {
    if (!mmTopic.trim()) {
      fail('Enter a central topic for your mind map.');
      return;
    }
    setMmLoading(true);
    setErrorBanner(null);
    try {
      const resp = await fetch('/api/v21/study-tools/mind-map', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: mmTopic.trim(), contextText: mmContext.trim() }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Mind-map generation failed.');
      const rootNode = normalizeMindMapNode(
        data.root || { id: 'root', label: mmTopic.trim(), note: 'Core concept', children: [] },
      );
      setMmRoot(rootNode);
      selectMindNode(rootNode);
      await awardXp(20, { reason: 'Built editable AI mind map' });
      notify('Editable mind map generated. Click any node to edit, add children, or expand with AI.');
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Mind-map generation failed.');
    } finally {
      setMmLoading(false);
    }
  };

  const handleApplyNodeEdit = () => {
    if (!mmRoot || !selectedMindNode) return;
    const updated = updateMindMapTree(mmRoot, selectedMindNode.id, (n) => ({
      ...n,
      label: mmEditLabel.trim() || n.label,
      note: mmEditNote.trim(),
    }));
    setMmRoot(updated);
    notify('Updated mind-map node.');
  };

  const handleAddMindChild = () => {
    if (!mmRoot || !selectedMindNode || !mmNewChildLabel.trim()) return;
    const newChild: MindMapNodeItem = {
      id: makeNodeId(),
      label: mmNewChildLabel.trim(),
      note: '',
      children: [],
    };
    setMmRoot(
      updateMindMapTree(mmRoot, selectedMindNode.id, (n) => ({
        ...n,
        children: [...(n.children || []), newChild],
      })),
    );
    setMmNewChildLabel('');
    selectMindNode(newChild);
    notify('Added child concept node.');
  };

  const handleDeleteSelectedMindNode = () => {
    if (!mmRoot || !selectedMindNode || selectedMindNode.id === mmRoot.id) return;
    const updated = deleteMindMapNode(mmRoot, selectedMindNode.id);
    setMmRoot(updated);
    selectMindNode(updated);
    notify('Removed selected branch.');
  };

  const handleAiExpandNode = async (target: MindMapNodeItem) => {
    if (!mmRoot) return;
    setMmExpandingId(target.id);
    setErrorBanner(null);
    try {
      const resp = await fetch('/api/v21/study-tools/mind-map', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: mmRoot.label, expandNodeLabel: target.label }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not expand node.');
      const additions: MindMapNodeItem[] = (Array.isArray(data.children) ? data.children : []).map(
        (c: { label?: string; note?: string }) => ({
          id: makeNodeId(),
          label: c.label || 'Sub-concept',
          note: c.note || '',
          children: [],
        }),
      );
      if (additions.length === 0) {
        fail('AI returned no additional branches for that node.');
      } else {
        setMmRoot(
          updateMindMapTree(mmRoot, target.id, (n) => ({
            ...n,
            children: [...(n.children || []), ...additions],
          })),
        );
        notify(`Expanded "${target.label}" with ${additions.length} AI sub-branches.`);
      }
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Node expansion failed.');
    } finally {
      setMmExpandingId(null);
    }
  };

  const handleSaveMindMapSnapshot = async () => {
    if (!mmRoot) return;
    await saveV21AgentRun({
      uid: activeUid || 'guest',
      isGuest,
      kind: 'mind_map',
      agentId: 'mind_map_editor',
      title: `Mind Map — ${mmRoot.label}`,
      subject: 'Study Lab',
      summary: `Hierarchical mind map with ${(mmRoot.children || []).length} primary branches.`,
      payload: mmRoot,
      providerUsed: 'SCARVEX Mind-Map Studio',
    });
    await saveNote({
      title: `Mind Map: ${mmRoot.label}`,
      subject: 'Mind Maps',
      folder: 'Study Lab',
      tags: ['mind-map', 'v2.1'],
      content: mindMapToMarkdown(mmRoot),
    });
    notify('Saved mind map snapshot to cloud history and exported Markdown to Study Notes.');
  };

  // =========================================================================
  // 7. AI VOCABULARY TRAINER
  // =========================================================================
  const [vocabTopic, setVocabTopic] = useState('SAT & Academic Science Terms');
  const [vocabLevel, setVocabLevel] = useState('Intermediate');
  const [vocabLanguage, setVocabLanguage] = useState('English');
  const [vocabLoading, setVocabLoading] = useState(false);
  const [vocabResult, setVocabResult] = useState<VocabTrainerResult | null>(null);
  const [vocabMode, setVocabMode] = useState<'cards' | 'quiz'>('cards');
  const [vocabQuizIdx, setVocabQuizIdx] = useState(0);
  const [vocabAnswers, setVocabAnswers] = useState<Record<number, number>>({});

  const handleGenerateVocab = async () => {
    setVocabLoading(true);
    setErrorBanner(null);
    try {
      const resp = await fetch('/api/v21/study-tools/vocabulary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: vocabTopic.trim() || 'Academic Vocabulary',
          level: vocabLevel,
          language: vocabLanguage,
          count: 8,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Vocabulary generation failed.');
      setVocabResult(data as VocabTrainerResult);
      setVocabMode('cards');
      setVocabQuizIdx(0);
      setVocabAnswers({});
      await awardXp(20, { reason: 'Generated AI vocabulary set' });
      notify('Vocabulary study pack generated. Switch to Recall Quiz or export to Spaced Repetition.');
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Vocabulary trainer failed.');
    } finally {
      setVocabLoading(false);
    }
  };

  const handleExportVocabDeck = async () => {
    if (!vocabResult || !vocabResult.terms.length) return;
    const deck = await createDeck({
      title: vocabResult.deckTitle || `${vocabTopic} Vocabulary`,
      subject: 'Vocabulary',
      description: `${vocabLevel} vocabulary pack (${vocabLanguage}) with mnemonics.`,
      tags: ['vocabulary', 'v2.1'],
      initialCards: vocabResult.terms.map((t) => ({
        front: `${t.term} (${t.partOfSpeech}) ${t.phonetic}`,
        back: `${t.definition}\n\nExample: ${t.exampleSentence}`,
        hint: t.memoryHook || t.etymology,
      })),
    });
    notify(`Exported ${vocabResult.terms.length} terms to Spaced Repetition Flashcards.`);
    if (onOpenDeck) onOpenDeck(deck.id);
  };

  // =========================================================================
  // 8. MULTI-DOCUMENT COMPARISON
  // =========================================================================
  const [selectedDocKeys, setSelectedDocKeys] = useState<string[]>([]);
  const [customDocA, setCustomDocA] = useState({ title: '', content: '' });
  const [customDocB, setCustomDocB] = useState({ title: '', content: '' });
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareResult, setCompareResult] = useState<DocCompareResult | null>(null);

  const availableWorkspaceDocs = useMemo(() => {
    const items: Array<{ key: string; kind: 'Note' | 'PDF'; title: string; content: string }> = [];
    notes.slice(0, 15).forEach((n) => {
      if ((n.content || '').trim().length >= 20) {
        items.push({ key: `note:${n.id}`, kind: 'Note', title: n.title, content: n.content });
      }
    });
    pdfs.slice(0, 10).forEach((p) => {
      const pdfText = (p.extractedPages || []).join('\n\n').trim();
      if (pdfText.length >= 20) {
        items.push({ key: `pdf:${p.id}`, kind: 'PDF', title: p.title, content: pdfText });
      }
    });
    return items;
  }, [notes, pdfs]);

  const toggleDocKey = (key: string) => {
    setSelectedDocKeys((prev) => {
      if (prev.includes(key)) return prev.filter((k) => k !== key);
      if (prev.length >= 4) return prev;
      return [...prev, key];
    });
  };

  const handleCompareDocs = async () => {
    const chosen: Array<{ title: string; content: string }> = [];
    selectedDocKeys.forEach((key) => {
      const found = availableWorkspaceDocs.find((d) => d.key === key);
      if (found) chosen.push({ title: found.title, content: found.content });
    });
    if (customDocA.content.trim().length >= 20) {
      chosen.push({ title: customDocA.title.trim() || 'Custom Document A', content: customDocA.content.trim() });
    }
    if (customDocB.content.trim().length >= 20) {
      chosen.push({ title: customDocB.title.trim() || 'Custom Document B', content: customDocB.content.trim() });
    }
    if (chosen.length < 2) {
      fail('Select at least 2 workspace Notes/PDFs or paste 2 custom passages (20+ chars each).');
      return;
    }

    setCompareLoading(true);
    setErrorBanner(null);
    try {
      const resp = await fetch('/api/v21/study-tools/compare-docs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documents: chosen.slice(0, 4) }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Document comparison failed.');
      setCompareResult(data as DocCompareResult);
      await awardXp(25, { reason: 'Completed multi-document comparison' });
      notify(`Compared ${chosen.slice(0, 4).length} documents.`);
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Document comparison failed.');
    } finally {
      setCompareLoading(false);
    }
  };

  // Recursive Mind Map Tree Renderer
  const renderMindTree = (node: MindMapNodeItem, depth = 0): React.ReactNode => {
    const isSel = selectedMindNode?.id === node.id;
    return (
      <div key={node.id} className={depth === 0 ? '' : 'ml-5 border-l border-[#292929] pl-3 mt-2'}>
        <div
          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-colors ${
            isSel
              ? 'border-[#FFFFFF] bg-[#222222] text-[#FFFFFF]'
              : 'border-[#292929] bg-[#111111] text-[#D0D0D0] hover:border-[#52525B]'
          }`}
        >
          <button
            type="button"
            onClick={() => selectMindNode(node)}
            className="min-w-0 flex-1 text-left"
          >
            <div className="truncate text-sm font-semibold text-[#FFFFFF]">{node.label}</div>
            {node.note && <div className="truncate text-xs text-[#A1A1AA]">{node.note}</div>}
          </button>
          <button
            type="button"
            onClick={() => handleAiExpandNode(node)}
            disabled={mmExpandingId === node.id}
            title="AI Expand Branch"
            className="shrink-0 rounded-md border border-[#292929] bg-[#181818] px-2 py-1 text-[11px] font-medium text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF] disabled:opacity-50"
          >
            {mmExpandingId === node.id ? 'Expanding…' : '+ AI Branch'}
          </button>
        </div>
        {(node.children || []).map((child) => renderMindTree(child, depth + 1))}
      </div>
    );
  };

  const vocabQuizScore = useMemo(() => {
    if (!vocabResult) return 0;
    return vocabResult.terms.reduce(
      (acc, t, idx) => (vocabAnswers[idx] === t.correctIndex ? acc + 1 : acc),
      0,
    );
  }, [vocabResult, vocabAnswers]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-[#292929] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#A1A1AA]">
            SCARVEX · Advanced Study Tools
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#FFFFFF] sm:text-3xl">
            Study Lab
          </h1>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            Textbook conversion, handwriting vision OCR, vector diagrams, formula derivations, math solver, editable mind maps, vocabulary training, and multi-document synthesis.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('flashcards')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs font-medium text-[#D0D0D0] transition hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
          >
            <Layers className="h-3.5 w-3.5" />
            Spaced Repetition
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ai_brain')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#FFFFFF] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#000000] transition hover:bg-[#E4E4E7]"
          >
            AI Brain Hub
          </button>
        </div>
      </div>

      {/* Tool Selector Navigation */}
      <div className="flex flex-wrap gap-2 border-b border-[#292929] pb-4">
        {TOOL_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setErrorBanner(null);
              }}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                active
                  ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                  : 'border-[#292929] bg-[#181818] text-[#D0D0D0] hover:border-[#52525B] hover:text-[#FFFFFF]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Feedback banners */}
      {statusBanner && (
        <div className="flex items-center justify-between rounded-lg border border-[#FFFFFF] bg-[#181818] px-4 py-2.5 text-xs text-[#FFFFFF]">
          <span>{statusBanner}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-[#A1A1AA] hover:text-[#FFFFFF]"
          >
            Dismiss
          </button>
        </div>
      )}
      {errorBanner && (
        <div className="flex items-center justify-between rounded-lg border border-[#808080] bg-[#222222] px-4 py-2.5 text-xs text-[#FFFFFF]">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-[#D0D0D0] hover:text-[#FFFFFF]"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 1: AI TEXTBOOK CHAPTER CONVERTER                              */}
      {/* ================================================================= */}
      {activeTab === 'textbook' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#FFFFFF]">AI Textbook Chapter Converter</h2>
                <p className="text-xs text-[#A1A1AA]">
                  Convert long textbook passages or uploaded PDFs into exam-ready notes, key formulas, practice Q&A, flashcards, or a study song.
                </p>
              </div>
              {pdfs.length > 0 && (
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) loadPdfIntoTextbook(e.target.value);
                  }}
                  className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                >
                  <option value="">Import from Uploaded PDF…</option>
                  {pdfs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.pageCount}p)
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="text"
                value={tbTitle}
                onChange={(e) => setTbTitle(e.target.value)}
                placeholder="Chapter title (e.g., Ch. 6 Cellular Respiration)"
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
              />
              <input
                type="text"
                value={tbSubject}
                onChange={(e) => setTbSubject(e.target.value)}
                placeholder="Subject"
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
              />
              <select
                value={tbLanguage}
                onChange={(e) => setTbLanguage(e.target.value)}
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>

            <textarea
              rows={7}
              value={tbText}
              onChange={(e) => setTbText(e.target.value)}
              placeholder="Paste textbook chapter paragraphs here (minimum 40 characters)..."
              className="w-full rounded-lg border border-[#292929] bg-[#111111] p-3 text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[#A1A1AA]">
                {tbText.length.toLocaleString()} characters · Structured notes + concepts + exam Q&A + flashcards
              </span>
              <button
                type="button"
                onClick={handleConvertTextbook}
                disabled={tbLoading}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] transition hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                {tbLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BookOpen className="h-3.5 w-3.5" />}
                {tbLoading ? 'Converting Chapter…' : 'Convert Chapter'}
              </button>
            </div>
          </div>

          {tbResult && (
            <div className="space-y-5 rounded-xl border border-[#292929] bg-[#181818] p-5">
              <div className="flex flex-col gap-3 border-b border-[#292929] pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-xs text-[#A1A1AA]">
                    {tbResult.subject} · {tbResult.meta?.providerLabel || 'SCARVEX AI'}
                  </p>
                  <h3 className="mt-1 text-lg font-bold text-[#FFFFFF]">{tbResult.chapterTitle}</h3>
                  <p className="mt-1.5 text-sm text-[#D0D0D0]">{tbResult.executiveSummary}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleSaveTextbookNote}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
                  >
                    <NotebookPen className="h-3.5 w-3.5" />
                    Save to Notes
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveTextbookFlashcards}
                    disabled={!tbResult.flashcards.length}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#FFFFFF] bg-[#000000] px-3 py-2 text-xs font-medium text-[#FFFFFF] hover:bg-[#222222] disabled:opacity-40"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    Save {tbResult.flashcards.length} Flashcards
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenMusicStudio({
                        topic: tbResult.songTopicSeed || tbResult.chapterTitle,
                        subject: tbResult.subject || tbSubject,
                        sourceText: tbResult.executiveSummary,
                        sourceType: 'note',
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs font-medium text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                  >
                    <Music className="h-3.5 w-3.5" />
                    Turn into Song
                  </button>
                </div>
              </div>

              <div className="rounded-lg border border-[#292929] bg-[#111111] p-4">
                <MarkdownRenderer content={tbResult.structuredNotesMarkdown} />
              </div>

              {tbResult.keyConcepts.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Core Concepts ({tbResult.keyConcepts.length})
                  </h4>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {tbResult.keyConcepts.map((c, idx) => (
                      <div key={idx} className="rounded-lg border border-[#292929] bg-[#111111] p-3">
                        <div className="text-sm font-semibold text-[#FFFFFF]">{c.term}</div>
                        <p className="mt-1 text-xs text-[#D0D0D0]">{c.definition}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tbResult.keyFormulas.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Formulas & Principles
                  </h4>
                  <div className="space-y-2">
                    {tbResult.keyFormulas.map((f, idx) => (
                      <div key={idx} className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2.5">
                        <div className="font-mono text-sm font-semibold text-[#FFFFFF]">{f.expression}</div>
                        <div className="mt-0.5 text-xs text-[#A1A1AA]">{f.usage}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tbResult.examQuestions.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Exam Practice Questions
                  </h4>
                  <div className="space-y-2">
                    {tbResult.examQuestions.map((q, idx) => {
                      const open = Boolean(tbOpenQ[idx]);
                      return (
                        <div key={idx} className="rounded-lg border border-[#292929] bg-[#111111] p-3">
                          <button
                            type="button"
                            onClick={() => setTbOpenQ((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                            className="flex w-full items-center justify-between gap-2 text-left text-sm font-medium text-[#FFFFFF]"
                          >
                            <span>
                              {idx + 1}. {q.question}
                            </span>
                            {open ? <ChevronDown className="h-4 w-4 shrink-0 text-[#A1A1AA]" /> : <ChevronRight className="h-4 w-4 shrink-0 text-[#A1A1AA]" />}
                          </button>
                          {open && (
                            <p className="mt-2 border-t border-[#292929] pt-2 text-xs text-[#D0D0D0]">
                              {q.modelAnswer}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: HANDWRITTEN NOTES RECOGNITION (VISION OCR)                 */}
      {/* ================================================================= */}
      {activeTab === 'handwriting' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#FFFFFF]">Automatic Handwritten Notes Recognition</h2>
              <p className="text-xs text-[#A1A1AA]">
                Upload a photo or scan of notebook pages, whiteboard sketches, or equations (PNG, JPG, WEBP up to 6 MB).
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={hwSubject}
                onChange={(e) => setHwSubject(e.target.value)}
                placeholder="Subject hint (e.g., Organic Chemistry)"
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
              />
              <select
                value={hwLanguage}
                onChange={(e) => setHwLanguage(e.target.value)}
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>

            <input
              ref={hwInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleHandwritingFile}
              className="hidden"
            />

            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#292929] bg-[#111111] p-6 text-center">
              {hwImageDataUrl ? (
                <div className="w-full space-y-3">
                  <img
                    src={hwImageDataUrl}
                    alt="Uploaded handwritten notes preview"
                    className="mx-auto max-h-72 rounded-lg border border-[#292929] object-contain"
                  />
                  <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-[#D0D0D0]">
                    <span>{hwFileName}</span>
                    <button
                      type="button"
                      onClick={() => hwInputRef.current?.click()}
                      className="underline hover:text-[#FFFFFF]"
                    >
                      Replace Image
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <ImageIcon className="h-8 w-8 text-[#A1A1AA]" />
                  <p className="mt-2 text-sm font-medium text-[#FFFFFF]">Upload Handwritten Notebook Page</p>
                  <p className="mt-1 text-xs text-[#A1A1AA]">PNG, JPG, or WEBP · Max 6 MB</p>
                  <button
                    type="button"
                    onClick={() => hwInputRef.current?.click()}
                    className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#FFFFFF] bg-[#000000] px-4 py-2 text-xs font-medium text-[#FFFFFF] hover:bg-[#222222]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Choose Image
                  </button>
                </>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleRunHandwritingOcr}
                disabled={hwLoading || !hwImageDataUrl}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] transition hover:bg-[#E4E4E7] disabled:opacity-40"
              >
                {hwLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ScanText className="h-3.5 w-3.5" />}
                {hwLoading ? 'Recognizing Handwriting…' : 'Recognize & Structure Notes'}
              </button>
            </div>
          </div>

          {hwResult && (
            <div className="space-y-4 rounded-xl border border-[#292929] bg-[#181818] p-5">
              <div className="flex flex-col gap-3 border-b border-[#292929] pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs text-[#A1A1AA]">
                    {hwResult.subject} · {hwResult.confidenceNote}
                  </p>
                  <h3 className="mt-1 text-lg font-bold text-[#FFFFFF]">{hwResult.suggestedTitle}</h3>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await saveNote({
                        title: hwResult.suggestedTitle,
                        subject: hwResult.subject || hwSubject,
                        folder: 'Study Lab',
                        tags: ['handwriting-ocr', 'v2.1'],
                        content: hwResult.cleanedMarkdown,
                      });
                      notify('Saved digitized notes to Study Notes.');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
                  >
                    <NotebookPen className="h-3.5 w-3.5" />
                    Save to Notes
                  </button>
                  {hwResult.flashcards.length > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        const deck = await createDeck({
                          title: `${hwResult.suggestedTitle} — Cards`,
                          subject: hwResult.subject || hwSubject,
                          description: 'Generated from handwritten notes via SCARVEX OCR.',
                          tags: ['handwriting-ocr', 'v2.1'],
                          initialCards: hwResult.flashcards,
                        });
                        notify(`Created deck "${deck.title}".`);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#FFFFFF] bg-[#000000] px-3 py-2 text-xs font-medium text-[#FFFFFF] hover:bg-[#222222]"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Save {hwResult.flashcards.length} Flashcards
                    </button>
                  )}
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-lg border border-[#292929] bg-[#111111] p-4">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Cleaned Study Notes
                  </div>
                  <MarkdownRenderer content={hwResult.cleanedMarkdown} />
                </div>
                <div className="space-y-4">
                  <div className="rounded-lg border border-[#292929] bg-[#111111] p-4">
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                      Raw Transcription
                    </div>
                    <pre className="whitespace-pre-wrap font-mono text-xs text-[#D0D0D0]">
                      {hwResult.rawTranscript}
                    </pre>
                  </div>
                  {hwResult.extractedFormulas.length > 0 && (
                    <div className="rounded-lg border border-[#292929] bg-[#111111] p-4">
                      <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                        Extracted Formulas
                      </div>
                      <ul className="space-y-1 font-mono text-xs text-[#FFFFFF]">
                        {hwResult.extractedFormulas.map((f, i) => (
                          <li key={i}>• {f}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: AI EDUCATIONAL DIAGRAM GENERATOR                           */}
      {/* ================================================================= */}
      {activeTab === 'diagram' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#FFFFFF]">AI Educational Diagram Studio</h2>
              <p className="text-xs text-[#A1A1AA]">
                Generates clean, downloadable monochrome vector diagrams (flowcharts, cycles, architectures, and hierarchies).
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <input
                type="text"
                value={diagTopic}
                onChange={(e) => setDiagTopic(e.target.value)}
                placeholder="Concept or process to diagram..."
                className="sm:col-span-2 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
              />
              <input
                type="text"
                value={diagSubject}
                onChange={(e) => setDiagSubject(e.target.value)}
                placeholder="Subject"
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
              />
              <select
                value={diagType}
                onChange={(e) => setDiagType(e.target.value)}
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              >
                <option value="flowchart">Flowchart</option>
                <option value="cycle">Biological / Chemical Cycle</option>
                <option value="hierarchy">Taxonomy / Hierarchy</option>
                <option value="architecture">System Architecture</option>
                <option value="anatomy_map">Conceptual Anatomy Map</option>
              </select>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleGenerateDiagram}
                disabled={diagLoading}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                {diagLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Workflow className="h-3.5 w-3.5" />}
                {diagLoading ? 'Synthesizing Diagram…' : 'Generate Diagram'}
              </button>
            </div>
          </div>

          {diagResult && (
            <div className="space-y-4 rounded-xl border border-[#292929] bg-[#181818] p-5">
              <div className="flex flex-col gap-3 border-b border-[#292929] pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs text-[#A1A1AA]">
                    {diagResult.diagramType} · {diagResult.nodes.length} nodes · {diagResult.edges.length} connections
                  </p>
                  <h3 className="mt-1 text-lg font-bold text-[#FFFFFF]">{diagResult.title}</h3>
                  <p className="mt-1 text-xs text-[#D0D0D0]">{diagResult.caption}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDiagZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
                    className="rounded-lg border border-[#292929] bg-[#111111] p-2 text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                    title="Zoom Out"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiagZoom((z) => Math.min(1.5, Number((z + 0.15).toFixed(2))))}
                    className="rounded-lg border border-[#292929] bg-[#111111] p-2 text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                    title="Zoom In"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadDiagramSvg}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export SVG
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await saveNote({
                        title: `Diagram Guide: ${diagResult.title}`,
                        subject: diagSubject,
                        folder: 'Study Lab',
                        tags: ['diagram', 'v2.1'],
                        content: `# ${diagResult.title}\n\n${diagResult.caption}\n\n## Walkthrough\n${diagResult.walkthroughSteps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`,
                      });
                      notify('Saved diagram walkthrough to Study Notes.');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs font-medium text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                  >
                    <NotebookPen className="h-3.5 w-3.5" />
                    Save Guide
                  </button>
                </div>
              </div>

              <div className="overflow-auto rounded-lg border border-[#292929] bg-[#000000] p-3">
                <svg
                  ref={diagSvgRef}
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 900 520"
                  style={{ width: `${Math.round(diagZoom * 100)}%`, minWidth: '640px' }}
                  className="mx-auto block h-auto"
                >
                  <rect width="900" height="520" fill="#000000" />
                  <defs>
                    <marker
                      id="scarvex-arrow"
                      viewBox="0 0 10 10"
                      refX="9"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#D0D0D0" />
                    </marker>
                  </defs>

                  {/* Subtle engineering grid */}
                  {Array.from({ length: 17 }).map((_, i) => (
                    <line
                      key={`vx-${i}`}
                      x1={(i + 1) * 50}
                      y1="0"
                      x2={(i + 1) * 50}
                      y2="520"
                      stroke="#141414"
                      strokeWidth="1"
                    />
                  ))}
                  {Array.from({ length: 9 }).map((_, i) => (
                    <line
                      key={`hy-${i}`}
                      x1="0"
                      y1={(i + 1) * 50}
                      x2="900"
                      y2={(i + 1) * 50}
                      stroke="#141414"
                      strokeWidth="1"
                    />
                  ))}

                  {/* Edges */}
                  {diagResult.edges.map((edge, idx) => {
                    const src = diagResult.nodes.find((n) => n.id === edge.from);
                    const dst = diagResult.nodes.find((n) => n.id === edge.to);
                    if (!src || !dst) return null;
                    const sx = Math.min(820, Math.max(80, Number(src.x) || 150));
                    const sy = Math.min(460, Math.max(60, Number(src.y) || 150));
                    const tx = Math.min(820, Math.max(80, Number(dst.x) || 450));
                    const ty = Math.min(460, Math.max(60, Number(dst.y) || 260));
                    const dx = tx - sx;
                    const dy = ty - sy;
                    const dist = Math.hypot(dx, dy) || 1;
                    const pad = 44;
                    const x1 = sx + (dx / dist) * Math.min(pad, dist / 3);
                    const y1 = sy + (dy / dist) * Math.min(pad, dist / 3);
                    const x2 = tx - (dx / dist) * Math.min(pad, dist / 3);
                    const y2 = ty - (dy / dist) * Math.min(pad, dist / 3);
                    const mx = (x1 + x2) / 2;
                    const my = (y1 + y2) / 2 - 6;
                    return (
                      <g key={`edge-${idx}`}>
                        <line
                          x1={x1}
                          y1={y1}
                          x2={x2}
                          y2={y2}
                          stroke="#808080"
                          strokeWidth="1.6"
                          strokeDasharray={edge.dashed ? '5 4' : undefined}
                          markerEnd="url(#scarvex-arrow)"
                        />
                        {edge.label && (
                          <text
                            x={mx}
                            y={my}
                            textAnchor="middle"
                            fill="#D0D0D0"
                            fontSize="10"
                            fontFamily="ui-sans-serif, system-ui, sans-serif"
                          >
                            {edge.label.slice(0, 26)}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {/* Nodes */}
                  {diagResult.nodes.map((node) => {
                    const cx = Math.min(815, Math.max(85, Number(node.x) || 200));
                    const cy = Math.min(455, Math.max(65, Number(node.y) || 150));
                    const isPrimary = node.emphasis === 'primary';
                    const fill = isPrimary ? '#FFFFFF' : node.emphasis === 'secondary' ? '#1C1C1C' : '#0A0A0A';
                    const stroke = isPrimary ? '#FFFFFF' : '#808080';
                    const textCol = isPrimary ? '#000000' : '#FFFFFF';
                    const subCol = isPrimary ? '#303030' : '#808080';
                    return (
                      <g key={node.id}>
                        {node.shape === 'circle' ? (
                          <ellipse cx={cx} cy={cy} rx="78" ry="34" fill={fill} stroke={stroke} strokeWidth="1.6" />
                        ) : node.shape === 'diamond' ? (
                          <polygon
                            points={`${cx},${cy - 38} ${cx + 88},${cy} ${cx},${cy + 38} ${cx - 88},${cy}`}
                            fill={fill}
                            stroke={stroke}
                            strokeWidth="1.6"
                          />
                        ) : (
                          <rect
                            x={cx - 82}
                            y={cy - 29}
                            width="164"
                            height="58"
                            rx={node.shape === 'rounded' ? 14 : 4}
                            fill={fill}
                            stroke={stroke}
                            strokeWidth="1.6"
                          />
                        )}
                        <text
                          x={cx}
                          y={node.sublabel ? cy - 4 : cy + 4}
                          textAnchor="middle"
                          fill={textCol}
                          fontSize="12"
                          fontWeight="700"
                          fontFamily="ui-sans-serif, system-ui, sans-serif"
                        >
                          {node.label.slice(0, 24)}
                        </text>
                        {node.sublabel && (
                          <text
                            x={cx}
                            y={cy + 14}
                            textAnchor="middle"
                            fill={subCol}
                            fontSize="9.5"
                            fontFamily="ui-sans-serif, system-ui, sans-serif"
                          >
                            {node.sublabel.slice(0, 32)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>

              {diagResult.walkthroughSteps.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Step-by-Step Diagram Walkthrough
                  </h4>
                  <ol className="space-y-1.5 text-xs text-[#D0D0D0]">
                    {diagResult.walkthroughSteps.map((step, i) => (
                      <li key={i} className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2">
                        <span className="mr-2 font-mono font-bold text-[#FFFFFF]">{i + 1}.</span>
                        {step}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: FORMULA EXPLANATION ENGINE                                 */}
      {/* ================================================================= */}
      {activeTab === 'formula' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#FFFFFF]">Formula Explanation Engine</h2>
              <p className="text-xs text-[#A1A1AA]">
                Deep dimensional breakdown, variable SI units, intuitive meaning, derivation, worked example, and common exam mistakes.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {FORMULA_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setFormulaInput(p.formula);
                    setFormulaSubject(p.subject);
                  }}
                  className="rounded-md border border-[#292929] bg-[#111111] px-2.5 py-1 text-[11px] text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <input
                type="text"
                value={formulaInput}
                onChange={(e) => setFormulaInput(e.target.value)}
                placeholder="Enter formula (e.g., E = mc², PV = nRT)..."
                className="sm:col-span-2 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 font-mono text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
              />
              <input
                type="text"
                value={formulaSubject}
                onChange={(e) => setFormulaSubject(e.target.value)}
                placeholder="Subject"
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              />
              <select
                value={formulaLevel}
                onChange={(e) => setFormulaLevel(e.target.value)}
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              >
                <option value="Middle School">Middle School</option>
                <option value="High School / Undergraduate">High School / Undergrad</option>
                <option value="Competitive Exam / Olympiad">Competitive / Olympiad</option>
              </select>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleExplainFormula}
                disabled={formulaLoading}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                {formulaLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sigma className="h-3.5 w-3.5" />}
                {formulaLoading ? 'Analyzing Formula…' : 'Explain Formula'}
              </button>
            </div>
          </div>

          {formulaResult && (
            <div className="space-y-5 rounded-xl border border-[#292929] bg-[#181818] p-5">
              <div className="flex flex-col gap-3 border-b border-[#292929] pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs text-[#A1A1AA]">{formulaResult.subject}</p>
                  <h3 className="mt-1 text-lg font-bold text-[#FFFFFF]">{formulaResult.formulaName}</h3>
                  <div className="mt-2 inline-block rounded-lg border border-[#292929] bg-[#000000] px-4 py-2 font-mono text-base font-bold text-[#FFFFFF]">
                    {formulaResult.canonicalForm}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const md = `# ${formulaResult.formulaName}\n\n\`${formulaResult.canonicalForm}\`\n\n## Intuition\n${formulaResult.physicalIntuition}\n\n## Variables\n${formulaResult.variables.map((v) => `- **${v.symbol}** (${v.siUnit}): ${v.meaning}`).join('\n')}\n\n## Derivation\n${formulaResult.derivationSteps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n\n## Worked Example\n${formulaResult.workedExample.problem}\n\n**Answer:** ${formulaResult.workedExample.answer}`;
                    await saveNote({
                      title: `Formula: ${formulaResult.formulaName}`,
                      subject: formulaResult.subject || formulaSubject,
                      folder: 'Study Lab',
                      tags: ['formula', 'v2.1'],
                      content: md,
                    });
                    notify('Saved formula sheet to Study Notes.');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
                >
                  <NotebookPen className="h-3.5 w-3.5" />
                  Save to Notes
                </button>
              </div>

              <div className="rounded-lg border border-[#292929] bg-[#111111] p-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">Physical Intuition</div>
                <p className="mt-1.5 text-sm leading-relaxed text-[#D0D0D0]">{formulaResult.physicalIntuition}</p>
              </div>

              {formulaResult.variables.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-[#292929]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#292929] bg-[#111111] text-[#A1A1AA]">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Symbol</th>
                        <th className="px-3 py-2 font-semibold">Meaning</th>
                        <th className="px-3 py-2 font-semibold">SI Unit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#292929] bg-[#181818]">
                      {formulaResult.variables.map((v, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2 font-mono font-bold text-[#FFFFFF]">{v.symbol}</td>
                          <td className="px-3 py-2 text-[#D0D0D0]">{v.meaning}</td>
                          <td className="px-3 py-2 font-mono text-[#A1A1AA]">{v.siUnit}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-lg border border-[#292929] bg-[#111111] p-4">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Step-by-Step Derivation
                  </div>
                  <ol className="space-y-2 text-xs text-[#D0D0D0]">
                    {formulaResult.derivationSteps.map((s, i) => (
                      <li key={i}>
                        <span className="mr-1.5 font-mono font-bold text-[#FFFFFF]">{i + 1}.</span>
                        {s}
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="rounded-lg border border-[#292929] bg-[#111111] p-4 space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Worked Numeric Example
                  </div>
                  <p className="text-xs font-medium text-[#FFFFFF]">{formulaResult.workedExample.problem}</p>
                  <ol className="space-y-1 text-xs text-[#D0D0D0]">
                    {formulaResult.workedExample.steps.map((s, i) => (
                      <li key={i}>
                        {i + 1}. {s}
                      </li>
                    ))}
                  </ol>
                  <div className="border-t border-[#292929] pt-2 font-mono text-xs font-bold text-[#FFFFFF]">
                    Result: {formulaResult.workedExample.answer}
                  </div>
                </div>
              </div>

              {formulaResult.commonMistakes.length > 0 && (
                <div className="rounded-lg border border-[#292929] bg-[#111111] p-4">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Common Exam Traps to Avoid
                  </div>
                  <ul className="space-y-1 text-xs text-[#D0D0D0]">
                    {formulaResult.commonMistakes.map((m, i) => (
                      <li key={i}>• {m}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 5: INTERACTIVE MATHEMATICS SOLVER                             */}
      {/* ================================================================= */}
      {activeTab === 'math' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#FFFFFF]">Interactive Mathematics Solver</h2>
              <p className="text-xs text-[#A1A1AA]">
                Type any algebra, calculus, trigonometry, or linear algebra problem—or attach a photo of an equation—for progressive hint-guided step-by-step solving.
              </p>
            </div>

            <textarea
              rows={3}
              value={mathProblem}
              onChange={(e) => setMathProblem(e.target.value)}
              placeholder="Enter equation or word problem (e.g., Find the derivative of f(x) = x³ ln(x))..."
              className="w-full rounded-lg border border-[#292929] bg-[#111111] p-3 font-mono text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
            />

            <input
              ref={mathFileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleMathImage}
              className="hidden"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={mathLevel}
                  onChange={(e) => setMathLevel(e.target.value)}
                  className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                >
                  <option value="Foundational">Foundational</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Advanced">Advanced / University</option>
                </select>
                <button
                  type="button"
                  onClick={() => mathFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {mathImageName ? `Photo: ${mathImageName.slice(0, 22)}` : 'Attach Equation Photo'}
                </button>
                {mathImageUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setMathImageUrl('');
                      setMathImageName('');
                    }}
                    className="text-xs text-[#A1A1AA] underline hover:text-[#FFFFFF]"
                  >
                    Clear Photo
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handleSolveMath}
                disabled={mathLoading}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                {mathLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Calculator className="h-3.5 w-3.5" />}
                {mathLoading ? 'Solving Step-by-Step…' : 'Solve Problem'}
              </button>
            </div>
          </div>

          {mathResult && (
            <div className="space-y-4 rounded-xl border border-[#292929] bg-[#181818] p-5">
              <div className="flex flex-col gap-2 border-b border-[#292929] pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs text-[#A1A1AA]">
                    {mathResult.topic} · {mathResult.difficulty}
                  </p>
                  <h3 className="mt-1 font-mono text-base font-bold text-[#FFFFFF]">
                    {mathResult.problemRestated}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const all: Record<number, boolean> = {};
                    mathResult.steps.forEach((_, idx) => {
                      all[idx] = true;
                    });
                    setRevealedSteps(all);
                  }}
                  className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-1.5 text-xs text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                >
                  Reveal All Steps
                </button>
              </div>

              <div className="space-y-3">
                {mathResult.steps.map((step, idx) => {
                  const isOpen = Boolean(revealedSteps[idx]);
                  const showHint = Boolean(revealedHints[idx]);
                  return (
                    <div key={idx} className="rounded-lg border border-[#292929] bg-[#111111] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-semibold text-[#FFFFFF]">
                          Step {step.stepNumber || idx + 1}: {step.title}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedHints((prev) => ({ ...prev, [idx]: !prev[idx] }))
                            }
                            className="rounded-md border border-[#292929] bg-[#181818] px-2.5 py-1 text-[11px] text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                          >
                            {showHint ? 'Hide Hint' : 'Show Hint'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }))
                            }
                            className="rounded-md border border-[#FFFFFF] bg-[#181818] px-2.5 py-1 text-[11px] font-medium text-[#FFFFFF] hover:bg-[#222222]"
                          >
                            {isOpen ? 'Hide Work' : 'Reveal Step'}
                          </button>
                        </div>
                      </div>
                      {showHint && (
                        <p className="mt-2 border-l-2 border-[#808080] pl-3 text-xs text-[#D0D0D0]">
                          Hint: {step.hint}
                        </p>
                      )}
                      {isOpen && (
                        <div className="mt-3 space-y-2 border-t border-[#292929] pt-3">
                          <div className="rounded-md bg-[#000000] px-3 py-2 font-mono text-sm text-[#FFFFFF]">
                            {step.expression}
                          </div>
                          <p className="text-xs text-[#D0D0D0]">{step.explanation}</p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="rounded-lg border border-[#FFFFFF] bg-[#000000] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  Final Verified Answer
                </div>
                <div className="mt-1 font-mono text-lg font-bold text-[#FFFFFF]">{mathResult.finalAnswer}</div>
                {mathResult.verification && (
                  <p className="mt-2 text-xs text-[#D0D0D0]">Verification: {mathResult.verification}</p>
                )}
                {mathResult.alternativeMethod && (
                  <p className="mt-1 text-xs text-[#A1A1AA]">Alternative approach: {mathResult.alternativeMethod}</p>
                )}
              </div>

              {mathResult.followUpPractice?.question && (
                <div className="rounded-lg border border-[#292929] bg-[#111111] p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                      Similar Practice Drill
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPracticeAns((v) => !v)}
                      className="text-xs text-[#FFFFFF] underline"
                    >
                      {showPracticeAns ? 'Hide Answer' : 'Check Answer'}
                    </button>
                  </div>
                  <p className="font-mono text-sm text-[#FFFFFF]">{mathResult.followUpPractice.question}</p>
                  {showPracticeAns && (
                    <p className="border-t border-[#292929] pt-2 font-mono text-xs text-[#D0D0D0]">
                      {mathResult.followUpPractice.answer}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 6: EDITABLE AI MIND-MAP EDITOR                                */}
      {/* ================================================================= */}
      {activeTab === 'mindmap' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#FFFFFF]">Interactive AI Mind-Map Editor</h2>
              <p className="text-xs text-[#A1A1AA]">
                Generate a hierarchical topic map, edit labels and notes inline, add/delete branches, or ask AI to expand any node on demand.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="text"
                value={mmTopic}
                onChange={(e) => setMmTopic(e.target.value)}
                placeholder="Central topic (e.g., World War II Causes)"
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              />
              <input
                type="text"
                value={mmContext}
                onChange={(e) => setMmContext(e.target.value)}
                placeholder="Optional focus note or syllabus keywords..."
                className="sm:col-span-2 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {mmRoot && (
                  <>
                    <button
                      type="button"
                      onClick={handleSaveMindMapSnapshot}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#FFFFFF] bg-[#000000] px-3 py-2 text-xs font-medium text-[#FFFFFF] hover:bg-[#222222]"
                    >
                      <Save className="h-3.5 w-3.5" />
                      Save Snapshot & Note
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const blob = new Blob([JSON.stringify(mmRoot, null, 2)], { type: 'application/json' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `scarvex-mindmap-${mmRoot.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
                        a.click();
                        URL.revokeObjectURL(url);
                        notify('Exported mind map JSON.');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export JSON
                    </button>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={handleGenerateMindMap}
                disabled={mmLoading}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                {mmLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <GitBranch className="h-3.5 w-3.5" />}
                {mmLoading ? 'Building Tree…' : 'Generate Mind Map'}
              </button>
            </div>
          </div>

          {mmRoot && (
            <div className="grid gap-5 lg:grid-cols-3">
              <div className="lg:col-span-2 rounded-xl border border-[#292929] bg-[#181818] p-5 overflow-x-auto">
                <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  Interactive Concept Tree
                </div>
                {renderMindTree(mmRoot)}
              </div>

              {selectedMindNode && (
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4 self-start">
                  <div className="border-b border-[#292929] pb-3">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                      Node Inspector
                    </div>
                    <div className="mt-1 text-sm font-bold text-[#FFFFFF]">{selectedMindNode.label}</div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs text-[#A1A1AA]">Node Title</label>
                    <input
                      type="text"
                      value={mmEditLabel}
                      onChange={(e) => setMmEditLabel(e.target.value)}
                      className="w-full rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                    />
                    <label className="block text-xs text-[#A1A1AA]">Study Note</label>
                    <textarea
                      rows={3}
                      value={mmEditNote}
                      onChange={(e) => setMmEditNote(e.target.value)}
                      className="w-full rounded-lg border border-[#292929] bg-[#111111] p-2.5 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleApplyNodeEdit}
                      className="w-full rounded-lg bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
                    >
                      Update Node
                    </button>
                  </div>

                  <div className="border-t border-[#292929] pt-4 space-y-2">
                    <label className="block text-xs text-[#A1A1AA]">Add Child Branch</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={mmNewChildLabel}
                        onChange={(e) => setMmNewChildLabel(e.target.value)}
                        placeholder="New sub-concept..."
                        className="min-w-0 flex-1 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleAddMindChild}
                        className="rounded-lg border border-[#FFFFFF] bg-[#000000] px-3 py-2 text-xs font-medium text-[#FFFFFF] hover:bg-[#222222]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {selectedMindNode.id !== mmRoot.id && (
                    <button
                      type="button"
                      onClick={handleDeleteSelectedMindNode}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete Selected Branch
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 7: AI VOCABULARY TRAINER                                      */}
      {/* ================================================================= */}
      {activeTab === 'vocab' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#FFFFFF]">AI Vocabulary Trainer</h2>
              <p className="text-xs text-[#A1A1AA]">
                Build exam-grade terminology decks with phonetics, etymology, memory hooks, interactive recall quizzes, and one-click spaced repetition export.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="text"
                value={vocabTopic}
                onChange={(e) => setVocabTopic(e.target.value)}
                placeholder="Topic or Exam (e.g., GRE Verbal, Cell Biology)"
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              />
              <select
                value={vocabLevel}
                onChange={(e) => setVocabLevel(e.target.value)}
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced / Competitive</option>
              </select>
              <select
                value={vocabLanguage}
                onChange={(e) => setVocabLanguage(e.target.value)}
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              >
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleGenerateVocab}
                disabled={vocabLoading}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                {vocabLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {vocabLoading ? 'Generating Vocabulary…' : 'Generate Vocabulary Set'}
              </button>
            </div>
          </div>

          {vocabResult && vocabResult.terms.length > 0 && (
            <div className="space-y-4 rounded-xl border border-[#292929] bg-[#181818] p-5">
              <div className="flex flex-col gap-3 border-b border-[#292929] pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-lg font-bold text-[#FFFFFF]">{vocabResult.deckTitle}</h3>
                  <p className="text-xs text-[#A1A1AA]">
                    {vocabResult.terms.length} terms · Quiz Score: {vocabQuizScore}/{vocabResult.terms.length}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setVocabMode('cards')}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                      vocabMode === 'cards'
                        ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                        : 'border-[#292929] bg-[#111111] text-[#D0D0D0]'
                    }`}
                  >
                    Study Cards
                  </button>
                  <button
                    type="button"
                    onClick={() => setVocabMode('quiz')}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                      vocabMode === 'quiz'
                        ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                        : 'border-[#292929] bg-[#111111] text-[#D0D0D0]'
                    }`}
                  >
                    Recall Quiz
                  </button>
                  <button
                    type="button"
                    onClick={handleExportVocabDeck}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#FFFFFF] bg-[#000000] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] hover:bg-[#222222]"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    Export to Flashcards
                  </button>
                </div>
              </div>

              {vocabMode === 'cards' ? (
                <div className="grid gap-4 md:grid-cols-2">
                  {vocabResult.terms.map((t, idx) => (
                    <div key={idx} className="rounded-lg border border-[#292929] bg-[#111111] p-4 space-y-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-base font-bold text-[#FFFFFF]">{t.term}</span>
                        <span className="font-mono text-xs text-[#A1A1AA]">
                          {t.partOfSpeech} · {t.phonetic}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-[#D0D0D0]">{t.definition}</p>
                      <p className="text-xs italic text-[#A1A1AA]">“{t.exampleSentence}”</p>
                      <div className="border-t border-[#292929] pt-2 text-[11px] text-[#D0D0D0] space-y-1">
                        <div>
                          <span className="text-[#A1A1AA]">Origin:</span> {t.etymology}
                        </div>
                        <div>
                          <span className="text-[#A1A1AA]">Memory Hook:</span> {t.memoryHook}
                        </div>
                        {t.synonyms.length > 0 && (
                          <div>
                            <span className="text-[#A1A1AA]">Synonyms:</span> {t.synonyms.join(', ')}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                (() => {
                  const current = vocabResult.terms[vocabQuizIdx];
                  if (!current) return null;
                  const picked = vocabAnswers[vocabQuizIdx];
                  const answered = picked !== undefined;
                  return (
                    <div className="rounded-lg border border-[#292929] bg-[#111111] p-5 space-y-4">
                      <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
                        <span>
                          Question {vocabQuizIdx + 1} of {vocabResult.terms.length}
                        </span>
                        <span>Score: {vocabQuizScore}</span>
                      </div>
                      <p className="text-sm font-semibold text-[#FFFFFF]">{current.quizQuestion}</p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {current.quizOptions.map((opt, oIdx) => {
                          const isSelected = picked === oIdx;
                          const isCorrect = oIdx === current.correctIndex;
                          let cls = 'border-[#292929] bg-[#181818] text-[#D0D0D0] hover:border-[#FFFFFF]';
                          if (answered && isCorrect) {
                            cls = 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold';
                          } else if (answered && isSelected && !isCorrect) {
                            cls = 'border-[#808080] bg-[#222222] text-[#A1A1AA] line-through';
                          }
                          return (
                            <button
                              key={oIdx}
                              type="button"
                              disabled={answered}
                              onClick={() =>
                                setVocabAnswers((prev) => ({ ...prev, [vocabQuizIdx]: oIdx }))
                              }
                              className={`rounded-lg border px-3 py-2.5 text-left text-xs transition ${cls}`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                      {answered && (
                        <div className="border-t border-[#292929] pt-3 text-xs text-[#D0D0D0]">
                          <strong className="text-[#FFFFFF]">{current.term}:</strong> {current.definition}
                        </div>
                      )}
                      <div className="flex items-center justify-between pt-2">
                        <button
                          type="button"
                          disabled={vocabQuizIdx === 0}
                          onClick={() => setVocabQuizIdx((i) => Math.max(0, i - 1))}
                          className="rounded-lg border border-[#292929] px-3 py-1.5 text-xs text-[#D0D0D0] disabled:opacity-40"
                        >
                          Previous
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (vocabQuizIdx < vocabResult.terms.length - 1) {
                              setVocabQuizIdx((i) => i + 1);
                            } else {
                              setVocabQuizIdx(0);
                              setVocabAnswers({});
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#000000]"
                        >
                          {vocabQuizIdx < vocabResult.terms.length - 1 ? (
                            'Next Term'
                          ) : (
                            <>
                              <RefreshCw className="h-3 w-3" /> Restart Quiz
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })()
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 8: MULTI-DOCUMENT COMPARISON                                  */}
      {/* ================================================================= */}
      {activeTab === 'compare' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#FFFFFF]">Multi-Document Comparison</h2>
              <p className="text-xs text-[#A1A1AA]">
                Compare 2 to 4 study notes, uploaded PDFs, or pasted chapters side-by-side to uncover agreements, differences, and exam takeaways.
              </p>
            </div>

            {availableWorkspaceDocs.length > 0 && (
              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  Select from Workspace ({selectedDocKeys.length}/4 selected)
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {availableWorkspaceDocs.map((docItem) => {
                    const checked = selectedDocKeys.includes(docItem.key);
                    return (
                      <button
                        key={docItem.key}
                        type="button"
                        onClick={() => toggleDocKey(docItem.key)}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                          checked
                            ? 'border-[#FFFFFF] bg-[#222222] text-[#FFFFFF]'
                            : 'border-[#292929] bg-[#111111] text-[#D0D0D0] hover:border-[#52525B]'
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <div className="truncate font-medium">{docItem.title}</div>
                          <div className="text-[11px] text-[#A1A1AA]">{docItem.kind}</div>
                        </div>
                        {checked && <Check className="h-3.5 w-3.5 shrink-0 text-[#FFFFFF]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-2">
                <input
                  type="text"
                  value={customDocA.title}
                  onChange={(e) => setCustomDocA((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Optional Custom Source A Title"
                  className="w-full rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                />
                <textarea
                  rows={4}
                  value={customDocA.content}
                  onChange={(e) => setCustomDocA((p) => ({ ...p, content: e.target.value }))}
                  placeholder="Paste passage A (optional if workspace documents are selected)..."
                  className="w-full rounded-lg border border-[#292929] bg-[#111111] p-2.5 text-xs text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
                />
              </div>
              <div className="space-y-2">
                <input
                  type="text"
                  value={customDocB.title}
                  onChange={(e) => setCustomDocB((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Optional Custom Source B Title"
                  className="w-full rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                />
                <textarea
                  rows={4}
                  value={customDocB.content}
                  onChange={(e) => setCustomDocB((p) => ({ ...p, content: e.target.value }))}
                  placeholder="Paste passage B..."
                  className="w-full rounded-lg border border-[#292929] bg-[#111111] p-2.5 text-xs text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleCompareDocs}
                disabled={compareLoading}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                {compareLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileStack className="h-3.5 w-3.5" />}
                {compareLoading ? 'Comparing Documents…' : 'Compare Documents'}
              </button>
            </div>
          </div>

          {compareResult && (
            <div className="space-y-5 rounded-xl border border-[#292929] bg-[#181818] p-5">
              <div className="flex flex-col gap-3 border-b border-[#292929] pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs text-[#A1A1AA]">
                    Comparing: {compareResult.documentTitles.join(' · ')}
                  </p>
                  <h3 className="mt-1 text-lg font-bold text-[#FFFFFF]">Comparative Synthesis</h3>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(compareResult.executiveSynthesis);
                      notify('Copied synthesis to clipboard.');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const md = `# Multi-Document Comparison\n\n**Sources:** ${compareResult.documentTitles.join(', ')}\n\n## Executive Synthesis\n${compareResult.executiveSynthesis}\n\n## Shared Agreements\n${compareResult.agreements.map((a) => `- ${a}`).join('\n')}\n\n## Key Differences\n${compareResult.contradictionsOrDifferences.map((d) => `- ${d}`).join('\n')}\n\n## Exam Takeaways\n${compareResult.examTakeaways.map((t) => `- ${t}`).join('\n')}`;
                      await saveNote({
                        title: `Comparison: ${compareResult.documentTitles.slice(0, 2).join(' vs ')}`,
                        subject: 'Comparative Study',
                        folder: 'Study Lab',
                        tags: ['comparison', 'v2.1'],
                        content: md,
                      });
                      notify('Saved document comparison to Study Notes.');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
                  >
                    <NotebookPen className="h-3.5 w-3.5" />
                    Save to Notes
                  </button>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-[#D0D0D0]">{compareResult.executiveSynthesis}</p>

              {compareResult.comparisonMatrix.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-[#292929]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#292929] bg-[#111111] text-[#A1A1AA]">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Dimension</th>
                        {compareResult.documentTitles.map((t, i) => (
                          <th key={i} className="px-3 py-2 font-semibold text-[#FFFFFF]">
                            {t}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#292929] bg-[#181818]">
                      {compareResult.comparisonMatrix.map((row, rIdx) => (
                        <tr key={rIdx}>
                          <td className="px-3 py-2 font-semibold text-[#FFFFFF]">{row.dimension}</td>
                          {compareResult.documentTitles.map((_, cIdx) => (
                            <td key={cIdx} className="px-3 py-2 text-[#D0D0D0]">
                              {row.values?.[cIdx] || '—'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-[#292929] bg-[#111111] p-4">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Shared Core Agreements
                  </div>
                  <ul className="space-y-1.5 text-xs text-[#D0D0D0]">
                    {compareResult.agreements.map((a, i) => (
                      <li key={i}>• {a}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-lg border border-[#292929] bg-[#111111] p-4">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Differences & Nuances
                  </div>
                  <ul className="space-y-1.5 text-xs text-[#D0D0D0]">
                    {compareResult.contradictionsOrDifferences.map((d, i) => (
                      <li key={i}>• {d}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {compareResult.examTakeaways.length > 0 && (
                <div className="rounded-lg border border-[#292929] bg-[#111111] p-4">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    High-Yield Exam Takeaways
                  </div>
                  <ul className="space-y-1.5 text-xs text-[#FFFFFF]">
                    {compareResult.examTakeaways.map((t, i) => (
                      <li key={i}>• {t}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
