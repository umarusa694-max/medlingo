import React from 'react';

interface SafeChatMarkdownProps {
  content: string;
  dir?: 'ltr' | 'rtl';
  className?: string;
}

function renderInlineFormatting(text: string, keyPrefix: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  // Match **bold**, `code`, or *italic* cleanly without touching math/dosage symbols
  const pattern = /(\*\*[^*\n]+?\*\*|`[^`\n]+?`|\*[^*\n]+?\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIdx) {
      tokens.push(text.slice(lastIdx, match.index));
    }
    const raw = match[0];
    const key = `${keyPrefix}-${idx++}`;
    if (raw.startsWith('**') && raw.endsWith('**') && raw.length > 4) {
      tokens.push(
        <strong key={key} className="font-bold">
          {raw.slice(2, -2)}
        </strong>
      );
    } else if (raw.startsWith('`') && raw.endsWith('`') && raw.length > 2) {
      tokens.push(
        <code
          key={key}
          className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-[0.9em] font-mono"
        >
          {raw.slice(1, -1)}
        </code>
      );
    } else if (raw.startsWith('*') && raw.endsWith('*') && raw.length > 2) {
      tokens.push(
        <em key={key} className="italic">
          {raw.slice(1, -1)}
        </em>
      );
    } else {
      tokens.push(raw);
    }
    lastIdx = pattern.lastIndex;
  }

  if (lastIdx < text.length) {
    tokens.push(text.slice(lastIdx));
  }

  return tokens;
}

export const SafeChatMarkdown: React.FC<SafeChatMarkdownProps> = ({
  content,
  dir,
  className = '',
}) => {
  const normalized = String(content || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return null;

  const lines = normalized.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  const isBulletLine = (l: string) => /^\s*(?:[-*•])\s+(.+)$/.test(l);
  const isNumberedLine = (l: string) => /^\s*\d+[.)]\s+(.+)$/.test(l);
  const isHeadingLine = (l: string) => /^\s{0,3}(#{1,3})\s+(.+)$/.test(l);

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    // Markdown Heading (#, ##, ###)
    const headingMatch = line.match(/^\s{0,3}(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2].replace(/\s*#+\s*$/, '').trim();
      const sizeCls =
        level === 1
          ? 'text-sm sm:text-base font-extrabold mt-2 mb-1'
          : level === 2
            ? 'text-xs sm:text-sm font-extrabold mt-2 mb-1'
            : 'text-xs sm:text-sm font-bold mt-1.5 mb-0.5';
      blocks.push(
        <h4 key={`b-${blockKey++}`} className={sizeCls}>
          {renderInlineFormatting(headingText, `h-${blockKey}`)}
        </h4>
      );
      i++;
      continue;
    }

    // Bullet List (*, -, •)
    if (isBulletLine(line)) {
      const items: string[] = [];
      while (i < lines.length && isBulletLine(lines[i])) {
        const m = lines[i].match(/^\s*(?:[-*•])\s+(.+)$/);
        if (m) items.push(m[1].trim());
        i++;
      }
      blocks.push(
        <ul key={`b-${blockKey++}`} className="list-disc ps-5 space-y-1.5 my-1">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineFormatting(item, `ul-${blockKey}-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered List (1., 2.)
    if (isNumberedLine(line)) {
      const items: string[] = [];
      while (i < lines.length && isNumberedLine(lines[i])) {
        const m = lines[i].match(/^\s*\d+[.)]\s+(.+)$/);
        if (m) items.push(m[1].trim());
        i++;
      }
      blocks.push(
        <ol key={`b-${blockKey++}`} className="list-decimal ps-5 space-y-1.5 my-1">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineFormatting(item, `ol-${blockKey}-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (collect contiguous non-empty, non-heading, non-list lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !isHeadingLine(lines[i]) &&
      !isBulletLine(lines[i]) &&
      !isNumberedLine(lines[i])
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }

    blocks.push(
      <p key={`b-${blockKey++}`} className="leading-relaxed">
        {paraLines.map((pl, pIdx) => (
          <React.Fragment key={pIdx}>
            {pIdx > 0 && <br />}
            {renderInlineFormatting(pl, `p-${blockKey}-${pIdx}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return (
    <div dir={dir} className={`space-y-2 break-words ${className}`}>
      {blocks}
    </div>
  );
};
