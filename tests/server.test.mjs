import test from 'node:test';
import assert from 'node:assert/strict';
import { CortexPrimeSystem } from '../index.js';

function createFakeApi({ enabled = true, current = undefined } = {}) {
  const state = { current };
  const writes = [];

  return {
    writes,
    api: {
      settings: {
        get(key) {
          return key === 'doomPool' ? enabled : undefined;
        },
      },
      records: {
        get() {
          return state.current;
        },
        set(scope, ownerId, value, visibility) {
          state.current = value;
          writes.push({ scope, ownerId, value, visibility });
          return { scope, ownerId, value, visibility };
        },
      },
    },
  };
}

test('настройки и счётчики системы', () => {
  const system = new CortexPrimeSystem();
  const settings = system.getSystemSettings();

  assert.equal(settings.length, 1);
  assert.equal(settings[0].key, 'doomPool');
  assert.equal(settings[0].default, false);
  assert.equal(settings[0].playerReadable, true);

  const counters = system.getWorldCounters();

  assert.equal(counters.length, 1);
  assert.equal(counters[0].key, 'gmPlotPoints');
  assert.equal(counters[0].visibility, 'gm');
  assert.equal(counters[0].editors, 'gm');
});

test('handleClientEvent: хитчи добавляют d6 в Doom Pool', () => {
  const { api, writes } = createFakeApi({ current: { dice: ['d8'] } });
  const system = new CortexPrimeSystem();

  system.init(api);
  const result = system.handleClientEvent({ type: 'doomPool.addHitches', amount: 2 });

  assert.deepEqual(result, []);
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0], {
    scope: 'world',
    ownerId: 'cortex-prime',
    value: { dice: ['d8', 'd6', 'd6'] },
    visibility: 'all',
  });
});

test('handleClientEvent: без записи стартует с 2d6', () => {
  const { api, writes } = createFakeApi();
  const system = new CortexPrimeSystem();

  system.init(api);
  system.handleClientEvent({ type: 'doomPool.addHitches', amount: 1 });

  assert.deepEqual(writes[0].value, { dice: ['d6', 'd6', 'd6'] });
});

test('handleClientEvent: выключенная фича, неверные события и лимиты', () => {
  const disabled = createFakeApi({ enabled: false });
  const systemDisabled = new CortexPrimeSystem();

  systemDisabled.init(disabled.api);
  systemDisabled.handleClientEvent({ type: 'doomPool.addHitches', amount: 2 });
  assert.equal(disabled.writes.length, 0);

  const { api, writes } = createFakeApi();
  const system = new CortexPrimeSystem();

  system.init(api);
  system.handleClientEvent({ type: 'doomPool.addHitches', amount: 0 });
  system.handleClientEvent({ type: 'doomPool.addHitches', amount: 31 });
  system.handleClientEvent({ type: 'doomPool.addHitches', amount: 'abc' });
  system.handleClientEvent({ type: 'unknown', amount: 2 });
  system.handleClientEvent(null);
  assert.equal(writes.length, 0);

  system.handleClientEvent({ type: 'doomPool.addHitches', amount: 30 });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].value.dice.length, 32);
});

test('handleClientEvent сохраняет пресет мира в общей записи', () => {
  const worldPreset = { label: 'Мой хак', distinctions: { count: 2 } };
  const { api, writes } = createFakeApi({
    current: { dice: ['d8'], worldPreset },
  });
  const system = new CortexPrimeSystem();

  system.init(api);
  system.handleClientEvent({ type: 'doomPool.addHitches', amount: 1 });

  assert.deepEqual(writes[0].value, {
    dice: ['d8', 'd6'],
    worldPreset,
  });
});

test('пресет мира: шаблон нового актёра и нормализация', () => {
  const worldPreset = {
    label: 'Мой хак',
    distinctions: { label: 'Черты', count: 2 },
    traitSets: [
      {
        id: 'attrs',
        label: 'Атрибуты',
        mode: 'fixed',
        traits: [{ id: 'str', label: 'Сила', die: 'd8' }],
      },
    ],
    trackers: [{ id: 'track', label: 'Трек', count: 3 }],
    fields: [{ id: 'fate', label: 'Судьба', type: 'number', default: 0 }],
  };
  const { api } = createFakeApi({ current: { dice: ['d6', 'd6'], worldPreset } });
  const system = new CortexPrimeSystem();

  system.init(api);
  const actor = system.createDefaultActor();

  assert.equal(actor.system.preset, 'world');
  assert.equal(actor.system.distinctions.length, 2);
  assert.deepEqual(actor.system.worldFixedSets, { attrs: {} });
  assert.deepEqual(actor.system.worldTrackers, { track: 0 });
  assert.equal(actor.system.worldFields.fate, 0);

  actor.system.worldFields = { fate: 4 };
  actor.system.worldFixedSets = { attrs: { str: 'd10' } };
  actor.system.worldTrackers = { track: 2 };

  const normalized = system.normalizeActor({ ...actor, system: actor.system });

  assert.equal(normalized.system.preset, 'world');
  assert.equal(normalized.system.distinctions.length, 2);
  assert.equal(normalized.system.worldFields.fate, 4);
  assert.equal(normalized.system.worldFixedSets.attrs.str, 'd10');
  assert.equal(normalized.system.worldTrackers.track, 2);

  const withoutPreset = new CortexPrimeSystem();

  assert.equal(withoutPreset.createDefaultActor().system.preset, 'custom');
});

test('normalizeActor сохраняет признак НПЦ', () => {
  const system = new CortexPrimeSystem();

  assert.equal(system.normalizeActor({ name: 'Гоблин', system: { isNpc: true } }).system.isNpc, true);
  assert.equal(system.normalizeActor({ name: 'Герой', system: {} }).system.isNpc, false);
  assert.equal(system.createDefaultActor().system.preset, 'custom');
});
