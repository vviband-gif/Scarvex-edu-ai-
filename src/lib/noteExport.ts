import { downloadMarkdownNote, slugifyFilename } from './pdfSummaryExport';

export interface StructuredNoteExportInput {
  title: string;
  subject: string;
  folder: string;
  tags: string[];
  content: string;
  author?: string;
  aiSummary?: string | null;
  fontStyle?: 'sans' | 'serif' | 'mono';
  accentTheme?: 'purple' | 'slate' | 'emerald' | 'ink';
  pageSize?: 'A4' | 'LETTER';
  includeMetadata?: boolean;
  includeFooter?: boolean;
  includeToc?: boolean;
}

export function buildStructuredNoteMarkdown(input: StructuredNoteExportInput): string {
  const title = input.title.trim() || 'Untitled Study Note';
  const subject = input.subject.trim() || 'General';
  const folder = input.folder.trim() || 'Core Notes';
  const author = input.author?.trim() || 'SCARVEX Scholar';
  const cleanTags = input.tags.map((t) => t.trim()).filter(Boolean);
  const exportedAt = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const lines: string[] = [
    `# ${title}`,
    '',
    `- **Subject:** ${subject}`,
    `- **Folder:** ${folder}`,
    `- **Author:** ${author}`,
    `- **Exported:** ${exportedAt}`,
  ];

  if (cleanTags.length > 0) {
    lines.push(`- **Tags:** ${cleanTags.map((t) => `\`#${t}\``).join(', ')}`);
  }

  lines.push('', '---', '', input.content.trim() || '_No note body recorded yet._');

  if (input.aiSummary?.trim()) {
    lines.push('', '---', '', '## AI Executive Summary', '', input.aiSummary.trim());
  }

  lines.push('', '---', '', '*Exported from SCARVEX EDU AI · Notes Workspace*');
  return lines.join('\n');
}

export function exportNoteAsMarkdown(input: StructuredNoteExportInput): string {
  const md = buildStructuredNoteMarkdown(input);
  const filename = `${slugifyFilename(input.title || 'study-note')}.md`;
  downloadMarkdownNote(filename, md);
  return filename;
}

export function downloadBlobFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatInlineXhtml(text: string): string {
  let out = escapeXml(text);
  // Inline code: `code`
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Bold: **text**
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // Italic: *text*
  out = out.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');
  return out;
}

interface ParsedNoteBody {
  bodyXhtml: string;
  tocItems: { id: string; level: 1 | 2 | 3; text: string }[];
}

/**
 * Converts structured study note Markdown into well-formed XHTML5 (valid for both HTML5 and EPUB 3).
 */
function renderMarkdownToXhtml(rawContent: string): ParsedNoteBody {
  const lines = rawContent.split('\n');
  const parts: string[] = [];
  const tocItems: { id: string; level: 1 | 2 | 3; text: string }[] = [];
  let inCode = false;
  let codeBuf: string[] = [];
  let tableBuf: string[][] = [];
  let listType: 'ul' | 'ol' | null = null;
  let headingCounter = 0;

  const closeList = () => {
    if (listType) {
      parts.push(`</${listType}>`);
      listType = null;
    }
  };

  const flushTable = () => {
    if (tableBuf.length === 0) return;
    closeList();
    const rows = tableBuf.filter((r) => !r.every((c) => /^:?-{2,}:?$/.test(c.trim())));
    tableBuf = [];
    if (rows.length === 0) return;
    const head = rows[0]
      .map((c) => `<th>${formatInlineXhtml(c)}</th>`)
      .join('');
    const body = rows
      .slice(1)
      .map(
        (r) =>
          `<tr>${rows[0]
            .map((_, ci) => `<td>${formatInlineXhtml(r[ci] ?? '')}</td>`)
            .join('')}</tr>`,
      )
      .join('');
    parts.push(`<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`);
  };

  for (const raw of lines) {
    const t = raw.trim();
    if (t.startsWith('```')) {
      flushTable();
      closeList();
      if (inCode) {
        parts.push(`<pre><code>${escapeXml(codeBuf.join('\n'))}</code></pre>`);
        codeBuf = [];
        inCode = false;
      } else {
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(raw);
      continue;
    }
    if (t.startsWith('|') && t.endsWith('|') && t.length > 2) {
      const cells = t
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      if (cells.length >= 2) {
        tableBuf.push(cells);
        continue;
      }
    } else if (tableBuf.length > 0) {
      flushTable();
    }

    if (!t) {
      closeList();
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) {
      closeList();
      parts.push('<hr />');
      continue;
    }

    if (t.startsWith('### ')) {
      closeList();
      const text = t.slice(4).trim();
      const id = `sec-${++headingCounter}`;
      tocItems.push({ id, level: 3, text });
      parts.push(`<h3 id="${id}">${formatInlineXhtml(text)}</h3>`);
      continue;
    }
    if (t.startsWith('## ')) {
      closeList();
      const text = t.slice(3).trim();
      const id = `sec-${++headingCounter}`;
      tocItems.push({ id, level: 2, text });
      parts.push(`<h2 id="${id}">${formatInlineXhtml(text)}</h2>`);
      continue;
    }
    if (t.startsWith('# ')) {
      closeList();
      const text = t.slice(2).trim();
      const id = `sec-${++headingCounter}`;
      tocItems.push({ id, level: 1, text });
      parts.push(`<h1 id="${id}">${formatInlineXhtml(text)}</h1>`);
      continue;
    }
    if (t.startsWith('> ')) {
      closeList();
      parts.push(`<blockquote><p>${formatInlineXhtml(t.slice(2).trim())}</p></blockquote>`);
      continue;
    }

    const checkMatch = t.match(/^[-*]\s+\[([ xX])\]\s+(.+)$/);
    if (checkMatch) {
      if (listType !== 'ul') {
        closeList();
        parts.push('<ul class="checklist">');
        listType = 'ul';
      }
      const done = checkMatch[1].toLowerCase() === 'x';
      parts.push(
        `<li class="check-item"><span class="check-box ${done ? 'done' : ''}">${done ? '[x]' : '[ ]'}</span> ${formatInlineXhtml(checkMatch[2])}</li>`,
      );
      continue;
    }

    const bulletMatch = t.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (listType !== 'ul') {
        closeList();
        parts.push('<ul>');
        listType = 'ul';
      }
      parts.push(`<li>${formatInlineXhtml(bulletMatch[1])}</li>`);
      continue;
    }

    const numMatch = t.match(/^\d+[.)]\s+(.+)$/);
    if (numMatch) {
      if (listType !== 'ol') {
        closeList();
        parts.push('<ol>');
        listType = 'ol';
      }
      parts.push(`<li>${formatInlineXhtml(numMatch[1])}</li>`);
      continue;
    }

    closeList();
    parts.push(`<p>${formatInlineXhtml(t)}</p>`);
  }

  flushTable();
  closeList();
  if (inCode && codeBuf.length > 0) {
    parts.push(`<pre><code>${escapeXml(codeBuf.join('\n'))}</code></pre>`);
  }

  return {
    bodyXhtml: parts.length > 0 ? parts.join('\n') : '<p><em>No study content recorded yet.</em></p>',
    tocItems,
  };
}

