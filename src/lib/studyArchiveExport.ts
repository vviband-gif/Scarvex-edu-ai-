import { getDateStamp } from './csvExport';
import { downloadBlobFile } from './noteExport';
import { slugifyFilename } from './pdfSummaryExport';
import type {
  AccountRole,
  DeckDifficulty,
  Flashcard,
  FlashcardDeck,
  HomeworkTask,
  PdfDocument,
  QuizQuestion,
  QuizRecord,
  StudyEvent,
  StudyNote,
  UserProfile,
} from '../types/study';

export interface StudyArchiveSelection {
  includeNotes: boolean;
  includeDecks: boolean;
  includeQuizzes: boolean;
  includePdfs: boolean;
  includeEvents: boolean;
  includeHomework: boolean;
}

export interface StudyArchivePdfOptions {
  pageSize: 'A4' | 'LETTER';
  fontStyle: 'sans' | 'serif' | 'mono';
  includeToc: boolean;
  flashcardLayout: 'cards' | 'compact';
}

export interface StudyArchiveSourceData {
  profile: UserProfile | null;
  role: AccountRole;
  studentClass?: string;
  notes: StudyNote[];
  decks: FlashcardDeck[];
  cardsByDeck: Record<string, Flashcard[]>;
  quizzes: QuizRecord[];
  pdfs: PdfDocument[];
  events: StudyEvent[];
  homeworkTasks: HomeworkTask[];
}

export interface ExportedPdfSummaryItem {
  id: string;
  title: string;
  fileName: string;
  pageCount: number;
  summary: string;
  chapterSummaries: Array<{ title: string; pageRange: string; summary: string }>;
  revisionNotes: string[];
  definitions: Array<{ term: string; definition: string }>;
  formulas: Array<{ name: string; expression: string; usage: string }>;
  annotationsCount: number;
  annotations: Array<{
    id: string;
    page: number;
    highlightedText: string;
    note: string;
    createdAt: number;
  }>;
}

export interface StudyArchivePayload {
  schema: 'scarvex.study_archive.v1';
  schemaVersion: '1.1';
  exportedAtIso: string;
  archiveTitle: string;
  folderFilter: string;
  subjectFilter: string;
  author: string;
  role: AccountRole;
  workspace: {
    app: 'SCARVEX EDU AI';
    studentClass: string;
    xp: number;
    streakDays: number;
  };
  summary: {
    notesCount: number;
    decksCount: number;
    cardsCount: number;
    quizzesCount: number;
    pdfsCount: number;
    annotationsCount: number;
    eventsCount: number;
    homeworkCount: number;
  };
  collections: {
    notes: Array<{
      id: string;
      title: string;
      subject: string;
      folder: string;
      tags: string[];
      content: string;
      updatedAtMs?: number;
    }>;
    decks: Array<{
      id: string;
      title: string;
      subject: string;
      difficulty: DeckDifficulty;
      description: string;
      tags: string[];
      cards: Array<{
        id: string;
        front: string;
        back: string;
        hint: string;
        intervalDays: number;
        repetitions: number;
        easeFactor: number;
      }>;
    }>;
    quizzes: Array<{
      id: string;
      title: string;
      sourceType: QuizRecord['sourceType'];
      difficulty: string;
      score: number;
      totalQuestions: number;
      completed: boolean;
      timeSpentSec: number;
      createdAtMs?: number;
      questions: QuizQuestion[];
    }>;
    pdfs: ExportedPdfSummaryItem[];
    events: Array<{
      id: string;
      title: string;
      subject: string;
      date: string;
      startTime: string;
      durationMin: number;
      completed: boolean;
    }>;
    homeworkTasks: Array<{
      id: string;
      title: string;
      subject: string;
      dueDate: string;
      done: boolean;
    }>;
  };
  integritySha256?: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function computeSha256Hex(text: string): Promise<string | undefined> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(text);
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // ignore subtle crypto unavailability
  }
  return undefined;
}

function matchesSubject(itemSubject: string | undefined, subjectFilter: string): boolean {
  if (!subjectFilter || subjectFilter === 'All') return true;
  return (itemSubject || 'General').trim().toLowerCase() === subjectFilter.trim().toLowerCase();
}

