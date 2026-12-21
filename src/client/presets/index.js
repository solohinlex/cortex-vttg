/**
 * Клиентский реестр UI-секций пресетов: id пресета → Vue-компонент секций
 * листа. Новый пресет добавляется здесь и в общем реестре пресетов.
 */
import BaseSections from './base/BaseSections.vue';
import JadeEmpireSections from './jade-empire/JadeEmpireSections.vue';
import { BASE_PRESET_ID } from '../../shared/index.js';

const PRESET_SECTIONS = {
  [BASE_PRESET_ID]: BaseSections,
  'jade-empire': JadeEmpireSections,
};

/** @param {unknown} presetId */
export function getPresetSections(presetId) {
  return PRESET_SECTIONS[presetId] ?? BaseSections;
}
