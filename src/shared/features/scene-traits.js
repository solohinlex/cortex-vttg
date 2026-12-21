/**
 * Трейты сцены: «Пожар 1d8», «Толпа крестьян 2d6».
 *
 * Хранятся записью системы на сцене (`scene:<id>`, владелец `cortex-prime`,
 * видимость `all`), удаляются вместе со сценой. Выбранные трейты добавляют
 * свои кубики в пул броска бесплатно (`kind: 'scene'`).
 */
import { isDie } from '../core.js';

export const SCENE_TRAITS_OWNER_ID = 'cortex-prime';
export const SCENE_TRAIT_MAX_COUNT = 5;

/**
 * @param {unknown} sceneId
 * @returns {string | null}
 */
export function buildSceneRecordScope(sceneId) {
  const id = typeof sceneId === 'string' ? sceneId.trim() : '';

  return id ? `scene:${id}` : null;
}

/**
 * Приводит запись трейтов сцены к виду `{ traits: [{ id, label, die, count }] }`.
 * Пустые названия отбрасываются; значения-не массивы дают пустой список.
 * @param {unknown} value
 * @returns {{ traits: { id: string, label: string, die: string, count: number }[] }}
 */
export function normalizeSceneTraits(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const list = Array.isArray(value) ? value : Array.isArray(source.traits) ? source.traits : [];
  const traits = [];

  list.forEach((item, index) => {
    if (!item || typeof item !== 'object') {
      return;
    }

    const label = typeof item.label === 'string' ? item.label.trim() : '';

    if (!label) {
      return;
    }

    const id = typeof item.id === 'string' && item.id ? item.id : `scene-trait-${index + 1}`;
    const die = isDie(item.die) ? item.die : 'd6';
    const numericCount = Math.trunc(Number(item.count));
    const count = Number.isFinite(numericCount)
      ? Math.min(SCENE_TRAIT_MAX_COUNT, Math.max(1, numericCount))
      : 1;

    traits.push({ id, label, die, count });
  });

  return { traits };
}

/**
 * Кубики одного трейта сцены: `{ die: 'd6', count: 2 }` → `['d6', 'd6']`.
 * @param {{ die?: string, count?: number }} trait
 * @returns {string[]}
 */
export function expandSceneTraitDice(trait) {
  const die = isDie(trait?.die) ? trait.die : 'd6';
  const numericCount = Math.trunc(Number(trait?.count));
  const count = Number.isFinite(numericCount)
    ? Math.min(SCENE_TRAIT_MAX_COUNT, Math.max(1, numericCount))
    : 1;

  return Array.from({ length: count }, () => die);
}

/**
 * Записи кубиков выбранных трейтов сцены для пула броска.
 * @param {unknown} traitsValue значение записи или массив трейтов
 * @param {string[]} [selectedIds]
 * @returns {{ key: string, die: string, label: string, source: string, kind: string, ppCost: number }[]}
 */
export function buildSceneTraitPoolEntries(traitsValue, selectedIds = []) {
  const selected = new Set(Array.isArray(selectedIds) ? selectedIds : []);
  const entries = [];

  for (const trait of normalizeSceneTraits(traitsValue).traits) {
    if (!selected.has(trait.id)) {
      continue;
    }

    expandSceneTraitDice(trait).forEach((die, index) => {
      entries.push({
        key: `scene:${trait.id}:${index}`,
        die,
        label: trait.label,
        source: 'Трейт сцены',
        kind: 'scene',
        ppCost: 0,
      });
    });
  }

  return entries;
}
