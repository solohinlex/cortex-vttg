/**
 * Ядро Cortex Prime: чистые правила без привязки к пресетам и опциям.
 *
 * Кубики и Step Up/Down, пул, хитчи, сумма/эффект, ОС, нормализация
 * базовых полей. Doom Pool и пресеты живут отдельно (features/presets).
 */

/** Лестница кубиков Cortex Prime. */
export const DIE_STEPS = ['d4', 'd6', 'd8', 'd10', 'd12'];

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
 * Нормализует личные состояния актёра (базовый пресет): список с кубиком,
 * признаком «Стойкая» и заметкой. Элементы без подписи сохраняются, чтобы
 * редактор не терял строку во время ввода.
 *
 * @param {unknown} value
 * @param {string} [prefix]
 * @returns {{ id: string, label: string, die: string | null, permanent: boolean, note: string }[]}
 */
export function normalizeStateList(value, prefix = 'state') {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.map((item, index) => {
    const source = item && typeof item === 'object' ? item : {};

    return {
      id: typeof source.id === 'string' && source.id ? source.id : `${prefix}-${index + 1}`,
      label: typeof source.label === 'string' ? source.label : '',
      die: isDie(source.die) ? source.die : null,
      permanent: Boolean(source.permanent),
      note: typeof source.note === 'string' ? source.note : '',
    };
  });
}

/**
 * Нормализует Отличия (универсальный обязательный сет Cortex Prime: 3 штуки).
 * @param {unknown} value
 * @returns {{ id: string, label: string, die: string }[]}
 */
export function normalizeDistinctions(value) {
  const list = Array.isArray(value) ? value : [];
  const result = [];

  for (let index = 0; index < 3; index += 1) {
    const entry = list[index] && typeof list[index] === 'object' ? list[index] : {};

    result.push({
      id: typeof entry.id === 'string' && entry.id ? entry.id : `distinction-${index + 1}`,
      label: typeof entry.label === 'string' ? entry.label : '',
      die: isDie(entry.die) ? entry.die : 'd8',
    });
  }

  return result;
}

/**
 * Нормализует число ОС (неотрицательное целое).
 * @param {unknown} value
 * @param {number} [fallback]
 * @returns {number}
 */
export function normalizePlotPoints(value, fallback = 0) {
  return Number.isFinite(Number(value)) ? Math.max(0, Math.trunc(Number(value))) : fallback;
}

/**
 * Собирает кубики пула из выбранных трейтов и ручных дополнений.
 * Первый выбранный трейт из сета бесплатен, каждый следующий — 1 ОС.
 * Для сета с `freeTraits: true` (трейты существа) бесплатны все трейты.
 *
 * @param {{
 *   sets: { id: string, label: string, traits: { id: string, label: string, die: string }[], freeTraits?: boolean }[],
 *   selectedBySet: Record<string, string[]>,
 *   assets?: { id: string, label?: string, die: string }[],
 *   paidExtras?: { id: string, label?: string, die: string }[],
 *   helps?: { id: string, label?: string, die: string }[],
 * }} input
 * @returns {{ key: string, die: string, label: string, source: string, kind: string, ppCost: number, setId?: string, traitId?: string }[]}
 */
export function buildPoolDice(input) {
  const { sets = [], selectedBySet = {}, assets = [], paidExtras = [], helps = [] } = input ?? {};
  const pool = [];

  for (const set of sets) {
    const traitById = new Map(set.traits.map((trait) => [trait.id, trait]));
    const selectedIds = Array.isArray(selectedBySet[set.id]) ? selectedBySet[set.id] : [];
    const freeTraits = set.freeTraits === true;

    selectedIds.forEach((traitId, index) => {
      const trait = traitById.get(traitId);

      if (!trait) {
        return;
      }

      pool.push({
        key: `trait:${set.id}:${trait.id}`,
        die: trait.die,
        label: trait.label,
        source: set.label,
        kind: 'trait',
        setId: set.id,
        traitId: trait.id,
        ppCost: freeTraits || index === 0 ? 0 : 1,
      });
    });
  }

  assets.forEach((row, index) => {
    pool.push({
      key: `asset:${row.id ?? index}`,
      die: isDie(row.die) ? row.die : 'd6',
      label: row.label?.trim() || 'Ассет',
      source: 'Ассет',
      kind: 'asset',
      ppCost: 0,
    });
  });

  paidExtras.forEach((row, index) => {
    pool.push({
      key: `paid:${row.id ?? index}`,
      die: isDie(row.die) ? row.die : 'd6',
      label: row.label?.trim() || 'Доп. кубик',
      source: 'За ОС',
      kind: 'paid',
      ppCost: 1,
    });
  });

  helps.forEach((row, index) => {
    pool.push({
      key: `help:${row.id ?? index}`,
      die: isDie(row.die) ? row.die : 'd6',
      label: row.label?.trim() || 'Помощь союзника',
      source: 'Помощь',
      kind: 'help',
      ppCost: 0,
    });
  });

  return pool;
}

