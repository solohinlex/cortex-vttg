import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  addHitchesToDoomPool,
  addDoomDie,
  applyDoomPoolHitches,
  buildSceneRecordScope,
  buildSceneTraitPoolEntries,
  buildCreatureTraitSets,
  createDefaultActorTemplate,
  createDefaultCreature,
  createDefaultCreatureSystem,
  CREATURE_MAX_TRAITS,
  createEmptyWorldPreset,
  formatCreatureBadge,
  normalizeCreatureSystem,
  normalizeCreatureTraits,
  normalizeSceneTraits,
  DEFAULT_DOOM_POOL,
  formatDoomPool,
  hasCriticalDoomPool,
  listPresets,
  LEGACY_WORLD_OWNER_ID,
  MAX_DOOM_POOL_DICE,
  mergeDoomDice,
  normalizeDoomPool,
  removeDoomDie,
  splitDoomDie,
  takeLowestDoomDie,
  buildPoolDice,
  buildPoolFormula,
  collectActorStates,
  collectTraitSets,
  createWorldDefaults,
  computePlotPointChange,
  countHitches,
  distributeRolledDice,
  evaluateCortexSelection,
  isDie,
  normalizeActorSystem,
  normalizeWorldPreset,
  normalizeWorldSystem,
  readWorldPresetFromRecord,
  readWorldPresetFromRecords,
  poolPlotPointCost,
  rollPool,
  stepDownDie,
  stepUpDie,
  suggestRollSelection,
  summarizeRoll,
  WORLD_PRESET_OWNER_ID,
} from '../rules.js';

test('ступени кубиков: Step Up и Step Down', () => {
  assert.deepEqual(stepUpDie('d6'), { die: 'd8', bonusDice: [] });
  assert.deepEqual(stepUpDie('d12'), { die: 'd12', bonusDice: ['d6'] });
  assert.equal(stepDownDie('d8'), 'd6');
  assert.equal(stepDownDie('d4'), null);
  assert.equal(isDie('d10'), true);
  assert.equal(isDie('d20'), false);
});

test('бросок пула детерминированный', () => {
  const rolls = rollPool(['d4', 'd6'], () => 0);
  assert.deepEqual(rolls.map((r) => r.value), [1, 1]);
  assert.equal(countHitches(rolls), 2);
  assert.deepEqual(addHitchesToDoomPool(['d6', 'd6'], 2), ['d6', 'd6', 'd6', 'd6']);
});

test('итог броска: два в сумму, один в эффект, хитчи исключены', () => {
  const rolls = [
    { die: 'd8', value: 1, hitch: true },
    { die: 'd10', value: 7, hitch: false },
    { die: 'd6', value: 5, hitch: false },
    { die: 'd8', value: 3, hitch: false },
  ];
  const result = summarizeRoll(rolls);
  assert.equal(result.hitches, 1);
  assert.equal(result.total, 12);
  assert.equal(result.totalDice.length, 2);
  assert.equal(result.effectDie, 'd8');
  assert.equal(result.plotPointBonus, false);
});

test('итог броска: меньше трёх кубиков — все в сумму, эффект d4', () => {
  const result = summarizeRoll([
    { die: 'd6', value: 4, hitch: false },
    { die: 'd8', value: 2, hitch: false },
  ]);
  assert.equal(result.total, 6);
  assert.equal(result.effectDie, 'd4');
});

test('итог броска: третий кубик в сумму за ОС', () => {
  const result = summarizeRoll(
    [
      { die: 'd10', value: 8, hitch: false },
      { die: 'd8', value: 6, hitch: false },
      { die: 'd6', value: 4, hitch: false },
      { die: 'd4', value: 2, hitch: false },
    ],
    { spendPlotPoint: true },
  );
  assert.equal(result.total, 18);
  assert.equal(result.totalDice.length, 3);
  assert.equal(result.effectDie, 'd4');
  assert.equal(result.plotPointBonus, true);
});

test('нормализация системы: универсальный custom', () => {
  const custom = normalizeActorSystem({
    preset: 'custom',
    plotPoints: '3',
    customSets: [
      { id: 'set-1', label: 'Атрибуты', traits: [{ label: 'Сила', die: 'd8' }] },
    ],
  });

  assert.equal(custom.preset, 'custom');
  assert.equal(custom.plotPoints, 3);
  assert.equal(custom.customSets.length, 1);
  assert.equal(custom.customSets[0].traits[0].id, 'set-1-trait-1');
  assert.equal(custom.customSets[0].traits[0].die, 'd8');
  assert.equal(custom.notes, '');
  assert.equal(custom.distinctions.length, 3);
  assert.deepEqual(custom.distinctions.map((d) => d.die), ['d8', 'd8', 'd8']);
});