/**
 * Builds a clean, standalone HTML5 study note document with TOC, tables, and responsive print/screen styling.
 */
export function buildStructuredNoteHtml(input: StructuredNoteExportInput): string {
  const title = input.title.trim() || 'Untitled Study Note';
  const subject = input.subject.trim() || 'General';
  const folder = input.folder.trim() || 'Core Notes';
  const author = input.author?.trim() || 'SCARVEX Scholar';
  const cleanTags = input.tags.map((t) => t.trim()).filter(Boolean);
  const exportedAt = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const { bodyXhtml, tocItems } = renderMarkdownToXhtml(input.content);
  const summaryHtml = input.aiSummary?.trim()
    ? `<section class="summary-section" id="ai-summary"><h2>AI Executive Summary</h2>${renderMarkdownToXhtml(input.aiSummary).bodyXhtml}</section>`
    : '';

  const tocHtml =
    tocItems.length > 0
      ? `<nav class="toc" aria-label="Table of Contents"><p class="toc-title">Contents</p><ol>${tocItems
          .map(
            (item) =>
              `<li class="toc-l${item.level}"><a href="#${item.id}">${escapeXml(item.text)}</a></li>`,
          )
          .join('')}</ol></nav>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeXml(title)} — SCARVEX EDU AI</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #FFFFFF;
      --surface: #FFFFFF;
      --text: #141414;
      --muted: #303030;
      --border: #D0D0D0;
      --accent: #808080;
      --code-bg: #FFFFFF;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0A0A0A;
        --surface: #141414;
        --text: #FFFFFF;
        --muted: #808080;
        --border: #303030;
        --accent: #D0D0D0;
        --code-bg: #1C1C1C;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 32px 18px 56px;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      line-height: 1.7;
    }
    main {
      max-width: 780px;
      margin: 0 auto;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 36px 40px;
    }
    @media (max-width: 640px) {
      main { padding: 24px 20px; }
    }
    .kicker {
      font-size: 12px;
      font-weight: 600;
      color: var(--accent);
      letter-spacing: 0.04em;
      margin: 0 0 8px;
    }
    h1.doc-title {
      font-size: 28px;
      line-height: 1.25;
      margin: 0 0 10px;
    }
    .meta {
      font-size: 13px;
      color: var(--muted);
      padding-bottom: 16px;
      margin-bottom: 22px;
      border-bottom: 2px solid var(--accent);
    }
    .toc {
      background: var(--code-bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 14px 18px;
      margin-bottom: 24px;
    }
    .toc-title {
      font-size: 12px;
      font-weight: 700;
      color: var(--accent);
      margin: 0 0 6px;
    }
    .toc ol {
      margin: 0;
      padding-left: 18px;
      font-size: 13px;
    }
    .toc li { margin: 3px 0; }
    .toc-l2 { margin-left: 12px; }
    .toc-l3 { margin-left: 24px; }
    .toc a { color: var(--text); text-decoration: none; }
    .toc a:hover { color: var(--accent); text-decoration: underline; }
    article h1 { font-size: 22px; margin: 24px 0 10px; }
    article h2 { font-size: 18px; margin: 22px 0 8px; padding-bottom: 4px; border-bottom: 1px solid var(--border); }
    article h3 { font-size: 15px; margin: 16px 0 6px; color: var(--muted); }
    article p { margin: 8px 0; font-size: 15px; }
    article ul, article ol { margin: 10px 0; padding-left: 22px; font-size: 15px; }
    article li { margin: 4px 0; }
    ul.checklist { list-style: none; padding-left: 6px; }
    .check-box { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 700; margin-right: 6px; color: var(--muted); }
    .check-box.done { color: #D0D0D0; }
    blockquote {
      margin: 14px 0;
      padding: 10px 16px;
      background: var(--code-bg);
      border: 1px solid var(--border);
      border-radius: 8px;
      font-style: italic;
      color: var(--muted);
    }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.9em;
      background: var(--code-bg);
      padding: 2px 5px;
      border-radius: 4px;
    }
    pre {
      background: var(--code-bg);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 14px 16px;
      overflow-x: auto;
      font-size: 13px;
    }
    pre code { background: transparent; padding: 0; }
    table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 14px; }
    th, td { border: 1px solid var(--border); padding: 8px 10px; text-align: left; }
    th { background: var(--code-bg); font-weight: 600; }
    hr { border: 0; border-top: 1px solid var(--border); margin: 20px 0; }
    .summary-section { margin-top: 28px; padding-top: 18px; border-top: 1px solid var(--border); }
    footer {
      margin-top: 32px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
      font-size: 12px;
      color: var(--muted);
    }
  </style>
</head>
<body>
  <main>
    <p class="kicker">SCARVEX EDU AI · Study Notes · ${escapeXml(exportedAt)}</p>
    <h1 class="doc-title">${escapeXml(title)}</h1>
    <div class="meta">
      Subject: ${escapeXml(subject)} · Folder: ${escapeXml(folder)} · Author: ${escapeXml(author)}${cleanTags.length > 0 ? ` · Tags: ${escapeXml(cleanTags.join(', '))}` : ''}
    </div>
    ${tocHtml}
    <article>
      ${bodyXhtml}
      ${summaryHtml}
    </article>
    <footer>Exported from SCARVEX EDU AI · ${escapeXml(subject)} · ${escapeXml(title)}</footer>
  </main>
</body>
</html>`;
}

