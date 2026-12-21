/**
 * Реестр пресетов Cortex Prime.
 *
 * Ядро и UI обращаются к пресетам только через этот реестр, не импортируя
 * конкретные хаки напрямую.
 */
import { BASE_PRESET_ID, basePreset } from './base.js';
import { jadeEmpirePreset } from './jade-empire.js';

/** Порядок пресетов в списке выбора на листе. */
export const PRESETS = [basePreset, jadeEmpirePreset];

export const DEFAULT_PRESET_ID = BASE_PRESET_ID;

/** @returns {{ id: string, label: string }[]} */
export function listPresets() {
  return PRESETS.map(({ id, label }) => ({ id, label }));
}

/** @param {unknown} id */
export function getPreset(id) {
  return PRESETS.find((preset) => preset.id === id) ?? basePreset;
}

/** @param {Record<string, unknown>} [data] */
export function normalizeActorSystem(data) {
  const source = data && typeof data === 'object' ? data : {};

  return getPreset(source.preset).normalizeSystem(source);
}

/** @param {Record<string, unknown>} [system] */
export function collectTraitSets(system) {
  const source = system && typeof system === 'object' ? system : {};

  return getPreset(source.preset).buildTraitSets(source);
}

/** @param {Record<string, unknown>} [system] */
export function collectOppositionTraits(system) {
  const source = system && typeof system === 'object' ? system : {};

  return getPreset(source.preset).oppositionTraits(source);
}

/**
 * Шаблон нового персонажа (без id) — базовый Cortex Prime.
 * @returns {Record<string, unknown>}
 */
export function createDefaultActorTemplate() {
  return {
    entityType: 'actor',
    actorType: 'character',
    name: 'Новый персонаж',
    system: normalizeActorSystem(basePreset.createDefaults()),
  };
}
