/**
 * Базовый пресет Cortex Prime (ид `custom` для совместимости с сохранёнными
 * актёрами): Отличия ×3, пользовательские трейт-сеты, ОС и заметки.
 * Никаких полей конкретных хаков здесь нет.
 */
import {
  isDie,
  normalizeDistinctions,
  normalizePlotPoints,
  normalizeTraitList,
} from '../core.js';

export const BASE_PRESET_ID = 'custom';

export const BASE_PRESET_LABEL = 'Cortex Prime';

/**
 * Нормализует пользовательские трейт-сеты универсального пресета.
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

/** Стартовые значения базового пресета. */
export function createBaseDefaults() {
  return {
    preset: BASE_PRESET_ID,
    plotPoints: 1,
    isNpc: false,
    distinctions: normalizeDistinctions(),
    customSets: [],
    notes: '',
  };
}

/**
 * Нормализует систему актёра базового пресета. Посторонние поля сохраняются,
 * чтобы переключение пресетов не теряло данные хака.
 * @param {Record<string, unknown>} [data]
 * @returns {Record<string, unknown>}
 */
export function normalizeBaseSystem(data) {
  const source = data && typeof data === 'object' ? data : {};

  return {
    ...source,
    preset: BASE_PRESET_ID,
    plotPoints: normalizePlotPoints(source.plotPoints, createBaseDefaults().plotPoints),
    isNpc: Boolean(source.isNpc),
    distinctions: normalizeDistinctions(source.distinctions),
    customSets: normalizeCustomSets(source.customSets),
    notes: typeof source.notes === 'string' ? source.notes : '',
  };
}

/**
 * Трейт-сеты базового пресета для роллера: Отличия + пользовательские сеты.
 * @param {Record<string, unknown>} [system]
 */
export function buildBaseTraitSets(system) {
  const source = system && typeof system === 'object' ? system : {};
  const sets = [];
  const distinctions = normalizeDistinctions(source.distinctions);

  sets.push({
    id: 'distinctions',
    label: 'Отличия',
    kind: 'distinctions',
    traits: distinctions.map((entry, index) => ({
      id: typeof entry.id === 'string' && entry.id ? entry.id : `distinction-${index + 1}`,
      label: typeof entry.label === 'string' && entry.label.trim()
        ? entry.label.trim()
        : `Отличие ${index + 1}`,
      die: 'd8',
    })),
  });

  for (const set of normalizeCustomSets(source.customSets)) {
    const traits = set.traits
      .filter((item) => item && typeof item.label === 'string' && item.label.trim())
      .map((item) => ({
        id: item.id,
        label: item.label.trim(),
        die: isDie(item.die) ? item.die : 'd6',
      }));

    if (traits.length > 0) {
      sets.push({
        id: set.id,
        label: set.label.trim() || 'Трейт-сет',
        kind: 'custom',
        traits,
      });
    }
  }

  return sets;
}

/** В оппозицию против персонажа базовый пресет ничего не отправляет. */
function baseOppositionTraits() {
  return [];
}

export const basePreset = {
  id: BASE_PRESET_ID,
  label: BASE_PRESET_LABEL,
  createDefaults: createBaseDefaults,
  normalizeSystem: normalizeBaseSystem,
  buildTraitSets: buildBaseTraitSets,
  oppositionTraits: baseOppositionTraits,
};