export function exportNoteAsHtml(input: StructuredNoteExportInput): string {
  const html = buildStructuredNoteHtml(input);
  const filename = `${slugifyFilename(input.title || 'study-note')}.html`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  downloadBlobFile(blob, filename);
  return filename;
}

// ---------------------------------------------------------------------------
// Minimal Standards-Compliant ZIP (Store Method 0) & EPUB 3.3 Archive Builder
// ---------------------------------------------------------------------------

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

interface ZipEntryInput {
  name: string;
  content: string;
}

function buildStoredZip(entries: ZipEntryInput[]): Uint8Array {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = encoder.encode(entry.content);
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    // Local File Header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed (2.0)
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // compression method: 0 (STORE)
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // extra field length = 0 (required for EPUB mimetype)
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, dataBytes);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // signature
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // compression method: STORE
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // extra length
    cv.setUint16(32, 0, true); // comment length
    cv.setUint16(34, 0, true); // disk number
    cv.setUint16(36, 0, true); // internal attrs
    cv.setUint32(38, 0, true); // external attrs
    cv.setUint32(42, offset, true); // local header offset
    centralHeader.set(nameBytes, 46);

    centralChunks.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralChunks.reduce((sum, c) => sum + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // EOCD signature
  ev.setUint16(4, 0, true); // disk number
  ev.setUint16(6, 0, true); // central dir start disk
  ev.setUint16(8, entries.length, true); // entries on disk
  ev.setUint16(10, entries.length, true); // total entries
  ev.setUint32(12, centralSize, true); // central dir size
  ev.setUint32(16, offset, true); // central dir offset
  ev.setUint16(20, 0, true); // comment length

  const totalLength = offset + centralSize + eocd.length;
  const archive = new Uint8Array(totalLength);
  let cursor = 0;
  for (const chunk of localChunks) {
    archive.set(chunk, cursor);
    cursor += chunk.length;
  }
  for (const chunk of centralChunks) {
    archive.set(chunk, cursor);
    cursor += chunk.length;
  }
  archive.set(eocd, cursor);
  return archive;
}

