/**
 * Общий выбор кубиков результата броска (2 в сумму / 1 в эффект, 3-й за ОС
 * или ресурс) для роллера игрока/НПЦ и модалки «Оппозиция».
 */
import { computed, ref } from 'vue';
import {
  evaluateCortexSelection,
  requiredTotalCount,
  suggestRollSelection,
} from '../../shared/index.js';

/**
 * @param {{
 *   rolled: import('vue').Ref<Array<{ key: string, die: string, sides: number, value: number, hitch: boolean }>>,
 *   third?: import('vue').Ref<boolean>,
 *   locked?: import('vue').Ref<boolean>,
 *   onChange?: () => void,
 * }} options
 */
export function useRollSelection({ rolled, third, locked, onChange }) {
  const totalKeys = ref([]);
  const effectKey = ref(null);

  const thirdEnabled = () => Boolean(third?.value);
  const isLocked = () => Boolean(locked?.value);

  const usableCount = computed(
    () => (rolled.value ?? []).filter((entry) => !entry.hitch).length,
  );

  const requiredTotal = computed(
    () => requiredTotalCount(usableCount.value, thirdEnabled()),
  );

  const selectionResult = computed(() => evaluateCortexSelection(rolled.value, {
    totalKeys: totalKeys.value,
    effectKey: effectKey.value,
    third: thirdEnabled(),
  }));

  function isInTotal(key) {
    return totalKeys.value.includes(key);
  }

  function isEffectKey(key) {
    return effectKey.value === key;
  }

  function totalDisabled(entry) {
    if (isLocked() || entry.hitch || usableCount.value < 3) {
      return true;
    }

    if (isInTotal(entry.key)) {
      return false;
    }

    return totalKeys.value.length >= requiredTotal.value;
  }

  function effectDisabled(entry) {
    if (isLocked() || entry.hitch || usableCount.value < 3) {
      return true;
    }

    if (isEffectKey(entry.key)) {
      return false;
    }

    return isInTotal(entry.key);
  }

  function toggleTotal(entry) {
    if (totalDisabled(entry)) {
      return;
    }

    onChange?.();

    if (isInTotal(entry.key)) {
      totalKeys.value = totalKeys.value.filter((key) => key !== entry.key);

      return;
    }

    if (effectKey.value === entry.key) {
      effectKey.value = null;
    }

    totalKeys.value = [...totalKeys.value, entry.key];
  }

  function toggleEffect(entry) {
    if (effectDisabled(entry)) {
      return;
    }

    onChange?.();

    if (isEffectKey(entry.key)) {
      effectKey.value = null;

      return;
    }

    effectKey.value = entry.key;
  }

  function clearSelection() {
    totalKeys.value = [];
    effectKey.value = null;
  }

  function applySuggestion() {
    const suggestion = suggestRollSelection(rolled.value, { third: thirdEnabled() });

    totalKeys.value = suggestion.totalKeys;
    effectKey.value = suggestion.effectKey;
  }

  return {
    totalKeys,
    effectKey,
    usableCount,
    requiredTotal,
    selectionResult,
    isInTotal,
    isEffectKey,
    totalDisabled,
    effectDisabled,
    toggleTotal,
    toggleEffect,
    clearSelection,
    applySuggestion,
  };
}
