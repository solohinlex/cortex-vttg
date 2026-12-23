/**
 * Существа VTTG: лёгкая сущность мастера с 1–4 базовыми трейтами.
 *
 * Отличается от актёра-НПЦ тем, что у существа нет пресета, Отличий,
 * трейт-сетов, состояний и личных ОС — только трейты и заметки. В бросках
 * существо использует ресурс мастера (Doom Pool или ОС мастера), трейты
 * сцены и состояния цели, как обычный НПЦ.
 */
import { isDie } from './core.js';

/** Максимум базовых трейтов существа. */
export const CREATURE_MAX_TRAITS = 4;

/** Кубик нового/неизвестного трейта существа. */
export const DEFAULT_CREATURE_DIE = 'd8';

/**
 * Нормализует список базовых трейтов существа. Хранит не больше
 * `CREATURE_MAX_TRAITS` записей; пустые подписи сохраняются, чтобы редактор
 * не терял строку во время ввода (в бросок они не попадают).
 *
 * @param {unknown} value
 * @returns {{ id: string, label: string, die: string }[]}
 */
export function normalizeCreatureTraits(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.slice(0, CREATURE_MAX_TRAITS).map((item, index) => {
    const source = item && typeof item === 'object' ? item : {};

    return {
      id: typeof source.id === 'string' && source.id ? source.id : `creature-trait-${index + 1}`,
      label: typeof source.label === 'string' ? source.label : '',
      die: isDie(source.die) ? source.die : DEFAULT_CREATURE_DIE,
    };
  });
}

/**
 * Нормализует систему существа. Посторонние поля сохраняются.
 * @param {Record<string, unknown>} [data]
 * @returns {Record<string, unknown>}
 */
export function normalizeCreatureSystem(data) {
  const source = data && typeof data === 'object' ? data : {};

  return {
    ...source,
    traits: normalizeCreatureTraits(source.traits),
    notes: typeof source.notes === 'string' ? source.notes : '',
  };
}

/** Стартовые значения системы нового существа. */
export function createDefaultCreatureSystem() {
  return {
    traits: [
      {
        id: 'creature-trait-1',
        label: '',
        die: DEFAULT_CREATURE_DIE,
      },
    ],
    notes: '',
  };
}

/** Шаблон нового существа (без id) для листа VTTG. */
export function createDefaultCreature() {
  return {
    entityType: 'creature',
    name: 'Новое существо',
    system: createDefaultCreatureSystem(),
  };
}

/**
 * Трейт-сеты существа для роллера: один сет «Трейты существа», все выбранные
 * трейты бесплатны (до `CREATURE_MAX_TRAITS` штук).
 * @param {Record<string, unknown>} [system]
 */
export function buildCreatureTraitSets(system) {
  const normalized = normalizeCreatureSystem(system);
  const traits = normalized.traits
    .filter((trait) => trait.label.trim())
    .map((trait) => ({
      id: trait.id,
      label: trait.label.trim(),
      die: trait.die,
    }));

  if (traits.length === 0) {
    return [];
  }

  return [
    {
      id: 'creature',
      label: 'Трейты существа',
      kind: 'creature',
      freeTraits: true,
      traits,
    },
  ];
}

/**
 * Короткий бейдж существа для списка (например, «d8 · d6»).
 * @param {Record<string, unknown>} [system]
 * @returns {string | undefined}
 */
export function formatCreatureBadge(system) {
  const normalized = normalizeCreatureSystem(system);
  const dice = normalized.traits
    .filter((trait) => trait.label.trim())
    .map((trait) => trait.die);

  return dice.length > 0 ? dice.join(' · ') : undefined;
}