test('нормализация идемпотентна', () => {
  const source = {
    preset: 'custom',
    plotPoints: 2,
    customSets: [{ id: 'set-1', label: 'Навыки', traits: [{ id: 's1', label: 'Меч', die: 'd8' }] }],
  };
  const once = normalizeActorSystem(source);
  const twice = normalizeActorSystem(once);

  assert.deepEqual(twice, once);
});

test('сбор трейт-сетов для роллера: custom', () => {
  const system = normalizeActorSystem({
    preset: 'custom',
    customSets: [
      { id: 'set-1', label: 'Атрибуты', traits: [{ id: 't1', label: 'Сила', die: 'd8' }] },
      { id: 'set-2', label: 'Пустой', traits: [] },
    ],
  });
  const sets = collectTraitSets(system);

  assert.equal(sets.length, 2);
  assert.equal(sets[0].id, 'distinctions');
  assert.equal(sets[0].traits.length, 3);
  assert.equal(sets[1].id, 'set-1');
  assert.equal(sets[1].traits[0].label, 'Сила');
});

test('сбор пула: первый из сета бесплатен, второй стоит ОС', () => {
  const sets = [
    {
      id: 'skills',
      label: 'Навыки',
      traits: [
        { id: 'a', label: 'Меч', die: 'd8' },
        { id: 'b', label: 'Щит', die: 'd6' },
        { id: 'c', label: 'Бег', die: 'd6' },
      ],
    },
  ];
  const pool = buildPoolDice({
    sets,
    selectedBySet: { skills: ['a', 'b'] },
    assets: [{ id: 'x', label: 'Благословение', die: 'd8' }],
    paidExtras: [{ id: 'y', label: 'Второй кубик', die: 'd6' }],
    helps: [{ id: 'z', label: 'Союзник', die: 'd10' }],
  });

  assert.deepEqual(pool.map((entry) => entry.die), ['d8', 'd6', 'd8', 'd6', 'd10']);
  assert.deepEqual(pool.map((entry) => entry.ppCost), [0, 1, 0, 1, 0]);
  assert.equal(poolPlotPointCost(pool), 2);
  assert.equal(buildPoolFormula(pool), '1к8+1к6+1к8+1к6+1к10');
});

test('раскладка результата роллера по кубикам пула', () => {
  const pool = [
    { key: 'a', die: 'd8', label: 'Меч', kind: 'trait', ppCost: 0 },
    { key: 'b', die: 'd6', label: 'Щит', kind: 'trait', ppCost: 0 },
    { key: 'c', die: 'd8', label: 'Ассет', kind: 'asset', ppCost: 0 },
  ];
  const rolled = distributeRolledDice(pool, {
    dice: [
      { sides: 8, values: [1, 6] },
      { sides: 6, values: [4] },
    ],
  });

  assert.deepEqual(rolled.map((entry) => [entry.key, entry.value, entry.hitch]), [
    ['a', 1, true],
    ['b', 4, false],
    ['c', 6, false],
  ]);
});

test('выбор кубиков: меньше трёх — все в сумму, эффект d4', () => {
  const rolled = [
    { key: 'a', die: 'd8', sides: 8, value: 2, hitch: true },
    { key: 'b', die: 'd8', sides: 8, value: 5, hitch: false },
    { key: 'c', die: 'd6', sides: 6, value: 4, hitch: false },
  ];
  const result = evaluateCortexSelection(rolled, { totalKeys: ['a'] });

  assert.equal(result.valid, true);
  assert.equal(result.total, 9);
  assert.equal(result.effectDie, 'd4');
  assert.equal(result.hitches, 1);
  assert.deepEqual(result.totalKeys, ['b', 'c']);
});

