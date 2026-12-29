import katex from 'katex';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderKatex(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return `<code>${escapeHtml(tex)}</code>`;
  }
}

/**
 * Lightweight, safe Markdown + KaTeX ($...$, $$...$$) + sub/superscript renderer.
 * Supports: paragraphs, bold, italics, unordered/ordered lists, inline & fenced code,
 * LaTeX math, ~sub~ / ^sup^, and explicit <sub> / <sup> tags.
 */
export function renderStudyMarkdown(input: string): string {
  if (!input) return '';

  const tokens: string[] = [];
  const stash = (html: string): string => {
    const idx = tokens.length;
    tokens.push(html);
    return `\u0000TOK${idx}\u0000`;
  };

  let src = input.replace(/\r\n/g, '\n');

  // 1. Fenced code blocks
  src = src.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_match, _lang, code) => {
    return `\n\n${stash(`<pre class="md-pre"><code>${escapeHtml(code.replace(/\n$/, ''))}</code></pre>`)}\n\n`;
  });

  // 2. Display math $$...$$
  src = src.replace(/\$\$([\s\S]+?)\$\$/g, (_match, tex) => {
    return `\n\n${stash(`<div class="md-math-block">${renderKatex(tex, true)}</div>`)}\n\n`;
  });

  // 3. Inline code `...`
  src = src.replace(/`([^`\n]+)`/g, (_match, code) => {
    return stash(`<code class="md-code">${escapeHtml(code)}</code>`);
  });

  // 4. Inline math $...$ (avoid matching prices like $5 or empty $$)
  src = src.replace(/(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (_match, tex) => {
    return stash(`<span class="md-math-inline">${renderKatex(tex, false)}</span>`);
  });

  // 5. Preserve safe <sub>...</sub> and <sup>...</sup> tags before escaping HTML
  src = src.replace(/<sub>([\s\S]*?)<\/sub>/gi, (_match, inner) => {
    return stash(`<sub>${escapeHtml(inner)}</sub>`);
  });
  src = src.replace(/<sup>([\s\S]*?)<\/sup>/gi, (_match, inner) => {
    return stash(`<sup>${escapeHtml(inner)}</sup>`);
  });

  // Split into blocks by blank lines
  const rawBlocks = src
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const renderInline = (line: string): string => {
    let out = escapeHtml(line);
    // Bold **text** or __text__
    out = out.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/__(.+?)__/g, '<strong>$1</strong>');
    // Italic *text* or _text_
    out = out.replace(/(?<!\*)\*([^*\n]+?)\*(?!\*)/g, '<em>$1</em>');
    out = out.replace(/(?<!\w)_([^_\n]+?)_(?!\w)/g, '<em>$1</em>');
    // Subscript ~text~ and superscript ^text^ (non-whitespace short chemistry/math tokens)
    out = out.replace(/~([^\s~]{1,24})~/g, '<sub>$1</sub>');
    out = out.replace(/\^([^\s^]{1,24})\^/g, '<sup>$1</sup>');
    return out;
  };

  const renderedBlocks = rawBlocks.map((block) => {
    // Standalone stashed block (pre or display math)
    if (/^\u0000TOK\d+\u0000$/.test(block)) {
      return block;
    }

    const lines = block.split('\n');

    // Unordered list
    if (lines.every((l) => /^\s*[-*•]\s+/.test(l))) {
      const items = lines
        .map((l) => `<li>${renderInline(l.replace(/^\s*[-*•]\s+/, ''))}</li>`)
        .join('');
      return `<ul class="md-list">${items}</ul>`;
    }

    // Ordered list
    if (lines.every((l) => /^\s*\d+\.\s+/.test(l))) {
      const items = lines
        .map((l) => `<li>${renderInline(l.replace(/^\s*\d+\.\s+/, ''))}</li>`)
        .join('');
      return `<ol class="md-list">${items}</ol>`;
    }

    // Regular paragraph (preserve single line breaks)
    const para = lines.map((l) => renderInline(l)).join('<br />');
    return `<p>${para}</p>`;
  });

  // Restore stashed tokens
  let html = renderedBlocks.join('\n');
  html = html.replace(/\u0000TOK(\d+)\u0000/g, (_match, indexStr) => {
    return tokens[Number(indexStr)] ?? '';
  });

  return html;
}
