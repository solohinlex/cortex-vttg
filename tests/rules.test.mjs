import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addHitchesToDoomPool,
  addDoomDie,
  createDefaultActorTemplate,
  createElementScheme,
  DEFAULT_DOOM_POOL,
  formatDoomPool,
  hasCriticalDoomPool,
  listPresets,
  mergeDoomDice,
  normalizeDoomPool,
  removeDoomDie,
  splitDoomDie,
  takeLowestDoomDie,
  buildPoolDice,
  buildPoolFormula,
  collectOppositionTraits,
  collectTraitSets,
  computePlotPointChange,
  countHitches,
  distributeRolledDice,
  evaluateCortexSelection,
  isDie,
  normalizeActorSystem,
  poolPlotPointCost,
  rollPool,
  stepDownDie,
  stepUpDie,
  suggestRollSelection,
  summarizeRoll,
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

test('нормализация системы: пресет jade-empire', () => {
  const jade = normalizeActorSystem({
    preset: 'jade-empire',
    plotPoints: -2,
    stepTrack: 99,
    mainElement: 'fire',
    elements: { fire: 'd10', metal: 'd4' },
    traitSets: { skills: [{ id: 's1', label: 'Меч', die: 'd8' }] },
  });

  assert.equal(jade.preset, 'jade-empire');
  assert.equal(jade.plotPoints, 0);
  assert.equal(jade.stepTrack, 10);
  assert.equal(jade.elements.fire, 'd10');
  assert.equal(jade.elements.metal, 'd4');
  assert.equal(jade.elements.water, 'd6');
  assert.equal(jade.traitSets.skills.length, 1);
  assert.equal(jade.traitSets.skills[0].label, 'Меч');
  assert.equal(jade.traitSets.arts.length, 0);
  assert.equal(jade.distinctions.length, 3);
  assert.equal(jade.corruption.qi.die, null);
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
    preset: 'jade-empire',
    plotPoints: 2,
    traitSets: { skills: [{ id: 's1', label: 'Меч', die: 'd8' }] },
    relations: [{ id: 'r1', who: 'Дух', die: 'd8', sign: 'favorable', note: '' }],
  };
  const once = normalizeActorSystem(source);
  const twice = normalizeActorSystem(once);

  assert.deepEqual(twice, once);
});

test('схема первоэлементов по основному элементу', () => {
  const scheme = createElementScheme('fire');

  assert.deepEqual(scheme, {
    wood: 'd6',
    fire: 'd10',
    earth: 'd8',
    metal: 'd4',
    water: 'd6',
  });
});

test('сбор трейт-сетов для роллера: jade-empire', () => {
  const system = normalizeActorSystem({
    preset: 'jade-empire',
    elements: { wood: 'd6', fire: 'd10', earth: 'd8', metal: 'd4', water: 'd6' },
    distinctions: [
      { id: 'd1', label: 'Воин', die: 'd8' },
      { id: 'd2', label: '', die: 'd8' },
      { id: 'd3', label: 'Ученик', die: 'd4' },
    ],
    traitSets: {
      skills: [{ id: 's1', label: 'Меч', die: 'd8' }],
      arts: [],
      service: [],
      possessions: [{ id: 'p1', label: 'Дао', die: 'd6' }],
    },
    relations: [
      { id: 'r1', who: 'Дух огня', die: 'd8', sign: 'favorable', note: '' },
      { id: 'r2', who: 'Враг', die: 'd6', sign: 'angry', note: '' },
      { id: 'r3', who: 'Случайный', die: 'd6', sign: 'neutral', note: '' },
    ],
  });
  const sets = collectTraitSets(system);
  const ids = sets.map((set) => set.id);

  assert.deepEqual(ids, ['elements', 'distinctions', 'set-skills', 'set-possessions', 'relations']);
  assert.equal(sets[0].traits.length, 5);
  assert.equal(sets[0].traits[0].die, 'd6');
  assert.equal(sets[1].traits[1].label, 'Отличие 2');
  assert.equal(sets[4].traits.length, 1);
  assert.equal(sets[4].traits[0].label, 'Дух огня');
  assert.deepEqual(collectOppositionTraits(system).map((t) => t.label), ['Враг']);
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

test('НПЦ: признак сохраняется в нормализации обоих пресетов', () => {
  const jade = normalizeActorSystem({ preset: 'jade-empire', isNpc: true });
  const base = normalizeActorSystem({ preset: 'custom', isNpc: true });

  assert.equal(jade.isNpc, true);
  assert.equal(base.isNpc, true);
  assert.equal(normalizeActorSystem({ preset: 'custom' }).isNpc, false);
});

test('пресеты: базовый по умолчанию, Jade Empire опционален', () => {
  const presets = listPresets();

  assert.deepEqual(presets.map((p) => p.id), ['custom', 'jade-empire']);
  const template = createDefaultActorTemplate();

  assert.equal(template.system.preset, 'custom');
  assert.equal(template.system.plotPoints, 1);
  assert.equal(template.system.distinctions.length, 3);
  assert.deepEqual(template.system.customSets, []);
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
});