test('выбор кубиков: 2 в сумму и 1 в эффект, валидация', () => {
  const rolled = [
    { key: 'a', die: 'd8', sides: 8, value: 7, hitch: false },
    { key: 'b', die: 'd10', sides: 10, value: 5, hitch: false },
    { key: 'c', die: 'd12', sides: 12, value: 3, hitch: false },
    { key: 'd', die: 'd6', sides: 6, value: 1, hitch: true },
  ];
  const suggestion = suggestRollSelection(rolled);

  assert.deepEqual(suggestion, { totalKeys: ['a', 'b'], effectKey: 'c' });

  const ok = evaluateCortexSelection(rolled, suggestion);

  assert.equal(ok.valid, true);
  assert.equal(ok.total, 12);
  assert.equal(ok.effectDie, 'd12');
  assert.equal(ok.hitches, 1);
  assert.equal(ok.requiredEffect, true);

  const bad = evaluateCortexSelection(rolled, { totalKeys: ['a', 'b'], effectKey: null });

  assert.equal(bad.valid, false);
  assert.match(bad.error, /эффект-кубик/);

  const third = evaluateCortexSelection(rolled, {
    totalKeys: ['a', 'b', 'c'],
    effectKey: null,
    third: true,
  });

  assert.equal(third.valid, true);
  assert.equal(third.total, 15);
  assert.equal(third.effectDie, 'd4');
});

test('выбор кубиков: хитчи можно снять и назначить любой невыбранный кубик', () => {
  const rolled = [
    { key: 'a', die: 'd8', sides: 8, value: 1, hitch: true },
    { key: 'b', die: 'd10', sides: 10, value: 7, hitch: false },
    { key: 'c', die: 'd12', sides: 12, value: 3, hitch: false },
    { key: 'd', die: 'd6', sides: 6, value: 2, hitch: false },
    { key: 'e', die: 'd8', sides: 8, value: 4, hitch: false },
  ];

  const byDefault = evaluateCortexSelection(rolled, {
    totalKeys: ['b', 'e'],
    effectKey: 'c',
  });

  assert.equal(byDefault.valid, true);
  assert.equal(byDefault.hitches, 1);
  assert.equal(byDefault.ignoredHitches, 0);
  assert.equal(byDefault.extraHitches, 0);

  const hitchOff = evaluateCortexSelection(rolled, {
    totalKeys: ['b', 'e'],
    effectKey: 'c',
    hitchKeys: [],
  });

  assert.equal(hitchOff.valid, true);
  assert.equal(hitchOff.hitches, 0);
  assert.equal(hitchOff.ignoredHitches, 1);
  assert.equal(hitchOff.usableCount, 4);

  const twoAsHitch = evaluateCortexSelection(rolled, {
    totalKeys: ['b', 'e'],
    effectKey: 'c',
    hitchKeys: ['a', 'd'],
  });

  assert.equal(twoAsHitch.valid, true);
  assert.equal(twoAsHitch.hitches, 2);
  assert.equal(twoAsHitch.extraHitches, 1);
  assert.equal(twoAsHitch.usableCount, 3);

  const suggestion = suggestRollSelection(rolled, { hitchKeys: ['a', 'd'] });

  assert.deepEqual(suggestion, { totalKeys: ['b', 'e'], effectKey: 'c' });
  assert.equal(suggestion.totalKeys.includes('d'), false);
});

test('трейты сцены: нормализация и кубики в пул', () => {
  assert.equal(buildSceneRecordScope('scene-1'), 'scene:scene-1');
  assert.equal(buildSceneRecordScope(''), null);

  const normalized = normalizeSceneTraits({
    traits: [
      { id: 'fire', label: ' Пожар ', die: 'd8', count: 1 },
      { label: 'Толпа крестьян', die: 'd6', count: 2 },
      { label: '  ', die: 'd10', count: 1 },
      { id: 'weird', label: 'Странный', die: 'd20', count: 99 },
    ],
  });

  assert.deepEqual(normalized.traits, [
    { id: 'fire', label: 'Пожар', die: 'd8', count: 1 },
    { id: 'scene-trait-2', label: 'Толпа крестьян', die: 'd6', count: 2 },
    { id: 'weird', label: 'Странный', die: 'd6', count: 5 },
  ]);

  const pool = buildSceneTraitPoolEntries(normalized, ['fire', 'scene-trait-2']);

  assert.deepEqual(pool.map((entry) => [entry.die, entry.label, entry.kind, entry.ppCost]), [
    ['d8', 'Пожар', 'scene', 0],
    ['d6', 'Толпа крестьян', 'scene', 0],
    ['d6', 'Толпа крестьян', 'scene', 0],
  ]);
  assert.equal(new Set(pool.map((entry) => entry.key)).size, 3);
  assert.deepEqual(buildSceneTraitPoolEntries(normalized, []), []);
});

