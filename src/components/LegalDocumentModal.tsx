import React, { useEffect, useState } from 'react';
import { Download, Printer, X, FileText, BookOpen } from 'lucide-react';
import { useLegal } from '../context/LegalContext';
import {
  downloadLegalDocument,
  LEGAL_REVIEW_NOTICE,
  LegalDocId,
  printLegalDocument,
} from '../lib/legalDocuments';

function renderInlineBold(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const LegalMarkdownBody: React.FC<{ markdown: string }> = ({ markdown }) => {
  const lines = markdown.split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: number) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`ul-${keyPrefix}`} className="my-2.5 space-y-1.5 pl-5 list-disc text-[#D0D0D0]">
        {listItems.map((item, idx) => (
          <li key={idx} className="text-sm leading-relaxed">
            {renderInlineBold(item)}
          </li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(index);
      return;
    }

    if (line.startsWith('- ')) {
      listItems.push(line.slice(2));
      return;
    }

    flushList(index);

    if (line.startsWith('### ')) {
      blocks.push(
        <h4 key={index} className="mt-5 mb-1.5 text-sm font-semibold text-[#FFFFFF]">
          {line.slice(4)}
        </h4>,
      );
    } else if (line.startsWith('## ')) {
      blocks.push(
        <h3
          key={index}
          className="mt-6 mb-2 border-b border-[#292929] pb-1.5 text-base font-semibold text-white"
        >
          {line.slice(3)}
        </h3>,
      );
    } else if (line.startsWith('> ')) {
      blocks.push(
        <blockquote
          key={index}
          className="my-3 rounded-lg border-l-2 border-[#FFFFFF] bg-[#181818] px-4 py-3 text-sm leading-relaxed text-[#FFFFFF]"
        >
          {renderInlineBold(line.slice(2))}
        </blockquote>,
      );
    } else {
      blocks.push(
        <p key={index} className="my-2 text-sm leading-relaxed text-[#D0D0D0]">
          {renderInlineBold(line)}
        </p>,
      );
    }
  });

  flushList(lines.length);

  return <div className="space-y-0.5">{blocks}</div>;
};

export const LegalDocumentModal: React.FC = () => {
  const { modalDocId, legalDocuments, orderedLegalDocuments, openLegalModal, closeLegalModal } =
    useLegal();
  const [studentView, setStudentView] = useState(false);

  useEffect(() => {
    if (!modalDocId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLegalModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalDocId, closeLegalModal]);

  if (!modalDocId) return null;

  const doc = legalDocuments[modalDocId];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      onClick={closeLegalModal}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#292929] bg-[#111111] text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#292929] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA]">
              <span className="font-semibold uppercase tracking-wider text-[#D0D0D0]">
                SCARVEX EDU AI · Legal
              </span>
              <span>•</span>
              <span className="tabular-nums">Version {doc.version}</span>
              <span>•</span>
              <span className="tabular-nums">Updated {doc.lastUpdated}</span>
            </div>
            <h2 id="legal-modal-title" className="mt-1 text-lg font-semibold text-white">
              {doc.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={closeLegalModal}
            aria-label="Close legal document"
            className="rounded-lg border border-[#292929] bg-[#000000] p-2 text-[#A1A1AA] hover:border-[#292929] hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Document Switcher & Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#292929]/80 bg-[#111111] px-5 py-2.5">
          <div className="flex items-center gap-2 overflow-x-auto">
            <label htmlFor="legal-modal-doc-select" className="sr-only">
              Select legal document
            </label>
            <select
              id="legal-modal-doc-select"
              value={doc.docId}
              onChange={(e) => openLegalModal(e.target.value as LegalDocId)}
              className="rounded-lg border border-[#292929] bg-black px-3 py-1.5 text-xs font-medium text-white focus:border-[#FFFFFF] focus:outline-none"
            >
              {orderedLegalDocuments.map((item) => (
                <option key={item.docId} value={item.docId}>
                  {item.title} ({item.version})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setStudentView((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                studentView
                  ? 'border-[#FFFFFF] bg-[#181818] text-[#FFFFFF]'
                  : 'border-[#292929] bg-black text-[#D0D0D0] hover:border-[#292929] hover:text-white'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              {studentView ? 'Showing Student Summary' : 'Student Summary'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadLegalDocument(doc)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-black px-3 py-1.5 text-xs font-medium text-[#FFFFFF] hover:border-[#52525B] hover:text-white transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </button>
            <button
              type="button"
              onClick={() => printLegalDocument(doc)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-black px-3 py-1.5 text-xs font-medium text-[#FFFFFF] hover:border-[#52525B] hover:text-white transition-colors"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7">
          {studentView && (
            <div className="mb-5 rounded-xl border border-[#292929] bg-[#181818] p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#FFFFFF]">
                <FileText className="h-3.5 w-3.5" />
                Plain-Language Student Summary
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[#FFFFFF]">{doc.studentSummary}</p>
            </div>
          )}

          <p className="mb-4 rounded-xl border border-[#292929] bg-[#111111] p-3.5 text-xs leading-relaxed text-[#D0D0D0]">
            <span className="font-semibold text-white">Overview: </span>
            {doc.summary}
          </p>

          <LegalMarkdownBody markdown={doc.bodyMarkdown} />

          <div className="mt-6 rounded-xl border border-[#292929] bg-black p-3.5 text-[11px] leading-relaxed text-[#A1A1AA]">
            {LEGAL_REVIEW_NOTICE}
          </div>
        </div>
      </div>
    </div>
  );
};
