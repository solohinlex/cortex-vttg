<script setup>
/**
 * Порча и последствия: мутная ци, телесная и ментальная.
 * Кубик (или «нет»), признак долговременности и заметка.
 */
import { DIE_STEPS } from '../../../rules.js';
import { CORRUPTION_TYPES } from '../../../presets/jade-empire.js';

const props = defineProps({
  modelValue: { type: Object, default: () => ({}) },
});

const emit = defineEmits(['update:modelValue']);

function entry(key) {
  return props.modelValue?.[key] ?? { die: null, permanent: false, note: '' };
}

function updateEntry(key, patch) {
  emit('update:modelValue', {
    ...props.modelValue,
    [key]: { ...entry(key), ...patch },
  });
}
</script>

<template>
  <div class="cortex-list">
    <div v-for="type in CORRUPTION_TYPES" :key="type.key" class="cortex-row">
      <div class="cortex-row__grow">
        <span class="cortex-sheet__value">{{ type.label }}</span>
      </div>
      <div class="cortex-row__fixed">
        <select
          class="cortex-select"
          :value="entry(type.key).die ?? ''"
          :aria-label="`Кубик: ${type.label}`"
          @change="updateEntry(type.key, { die: $event.target.value || null })"
        >
          <option value="">нет</option>
          <option v-for="die in DIE_STEPS" :key="die" :value="die">{{ die }}</option>
        </select>
      </div>
      <label class="cortex-checkbox">
        <input
          type="checkbox"
          :checked="entry(type.key).permanent"
          @change="updateEntry(type.key, { permanent: $event.target.checked })"
        />
        Стойкая
      </label>
      <div class="cortex-row__grow">
        <UInput
          :model-value="entry(type.key).note"
          placeholder="Как снять / заметка"
          class="cortex-control"
          @update:model-value="updateEntry(type.key, { note: $event })"
        />
      </div>
    </div>
  </div>
</template>