test('изменение ОС по итогам броска', () => {
  assert.deepEqual(computePlotPointChange({ spentBefore: 0, third: false, hitches: 0 }), {
    spent: 0,
    gained: 0,
    delta: 0,
    hitches: 0,
    hinder: 0,
  });
  assert.deepEqual(computePlotPointChange({ spentBefore: 2, third: true, hitches: 1 }), {
    spent: 3,
    gained: 1,
    delta: -2,
    hitches: 1,
    hinder: 0,
  });
  assert.deepEqual(
    computePlotPointChange({ spentBefore: 1, third: false, hitches: 1, hinder: 2 }),
    { spent: 1, gained: 3, delta: 2, hitches: 1, hinder: 2 },
  );
});

test('НПЦ: признак сохраняется в нормализации пресетов', () => {
  const world = normalizeActorSystem({ preset: 'world', isNpc: true });
  const base = normalizeActorSystem({ preset: 'custom', isNpc: true });

  assert.equal(world.isNpc, true);
  assert.equal(base.isNpc, true);
  assert.equal(normalizeActorSystem({ preset: 'custom' }).isNpc, false);
});

test('пресеты: встроенный только базовый, Jade больше нет', () => {
  const presets = listPresets();

  assert.deepEqual(presets.map((p) => p.id), ['custom']);
  const template = createDefaultActorTemplate();

  assert.equal(template.system.preset, 'custom');
  assert.equal(template.system.plotPoints, 1);
  assert.equal(template.system.distinctions.length, 3);
  assert.deepEqual(template.system.customSets, []);
  assert.deepEqual(template.system.states, []);
  assert.deepEqual(listPresets(createEmptyWorldPreset()).map((p) => p.id), ['custom', 'world']);
});