export function buildStudyArchivePayload(params: {
  source: StudyArchiveSourceData;
  selection: StudyArchiveSelection;
  archiveTitle: string;
  folderFilter: string;
  subjectFilter?: string;
}): StudyArchivePayload {
  const { source, selection, archiveTitle, folderFilter, subjectFilter = 'All' } = params;

  const filteredNotes = selection.includeNotes
    ? source.notes.filter(
        (n) =>
          (folderFilter === 'All' || (n.folder || 'Core Notes') === folderFilter) &&
          matchesSubject(n.subject, subjectFilter),
      )
    : [];

  const exportedNotes = filteredNotes.map((n) => ({
    id: n.id,
    title: n.title,
    subject: n.subject,
    folder: n.folder || 'Core Notes',
    tags: n.tags || [],
    content: n.content || '',
    updatedAtMs: n.updatedAtMs,
  }));

  const exportedDecks = selection.includeDecks
    ? source.decks
        .filter((d) => matchesSubject(d.subject, subjectFilter))
        .map((d) => {
          const deckCards = source.cardsByDeck[d.id] || [];
          return {
            id: d.id,
            title: d.title,
            subject: d.subject,
            difficulty: d.difficulty || 'Intermediate',
            description: d.description || '',
            tags: d.tags || [],
            cards: deckCards.map((c) => ({
              id: c.id,
              front: c.front,
              back: c.back,
              hint: c.hint || '',
              intervalDays: c.intervalDays ?? 0,
              repetitions: c.repetitions ?? 0,
              easeFactor: c.easeFactor ?? 2.5,
            })),
          };
        })
    : [];

  const exportedQuizzes = selection.includeQuizzes
    ? source.quizzes.map((q) => ({
        id: q.id,
        title: q.title,
        sourceType: q.sourceType,
        difficulty: q.difficulty,
        score: q.score,
        totalQuestions: q.totalQuestions,
        completed: q.completed,
        timeSpentSec: q.timeSpentSec || 0,
        createdAtMs: q.createdAtMs,
        questions: Array.isArray(q.questions)
          ? q.questions.slice(0, 40).map((qq) => ({
              id: qq.id,
              prompt: qq.prompt,
              options: Array.isArray(qq.options) ? qq.options : [],
              correctIndex: qq.correctIndex,
              explanation: qq.explanation || '',
            }))
          : [],
      }))
    : [];

  const exportedPdfs: ExportedPdfSummaryItem[] = selection.includePdfs
    ? source.pdfs.map((p) => {
        const anns = Array.isArray(p.annotations)
          ? p.annotations.slice(0, 40).map((a) => ({
              id: a.id,
              page: a.page,
              highlightedText: a.highlightedText,
              note: a.note,
              createdAt: a.createdAt,
            }))
          : [];
        return {
          id: p.id,
          title: p.title,
          fileName: p.fileName,
          pageCount: p.pageCount,
          summary:
            p.studyPack?.fullSummary ||
            (p.extractedPages || []).slice(0, 2).join(' ').slice(0, 800),
          chapterSummaries: (p.studyPack?.chapterSummaries || []).slice(0, 12).map((ch) => ({
            title: ch.title,
            pageRange: ch.pageRange,
            summary: ch.summary,
          })),
          revisionNotes: (p.studyPack?.revisionNotes || []).slice(0, 16),
          definitions: (p.studyPack?.definitions || []).slice(0, 16).map((def) => ({
            term: def.term,
            definition: def.definition,
          })),
          formulas: (p.studyPack?.formulas || []).slice(0, 12).map((fm) => ({
            name: fm.name,
            expression: fm.expression,
            usage: fm.usage,
          })),
          annotationsCount: anns.length,
          annotations: anns,
        };
      })
    : [];

  const exportedEvents = selection.includeEvents
    ? source.events
        .filter((ev) => matchesSubject(ev.subject, subjectFilter))
        .map((ev) => ({
          id: ev.id,
          title: ev.title,
          subject: ev.subject,
          date: ev.date,
          startTime: ev.startTime,
          durationMin: ev.durationMin,
          completed: ev.completed,
        }))
    : [];

  const exportedHomework = selection.includeHomework
    ? source.homeworkTasks
        .filter((hw) => matchesSubject(hw.subject, subjectFilter))
        .map((hw) => ({
          id: hw.id,
          title: hw.title,
          subject: hw.subject,
          dueDate: hw.dueDate,
          done: hw.done,
        }))
    : [];

  const totalCards = exportedDecks.reduce((acc, d) => acc + d.cards.length, 0);
  const totalAnnotations = exportedPdfs.reduce((acc, p) => acc + p.annotationsCount, 0);

  return {
    schema: 'scarvex.study_archive.v1',
    schemaVersion: '1.1',
    exportedAtIso: new Date().toISOString(),
    archiveTitle: archiveTitle.trim() || 'SCARVEX Study Collection Archive',
    folderFilter: folderFilter === 'All' ? 'All Folders' : folderFilter,
    subjectFilter: subjectFilter === 'All' ? 'All Subjects' : subjectFilter,
    author: source.profile?.displayName || 'SCARVEX Scholar',
    role: source.role,
    workspace: {
      app: 'SCARVEX EDU AI',
      studentClass: source.studentClass || 'General',
      xp: source.profile?.xp ?? 0,
      streakDays: source.profile?.streakDays ?? 1,
    },
    summary: {
      notesCount: exportedNotes.length,
      decksCount: exportedDecks.length,
      cardsCount: totalCards,
      quizzesCount: exportedQuizzes.length,
      pdfsCount: exportedPdfs.length,
      annotationsCount: totalAnnotations,
      eventsCount: exportedEvents.length,
      homeworkCount: exportedHomework.length,
    },
    collections: {
      notes: exportedNotes,
      decks: exportedDecks,
      quizzes: exportedQuizzes,
      pdfs: exportedPdfs,
      events: exportedEvents,
      homeworkTasks: exportedHomework,
    },
  };
}

