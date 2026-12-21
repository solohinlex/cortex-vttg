<script setup>
/**
 * Универсальный редактор Отличий Cortex Prime (3 записи: только подпись).
 *
 * Кубик выбирается при броске: d8 — помогает, d4 — мешает и даёт +1 ОС.
 */
const props = defineProps({
  modelValue: { type: Array, default: () => [] },
});

const emit = defineEmits(['update:modelValue']);

function updateRow(index, patch) {
  emit(
    'update:modelValue',
    props.modelValue.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)),
  );
}
</script>

<template>
  <div class="cortex-section">
    <div class="cortex-section__head">
      <h3 class="cortex-section__title">Отличия</h3>
      <span class="cortex-section__hint">при броске: d8 помогает · d4 мешает (+1 ОС)</span>
    </div>
    <div v-for="(distinction, index) in modelValue" :key="distinction.id" class="cortex-row">
      <div class="cortex-row__grow">
        <UInput
          :model-value="distinction.label"
          :placeholder="`Отличие ${index + 1}`"
          class="cortex-control"
          @update:model-value="updateRow(index, { label: $event })"
        />
      </div>
      <div class="cortex-row__fixed">
        <span class="cortex-chip">d8 / d4</span>
      </div>
    </div>
  </div>
</template>