test('пресет мира: нормализация, шаблон и трейт-сеты для роллера', () => {
  const source = {
    label: ' Мой хак ',
    distinctions: { label: ' Черты ', count: 2 },
    traitSets: [
      {
        id: 'attrs',
        label: 'Атрибуты',
        mode: 'fixed',
        traits: [
          { id: 'str', label: 'Сила', die: 'd8' },
          { id: 'agi', label: 'Ловкость', die: 'd6' },
        ],
      },
      { id: 'skills', label: 'Навыки', mode: 'open' },
    ],
    trackers: [{ id: 'rage', label: 'Ярость', count: 5 }],
    fields: [
      { id: 'fate', label: 'Судьба', type: 'number', default: 0 },
      { id: 'curse', label: 'Порча', type: 'die', default: 'd6' },
      { id: 'bio', label: 'Био', type: 'textarea', default: '' },
      {
        id: 'path',
        label: 'Путь',
        type: 'select',
        options: [
          { value: 'minor', label: 'Малый' },
          { value: 'demonic', label: 'Демонический' },
        ],
        default: 'minor',
      },
    ],
    lists: [
      {
        id: 'relations',
        label: 'Отношения',
        columns: [
          { id: 'who', label: 'Кто', type: 'text' },
          { id: 'die', label: 'Кубик', type: 'die' },
          {
            id: 'sign',
            label: 'Отношение',
            type: 'select',
            options: [
              { value: 'favorable', label: 'Благоволит' },
              { value: 'angry', label: 'Злится' },
            ],
          },
          { id: 'note', label: 'Заметка', type: 'textarea' },
          { id: 'active', label: 'Активно', type: 'checkbox' },
          { id: 'count', label: 'Кол-во', type: 'number' },
        ],
      },
    ],
    states: [
      { id: 'qi', label: 'Мутная ци' },
      { id: 'physical', label: 'Телесная' },
    ],
  };

  const preset = normalizeWorldPreset(source);

  assert.equal(preset.label, 'Мой хак');
  assert.equal(preset.distinctions.label, 'Черты');
  assert.equal(preset.distinctions.count, 2);
  assert.equal(preset.traitSets[0].mode, 'fixed');
  assert.equal(preset.traitSets[1].mode, 'open');
  assert.deepEqual(preset.trackers, [{ id: 'rage', label: 'Ярость', count: 5 }]);
  assert.equal(preset.fields[1].default, 'd6');
  assert.equal(preset.fields[3].type, 'select');
  assert.equal(preset.fields[3].default, 'minor');
  assert.deepEqual(preset.fields[3].options.map((option) => option.value), ['minor', 'demonic']);
  assert.equal(preset.lists[0].columns.length, 6);
  assert.equal(preset.lists[0].columns[2].type, 'select');
  assert.deepEqual(preset.states.map((state) => state.id), ['qi', 'physical']);

  const defaults = createWorldDefaults(preset);

  assert.equal(defaults.preset, 'world');
  assert.equal(defaults.distinctions.length, 2);
  assert.deepEqual(defaults.worldFixedSets, { attrs: {} });
  assert.deepEqual(defaults.worldOpenSets, { skills: [] });
  assert.deepEqual(defaults.worldTrackers, { rage: 0 });
  assert.deepEqual(defaults.worldFields, {
    fate: 0,
    curse: 'd6',
    bio: '',
    path: 'minor',
  });
  assert.deepEqual(defaults.worldLists, { relations: [] });
  assert.deepEqual(defaults.worldStateValues, {
    qi: { die: null, permanent: false, note: '' },
    physical: { die: null, permanent: false, note: '' },
  });
  assert.deepEqual(defaults.worldCustomStates, []);

  const template = createDefaultActorTemplate({ worldPreset: preset });

  assert.equal(template.system.preset, 'world');
  assert.equal(template.system.distinctions.length, 2);
  assert.deepEqual(template.system.worldFixedSets, { attrs: {} });
  assert.equal(listPresets(preset).at(-1).id, 'world');
  assert.equal(listPresets(preset).at(-1).label, 'Мой хак');

  const actorSystem = normalizeActorSystem({
    ...defaults,
    distinctions: [{ id: 'distinction-1', label: 'Храбрец', die: 'd8' }],
    worldFixedSets: { attrs: { str: 'd10', agi: null, unknown: 'd8' } },
    worldOpenSets: { skills: [{ id: 's1', label: 'Меч', die: 'd8' }] },
    worldFields: { fate: 3, curse: 'd12', bio: 'Странник', path: 'demonic' },
    worldTrackers: { rage: 4 },
    worldLists: {
      relations: [
        {
          id: 'r1',
          who: 'Дух огня',
          die: 'd8',
          sign: 'angry',
          note: 'Враг',
          active: true,
          count: 2,
        },
      ],
    },
    worldStateValues: {
      qi: { die: 'd8', permanent: true, note: 'ритуал' },
    },
    worldCustomStates: [
      { id: 'cs1', label: 'Своё', die: 'd6', permanent: false, note: 'x' },
    ],
  }, { worldPreset: preset });

  assert.equal(actorSystem.distinctions.length, 2);
  assert.equal(actorSystem.worldTrackers.rage, 4);
  assert.equal(actorSystem.distinctions[0].label, 'Храбрец');
  assert.equal(actorSystem.worldFixedSets.attrs.str, 'd10');
  assert.equal(actorSystem.worldFixedSets.attrs.agi, null);
  assert.equal(actorSystem.worldFields.fate, 3);
  assert.equal(actorSystem.worldFields.curse, 'd12');
  assert.equal(actorSystem.worldFields.path, 'demonic');
  assert.deepEqual(actorSystem.worldLists.relations[0], {
    id: 'r1',
    who: 'Дух огня',
    die: 'd8',
    sign: 'angry',
    note: 'Враг',
    active: true,
    count: 2,
  });
  assert.deepEqual(actorSystem.worldStateValues.qi, {
    die: 'd8',
    permanent: true,
    note: 'ритуал',
  });
  assert.deepEqual(actorSystem.worldStateValues.physical, {
    die: null,
    permanent: false,
    note: '',
  });
  assert.equal(actorSystem.worldCustomStates[0].label, 'Своё');

  const sets = collectTraitSets(actorSystem, { worldPreset: preset });

  assert.deepEqual(sets.map((set) => set.id), ['distinctions', 'attrs', 'skills']);
  assert.equal(sets[0].label, 'Черты');
  assert.equal(sets[0].traits.length, 2);
  assert.equal(sets[0].traits[1].label, 'Отличие 2');
  assert.deepEqual(sets[1].traits.map((trait) => [trait.label, trait.die]), [['Сила', 'd10']]);
  assert.deepEqual(sets[2].traits.map((trait) => [trait.label, trait.die]), [['Меч', 'd8']]);

  const updatedPreset = normalizeWorldPreset({
    ...source,
    distinctions: { label: 'Черты', count: 1 },
    traitSets: [
      {
        id: 'attrs',
        label: 'Характеристики',
        mode: 'fixed',
        traits: [
          { id: 'str', label: 'Сила', die: 'd8' },
          { id: 'agi', label: 'Ловкость', die: 'd6' },
          { id: 'wil', label: 'Воля', die: 'd12' },
        ],
      },
      { id: 'skills', label: 'Навыки', mode: 'open' },
      { id: 'gear', label: 'Снаряжение', mode: 'open' },
    ],
    trackers: [{ id: 'rage', label: 'Ярость', count: 2 }],
    fields: [...source.fields, { id: 'rank', label: 'Ранг', type: 'number', default: 1 }],
    lists: [
      {
        ...source.lists[0],
        columns: [...source.lists[0].columns, { id: 'ref', label: 'Ссылка', type: 'text' }],
      },
    ],
    states: [
      { id: 'qi', label: 'Мутная ци' },
      { id: 'mental', label: 'Ментальная' },
    ],
  });
  const updatedActor = normalizeWorldSystem(actorSystem, updatedPreset);

  assert.equal(updatedActor.distinctions.length, 2);
  assert.equal(updatedActor.distinctions[0].label, 'Храбрец');
  assert.equal(updatedActor.worldTrackers.rage, 2);
  assert.equal(updatedActor.worldFixedSets.attrs.str, 'd10');
  assert.equal(updatedActor.worldFixedSets.attrs.agi, null);
  assert.equal(updatedActor.worldFields.rank, 1);
  assert.equal(updatedActor.worldLists.relations[0].who, 'Дух огня');
  assert.equal(updatedActor.worldLists.relations[0].ref, '');
  assert.equal(updatedActor.worldStateValues.qi.die, 'd8');
  assert.deepEqual(updatedActor.worldStateValues.mental, {
    die: null,
    permanent: false,
    note: '',
  });
  assert.deepEqual(updatedActor.worldOpenSets.gear, []);

  const updatedSets = collectTraitSets(updatedActor, { worldPreset: updatedPreset });

  assert.equal(updatedSets[0].traits.length, 1);
  assert.equal(updatedSets[1].label, 'Характеристики');
  assert.deepEqual(updatedSets[1].traits.map((trait) => [trait.label, trait.die]), [
    ['Сила', 'd10'],
    ['Воля', 'd12'],
  ]);

  assert.equal(readWorldPresetFromRecord({ dice: ['d6'] }), null);
  assert.equal(readWorldPresetFromRecord({ dice: ['d6'], worldPreset: source }).label, 'Мой хак');

  // Новая запись пресета отдельно от Doom Pool; старая — запасной вариант.
  assert.equal(WORLD_PRESET_OWNER_ID, 'cortex-prime-preset');
  assert.equal(LEGACY_WORLD_OWNER_ID, 'cortex-prime');
  assert.equal(WORLD_PRESET_OWNER_ID === LEGACY_WORLD_OWNER_ID, false);

  const freshRecord = { worldPreset: { label: 'Новый' } };
  const legacyRecord = { dice: ['d6'], worldPreset: { label: 'Старый' } };

  assert.equal(readWorldPresetFromRecords(freshRecord, legacyRecord).label, 'Новый');
  assert.equal(readWorldPresetFromRecords(undefined, legacyRecord).label, 'Старый');
  assert.equal(readWorldPresetFromRecords({ dice: ['d6'] }, { dice: ['d6'] }), null);
});

