/**
 * Сборка релизного zip системы для публикации по ссылке на манифест.
 *
 * Использование:
 *   npm run pack
 *   npm run pack -- --skip-build
 *
 * Результат: release/cortex-prime-<version>.zip с system.json в корне архива.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DIST = path.join(ROOT, 'dist');
const RELEASE = path.join(ROOT, 'release');

function fail(message) {
  console.error(`\n[pack] ${message}\n`);
  process.exit(1);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    ...options,
  });

  if (result.status !== 0) {
    fail(`шаг "${command} ${args.join(' ')}" завершился с кодом ${result.status}`);
  }
}

const args = process.argv.slice(2);
const skipBuild = args.includes('--skip-build');

if (!skipBuild) {
  run('npm', ['run', 'build']);
}

const systemPath = path.join(ROOT, 'system.json');
const system = JSON.parse(readFileSync(systemPath, 'utf-8'));

if (!system.id || !system.version) {
  fail('в system.json нет id или version');
}

const requiredDistFiles = [
  'system.json',
  'client.js',
  'client.css',
  'index.js',
  'rules.js',
  'package.json',
  'src/shared/index.js',
  'data/srd/manifest.json',
];

for (const file of requiredDistFiles) {
  if (!existsSync(path.join(DIST, file))) {
    fail(`в dist/ нет обязательного файла: ${file} (выполните npm run build)`);
  }
}

const distSystem = JSON.parse(readFileSync(path.join(DIST, 'system.json'), 'utf-8'));

if (distSystem.id !== system.id || distSystem.version !== system.version) {
  fail('system.json в dist/ не совпадает с корневым — пересоберите проект');
}

const zipName = `cortex-prime-${system.version}.zip`;
const zipPath = path.join(RELEASE, zipName);

mkdirSync(RELEASE, { recursive: true });

if (existsSync(zipPath)) {
  rmSync(zipPath, { force: true });
}

// zip должен быть доступен в PATH (на Linux обычно входит в пакет zip).
run('zip', ['-r', '-q', zipPath, '.'], { cwd: DIST });

if (!existsSync(zipPath)) {
  fail(`архив не создан: ${zipPath}`);
}

const sizeKb = Math.round(statSync(zipPath).size / 1024);

console.log(`\n[pack] релизный архив готов: ${path.relative(ROOT, zipPath)} (${sizeKb}KB)`);
console.log(`[pack] id: ${system.id}, версия: ${system.version}`);
console.log(`[pack] download (в system.json): ${system.download ?? '— не задан —'}`);
console.log(`[pack] manifest (в system.json): ${system.manifest ?? '— не задан —'}\n`);
