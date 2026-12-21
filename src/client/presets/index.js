/**
 * Клиентский реестр UI-секций пресетов: id пресета → Vue-компонент секций
 * листа. Новый пресет добавляется здесь и в общем реестре пресетов.
 */
import BaseSections from './base/BaseSections.vue';
import WorldSections from './world/WorldSections.vue';
import { BASE_PRESET_ID, WORLD_PRESET_ID } from '../../shared/index.js';

const PRESET_SECTIONS = {
  [BASE_PRESET_ID]: BaseSections,
  [WORLD_PRESET_ID]: WorldSections,
};

/** @param {unknown} presetId */
export function getPresetSections(presetId) {
  return PRESET_SECTIONS[presetId] ?? BaseSections;
}