test('шаблон «Нефритовой Империи» читается пресетом мира', () => {
  const raw = JSON.parse(
    readFileSync(new URL('../templates/jade-empire.json', import.meta.url), 'utf8'),
  );
  const preset = normalizeWorldPreset(raw);

  assert.equal(preset.label, 'Нефритовая Империя');
  assert.equal(preset.distinctions.count, 3);
  assert.equal(preset.traitSets.length, 5);
  assert.ok(preset.traitSets.some((set) => set.id === 'elements' && set.mode === 'fixed' && set.traits.length === 5));
  assert.ok(preset.traitSets.some((set) => set.id === 'skills' && set.mode === 'open'));
  assert.equal(preset.trackers.find((tracker) => tracker.id === 'stepTrack').count, 10);

  const step = preset.fields.find((field) => field.id === 'step');

  assert.equal(step.type, 'select');
  assert.equal(step.options.length, 9);
  assert.equal(step.default, 'mortal');

  const techniques = preset.lists.find((list) => list.id === 'techniques');

  assert.equal(techniques.columns.length, 7);
  assert.ok(preset.lists.some((list) => list.id === 'relations'));
  assert.ok(preset.lists.some((list) => list.id === 'consumables'));
  assert.deepEqual(preset.states.map((state) => state.id), ['qi', 'physical', 'mental']);

  const defaults = createWorldDefaults(preset);

  assert.equal(defaults.worldFields.step, 'mortal');
  assert.equal(defaults.worldFields.path, 'minor');
  assert.equal(defaults.worldFields.magicCap, 'd4');
  assert.deepEqual(defaults.worldLists.relations, []);
  assert.deepEqual(defaults.worldLists.techniques, []);
  assert.deepEqual(defaults.worldLists.consumables, []);
  assert.deepEqual(Object.keys(defaults.worldStateValues), ['qi', 'physical', 'mental']);
});

