/**
 * GitHub Pages 靜態匯出建置腳本
 * 暫時移開僅供本地全棧使用的 API 路由與伺服器排程鉤子，完成 Next.js static export 後自動還原
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const rootDir = process.cwd();
const apiDir = path.join(rootDir, 'src', 'app', 'api');
const apiBackupDir = path.join(rootDir, '.tmp-pages-api-backup');
const instFile = path.join(rootDir, 'src', 'instrumentation.ts');
const instBackupFile = path.join(rootDir, '.tmp-pages-instrumentation.ts');
const outDir = path.join(rootDir, 'out');

function moveIfExists(from, to) {
  if (fs.existsSync(from)) {
    fs.renameSync(from, to);
    return true;
  }
  return false;
}

const movedApi = moveIfExists(apiDir, apiBackupDir);
const movedInst = moveIfExists(instFile, instBackupFile);

try {
  execSync('npx next build', {
    cwd: rootDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      NEXT_PUBLIC_STATIC_MODE: 'true',
    },
  });

  if (fs.existsSync(outDir)) {
    // 防止 GitHub Pages 的 Jekyll 忽略 _next 靜態資源目錄
    fs.writeFileSync(path.join(outDir, '.nojekyll'), '', 'utf8');
    console.log('[build-pages] Static export ready at:', outDir);
  }
} finally {
  if (movedApi) moveIfExists(apiBackupDir, apiDir);
  if (movedInst) moveIfExists(instBackupFile, instFile);
}
