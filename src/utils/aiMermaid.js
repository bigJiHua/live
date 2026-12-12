/**
 * AI 消息 Mermaid 图表渲染。正文图表与业务 chart / AiChart 独立并存：
 * xychart（柱状/折线）、pie 和七种结构图从 Markdown 代码块直接渲染。
 * 正文图表使用回复中的数值，不冒充服务端校验过的业务 chart。
 *
 * 安全：mermaid initialize securityLevel:'strict'（htmlLabels 关闭、click/链接剥离）+
 * 渲染产物必须过 sanitizeMermaidSvg（svg 白名单 + CSS 危险模式清洗）才能进 v-html。
 * 渲染是 lazy 的：首次遇到白名单内 mermaid 块才 dynamic import，不进首屏包。
 */

import { sanitizeMermaidSvg } from '@/utils/sanitize';

// 与提示词（v3Prompt.js / openConversation.js）约定的白名单保持一致；改动需两边同步。
export const MERMAID_DIAGRAM_TYPES = ['flowchart', 'graph', 'sequenceDiagram', 'stateDiagram', 'classDiagram', 'erDiagram', 'mindmap', 'xychart', 'pie'];

// stateDiagram-v2 / flowchart-v2 等版本后缀剥掉后比对基础图型
const VERSION_SUFFIX = /-v\d+$/i;

/**
 * 解析 mermaid 代码的图型；支持的图型返回基础名，其余返回 null。
 * 跳过空行与 %% 注释/指令行，取第一个可判定行。
 * @param {unknown} code 围栏内代码
 * @returns {string|null}
 */
export function parseMermaidDiagramType(code) {
  if (typeof code !== 'string' || !code.trim()) return null;
  for (const line of prepareMermaidCode(code).split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('%%')) continue;
    const word = trimmed.split(/\s+/)[0].replace(VERSION_SUFFIX, '').replace(/^xychart-beta$/, 'xychart');
    return MERMAID_DIAGRAM_TYPES.includes(word) ? word : null;
  }
  return null;
}

// AI 围栏只提供图形内容，不允许 init/themeCSS 等指令改变渲染器配置。
// Mermaid 10.9.3 的坐标图入口名称为 xychart-beta，兼容模型省略 beta 的写法。
export function prepareMermaidCode(code) {
  if (typeof code !== 'string') return '';
  const content = code.replace(/%%\{[\s\S]*?\}%%/g, '');
  return content.replace(/^(\s*)xychart(?=\s|$)/m, '$1xychart-beta');
}

// 基础配置与正文画布拆分：mermaid 的 config 全局生效（render 无 per-call 覆盖），
// 查看器支持内容固有画布/旧版固定画布，所有渲染串行并恢复正文配置以免互相污染。
const BASE_CONFIG = {
  startOnLoad: false,
  securityLevel: 'strict',
  suppressErrorRendering: true,
  theme: 'neutral',
  // 默认 neutral 的浅灰折线在白底上难辨；正文图表使用固定可读配色。
  themeVariables: {
    xyChart: { plotColorPalette: '#3a66e0,#f59e0b,#16a34a,#9333ea' },
    pie1: '#93b4f5', pie2: '#fdcf83', pie3: '#94d6ac',
  },
  // 版本决策（追加172 实测）：mermaid v11 全系（11.4/11.12/11.17）在本地环境
  // flowchart 标签静默渲染为空（tspan/span 无文字，securityLevel/htmlLabels/字体均无关，
  // 官方 esm.min 同样复现）；v10.9.3 正常且白名单七种图型齐全，故 package.json 钉死 10.9.3。
  // htmlLabels:false：v10 的 foreignObject 标签在浏览器端会被 DOMPurify 按 SVG 命名空间
  // 守卫剥掉 HTML 子元素（jsdom 测试无法复现），文字标签走 <text><tspan> 天然存活。
  flowchart: { htmlLabels: false },
  sequence: { useMaxWidth: true },
};
// 消息内嵌图：700px 默认画布缩进手机消息后文字过小，使用紧凑尺寸并保留坐标标签。
const INLINE_XYCHART = { width: 460, height: 300, titleFontSize: 22,
  xAxis: { labelFontSize: 18, titleFontSize: 18 },
  yAxis: { labelFontSize: 18, titleFontSize: 18 } };

let mermaidPromise = null;
function loadMermaid() {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid').then(mod => {
      const mermaid = mod.default;
      mermaid.initialize({ ...BASE_CONFIG, xyChart: INLINE_XYCHART });
      return mermaid;
    }).catch(err => {
      // 加载失败可重试（弱网/分包异常）：不留缓存失败的 promise
      mermaidPromise = null;
      throw err;
    });
  }
  return mermaidPromise;
}

// 渲染串行队列：查看器（动态画布）与消息图可能并发，initialize 是全局态必须逐个执行。
let renderQueue = Promise.resolve();
function enqueueRender(task) {
  const run = renderQueue.then(task);
  renderQueue = run.then(() => undefined, () => undefined);
  return run;
}

