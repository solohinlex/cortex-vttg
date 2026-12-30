import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CortexPrimeSystem } from '../index.js';
import { SYSTEM_VERSION } from '../src/client/consts.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function readJson(file) {
  return JSON.parse(readFileSync(path.join(ROOT, file), 'utf-8'));
}

test('версия системы согласована во всех файлах', () => {
  const system = readJson('system.json');
  const pkg = readJson('package.json');
  const lock = readJson('package-lock.json');

  assert.equal(system.version, pkg.version);
  assert.equal(system.version, lock.version);
  assert.equal(system.version, lock.packages[''].version);
  assert.equal(system.version, SYSTEM_VERSION);
  assert.equal(system.version, new CortexPrimeSystem().version);
});

test('манифест публикации: download и manifest для текущей версии', () => {
  const system = readJson('system.json');

  assert.match(system.download, /^https:\/\//);
  assert.ok(system.download.includes(`/download/v${system.version}/`));
  assert.ok(system.download.endsWith(`/cortex-prime-${system.version}.zip`));
  assert.match(system.manifest, /^https:\/\//);
  assert.ok(system.manifest.includes('/cortex-vttg/'));
  assert.ok(system.manifest.endsWith('/system.json'));
  assert.equal(system.hostContract.version, '2.15.0');
  assert.equal(system.compatibility.minimum, '1.0.225');
  assert.equal(system.compatibility.verified, '1.0.225');
  assert.equal(system.dataPath, './data');
});

test('скрипт упаковки релиза подключён', () => {
  const pkg = readJson('package.json');

  assert.equal(pkg.scripts.pack, 'node scripts/pack-release.mjs');
  assert.ok(existsSync(path.join(ROOT, 'scripts', 'pack-release.mjs')));
});
