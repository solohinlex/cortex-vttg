import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addHitchesToDoomPool,
  countHitches,
  isDie,
  normalizeActorSystem,
  rollPool,
  stepDownDie,
  stepUpDie,
  summarizeRoll,
} from '../rules.js';
import { createElementScheme } from '../presets/jade-empire.js';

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