// 模块级缓存：messageSegments 每次组件重渲染都会重新求值（activityClock 每秒 tick），
// 组件实例内已有缓存，这里再兜住「卸载重挂/历史重进」场景避免重复 render。
// 缓存只存消息内嵌图（键=代码）；两种查看器产物都不缓存。
const svgCache = new Map();
const CACHE_LIMIT = 30;
let renderSeq = 0;

/**
 * 渲染白名单内 mermaid 代码为已消毒 SVG 字符串。
 * options 缺省 = 消息内嵌路径（460 紧凑画布、不抽稀）；
 * { sizing:'content', legend:true } = XY 查看器：实测完整坐标/标题，单调扩展固有画布，
 * 不读取视口、不抽稀、不命中内嵌缓存；图例只追加高度。
 * 旧 { width, height, thin, legend } 固定画布接口保留，小画布可回退空串。
 * 任何失败（语法错误/加载失败/消毒降级）返回空串，调用方回退代码块。
 * @param {string} code
 * @param {{sizing?: 'content', width?: number, height?: number, thin?: boolean, legend?: boolean}} [options]
 * @returns {Promise<string>} 消毒后的 SVG；失败返回空串
 */
export async function renderMermaidSvg(code, options = {}) {
  const content = prepareMermaidCode(code);
  const diagramType = parseMermaidDiagramType(content);
  if (!diagramType) return '';
  const { width = 0, height = 0, thin = false, legend = false, sizing } = options;
  const contentSized = sizing === 'content';
  const viewer = contentSized || (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0);
  const cacheable = !viewer;
  if (cacheable && svgCache.has(code)) return svgCache.get(code);
  let svg = '';
  try {
    svg = await enqueueRender(async () => {
      const mermaid = await loadMermaid();
      const renderId = `ai-mermaid-${Date.now()}-${(renderSeq += 1)}`;
      try {
        let model, layout;
        let chartHeight = height;
        if (viewer && diagramType === 'xychart') {
          // 10.9.3 不公开原始数据 getter；克隆官方 parser 并使用本地回调，
          // 不替换共享 db/yy，且解析与 render 同处串行队列内。
          if (!xyParser) {
            // 先加载 parser，不让共享 db 对未验证的 numeric-X 数据展开/补 undefined。
            const diagram = await mermaid.mermaidAPI.getDiagramFromText('xychart-beta\n');
            xyParser = diagram.getParser().parser;
          }
          model = parseXyModel(content);
          if (!model) throw new Error('Invalid chart data');
          if (legend && !contentSized) {
            layout = measureLegend(model, width);
            chartHeight -= layout.height;
            if (chartHeight < 100) throw new Error('Insufficient chart space');
          }
        }
        if (viewer && !contentSized) {
          mermaid.initialize({ ...BASE_CONFIG, xyChart: viewerXyConfig(width, chartHeight) });
        }
        // 自动柱轴必须包含真实零点；显式范围不擅改，基线在显示域边缘截断。
        // 只改渲染域，不添加/填补任何系列数据，内嵌路径仍原样交给 Mermaid。
        let renderContent = content;
        if (model?.series.some(s => s.type === 'bar') && !model.yRange) {
          const values = model.series.flatMap(s => s.values);
          let min = Math.min(0, ...values), max = Math.max(0, ...values);
          if (min === max) { min = -1; max = 1; }
          renderContent += `\ny-axis ${model.yTitle ? `"${model.yTitle}" ` : ''}${mermaidNumber(min)} --> ${mermaidNumber(max)}`;
          model.yRange = [min, max];
        }
        if (contentSized && model) return await renderContentXy(mermaid, renderId, renderContent, model, legend);
        const output = await mermaid.render(renderId, renderContent);
        let clean = sanitizeMermaidSvg(output.svg || '');
        if (viewer && model && clean) {
          clean = editSvg(clean, svg => {
            fixViewerPlots(svg, model);
            if (layout) appendLegend(svg, model, layout, chartHeight, height);
            if (legend) appendLinePoints(svg);
            if (thin) thinMeasuredAxes(svg);
          });
          // 新节点与源系列名也经过执行前最终消毒。
          clean = sanitizeMermaidSvg(clean);
        }
        return clean;
      } finally {
        // mermaid.render 会把临时容器挂在 body 上且失败路径不清理（成功含产物、
        // 失败含「Syntax error」错误卡片）——产物已提取为字符串，容器一律移除，
        // 否则错误卡片会泄漏到页面上浮在消息流之上
        document.getElementById(`d${renderId}`)?.remove();
        if (viewer) mermaid.initialize({ ...BASE_CONFIG, xyChart: INLINE_XYCHART });
      }
    });
  } catch (err) {
    // 语法错误/环境不支持（如 jsdom 无 getBBox）都走这里；渲染失败不吞内容——
    // AiMermaid 会回退显示原始代码块。
    svg = '';
  }
  if (svg && cacheable) {
    if (svgCache.size >= CACHE_LIMIT) svgCache.delete(svgCache.keys().next().value);
    svgCache.set(code, svg);
  }
  return svg;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const PALETTE = ['#3a66e0', '#f59e0b', '#16a34a', '#9333ea'];
const CHART_SERIES_NAME = { bar: '柱状', line: '折线' };
let xyParser = null;

// Mermaid 10.9.3 数字词法不接受指数；派生的轴范围保留 Number 值但展开写法。
function mermaidNumber(value) {
  const [coefficient, exponent] = String(value).split('e');
  if (exponent === undefined) return coefficient;
  const sign = coefficient.startsWith('-') ? '-' : '';
  const unsigned = coefficient.replace(/^-/, '');
  const digits = unsigned.replace('.', '');
  const point = (unsigned.indexOf('.') < 0 ? unsigned.length : unsigned.indexOf('.')) + Number(exponent);
  return sign + (point <= 0 ? `0.${'0'.repeat(-point)}${digits}`
    : point >= digits.length ? digits + '0'.repeat(point - digits.length)
      : `${digits.slice(0, point)}.${digits.slice(point)}`);
}

// 克隆 Jison parser 的 yy：Mermaid db 会按分类数截断/补 undefined，故必须保留
// parser 回调收到的原始 values，先验证，再让官方 renderer 计算轴与绘图区。
function parseXyModel(content) {
  if (!xyParser) return parseXyFallback(content);
  const model = { categories: null, numericX: null, title: '', xTitle: '', yTitle: '', yRange: null, series: [], horizontal: false };
  const parser = Object.create(xyParser);
  parser.yy = {
    setOrientation: value => { model.horizontal = value === 'horizontal'; },
    setXAxisTitle: title => { model.xTitle = title.text; },
    setXAxisBand: items => { model.categories = items.map(item => item.text.trim()); model.numericX = null; },
    setXAxisRangeData: (min, max) => { model.categories = null; model.numericX = [min, max]; },
    setYAxisTitle: title => { model.yTitle = title.text; },
    setYAxisRangeData: (min, max) => { model.yRange = [min, max]; },
    setBarData: (title, values) => model.series.push({ type: 'bar', title: title.text, values }),
    setLineData: (title, values) => model.series.push({ type: 'line', title: title.text, values }),
    setDiagramTitle: title => { model.title = title.trim(); }, setAccTitle() {}, setAccDescription() {},
  };
  try { parser.parse(`${content}\n`); } catch { return null; }
  return validateXyModel(model);
}

function validateXyModel(model) {
  if (!model.series.length || model.series.some(s => !s.values.length || s.values.some(v => !Number.isFinite(v)))) return null;
  if (model.categories && (!model.categories.length || new Set(model.categories).size !== model.categories.length ||
    model.series.some(s => s.values.length !== model.categories.length))) return null;
  if (model.yRange && (model.yRange.some(v => !Number.isFinite(v)) || model.yRange[0] >= model.yRange[1])) return null;
  if (!model.categories) {
    const range = model.numericX || [1, model.series[0].values.length];
    if (range.some(v => !Number.isFinite(v)) || range[0] > range[1]) return null;
    // 10.9.3 用 (max-min+1)/N 生成 numeric-X 点；窄范围/浮点步进会少点。
    // 模拟原算法且至多走 N+1 步，拒绝丢点/停滞，绝不重排范围或补数据。
    for (const { values } of model.series) {
      const step = (range[1] - range[0] + 1) / values.length;
      if (!Number.isFinite(step) || step <= 0) return null;
      let x = range[0], count = 0;
      while (x <= range[1] && count <= values.length) {
        const next = x + step;
        if (next <= x) return null;
        x = next; count++;
      }
      if (count !== values.length || x <= range[1]) return null;
    }
  }
  const counts = {}, seen = {};
  model.series.forEach(s => { counts[s.type] = (counts[s.type] || 0) + 1; });
  model.series.forEach(s => {
    const index = (seen[s.type] = (seen[s.type] || 0) + 1);
    s.name = s.title?.trim() || (model.series.length === 1 ? model.yTitle || CHART_SERIES_NAME[s.type]
      : `${CHART_SERIES_NAME[s.type]}${counts[s.type] > 1 ? index : ''}`);
  });
  return model;
}

// 数据页是同步 computed，首次 lazy load 前仅用保守子集；不额外导入 Mermaid。
// 加载后与查看器共享官方 parser。未知语法/数量不符返回 null，不补空数据。
function parseXyFallback(content) {
  const model = { categories: null, numericX: null, title: '', xTitle: '', yTitle: '', yRange: null, series: [], horizontal: false };
  const statements = content.replace(/%%[^\n]*/g, '').match(/(?:"[^"]*"|\[[\s\S]*?\]|[^;\n])+/g) || [];
  const list = value => (value.match(/"[^"]*"|[^,]+/g) || []).map(s => s.trim().replace(/^"|"$/g, ''));
  for (const statement of statements) {
    const line = statement.trim();
    if (/^xychart-beta\b/.test(line)) { model.horizontal = /\bhorizontal\b/.test(line); continue; }
    if (!line || /^(accTitle|accDescr)\b/.test(line)) continue;
    if (/^title\s+/.test(line)) { model.title = line.replace(/^title\s+/, '').replace(/^"|"$/g, ''); continue; }
    const axis = line.match(/^(x-axis|y-axis)\s+(?:"([^"]*)"\s*)?(.*)$/);
    if (axis) {
      const [, type, title = '', data] = axis;
      if (type === 'x-axis') {
        model.xTitle = title;
        if (/^\[[\s\S]*\]$/.test(data)) { model.categories = list(data.slice(1, -1)); model.numericX = null; }
        else if (/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)\s*-->\s*[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(data)) {
          model.categories = null; model.numericX = data.split(/\s*-->\s*/).map(Number);
        } else return null;
      } else {
        model.yTitle = title;
        if (data) {
          const range = data.split(/\s*-->\s*/).map(Number);
          if (range.length !== 2) return null;
          model.yRange = range;
        }
      }
      continue;
    }
    const series = line.match(/^(bar|line)\s+(?:"([^"]*)"\s*)?\[([\s\S]*)\]$/);
    if (!series) return null;
    const values = series[3].split(',').map(s => s.trim());
    if (values.some(v => !/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(v))) return null;
    model.series.push({ type: series[1], title: series[2] || '', values: values.map(Number) });
  }
  return validateXyModel(model);
}

function editSvg(svgString, edit) {
  const doc = new DOMParser().parseFromString(svgString, 'image/svg+xml');
  if (doc.querySelector('parsererror')) return svgString;
  // getBBox 必须在活文档内测量；不可用时才保守估算。临时宿主不进入产物。
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none';
  const svg = document.importNode(doc.documentElement, true);
  host.appendChild(svg);
  document.body.appendChild(host);
  try {
    edit(svg);
    return new XMLSerializer().serializeToString(svg);
  } finally { host.remove(); }
}

const CJK_CHAR = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/;
function estimateTextWidth(text, fontSize) {
  return [...String(text)].reduce((w, ch) => w + (CJK_CHAR.test(ch) ? fontSize : fontSize * 0.62), 0);
}
function textBox(node) {
  let box;
  try { box = node.getBBox(); } catch { /* 无 SVG 测量 API */ }
  if (!box || !Number.isFinite(box.width) || !box.width || !box.height) {
    const font = parseFloat(node.getAttribute('font-size')) || 16;
    const width = estimateTextWidth(node.textContent, font);
    const anchor = node.getAttribute('text-anchor');
    box = { x: Number(node.getAttribute('x')) - (anchor === 'middle' ? width / 2 : anchor === 'end' ? width : 0),
      y: Number(node.getAttribute('y')) - (node.getAttribute('dominant-baseline') === 'middle' ? font / 2 : 0), width, height: font };
  }
  // 将文字四角按 SVG transform 顺序映射到根坐标，包含水平图/270° 轴标题。
  let corners = [[box.x, box.y], [box.x + box.width, box.y],
    [box.x, box.y + box.height], [box.x + box.width, box.y + box.height]];
  for (let parent = node; parent && parent.tagName.toLowerCase() !== 'svg'; parent = parent.parentElement) {
    const transforms = [...(parent.getAttribute('transform') || '').matchAll(/(translate|rotate|scale|matrix)\(([^)]+)\)/g)].reverse();
    for (const [, type, args] of transforms) {
      const [a, b = type === 'scale' ? a : 0, c = 0, d = 0, e = 0, f = 0] = args.trim().split(/[ ,]+/).map(Number);
      corners = corners.map(([x, y]) => {
        if (type === 'translate') return [x + a, y + b];
        if (type === 'scale') return [x * a, y * b];
        if (type === 'matrix') return [a * x + c * y + e, b * x + d * y + f];
        const angle = a * Math.PI / 180;
        return [(x - b) * Math.cos(angle) - (y - c) * Math.sin(angle) + b,
          (x - b) * Math.sin(angle) + (y - c) * Math.cos(angle) + c];
      });
    }
  }
  const xs = corners.map(([x]) => x), ys = corners.map(([, y]) => y);
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}

function viewerXyConfig(width, height) {
  return { ...INLINE_XYCHART, width, height, titleFontSize: 18,
    xAxis: { labelFontSize: 16, titleFontSize: 15 }, yAxis: { labelFontSize: 16, titleFontSize: 15 } };
}

// 内容尺寸只由字体/数据决定。50% 是 pinned Mermaid 在测轴前锁定的绘图区占比，
// 左轴必须在剩余半幅中容纳完整数值；长旋转标题还需相应的绘图区高度。
function contentXySeed(model) {
  const probe = document.createElementNS(SVG_NS, 'svg');
  const text = createSvgNode(probe, 'text', { 'font-family': '"trebuchet ms", verdana, arial, sans-serif' });
  probe.appendChild(text); probe.style.cssText = 'position:fixed;left:-100000px;visibility:hidden';
  document.body.appendChild(probe);
  try {
    const measure = (value, font = 16) => { text.setAttribute('font-size', String(font)); text.textContent = value; return textBox(text).width; };
    const values = model.series.flatMap(series => series.values);
    const yRange = model.yRange || [Math.min(...values), Math.max(...values)];
    const xLabels = model.categories || (model.numericX || [1, model.series[0].values.length]).map(String);
    const yLabels = yRange.map(String);
    const verticalLabels = model.horizontal ? xLabels : yLabels;
    const horizontalLabels = model.horizontal ? yLabels : xLabels;
    const leftWidth = Math.max(...verticalLabels.map(value => measure(value))) + 22;
    const verticalTitle = model.horizontal ? model.xTitle : model.yTitle;
    const horizontalTitle = model.horizontal ? model.yTitle : model.xTitle;
    const axisWidth = leftWidth + (verticalTitle ? 25 : 0);
    // 48px 给少量数据留可辨的柱组/折线段，24px 是垂直相邻标签的行距；
    // numeric ticks 的数量/完整字符串在第一次官方出图后实测，随后单调扩展。
    const span = Math.max(...horizontalLabels.map(value => measure(value)));
    const count = model.horizontal || !model.categories ? 2 : model.categories.length;
    const plotWidth = Math.max(160, count * 48, (count - 1) * (span + 4) + span, measure(horizontalTitle, 15) + 8);
    const plotHeight = Math.max(160, model.horizontal && model.categories ? model.categories.length * 24 : 0, measure(verticalTitle, 15) + 8);
    const titleHeight = model.title ? 28 : 0;
    const horizontalHeight = 32 + (horizontalTitle ? 25 : 0);
    return { width: Math.ceil(Math.max(axisWidth * 2 + 8, axisWidth + plotWidth, measure(model.title, 18) + 12, span * 5 + 8)),
      height: Math.ceil(Math.max((titleHeight + horizontalHeight) * 2 + 8, titleHeight + horizontalHeight + plotHeight)) };
  } finally { probe.remove(); }
}

const CONTENT_PADDING = 2;
function normalizeIntrinsicSvg(svg, width, height) {
  svg.setAttribute('width', String(width)); svg.setAttribute('height', String(height));
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.style.width = `${width}px`; svg.style.height = `${height}px`; svg.style.maxWidth = 'none';
}

// 检查完整生成刻度（不删除任何 label/tick）与全部标题。局部间距不足以实测比例
// 扩展对应维度；缺轴说明 Mermaid 半幅预留不足，同样扩展后重新跑官方布局。
function measureContentGrowth(svg, model, width, height) {
  let nextWidth = width, nextHeight = height;
  const grow = (dimension, ratio = 1.5) => {
    if (dimension) nextHeight = Math.max(nextHeight, Math.ceil(height * ratio + 8));
    else nextWidth = Math.max(nextWidth, Math.ceil(width * ratio + 8));
  };
  const categoryAxis = model.horizontal ? '.left-axis' : '.bottom-axis';
  const axes = model.horizontal ? [['.top-axis', 0], ['.left-axis', 1]] : [['.bottom-axis', 0], ['.left-axis', 1]];
  for (const [selector, dimension] of axes) {
    const items = axisTicks(svg, selector, dimension);
    const ticks = svg.querySelectorAll(`${selector} .ticks path`);
    const expected = selector === categoryAxis && model.categories ? model.categories.length : ticks.length;
    if (!items.length || items.length !== expected || items.length !== ticks.length) { grow(dimension); grow(1 - dimension); continue; }
    if (selector === categoryAxis && model.categories && items.some((item, i) => item.label.textContent !== model.categories[i])) throw new Error('Incomplete categories');
    const measured = items.map(item => ({ ...item, box: textBox(item.label) })).sort((a, b) => a.position - b.position);
    for (let i = 1; i < measured.length; i++) {
      const a = measured[i - 1], b = measured[i];
      const required = dimension ? a.box.y + a.box.height - a.position + b.position - b.box.y + 4
        : a.box.x + a.box.width - a.position + b.position - b.box.x + 4;
      const distance = b.position - a.position;
      if (!(distance > 0)) throw new Error('Invalid tick positions');
      if (required > distance + 0.01) grow(dimension, required / distance);
    }
  }
  for (const [selector, title, dimension] of [['.chart-title', model.title, 0],
    [categoryAxis + ' .title', model.xTitle, model.horizontal ? 1 : 0],
    [(model.horizontal ? '.top-axis' : '.left-axis') + ' .title', model.yTitle, model.horizontal ? 0 : 1]]) {
    if (title && !svg.querySelector(`${selector} text`)) { grow(dimension); grow(1 - dimension); }
  }
  const boxes = [...svg.querySelectorAll('.main text')].map(textBox);
  for (const box of boxes) {
    if (![box.x, box.y, box.width, box.height].every(Number.isFinite)) throw new Error('Invalid text bounds');
    const overflowX = Math.max(0, -box.x, box.x + box.width - width);
    const overflowY = Math.max(0, -box.y, box.y + box.height - height);
    // 初始化/最终字体可能有不随尺寸消失的亚像素差，最终会真实追加外沿留白。
    // 仅在该留白可容纳时停止增长，不靠隐藏 overflow 或缩略文字通过检查。
    if (overflowX > CONTENT_PADDING) grow(0, Math.max(1.1, 1 + 2 * overflowX / width));
    if (overflowY > CONTENT_PADDING) grow(1, Math.max(1.1, 1 + 2 * overflowY / height));
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) + 0.01 &&
      Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y) + 0.01) {
      grow(0, 1.2); grow(1, 1.2);
    }
  }
  return { width: nextWidth, height: nextHeight };
}