export async function serializeStudyArchiveJson(
  payload: StudyArchivePayload,
): Promise<{ jsonText: string; checksum?: string }> {
  const canonicalBody = JSON.stringify(payload.collections);
  const checksum = await computeSha256Hex(canonicalBody);
  const finalObj: StudyArchivePayload = checksum
    ? { ...payload, integritySha256: checksum }
    : payload;
  return {
    jsonText: JSON.stringify(finalObj, null, 2),
    checksum,
  };
}

export async function exportStudyArchiveAsJson(payload: StudyArchivePayload): Promise<string> {
  const { jsonText } = await serializeStudyArchiveJson(payload);
  const filename = `${slugifyFilename(payload.archiveTitle)}-${getDateStamp()}.json`;
  const blob = new Blob([jsonText], {
    type: 'application/json;charset=utf-8',
  });
  downloadBlobFile(blob, filename);
  return filename;
}

export function printStudyArchiveOfflineFallback(payload: StudyArchivePayload): void {
  const sectionsHtml: string[] = [];

  if (payload.collections.notes.length > 0) {
    sectionsHtml.push(
      `<h2>Study Notes (${payload.collections.notes.length})</h2>` +
        payload.collections.notes
          .map(
            (n) =>
              `<article><h3>${escapeHtml(n.title)}</h3><p class="meta">${escapeHtml(n.subject)} · ${escapeHtml(n.folder)}</p><pre>${escapeHtml(n.content)}</pre></article>`,
          )
          .join(''),
    );
  }
  if (payload.collections.decks.length > 0) {
    sectionsHtml.push(
      `<h2>Flashcard Decks (${payload.collections.decks.length})</h2>` +
        payload.collections.decks
          .map(
            (d) =>
              `<article><h3>${escapeHtml(d.title)} (${escapeHtml(d.subject)} · ${escapeHtml(d.difficulty)} · ${d.cards.length} cards)</h3>` +
              d.cards
                .map(
                  (c) =>
                    `<div class="card"><div><strong>Q:</strong> ${escapeHtml(c.front)}</div><div><strong>A:</strong> ${escapeHtml(c.back)}</div>${c.hint ? `<div class="meta">Hint: ${escapeHtml(c.hint)}</div>` : ''}</div>`,
                )
                .join('') +
              '</article>',
          )
          .join(''),
    );
  }
  if (payload.collections.pdfs.length > 0) {
    sectionsHtml.push(
      `<h2>Document Summaries (${payload.collections.pdfs.length})</h2>` +
        payload.collections.pdfs
          .map((p) => {
            const chaptersHtml =
              p.chapterSummaries.length > 0
                ? `<ul>${p.chapterSummaries
                    .map(
                      (ch) =>
                        `<li><strong>${escapeHtml(ch.title)} (${escapeHtml(ch.pageRange)})</strong>: ${escapeHtml(ch.summary)}</li>`,
                    )
                    .join('')}</ul>`
                : '';
            const revisionHtml =
              p.revisionNotes.length > 0
                ? `<p class="meta">Key Revision Points</p><ul>${p.revisionNotes
                    .map((r) => `<li>${escapeHtml(r)}</li>`)
                    .join('')}</ul>`
                : '';
            const annHtml =
              p.annotations.length > 0
                ? `<p class="meta">Highlights & Annotations (${p.annotations.length})</p><ul>${p.annotations
                    .map(
                      (a) =>
                        `<li>[p.${a.page}] &ldquo;${escapeHtml(a.highlightedText)}&rdquo;${a.note ? ` — ${escapeHtml(a.note)}` : ''}</li>`,
                    )
                    .join('')}</ul>`
                : '';
            return `<article><h3>${escapeHtml(p.title)} (${p.pageCount} pages)</h3><p>${escapeHtml(p.summary)}</p>${chaptersHtml}${revisionHtml}${annHtml}</article>`;
          })
          .join(''),
    );
  }
  if (payload.collections.quizzes.length > 0) {
    sectionsHtml.push(
      `<h2>Quizzes (${payload.collections.quizzes.length})</h2><ul>` +
        payload.collections.quizzes
          .map(
            (q) =>
              `<li>${escapeHtml(q.title)} — ${q.score}/${q.totalQuestions} (${escapeHtml(q.difficulty)})</li>`,
          )
          .join('') +
        '</ul>',
    );
  }
  if (payload.collections.events.length > 0) {
    sectionsHtml.push(
      `<h2>Study Planner (${payload.collections.events.length})</h2><ul>` +
        payload.collections.events
          .map(
            (ev) =>
              `<li>[${ev.completed ? 'x' : ' '}] ${escapeHtml(ev.date)} ${escapeHtml(ev.startTime)} (${ev.durationMin}m) — ${escapeHtml(ev.title)} [${escapeHtml(ev.subject)}]</li>`,
          )
          .join('') +
        '</ul>',
    );
  }
  if (payload.collections.homeworkTasks.length > 0) {
    sectionsHtml.push(
      `<h2>Homework (${payload.collections.homeworkTasks.length})</h2><ul>` +
        payload.collections.homeworkTasks
          .map(
            (h) =>
              `<li>[${h.done ? 'x' : ' '}] ${escapeHtml(h.title)} (${escapeHtml(h.subject)} · Due ${escapeHtml(h.dueDate)})</li>`,
          )
          .join('') +
        '</ul>',
    );
  }

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(payload.archiveTitle)}</title><style>body{font-family:system-ui,sans-serif;color:#000;background:#fff;margin:32px;line-height:1.5}h1{font-size:22px;margin:0 0 6px}h2{font-size:15px;border-bottom:1.5px solid #000;padding-bottom:4px;margin-top:24px}h3{font-size:13px;margin:12px 0 4px}.meta{font-size:11px;color:#303030;margin:0 0 8px}.card{border:1px solid #303030;border-radius:4px;padding:8px 10px;margin:6px 0;font-size:12px}pre{white-space:pre-wrap;font-family:inherit;font-size:12px;margin:0 0 12px}ul{font-size:12px;padding-left:18px}</style></head><body><h1>${escapeHtml(payload.archiveTitle)}</h1><p class="meta">SCARVEX EDU AI · ${escapeHtml(payload.author)} · ${escapeHtml(payload.folderFilter)} · ${escapeHtml(payload.subjectFilter)}</p>${sectionsHtml.join('')}</body></html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(html);
    doc.close();
    window.setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      window.setTimeout(() => iframe.remove(), 1200);
    }, 150);
  } else {
    iframe.remove();
  }
}

