<script setup>
/**
 * Секции листа пресета «Нефритовая Империя» (Jade Empire).
 * Подключаются через клиентский реестр пресетов; ядро о них не знает.
 */
import { computed } from 'vue';
import {
  CULTIVATION_STEPS,
  DIE_STEPS,
  OPEN_TRAIT_SETS,
  PATHS,
  STEP_TRACK_CELLS,
} from '../../../shared/index.js';
import DistinctionsEditor from '../../components/DistinctionsEditor.vue';
import TraitListEditor from '../../components/TraitListEditor.vue';
import ConsumablesEditor from './ConsumablesEditor.vue';
import CorruptionEditor from './CorruptionEditor.vue';
import ElementsEditor from './ElementsEditor.vue';
import RelationsEditor from './RelationsEditor.vue';
import TechniquesEditor from './TechniquesEditor.vue';

const props = defineProps({
  system: { type: Object, required: true },
});

const trackCells = Array.from({ length: STEP_TRACK_CELLS }, (_, index) => index + 1);

const currentStep = computed(
  () => CULTIVATION_STEPS.find((step) => step.key === props.system.step) ?? CULTIVATION_STEPS[0],
);

function setStepTrack(cell) {
  const current = Number(props.system.stepTrack) || 0;

  props.system.stepTrack = current === cell ? cell - 1 : cell;
}
</script>

<template>
  <div class="cortex-section">
    <div class="cortex-section__head">
      <h3 class="cortex-section__title">Путь и совершенствование</h3>
      <span class="cortex-chip">{{ currentStep.label }} · {{ currentStep.die }}</span>
    </div>

    <div class="cortex-sheet__grid cortex-sheet__grid--three">
      <div class="cortex-sheet__row">
        <label class="cortex-sheet__label" for="cortex-path">Путь</label>
        <select id="cortex-path" v-model="system.path" class="cortex-select">
          <option v-for="path in PATHS" :key="path.key" :value="path.key">
            {{ path.label }}
          </option>
        </select>
      </div>
      <div class="cortex-sheet__row">
        <label class="cortex-sheet__label" for="cortex-step">Ступень</label>
        <select id="cortex-step" v-model="system.step" class="cortex-select">
          <option v-for="step in CULTIVATION_STEPS" :key="step.key" :value="step.key">
            {{ step.label }} ({{ step.die }})
          </option>
        </select>
      </div>
      <div class="cortex-sheet__row">
        <label class="cortex-sheet__label" for="cortex-magic-cap">Потолок магии</label>
        <select id="cortex-magic-cap" v-model="system.magicCap" class="cortex-select">
          <option v-for="die in DIE_STEPS" :key="die" :value="die">{{ die }}</option>
        </select>
      </div>
    </div>

    <div class="cortex-sheet__row">
      <label class="cortex-sheet__label" for="cortex-practice">Практика ступени</label>
      <UInput
        id="cortex-practice"
        v-model="system.practice"
        placeholder="Что практикую / чего избегаю"
        class="cortex-control"
      />
    </div>

    <div class="cortex-sheet__row">
      <span class="cortex-sheet__label">
        Трекер ступени: {{ system.stepTrack }} / {{ STEP_TRACK_CELLS }}
      </span>
      <div class="cortex-step-cells">
        <button
          v-for="cell in trackCells"
          :key="cell"
          type="button"
          class="cortex-step-cell"
          :class="{ 'cortex-step-cell--filled': cell <= system.stepTrack }"
          :aria-label="`Клетка трекера ${cell}`"
          @click.left.exact.prevent="setStepTrack(cell)"
        />
      </div>
    </div>
  </div>

  <DistinctionsEditor
    :model-value="system.distinctions"
    @update:model-value="system.distinctions = $event"
  />

  <div class="cortex-section">
    <div class="cortex-section__head">
      <h3 class="cortex-section__title">Первоэлементы</h3>
      <span class="cortex-section__hint">закрытый сет · циклы у-син</span>
    </div>
    <ElementsEditor
      v-model="system.elements"
      :main-element="system.mainElement"
      @update:main-element="system.mainElement = $event"
    />
  </div>

  <div v-for="set in OPEN_TRAIT_SETS" :key="set.key" class="cortex-section">
    <div class="cortex-section__head">
      <h3 class="cortex-section__title">{{ set.label }}</h3>
    </div>
    <TraitListEditor
      v-model="system.traitSets[set.key]"
      :add-label="`Добавить: ${set.label}`"
    />
  </div>

  <div class="cortex-section">
    <div class="cortex-section__head">
      <h3 class="cortex-section__title">Отношения</h3>
      <span class="cortex-section__hint">благоволит — в пул; злится — в оппозицию</span>
    </div>
    <RelationsEditor v-model="system.relations" />
  </div>

  <div class="cortex-section">
    <div class="cortex-section__head">
      <h3 class="cortex-section__title">Личные техники</h3>
    </div>
    <TechniquesEditor v-model="system.techniques" />
  </div>

  <div class="cortex-section">
    <div class="cortex-section__head">
      <h3 class="cortex-section__title">Расходники</h3>
    </div>
    <ConsumablesEditor v-model="system.consumables" />
  </div>

  <div class="cortex-section">
    <div class="cortex-section__head">
      <h3 class="cortex-section__title">Порча и последствия</h3>
    </div>
    <CorruptionEditor v-model="system.corruption" />
  </div>

  <div class="cortex-section">
    <div class="cortex-section__head">
      <h3 class="cortex-section__title">Медитация и прорыв предела</h3>
    </div>
    <div class="cortex-sheet__row">
      <label class="cortex-sheet__label" for="cortex-meditation">Медитация</label>
      <UTextarea
        id="cortex-meditation"
        v-model="system.meditationNotes"
        :rows="2"
        class="cortex-control"
      />
    </div>
    <div class="cortex-sheet__row">
      <label class="cortex-sheet__label" for="cortex-breakthrough">Прорыв предела</label>
      <UTextarea
        id="cortex-breakthrough"
        v-model="system.breakthroughNotes"
        :rows="2"
        class="cortex-control"
      />
    </div>
  </div>
</template>