async function renderContentXy(mermaid, renderId, content, model, legend) {
  const host = document.createElement('div');
  host.className = 'ai-mermaid-content-probe';
  host.style.cssText = 'position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none';
  document.body.appendChild(host);
  try {
    let { width, height } = contentXySeed(model);
    // 有界的测量→单调扩展→官方重渲染，不使用窗口大小或「放大后抽稀」。
    for (let attempt = 0; attempt < 10; attempt++) {
      host.style.width = `${width}px`; host.style.height = `${height}px`;
      mermaid.initialize({ ...BASE_CONFIG, xyChart: viewerXyConfig(width, height) });
      const output = await mermaid.render(renderId, content, host);
      const doc = new DOMParser().parseFromString(sanitizeMermaidSvg(output.svg || ''), 'image/svg+xml');
      if (doc.querySelector('parsererror') || doc.documentElement.tagName !== 'svg') throw new Error('Invalid SVG');
      host.replaceChildren(document.importNode(doc.documentElement, true));
      const svg = host.firstElementChild;
      normalizeIntrinsicSvg(svg, width, height);
      const next = measureContentGrowth(svg, model, width, height);
      if (next.width !== width || next.height !== height) { width = next.width; height = next.height; continue; }
      fixViewerPlots(svg, model);
      const main = svg.querySelector('.main');
      main.setAttribute('transform', `translate(${CONTENT_PADDING},${CONTENT_PADDING})`);
      width += CONTENT_PADDING * 2; height += CONTENT_PADDING * 2;
      normalizeIntrinsicSvg(svg, width, height);
      if (legend) {
        const layout = measureLegend(model, width);
        appendLegend(svg, model, layout, height, height + layout.height);
        // background 在平移后的 main 内，不再按根总高度延伸到外沿之外。
        svg.querySelector('.background')?.setAttribute('height', String(height + layout.height - CONTENT_PADDING * 2));
        appendLinePoints(svg);
        normalizeIntrinsicSvg(svg, width, height + layout.height);
      }
      return sanitizeMermaidSvg(new XMLSerializer().serializeToString(svg));
    }
    throw new Error('Content layout did not converge');
  } finally { host.remove(); }
}

