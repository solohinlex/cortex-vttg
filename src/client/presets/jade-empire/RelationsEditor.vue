<script setup>
/**
 * Отношения персонажа: кто, кубик, знак (благоволит / нейтрально / злится)
 * и заметка. Одно отношение — одна запись с уникальным id.
 */
import { DIE_STEPS } from '../../../shared/index.js';

const props = defineProps({
  modelValue: { type: Array, default: () => [] },
});

const emit = defineEmits(['update:modelValue']);

const SIGNS = [
  { key: 'favorable', label: 'Благоволит' },
  { key: 'neutral', label: 'Нейтрально' },
  { key: 'angry', label: 'Злится' },
];

const newId = () => `relation-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function updateRow(index, patch) {
  emit(
    'update:modelValue',
    props.modelValue.map((row, i) => (i === index ? { ...row, ...patch } : row)),
  );
}

function addRow() {
  emit('update:modelValue', [
    ...props.modelValue,
    { id: newId(), who: '', die: 'd6', sign: 'neutral', note: '' },
  ]);
}

function removeRow(index) {
  emit('update:modelValue', props.modelValue.filter((_, i) => i !== index));
}
</script>

<template>
  <div class="cortex-list">
    <div v-if="modelValue.length === 0" class="cortex-empty">
      Отношений пока нет. Сюда же можно записать духа-покровителя.
    </div>
    <div v-for="(row, index) in modelValue" :key="row.id" class="cortex-row">
      <div class="cortex-row__grow">
        <UInput
          :model-value="row.who"
          placeholder="С кем связь"
          class="cortex-control"
          @update:model-value="updateRow(index, { who: $event })"
        />
      </div>
      <div class="cortex-row__fixed">
        <select
          class="cortex-select"
          :value="row.die"
          aria-label="Кубик отношения"
          @change="updateRow(index, { die: $event.target.value })"
        >
          <option v-for="die in DIE_STEPS" :key="die" :value="die">{{ die }}</option>
        </select>
      </div>
      <div class="cortex-row__fixed">
        <select
          class="cortex-select"
          :value="row.sign"
          aria-label="Знак отношения"
          @change="updateRow(index, { sign: $event.target.value })"
        >
          <option v-for="sign in SIGNS" :key="sign.key" :value="sign.key">
            {{ sign.label }}
          </option>
        </select>
      </div>
      <div class="cortex-row__grow">
        <UInput
          :model-value="row.note"
          placeholder="Заметка"
          class="cortex-control"
          @update:model-value="updateRow(index, { note: $event })"
        />
      </div>
      <div class="cortex-row__fixed">
        <UButton
          variant="ghost"
          color="error"
          icon="tabler:trash"
          aria-label="Удалить отношение"
          @click.left.exact.prevent="removeRow(index)"
        />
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
        Добавить отношение
      </UButton>
    </div>
  </div>
</template>
