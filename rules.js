/**
 * Общие правила Cortex Prime для сервера и клиента.
 *
 * Чистые функции без зависимостей от приложения: шаги кубиков, пул, хитчи,
 * Doom Pool и нормализация данных актёра. Используется и в серверном
 * `index.js`, и в клиентском бандле.
 */

import { PRESET_ID, createJadeEmpireDefaults } from './presets/jade-empire.js';

/** Лестница кубиков Cortex Prime. */
export const DIE_STEPS = ['d4', 'd6', 'd8', 'd10', 'd12'];

/** Doom Pool по умолчанию: 2d6 в начале сцены. */
export const DEFAULT_DOOM_POOL = ['d6', 'd6'];

/**
 * @param {unknown} die
 * @returns {boolean}
 */
export function isDie(die) {
  return typeof die === 'string' && DIE_STEPS.includes(die);
}

/**
 * Размер кубика числом (d8 → 8). Неизвестный кубик — 4.
 * @param {string} die
 * @returns {number}
 */
export function dieSides(die) {
  return isDie(die) ? Number(die.slice(1)) : 4;
}

/**
 * Step Up: d6 → d8 → d10 → d12. С d12 вверх кубик остаётся d12,
 * а в пул добавляется дополнительный d6.
 * @param {string} die
 * @returns {{ die: string, bonusDice: string[] }}
 */
export function stepUpDie(die) {
  if (!isDie(die)) {
    return { die: 'd4', bonusDice: [] };
  }

  const index = DIE_STEPS.indexOf(die);

  if (index === DIE_STEPS.length - 1) {
    return { die: 'd12', bonusDice: ['d6'] };
  }

  return { die: DIE_STEPS[index + 1], bonusDice: [] };
}

/**
 * Step Down: d12 → d10 → d8 → d6 → d4. С d4 вниз кубик выпадает из пула (null).
 * @param {string} die
 * @returns {string | null}
 */
export function stepDownDie(die) {
  if (!isDie(die)) {
    return null;
  }

  const index = DIE_STEPS.indexOf(die);

  return index <= 0 ? null : DIE_STEPS[index - 1];
}

/**
 * Бросок одного кубика.
 * @param {string} die
 * @param {() => number} [rng]
 * @returns {{ die: string, value: number, hitch: boolean }}
 */
export function rollDie(die, rng = Math.random) {
  const value = Math.floor(rng() * dieSides(die)) + 1;

  return { die, value, hitch: value === 1 };
}

/**
 * Бросок пула кубиков.
 * @param {string[]} dice
 * @param {() => number} [rng]
 * @returns {{ die: string, value: number, hitch: boolean }[]}
 */
export function rollPool(dice, rng = Math.random) {
  return dice.map((die) => rollDie(die, rng));
}

/**
 * Сколько хитчей (выпавших 1) в броске.
 * @param {{ value: number }[]} rolls
 * @returns {number}
 */
export function countHitches(rolls) {
  return rolls.filter((roll) => roll.value === 1).length;
}

/**
 * Сумма выбранных кубиков.
 * @param {{ value: number }[]} chosen
 * @returns {number}
 */
export function sumDice(chosen) {
  return chosen.reduce((total, roll) => total + roll.value, 0);
}

/**
 * Итог броска по правилам Cortex: из доступных (не хитчей) кубиков в сумму
 * идут два наибольших (третий — за ОС), на эффект-кубик — один из оставшихся.
 * Если доступных меньше трёх — все идут в сумму, эффект-кубик считается d4.
 *
 * Функция не решает, какие кубики выбирает игрок, а предлагает оптимальный
 * по умолчанию вариант; в UI игрок может переставить выбор.
 *
 * @param {{ die: string, value: number, hitch: boolean }[]} rolls
 * @param {{ spendPlotPoint?: boolean }} [options]
 * @returns {{
 *   hitches: number,
 *   total: number,
 *   totalDice: { die: string, value: number }[],
 *   effectDie: string,
 *   effectCandidates: { die: string, value: number }[],
 *   plotPointBonus: boolean,
 * }}
 */