test('Doom Pool: добавление d6 за хитчи и операции пула', () => {
  assert.deepEqual(normalizeDoomPool(undefined), DEFAULT_DOOM_POOL);
  assert.deepEqual(normalizeDoomPool({ dice: ['d6', 'd20', 'd8'] }), ['d6', 'd8']);
  assert.deepEqual(normalizeDoomPool([]), []);
  assert.deepEqual(addHitchesToDoomPool(['d6', 'd6'], 2), ['d6', 'd6', 'd6', 'd6']);
  assert.deepEqual(addDoomDie(['d6']), ['d6', 'd6']);
  assert.deepEqual(removeDoomDie(['d6', 'd8'], 0), ['d8']);
  assert.deepEqual(takeLowestDoomDie(['d8', 'd6', 'd6']), { pool: ['d8', 'd6'], die: 'd6' });
  assert.deepEqual(mergeDoomDice(['d6', 'd6', 'd6', 'd8'], 'd6'), ['d8', 'd6', 'd8']);
  assert.equal(mergeDoomDice(['d12', 'd12'], 'd12'), null);
  assert.deepEqual(splitDoomDie(['d10'], 0), ['d8', 'd8']);
  assert.deepEqual(splitDoomDie(['d6'], 0), []);
  assert.equal(hasCriticalDoomPool(['d12', 'd12', 'd6']), true);
  assert.equal(hasCriticalDoomPool(['d12', 'd6']), false);
  assert.equal(formatDoomPool(['d6', 'd6', 'd8']), '2d6 + d8');
  assert.equal(formatDoomPool([]), 'пусто');

  assert.equal(MAX_DOOM_POOL_DICE, 30);
  assert.equal(normalizeDoomPool(new Array(50).fill('d6')).length, MAX_DOOM_POOL_DICE);
  assert.equal(addHitchesToDoomPool(new Array(29).fill('d6'), 5).length, MAX_DOOM_POOL_DICE);
  assert.deepEqual(applyDoomPoolHitches({ dice: new Array(29).fill('d6') }, 5), {
    dice: new Array(30).fill('d6'),
    added: 1,
  });
  assert.deepEqual(applyDoomPoolHitches({ dice: new Array(30).fill('d6') }, 1), {
    dice: new Array(30).fill('d6'),
    added: 0,
  });
  assert.equal(addDoomDie(new Array(30).fill('d6')).length, MAX_DOOM_POOL_DICE);
  assert.equal(splitDoomDie(new Array(30).fill('d6').map((_, i) => (i === 0 ? 'd8' : 'd6')), 0), null);
});

test('базовый пресет: личные состояния нормализуются и собираются для броска', () => {
  const normalized = normalizeActorSystem({
    preset: 'custom',
    states: [
      { id: 'st1', label: ' Вдохновение ', die: 'd8', permanent: true, note: 'до конца сцены' },
      { label: 'Усталость', die: 'd20', permanent: 0, note: 42 },
      { id: 'empty', label: '   ', die: 'd6' },
    ],
  });

  assert.equal(normalized.states.length, 3);
  assert.deepEqual(normalized.states[0], {
    id: 'st1',
    label: ' Вдохновение ',
    die: 'd8',
    permanent: true,
    note: 'до конца сцены',
  });
  assert.equal(normalized.states[1].id, 'state-2');
  assert.equal(normalized.states[1].die, null);
  assert.equal(normalized.states[1].permanent, false);
  assert.equal(normalized.states[1].note, '');

  const states = collectActorStates(normalized);

  assert.deepEqual(states.map((state) => [state.id, state.label, state.die, state.kind]), [
    ['st1', 'Вдохновение', 'd8', 'base'],
    ['state-2', 'Усталость', null, 'base'],
  ]);
  assert.deepEqual(collectActorStates({ preset: 'custom' }), []);
});

test('состояния пресета мира собираются вместе со своими', () => {
  const worldPreset = {
    states: [
      { id: 'qi', label: 'Мутная ци' },
      { id: 'mental', label: 'Ментальная' },
    ],
  };
  const system = normalizeActorSystem({
    preset: 'world',
    worldStateValues: {
      qi: { die: 'd8', permanent: true, note: 'ритуал' },
      mental: { die: null, permanent: false, note: '' },
    },
    worldCustomStates: [
      { id: 'cs1', label: ' Ошеломлён ', die: 'd6', permanent: false, note: 'до конца сцены' },
      { id: 'cs2', label: '', die: 'd8' },
    ],
  }, { worldPreset });

  const states = collectActorStates(system, { worldPreset });

  assert.deepEqual(states.map((state) => [state.id, state.label, state.die, state.kind]), [
    ['qi', 'Мутная ци', 'd8', 'preset'],
    ['mental', 'Ментальная', null, 'preset'],
    ['cs1', 'Ошеломлён', 'd6', 'custom'],
  ]);
  assert.equal(states[0].permanent, true);
  assert.equal(states[0].note, 'ритуал');
  assert.equal(states[2].note, 'до конца сцены');
});

