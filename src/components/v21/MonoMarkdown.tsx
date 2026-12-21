import React from 'react';

interface MonoMarkdownProps {
  content: string;
}

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#FFFFFF]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded border border-[#292929] bg-[#181818] px-1 py-0.5 font-mono text-[11px] text-[#FFFFFF]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const MonoMarkdown: React.FC<MonoMarkdownProps> = ({ content }) => {
  const lines = (content || '').split('\n');
  return (
    <div className="space-y-2 text-xs leading-relaxed text-[#D0D0D0]">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;
        if (line.startsWith('### ')) {
          return (
            <h4 key={idx} className="pt-2 text-xs font-bold uppercase tracking-wider text-[#FFFFFF]">
              {renderInline(line.slice(4))}
            </h4>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h3 key={idx} className="pt-2 text-sm font-bold text-[#FFFFFF]">
              {renderInline(line.slice(3))}
            </h3>
          );
        }
        if (line.startsWith('# ')) {
          return (
            <h2 key={idx} className="pt-1 text-base font-bold text-[#FFFFFF]">
              {renderInline(line.slice(2))}
            </h2>
          );
        }
        if (line.startsWith('> ')) {
          return (
            <blockquote
              key={idx}
              className="border-l-2 border-[#808080] pl-3 text-xs italic text-[#D0D0D0]"
            >
              {renderInline(line.slice(2))}
            </blockquote>
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <div key={idx} className="flex gap-2 pl-2">
              <span className="text-[#A1A1AA]">•</span>
              <span>{renderInline(line.slice(2))}</span>
            </div>
          );
        }
        const numMatch = line.match(/^(\d+)\.\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={idx} className="flex gap-2 pl-2">
              <span className="font-mono font-semibold text-[#FFFFFF]">{numMatch[1]}.</span>
              <span>{renderInline(numMatch[2])}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInline(line)}</p>;
      })}
    </div>
  );
};