export function summarizeRoll(rolls, options = {}) {
  const usable = rolls.filter((roll) => !roll.hitch);
  const hitches = countHitches(rolls);

  if (usable.length === 0) {
    return {
      hitches,
      total: 0,
      totalDice: [],
      effectDie: 'd4',
      effectCandidates: [],
      plotPointBonus: false,
    };
  }

  const sorted = [...usable].sort((a, b) => b.value - a.value || dieSides(b.die) - dieSides(a.die));
  const canSpend = Boolean(options.spendPlotPoint) && usable.length >= 3;
  const maxTotal = usable.length < 3 ? usable.length : canSpend ? 3 : 2;
  const totalDice = sorted.slice(0, maxTotal);
  const remaining = sorted.slice(maxTotal);
  const effectRoll = remaining[0] ?? null;
  const effectCandidates = remaining.map((roll) => ({ die: roll.die, value: roll.value }));

  return {
    hitches,
    total: sumDice(totalDice),
    totalDice: totalDice.map((roll) => ({ die: roll.die, value: roll.value })),
    effectDie: effectRoll ? effectRoll.die : 'd4',
    effectCandidates,
    plotPointBonus: canSpend && maxTotal === 3,
  };
}

/**
 * Добавляет d6 в Doom Pool за каждый хитч.
 * @param {string[]} doomPool
 * @param {number} hitches
 * @returns {string[]}
 */
export function addHitchesToDoomPool(doomPool, hitches) {
  const pool = Array.isArray(doomPool) ? [...doomPool] : [];

  for (let i = 0; i < hitches; i += 1) {
    pool.push('d6');
  }

  return pool;
}

/**
 * Нормализует список трейтов сета: массив объектов с уникальными id.
 * Существующие id сохраняются; элементам без id выдаётся детерминированный
 * id (нормализация должна быть идемпотентной).
 *
 * @param {unknown} value
 * @param {string} prefix
 * @returns {{ id: string, label: string, die: string }[]}
 */
export function normalizeTraitList(value, prefix) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.map((item, index) => {
    const source = item && typeof item === 'object' ? item : {};
    const die = isDie(source.die) ? source.die : 'd6';

    return {
      id: typeof source.id === 'string' && source.id ? source.id : `${prefix}-${index + 1}`,
      label: typeof source.label === 'string' ? source.label : '',
      die,
    };
  });
}

/**
 * @param {unknown} value
 * @param {Record<string, { die: string | null, permanent: boolean, note: string }>} defaults
 */
function normalizeCorruption(value, defaults) {
  const source = value && typeof value === 'object' ? value : {};
  const result = {};

  for (const [key, fallback] of Object.entries(defaults)) {
    const entry = source[key] && typeof source[key] === 'object' ? source[key] : {};

    result[key] = {
      die: isDie(entry.die) ? entry.die : null,
      permanent: Boolean(entry.permanent),
      note: typeof entry.note === 'string' ? entry.note : fallback.note,
    };
  }

  return result;
}

/**
 * Нормализует пользовательские (custom) трейт-сеты универсального ядра.
 * @param {unknown} value
 * @returns {{ id: string, label: string, traits: { id: string, label: string, die: string }[] }[]}
 */
function normalizeCustomSets(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.map((item, index) => {
    const source = item && typeof item === 'object' ? item : {};
    const id = typeof source.id === 'string' && source.id ? source.id : `set-${index + 1}`;

    return {
      id,
      label: typeof source.label === 'string' ? source.label : '',
      traits: normalizeTraitList(source.traits, `${id}-trait`),
    };
  });
}

/**
 * Нормализует систему актёра: пресет, ОС и поля хака.
 * Идемпотентна, безопасна для частичных и старых данных.
 * @param {Record<string, unknown>} [data]
 * @returns {Record<string, unknown>}
 */
