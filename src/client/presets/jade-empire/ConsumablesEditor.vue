<script setup>
/**
 * Расходники: одноразовые средства (название, количество, заметка).
 */
const props = defineProps({
  modelValue: { type: Array, default: () => [] },
});

const emit = defineEmits(['update:modelValue']);

const newId = () => `consumable-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function updateRow(index, patch) {
  emit(
    'update:modelValue',
    props.modelValue.map((row, i) => (i === index ? { ...row, ...patch } : row)),
  );
}

function addRow() {
  emit('update:modelValue', [
    ...props.modelValue,
    { id: newId(), name: '', count: 1, note: '' },
  ]);
}

function removeRow(index) {
  emit('update:modelValue', props.modelValue.filter((_, i) => i !== index));
}
</script>

<template>
  <div class="cortex-list">
    <div v-if="modelValue.length === 0" class="cortex-empty">
      Расходников пока нет.
    </div>
    <div v-for="(row, index) in modelValue" :key="row.id" class="cortex-row">
      <div class="cortex-row__grow">
        <UInput
          :model-value="row.name"
          placeholder="Название"
          class="cortex-control"
          @update:model-value="updateRow(index, { name: $event })"
        />
      </div>
      <div class="cortex-row__fixed">
        <UInputNumber
          :model-value="row.count"
          :min="0"
          :step="1"
          aria-label="Количество"
          @update:model-value="updateRow(index, { count: $event })"
        />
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
          aria-label="Удалить расходник"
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
        Добавить расходник
      </UButton>
    </div>
  </div>
</template>
