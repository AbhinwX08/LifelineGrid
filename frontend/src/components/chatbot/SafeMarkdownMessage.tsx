import { memo, type ReactNode } from 'react';

/** Renders inline **bold** and `code` tokens safely as React elements (never dangerouslySetInnerHTML). */
function renderInlineTokens(text: string, keyPrefix: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push(
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-white">
          {raw.slice(2, -2)}
        </strong>
      );
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push(
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[12.5px] text-cyan-200"
        >
          {raw.slice(1, -1)}
        </code>
      );
    }
    lastIndex = regex.lastIndex;
    idx += 1;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

interface SafeMarkdownMessageProps {
  content: string;
}

/**
 * Pure React safe Markdown renderer supporting headings, paragraphs, bold, inline code,
 * bulleted/numbered lists, and compact tables. Zero raw HTML execution (`<script>` renders as inert text).
 */
function SafeMarkdownMessageImpl({ content }: SafeMarkdownMessageProps) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i] ?? '';
    const trimmed = raw.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Table block
    if (
      trimmed.startsWith('|') &&
      trimmed.endsWith('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:-]+\|[\s|:-]+\|?$/.test((lines[i + 1] ?? '').trim())
    ) {
      const parseRow = (r: string) =>
        r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      const headers = parseRow(trimmed);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length) {
        const rowLine = (lines[i] ?? '').trim();
        if (!rowLine.startsWith('|') || !rowLine.endsWith('|')) break;
        bodyRows.push(parseRow(rowLine));
        i += 1;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="my-2 overflow-x-auto rounded-lg border border-white/10">
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead className="bg-white/5 text-[#d8ecf7]">
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi} className="border-b border-white/10 px-2 py-1 font-semibold">
                    {renderInlineTokens(h, `th-${i}-${hi}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, ri) => (
                <tr key={ri} className="border-b border-white/5 last:border-b-0">
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-2 py-1 text-[#cfe3ef]">
                      {renderInlineTokens(cell, `td-${i}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Heading
    const hMatch = trimmed.match(/^#{1,4}\s+(.*)$/);
    if (hMatch && hMatch[1]) {
      blocks.push(
        <h3 key={`h-${i}`} className="mt-1.5 text-[14.5px] font-bold tracking-wide text-white">
          {renderInlineTokens(hMatch[1], `h-${i}`)}
        </h3>
      );
      i += 1;
      continue;
    }

    // Bullet list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test((lines[i] ?? '').trim())) {
        items.push((lines[i] ?? '').trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="space-y-1.5 pl-5">
          {items.map((item, idx) => (
            <li key={idx} className="list-disc text-[14px] leading-[1.6] text-[#e6f3fa]">
              {renderInlineTokens(item, `ul-${i}-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test((lines[i] ?? '').trim())) {
        items.push((lines[i] ?? '').trim().replace(/^\d+[.)]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="space-y-1.5 pl-5">
          {items.map((item, idx) => (
            <li
              key={idx}
              className="list-decimal text-[14px] leading-[1.6] text-[#e6f3fa]"
            >
              {renderInlineTokens(item, `ol-${i}-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph
    blocks.push(
      <p key={`p-${i}`} className="text-[14px] leading-[1.6] text-[#eaf7fc]">
        {renderInlineTokens(trimmed, `p-${i}`)}
      </p>
    );
    i += 1;
  }

  return <div className="space-y-2">{blocks}</div>;
}

export const SafeMarkdownMessage = memo(SafeMarkdownMessageImpl);
