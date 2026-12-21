import { HighlightColor, PdfAnnotation, PdfDocument } from '../types/study';

export const HIGHLIGHT_META: Record<
  HighlightColor,
  {
    label: string;
    shortLabel: string;
    swatchClass: string;
    markClass: string;
    borderClass: string;
    badgeClass: string;
  }
> = {
  purple: {
    label: 'Key Concept',
    shortLabel: 'Concept',
    swatchClass: 'bg-[#FFFFFF]',
    markClass: 'bg-[#1C1C1C] text-[#FFFFFF] rounded px-0.5 border-b-2 border-[#FFFFFF]',
    borderClass: 'border-l-[#FFFFFF]',
    badgeClass: 'bg-[#1C1C1C] text-[#FFFFFF] border-[#FFFFFF]',
  },
  amber: {
    label: 'Formula / Exam Focus',
    shortLabel: 'Exam',
    swatchClass: 'bg-[#D0D0D0]',
    markClass: 'bg-[#1C1C1C] text-[#FFFFFF] rounded px-0.5 border-b-2 border-[#D0D0D0]',
    borderClass: 'border-l-[#D0D0D0]',
    badgeClass: 'bg-[#1C1C1C] text-[#D0D0D0] border-[#D0D0D0]',
  },
  emerald: {
    label: 'Definition / Proof',
    shortLabel: 'Definition',
    swatchClass: 'bg-[#808080]',
    markClass: 'bg-[#141414] text-[#D0D0D0] rounded px-0.5 border-b-2 border-[#808080]',
    borderClass: 'border-l-[#808080]',
    badgeClass: 'bg-[#141414] text-[#D0D0D0] border-[#808080]',
  },
  sky: {
    label: 'Review / Question',
    shortLabel: 'Review',
    swatchClass: 'bg-[#303030]',
    markClass: 'bg-[#141414] text-[#D0D0D0] rounded px-0.5 border-b border-dashed border-[#808080]',
    borderClass: 'border-l-[#303030]',
    badgeClass: 'bg-[#141414] text-[#808080] border-[#303030]',
  },
};

export interface PdfSummaryNoteOptions {
  pdf: PdfDocument;
  annotations: PdfAnnotation[];
  noteTitle?: string;
  groupBy?: 'page' | 'category';
  includeStudyPack?: boolean;
}

export function buildFormattedPdfSummaryNote({
  pdf,
  annotations,
  noteTitle,
  groupBy = 'page',
  includeStudyPack = false,
}: PdfSummaryNoteOptions): string {
  const title = (noteTitle || `${pdf.title} — Highlights & Annotations Summary`).trim();
  const exportDate = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const sorted = [...annotations].sort((a, b) => a.page - b.page || a.createdAt - b.createdAt);
  const pagesCovered = Array.from(new Set(sorted.map((a) => a.page))).sort((a, b) => a - b);
  const highlightCount = sorted.filter((a) => a.highlightedText.trim().length > 0).length;
  const noteCount = sorted.filter((a) => a.note.trim().length > 0).length;

  const lines: string[] = [
    `# ${title}`,
    '',
    `- **Source PDF:** ${pdf.fileName} (${pdf.pageCount} pages)`,
    `- **Exported:** ${exportDate}`,
    `- **Highlights Captured:** ${highlightCount} | **Annotations:** ${noteCount}`,
    `- **Pages Covered:** ${pagesCovered.length > 0 ? pagesCovered.map((p) => `p.${p}`).join(', ') : 'None'}`,
    '',
  ];

  // Category overview counts
  const countsByColor: Record<HighlightColor, number> = {
    purple: 0,
    amber: 0,
    emerald: 0,
    sky: 0,
  };
  for (const item of sorted) {
    countsByColor[item.color] = (countsByColor[item.color] || 0) + 1;
  }
  const activeBreakdown = (Object.keys(countsByColor) as HighlightColor[])
    .filter((c) => countsByColor[c] > 0)
    .map((c) => `${HIGHLIGHT_META[c].label}: ${countsByColor[c]}`);

  if (activeBreakdown.length > 0) {
    lines.push('## Highlight Breakdown');
    lines.push(activeBreakdown.map((b) => `- ${b}`).join('\n'));
    lines.push('');
  }

  if (includeStudyPack && pdf.studyPack?.fullSummary) {
    lines.push('## Executive Overview (AI Study Pack)');
    lines.push(pdf.studyPack.fullSummary.trim());
    lines.push('');
  }

  if (groupBy === 'page') {
    lines.push('## Highlights & Annotations by Page');
    lines.push('');
    const byPage = new Map<number, PdfAnnotation[]>();
    for (const item of sorted) {
      const list = byPage.get(item.page) ?? [];
      list.push(item);
      byPage.set(item.page, list);
    }

    for (const [page, items] of byPage.entries()) {
      lines.push(`### Page ${page}`);
      lines.push('');
      for (const item of items) {
        const category = HIGHLIGHT_META[item.color].label;
        if (item.highlightedText) {
          lines.push(`> "${item.highlightedText}"`);
          lines.push(`> — *${category} (Page ${page})*`);
        } else {
          lines.push(`- **[${category} · Page ${page}]**`);
        }
        if (item.note) {
          lines.push(`- **Annotation:** ${item.note}`);
        }
        lines.push('');
      }
    }
  } else {
    lines.push('## Highlights & Annotations by Category');
    lines.push('');
    for (const color of ['purple', 'amber', 'emerald', 'sky'] as HighlightColor[]) {
      const items = sorted.filter((a) => a.color === color);
      if (items.length === 0) continue;
      lines.push(`### ${HIGHLIGHT_META[color].label} (${items.length})`);
      lines.push('');
      for (const item of items) {
        if (item.highlightedText) {
          lines.push(`> "${item.highlightedText}"`);
          lines.push(`> — *Page ${item.page}*`);
        } else {
          lines.push(`- **Page ${item.page}**`);
        }
        if (item.note) {
          lines.push(`- **Annotation:** ${item.note}`);
        }
        lines.push('');
      }
    }
  }

  if (includeStudyPack && pdf.studyPack?.revisionNotes?.length) {
    lines.push('## Key Revision Takeaways');
    lines.push('');
    pdf.studyPack.revisionNotes.slice(0, 10).forEach((rev, i) => {
      lines.push(`${i + 1}. ${rev}`);
    });
    lines.push('');
  }

  return lines.join('\n').trim();
}

export function slugifyFilename(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'pdf-summary'
  );
}

export function downloadMarkdownNote(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename.endsWith('.md') ? filename : `${filename}.md`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
