// Use the same mode and precedence as Vite; never print environment values.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { loadEnv } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function sourceFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(file) : /\.(js|vue)$/.test(entry.name) ? [file] : [];
  });
}

export function templateIssues(root = ROOT) {
  const template = fs.readFileSync(path.join(root, '.env.example'), 'utf8');
  const documented = new Set([...template.matchAll(/^\s*#?\s*(VITE_[A-Z0-9_]+)\s*=/gm)].map(match => match[1]));
  const used = new Set();
  for (const file of [path.join(root, 'vite.config.js'), path.join(root, 'index.html'), ...sourceFiles(path.join(root, 'src'))]) {
    const content = fs.readFileSync(file, 'utf8');
    for (const match of content.matchAll(/\b(?:import\.meta\.env|env)\.(VITE_[A-Z0-9_]+)|%(VITE_[A-Z0-9_]+)%/g)) used.add(match[1] || match[2]);
  }
  return [...used].filter(key => !documented.has(key)).sort().map(key => `${key} 尚未写入 .env.example（可选项也须注释说明）`);
}

export function inspectEnvironment(env, { mode = 'development' } = {}) {
  const errors = [], warnings = [];
  const present = key => typeof env[key] === 'string' && env[key].trim() !== '';
  for (const key of ['VITE_PORT', 'VITE_API_BASE_URL', 'VITE_FILE_BASE_URL']) {
    if (!present(key)) errors.push(`${key} 未配置；请复制 .env.example 为 .env 后填写`);
  }
  const port = Number(env.VITE_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) errors.push('VITE_PORT 必须为 1～65535 的整数');
  let api;
  try { api = new URL(env.VITE_API_BASE_URL); } catch (_) {}
  if (!api || !['http:', 'https:'].includes(api.protocol) || api.username || api.password || api.search || api.hash || api.pathname !== '/') {
    errors.push('VITE_API_BASE_URL 必须是服务 origin（协议+主机+端口），不能附带 /api 或 /api/v1');
  }
  const fileValue = String(env.VITE_FILE_BASE_URL || '');
  let files;
  try { files = new URL(fileValue, 'https://env-check.invalid'); } catch (_) {}
  if (!files || (!/^https?:\/\//.test(fileValue) && !/^\/(?!\/)/.test(fileValue)) || files.username || files.password || files.search || files.hash
      || files.pathname.replace(/\/$/, '') !== '/api/public') errors.push('VITE_FILE_BASE_URL 必须指向 http(s)://主机[:端口]/api/public 或同源 /api/public');
  if (present('VITE_APP_DEMO') && !['true', 'false'].includes(env.VITE_APP_DEMO)) errors.push('VITE_APP_DEMO 仅支持 true / false');
  if (mode !== 'development' && (present('VITE_LOGIN_USERNAME') || present('VITE_LOGIN_PASSWORD'))) errors.push('构建环境包含 VITE_LOGIN_USERNAME / VITE_LOGIN_PASSWORD；请仅在 .env.development 放演示账密');
  if (mode === 'production' && !present('VITE_CSP')) errors.push('生产环境缺少 VITE_CSP；请保留 .env.production 或在 .env.production.local 配置');
  if (mode === 'production' && files?.protocol === 'http:') warnings.push('生产文件地址为 HTTP；HTTPS 站点请使用 HTTPS 文件地址或同源 /api/public');
  return { errors, warnings };
}

export function assertEnvironment(env, mode) {
  const { errors, warnings } = inspectEnvironment(env, { mode });
  errors.push(...templateIssues());
  for (const warning of warnings) console.warn(`[env] 提示：${warning}`);
  if (errors.length) throw new Error(`[env] 配置检查失败：\n${errors.map(error => `- ${error}`).join('\n')}\n请按 ENV_SETUP.md 配置后重试。`);
}

export function main(args = process.argv.slice(2)) {
  const example = args.includes('--example');
  const modeIndex = args.indexOf('--mode');
  const mode = modeIndex === -1 ? 'development' : args[modeIndex + 1];
  if (!mode || args.some((arg, index) => !['--example', '--mode'].includes(arg) && !(modeIndex >= 0 && index === modeIndex + 1))
      || (modeIndex !== -1 && String(mode).startsWith('--'))) {
    console.error('[env] 用法：npm run env:check [-- --mode production] 或 npm run env:check:example');
    return 1;
  }
  let env;
  if (example) {
    env = parseEnv(fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8'));
    if (mode === 'production') Object.assign(env, parseEnv(fs.readFileSync(path.join(ROOT, '.env.production'), 'utf8')));
  } else {
    env = { ...loadEnv(mode, ROOT, ''), ...process.env };
  }
  const { errors, warnings } = inspectEnvironment(env, { mode });
  errors.push(...templateIssues());
  for (const warning of warnings) console.warn(`[env] 提示：${warning}`);
  for (const error of errors) console.error(`[env] 错误：${error}`);
  if (errors.length) { console.error('[env] 请按 ENV_SETUP.md 修正；检查不会输出任何配置值。'); return 1; }
  console.log(`[env] ${example ? '.env.example 模板' : 'Web 配置'}检查通过（mode=${mode}，未检查 API 连通性）`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(); } catch (_) {
    console.error('[env] 配置文件读取或检查失败，请检查 .env / .env.example 和 ENV_SETUP.md'); process.exitCode = 1;
  }
}