export async function exportStudyArchiveAsPdf(params: {
  payload: StudyArchivePayload;
  pdfOptions: StudyArchivePdfOptions;
  offlineMode: boolean;
}): Promise<{ filename: string; usedOfflineFallback: boolean }> {
  const { payload, pdfOptions, offlineMode } = params;
  const filename = `${slugifyFilename(payload.archiveTitle)}-${getDateStamp()}.pdf`;

  if (offlineMode) {
    printStudyArchiveOfflineFallback(payload);
    return { filename, usedOfflineFallback: true };
  }

  const resp = await fetch('/api/export/study-archive/pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      archiveTitle: payload.archiveTitle,
      author: payload.author,
      role: payload.role,
      folderFilter: payload.folderFilter,
      subjectFilter: payload.subjectFilter,
      fontStyle: pdfOptions.fontStyle,
      pageSize: pdfOptions.pageSize,
      includeToc: pdfOptions.includeToc,
      flashcardLayout: pdfOptions.flashcardLayout,
      notes: payload.collections.notes,
      decks: payload.collections.decks,
      quizzes: payload.collections.quizzes,
      pdfs: payload.collections.pdfs,
      events: payload.collections.events,
      homeworkTasks: payload.collections.homeworkTasks,
    }),
  });

  if (!resp.ok) {
    let msg = 'Unable to export formatted PDF archive.';
    try {
      const data = await resp.json();
      if (typeof data?.error === 'string' && data.error) msg = data.error;
    } catch {
      // ignore non-json error
    }
    throw new Error(msg);
  }

  const blob = await resp.blob();
  downloadBlobFile(blob, filename);
  return { filename, usedOfflineFallback: false };
}

