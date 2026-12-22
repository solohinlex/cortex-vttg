import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DATA = path.join(ROOT, 'data');
const SRD = path.join(DATA, 'srd');

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf-8'));
}

test('манифест системы подключает компендиум', () => {
  const system = readJson(path.join(ROOT, 'system.json'));

  assert.equal(system.dataPath, './data');
  assert.ok(existsSync(path.join(ROOT, system.dataPath, 'srd', 'manifest.json')));
});

test('корневой манифест пака компендиума', () => {
  const manifest = readJson(path.join(SRD, 'manifest.json'));

  assert.equal(manifest.id, 'cortex-prime-core');
  assert.equal(manifest.readOnly, true);
  assert.ok(typeof manifest.name === 'string' && manifest.name.length > 0);
  assert.ok(Array.isArray(manifest.sections) && manifest.sections.length > 0);
  assert.ok(Array.isArray(manifest.sources) && manifest.sources.length > 0);
  assert.equal(manifest.sources[0].key, 'core');
});

test('секции компендиума: section.json и записи', () => {
  const manifest = readJson(path.join(SRD, 'manifest.json'));
  const sectionNames = manifest.sections.filter((section) => typeof section === 'string');

  assert.ok(sectionNames.length > 0);

  for (const name of sectionNames) {
    const sectionDir = path.join(SRD, name);
    const section = readJson(path.join(sectionDir, 'section.json'));

    assert.equal(section.id, name);
    assert.ok(typeof section.name === 'string' && section.name.length > 0);
    assert.ok(typeof section.icon === 'string' && section.icon.length > 0);
    assert.ok(typeof section.dataKind === 'string' && section.dataKind.length > 0);

    const files = readdirSync(sectionDir).filter((file) => (
      file.endsWith('.json') && file !== 'section.json' && file !== 'manifest.json'
    ));

    assert.ok(files.length > 0, `в секции «${name}» нет ни одной записи`);

    const ids = new Set();

    for (const file of files) {
      const entry = readJson(path.join(sectionDir, file));
      const entityId = file.replace(/\.json$/, '');

      assert.equal(entry.id, entityId, `id не совпадает с именем файла: ${file}`);
      assert.equal(entry.type, section.dataKind);
      assert.ok(typeof entry.name === 'string' && entry.name.length > 0);
      assert.ok(typeof entry.description === 'string' && entry.description.length > 0);
      assert.ok(typeof entry.category === 'string' && entry.category.length > 0);
      assert.equal(entry.sourceKey, 'core');
      assert.equal(entry.isSRD, false);
      assert.equal(entry.isReadOnly, true);
      assert.ok(!ids.has(entry.id), `дублирующийся id: ${entry.id}`);
      ids.add(entry.id);
    }
  }
});

test('глоссарий покрывает ключевые механики Cortex и системы', () => {
  const glossaryDir = path.join(SRD, 'glossary');
  const entries = readdirSync(glossaryDir)
    .filter((file) => file.endsWith('.json') && file !== 'section.json')
    .map((file) => readJson(path.join(glossaryDir, file)));
  const ids = new Set(entries.map((entry) => entry.id));

  for (const id of [
    'dice-rating',
    'dice-pool',
    'roll-result',
    'hitches',
    'opportunities',
    'distinctions',
    'trait-sets',
    'sfx',
    'plot-points',
    'doom-pool',
    'world-preset',
  ]) {
    assert.ok(ids.has(id), `в справочнике нет статьи «${id}»`);
  }

  const categories = new Set(entries.map((entry) => entry.category));

  for (const category of ['Основы', 'Персонаж', 'Мастер', 'В этой системе']) {
    assert.ok(categories.has(category), `нет категории «${category}»`);
  }
});
