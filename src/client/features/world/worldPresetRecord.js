/**
 * Чтение пресета мира из записей системы с запасным вариантом для старых
 * миров: сначала отдельная запись `cortex-prime-preset`, затем прежнее поле
 * `worldPreset` в общей записи Doom Pool.
 */
import {
  LEGACY_WORLD_OWNER_ID,
  WORLD_PRESET_OWNER_ID,
  WORLD_RECORD_SCOPE,
  readWorldPresetFromRecords,
} from '../../../shared/index.js';

/**
 * @param {{ getRecord: (scope: string, ownerId: string) => unknown }} recordsStore
 * @returns {Record<string, any> | null}
 */
export function readStoredWorldPreset(recordsStore) {
  if (!recordsStore || typeof recordsStore.getRecord !== 'function') {
    return null;
  }

  return readWorldPresetFromRecords(
    recordsStore.getRecord(WORLD_RECORD_SCOPE, WORLD_PRESET_OWNER_ID),
    recordsStore.getRecord(WORLD_RECORD_SCOPE, LEGACY_WORLD_OWNER_ID),
  );
}
