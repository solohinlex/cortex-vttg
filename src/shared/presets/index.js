/**
 * Реестр пресетов Cortex Prime.
 *
 * Ядро и UI обращаются к пресетам только через этот реестр, не импортируя
 * конкретные хаки напрямую. Встроенный базовый пресет — `custom` (Cortex
 * Prime); собственный пресет мира (`world`) живёт в записи мира и
 * передаётся контекстом.
 */
import { basePreset } from './base.js';
import {
  WORLD_PRESET_ID,
  createWorldDefaults,
  normalizeWorldPreset,
  worldPreset,
} from './world.js';

/** Встроенные пресеты в списке выбора на листе. */
export const PRESETS = [basePreset];

/**
 * @param {unknown} [worldPresetValue]
 * @returns {{ id: string, label: string }[]}
 */
export function listPresets(worldPresetValue) {
  const list = PRESETS.map(({ id, label }) => ({ id, label }));

  if (worldPresetValue) {
    list.push({
      id: WORLD_PRESET_ID,
      label: normalizeWorldPreset(worldPresetValue).label,
    });
  }

  return list;
}

/**
 * @param {unknown} id
 * @param {unknown} [worldPresetValue]
 */
export function getPreset(id, worldPresetValue) {
  if (id === WORLD_PRESET_ID) {
    return {
      ...worldPreset,
      label: worldPresetValue ? normalizeWorldPreset(worldPresetValue).label : worldPreset.label,
    };
  }

  return PRESETS.find((preset) => preset.id === id) ?? basePreset;
}

/**
 * @param {Record<string, unknown>} [context]
 */
function readWorldPreset(context) {
  return context && typeof context === 'object' && context.worldPreset
    ? context.worldPreset
    : null;
}

/**
 * @param {Record<string, unknown>} [data]
 * @param {{ worldPreset?: unknown }} [context]
 */
export function normalizeActorSystem(data, context = {}) {
  const source = data && typeof data === 'object' ? data : {};
  const worldPresetValue = readWorldPreset(context);

  return getPreset(source.preset, worldPresetValue).normalizeSystem(source, worldPresetValue);
}

/**
 * @param {Record<string, unknown>} [system]
 * @param {{ worldPreset?: unknown }} [context]
 */
export function collectTraitSets(system, context = {}) {
  const source = system && typeof system === 'object' ? system : {};
  const worldPresetValue = readWorldPreset(context);

  return getPreset(source.preset, worldPresetValue).buildTraitSets(source, worldPresetValue);
}

/**
 * Шаблон нового персонажа (без id): пресет мира, если он задан, иначе
 * базовый Cortex Prime.
 * @param {{ worldPreset?: unknown }} [context]
 * @returns {Record<string, unknown>}
 */
export function createDefaultActorTemplate(context = {}) {
  const worldPresetValue = readWorldPreset(context);

  if (worldPresetValue) {
    return {
      entityType: 'actor',
      actorType: 'character',
      name: 'Новый персонаж',
      system: normalizeActorSystem(createWorldDefaults(worldPresetValue), {
        worldPreset: worldPresetValue,
      }),
    };
  }

  return {
    entityType: 'actor',
    actorType: 'character',
    name: 'Новый персонаж',
    system: normalizeActorSystem(basePreset.createDefaults()),
  };
}
