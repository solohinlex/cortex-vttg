/**
 * Универсальный редактор пользовательских трейт-сетов (пресет custom).
 */
<script setup>
import TraitListEditor from './TraitListEditor.vue';

const props = defineProps({
  modelValue: { type: Array, default: () => [] },
});

const emit = defineEmits(['update:modelValue']);

const newId = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function updateSet(index, patch) {
  emit(
    'update:modelValue',
    props.modelValue.map((set, i) => (i === index ? { ...set, ...patch } : set)),
  );
}

function addSet() {
  emit('update:modelValue', [
    ...props.modelValue,
    { id: newId('set'), label: 'Новый трейт-сет', traits: [] },
  ]);
}

function removeSet(index) {
  emit('update:modelValue', props.modelValue.filter((_, i) => i !== index));
}
</script>

<template>
  <div class="cortex-list">
    <div v-if="modelValue.length === 0" class="cortex-empty">
      Трейт-сетов пока нет. Добавьте сет и опишите его трейты.
    </div>
    <div v-for="(set, index) in modelValue" :key="set.id" class="cortex-section">
      <div class="cortex-row">
        <div class="cortex-row__grow">
          <UInput
            :model-value="set.label"
            placeholder="Название трейт-сета"
            class="cortex-control"
            @update:model-value="updateSet(index, { label: $event })"
          />
        </div>
        <div class="cortex-row__fixed">
          <UButton
            variant="ghost"
            color="error"
            icon="tabler:trash"
            aria-label="Удалить трейт-сет"
            @click.left.exact.prevent="removeSet(index)"
          />
        </div>
      </div>
      <TraitListEditor
        :model-value="set.traits"
        add-label="Добавить трейт в сет"
        @update:model-value="updateSet(index, { traits: $event })"
      />
    </div>
    <div>
      <UButton
        variant="soft"
        color="neutral"
        icon="tabler:plus"
        size="xs"
        @click.left.exact.prevent="addSet"
      >
        Добавить трейт-сет
      </UButton>
    </div>
  </div>
</template>
