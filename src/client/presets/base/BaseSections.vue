<script setup>
/**
 * Секции листа базового пресета Cortex Prime:
 * Отличия ×3, пользовательские трейт-сеты и личные состояния.
 */
import DistinctionsEditor from '../../components/DistinctionsEditor.vue';
import TraitSetsEditor from '../../components/TraitSetsEditor.vue';
import { DIE_STEPS } from '../../../shared/index.js';

const props = defineProps({
  system: { type: Object, required: true },
});

function states() {
  return Array.isArray(props.system.states) ? props.system.states : [];
}

function addState() {
  props.system.states = [
    ...states(),
    {
      id: `state-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      label: '',
      die: null,
      permanent: false,
      note: '',
    },
  ];
}

function updateState(id, patch) {
  props.system.states = states().map((state) => (
    state.id === id ? { ...state, ...patch } : state
  ));
}

function removeState(id) {
  props.system.states = states().filter((state) => state.id !== id);
}
</script>

<template>
  <DistinctionsEditor
    :model-value="system.distinctions"
    @update:model-value="system.distinctions = $event"
  />

  <div class="cortex-section">
    <div class="cortex-section__head">
      <h3 class="cortex-section__title">Трейт-сеты</h3>
      <span class="cortex-section__hint">из каждого сета в пул берётся один кубик</span>
    </div>
    <TraitSetsEditor v-model="system.customSets" />
  </div>

  <div class="cortex-section">
    <div class="cortex-section__head">
      <h3 class="cortex-section__title">Состояния</h3>
      <span class="cortex-section__hint">используются в бросках и выборе цели</span>
    </div>

    <div v-if="states().length === 0" class="cortex-empty">
      Состояний пока нет.
    </div>

    <div v-for="state in states()" :key="state.id" class="cortex-row">
      <div class="cortex-row__grow">
        <UInput
          :model-value="state.label"
          placeholder="Название состояния"
          class="cortex-control"
          @update:model-value="updateState(state.id, { label: $event })"
        />
      </div>
      <div class="cortex-row__fixed">
        <select
          class="cortex-select"
          :value="state.die ?? ''"
          aria-label="Кубик состояния"
          @change="updateState(state.id, { die: $event.target.value || null })"
        >
          <option value="">нет</option>
          <option v-for="die in DIE_STEPS" :key="die" :value="die">{{ die }}</option>
        </select>
      </div>
      <label class="cortex-checkbox">
        <input
          type="checkbox"
          :checked="Boolean(state.permanent)"
          @change="updateState(state.id, { permanent: $event.target.checked })"
        />
        Стойкая
      </label>
      <div class="cortex-row__grow">
        <UInput
          :model-value="state.note"
          placeholder="Как снять / заметка"
          class="cortex-control"
          @update:model-value="updateState(state.id, { note: $event })"
        />
      </div>
      <div class="cortex-row__fixed">
        <UButton
          variant="ghost"
          color="error"
          icon="tabler:trash"
          aria-label="Удалить состояние"
          @click.left.exact.prevent="removeState(state.id)"
        />
      </div>
    </div>

    <div>
      <UButton
        variant="soft"
        color="neutral"
        icon="tabler:plus"
        size="xs"
        @click.left.exact.prevent="addState"
      >
        Добавить состояние
      </UButton>
    </div>
  </div>
</template>
