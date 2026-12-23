<script setup>
/**
 * Общий редактор строк простого списка из пресета мира.
 * Колонки задаёт определение списка; значения хранит персонаж.
 */
import { computed } from 'vue';
import {
  DIE_STEPS,
  createWorldListRow,
  defaultWorldListColumnValue,
} from '../../shared/index.js';

const props = defineProps({
  list: { type: Object, required: true },
  modelValue: { type: Array, default: () => [] },
});

const emit = defineEmits(['update:modelValue']);

const rows = computed(() => (Array.isArray(props.modelValue) ? props.modelValue : []));

function columnValue(row, column) {
  const fallback = defaultWorldListColumnValue(column);

  return Object.hasOwn(row, column.id) ? row[column.id] ?? fallback : fallback;
}

function updateCell(rowIndex, columnId, value) {
  emit(
    'update:modelValue',
    rows.value.map((row, index) => (index === rowIndex ? { ...row, [columnId]: value } : row)),
  );
}

function addRow() {
  emit('update:modelValue', [...rows.value, createWorldListRow(props.list)]);
}

function removeRow(rowIndex) {
  emit('update:modelValue', rows.value.filter((_, index) => index !== rowIndex));
}
</script>

<template>
  <div class="cortex-section">
    <div class="cortex-section__head">
      <h3 class="cortex-section__title">{{ list.label }}</h3>
      <span class="cortex-section__hint">записей: {{ rows.length }}</span>
    </div>

    <div v-if="rows.length === 0" class="cortex-empty">
      Записей пока нет.
    </div>

    <div v-else class="cortex-world-list-entries-grid">
      <div v-for="(row, rowIndex) in rows" :key="row.id" class="cortex-section">
        <div class="cortex-row">
          <div class="cortex-row__grow">
            <span class="cortex-sheet__label">{{ list.label }} #{{ rowIndex + 1 }}</span>
          </div>
          <div class="cortex-row__fixed">
            <UButton
              variant="ghost"
              color="error"
              icon="tabler:trash"
              :aria-label="`Удалить запись ${rowIndex + 1}`"
              @click.left.exact.prevent="removeRow(rowIndex)"
            />
          </div>
        </div>

        <div v-for="column in list.columns" :key="column.id" class="cortex-sheet__row">
          <span class="cortex-sheet__label">{{ column.label }}</span>

          <UInput
            v-if="column.type === 'text'"
            :model-value="String(columnValue(row, column) ?? '')"
            class="cortex-control"
            @update:model-value="updateCell(rowIndex, column.id, $event)"
          />
          <UTextarea
            v-else-if="column.type === 'textarea'"
            :model-value="String(columnValue(row, column) ?? '')"
            :rows="2"
            class="cortex-control"
            @update:model-value="updateCell(rowIndex, column.id, $event)"
          />
          <UInputNumber
            v-else-if="column.type === 'number'"
            :model-value="Number(columnValue(row, column)) || 0"
            :step="1"
            @update:model-value="updateCell(rowIndex, column.id, $event ?? 0)"
          />
          <label v-else-if="column.type === 'checkbox'" class="cortex-checkbox">
            <input
              type="checkbox"
              :checked="Boolean(columnValue(row, column))"
              @change="updateCell(rowIndex, column.id, $event.target.checked)"
            />
            {{ column.label }}
          </label>
          <select
            v-else-if="column.type === 'die'"
            class="cortex-select"
            :value="columnValue(row, column) ?? ''"
            :aria-label="column.label"
            @change="updateCell(rowIndex, column.id, $event.target.value || null)"
          >
            <option value="">—</option>
            <option v-for="die in DIE_STEPS" :key="die" :value="die">{{ die }}</option>
          </select>
          <select
            v-else
            class="cortex-select"
            :value="columnValue(row, column)"
            :aria-label="column.label"
            @change="updateCell(rowIndex, column.id, $event.target.value)"
          >
            <option
              v-for="option in column.options ?? []"
              :key="option.value"
              :value="option.value"
            >
              {{ option.label }}
            </option>
          </select>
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
        Добавить запись
      </UButton>
    </div>
  </div>
</template>
