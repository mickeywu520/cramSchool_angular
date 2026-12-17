// 部署時輸出 version.json，供已開啟的分頁比對是否有新版（12/17）
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'dist', 'cram-school', 'browser');
if (!existsSync(outDir)) {
  console.error('找不到 dist/cram-school/browser，請先執行 ng build');
  process.exit(1);
}

let hash = 'nogit';
try {
  hash = execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim();
} catch {}

const env = readFileSync(join(root, 'src', 'environments', 'environment.ts'), 'utf8');
const version = env.match(/version:\s*'([^']+)'/)?.[1] ?? '';
const builtAt = new Date().toISOString();
const id = `${hash}-${builtAt}`;

writeFileSync(join(outDir, 'version.json'), JSON.stringify({ id, version, builtAt }, null, 2));
console.log(`version.json: ${id}`);
