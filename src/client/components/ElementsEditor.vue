<script setup>
/**
 * Закрытый трейт-сет «Первоэлементы»: пять элементов, схема d10/d8/d6/d6/d4
 * и помощник циклов у-син (питание и превосходство).
 */
import { computed } from 'vue';
import { DIE_STEPS } from '../../../rules.js';
import {
  ELEMENTS,
  NOURISHES,
  OVERCOMES,
  createElementScheme,
} from '../../../presets/jade-empire.js';

const props = defineProps({
  modelValue: { type: Object, default: () => ({}) },
  mainElement: { type: String, default: 'fire' },
});

const emit = defineEmits(['update:modelValue', 'update:mainElement']);

const elementLabel = Object.fromEntries(ELEMENTS.map(({ key, label }) => [key, label]));

const mainLabel = computed(() => elementLabel[props.mainElement] ?? '—');

const rows = computed(() =>
  ELEMENTS.map((element) => ({
    ...element,
    die: props.modelValue?.[element.key] ?? 'd6',
    nourishesLabel: elementLabel[NOURISHES[element.key]],
    overcomesLabel: elementLabel[OVERCOMES[element.key]],
  })),
);

function setDie(key, value) {
  emit('update:modelValue', { ...props.modelValue, [key]: value });
}

function applyScheme() {
  emit('update:modelValue', createElementScheme(props.mainElement));
}
</script>

<template>
  <div class="cortex-list">
    <div class="cortex-row">
      <div class="cortex-row__grow">
        <span class="cortex-sheet__label">Основной первоэлемент (d10)</span>
        <select
          class="cortex-select"
          :value="mainElement"
          aria-label="Основной первоэлемент"
          @change="emit('update:mainElement', $event.target.value)"
        >
          <option v-for="element in ELEMENTS" :key="element.key" :value="element.key">
            {{ element.label }}
          </option>
        </select>
      </div>
      <div class="cortex-row__fixed">
        <UButton
          variant="soft"
          color="neutral"
          icon="tabler:refresh"
          size="xs"
          @click.left.exact.prevent="applyScheme"
        >
          Схема по основному
        </UButton>
      </div>
    </div>

    <div class="cortex-section__hint">
      Основной: {{ mainLabel }} (d10). Питаемый по циклу питания — d8,
      подавляемый по циклу превосходства — d4, остальные — d6.
    </div>

    <div v-for="row in rows" :key="row.key" class="cortex-row">
      <div class="cortex-row__grow">
        <span class="cortex-sheet__value">{{ row.label }}</span>
        <div>
          <span class="cortex-chip">питает → {{ row.nourishesLabel }}</span>
          <span class="cortex-chip">подавляет → {{ row.overcomesLabel }}</span>
        </div>
      </div>
      <div class="cortex-row__fixed">
        <select
          class="cortex-select"
          :value="row.die"
          :aria-label="`Кубик: ${row.label}`"
          @change="setDie(row.key, $event.target.value)"
        >
          <option v-for="die in DIE_STEPS" :key="die" :value="die">{{ die }}</option>
        </select>
      </div>
    </div>
  </div>
</template>
