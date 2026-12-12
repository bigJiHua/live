import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 在 Node 测试进程启动时设置，所有临时数据只落工作区 D 盘。
export const tempRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../temp/api-tools-oneoff/test-runtime/web/temp');
if (process.platform === 'win32' && /^c:/i.test(tempRoot)) throw new Error('测试临时目录不能放 C 盘');
fs.mkdirSync(tempRoot, { recursive: true });
process.env.TEMP = tempRoot;
process.env.TMP = tempRoot;
process.env.TMPDIR = tempRoot;
