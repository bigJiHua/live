# 环境配置与接手启动

需要 Node.js 22.12+（或 24）与 npm。进入 Web 仓库根目录：

```powershell
npm install
Copy-Item .env.example .env  # 仅首次、.env 不存在时执行
npm run env:check
npm run dev
```

模板与 Node API 配套：

| Web 配置 | 含义 / 配套项 |
|---|---|
| `VITE_PORT=5173` | 前端端口；API `FRONTEND_URL=http://localhost:5173` |
| `VITE_SITE_URL=http://localhost:5173` | 站点地址；正确变量名是 `VITE_SITE_URL` |
| `VITE_API_BASE_URL=http://localhost:7788` | Vite `/api/v1` 代理目标，API `PORT=7788`；只填协议+主机+端口，不能附带 `/api` 或 `/api/v1` |
| `VITE_FILE_BASE_URL=http://localhost:7788/api/public` | 文件地址；生产可用同源 `/api/public` |
| `VITE_APP_DEMO=false` | 新部署默认关闭演示模式 |
| `VITE_CSP=` | 开发留空，生产由已入库的 `.env.production` 提供 CSP |

API 默认模板 `7788`，Go 默认 `7777`。更换后端或端口时同时修改 API 地址和文件地址；API 配置、数据库准备与 AI 接入见配套 API 仓库的 `ENV_SETUP.md`。先启动 API，再打开 Web；基础检查不代替 API 连通性和登录验收。

## 加载顺序与生产

Vite 优先级从高到低为：已有进程环境变量 > `.env.[mode].local` > `.env.[mode]` > `.env.local` > `.env`。`npm run dev` 默认 development，`npm run build` 默认 production；`--mode staging` 使用 staging 文件。修改后需重启开发服务或重新构建。

真实 `.env`、`.env.development`、`*.local` 不入库，`.env.production` 仅保存公开 CSP。生产部署推荐在不入库的 `.env.production.local` 设置：

```ini
VITE_SITE_URL=https://your-domain.example
VITE_API_BASE_URL=https://your-domain.example
VITE_FILE_BASE_URL=/api/public
VITE_APP_DEMO=false
```

把示例域名换成自己的地址，确保反向代理把 `/api/v1` 和 `/api/public` 转发到 API 实际监听端口。生产静态站点不使用 Vite 开发代理；`vite preview` 也不替代生产反向代理。

```powershell
npm run env:check -- --mode production
npm run build
```

Vite 在开发启动和构建时自动检查实际 mode 的配置。缺项、错误端口、带 `/api` 的代理目标、生产缺 CSP 或演示账密进入构建环境，会报变量名并停止。检查不打印任何配置值。

所有 `VITE_*` 都可能进入公开产物，不能保存 API Key、JWT 密钥或真实账号密码。需要本地演示预填时，只放 `.env.development`，并确认该 mode 是开发用途；生产检查拒绝 `VITE_LOGIN_USERNAME/PASSWORD`。AI Key 在后端数据库保存，不在 Web env 配置。

## 更新与故障排查

测试路径遵循根 `agent.md`：测试文件、截图与临时数据禁止 C 盘。`npm run test:ai/test:env/test:money/test:ui` 通过 `--import ./tools/test-temp.mjs` 在启动阶段将 TEMP/TMP/TMPDIR 设置到工作区 `temp/api-tools-oneoff/test-runtime/web/temp`；直接执行其他 Node 测试也需加相同导入，不能沿用系统默认 C 临时目录。

更新时保留本地值，将新增项补入自己的 `.env`。新增或改名变量应同步 `.env.example` 并运行 `npm run env:check:example`，工具检查源码和 HTML 使用的变量是否遗漏；可选项用注释说明。

页面打开但接口失败时，检查 API 是否已启动、`VITE_API_BASE_URL` 端口是否与 API `PORT` 一致，及代理目标是否误加了 `/api`。文件加载失败检查 `VITE_FILE_BASE_URL`；HTTPS 页面应使用 HTTPS 文件地址或同源 `/api/public`。换前端端口后同步后端 `FRONTEND_URL` / `CORS_EXTRA_ORIGINS`，防止 CORS 拒绝。
