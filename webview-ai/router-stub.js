// 离线包专用 '@/router' 替身（仅 vite.config.webview-ai.js 的 alias 引用）。
// 主站 request/core.js 与 fileRequest.js 会 import '@/router'：
// 前者拿到后并不使用，后者只在上传 401 时 push('/login')。
// 这里把 /login 跳转对齐请求层 forceLogin 的硬跳转口径，其余导航静默忽略。
const stub = {
  push(target) {
    const path = typeof target === 'string' ? target : target?.path;
    if (path && String(path).startsWith('/login')) window.location.href = '/login';
  },
  replace() {},
  currentRoute: { value: { path: '/ai', query: {} } },
};

export default stub;