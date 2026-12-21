/**
 * Общий выбор кубиков результата броска (2 в сумму / 1 в эффект, 3-й за ОС
 * или ресурс; хитчи/возможности с переключением и назначением любого
 * невыбранного кубика) для роллера игрока/НПЦ и модалки «Оппозиция».
 */
import { computed, ref, watch } from 'vue';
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
  const hitchKeys = ref([]);

  const thirdEnabled = () => Boolean(third?.value);
  const isLocked = () => Boolean(locked?.value);
  const hitchSet = computed(() => new Set(hitchKeys.value));

  const selectionResult = computed(() => evaluateCortexSelection(rolled.value, {
    totalKeys: totalKeys.value,
    effectKey: effectKey.value,
    third: thirdEnabled(),
    hitchKeys: hitchKeys.value,
  }));

  const usableCount = computed(() => selectionResult.value.usableCount);

  const requiredTotal = computed(
    () => requiredTotalCount(usableCount.value, thirdEnabled()),
  );

  function defaultHitchKeys() {
    return (rolled.value ?? []).filter((entry) => entry.hitch).map((entry) => entry.key);
  }

  function resetHitches() {
    hitchKeys.value = defaultHitchKeys();
  }

  function isActiveHitch(entry) {
    return hitchSet.value.has(entry.key);
  }

  function isInTotal(key) {
    return totalKeys.value.includes(key);
  }

  function isEffectKey(key) {
    return effectKey.value === key;
  }

  function isSelected(entry) {
    return isInTotal(entry.key) || isEffectKey(entry.key);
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

  function hitchToggleDisabled(entry) {
    if (isLocked()) {
      return true;
    }

    if (entry.hitch || isActiveHitch(entry)) {
      return false;
    }

    return isSelected(entry);
  }

  function removeHitchKey(key) {
    hitchKeys.value = hitchKeys.value.filter((item) => item !== key);
  }

  function toggleHitch(entry) {
    if (hitchToggleDisabled(entry)) {
      return;
    }

    onChange?.();

    if (isActiveHitch(entry)) {
      removeHitchKey(entry.key);

      return;
    }

    hitchKeys.value = [...hitchKeys.value, entry.key];
  }

  function toggleTotal(entry) {
    if (isLocked() || entry.hitch) {
      return;
    }

    if (isInTotal(entry.key)) {
      onChange?.();
      totalKeys.value = totalKeys.value.filter((key) => key !== entry.key);

      return;
    }

    if (totalDisabled(entry)) {
      return;
    }

    onChange?.();

    if (isActiveHitch(entry)) {
      removeHitchKey(entry.key);
    }

    if (effectKey.value === entry.key) {
      effectKey.value = null;
    }

    totalKeys.value = [...totalKeys.value, entry.key];
  }

  function toggleEffect(entry) {
    if (isLocked() || entry.hitch) {
      return;
    }

    if (isEffectKey(entry.key)) {
      onChange?.();
      effectKey.value = null;

      return;
    }

    if (effectDisabled(entry)) {
      return;
    }

    onChange?.();

    if (isActiveHitch(entry)) {
      removeHitchKey(entry.key);
    }

    effectKey.value = entry.key;
  }

  function clearSelection() {
    totalKeys.value = [];
    effectKey.value = null;
    resetHitches();
  }

  function applySuggestion() {
    const suggestion = suggestRollSelection(rolled.value, {
      third: thirdEnabled(),
      hitchKeys: hitchKeys.value,
    });

    totalKeys.value = suggestion.totalKeys;
    effectKey.value = suggestion.effectKey;
  }

  // При смене набора кубиков хитчи по умолчанию — все выпавшие 1.
  watch(rolled, () => {
    resetHitches();
  });

  return {
    totalKeys,
    effectKey,
    hitchKeys,
    usableCount,
    requiredTotal,
    selectionResult,
    isInTotal,
    isEffectKey,
    isActiveHitch,
    totalDisabled,
    effectDisabled,
    hitchToggleDisabled,
    toggleTotal,
    toggleEffect,
    toggleHitch,
    clearSelection,
    applySuggestion,
    resetHitches,
  };
}
