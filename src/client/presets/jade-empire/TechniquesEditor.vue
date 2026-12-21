<script setup>
/**
 * Личные техники: именованный SFX, привязанный к трейту-основе.
 * На этапе M1 это поля и заметки, без автоматизации бросков.
 */
import { DIE_STEPS } from '../../../shared/index.js';

const props = defineProps({
  modelValue: { type: Array, default: () => [] },
});

const emit = defineEmits(['update:modelValue']);

const newId = () => `technique-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function updateRow(index, patch) {
  emit(
    'update:modelValue',
    props.modelValue.map((row, i) => (i === index ? { ...row, ...patch } : row)),
  );
}

function addRow() {
  emit('update:modelValue', [
    ...props.modelValue,
    {
      id: newId(),
      name: '',
      basis: '',
      die: 'd6',
      tags: '',
      property: '',
      sfx: '',
      limit: '',
    },
  ]);
}

function removeRow(index) {
  emit('update:modelValue', props.modelValue.filter((_, i) => i !== index));
}
</script>

<template>
  <div class="cortex-list">
    <div v-if="modelValue.length === 0" class="cortex-empty">
      Личных техник пока нет.
    </div>
    <div v-for="(row, index) in modelValue" :key="row.id" class="cortex-tech-card">
      <div class="cortex-row">
        <div class="cortex-row__grow">
          <UInput
            :model-value="row.name"
            placeholder="Название техники"
            class="cortex-control"
            @update:model-value="updateRow(index, { name: $event })"
          />
        </div>
        <div class="cortex-row__grow">
          <UInput
            :model-value="row.basis"
            placeholder="Основа (трейт)"
            class="cortex-control"
            @update:model-value="updateRow(index, { basis: $event })"
          />
        </div>
        <div class="cortex-row__fixed">
          <select
            class="cortex-select"
            :value="row.die"
            aria-label="Кубик техники"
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
            aria-label="Удалить технику"
            @click.left.exact.prevent="removeRow(index)"
          />
        </div>
      </div>
      <UInput
        :model-value="row.tags"
        placeholder="Теги"
        class="cortex-control"
        @update:model-value="updateRow(index, { tags: $event })"
      />
      <UInput
        :model-value="row.property"
        placeholder="Свойство"
        class="cortex-control"
        @update:model-value="updateRow(index, { property: $event })"
      />
      <UTextarea
        :model-value="row.sfx"
        placeholder="SFX"
        :rows="2"
        class="cortex-control"
        @update:model-value="updateRow(index, { sfx: $event })"
      />
      <UTextarea
        :model-value="row.limit"
        placeholder="Лимит"
        :rows="2"
        class="cortex-control"
        @update:model-value="updateRow(index, { limit: $event })"
      />
    </div>
    <div>
      <UButton
        variant="soft"
        color="neutral"
        icon="tabler:plus"
        size="xs"
        @click.left.exact.prevent="addRow"
      >
        Добавить технику
      </UButton>
    </div>
  </div>
</template>
