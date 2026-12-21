import type { Express, Request, Response } from 'express';
import PDFDocument from 'pdfkit';

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

function safeSlug(val: string, fallback: string): string {
  return (
    val
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || fallback
  );
}

function stripInlineMd(line: string): string {
  return line
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)');
}

type NoteFontStyle = 'sans' | 'serif' | 'mono';
type NoteAccentTheme = 'ink';

interface PdfAccentPalette {
  primary: string;
  heading2: string;
  tintBg: string;
}

function resolveAccentPalette(_theme?: unknown): PdfAccentPalette {
  return { primary: '#000000', heading2: '#141414', tintBg: '#FFFFFF' };
}

interface PdfFontSet {
  regular: string;
  bold: string;
  italic: string;
  code: string;
}

function resolveFontSet(style: unknown): PdfFontSet {
  if (style === 'serif') {
    return {
      regular: 'Times-Roman',
      bold: 'Times-Bold',
      italic: 'Times-Italic',
      code: 'Courier',
    };
  }
  if (style === 'mono') {
    return {
      regular: 'Courier',
      bold: 'Courier-Bold',
      italic: 'Courier-Oblique',
      code: 'Courier',
    };
  }
  return {
    regular: 'Helvetica',
    bold: 'Helvetica-Bold',
    italic: 'Helvetica-Oblique',
    code: 'Courier',
  };
}

function extractHeadings(markdown: string): { level: number; text: string }[] {
  const headings: { level: number; text: string }[] = [];
  let inCode = false;
  for (const raw of markdown.split('\n')) {
    const t = raw.trim();
    if (t.startsWith('```')) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    if (t.startsWith('### ')) {
      headings.push({ level: 3, text: stripInlineMd(t.slice(4)) });
    } else if (t.startsWith('## ')) {
      headings.push({ level: 2, text: stripInlineMd(t.slice(3)) });
    } else if (t.startsWith('# ')) {
      headings.push({ level: 1, text: stripInlineMd(t.slice(2)) });
    }
  }
  return headings.slice(0, 24);
}

/**
 * Renders structured Markdown-like text cleanly onto a pdfkit document
 * with clear typographic hierarchy, tables, checklists, spacing, callouts, lists, and code blocks.
 */
function renderMarkdownToPdf(
  doc: PDFKit.PDFDocument,
  markdown: string,
  left: number,
  width: number,
  fonts: PdfFontSet = resolveFontSet('sans'),
  palette: PdfAccentPalette = resolveAccentPalette('ink'),
) {
  const lines = markdown.split('\n');
  let inCodeBlock = false;
  let codeLines: string[] = [];
  let tableRows: string[][] = [];

  const ensureSpace = (needed: number) => {
    if (doc.y + needed > doc.page.height - 64) {
      doc.addPage();
    }
  };

  const flushTable = () => {
    if (tableRows.length === 0) return;
    // Filter out separator rows like | --- | --- |
    const cleanRows = tableRows.filter(
      (row) => !row.every((cell) => /^:?-{2,}:?$/.test(cell.trim())),
    );
    tableRows = [];
    if (cleanRows.length === 0) return;

    const colCount = Math.max(1, Math.min(6, Math.max(...cleanRows.map((r) => r.length))));
    const colWidth = width / colCount;
    const padX = 6;
    const padY = 5;

    cleanRows.forEach((row, rIdx) => {
      const isHeader = rIdx === 0;
      const cells = Array.from({ length: colCount }, (_, c) => stripInlineMd((row[c] || '').trim()));
      doc.font(isHeader ? fonts.bold : fonts.regular).fontSize(9.2);
      const rowHeight = Math.max(
        20,
        ...cells.map((c) => doc.heightOfString(c || ' ', { width: colWidth - padX * 2, lineGap: 1.5 }) + padY * 2),
      );
      ensureSpace(rowHeight + 4);
      const yStart = doc.y;

      doc
        .save()
        .rect(left, yStart, width, rowHeight)
        .fillColor(isHeader ? '#D0D0D0' : rIdx % 2 === 0 ? '#FFFFFF' : '#FFFFFF')
        .fill()
        .strokeColor('#808080')
        .lineWidth(0.5)
        .stroke()
        .restore();

      cells.forEach((cell, cIdx) => {
        const cellX = left + cIdx * colWidth;
        if (cIdx > 0) {
          doc
            .save()
            .moveTo(cellX, yStart)
            .lineTo(cellX, yStart + rowHeight)
            .strokeColor('#D0D0D0')
            .lineWidth(0.4)
            .stroke()
            .restore();
        }
        doc
          .font(isHeader ? fonts.bold : fonts.regular)
          .fontSize(9.2)
          .fillColor(isHeader ? '#000000' : '#303030')
          .text(cell, cellX + padX, yStart + padY, {
            width: colWidth - padX * 2,
            lineGap: 1.5,
          });
      });

      doc.y = yStart + rowHeight;
    });
    doc.moveDown(0.5);
  };

  const flushCodeBlock = () => {
    if (codeLines.length === 0) return;
    const blockText = codeLines.join('\n');
    doc.font(fonts.code).fontSize(9.2);
    const textHeight = doc.heightOfString(blockText, { width: width - 20, lineGap: 2 });
    const boxHeight = Math.min(textHeight + 16, doc.page.height - 140);
    ensureSpace(boxHeight + 10);
    const yStart = doc.y;
    doc
      .save()
      .roundedRect(left, yStart, width, textHeight + 16, 6)
      .fillColor('#D0D0D0')
      .fill()
      .strokeColor('#D0D0D0')
      .lineWidth(0.75)
      .stroke()
      .restore();
    doc
      .font(fonts.code)
      .fontSize(9.2)
      .fillColor('#141414')
      .text(blockText, left + 10, yStart + 8, { width: width - 20, lineGap: 2 });
    doc.y = yStart + textHeight + 24;
    codeLines = [];
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('```')) {
      flushTable();
      if (inCodeBlock) {
        flushCodeBlock();
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(rawLine);
      continue;
    }

    // Markdown pipe table row
    if (trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 2) {
      const cells = trimmed
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      tableRows.push(cells);
      continue;
    } else if (tableRows.length > 0) {
      flushTable();
    }

    if (!trimmed) {
      doc.moveDown(0.45);
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      ensureSpace(16);
      const y = doc.y + 4;
      doc
        .save()
        .moveTo(left, y)
        .lineTo(left + width, y)
        .strokeColor('#808080')
        .lineWidth(0.75)
        .stroke()
        .restore();
      doc.y = y + 10;
      continue;
    }

    // Heading 1
    if (trimmed.startsWith('# ')) {
      ensureSpace(34);
      doc.moveDown(0.35);
      doc
        .font(fonts.bold)
        .fontSize(16)
        .fillColor('#000000')
        .text(stripInlineMd(trimmed.slice(2)), left, doc.y, { width, lineGap: 3 });
      doc.moveDown(0.25);
      continue;
    }

    // Heading 2
    if (trimmed.startsWith('## ')) {
      ensureSpace(28);
      doc.moveDown(0.45);
      doc
        .font(fonts.bold)
        .fontSize(13)
        .fillColor(palette.heading2)
        .text(stripInlineMd(trimmed.slice(3)), left, doc.y, { width, lineGap: 2.5 });
      const ruleY = doc.y + 2;
      doc
        .save()
        .moveTo(left, ruleY)
        .lineTo(left + width, ruleY)
        .strokeColor('#D0D0D0')
        .lineWidth(0.6)
        .stroke()
        .restore();
      doc.y = ruleY + 6;
      continue;
    }

    // Heading 3
    if (trimmed.startsWith('### ')) {
      ensureSpace(22);
      doc.moveDown(0.3);
      doc
        .font(fonts.bold)
        .fontSize(11)
        .fillColor('#303030')
        .text(stripInlineMd(trimmed.slice(4)), left, doc.y, { width, lineGap: 2 });
      doc.moveDown(0.15);
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('> ')) {
      const quoteText = stripInlineMd(trimmed.slice(2));
      doc.font(fonts.italic).fontSize(10);
      const h = doc.heightOfString(quoteText, { width: width - 22, lineGap: 2.5 });
      ensureSpace(h + 14);
      const yStart = doc.y;
      doc
        .save()
        .roundedRect(left, yStart, width, h + 12, 4)
        .fillColor('#FFFFFF')
        .fill()
        .strokeColor('#808080')
        .lineWidth(0.6)
        .stroke()
        .restore();
      doc
        .font(fonts.italic)
        .fontSize(10)
        .fillColor('#303030')
        .text(quoteText, left + 12, yStart + 6, { width: width - 22, lineGap: 2.5 });
      doc.y = yStart + h + 18;
      continue;
    }

    // Checklist item (- [x] or - [ ])
    const checkMatch = trimmed.match(/^[-*]\s+\[([ xX])\]\s+(.+)$/);
    if (checkMatch) {
      const checked = checkMatch[1].toLowerCase() === 'x';
      const itemText = stripInlineMd(checkMatch[2]);
      ensureSpace(18);
      const yStart = doc.y;
      doc
        .font(fonts.bold)
        .fontSize(9.8)
        .fillColor(checked ? '#000000' : '#808080')
        .text(checked ? '[x]' : '[ ]', left + 2, yStart, { width: 20 });
      doc
        .font(fonts.regular)
        .fontSize(10.2)
        .fillColor('#141414')
        .text(itemText, left + 24, yStart, { width: width - 24, lineGap: 2.5 });
      doc.moveDown(0.2);
      continue;
    }

    // Unordered bullet list
    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      const itemText = stripInlineMd(bulletMatch[1]);
      ensureSpace(18);
      const yStart = doc.y;
      doc
        .font(fonts.bold)
        .fontSize(10)
        .fillColor(palette.primary)
        .text('•', left + 6, yStart, { width: 12 });
      doc
        .font(fonts.regular)
        .fontSize(10.2)
        .fillColor('#141414')
        .text(itemText, left + 20, yStart, { width: width - 20, lineGap: 2.5 });
      doc.moveDown(0.2);
      continue;
    }

    // Numbered list
    const numMatch = trimmed.match(/^(\d+[.)])\s+(.+)$/);
    if (numMatch) {
      const numLabel = numMatch[1];
      const itemText = stripInlineMd(numMatch[2]);
      ensureSpace(18);
      const yStart = doc.y;
      doc
        .font(fonts.bold)
        .fontSize(10)
        .fillColor(palette.primary)
        .text(numLabel, left + 2, yStart, { width: 22 });
      doc
        .font(fonts.regular)
        .fontSize(10.2)
        .fillColor('#141414')
        .text(itemText, left + 26, yStart, { width: width - 26, lineGap: 2.5 });
      doc.moveDown(0.2);
      continue;
    }

    // Regular paragraph
    ensureSpace(20);
    doc
      .font(fonts.regular)
      .fontSize(10.4)
      .fillColor('#141414')
      .text(stripInlineMd(trimmed), left, doc.y, { width, lineGap: 3.2 });
    doc.moveDown(0.32);
  }

  flushTable();
  if (inCodeBlock) {
    flushCodeBlock();
  }
}

