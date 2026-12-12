// APP 离线 WebView 专用启动入口（与 src/main.js 刻意分化，勿互相同步）
// 差异：无 PWA / 无 antiHijack / 无主站路由守卫（登录态由原生桥注入），
//       路由只挂 AI 相关页 + 返回/登录失效桥接页，不引入 MainLayout（无 tabbar/顶栏）。
import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { createRouter, createWebHistory } from 'vue-router';
import App from '@/App.vue';

import Vant from 'vant';
import { Lazyload } from 'vant';
import { setToastDefaultOptions } from '@/utils/toast';
import 'vant/lib/index.css';
import '@/assets/css/style.css';

import AppButton from '@/components/base/AppButton.vue';
import AppTag from '@/components/base/AppTag.vue';
import AppCell from '@/components/base/AppCell.vue';
import AppForm from '@/components/base/AppForm.vue';
import AppField from '@/components/base/AppField.vue';
import AppPopup from '@/components/base/AppPopup.vue';
import AppDialog from '@/components/base/AppDialog.vue';
import AppGrid from '@/components/base/AppGrid.vue';
import AppGridItem from '@/components/base/AppGridItem.vue';

import Assistant from '@/views/AI/Assistant.vue';
import ModelSettings from '@/views/AI/ModelSettings.vue';
import BudgetSettings from '@/views/AI/BudgetSettings.vue';
import Personalization from '@/views/AI/Personalization.vue';
import EmbedBack from './EmbedBack.vue';
import EmbedSessionExpired from './EmbedSessionExpired.vue';

// 只挂 AI 域路由：主站 map.js 的全量路由不进离线包。
// /finance 是 Assistant.vue 返回箭头的目标 → 桥接回原生；
// /login、/429 是请求层 forceLogin / 限流的硬跳转目标 → 桥接页兜底。
const router = createRouter({
  history: createWebHistory('/'),
  routes: [
    { path: '/', redirect: '/ai' },
    { path: '/ai', name: 'AiAssistant', component: Assistant, meta: { title: '财务助手' } },
    { path: '/ai/model-settings', name: 'AiModelSettings', component: ModelSettings, meta: { title: 'AI 模型设置' } },
    { path: '/ai/budget-settings', name: 'AiBudgetSettings', component: BudgetSettings, meta: { title: '额度与超时' } },
    { path: '/ai/personalization', name: 'AiPersonalization', component: Personalization, meta: { title: 'AI 个性化' } },
    { path: '/finance', name: 'EmbedBack', component: EmbedBack },
    { path: '/login', name: 'EmbedLogin', component: EmbedSessionExpired },
    { path: '/429', name: 'Embed429', component: EmbedSessionExpired },
    { path: '/:pathMatch(.*)*', redirect: '/ai' },
  ],
});
router.afterEach((to) => {
  document.title = to.meta.title || '财务助手';
});

// 实测部分 WebView 内核 vh/dvh/根% 恒 0（AVD WebView 149，Chrome 同页正常）：
// 根高度按 innerHeight 写 px（resize 跟随键盘），--embed-vh 供 index.html 弹窗兜底。
function fitRoot() {
  const h = window.innerHeight || document.documentElement.clientHeight;
  if (!h) return;
  const root = document.documentElement;
  root.style.setProperty('--embed-vh', `${h}px`);
  root.style.height = `${h}px`;
  document.body.style.height = `${h}px`;
  const mount = document.getElementById('app');
  if (mount) mount.style.height = `${h}px`;
}
window.addEventListener('resize', fitRoot);
fitRoot();

// van-popup 的内联 height/maxHeight 用视口 %/vh（历史底弹 76%、个性化右弹 100%），
// 同 fitRoot 根因：部分内核视口 %/vh 恒 0 ⇒ 弹层塌成 0「弹不起来」。
// 统一按 innerHeight 改 px，原值存 dataset 供 resize 重算；正常内核改后等价。
const embedPopups = new Set();
function rescuePopup(el) {
  const h = window.innerHeight || document.documentElement.clientHeight;
  if (!h) return;
  if (el.style.maxHeight && !el.dataset.embedMh) el.dataset.embedMh = el.style.maxHeight;
  if (el.style.height && !el.dataset.embedH) el.dataset.embedH = el.style.height;
  const toPx = (v) => {
    const n = parseFloat(v);
    if (Number.isNaN(n)) return null;
    if (v.endsWith('%') || v.endsWith('vh')) return `${Math.round((h * n) / 100)}px`;
    return null;
  };
  const mh = toPx(el.dataset.embedMh || '');
  if (mh) el.style.maxHeight = mh;
  const hh = toPx(el.dataset.embedH || '');
  if (hh) el.style.height = hh;
}
new MutationObserver((muts) => {
  for (const m of muts) for (const n of m.addedNodes) {
    if (n.nodeType !== 1) continue;
    const list = n.matches && n.matches('.van-popup') ? [n] : [];
    if (n.querySelectorAll) list.push(...n.querySelectorAll('.van-popup'));
    for (const p of list) { embedPopups.add(p); rescuePopup(p); }
  }
}).observe(document.body, { childList: true, subtree: true });
window.addEventListener('resize', () => {
  for (const p of embedPopups) {
    if (p.isConnected) rescuePopup(p);
    else embedPopups.delete(p);
  }
});

const app = createApp(App);
app.use(createPinia());
app.use(router);
app.use(Vant);
setToastDefaultOptions({ position: 'top' });

app.component('AppButton', AppButton);
app.component('AppTag', AppTag);
app.component('AppCell', AppCell);
app.component('AppForm', AppForm);
app.component('AppField', AppField);
app.component('AppPopup', AppPopup);
app.component('AppDialog', AppDialog);
app.component('AppGrid', AppGrid);
app.component('AppGridItem', AppGridItem);

app.use(Lazyload, { lazyComponent: true });

app.mount('#app');