/**
 * Суммарная стоимость ОС за кубики пула до броска.
 * @param {{ ppCost?: number }[]} poolDice
 * @returns {number}
 */
export function poolPlotPointCost(poolDice) {
  return (poolDice ?? []).reduce((total, entry) => total + (Number(entry.ppCost) || 0), 0);
}

/**
 * Формула для роллера VTTG: `1к8+1к6+...`.
 * @param {{ die: string }[] | string[]} dice
 * @returns {string}
 */
export function buildPoolFormula(dice) {
  return (dice ?? [])
    .map((entry) => (typeof entry === 'string' ? entry : entry?.die))
    .filter((die) => isDie(die))
    .map((die) => `1к${dieSides(die)}`)
    .join('+');
}

/**
 * Раскладывает результат parseAndRoll по кубикам пула.
 * VTTG может сгруппировать одинаковые кубики; значения раздаются по порядку.
 *
 * @param {{ key: string, die: string, label: string, kind: string, ppCost?: number }[]} poolDice
 * @param {{ dice?: { sides: number, values: number[] }[] }} rollData
 * @returns {{ key: string, die: string, sides: number, label: string, kind: string, value: number, hitch: boolean, index: number }[]}
 */
export function distributeRolledDice(poolDice, rollData) {
  const groups = Array.isArray(rollData?.dice) ? rollData.dice : [];
  const valuesBySides = new Map();

  for (const group of groups) {
    const sides = Number(group?.sides);

    if (!Number.isFinite(sides)) {
      continue;
    }

    const bucket = valuesBySides.get(sides) ?? [];

    for (const value of group.values ?? []) {
      bucket.push(Number(value));
    }

    valuesBySides.set(sides, bucket);
  }

  return (poolDice ?? []).map((entry, index) => {
    const sides = dieSides(entry.die);
    const bucket = valuesBySides.get(sides) ?? [];
    const value = bucket.shift();

    if (value === undefined) {
      throw new Error(`Роллер не вернул значение для кубика ${entry.die}`);
    }

    valuesBySides.set(sides, bucket);

    return {
      key: entry.key,
      die: entry.die,
      sides,
      label: entry.label,
      kind: entry.kind,
      value,
      hitch: value === 1,
      index,
    };
  });
}

/**
 * Сколько кубиков должно пойти в сумму.
 * @param {number} usableCount число доступных (не хитчей) кубиков
 * @param {boolean} [third] включён ли третий кубик за ОС
 * @returns {number}
 */
export function requiredTotalCount(usableCount, third = false) {
  if (usableCount < 3) {
    return usableCount;
  }

  return third ? 3 : 2;
}

/**
 * Предлагает распределение кубиков: лучшие два в сумму, лучший по грани из
 * оставшихся — в эффект. При включённом третьем кубике — три в сумму.
 *
 * @param {{ key: string, die: string, sides: number, value: number, hitch: boolean, index: number }[]} rolled
 * @param {{ third?: boolean }} [options]
 * @returns {{ totalKeys: string[], effectKey: string | null }}
 */
export function suggestRollSelection(rolled, options = {}) {
  const entries = rolled ?? [];
  const activeHitchKeys = Array.isArray(options.hitchKeys)
    ? new Set(options.hitchKeys)
    : new Set(entries.filter((entry) => entry.hitch).map((entry) => entry.key));
  const usable = entries.filter((entry) => !entry.hitch && !activeHitchKeys.has(entry.key));
  const required = requiredTotalCount(usable.length, Boolean(options.third));

  if (usable.length < 3) {
    return { totalKeys: usable.map((entry) => entry.key), effectKey: null };
  }

  const sorted = [...usable].sort(
    (a, b) => b.value - a.value || b.sides - a.sides || a.index - b.index,
  );
  const total = sorted.slice(0, required);
  const totalSet = new Set(total.map((entry) => entry.key));
  const remaining = usable.filter((entry) => !totalSet.has(entry.key));
  const effect = remaining.length > 0
    ? [...remaining].sort((a, b) => b.sides - a.sides || b.value - a.value || a.index - b.index)[0]
    : null;

  return {
    totalKeys: total.map((entry) => entry.key),
    effectKey: effect ? effect.key : null,
  };
}

/**
 * Проверяет и считает итог броска Cortex по выбранным кубикам.
 * Никогда не бросает: при неполном выборе возвращает valid: false и причину.
 *
 * `hitchKeys` — ключи кубиков, которые считаются активными хитчами или
 * возможностями. Если не передан, активны все выпавшие `1` (`entry.hitch`).
 * Отмеченный хитчем кубик с другим значением исключается из доступных для
 * суммы/эффекта; снятая отметка с `1` не возвращает его в сумму/эффект.
 *
 * @param {{ key: string, die: string, sides: number, value: number, hitch: boolean }[]} rolled
 * @param {{ totalKeys?: string[], effectKey?: string | null, third?: boolean, hitchKeys?: string[] }} [selection]
 * @returns {{
 *   valid: boolean,
 *   error: string | null,
 *   hitches: number,
 *   ignoredHitches: number,
 *   extraHitches: number,
 *   hitchKeys: string[],
 *   usableCount: number,
 *   requiredTotal: number,
 *   requiredEffect: boolean,
 *   total: number,
 *   totalKeys: string[],
 *   effectKey: string | null,
 *   effectDie: string,
 *   totalDice: { key: string, die: string, value: number }[],
 *   effectDice: { key: string, die: string, value: number } | null,
 * }}
 */