export function normalizeActorSystem(data) {
  const source = data && typeof data === 'object' ? data : {};
  const preset = source.preset === PRESET_ID ? PRESET_ID : 'custom';
  const plotPoints = Number.isFinite(Number(source.plotPoints))
    ? Math.max(0, Math.trunc(Number(source.plotPoints)))
    : preset === PRESET_ID
      ? createJadeEmpireDefaults().plotPoints
      : 0;

  if (preset === PRESET_ID) {
    const defaults = createJadeEmpireDefaults();
    const sourceElements = source.elements && typeof source.elements === 'object' ? source.elements : {};

    return {
      ...defaults,
      ...source,
      preset: PRESET_ID,
      plotPoints,
      path: typeof source.path === 'string' ? source.path : defaults.path,
      step: typeof source.step === 'string' ? source.step : defaults.step,
      stepTrack: Number.isFinite(Number(source.stepTrack))
        ? Math.min(10, Math.max(0, Math.trunc(Number(source.stepTrack))))
        : defaults.stepTrack,
      magicCap: isDie(source.magicCap) ? source.magicCap : defaults.magicCap,
      practice: typeof source.practice === 'string' ? source.practice : defaults.practice,
      mainElement: typeof source.mainElement === 'string' ? source.mainElement : defaults.mainElement,
      elements: Object.fromEntries(
        Object.keys(defaults.elements).map((key) => [
          key,
          isDie(sourceElements[key]) ? sourceElements[key] : defaults.elements[key],
        ]),
      ),
      distinctions: Array.isArray(source.distinctions) ? source.distinctions.map((item, index) => {
        const entry = item && typeof item === 'object' ? item : {};

        return {
          id: typeof entry.id === 'string' && entry.id ? entry.id : `distinction-${index + 1}`,
          label: typeof entry.label === 'string' ? entry.label : '',
          die: isDie(entry.die) ? entry.die : 'd8',
        };
      }) : defaults.distinctions,
      traitSets: {
        skills: normalizeTraitList(source.traitSets?.skills, 'skill'),
        arts: normalizeTraitList(source.traitSets?.arts, 'art'),
        service: normalizeTraitList(source.traitSets?.service, 'service'),
        possessions: normalizeTraitList(source.traitSets?.possessions, 'possession'),
      },
      relations: Array.isArray(source.relations) ? source.relations.map((item, index) => {
        const entry = item && typeof item === 'object' ? item : {};

        return {
          id: typeof entry.id === 'string' && entry.id ? entry.id : `relation-${index + 1}`,
          who: typeof entry.who === 'string' ? entry.who : '',
          die: isDie(entry.die) ? entry.die : 'd6',
          sign: ['favorable', 'neutral', 'angry'].includes(entry.sign) ? entry.sign : 'neutral',
          note: typeof entry.note === 'string' ? entry.note : '',
        };
      }) : [],
      consumables: Array.isArray(source.consumables) ? source.consumables.map((item, index) => {
        const entry = item && typeof item === 'object' ? item : {};

        return {
          id: typeof entry.id === 'string' && entry.id ? entry.id : `consumable-${index + 1}`,
          name: typeof entry.name === 'string' ? entry.name : '',
          count: Number.isFinite(Number(entry.count)) ? Math.max(0, Math.trunc(Number(entry.count))) : 1,
          note: typeof entry.note === 'string' ? entry.note : '',
        };
      }) : [],
      techniques: Array.isArray(source.techniques) ? source.techniques.map((item, index) => {
        const entry = item && typeof item === 'object' ? item : {};

        return {
          id: typeof entry.id === 'string' && entry.id ? entry.id : `technique-${index + 1}`,
          name: typeof entry.name === 'string' ? entry.name : '',
          basis: typeof entry.basis === 'string' ? entry.basis : '',
          die: isDie(entry.die) ? entry.die : 'd6',
          tags: typeof entry.tags === 'string' ? entry.tags : '',
          property: typeof entry.property === 'string' ? entry.property : '',
          sfx: typeof entry.sfx === 'string' ? entry.sfx : '',
          limit: typeof entry.limit === 'string' ? entry.limit : '',
        };
      }) : [],
      corruption: normalizeCorruption(source.corruption, defaults.corruption),
      meditationNotes: typeof source.meditationNotes === 'string' ? source.meditationNotes : '',
      breakthroughNotes: typeof source.breakthroughNotes === 'string' ? source.breakthroughNotes : '',
      notes: typeof source.notes === 'string' ? source.notes : '',
    };
  }

  return {
    ...source,
    preset: 'custom',
    plotPoints,
    customSets: normalizeCustomSets(source.customSets),
    notes: typeof source.notes === 'string' ? source.notes : '',
  };
}

/**
 * Шаблон нового персонажа (без id).
 * @returns {Record<string, unknown>}
 */
export function createDefaultActorTemplate() {
  return {
    entityType: 'actor',
    actorType: 'character',
    name: 'Новый персонаж',
    system: normalizeActorSystem(createJadeEmpireDefaults()),
  };
}
