/**
 * Редактор списка трейтов одного сета: подпись + кубик + удаление.
 * Используется для открытых сетов пресета мира и универсального ядра.
 */
<script setup>
import { DIE_STEPS } from '../../../rules.js';

const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  addLabel: { type: String, default: 'Добавить трейт' },
  emptyText: { type: String, default: 'Трейтов пока нет' },
  dieOptions: { type: Array, default: () => DIE_STEPS },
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
    { id: newId('trait'), label: '', die: 'd6' },
  ]);
}

function removeRow(index) {
  emit('update:modelValue', props.modelValue.filter((_, i) => i !== index));
}
</script>

<template>
  <div class="cortex-list">
    <div v-if="modelValue.length === 0" class="cortex-empty">{{ emptyText }}</div>
    <div v-else class="cortex-trait-items-grid">
      <div v-for="(trait, index) in modelValue" :key="trait.id" class="cortex-trait-item">
        <UInput
          :model-value="trait.label"
          placeholder="Название трейта"
          class="cortex-control"
          @update:model-value="updateRow(index, { label: $event })"
        />
        <div class="cortex-trait-item__row">
          <select
            class="cortex-select"
            :value="trait.die"
            aria-label="Кубик трейта"
            @change="updateRow(index, { die: $event.target.value })"
          >
            <option v-for="die in dieOptions" :key="die" :value="die">{{ die }}</option>
          </select>
          <UButton
            variant="ghost"
            color="error"
            icon="tabler:trash"
            aria-label="Удалить трейт"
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