/**
 * Generates and downloads a valid EPUB 3.3 e-book (.epub) for Apple Books, Kindle, Calibre, and e-readers.
 */
export function exportNoteAsEpub(input: StructuredNoteExportInput): string {
  const title = input.title.trim() || 'Untitled Study Note';
  const subject = input.subject.trim() || 'General';
  const folder = input.folder.trim() || 'Core Notes';
  const author = input.author?.trim() || 'SCARVEX Scholar';
  const cleanTags = input.tags.map((t) => t.trim()).filter(Boolean);
  const bookId = `urn:scarvex-note:${slugifyFilename(title)}-${Date.now()}`;
  const modifiedIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const exportedAt = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const { bodyXhtml, tocItems } = renderMarkdownToXhtml(input.content);
  const summarySection = input.aiSummary?.trim()
    ? `<section id="ai-summary"><h2>AI Executive Summary</h2>${renderMarkdownToXhtml(input.aiSummary).bodyXhtml}</section>`
    : '';

  const containerXml = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml" />
  </rootfiles>
</container>`;

  const stylesCss = `body {
  font-family: Georgia, "Times New Roman", serif;
  line-height: 1.65;
  color: #000000;
  margin: 1.2em;
}
.kicker { font-family: sans-serif; font-size: 0.78em; color: #303030; font-weight: bold; }
h1.book-title { font-size: 1.75em; margin: 0.35em 0 0.25em; line-height: 1.25; color: #000000; }
.meta { font-family: sans-serif; font-size: 0.85em; color: #303030; border-bottom: 1.5px solid #000000; padding-bottom: 0.75em; margin-bottom: 1.25em; }
h1 { font-size: 1.35em; margin-top: 1.3em; color: #000000; }
h2 { font-size: 1.15em; margin-top: 1.2em; border-bottom: 1px solid #D0D0D0; padding-bottom: 0.2em; color: #000000; }
h3 { font-size: 1em; margin-top: 1em; color: #303030; }
p { margin: 0.55em 0; }
ul, ol { margin: 0.6em 0; padding-left: 1.4em; }
ul.checklist { list-style-type: none; padding-left: 0.4em; }
.check-box { font-family: monospace; font-weight: bold; }
blockquote { margin: 0.8em 0; padding: 0.6em 0.9em; background: #FFFFFF; border: 1px solid #808080; font-style: italic; }
code { font-family: monospace; font-size: 0.9em; background: #D0D0D0; padding: 0.1em 0.25em; }
pre { background: #FFFFFF; border: 1px solid #808080; padding: 0.75em; overflow-x: auto; font-size: 0.85em; }
pre code { background: transparent; padding: 0; }
table { width: 100%; border-collapse: collapse; margin: 0.9em 0; font-size: 0.9em; }
th, td { border: 1px solid #808080; padding: 0.4em 0.55em; text-align: left; }
th { background: #D0D0D0; font-weight: bold; }
hr { border: 0; border-top: 1px solid #808080; margin: 1.2em 0; }
footer { margin-top: 2em; padding-top: 0.75em; border-top: 1px solid #D0D0D0; font-family: sans-serif; font-size: 0.78em; color: #808080; }`;

  const noteXhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en" lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeXml(title)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css" />
</head>
<body>
  <p class="kicker">SCARVEX EDU AI · Study Notes · ${escapeXml(exportedAt)}</p>
  <h1 class="book-title" id="top">${escapeXml(title)}</h1>
  <p class="meta">Subject: ${escapeXml(subject)} · Folder: ${escapeXml(folder)} · Author: ${escapeXml(author)}${cleanTags.length > 0 ? ` · Tags: ${escapeXml(cleanTags.join(', '))}` : ''}</p>
  ${bodyXhtml}
  ${summarySection}
  <footer>Exported from SCARVEX EDU AI · ${escapeXml(subject)} · ${escapeXml(title)}</footer>
</body>
</html>`;

  const navEntries = [
    `<li><a href="note.xhtml#top">${escapeXml(title)}</a></li>`,
    ...tocItems.map((h) => `<li><a href="note.xhtml#${h.id}">${escapeXml(h.text)}</a></li>`),
    ...(input.aiSummary?.trim()
      ? ['<li><a href="note.xhtml#ai-summary">AI Executive Summary</a></li>']
      : []),
  ].join('\n        ');

  const navXhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head>
  <meta charset="utf-8" />
  <title>Table of Contents</title>
  <link rel="stylesheet" type="text/css" href="styles.css" />
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Contents</h1>
    <ol>
      ${navEntries}
    </ol>
  </nav>
</body>
</html>`;

  const ncxPoints = [
    { id: 'nav-top', order: 1, label: title, src: 'note.xhtml#top' },
    ...tocItems.map((h, idx) => ({
      id: `nav-${idx + 2}`,
      order: idx + 2,
      label: h.text,
      src: `note.xhtml#${h.id}`,
    })),
  ];

  const tocNcx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${escapeXml(bookId)}" />
    <meta name="dtb:depth" content="1" />
    <meta name="dtb:totalPageCount" content="0" />
    <meta name="dtb:maxPageNumber" content="0" />
  </head>
  <docTitle><text>${escapeXml(title)}</text></docTitle>
  <navMap>
    ${ncxPoints
      .map(
        (pt) =>
          `<navPoint id="${pt.id}" playOrder="${pt.order}"><navLabel><text>${escapeXml(pt.label)}</text></navLabel><content src="${pt.src}" /></navPoint>`,
      )
      .join('\n    ')}
  </navMap>
</ncx>`;

  const contentOpf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${escapeXml(bookId)}</dc:identifier>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:creator>${escapeXml(author)}</dc:creator>
    <dc:language>en</dc:language>
    <dc:subject>${escapeXml(subject)}</dc:subject>
    <meta property="dcterms:modified">${modifiedIso}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav" />
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml" />
    <item id="css" href="styles.css" media-type="text/css" />
    <item id="note" href="note.xhtml" media-type="application/xhtml+xml" />
  </manifest>
  <spine toc="ncx">
    <itemref idref="note" />
  </spine>
</package>`;

  const zipBytes = buildStoredZip([
    // EPUB 3.3 OCF requires `mimetype` first, uncompressed, no extra fields
    { name: 'mimetype', content: 'application/epub+zip' },
    { name: 'META-INF/container.xml', content: containerXml },
    { name: 'OEBPS/content.opf', content: contentOpf },
    { name: 'OEBPS/nav.xhtml', content: navXhtml },
    { name: 'OEBPS/toc.ncx', content: tocNcx },
    { name: 'OEBPS/styles.css', content: stylesCss },
    { name: 'OEBPS/note.xhtml', content: noteXhtml },
  ]);

  const filename = `${slugifyFilename(title)}.epub`;
  const arrayBuffer = zipBytes.buffer.slice(
    zipBytes.byteOffset,
    zipBytes.byteOffset + zipBytes.byteLength,
  ) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], { type: 'application/epub+zip' });
  downloadBlobFile(blob, filename);
  return filename;
}

/**
 * Offline print-to-PDF fallback via hidden iframe (avoids window.open / popup blockers).
 */
export function printNoteViaHiddenIframe(input: StructuredNoteExportInput): void {
  const title = input.title.trim() || 'Untitled Study Note';
  const fontCss =
    input.fontStyle === 'serif'
      ? 'Georgia, "Times New Roman", serif'
      : input.fontStyle === 'mono'
        ? 'ui-monospace, SFMono-Regular, Menlo, monospace'
        : '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const pageRule = input.pageSize === 'LETTER' ? 'letter' : 'A4';
  const accentHex = '#000000';
  const includeMetadata = input.includeMetadata !== false;
  const includeFooter = input.includeFooter !== false;
  const includeToc = input.includeToc === true;

  const { bodyXhtml, tocItems } = renderMarkdownToXhtml(input.content);

  const tocHtml =
    includeToc && tocItems.length > 0
      ? `<div class="toc"><div class="toc-title">Contents</div>${tocItems
          .map(
            (h, idx) =>
              `<div class="toc-item" style="padding-left:${(h.level - 1) * 12}px">${idx + 1}. ${escapeXml(h.text)}</div>`,
          )
          .join('')}</div>`
      : '';

  const exportedAt = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const html = `<!doctype html><html><head><meta charset="utf-8" /><title>${escapeXml(title)}</title>
  <style>
    @page { size: ${pageRule}; margin: 18mm 16mm; }
    body { font-family: ${fontCss}; color: #000000; padding: 12px 16px; line-height: 1.6; }
    .kicker { font-size: 10.5px; color: ${accentHex}; font-weight: 700; letter-spacing: 0.06em; }
    h1.doc-title { font-size: 24px; margin: 8px 0 6px; color: #000000; }
    .meta { font-size: 11.5px; color: #303030; padding-bottom: 12px; border-bottom: 1.5px solid ${accentHex}; margin-bottom: 18px; }
    .divider { border-bottom: 1.5px solid ${accentHex}; margin: 10px 0 18px; }
    .toc { background: #FFFFFF; border: 1px solid #808080; border-radius: 6px; padding: 10px 14px; margin-bottom: 16px; }
    .toc-title { font-size: 11px; font-weight: 700; color: ${accentHex}; margin-bottom: 4px; }
    .toc-item { font-size: 11px; color: #303030; line-height: 1.5; }
    h1 { font-size: 18px; margin-top: 18px; color: #000000; }
    h2 { font-size: 15px; margin-top: 16px; border-bottom: 1px solid #D0D0D0; padding-bottom: 4px; color: #000000; }
    h3 { font-size: 13px; margin-top: 12px; color: #303030; }
    p { font-size: 12.5px; margin: 4px 0; }
    ul, ol { font-size: 12.5px; margin: 6px 0; padding-left: 20px; }
    ul.checklist { list-style: none; padding-left: 8px; }
    .check-box { font-family: monospace; font-weight: 700; }
    .check-box.done { color: #000000; }
    blockquote { background: #FFFFFF; border: 1px solid #808080; border-radius: 6px; padding: 8px 12px; font-style: italic; color: #303030; margin: 8px 0; font-size: 12px; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; background: #D0D0D0; padding: 1px 4px; border-radius: 3px; }
    pre { background: #FFFFFF; border: 1px solid #808080; border-radius: 6px; padding: 10px 12px; overflow-x: auto; font-size: 11px; }
    pre code { background: transparent; padding: 0; }
    table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 11.5px; }
    th, td { border: 1px solid #808080; padding: 6px 8px; text-align: left; }
    th { background: #D0D0D0; font-weight: 700; }
    hr { border: 0; border-top: 1px solid #808080; margin: 14px 0; }
    footer { margin-top: 28px; padding-top: 10px; border-top: 1px solid #D0D0D0; font-size: 10px; color: #808080; }
  </style></head><body>
    <div class="kicker">SCARVEX EDU AI · Study Notes · ${escapeXml(exportedAt)}</div>
    <h1 class="doc-title">${escapeXml(title)}</h1>
    ${
      includeMetadata
        ? `<div class="meta">Subject: ${escapeXml(input.subject || 'General')} · Folder: ${escapeXml(input.folder || 'Core Notes')}${input.author ? ` · Prepared by: ${escapeXml(input.author)}` : ''}${input.tags.length ? ` · Tags: ${escapeXml(input.tags.join(', '))}` : ''}</div>`
        : '<div class="divider"></div>'
    }
    ${tocHtml}
    ${bodyXhtml}
    ${input.aiSummary ? `<h2>AI Executive Summary</h2>${renderMarkdownToXhtml(input.aiSummary).bodyXhtml}` : ''}
    ${includeFooter ? `<footer>SCARVEX EDU AI · ${escapeXml(input.subject || 'General')} · ${escapeXml(title)}</footer>` : ''}
  </body></html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => document.body.removeChild(iframe), 1200);
    }, 150);
  }
}