export async function exportFormattedSummaryNotePdf(params: {
  title: string;
  subject: string;
  author: string;
  markdownContent: string;
  pdf?: PdfDocument | null;
  offlineMode: boolean;
}): Promise<{ filename: string; usedOfflineFallback: boolean }> {
  const { title, subject, author, markdownContent, pdf, offlineMode } = params;
  const cleanTitle = title.trim() || 'SCARVEX Summary Note';
  const anns = Array.isArray(pdf?.annotations)
    ? pdf.annotations.slice(0, 24).map((a) => ({
        id: a.id,
        page: a.page,
        highlightedText: a.highlightedText,
        note: a.note,
        createdAt: a.createdAt,
      }))
    : [];

  const payload: StudyArchivePayload = {
    schema: 'scarvex.study_archive.v1',
    schemaVersion: '1.1',
    exportedAtIso: new Date().toISOString(),
    archiveTitle: cleanTitle,
    folderFilter: 'PDF Summaries',
    subjectFilter: subject.trim() || 'General',
    author: author || 'SCARVEX Scholar',
    role: 'student',
    workspace: {
      app: 'SCARVEX EDU AI',
      studentClass: 'General',
      xp: 0,
      streakDays: 1,
    },
    summary: {
      notesCount: 1,
      decksCount: 0,
      cardsCount: 0,
      quizzesCount: 0,
      pdfsCount: pdf?.studyPack ? 1 : 0,
      annotationsCount: anns.length,
      eventsCount: 0,
      homeworkCount: 0,
    },
    collections: {
      notes: [
        {
          id: `summary-${Date.now()}`,
          title: cleanTitle,
          subject: subject.trim() || 'General',
          folder: 'PDF Summaries',
          tags: ['summary', 'highlights'],
          content: markdownContent,
        },
      ],
      decks: [],
      quizzes: [],
      pdfs: pdf?.studyPack
        ? [
            {
              id: pdf.id,
              title: pdf.title,
              fileName: pdf.fileName,
              pageCount: pdf.pageCount,
              summary: pdf.studyPack.fullSummary || '',
              chapterSummaries: (pdf.studyPack.chapterSummaries || []).slice(0, 12),
              revisionNotes: (pdf.studyPack.revisionNotes || []).slice(0, 16),
              definitions: (pdf.studyPack.definitions || []).slice(0, 16),
              formulas: (pdf.studyPack.formulas || []).slice(0, 12),
              annotationsCount: anns.length,
              annotations: anns,
            },
          ]
        : [],
      events: [],
      homeworkTasks: [],
    },
  };

  return exportStudyArchiveAsPdf({
    payload,
    pdfOptions: {
      pageSize: 'A4',
      fontStyle: 'sans',
      includeToc: Boolean(pdf?.studyPack),
      flashcardLayout: 'cards',
    },
    offlineMode,
  });
}
