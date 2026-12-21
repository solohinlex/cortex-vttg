/**
 * Локальная установка системы в папку данных VTTG.
 *
 * Использование:
 *   npm run install:local
 *   npm run install:local -- --skip-build
 *   npm run install:local -- --data "/путь/к/данным VTTG"
 *
 * Корень данных также можно задать переменной окружения VTTG_DATA_DIR.
 * Папка данных определяется по указателю `~/.config/VTTG/data-location.json`
 * (Linux), а если его нет — используется домашняя папка конфигурации VTTG.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DIST = path.join(ROOT, 'dist');
const SYSTEM_ID = JSON.parse(readFileSync(path.join(ROOT, 'system.json'), 'utf-8')).id;

function fail(message) {
  console.error(`\n[install-local] ${message}\n`);
  process.exit(1);
}

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  if (result.status !== 0) {
    fail(`шаг "${command} ${args.join(' ')}" не прошёл — установка остановлена`);
  }
}

function readJson(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf-8'));
  } catch {
    return null;
  }
}

function resolveDataPath(explicit) {
  if (explicit) {
    return explicit;
  }

  if (process.env.VTTG_DATA_DIR) {
    return process.env.VTTG_DATA_DIR;
  }

  const home = os.homedir();
  const candidates = [
    path.join(home, '.config', 'VTTG'),
    path.join(home, 'Library', 'Application Support', 'VTTG'),
    path.join(process.env.APPDATA ?? path.join(home, 'AppData', 'Roaming'), 'VTTG'),
  ];

  for (const base of candidates) {
    const pointer = readJson(path.join(base, 'data-location.json'));

    if (pointer?.path) {
      return pointer.path;
    }
  }

  return path.join(home, '.config', 'VTTG');
}

const args = process.argv.slice(2);
const skipBuild = args.includes('--skip-build');
const dataIndex = args.indexOf('--data');
const explicitData = dataIndex === -1 ? undefined : args[dataIndex + 1];

if (dataIndex !== -1 && !explicitData) {
  fail('у флага --data не указан путь');
}

if (!skipBuild) {
  run('npm', ['run', 'build']);
}

if (!existsSync(path.join(DIST, 'client.js')) || !existsSync(path.join(DIST, 'index.js'))) {
  fail('dist/ не собран: выполните npm run build или уберите --skip-build');
}

const dataPath = resolveDataPath(explicitData);
const systemsDir = path.join(dataPath, 'systems');
const target = path.join(systemsDir, SYSTEM_ID);

mkdirSync(systemsDir, { recursive: true });

if (existsSync(target)) {
  rmSync(target, { recursive: true, force: true });
}

cpSync(DIST, target, { recursive: true });

console.log(`\n[install-local] система ${SYSTEM_ID} установлена в:\n  ${target}`);
console.log('\nДальше:');
console.log('  1. Откройте VTTG → раздел «Системы» → обновите список.');
console.log('  2. Нажмите «Доверять коду» у системы Cortex Prime.');
console.log('  3. Создайте мир с системой Cortex Prime и персонажа.');
console.log('  После правки серверной части (index.js/rules.js) перезапустите мир.\n');
