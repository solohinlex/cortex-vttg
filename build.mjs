/**
 * Полная сборка папки системы для установки в VTTG.
 *
 * Результат в `dist/`: client.js, client.css, index.js, rules.js, пресеты,
 * system.json и package.json с `"type": "module"`.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, 'dist');

function fail(message) {
  console.error(`\n[build] ${message}\n`);
  process.exit(1);
}

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  if (result.status !== 0) {
    fail(`шаг "${command} ${args.join(' ')}" завершился с кодом ${result.status}`);
  }
}

// 1. Клиент: Vite очищает dist/ и собирает IIFE-бандл client.js + client.css.
run('npx', ['vite', 'build']);

// 2. Серверная часть и общие правила (обычный ESM, без сборки).
if (!existsSync(DIST)) {
  mkdirSync(DIST, { recursive: true });
}

for (const file of ['index.js', 'rules.js', 'system.json']) {
  cpSync(path.join(ROOT, file), path.join(DIST, file));
}

// Общие правила (ядро, пресеты, фичи) нужны серверному index.js в рантайме.
cpSync(path.join(ROOT, 'src', 'shared'), path.join(DIST, 'src', 'shared'), { recursive: true });

// package.json папки системы: Node должен читать index.js как ESM.
writeFileSync(
  path.join(DIST, 'package.json'),
  `${JSON.stringify({ type: 'module', private: true }, null, 2)}\n`,
  'utf-8',
);

// 3. Проверки собранного клиента.
const clientPath = path.join(DIST, 'client.js');

if (!existsSync(clientPath)) {
  fail('не найден dist/client.js — клиентская сборка не удалась');
}

const clientBundle = readFileSync(clientPath, 'utf-8');
const problems = [];

if (!clientBundle.includes('VTTSystems.register')) {
  problems.push('в client.js нет вызова VTTSystems.register');
}

if (/\bprocess\s*\.\s*env\b/.test(clientBundle)) {
  problems.push('в client.js осталось обращение к process.env');
}

if (/from\s*["']@vue\/|require\(["']vue["']\)/.test(clientBundle) && !/globalThis\.Vue/.test(clientBundle)) {
  problems.push('в client.js попала копия Vue вместо globalThis.Vue');
}

if (problems.length > 0) {
  console.error(`\n[build] бандл собран, но НЕ ГОДЕН:\n${problems.map((p) => `  • ${p}`).join('\n')}\n`);
  process.exit(1);
}

const sizes = ['client.js', 'client.css', 'index.js']
  .filter((name) => existsSync(path.join(DIST, name)))
  .map((name) => `${name} ${Math.round(statSync(path.join(DIST, name)).size / 1024)}KB`);

console.log(`[build] готово: ${sizes.join(', ')}`);
