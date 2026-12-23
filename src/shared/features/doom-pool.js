/**
 * Фича «Doom Pool» (опциональное правило Cortex Prime).
 *
 * Пул мастера: d6–d12, старт 2d6, +d6 за хитчи игроков, слияние/деление,
 * удаление нижнего кубика (возможность), критическое завершение при 2d12.
 * Подключается настройкой мира `doomPool` (по умолчанию выключена).
 */
import { dieSides, isDie } from '../core.js';

export const DOOM_POOL_OWNER_ID = 'cortex-prime';
export const DOOM_POOL_SCOPE = 'world';
export const DOOM_POOL_SETTING_KEY = 'doomPool';

export const DOOM_POOL_SETTING = {
  key: DOOM_POOL_SETTING_KEY,
  label: 'Doom Pool',
  description: 'Опциональное правило: пул мастера (d6–d12), который растёт от хитчей игроков и тратится мастером.',
  type: 'boolean',
  default: false,
  playerReadable: true,
};

/** Допустимые грани Doom Pool (без d4). */
export const DOOM_POOL_DICE = ['d6', 'd8', 'd10', 'd12'];

/** Верхний предел пула: защищает запись мира от бесконечного роста. */
export const MAX_DOOM_POOL_DICE = 30;

/** Пул по умолчанию в начале сцены. */
export const DEFAULT_DOOM_POOL = ['d6', 'd6'];

/**
 * Приводит запись пула к массиву кубиков.
 * @param {unknown} value массив кубиков либо `{ dice: [...] }`
 * @param {string[]} [fallback]
 * @returns {string[]}
 */
export function normalizeDoomPool(value, fallback = DEFAULT_DOOM_POOL) {
  const source = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && Array.isArray(value.dice)
      ? value.dice
      : null;

  if (!source) {
    return [...fallback].slice(0, MAX_DOOM_POOL_DICE);
  }

  return source.filter((die) => DOOM_POOL_DICE.includes(die)).slice(0, MAX_DOOM_POOL_DICE);
}

/**
 * Добавляет d6 за каждый хитч, не превышая предел пула.
 * @param {string[]} pool
 * @param {number} hitches
 * @returns {string[]}
 */
export function addHitchesToDoomPool(pool, hitches) {
  const result = [...(pool ?? [])].slice(0, MAX_DOOM_POOL_DICE);
  const count = Math.max(0, Math.trunc(Number(hitches) || 0));
  const room = Math.max(0, MAX_DOOM_POOL_DICE - result.length);

  for (let index = 0; index < Math.min(count, room); index += 1) {
    result.push('d6');
  }

  return result;
}

/**
 * Применяет событие «хитчи игрока» к текущему значению записи Doom Pool.
 * Проверяет границы количества хитчей за одно событие и возвращает новое
 * значение записи либо `null`, если событие негодно.
 *
 * @param {unknown} currentValue текущее значение записи (массив или `{ dice }`)
 * @param {unknown} amount число хитчей
 * @returns {{ dice: string[], added: number } | null}
 */
export function applyDoomPoolHitches(currentValue, amount) {
  const count = Math.trunc(Number(amount));

  if (!Number.isFinite(count) || count < 1 || count > 30) {
    return null;
  }

  const pool = normalizeDoomPool(currentValue);
  const dice = addHitchesToDoomPool(pool, count);

  return {
    dice,
    added: dice.length - pool.length,
  };
}

/**
 * Добавляет один кубик в пул.
 * @param {string[]} pool
 * @param {string} [die]
 * @returns {string[]}
 */
export function addDoomDie(pool, die = 'd6') {
  const result = [...(pool ?? [])];

  if (result.length >= MAX_DOOM_POOL_DICE) {
    return result;
  }

  return [...result, DOOM_POOL_DICE.includes(die) ? die : 'd6'];
}

/**
 * Удаляет кубик по индексу.
 * @param {string[]} pool
 * @param {number} index
 * @returns {string[]}
 */