test('состояния в пуле: первый в сете бесплатен, следующие за ОС; сеты раздельные', () => {
  const sets = [
    {
      id: 'states:self',
      label: 'Свои состояния',
      kind: 'state',
      traits: [
        { id: 's1', label: 'Вдохновение', die: 'd8' },
        { id: 's2', label: 'Усталость', die: 'd6' },
      ],
    },
    {
      id: 'states:target',
      label: 'Состояния цели',
      kind: 'state',
      traits: [
        { id: 't1', label: 'Ошеломлён', die: 'd10' },
      ],
    },
  ];
  const pool = buildPoolDice({
    sets,
    selectedBySet: {
      'states:self': ['s1', 's2'],
      'states:target': ['t1'],
    },
  });

  assert.deepEqual(
    pool.map((entry) => [entry.die, entry.label, entry.source, entry.ppCost]),
    [
      ['d8', 'Вдохновение', 'Свои состояния', 0],
      ['d6', 'Усталость', 'Свои состояния', 1],
      ['d10', 'Ошеломлён', 'Состояния цели', 0],
    ],
  );
  assert.equal(poolPlotPointCost(pool), 1);
});

test('существа: нормализация трейтов и лимит 4', () => {
  assert.equal(CREATURE_MAX_TRAITS, 4);
  assert.equal(normalizeCreatureTraits(null).length, 0);

  const traits = normalizeCreatureTraits([
    { id: 't1', label: 'Клыки', die: 'd8' },
    { label: 'Когти', die: 'd20' },
    'битый',
    { id: 't4', label: 'Шкура', die: 'd10' },
    { id: 't5', label: 'Лишний', die: 'd12' },
  ]);

  assert.equal(traits.length, 4);
  assert.deepEqual(traits[0], { id: 't1', label: 'Клыки', die: 'd8' });
  assert.deepEqual(traits[1], { id: 'creature-trait-2', label: 'Когти', die: 'd8' });
  assert.deepEqual(traits[2], { id: 'creature-trait-3', label: '', die: 'd8' });
  assert.deepEqual(traits[3], { id: 't4', label: 'Шкура', die: 'd10' });

  const normalized = normalizeCreatureSystem({ traits, notes: 'Логово', extra: 1 });

  assert.equal(normalized.notes, 'Логово');
  assert.equal(normalized.extra, 1);
  assert.equal(normalized.traits.length, 4);
  assert.equal(normalizeCreatureSystem({}).notes, '');
});

test('существа: шаблон, трейт-сет и бесплатные базовые кубики', () => {
  const template = createDefaultCreature();

  assert.equal(template.entityType, 'creature');
  assert.equal(template.name, 'Новое существо');
  assert.equal(template.system.traits.length, 1);
  assert.equal(createDefaultCreatureSystem().traits[0].die, 'd8');

  const sets = buildCreatureTraitSets({
    traits: [
      { id: 't1', label: 'Клыки', die: 'd8' },
      { id: 't2', label: '  ', die: 'd6' },
      { id: 't3', label: 'Шкура', die: 'd10' },
    ],
  });

  assert.equal(sets.length, 1);
  assert.equal(sets[0].kind, 'creature');
  assert.equal(sets[0].freeTraits, true);
  assert.deepEqual(sets[0].traits, [
    { id: 't1', label: 'Клыки', die: 'd8' },
    { id: 't3', label: 'Шкура', die: 'd10' },
  ]);
  assert.deepEqual(buildCreatureTraitSets({ traits: [] }), []);

  const pool = buildPoolDice({
    sets,
    selectedBySet: { creature: ['t1', 't3'] },
  });

  assert.equal(pool.length, 2);
  assert.deepEqual(pool.map((entry) => entry.ppCost), [0, 0]);
  assert.equal(poolPlotPointCost(pool), 0);
  assert.equal(formatCreatureBadge({ traits: sets[0].traits }), 'd8 · d10');
  assert.equal(formatCreatureBadge({ traits: [] }), undefined);
});
