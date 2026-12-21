<script setup>
/**
 * Редактор ручного списка кубиков (ассеты, доп. кубики за ОС, помощь,
 * осложнения) для конструктора пула.
 */
import { DIE_STEPS } from '../../../rules.js';

const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  title: { type: String, default: '' },
  hint: { type: String, default: '' },
  placeholder: { type: String, default: 'Название' },
  addLabel: { type: String, default: 'Добавить кубик' },
});

const emit = defineEmits(['update:modelValue']);

const newId = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function updateRow(index, patch) {
  emit(
    'update:modelValue',
    props.modelValue.map((row, i) => (i === index ? { ...row, ...patch } : row)),
  );
}

function addRow() {
  emit('update:modelValue', [
    ...props.modelValue,
    { id: newId('dice'), label: '', die: 'd6' },
  ]);
}

function removeRow(index) {
  emit('update:modelValue', props.modelValue.filter((_, i) => i !== index));
}
</script>

<template>
  <div class="cortex-section">
    <div class="cortex-section__head">
      <h3 class="cortex-section__title">{{ title }}</h3>
      <span v-if="hint" class="cortex-section__hint">{{ hint }}</span>
    </div>
    <div v-if="modelValue.length > 0" class="cortex-list">
      <div v-for="(row, index) in modelValue" :key="row.id" class="cortex-row">
        <div class="cortex-row__grow">
          <UInput
            :model-value="row.label"
            :placeholder="placeholder"
            class="cortex-control"
            @update:model-value="updateRow(index, { label: $event })"
          />
        </div>
        <div class="cortex-row__fixed">
          <select
            class="cortex-select"
            :value="row.die"
            aria-label="Кубик"
            @change="updateRow(index, { die: $event.target.value })"
          >
            <option v-for="die in DIE_STEPS" :key="die" :value="die">{{ die }}</option>
          </select>
        </div>
        <div class="cortex-row__fixed">
          <UButton
            variant="ghost"
            color="error"
            icon="tabler:trash"
            aria-label="Удалить кубик"
            @click.left.exact.prevent="removeRow(index)"
          />
        </div>
      </div>
    </div>
    <div>
      <UButton
        variant="soft"
        color="neutral"
        icon="tabler:plus"
        size="xs"
        @click.left.exact.prevent="addRow"
      >
        {{ addLabel }}
      </UButton>
    </div>
  </div>
</template>