export function removeDoomDie(pool, index) {
  return (pool ?? []).filter((_, i) => i !== index);
}

/**
 * Забирает нижний кубик пула (самый младший по грани; при равенстве — любой).
 * Используется возможностью за 1 ОС.
 * @param {string[]} pool
 * @returns {{ pool: string[], die: string | null }}
 */
export function takeLowestDoomDie(pool) {
  const entries = pool ?? [];

  if (entries.length === 0) {
    return { pool: [], die: null };
  }

  let lowestIndex = 0;

  for (let index = 1; index < entries.length; index += 1) {
    if (dieSides(entries[index]) < dieSides(entries[lowestIndex])) {
      lowestIndex = index;
    }
  }

  return {
    pool: entries.filter((_, index) => index !== lowestIndex),
    die: entries[lowestIndex],
  };
}

/**
 * Слияние двух одинаковых кубиков в один на ступень выше (2d6 → d8).
 * d12 не сливается.
 * @param {string[]} pool
 * @param {string} die
 * @returns {string[] | null}
 */
export function mergeDoomDice(pool, die) {
  const entries = pool ?? [];
  const steps = DOOM_POOL_DICE;

  if (!DOOM_POOL_DICE.includes(die)) {
    return null;
  }

  const index = steps.indexOf(die);

  if (index >= steps.length - 1) {
    return null;
  }

  const first = entries.indexOf(die);
  const second = entries.indexOf(die, first + 1);

  if (first === -1 || second === -1) {
    return null;
  }

  const result = [...entries];

  result.splice(second, 1);
  result.splice(first, 1, steps[index + 1]);

  return result;
}

/**
 * Грани, которые можно слить (есть хотя бы две штуки, и это не d12).
 * @param {string[]} pool
 * @returns {string[]}
 */
export function mergeableDoomDice(pool) {
  return DOOM_POOL_DICE.slice(0, -1).filter(
    (die) => (pool ?? []).filter((entry) => entry === die).length >= 2,
  );
}

/**
 * Деление одного кубика на два на ступень ниже (d8 → 2d6).
 * d6 при делении уходит из пула (d4 в Doom Pool не бывает).
 * @param {string[]} pool
 * @param {number} index
 * @returns {string[] | null}
 */
export function splitDoomDie(pool, index) {
  const entries = pool ?? [];
  const die = entries[index];

  if (!DOOM_POOL_DICE.includes(die)) {
    return null;
  }

  const steps = DOOM_POOL_DICE;
  const stepIndex = steps.indexOf(die);
  const result = [...entries];
  const replacement = stepIndex <= 0
    ? []
    : [steps[stepIndex - 1], steps[stepIndex - 1]];

  result.splice(index, 1, ...replacement);

  if (result.length > MAX_DOOM_POOL_DICE) {
    return null;
  }

  return result;
}

/**
 * Критическое завершение: в пуле есть хотя бы 2d12.
 * @param {string[]} pool
 * @returns {boolean}
 */
export function hasCriticalDoomPool(pool) {
  return (pool ?? []).filter((die) => die === 'd12').length >= 2;
}

/**
 * Текстовое представление пула: «2d6 + d8».
 * @param {string[]} pool
 * @returns {string}
 */
export function formatDoomPool(pool) {
  const entries = pool ?? [];

  if (entries.length === 0) {
    return 'пусто';
  }

  return DOOM_POOL_DICE
    .map((die) => {
      const count = entries.filter((entry) => entry === die).length;

      return count > 0 ? (count > 1 ? `${count}${die}` : die) : null;
    })
    .filter(Boolean)
    .join(' + ');
}

/**
 * Проверка допустимого кубика Doom Pool.
 * @param {unknown} die
 * @returns {boolean}
 */
export function isDoomDie(die) {
  return isDie(die) && DOOM_POOL_DICE.includes(die);
}