function pathPoints(path) {
  return [...(path?.getAttribute('d') || '').matchAll(/[ML]\s*([+-]?(?:\d*\.)?\d+(?:e[+-]?\d+)?)[ ,]+([+-]?(?:\d*\.)?\d+(?:e[+-]?\d+)?)/gi)]
    .map(m => [Number(m[1]), Number(m[2])]);
}
function axisTicks(svg, selector, dimension) {
  const labels = [...svg.querySelectorAll(`${selector} .label text`)];
  const ticks = [...svg.querySelectorAll(`${selector} .ticks path`)];
  return labels.map((label, i) => ({ label, tick: ticks[i], value: Number(label.textContent),
    position: pathPoints(ticks[i])[0]?.[dimension] ?? (() => {
      const move = (label.getAttribute('transform') || '').match(/translate\(\s*([\d.eE+-]+)[ ,]+([\d.eE+-]+)\s*\)/);
      return move ? Number(move[dimension + 1]) : Number(label.getAttribute(dimension ? 'y' : 'x'));
    })() }));
}

function thinMeasuredAxes(svg) {
  const viewBox = (svg.getAttribute('viewBox') || '').trim().split(/\s+/).map(Number);
  for (const [selector, dimension] of [['.bottom-axis', 0], ['.top-axis', 0], ['.left-axis', 1]]) {
    const items = axisTicks(svg, selector, dimension).map(item => {
      let box = textBox(item.label);
      // 真实字体可能略宽于 Mermaid 初始化测量；横轴端点贴边时仅移动文字，
      // 不移动刻度/数据点。先约束完整盒到画布再做碰撞决策。
      if (!dimension && Number.isFinite(viewBox[2]) && box.width <= viewBox[2] - 4) {
        const x = Math.max(viewBox[0] + 2, Math.min(viewBox[0] + viewBox[2] - box.width - 2, box.x));
        const offset = x - box.x;
        if (offset) { item.label.setAttribute('x', String(Number(item.label.getAttribute('x')) + offset)); box = { ...box, x }; }
      }
      return { ...item, start: dimension ? box.y : box.x, end: dimension ? box.y + box.height : box.x + box.width };
    }).sort((a, b) => a.position - b.position);
    if (items.length < 2) continue;
    const separated = (a, b) => a.end + 4 <= b.start;
    const last = items[items.length - 1];
    // 不从 viewBox 百分比猜可用空间；直接用实际文本盒与实际刻度位置。
    // 首尾能共存时必保；空间连两个完整标签都放不下时保末端，而非保留碰撞。
    const keep = [last];
    if (separated(items[0], last)) {
      keep.unshift(items[0]);
      for (const item of items.slice(1, -1)) {
        if (separated(keep[keep.length - 2], item) && separated(item, last)) keep.splice(keep.length - 1, 0, item);
      }
    }
    const retained = new Set(keep);
    items.forEach(item => { if (!retained.has(item)) { item.label.remove(); item.tick?.remove(); } });
  }
}