export function evaluateCortexSelection(rolled, selection = {}) {
  const entries = rolled ?? [];
  const entryByKey = new Map(entries.map((entry) => [entry.key, entry]));
  const activeHitchSet = new Set();

  if (Array.isArray(selection.hitchKeys)) {
    for (const key of selection.hitchKeys) {
      if (entryByKey.has(key)) {
        activeHitchSet.add(key);
      }
    }
  } else {
    for (const entry of entries) {
      if (entry.hitch) {
        activeHitchSet.add(entry.key);
      }
    }
  }

  const baseHitches = entries.filter((entry) => entry.hitch);
  const hitches = activeHitchSet.size;
  const ignoredHitches = baseHitches.filter((entry) => !activeHitchSet.has(entry.key)).length;
  const extraHitches = [...activeHitchSet].filter((key) => !entryByKey.get(key)?.hitch).length;
  const hitchKeys = [...activeHitchSet];
  const usable = entries.filter((entry) => !entry.hitch && !activeHitchSet.has(entry.key));
  const requiredTotal = requiredTotalCount(usable.length, Boolean(selection.third));
  const hitchInfo = { hitches, ignoredHitches, extraHitches, hitchKeys };

  if (usable.length < 3) {
    const totalDice = usable.map((entry) => ({ key: entry.key, die: entry.die, value: entry.value }));

    return {
      valid: true,
      error: null,
      ...hitchInfo,
      usableCount: usable.length,
      requiredTotal,
      requiredEffect: false,
      total: sumDice(totalDice),
      totalKeys: usable.map((entry) => entry.key),
      effectKey: null,
      effectDie: 'd4',
      totalDice,
      effectDice: null,
    };
  }

  const usableByKey = new Map(usable.map((entry) => [entry.key, entry]));
  const requestedTotal = Array.isArray(selection.totalKeys) ? selection.totalKeys : [];
  const uniqueTotal = [];
  const seen = new Set();

  for (const key of requestedTotal) {
    if (usableByKey.has(key) && !seen.has(key)) {
      seen.add(key);
      uniqueTotal.push(usableByKey.get(key));
    }
  }

  let error = null;

  if (uniqueTotal.length !== requiredTotal) {
    error = `Выберите ${requiredTotal} ${requiredTotal === 1 ? 'кубик' : 'кубика'} в сумму`;
  }

  const remaining = usable.filter((entry) => !seen.has(entry.key));
  const requestedEffectKey = selection.effectKey ?? null;
  const requiredEffect = remaining.length > 0;
  let effect = null;

  if (requiredEffect) {
    if (requestedEffectKey && remaining.some((entry) => entry.key === requestedEffectKey)) {
      effect = remaining.find((entry) => entry.key === requestedEffectKey) ?? null;
    } else if (!error) {
      error = 'Выберите эффект-кубик';
    }
  } else if (requestedEffectKey && !seen.has(requestedEffectKey)) {
    error = 'Эффект-кубик должен быть из оставшихся кубиков';
  }

  const totalDice = uniqueTotal.map((entry) => ({
    key: entry.key,
    die: entry.die,
    value: entry.value,
  }));

  return {
    valid: error === null,
    error,
    ...hitchInfo,
    usableCount: usable.length,
    requiredTotal,
    requiredEffect,
    total: sumDice(totalDice),
    totalKeys: uniqueTotal.map((entry) => entry.key),
    effectKey: effect ? effect.key : null,
    effectDie: effect ? effect.die : 'd4',
    totalDice,
    effectDice: effect ? { key: effect.key, die: effect.die, value: effect.value } : null,
  };
}

/**
 * Изменение ОС по итогам броска: траты до броска + третий кубик в сумму,
 * начисление за хитчи (по 1 ОС за хитч).
 *
 * @param {{ spentBefore?: number, third?: boolean, hitches?: number }} input
 * @returns {{ spent: number, gained: number, delta: number }}
 */
export function computePlotPointChange(input = {}) {
  const spentBefore = Math.max(0, Math.trunc(Number(input.spentBefore) || 0));
  const third = Boolean(input.third);
  const hitches = Math.max(0, Math.trunc(Number(input.hitches) || 0));
  const hinder = Math.max(0, Math.trunc(Number(input.hinder) || 0));
  const spent = spentBefore + (third ? 1 : 0);
  const gained = hitches + hinder;

  return { spent, gained, delta: gained - spent, hitches, hinder };
}
