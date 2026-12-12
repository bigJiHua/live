/**
 * AI 消息 Markdown 渲染（追加164）
 *
 * 铁律（utils/sanitize.js 文档）：任何 v-html 必须先过 sanitizeHtml。
 * AI 输出是不可信数据——marked 转 HTML 后必须经 DOMPurify 白名单清洗再进 v-html，
 * 禁止任何绕过本管道直接 v-html AI 文本的写法。
 * sanitize.js 白名单已覆盖 Markdown 全部产出标签（p/ul/ol/li/strong/em/code/pre/
 * blockquote/h1-h6/table/a…），无需扩表；未列出的标签会被剥离但保留文本。
 */

import { marked } from 'marked';
import { sanitizeHtml } from '@/utils/sanitize';

// GFM（表格/删除线/任务列表）+ 不产出带 id 的标题锚点（白名单不含 id 属性）
marked.setOptions({ gfm: true, breaks: true });

// P1-③（借鉴 chat-demo useThrottleMarkdownRender/cacheKey 模式）：按文本缓存 lexer/render
// 结果。reveal 逐字动画每 40ms 重渲染同一条消息、历史消息来回进出视口都会重复解析同一文本；
// 缓存命中直接返回，终态 HTML 与无缓存逐字节一致（同一 marked+sanitize 管道的纯函数结果）。
const AI_MARKDOWN_CACHE_LIMIT = 256;
const aiMarkdownCache = new Map();
function cachedAiMarkdown(kind, text, compute) {
  const key = `${kind}\u0000${text}`;
  if (aiMarkdownCache.has(key)) return aiMarkdownCache.get(key);
  const value = compute();
  if (aiMarkdownCache.size >= AI_MARKDOWN_CACHE_LIMIT) aiMarkdownCache.delete(aiMarkdownCache.keys().next().value);
  aiMarkdownCache.set(key, value);
  return value;
}

// Use the renderer's own grammar so fenced and indented code never enters
// message-level flow folding, including unclosed or longer fences.
export function getAiMarkdownCodeLines(text) {
  const codeLines = new Set();
  if (typeof text !== 'string' || !text) return codeLines;
  return cachedAiMarkdown('code', text, () => {
    let line = 0;
    for (const token of marked.lexer(text)) {
      const raw = token.raw || '';
      const newlines = (raw.match(/\n/g) || []).length;
      if (token.type === 'code') {
        const end = line + newlines + (raw.endsWith('\n') ? 0 : 1);
        for (let index = line; index < end; index++) codeLines.add(index);
      }
      line += newlines;
    }
    return codeLines;
  });
}

// 追加172：提取 ```mermaid 围栏块供 AssistantMessage 分段渲染（白名单判定/渲染在
// utils/aiMermaid.js 与 AiMermaid.vue）。与 getAiMarkdownCodeLines 同款 lexer 计行法，
// 覆盖区间 [start, end)（含围栏行与收尾围栏；未闭合围栏到文末——流式期间组件按
// active=false 只显示代码，done 后文本必然闭合）。
export function getAiMarkdownMermaidBlocks(text) {
  if (typeof text !== 'string' || !text) return [];
  return cachedAiMarkdown('mermaid', text, () => {
    const blocks = [];
    let line = 0;
    for (const token of marked.lexer(text)) {
      const raw = token.raw || '';
      const newlines = (raw.match(/\n/g) || []).length;
      if (token.type === 'code' && /^\s*mermaid\s*$/i.test(token.lang || '')) {
        const end = line + newlines + (raw.endsWith('\n') ? 0 : 1);
        blocks.push({ start: line, end, code: String(token.text || '') });
      }
      line += newlines;
    }
    return blocks;
  });
}

// P3-A 第三批（chat-demo 模式⑦）：提取非 mermaid 代码围栏块，供 AssistantMessage 分段渲染
// 为 AiCodeBlock（语言名+复制标题栏）。与 getAiMarkdownMermaidBlocks 同款 lexer 计行法，
// 覆盖区间 [start, end)（含围栏行；未闭合围栏到文末——流式期间整块照旧走 markdown 流）。
export function getAiMarkdownCodeBlocks(text) {
  if (typeof text !== 'string' || !text) return [];
  return cachedAiMarkdown('codeblocks', text, () => {
    const blocks = [];
    let line = 0;
    for (const token of marked.lexer(text)) {
      const raw = token.raw || '';
      const newlines = (raw.match(/\n/g) || []).length;
      if (token.type === 'code' && !/^\s*mermaid\s*$/i.test(token.lang || '')) {
        const end = line + newlines + (raw.endsWith('\n') ? 0 : 1);
        blocks.push({ start: line, end,
          lang: String(token.lang || '').trim().split(/\s+/)[0] || '', code: String(token.text || '') });
      }
      line += newlines;
    }
    return blocks;
  });
}

export function renderAiMarkdown(text) {
  if (typeof text !== 'string' || !text.trim()) return '';
  return cachedAiMarkdown('html', text, () => sanitizeHtml(marked.parse(text)));
}

// P2（chat-demo 模式④）：答复内引用角标映射（sanitize 前的纯文本变换，仍走同一 marked→sanitize 管道）。
// 规则：markdown 链接 [label](url)（url∈sources）→ `label <sup>[n](url)</sup>`（label 保留可点）；
// 裸 URL（代码围栏外、词边界、且不是另一更长 URL 的前缀）→ `<sup>[n](url)</sup>`。
// 序号 n=sources 索引+1（服务端插入序=搜索调用序，稳定）；无匹配时与 renderAiMarkdown 逐字节一致。
function escapeRegExp(value) { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
// ``` 围栏段（含未闭合到文末）原样保留，防破坏代码样本；split 捕获组奇数位即围栏段。
function mapOutsideFences(text, mapSegment) {
  return String(text).split(/(```[\s\S]*?(?:```|$))/g)
    .map((part, index) => (index % 2 === 1 ? part : mapSegment(part))).join('');
}
export function mapAiCitationMarks(text, sources) {
  if (typeof text !== 'string' || !text || !Array.isArray(sources) || !sources.length) return text;
  const entries = sources.map((source, index) => ({ n: index + 1, url: typeof source?.url === 'string' ? source.url : '' }))
    .filter(entry => /^https?:\/\//.test(entry.url));
  if (!entries.length) return text;
  return mapOutsideFences(text, segment => {
    let output = segment;
    for (const { n, url } of entries) {
      const escaped = escapeRegExp(url);
      // 含空格/括号的 URL 目标用 CommonMark 尖括号包裹，防 marked 提前截断链接目标；
      // URL 自身含 <> 时无法包裹，放弃映射保留原文（安全由 sanitize 管道兜底）。
      const destination = /[\s()]/.test(url) && !/[<>]/.test(url) ? `<${url}>` : url;
      output = output.replace(new RegExp(
        `(\\[([^\\]]*)\\]\\(${escaped}\\))|((?<![\\w"'=.:/-])${escaped}(?![\\w./%#?=&:-]))`, 'g'),
        (whole, link, label) => link ? `${label} <sup>[${n}](${destination})</sup>` : `<sup>[${n}](${destination})</sup>`);
    }
    return output;
  });
}
export function renderAiMarkdownWithSources(text, sources) {
  if (typeof text !== 'string' || !text.trim()) return '';
  const mapped = mapAiCitationMarks(text, sources);
  return renderAiMarkdown(mapped);
}

export default { renderAiMarkdown, mapAiCitationMarks, renderAiMarkdownWithSources };