/** 查看器专用：实测 SVG 标签盒碰撞后删除对应标签/刻度，保留所有数据点。 */
export function thinAxisLabels(svgString) {
  if (!/bottom-axis|left-axis|top-axis/.test(svgString)) return svgString;
  return editSvg(svgString, thinMeasuredAxes);
}

function fixViewerPlots(svg, model) {
  const valueAxis = model.horizontal ? '.top-axis' : '.left-axis';
  const dimension = model.horizontal ? 0 : 1;
  const ticks = axisTicks(svg, valueAxis, dimension).filter(t => Number.isFinite(t.value) && Number.isFinite(t.position));
  const first = ticks[0], last = [...ticks].reverse().find(t => t.value !== first?.value);
  const bars = model.series.filter(s => s.type === 'bar');
  let scale, baseline;
  if (bars.length) {
    if (!first || !last) throw new Error('Missing measurable value axis');
    scale = value => first.position + (value - first.value) * (last.position - first.position) / (last.value - first.value);
    const domain = model.yRange || [Math.min(...ticks.map(t => t.value)), Math.max(...ticks.map(t => t.value))];
    baseline = scale(Math.max(Math.min(...domain), Math.min(Math.max(...domain), 0)));
  }
  let barIndex = 0;
  model.series.forEach((series, index) => {
    const group = svg.querySelector(`.plot .${series.type}-plot-${index}`);
    if (!group) throw new Error('Missing plot');
    if (series.type === 'line') {
      if (pathPoints(group.querySelector('path')).length !== series.values.length) throw new Error('Incomplete line data');
      return;
    }
    const rects = [...group.querySelectorAll('rect')];
    if (rects.length !== series.values.length) throw new Error('Incomplete bar data');
    rects.forEach((rect, i) => {
      const categoryAttr = model.horizontal ? 'y' : 'x', sizeAttr = model.horizontal ? 'height' : 'width';
      const valueAttr = model.horizontal ? 'x' : 'y', extentAttr = model.horizontal ? 'width' : 'height';
      const span = Number(rect.getAttribute(sizeAttr));
      const center = Number(rect.getAttribute(categoryAttr)) + span / 2;
      const slot = span / bars.length;
      rect.setAttribute(categoryAttr, String(center - span / 2 + barIndex * slot + (bars.length > 1 ? slot * 0.05 : 0)));
      rect.setAttribute(sizeAttr, String(slot * (bars.length > 1 ? 0.9 : 1)));
      const endpoint = scale(series.values[i]);
      // 显式域以外的数据由显示域裁切，不篡改数据页数值。
      const domain = model.yRange;
      const visible = domain ? scale(Math.max(Math.min(...domain), Math.min(Math.max(...domain), series.values[i]))) : endpoint;
      rect.setAttribute(valueAttr, String(Math.min(visible, baseline)));
      rect.setAttribute(extentAttr, String(Math.abs(visible - baseline)));
    });
    barIndex++;
  });
  // 保留系列索引/配色/图例顺序，只改变遮挡层级：所有 line 永远在所有 bar 上方。
  [...svg.querySelectorAll('.plot > g')].filter(group => /^line-plot-/.test(group.getAttribute('class') || ''))
    .forEach(group => group.parentNode.appendChild(group));
}

