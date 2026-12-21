<script setup>
/**
 * Универсальный редактор Отличий Cortex Prime (по умолчанию 3 записи: только подпись).
 *
 * Кубик выбирается при броске: d8 — помогает, d4 — мешает и даёт +1 ОС.
 * Заголовок и количество можно переопределить (пресет мира).
 */
import { computed } from 'vue';

const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  label: { type: String, default: 'Отличия' },
  count: { type: Number, default: 3 },
});

const emit = defineEmits(['update:modelValue']);

const rows = computed(() => {
  const list = Array.isArray(props.modelValue) ? props.modelValue : [];
  const count = Math.max(1, Math.trunc(Number(props.count) || 3));

  return Array.from({ length: count }, (_, index) => {
    const entry = list[index] && typeof list[index] === 'object' ? list[index] : {};

    return {
      id: typeof entry.id === 'string' && entry.id ? entry.id : `distinction-${index + 1}`,
      label: typeof entry.label === 'string' ? entry.label : '',
      die: 'd8',
    };
  });
});

function updateRow(index, patch) {
  const list = Array.isArray(props.modelValue) ? props.modelValue : [];
  const updated = rows.value.map((entry, i) => (i === index ? { ...entry, ...patch } : entry));
  const extras = list.slice(updated.length);

  emit('update:modelValue', [...updated, ...extras]);
}
</script>

<template>
  <div class="cortex-section">
    <div class="cortex-section__head">
      <h3 class="cortex-section__title">{{ label }}</h3>
      <span class="cortex-section__hint">при броске: d8 помогает · d4 мешает (+1 ОС)</span>
    </div>
    <div v-for="(distinction, index) in rows" :key="distinction.id" class="cortex-row">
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