function stampFooters(doc: PDFKit.PDFDocument, footerLeft: string) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const pageWidth = doc.page.width;
    const footerY = doc.page.height - 38;
    doc
      .save()
      .moveTo(48, footerY - 8)
      .lineTo(pageWidth - 48, footerY - 8)
      .strokeColor('#D0D0D0')
      .lineWidth(0.6)
      .stroke()
      .restore();
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#808080')
      .text(footerLeft, 48, footerY, { width: pageWidth - 160, lineBreak: false });
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#808080')
      .text(`Page ${i + 1} of ${range.count}`, pageWidth - 118, footerY, {
        width: 70,
        align: 'right',
        lineBreak: false,
      });
  }
}

export function registerPdfExportRoutes(app: Express): void {
  // 1. Cleanly Styled Study Note PDF Export (A4 or Letter, Sans/Serif/Mono, Tables & Optional TOC)
  app.post('/api/notes/export-pdf', (req: Request, res: Response) => {
    try {
      const rawTitle = cleanText(req.body?.title, 200);
      const title = rawTitle || 'Untitled Study Note';
      const subject = cleanText(req.body?.subject, 80) || 'General';
      const folder = cleanText(req.body?.folder, 80) || 'Core Notes';
      const author = cleanText(req.body?.author, 100) || 'SCARVEX Scholar';
      const content = cleanText(req.body?.content, 45000);
      const aiSummary = cleanText(req.body?.aiSummary, 8000);
      const fontStyle: NoteFontStyle =
        req.body?.fontStyle === 'serif' || req.body?.fontStyle === 'mono'
          ? req.body.fontStyle
          : 'sans';
      const accentTheme: NoteAccentTheme = 'ink';
      const palette = resolveAccentPalette(accentTheme);
      const pageSize: 'A4' | 'LETTER' = req.body?.pageSize === 'LETTER' ? 'LETTER' : 'A4';
      const includeMetadata = req.body?.includeMetadata !== false;
      const includeFooter = req.body?.includeFooter !== false;
      const includeToc = req.body?.includeToc === true;
      const fonts = resolveFontSet(fontStyle);

      const tagsRaw = Array.isArray(req.body?.tags) ? req.body.tags : [];
      const tags = tagsRaw
        .map((t: unknown) => cleanText(t, 40))
        .filter(Boolean)
        .slice(0, 10);

      if (!content && !rawTitle) {
        res.status(400).json({ error: 'Note title or content is required to generate PDF.' });
        return;
      }

      const fileName = `${safeSlug(title, 'study-note')}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);

      const doc = new PDFDocument({
        size: pageSize,
        margins: { top: 52, bottom: 56, left: 48, right: 48 },
        bufferPages: true,
        info: {
          Title: title,
          Author: author,
          Subject: `${subject} — ${folder}`,
          Creator: 'SCARVEX EDU AI',
        },
      });

      doc.pipe(res);

      const left = 48;
      const contentWidth = doc.page.width - 96;
      const exportedDate = new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });

      // Top Editorial Brand Header Band
      doc
        .font('Helvetica-Bold')
        .fontSize(9.2)
        .fillColor(palette.primary)
        .text('SCARVEX EDU AI', left, 44, { continued: true })
        .font('Helvetica')
        .fillColor('#808080')
        .text(`   ·   Study Notes   ·   ${exportedDate}`);

      // Document Title
      doc.moveDown(0.55);
      doc
        .font(fonts.bold)
        .fontSize(22)
        .fillColor('#000000')
        .text(title, left, doc.y, { width: contentWidth, lineGap: 3 });

      // Optional Clean Metadata Strip (Unboxed typographic separators)
      if (includeMetadata) {
        doc.moveDown(0.35);
        const metaParts = [`Subject: ${subject}`, `Folder: ${folder}`, `Prepared by: ${author}`];
        if (tags.length > 0) {
          metaParts.push(`Tags: ${tags.join(', ')}`);
        }
        doc
          .font(fonts.regular)
          .fontSize(9.5)
          .fillColor('#303030')
          .text(metaParts.join('   ·   '), left, doc.y, { width: contentWidth, lineGap: 2 });
      }

      // Crisp Accent Divider
      const divY = doc.y + 10;
      doc
        .save()
        .moveTo(left, divY)
        .lineTo(left + contentWidth, divY)
        .strokeColor(palette.primary)
        .lineWidth(1.4)
        .stroke()
        .restore();
      doc.y = divY + 14;

      // Optional Auto Table of Contents for structured notes with headings
      if (includeToc && content) {
        const headings = extractHeadings(content);
        if (headings.length > 0) {
          const tocY = doc.y;
          const tocLinesHeight = headings.length * 14 + 28;
          doc
            .save()
            .roundedRect(left, tocY, contentWidth, tocLinesHeight, 6)
            .fillColor(palette.tintBg)
            .fill()
            .strokeColor('#D0D0D0')
            .lineWidth(0.75)
            .stroke()
            .restore();
          doc
            .font(fonts.bold)
            .fontSize(9.5)
            .fillColor(palette.primary)
            .text('Contents', left + 12, tocY + 9, { width: contentWidth - 24 });
          let lineY = tocY + 24;
          headings.forEach((h, idx) => {
            const indent = (h.level - 1) * 12;
            doc
              .font(h.level === 1 ? fonts.bold : fonts.regular)
              .fontSize(9)
              .fillColor('#303030')
              .text(`${idx + 1}.  ${h.text}`, left + 12 + indent, lineY, {
                width: contentWidth - 24 - indent,
                lineBreak: false,
              });
            lineY += 14;
          });
          doc.y = tocY + tocLinesHeight + 14;
        }
      }

      // Body Markdown Content
      if (content) {
        renderMarkdownToPdf(doc, content, left, contentWidth, fonts, palette);
      } else {
        doc
          .font(fonts.italic)
          .fontSize(10.5)
          .fillColor('#808080')
          .text('No study content recorded in this note.', left, doc.y, { width: contentWidth });
      }

      // Optional AI Summary Appendix
      if (aiSummary) {
        if (doc.y > doc.page.height - 150) doc.addPage();
        doc.moveDown(0.8);
        const sumY = doc.y;
        doc
          .save()
          .moveTo(left, sumY)
          .lineTo(left + contentWidth, sumY)
          .strokeColor('#808080')
          .lineWidth(0.75)
          .stroke()
          .restore();
        doc.y = sumY + 12;
        doc
          .font(fonts.bold)
          .fontSize(12.5)
          .fillColor(palette.primary)
          .text('AI Executive Summary', left, doc.y, { width: contentWidth });
        doc.moveDown(0.35);
        renderMarkdownToPdf(doc, aiSummary, left, contentWidth, fonts, palette);
      }

      if (includeFooter) {
        stampFooters(doc, `SCARVEX EDU AI · ${subject} · ${title.slice(0, 50)}`);
      }
      doc.end();
    } catch (err) {
      console.error('[/api/notes/export-pdf]', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Unable to export study note PDF.' });
      }
    }
  });

  // 2. Paper Correction Student Evaluation Sheet A4 PDF Export
  app.post('/api/paper-correction/export-pdf', (req: Request, res: Response) => {
    try {
      const studentName = cleanText(req.body?.studentName, 120) || 'Student';
      const studentClass = cleanText(req.body?.studentClass, 80) || 'General';
      const subject = cleanText(req.body?.subject, 100) || 'General Exam';
      const chapters = cleanText(req.body?.chapters, 240);
      const result = req.body?.result ?? {};

      const totalAwarded = Number(result.totalAwarded) || 0;
      const maxMarks = Number(result.maxMarks) || 20;
      const passMarks = Number(result.passMarks ?? Math.ceil(maxMarks * 0.35));
      const passed = typeof result.passed === 'boolean' ? result.passed : totalAwarded >= passMarks;
      const pct = Math.round((totalAwarded / Math.max(1, maxMarks)) * 100);
      const grade = cleanText(result.grade, 24) || 'N/A';
      const overallFeedback = cleanText(result.overallFeedback, 4000);
      const items = Array.isArray(result.items) ? result.items.slice(0, 40) : [];
      const strengths = Array.isArray(result.studentStrengths) ? result.studentStrengths.slice(0, 8) : [];
      const skillGaps = Array.isArray(result.skillGaps) ? result.skillGaps.slice(0, 8) : [];
      const recommendations = Array.isArray(result.studyRecommendations)
        ? result.studyRecommendations.slice(0, 8)
        : [];

      const fileName = `${safeSlug(`${studentName}-${subject}-evaluation`, 'paper-evaluation')}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);

      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 48, bottom: 54, left: 46, right: 46 },
        bufferPages: true,
        info: {
          Title: `${studentName} — ${subject} Evaluation Report`,
          Author: 'SCARVEX EDU AI Paper Correction Engine',
          Subject: `${subject} (${studentClass})`,
        },
      });
      doc.pipe(res);

      const left = 46;
      const width = doc.page.width - 92;
      const dateStr = new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });

      const ensureSpace = (needed: number) => {
        if (doc.y + needed > doc.page.height - 64) doc.addPage();
      };

      // Header
      doc
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .fillColor('#000000')
        .text('SCARVEX EDU AI', left, 42, { continued: true })
        .font('Helvetica')
        .fillColor('#808080')
        .text(`   ·   Official Paper Evaluation Report   ·   ${dateStr}`);

      doc.moveDown(0.5);
      doc
        .font('Helvetica-Bold')
        .fontSize(20)
        .fillColor('#000000')
        .text(`${subject} — Student Evaluation Sheet`, left, doc.y, { width });

      doc.moveDown(0.3);
      const meta = [
        `Student: ${studentName}`,
        `Class: ${studentClass}`,
        chapters ? `Chapters: ${chapters}` : '',
        `Pass Marks: ${passMarks}/${maxMarks}`,
      ]
        .filter(Boolean)
        .join('   ·   ');
      doc.font('Helvetica').fontSize(9.5).fillColor('#303030').text(meta, left, doc.y, { width });

      // Score Summary Card
      doc.moveDown(0.6);
      const cardY = doc.y;
      doc
        .save()
        .roundedRect(left, cardY, width, 64, 8)
        .fillColor('#FFFFFF')
        .fill()
        .strokeColor('#808080')
        .lineWidth(0.8)
        .stroke()
        .restore();

      doc
        .font('Helvetica-Bold')
        .fontSize(22)
        .fillColor('#000000')
        .text(`${totalAwarded} / ${maxMarks}`, left + 16, cardY + 12, { width: 170 });
      doc
        .font('Helvetica')
        .fontSize(9.5)
        .fillColor('#303030')
        .text(`${pct}% Score  ·  Pass Mark: ${passMarks}`, left + 16, cardY + 40, { width: 190 });

      doc
        .font('Helvetica-Bold')
        .fontSize(13)
        .fillColor(passed ? '#141414' : '#303030')
        .text(passed ? 'STATUS: PASSED' : 'STATUS: NEEDS IMPROVEMENT', left + 220, cardY + 16, {
          width: 210,
        });
      doc
        .font('Helvetica')
        .fontSize(9.5)
        .fillColor('#303030')
        .text(`Evaluated Questions: ${items.length}`, left + 220, cardY + 38, { width: 210 });

      doc
        .font('Helvetica-Bold')
        .fontSize(22)
        .fillColor('#000000')
        .text(grade, left + width - 78, cardY + 18, { width: 64, align: 'right' });

      doc.y = cardY + 78;

      if (overallFeedback) {
        doc
          .font('Helvetica-Bold')
          .fontSize(11.5)
          .fillColor('#000000')
          .text('Overall Examiner Feedback', left, doc.y, { width });
        doc.moveDown(0.2);
        doc
          .font('Helvetica')
          .fontSize(10)
          .fillColor('#303030')
          .text(overallFeedback, left, doc.y, { width, lineGap: 2.5 });
        doc.moveDown(0.7);
      }

      // Per-question breakdown
      if (items.length > 0) {
        ensureSpace(40);
        doc
          .font('Helvetica-Bold')
          .fontSize(12)
          .fillColor('#000000')
          .text('Question-by-Question Analysis & Topic-Matched Marking', left, doc.y, { width });
        doc.moveDown(0.4);

        for (const item of items) {
          ensureSpace(115);
          const qLabel = cleanText(item.questionLabel, 40) || 'Question';
          const qTopic = cleanText(item.topic, 120);
          const qText = cleanText(item.questionText, 600);
          const qStudent = cleanText(item.studentAnswerExtract, 700);
          const qModel = cleanText(item.modelAnswer, 1000);
          const qMistake = cleanText(item.mistakeFound, 500);
          const qSteps = cleanText(item.correctionSteps, 600);
          const matchStatus = cleanText(item.topicMatchStatus, 40) || cleanText(item.status, 40);
          const awarded = Number(item.marksAwarded) || 0;
          const possible = Number(item.marksPossible) || 0;

          const startY = doc.y;
          doc
            .save()
            .moveTo(left, startY)
            .lineTo(left + width, startY)
            .strokeColor('#D0D0D0')
            .lineWidth(0.7)
            .stroke()
            .restore();
          doc.y = startY + 8;

          doc
            .font('Helvetica-Bold')
            .fontSize(10.5)
            .fillColor('#000000')
            .text(
              `${qLabel}${qTopic ? ` — ${qTopic}` : ''}   [${awarded}/${possible} Marks · ${matchStatus}]`,
              left,
              doc.y,
              { width },
            );
          doc.moveDown(0.2);

          if (qText) {
            doc
              .font('Helvetica-Bold')
              .fontSize(9.3)
              .fillColor('#303030')
              .text('Question: ', left, doc.y, { continued: true })
              .font('Helvetica')
              .fillColor('#141414')
              .text(qText, { width, lineGap: 2 });
            doc.moveDown(0.15);
          }

          if (qStudent) {
            doc
              .font('Helvetica-Bold')
              .fontSize(9.3)
              .fillColor('#303030')
              .text('Student Wrote: ', left, doc.y, { continued: true })
              .font('Helvetica')
              .fillColor('#303030')
              .text(qStudent, { width, lineGap: 2 });
            doc.moveDown(0.15);
          }

          if (qMistake) {
            doc
              .font('Helvetica-Bold')
              .fontSize(9.3)
              .fillColor('#303030')
              .text('Evaluation & Gap: ', left, doc.y, { continued: true })
              .font('Helvetica')
              .fillColor('#303030')
              .text(qMistake, { width, lineGap: 2 });
            doc.moveDown(0.15);
          }

          if (qSteps) {
            doc
              .font('Helvetica-Bold')
              .fontSize(9.3)
              .fillColor('#000000')
              .text('How to Improve: ', left, doc.y, { continued: true })
              .font('Helvetica')
              .fillColor('#303030')
              .text(qSteps, { width, lineGap: 2 });
            doc.moveDown(0.15);
          }

          if (qModel) {
            doc
              .font('Helvetica-Bold')
              .fontSize(9.3)
              .fillColor('#141414')
              .text('AI Topic Model Answer: ', left, doc.y, { continued: true })
              .font('Helvetica')
              .fillColor('#141414')
              .text(qModel, { width, lineGap: 2 });
          }

          doc.moveDown(0.55);
        }
      }

      // Strengths, Skill Gaps, and Recommendations
      const renderList = (heading: string, color: string, entries: unknown[]) => {
        const cleanEntries = entries.map((e) => cleanText(e, 400)).filter(Boolean);
        if (cleanEntries.length === 0) return;
        ensureSpace(50);
        doc.font('Helvetica-Bold').fontSize(11).fillColor(color).text(heading, left, doc.y, { width });
        doc.moveDown(0.2);
        for (const entry of cleanEntries) {
          ensureSpace(18);
          doc
            .font('Helvetica')
            .fontSize(9.8)
            .fillColor('#141414')
            .text(`•  ${entry}`, left + 8, doc.y, { width: width - 8, lineGap: 2 });
          doc.moveDown(0.15);
        }
        doc.moveDown(0.45);
      };

      renderList(`Key Strengths for ${studentName}`, '#141414', strengths);
      renderList('Chapters & Skills to Strengthen', '#303030', skillGaps);
      renderList('Actionable Study Improvement Plan', '#000000', recommendations);

      stampFooters(doc, `SCARVEX EDU AI · ${studentName} (${studentClass}) · ${subject}`);
      doc.end();
    } catch (err) {
      console.error('[/api/paper-correction/export-pdf]', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Unable to export evaluation PDF.' });
      }
    }
  });

  // 3. Full Study Collections & Notes Formatted PDF Archive Export
  app.post('/api/export/study-archive/pdf', (req: Request, res: Response) => {
    try {
      const archiveTitle = cleanText(req.body?.archiveTitle, 160) || 'SCARVEX Study Collection Archive';
      const author = cleanText(req.body?.author, 100) || 'SCARVEX Scholar';
      const roleLabel = req.body?.role === 'teacher' ? 'Teacher' : 'Student';
      const folderFilter = cleanText(req.body?.folderFilter, 80) || 'All Folders';
      const subjectFilter = cleanText(req.body?.subjectFilter, 80) || 'All Subjects';
      const flashcardLayout: 'cards' | 'compact' =
        req.body?.flashcardLayout === 'compact' ? 'compact' : 'cards';
      const fontStyle: NoteFontStyle =
        req.body?.fontStyle === 'serif' || req.body?.fontStyle === 'mono'
          ? req.body.fontStyle
          : 'sans';
      const pageSize: 'A4' | 'LETTER' = req.body?.pageSize === 'LETTER' ? 'LETTER' : 'A4';
      const includeToc = req.body?.includeToc !== false;
      const fonts = resolveFontSet(fontStyle);
      const palette = resolveAccentPalette('ink');

      const rawNotes = Array.isArray(req.body?.notes) ? req.body.notes.slice(0, 80) : [];
      const rawDecks = Array.isArray(req.body?.decks) ? req.body.decks.slice(0, 40) : [];
      const rawQuizzes = Array.isArray(req.body?.quizzes) ? req.body.quizzes.slice(0, 60) : [];
      const rawPdfs = Array.isArray(req.body?.pdfs) ? req.body.pdfs.slice(0, 40) : [];
      const rawEvents = Array.isArray(req.body?.events) ? req.body.events.slice(0, 80) : [];
      const rawHomework = Array.isArray(req.body?.homeworkTasks)
        ? req.body.homeworkTasks.slice(0, 80)
        : [];

      const totalItems =
        rawNotes.length +
        rawDecks.length +
        rawQuizzes.length +
        rawPdfs.length +
        rawEvents.length +
        rawHomework.length;

      if (totalItems === 0) {
        res.status(400).json({ error: 'Select at least one non-empty study collection to export.' });
        return;
      }

      const dateStamp = new Date().toISOString().slice(0, 10);
      const fileName = `${safeSlug(archiveTitle, 'scarvex-study-archive')}-${dateStamp}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);

      const doc = new PDFDocument({
        size: pageSize,
        margins: { top: 52, bottom: 56, left: 48, right: 48 },
        bufferPages: true,
        info: {
          Title: archiveTitle,
          Author: author,
          Subject: `SCARVEX EDU AI Study Collections & Notes (${folderFilter})`,
          Creator: 'SCARVEX EDU AI',
        },
      });
      doc.pipe(res);

      const left = 48;
      const contentWidth = doc.page.width - 96;
      const exportedDate = new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });

      const ensureSpace = (needed: number) => {
        if (doc.y + needed > doc.page.height - 68) {
          doc.addPage();
        }
      };

      const drawSectionBanner = (sectionNumber: string, titleText: string, subtitleText: string) => {
        ensureSpace(58);
        doc.moveDown(0.5);
        const yTop = doc.y;
        doc
          .save()
          .moveTo(left, yTop)
          .lineTo(left + contentWidth, yTop)
          .strokeColor('#000000')
          .lineWidth(1.4)
          .stroke()
          .restore();
        doc.y = yTop + 8;
        doc
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .fillColor('#808080')
          .text(`SECTION ${sectionNumber}`, left, doc.y, { width: contentWidth });
        doc
          .font(fonts.bold)
          .fontSize(15)
          .fillColor('#000000')
          .text(titleText, left, doc.y + 1, { width: contentWidth });
        if (subtitleText) {
          doc
            .font(fonts.regular)
            .fontSize(9)
            .fillColor('#303030')
            .text(subtitleText, left, doc.y + 2, { width: contentWidth });
        }
        doc.moveDown(0.5);
      };

      // Editorial Cover Header
      doc
        .font('Helvetica-Bold')
        .fontSize(9.2)
        .fillColor('#000000')
        .text('SCARVEX EDU AI', left, 44, { continued: true })
        .font('Helvetica')
        .fillColor('#808080')
        .text(`   ·   Study Collections & Notes Archive   ·   ${exportedDate}`);

      doc.moveDown(0.55);
      doc
        .font(fonts.bold)
        .fontSize(22)
        .fillColor('#000000')
        .text(archiveTitle, left, doc.y, { width: contentWidth, lineGap: 3 });

      doc.moveDown(0.35);
      doc
        .font(fonts.regular)
        .fontSize(9.5)
        .fillColor('#303030')
        .text(
          `Prepared for: ${author} (${roleLabel})   ·   Folder: ${folderFilter}   ·   Subject: ${subjectFilter}   ·   ${pageSize}`,
          left,
          doc.y,
          { width: contentWidth },
        );

      // Monochrome Summary Metric Grid
      doc.moveDown(0.7);
      const boxY = doc.y;
      const boxH = 54;
      doc
        .save()
        .roundedRect(left, boxY, contentWidth, boxH, 6)
        .fillColor('#FFFFFF')
        .fill()
        .strokeColor('#303030')
        .lineWidth(0.9)
        .stroke()
        .restore();

      const totalCards = rawDecks.reduce((acc: number, d: Record<string, unknown>) => {
        const cards = Array.isArray(d?.cards) ? d.cards.length : 0;
        return acc + cards;
      }, 0);

      const summaryStats = [
        { label: 'STUDY NOTES', val: String(rawNotes.length) },
        { label: 'FLASHCARD DECKS', val: `${rawDecks.length} (${totalCards}c)` },
        { label: 'QUIZZES', val: String(rawQuizzes.length) },
        { label: 'PDF SOURCES', val: String(rawPdfs.length) },
        { label: 'PLANNER & HW', val: String(rawEvents.length + rawHomework.length) },
      ];
      const cellW = contentWidth / summaryStats.length;
      summaryStats.forEach((st, i) => {
        const cx = left + i * cellW;
        if (i > 0) {
          doc
            .save()
            .moveTo(cx, boxY + 8)
            .lineTo(cx, boxY + boxH - 8)
            .strokeColor('#D0D0D0')
            .lineWidth(0.6)
            .stroke()
            .restore();
        }
        doc
          .font('Helvetica-Bold')
          .fontSize(7.4)
          .fillColor('#808080')
          .text(st.label, cx + 8, boxY + 11, { width: cellW - 14, lineBreak: false });
        doc
          .font(fonts.bold)
          .fontSize(13)
          .fillColor('#000000')
          .text(st.val, cx + 8, boxY + 25, { width: cellW - 14, lineBreak: false });
      });
      doc.y = boxY + boxH + 14;

      // Optional Table of Contents
      if (includeToc) {
        const tocEntries: string[] = [];
        let secIdx = 1;
        if (rawNotes.length > 0) {
          tocEntries.push(`${secIdx++}. Study Notes (${rawNotes.length} notes)`);
        }
        if (rawDecks.length > 0) {
          tocEntries.push(`${secIdx++}. Flashcard Decks & Active Recall Cards (${rawDecks.length} decks)`);
        }
        if (rawQuizzes.length > 0) {
          tocEntries.push(`${secIdx++}. Quiz History & Assessment Results (${rawQuizzes.length} quizzes)`);
        }
        if (rawPdfs.length > 0) {
          tocEntries.push(`${secIdx++}. PDF Library Summaries (${rawPdfs.length} documents)`);
        }
        if (rawEvents.length > 0 || rawHomework.length > 0) {
          tocEntries.push(
            `${secIdx++}. Study Planner & Homework Checklist (${rawEvents.length} events · ${rawHomework.length} tasks)`,
          );
        }

        if (tocEntries.length > 0) {
          const tocH = tocEntries.length * 15 + 28;
          ensureSpace(tocH + 10);
          const ty = doc.y;
          doc
            .save()
            .roundedRect(left, ty, contentWidth, tocH, 6)
            .fillColor('#FFFFFF')
            .fill()
            .strokeColor('#D0D0D0')
            .lineWidth(0.75)
            .stroke()
            .restore();
          doc
            .font(fonts.bold)
            .fontSize(9.5)
            .fillColor('#000000')
            .text('Archive Contents', left + 12, ty + 9, { width: contentWidth - 24 });
          let ly = ty + 24;
          tocEntries.forEach((line) => {
            doc
              .font(fonts.regular)
              .fontSize(9.2)
              .fillColor('#303030')
              .text(line, left + 12, ly, { width: contentWidth - 24, lineBreak: false });
            ly += 15;
          });
          doc.y = ty + tocH + 12;
        }
      }

      let sectionNum = 1;

      // SECTION: STUDY NOTES
      if (rawNotes.length > 0) {
        drawSectionBanner(
          String(sectionNum++).padStart(2, '0'),
          'Study Notes Collection',
          `${rawNotes.length} formatted study note${rawNotes.length === 1 ? '' : 's'}`,
        );

        rawNotes.forEach((note: Record<string, unknown>, idx: number) => {
          if (idx > 0) {
            ensureSpace(70);
            const sepY = doc.y + 4;
            doc
              .save()
              .moveTo(left, sepY)
              .lineTo(left + contentWidth, sepY)
              .strokeColor('#D0D0D0')
              .lineWidth(0.7)
              .stroke()
              .restore();
            doc.y = sepY + 12;
          }
          const nTitle = cleanText(note?.title, 180) || `Study Note ${idx + 1}`;
          const nSubject = cleanText(note?.subject, 80) || 'General';
          const nFolder = cleanText(note?.folder, 80) || 'Core Notes';
          const nTags = Array.isArray(note?.tags)
            ? note.tags
                .map((t: unknown) => cleanText(t, 32))
                .filter(Boolean)
                .slice(0, 8)
            : [];
          const nContent = cleanText(note?.content, 18000);

          doc
            .font(fonts.bold)
            .fontSize(13.5)
            .fillColor('#000000')
            .text(`${idx + 1}. ${nTitle}`, left, doc.y, { width: contentWidth });
          const metaLine = [
            `Subject: ${nSubject}`,
            `Folder: ${nFolder}`,
            nTags.length ? `Tags: ${nTags.join(', ')}` : '',
          ]
            .filter(Boolean)
            .join('   ·   ');
          doc
            .font(fonts.regular)
            .fontSize(8.8)
            .fillColor('#808080')
            .text(metaLine, left, doc.y + 2, { width: contentWidth });
          doc.moveDown(0.45);

          if (nContent) {
            renderMarkdownToPdf(doc, nContent, left, contentWidth, fonts, palette);
          } else {
            doc
              .font(fonts.italic)
              .fontSize(9.5)
              .fillColor('#808080')
              .text('(Empty note)', left, doc.y, { width: contentWidth });
          }
          doc.moveDown(0.5);
        });
      }

      // SECTION: FLASHCARD DECKS & CARDS
      if (rawDecks.length > 0) {
        drawSectionBanner(
          String(sectionNum++).padStart(2, '0'),
          'Flashcard Decks & Active Recall Cards',
          `${rawDecks.length} deck${rawDecks.length === 1 ? '' : 's'} · ${totalCards} total cards`,
        );

        rawDecks.forEach((deck: Record<string, unknown>, dIdx: number) => {
          ensureSpace(64);
          const dTitle = cleanText(deck?.title, 160) || `Deck ${dIdx + 1}`;
          const dSubject = cleanText(deck?.subject, 80) || 'General';
          const dDifficulty = cleanText(deck?.difficulty, 32);
          const dDesc = cleanText(deck?.description, 300);
          const dTags = Array.isArray(deck?.tags)
            ? deck.tags
                .map((t: unknown) => cleanText(t, 32))
                .filter(Boolean)
                .slice(0, 8)
            : [];
          const cards = Array.isArray(deck?.cards) ? deck.cards.slice(0, 80) : [];

          doc
            .font(fonts.bold)
            .fontSize(12)
            .fillColor('#000000')
            .text(`${dIdx + 1}. ${dTitle}`, left, doc.y, {
              width: contentWidth,
            });
          const deckMeta = [
            `Subject: ${dSubject}`,
            dDifficulty ? `Level: ${dDifficulty}` : '',
            `${cards.length} card${cards.length === 1 ? '' : 's'}`,
            dTags.length ? `Tags: ${dTags.map((t) => `#${t}`).join(' ')}` : '',
          ]
            .filter(Boolean)
            .join('   ·   ');
          doc
            .font(fonts.regular)
            .fontSize(8.6)
            .fillColor('#808080')
            .text(deckMeta, left, doc.y + 1, { width: contentWidth });
          if (dDesc) {
            doc
              .font(fonts.regular)
              .fontSize(9)
              .fillColor('#303030')
              .text(dDesc, left, doc.y + 2, { width: contentWidth });
          }
          doc.moveDown(0.35);

          if (cards.length === 0) {
            doc
              .font(fonts.italic)
              .fontSize(9)
              .fillColor('#808080')
              .text('No cards stored in this deck yet.', left + 8, doc.y, { width: contentWidth - 8 });
            doc.moveDown(0.4);
          } else {
            cards.forEach((c: Record<string, unknown>, cIdx: number) => {
              const front = cleanText(c?.front, 600);
              const back = cleanText(c?.back, 900);
              const hint = cleanText(c?.hint, 300);

              if (flashcardLayout === 'cards') {
                const padX = 10;
                const innerW = contentWidth - padX * 2;
                const qText = `Q${cIdx + 1}: ${front || '—'}`;
                const aText = `Answer: ${back || '—'}`;
                const hText = hint ? `Hint: ${hint}` : '';
                const qH = doc.font(fonts.bold).fontSize(9.4).heightOfString(qText, {
                  width: innerW,
                  lineGap: 1.6,
                });
                const aH = doc.font(fonts.regular).fontSize(9.1).heightOfString(aText, {
                  width: innerW,
                  lineGap: 1.6,
                });
                const hH = hText
                  ? doc.font(fonts.italic).fontSize(8.4).heightOfString(hText, {
                      width: innerW,
                      lineGap: 1.4,
                    }) + 3
                  : 0;
                const cardH = Math.min(240, qH + aH + hH + 22);
                ensureSpace(cardH + 8);
                const boxTop = doc.y;
                doc
                  .save()
                  .roundedRect(left, boxTop, contentWidth, cardH, 5)
                  .fillColor('#FFFFFF')
                  .fill()
                  .strokeColor('#303030')
                  .lineWidth(0.75)
                  .stroke()
                  .restore();

                let curY = boxTop + 8;
                doc
                  .font(fonts.bold)
                  .fontSize(9.4)
                  .fillColor('#000000')
                  .text(qText, left + padX, curY, { width: innerW, lineGap: 1.6 });
                curY = doc.y + 4;
                doc
                  .save()
                  .moveTo(left + padX, curY - 2)
                  .lineTo(left + contentWidth - padX, curY - 2)
                  .strokeColor('#D0D0D0')
                  .lineWidth(0.5)
                  .stroke()
                  .restore();
                doc
                  .font(fonts.regular)
                  .fontSize(9.1)
                  .fillColor('#303030')
                  .text(aText, left + padX, curY + 2, { width: innerW, lineGap: 1.6 });
                if (hText) {
                  doc
                    .font(fonts.italic)
                    .fontSize(8.4)
                    .fillColor('#808080')
                    .text(hText, left + padX, doc.y + 2, { width: innerW, lineGap: 1.4 });
                }
                doc.y = Math.max(doc.y + 6, boxTop + cardH + 6);
              } else {
                ensureSpace(46);
                const cardTopY = doc.y;
                doc
                  .font(fonts.bold)
                  .fontSize(9.5)
                  .fillColor('#000000')
                  .text(`Q${cIdx + 1}: `, left + 10, cardTopY, { continued: true })
                  .font(fonts.regular)
                  .fillColor('#141414')
                  .text(front || '—', { width: contentWidth - 16, lineGap: 1.8 });
                doc
                  .font(fonts.bold)
                  .fontSize(9.2)
                  .fillColor('#303030')
                  .text('Ans: ', left + 16, doc.y + 1, { continued: true })
                  .font(fonts.regular)
                  .fillColor('#303030')
                  .text(back || '—', { width: contentWidth - 22, lineGap: 1.8 });
                if (hint) {
                  doc
                    .font(fonts.italic)
                    .fontSize(8.5)
                    .fillColor('#808080')
                    .text(`Hint: ${hint}`, left + 16, doc.y + 1, { width: contentWidth - 22 });
                }
                const cardBottomY = doc.y + 2;
                doc
                  .save()
                  .moveTo(left + 3, cardTopY + 1)
                  .lineTo(left + 3, cardBottomY)
                  .strokeColor('#808080')
                  .lineWidth(1.2)
                  .stroke()
                  .restore();
                doc.y = cardBottomY + 5;
              }
            });
          }
          doc.moveDown(0.45);
        });
      }

      // SECTION: QUIZ HISTORY
      if (rawQuizzes.length > 0) {
        drawSectionBanner(
          String(sectionNum++).padStart(2, '0'),
          'Quiz History & Assessment Summary',
          `${rawQuizzes.length} recorded quiz attempt${rawQuizzes.length === 1 ? '' : 's'}`,
        );

        rawQuizzes.forEach((qz: Record<string, unknown>, qIdx: number) => {
          ensureSpace(34);
          const qTitle = cleanText(qz?.title, 160) || `Quiz ${qIdx + 1}`;
          const diff = cleanText(qz?.difficulty, 40) || 'Standard';
          const score = Number(qz?.score) || 0;
          const total = Math.max(1, Number(qz?.totalQuestions) || 1);
          const pct = Math.round((score / total) * 100);
          const completed = qz?.completed === true ? 'Completed' : 'In Progress';

          doc
            .font(fonts.bold)
            .fontSize(10.2)
            .fillColor('#000000')
            .text(`${qIdx + 1}. ${qTitle}`, left, doc.y, { width: contentWidth });
          doc
            .font(fonts.regular)
            .fontSize(9)
            .fillColor('#303030')
            .text(
              `Score: ${score}/${total} (${pct}%)   ·   Difficulty: ${diff}   ·   Status: ${completed}`,
              left + 12,
              doc.y + 1,
              { width: contentWidth - 12 },
            );
          doc.moveDown(0.35);
        });
      }

      // SECTION: PDF LIBRARY SUMMARIES & STUDY PACKS
      if (rawPdfs.length > 0) {
        drawSectionBanner(
          String(sectionNum++).padStart(2, '0'),
          'Document Summaries & Study Guides',
          `${rawPdfs.length} document${rawPdfs.length === 1 ? '' : 's'}`,
        );

        rawPdfs.forEach((pdf: Record<string, unknown>, pIdx: number) => {
          ensureSpace(54);
          const pTitle = cleanText(pdf?.title, 180) || `PDF Document ${pIdx + 1}`;
          const fileNamePdf = cleanText(pdf?.fileName, 140);
          const pages = Number(pdf?.pageCount) || 0;
          const summary = cleanText(pdf?.summary, 2400);
          const chapterSummaries = Array.isArray(pdf?.chapterSummaries)
            ? pdf.chapterSummaries.slice(0, 12)
            : [];
          const revisionNotes = Array.isArray(pdf?.revisionNotes)
            ? pdf.revisionNotes
                .map((r: unknown) => cleanText(r, 320))
                .filter(Boolean)
                .slice(0, 16)
            : [];
          const definitions = Array.isArray(pdf?.definitions) ? pdf.definitions.slice(0, 16) : [];
          const formulas = Array.isArray(pdf?.formulas) ? pdf.formulas.slice(0, 12) : [];

          doc
            .font(fonts.bold)
            .fontSize(11.5)
            .fillColor('#000000')
            .text(`${pIdx + 1}. ${pTitle} (${pages} pages)`, left, doc.y, { width: contentWidth });
          if (fileNamePdf) {
            doc
              .font(fonts.regular)
              .fontSize(8.5)
              .fillColor('#808080')
              .text(`Source File: ${fileNamePdf}`, left + 8, doc.y + 1, { width: contentWidth - 8 });
          }
          if (summary) {
            doc.moveDown(0.2);
            doc
              .font(fonts.regular)
              .fontSize(9.5)
              .fillColor('#141414')
              .text(summary, left + 8, doc.y, { width: contentWidth - 8, lineGap: 2 });
          }

          if (chapterSummaries.length > 0) {
            ensureSpace(32);
            doc.moveDown(0.25);
            doc
              .font(fonts.bold)
              .fontSize(9.2)
              .fillColor('#000000')
              .text('Chapter Breakdown', left + 8, doc.y, { width: contentWidth - 8 });
            chapterSummaries.forEach((ch: Record<string, unknown>) => {
              ensureSpace(26);
              const cTitle = cleanText(ch?.title, 120) || 'Chapter';
              const cRange = cleanText(ch?.pageRange, 32);
              const cSum = cleanText(ch?.summary, 500);
              doc
                .font(fonts.bold)
                .fontSize(8.8)
                .fillColor('#141414')
                .text(`• ${cTitle}${cRange ? ` (${cRange})` : ''}: `, left + 12, doc.y + 1, {
                  continued: true,
                })
                .font(fonts.regular)
                .fillColor('#303030')
                .text(cSum || '—', { width: contentWidth - 16, lineGap: 1.6 });
            });
          }

          if (revisionNotes.length > 0) {
            ensureSpace(28);
            doc.moveDown(0.25);
            doc
              .font(fonts.bold)
              .fontSize(9.2)
              .fillColor('#000000')
              .text('Key Revision Points', left + 8, doc.y, { width: contentWidth - 8 });
            revisionNotes.forEach((pt) => {
              ensureSpace(18);
              doc
                .font(fonts.regular)
                .fontSize(8.9)
                .fillColor('#303030')
                .text(`- ${pt}`, left + 14, doc.y + 1, { width: contentWidth - 18, lineGap: 1.6 });
            });
          }

          if (definitions.length > 0) {
            ensureSpace(28);
            doc.moveDown(0.25);
            doc
              .font(fonts.bold)
              .fontSize(9.2)
              .fillColor('#000000')
              .text('Key Definitions', left + 8, doc.y, { width: contentWidth - 8 });
            definitions.forEach((def: Record<string, unknown>) => {
              ensureSpace(22);
              const term = cleanText(def?.term, 90);
              const body = cleanText(def?.definition, 340);
              if (!term && !body) return;
              doc
                .font(fonts.bold)
                .fontSize(8.8)
                .fillColor('#000000')
                .text(`${term || 'Term'}: `, left + 12, doc.y + 1, { continued: true })
                .font(fonts.regular)
                .fillColor('#303030')
                .text(body || '—', { width: contentWidth - 16, lineGap: 1.5 });
            });
          }

          if (formulas.length > 0) {
            ensureSpace(28);
            doc.moveDown(0.25);
            doc
              .font(fonts.bold)
              .fontSize(9.2)
              .fillColor('#000000')
              .text('Key Formulas', left + 8, doc.y, { width: contentWidth - 8 });
            formulas.forEach((fm: Record<string, unknown>) => {
              ensureSpace(22);
              const fName = cleanText(fm?.name, 90);
              const fExpr = cleanText(fm?.expression, 160);
              const fUse = cleanText(fm?.usage, 220);
              doc
                .font('Courier-Bold')
                .fontSize(8.6)
                .fillColor('#000000')
                .text(`${fName ? `${fName}: ` : ''}${fExpr}`, left + 12, doc.y + 1, {
                  width: contentWidth - 16,
                });
              if (fUse) {
                doc
                  .font(fonts.regular)
                  .fontSize(8.4)
                  .fillColor('#808080')
                  .text(fUse, left + 16, doc.y, { width: contentWidth - 20 });
              }
            });
          }

          const pdfAnnotations = Array.isArray(pdf?.annotations) ? pdf.annotations.slice(0, 24) : [];
          if (pdfAnnotations.length > 0) {
            ensureSpace(28);
            doc.moveDown(0.25);
            doc
              .font(fonts.bold)
              .fontSize(9.2)
              .fillColor('#000000')
              .text(`Highlights & Study Annotations (${pdfAnnotations.length})`, left + 8, doc.y, {
                width: contentWidth - 8,
              });
            pdfAnnotations.forEach((ann: Record<string, unknown>) => {
              ensureSpace(24);
              const pg = Number(ann?.page) || 1;
              const quote = cleanText(ann?.highlightedText, 320);
              const noteTxt = cleanText(ann?.note, 280);
              if (quote) {
                doc
                  .font(fonts.italic)
                  .fontSize(8.6)
                  .fillColor('#141414')
                  .text(`[p.${pg}] "${quote}"`, left + 12, doc.y + 1, {
                    width: contentWidth - 16,
                    lineGap: 1.5,
                  });
              }
              if (noteTxt) {
                doc
                  .font(fonts.regular)
                  .fontSize(8.4)
                  .fillColor('#303030')
                  .text(`Note: ${noteTxt}`, left + 16, doc.y, {
                    width: contentWidth - 20,
                    lineGap: 1.4,
                  });
              }
            });
          }

          doc.moveDown(0.55);
        });
      }

      // SECTION: PLANNER & HOMEWORK
      if (rawEvents.length > 0 || rawHomework.length > 0) {
        drawSectionBanner(
          String(sectionNum++).padStart(2, '0'),
          'Study Planner & Homework Checklist',
          `${rawEvents.length} scheduled sessions · ${rawHomework.length} homework items`,
        );

        if (rawEvents.length > 0) {
          doc
            .font(fonts.bold)
            .fontSize(10.5)
            .fillColor('#000000')
            .text('Scheduled Study Blocks', left, doc.y, { width: contentWidth });
          doc.moveDown(0.25);
          rawEvents.forEach((ev: Record<string, unknown>) => {
            ensureSpace(20);
            const evTitle = cleanText(ev?.title, 140) || 'Study Block';
            const evSubj = cleanText(ev?.subject, 60) || 'General';
            const evDate = cleanText(ev?.date, 24);
            const evTime = cleanText(ev?.startTime, 16);
            const evDur = Number(ev?.durationMin) || 30;
            const mark = ev?.completed === true ? '[x]' : '[ ]';
            doc
              .font(fonts.regular)
              .fontSize(9.5)
              .fillColor('#141414')
              .text(
                `${mark}  ${evDate} ${evTime} (${evDur}m)  —  ${evTitle}  [${evSubj}]`,
                left + 6,
                doc.y,
                { width: contentWidth - 6, lineGap: 1.8 },
              );
            doc.moveDown(0.18);
          });
          doc.moveDown(0.4);
        }

        if (rawHomework.length > 0) {
          ensureSpace(32);
          doc
            .font(fonts.bold)
            .fontSize(10.5)
            .fillColor('#000000')
            .text('Homework Tasks', left, doc.y, { width: contentWidth });
          doc.moveDown(0.25);
          rawHomework.forEach((hw: Record<string, unknown>) => {
            ensureSpace(20);
            const hwTitle = cleanText(hw?.title, 160) || 'Task';
            const hwSubj = cleanText(hw?.subject, 60) || 'General';
            const hwDue = cleanText(hw?.dueDate, 24);
            const mark = hw?.done === true ? '[x]' : '[ ]';
            doc
              .font(fonts.regular)
              .fontSize(9.5)
              .fillColor('#141414')
              .text(`${mark}  ${hwTitle}  (${hwSubj} · Due ${hwDue})`, left + 6, doc.y, {
                width: contentWidth - 6,
                lineGap: 1.8,
              });
            doc.moveDown(0.18);
          });
        }
      }

      stampFooters(doc, `SCARVEX EDU AI · ${archiveTitle.slice(0, 46)} · ${author}`);
      doc.end();
    } catch (err) {
      console.error('[/api/export/study-archive/pdf]', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Unable to export study collection PDF archive.' });
      }
    }
  });
}