function createSvgNode(svg, tag, attributes = {}, text) {
  const node = svg.ownerDocument.createElementNS(SVG_NS, tag);
  Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, String(value)));
  if (text !== undefined) node.textContent = text;
  return node;
}
function measureLegend(model, width) {
  const probe = document.createElementNS(SVG_NS, 'svg');
  const text = createSvgNode(probe, 'text', { 'font-size': 12, 'font-family': 'sans-serif' });
  probe.appendChild(text); probe.style.cssText = 'position:fixed;left:-100000px;visibility:hidden';
  document.body.appendChild(probe);
  try {
    const measure = value => { text.textContent = value; return textBox(text).width; };
    const rows = [[]], maxWidth = width - 24;
    if (maxWidth < 40) throw new Error('Insufficient legend width');
    let used = 0;
    model.series.forEach((series, index) => {
      const lines = [''];
      for (const character of series.name) {
        const last = lines.length - 1;
        if (lines[last] && measure(lines[last] + character) > maxWidth - 25) lines.push(character);
        else lines[last] += character;
      }
      const itemWidth = 25 + Math.max(...lines.map(measure));
      if (used && used + 16 + itemWidth > maxWidth) { rows.push([]); used = 0; }
      rows[rows.length - 1].push({ index, lines, width: itemWidth });
      used += (used ? 16 : 0) + itemWidth;
    });
    return { rows, height: 16 + rows.reduce((height, row) => height + Math.max(...row.map(item => item.lines.length)) * 16 + 8, 0), width };
  } finally { probe.remove(); }
}
function appendLegend(svg, model, layout, chartHeight, totalHeight) {
  svg.setAttribute('viewBox', `0 0 ${layout.width} ${totalHeight}`);
  svg.setAttribute('height', String(totalHeight));
  svg.style.maxWidth = `${layout.width}px`;
  svg.querySelector('.background')?.setAttribute('height', String(totalHeight));
  const legend = createSvgNode(svg, 'g', { class: 'ai-legend', 'font-family': 'sans-serif' });
  let y = chartHeight + 8;
  layout.rows.forEach(row => {
    const rowWidth = row.reduce((sum, item) => sum + item.width, 0) + (row.length - 1) * 16;
    let x = (layout.width - rowWidth) / 2;
    row.forEach(item => {
      const series = model.series[item.index];
      const group = createSvgNode(svg, 'g', { class: 'ai-legend-item' });
      group.appendChild(createSvgNode(svg, series.type === 'line' ? 'path' : 'rect', series.type === 'line'
        ? { d: `M ${x},${y + 7} L ${x + 13},${y + 7}`, stroke: PALETTE[item.index % PALETTE.length], 'stroke-width': 3 }
        : { x, y: y + 1, width: 13, height: 13, rx: 3, fill: PALETTE[item.index % PALETTE.length] }));
      item.lines.forEach((line, i) => group.appendChild(createSvgNode(svg, 'text',
        { x: x + 25, y: y + i * 16, 'font-size': 12, 'dominant-baseline': 'text-before-edge', fill: '#333' }, line)));
      legend.appendChild(group); x += item.width + 16;
    });
    y += Math.max(...row.map(item => item.lines.length)) * 16 + 8;
  });
  svg.appendChild(legend);
}

