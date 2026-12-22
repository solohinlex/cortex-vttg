/**
 * Реестр пресетов Cortex Prime.
 *
 * Ядро и UI обращаются к пресетам только через этот реестр, не импортируя
 * конкретные хаки напрямую. Встроенный базовый пресет — `custom` (Cortex
 * Prime); собственный пресет мира (`world`) живёт в записи мира и
 * передаётся контекстом.
 */
import { isDie } from '../core.js';
import { basePreset, normalizeBaseSystem } from './base.js';
import {
  WORLD_PRESET_ID,
  createWorldDefaults,
  normalizeWorldPreset,
  normalizeWorldSystem,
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
 * Состояния актёра для бросков и выбора цели: обязательные из пресета мира +
 * свои состояния (или личные состояния базового пресета). Возвращаются только
 * записи с непустой подписью; кубик может быть `null` («—»).
 *
 * @param {Record<string, unknown>} [system]
 * @param {{ worldPreset?: unknown }} [context]
 * @returns {{ id: string, label: string, die: string | null, permanent: boolean, note: string, kind: string }[]}
 */
export function collectActorStates(system, context = {}) {
  const source = system && typeof system === 'object' ? system : {};
  const worldPresetValue = readWorldPreset(context);

  if (source.preset === WORLD_PRESET_ID) {
    const normalized = normalizeWorldSystem(source, worldPresetValue);
    const result = [];

    if (worldPresetValue) {
      const preset = normalizeWorldPreset(worldPresetValue);

      for (const definition of preset.states) {
        const value = normalized.worldStateValues?.[definition.id] ?? {};

        result.push({
          id: definition.id,
          label: definition.label,
          die: isDie(value.die) ? value.die : null,
          permanent: Boolean(value.permanent),
          note: typeof value.note === 'string' ? value.note : '',
          kind: 'preset',
        });
      }
    }

    for (const entry of normalized.worldCustomStates ?? []) {
      const label = typeof entry.label === 'string' ? entry.label.trim() : '';

      if (!label) {
        continue;
      }

      result.push({
        id: entry.id,
        label,
        die: isDie(entry.die) ? entry.die : null,
        permanent: Boolean(entry.permanent),
        note: typeof entry.note === 'string' ? entry.note : '',
        kind: 'custom',
      });
    }

    return result;
  }

  const normalized = normalizeBaseSystem(source);

  return (normalized.states ?? [])
    .map((entry) => ({
      id: entry.id,
      label: typeof entry.label === 'string' ? entry.label.trim() : '',
      die: isDie(entry.die) ? entry.die : null,
      permanent: Boolean(entry.permanent),
      note: typeof entry.note === 'string' ? entry.note : '',
      kind: 'base',
    }))
    .filter((entry) => entry.label);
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
