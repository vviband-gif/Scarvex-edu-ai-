import React from 'react';
import { ShieldAlert, ExternalLink } from 'lucide-react';
import { AI_DISCLAIMER_TEXT } from '../lib/legalDocuments';
import { useLegal } from '../context/LegalContext';

interface AiDisclaimerNoticeProps {
  compact?: boolean;
  className?: string;
}

export const AiDisclaimerNotice: React.FC<AiDisclaimerNoticeProps> = ({
  compact = false,
  className = '',
}) => {
  const { openLegalModal } = useLegal();

  return (
    <div
      role="note"
      aria-label="AI Usage Disclaimer"
      className={`rounded-xl border border-[#292929] bg-[#111111] ${
        compact ? 'px-3 py-2.5' : 'px-4 py-3'
      } ${className}`}
    >
      <div className="flex items-start gap-2.5">
        <ShieldAlert
          className="mt-0.5 h-4 w-4 shrink-0 text-[#D0D0D0]"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#FFFFFF]">
              AI Learning Disclaimer
            </span>
            <button
              type="button"
              onClick={() => openLegalModal('ai_disclaimer')}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#FFFFFF] hover:text-white transition-colors"
            >
              Read AI Usage Policy
              <ExternalLink className="h-3 w-3" />
            </button>
          </div>
          <p className="text-xs leading-relaxed text-[#D0D0D0]">{AI_DISCLAIMER_TEXT}</p>
        </div>
      </div>
    </div>
  );
};