/**
 * 图表标题提取（查看器顶栏）：取首个 title "..."；无则空串。
 * @param {unknown} code
 * @returns {string}
 */
export function extractChartTitle(code) {
  if (typeof code !== 'string') return '';
  return (prepareMermaidCode(code).match(/^\s*title\s+"([^"]+)"/m) || [])[1] || '';
}

/** 已有 SVG 的独立图例区扩展；renderMermaidSvg 会预留该区以维持查看器指定总尺寸。 */
export function injectSeriesLegend(svgString, code) {
  if (parseMermaidDiagramType(code) !== 'xychart') return svgString;
  const model = parseXyModel(prepareMermaidCode(code));
  if (!model) return svgString;
  return editSvg(svgString, svg => {
    if (svg.querySelector('.ai-legend')) return;
    const [, , width, height] = svg.getAttribute('viewBox').trim().split(/\s+/).map(Number);
    const layout = measureLegend(model, width);
    appendLegend(svg, model, layout, height, height + layout.height);
  });
}

function appendLinePoints(svg) {
  svg.querySelectorAll('[class*="line-plot"] path').forEach(path => {
    const parent = path.parentNode;
    if (parent.querySelector('circle')) return;
    const color = path.getAttribute('stroke') || PALETTE[0];
    pathPoints(path).forEach(([x, y]) => parent.appendChild(createSvgNode(svg, 'circle',
      { cx: x, cy: y, r: 4.5, fill: color, stroke: '#fff', 'stroke-width': 1.5 })));
  });
}

