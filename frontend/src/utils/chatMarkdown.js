import MarkdownIt from 'markdown-it';

const markdown = new MarkdownIt({
    html: false,
    linkify: true,
    breaks: true,
});

const THINK_BLOCK_REGEX = /<(think|thinking|thought)>([\s\S]*?)<\/\1>/gi;

const normalizeWhitespace = (text = '') =>
    (text || '')
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

const stripMalformedThinking = (text = '') =>
    (text || '')
        .replace(/<(think|thinking|thought)>[\s\S]*$/i, '')
        .replace(/<\/(think|thinking|thought)>/gi, '')
        .replace(/<(think|thinking|thought)>/gi, '');

export const splitChatContent = (rawContent = '') => {
    const source = String(rawContent || '');
    const thinkMatches = [...source.matchAll(THINK_BLOCK_REGEX)];
    const reasoningText = thinkMatches.length > 0
        ? normalizeWhitespace(thinkMatches[0][2] || '')
        : '';

    let answerText = source.replace(THINK_BLOCK_REGEX, '');
    answerText = stripMalformedThinking(answerText);
    answerText = normalizeWhitespace(answerText);

    return {
        reasoningText,
        answerText
    };
};

const escapeAttr = (val = '') =>
    String(val)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

const truncateText = (val = '', maxLen = 22) => {
    const str = String(val || '').trim();
    if (str.length <= maxLen) return str;
    return `${str.slice(0, maxLen - 1)}…`;
};

const getSourceIconSvg = (type = '') => {
    const t = String(type || '').toLowerCase();
    if (t === 'profile' || t === 'entity_profile') {
        return '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="opacity-80 flex-shrink-0"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
    }
    if (t === 'document' || t === 'doc' || t === 'file') {
        return '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="opacity-80 flex-shrink-0"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="opacity-80 flex-shrink-0"><path d="M12 2a7 7 0 0 1 7 7c0 2.38-1.19 4.47-3 5.74V17a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-2.26C6.19 13.47 5 11.38 5 9a7 7 0 0 1 7-7z"/></svg>';
};

export const renderChatMarkdown = (text = '', sources = []) => {
    const html = markdown.render(text || '');
    if (!Array.isArray(sources) || sources.length === 0) return html;

    return html.replace(
        /(<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>|<[^>]+>)|\[(\d+(?:\s*,\s*\d+)*)\]/gi,
        (match, tag, numsStr) => {
            if (tag || !numsStr) return match;
            const nums = numsStr
                .split(',')
                .map((s) => parseInt(s.trim(), 10))
                .filter((n) => !Number.isNaN(n));

            if (nums.length === 0) return match;

            const badges = nums.map((num) => {
                const idx = num - 1;
                const src = sources[idx];
                if (!src) return `[${num}]`;

                const meta = src.metadata || {};
                const rawTitle =
                    (src.title && src.title !== 'Memory' && src.title !== 'Entity Profile' ? src.title : '') ||
                    meta.entity_name ||
                    meta.title ||
                    meta.source_title ||
                    '';
                const label = rawTitle ? truncateText(rawTitle, 18) : `Memory ${num}`;
                const preview = (src.content || '').slice(0, 120);
                const tooltip = rawTitle ? `${rawTitle}${preview ? ` — ${preview}` : ''}` : preview || `Source ${num}`;
                const iconSvg = getSourceIconSvg(meta.type);

                return `<button type="button" data-cite-index="${idx}" title="${escapeAttr(tooltip)}" class="inline-cite-badge not-prose inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded-md bg-white/[0.08] hover:bg-white/[0.16] border border-white/10 text-[11px] font-medium text-zinc-200 hover:text-white align-baseline cursor-pointer transition-colors leading-none">${iconSvg}<span>${escapeAttr(label)}</span></button>`;
            });

            return badges.join('');
        }
    );
};
