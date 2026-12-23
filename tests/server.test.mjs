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

function createFakeContext({ entity = { id: 'actor-1', name: 'Персонаж' }, canControl = true } = {}) {
  return {
    userId: 'user-1',
    isGameMaster: false,
    getEntity(id) {
      return entity && id === entity.id ? entity : null;
    },
    canControl() {
      return canControl;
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
  const result = system.handleClientEvent(
    { type: 'doomPool.addHitches', amount: 2, actorId: 'actor-1' },
    createFakeContext(),
  );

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
  system.handleClientEvent(
    { type: 'doomPool.addHitches', amount: 1, actorId: 'actor-1' },
    createFakeContext(),
  );

  assert.deepEqual(writes[0].value, { dice: ['d6', 'd6', 'd6'] });
});

test('handleClientEvent: выключенная фича, неверные события и лимиты', () => {
  const disabled = createFakeApi({ enabled: false });
  const systemDisabled = new CortexPrimeSystem();

  systemDisabled.init(disabled.api);
  systemDisabled.handleClientEvent(
    { type: 'doomPool.addHitches', amount: 2, actorId: 'actor-1' },
    createFakeContext(),
  );
  assert.equal(disabled.writes.length, 0);

  const { api, writes } = createFakeApi();
  const system = new CortexPrimeSystem();

  system.init(api);
  system.handleClientEvent({ type: 'doomPool.addHitches', amount: 0, actorId: 'actor-1' }, createFakeContext());
  system.handleClientEvent({ type: 'doomPool.addHitches', amount: 31, actorId: 'actor-1' }, createFakeContext());
  system.handleClientEvent({ type: 'doomPool.addHitches', amount: 'abc', actorId: 'actor-1' }, createFakeContext());
  system.handleClientEvent({ type: 'unknown', amount: 2, actorId: 'actor-1' }, createFakeContext());
  system.handleClientEvent(null, createFakeContext());
  assert.equal(writes.length, 0);

  system.handleClientEvent(
    { type: 'doomPool.addHitches', amount: 30, actorId: 'actor-1' },
    createFakeContext(),
  );
  assert.equal(writes.length, 1);
  assert.equal(writes[0].value.dice.length, 30);
});

test('handleClientEvent: проверка прав через context и общий предел пула', () => {
  const { api, writes } = createFakeApi();
  const system = new CortexPrimeSystem();

  system.init(api);

  // Нет context, чужой персонаж, неизвестная сущность — пул не растёт.
  system.handleClientEvent({ type: 'doomPool.addHitches', amount: 2, actorId: 'actor-1' });
  system.handleClientEvent(
    { type: 'doomPool.addHitches', amount: 2, actorId: 'actor-1' },
    createFakeContext({ canControl: false }),
  );
  system.handleClientEvent(
    { type: 'doomPool.addHitches', amount: 2, actorId: 'foreign-actor' },
    createFakeContext(),
  );
  system.handleClientEvent(
    { type: 'doomPool.addHitches', amount: 2 },
    createFakeContext(),
  );
  system.handleClientEvent(
    { type: 'doomPool.addHitches', amount: 2, actorId: 'actor-1' },
    { userId: 'user-1', isGameMaster: false },
  );

  const throwingContext = {
    getEntity() {
      throw new Error('boom');
    },
    canControl() {
      return true;
    },
  };

  system.handleClientEvent(
    { type: 'doomPool.addHitches', amount: 2, actorId: 'actor-1' },
    throwingContext,
  );
  assert.equal(writes.length, 0);

  // Повторные события упираются в общий предел пула.
  for (let index = 0; index < 5; index += 1) {
    system.handleClientEvent(
      { type: 'doomPool.addHitches', amount: 30, actorId: 'actor-1' },
      createFakeContext(),
    );
  }

  assert.equal(writes.length, 1);
  assert.equal(writes[0].value.dice.length, 30);

  // При полном пуле событие не пишет запись повторно.
  system.handleClientEvent(
    { type: 'doomPool.addHitches', amount: 1, actorId: 'actor-1' },
    createFakeContext(),
  );
  assert.equal(writes.length, 1);
});

test('handleClientEvent сохраняет пресет мира в общей записи', () => {
  const worldPreset = { label: 'Мой хак', distinctions: { count: 2 } };
  const { api, writes } = createFakeApi({
    current: { dice: ['d8'], worldPreset },
  });
  const system = new CortexPrimeSystem();

  system.init(api);
  system.handleClientEvent(
    { type: 'doomPool.addHitches', amount: 1, actorId: 'actor-1' },
    createFakeContext(),
  );

  assert.deepEqual(writes[0].value, {
    dice: ['d8', 'd6'],
    worldPreset,
  });
});

test('пресет мира: отдельная запись и старая запись как запасной вариант', () => {
  const worldPreset = { label: 'Мой хак', distinctions: { count: 2 } };
  const records = new Map();
  const api = {
    settings: { get: () => true },
    records: {
      get(scope, ownerId) {
        return records.get(`${scope}:${ownerId}`);
      },
      set(scope, ownerId, value, visibility) {
        records.set(`${scope}:${ownerId}`, value);
        return { scope, ownerId, value, visibility };
      },
    },
  };
  const system = new CortexPrimeSystem();

  system.init(api);

  // Новая запись: пресет и Doom Pool независимы.
  records.set('world:cortex-prime-preset', { worldPreset });
  records.set('world:cortex-prime', { dice: ['d8', 'd6'] });
  assert.equal(system.createDefaultActor().system.preset, 'world');

  // Старый мир: пресета в новой записи нет, но он лежит рядом с dice.
  records.delete('world:cortex-prime-preset');
  records.set('world:cortex-prime', { dice: ['d8', 'd6'], worldPreset });
  assert.equal(system.createDefaultActor().system.preset, 'world');

  // Новая запись приоритетнее старого поля.
  records.set('world:cortex-prime-preset', { worldPreset: { label: 'Новый', distinctions: { count: 3 } } });
  assert.equal(system.createDefaultActor().system.distinctions.length, 3);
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

test('существа: шаблон, нормализация, валидация и бейдж', () => {
  const system = new CortexPrimeSystem();

  const created = system.normalizeCreature({
    entityType: 'creature',
    name: '  Волк  ',
    system: {
      traits: [
        { id: 't1', label: 'Клыки', die: 'd8' },
        { id: 't2', label: 'Шкура', die: 'd10' },
        { id: 't3', label: 'Хитрость', die: 'd6' },
        { id: 't4', label: 'Нюх', die: 'd8' },
        { id: 't5', label: 'Лишний', die: 'd12' },
      ],
      notes: 'Стая',
    },
  });

  assert.equal(created.name, '  Волк  ');
  assert.equal(created.system.traits.length, 4);
  assert.equal(created.system.notes, 'Стая');
  assert.equal(system.getEntityListBadge(created), 'd8 · d10 · d6 · d8');
  assert.equal(system.getEntityListBadge({ system: {} }), undefined);
  assert.equal(system.getEntityListBadge(null), undefined);

  const template = system.createDefaultCreature();

  assert.equal(template.entityType, 'creature');
  assert.equal(template.system.traits.length, 1);

  const fallback = system.normalizeCreature({ system: null });

  assert.equal(fallback.name, 'Новое существо');
  assert.equal(fallback.system.notes, '');
  assert.equal(system.normalizeCreature('битый'), 'битый');

  assert.doesNotThrow(() => system.validateCreature({ name: 'Волк', system: {} }));
  assert.throws(() => system.validateCreature(null), /Существо должно быть объектом/);
  assert.throws(() => system.validateCreature({ name: '   ', system: {} }), /У существа должно быть имя/);
  assert.throws(() => system.validateCreature({ name: 'Волк', system: null }), /Поле system должно быть объектом/);
});