/** 折线圆点复用官方 path 数据坐标，不猜测或增补数据。 */
export function addLineDataPoints(svgString) {
  return editSvg(svgString, appendLinePoints);
}

/**
 * 从 xychart / pie 代码解析数据表（查看器「数据」页）。
 * xychart → { columns: [x轴名, ...系列名], rows: [[分类, 各系列值], ...] }
 * pie → { columns: ['项目', '数值'], rows: [[名, 值], ...] }
 * 结构图 / 数值 x 轴 / 解析不出 → null（调用方回退显示原始代码）。
 * @param {unknown} code
 * @returns {{columns: string[], rows: string[][]}|null}
 */
export function parseChartTable(code) {
  if (typeof code !== 'string') return null;
  const content = prepareMermaidCode(code);
  const type = parseMermaidDiagramType(content);
  const unquote = s => s.trim().replace(/^["']|["']$/g, '');
  if (type === 'pie') {
    const rows = [...content.matchAll(/"([^"]+)"\s*:\s*(-?[\d.]+)/g)].map(m => [m[1], m[2]]);
    return rows.length ? { columns: ['项目', '数值'], rows } : null;
  }
  if (type !== 'xychart') return null;
  const model = parseXyModel(content);
  if (!model?.categories) return null;
  return {
    columns: [model.xTitle || '分类', ...model.series.map(s => s.name)],
    rows: model.categories.map((category, i) => [category, ...model.series.map(s => String(s.values[i]))]),
  };
}

export default { parseMermaidDiagramType, prepareMermaidCode, renderMermaidSvg, thinAxisLabels, injectSeriesLegend, addLineDataPoints, parseChartTable, extractChartTitle, MERMAID_DIAGRAM_TYPES };
