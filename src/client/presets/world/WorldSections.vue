<script setup>
/**
 * Секции листа для собственного пресета мира (`preset: 'world'`).
 *
 * Структура берётся из живого определения мира: Отличия, трейт-сеты
 * (`fixed` — названия трейтов от мастера, кубики/«—» у игрока; `open` —
 * трейты формирует игрок), трекеры, поля (включая выбор), состояния
 * (обязательные виды мастера + свои у персонажа) и простые списки.
 */
import DistinctionsEditor from '../../components/DistinctionsEditor.vue';
import TraitListEditor from '../../components/TraitListEditor.vue';
import WorldListEditor from '../../components/WorldListEditor.vue';
import { DIE_STEPS } from '../../../shared/index.js';

const props = defineProps({
  system: { type: Object, required: true },
  worldPreset: { type: Object, default: null },
});

function fixedValue(set, trait) {
  const map = props.system.worldFixedSets?.[set.id] ?? {};
  const value = Object.hasOwn(map, trait.id) ? map[trait.id] : trait.die;

  return value === null || value === undefined ? '' : value;
}

function setFixedValue(set, trait, raw) {
  const die = raw === '' ? null : raw;
  const maps = props.system.worldFixedSets ?? {};

  props.system.worldFixedSets = {
    ...maps,
    [set.id]: {
      ...(maps[set.id] ?? {}),
      [trait.id]: die,
    },
  };
}

function openTraits(setId) {
  const list = props.system.worldOpenSets?.[setId];

  return Array.isArray(list) ? list : [];
}

function setOpenTraits(setId, list) {
  props.system.worldOpenSets = {
    ...(props.system.worldOpenSets ?? {}),
    [setId]: list,
  };
}

function trackerValue(tracker) {
  const value = Number(props.system.worldTrackers?.[tracker.id]);

  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.min(tracker.count, Math.max(0, Math.trunc(value)));
}

function setTrackerValue(tracker, cell) {
  const current = trackerValue(tracker);
  const next = current === cell ? cell - 1 : cell;

  props.system.worldTrackers = {
    ...(props.system.worldTrackers ?? {}),
    [tracker.id]: next,
  };
}

function fieldValue(field) {
  const values = props.system.worldFields ?? {};
  const value = Object.hasOwn(values, field.id) ? values[field.id] : field.default;

  if (field.type === 'die') {
    return value ?? '';
  }

  return value ?? field.default ?? '';
}

function setFieldValue(field, raw) {
  let value = raw;

  if (field.type === 'number') {
    const number = Number(raw);
    value = Number.isFinite(number) ? number : 0;
  } else if (field.type === 'die') {
    value = raw === '' ? null : raw;
  }

  props.system.worldFields = {
    ...(props.system.worldFields ?? {}),
    [field.id]: value,
  };
}

function stateValue(stateId) {
  const value = props.system.worldStateValues?.[stateId];

  return {
    die: value?.die ?? null,
    permanent: Boolean(value?.permanent),
    note: typeof value?.note === 'string' ? value.note : '',
  };
}

function updateStateValue(stateId, patch) {
  props.system.worldStateValues = {
    ...(props.system.worldStateValues ?? {}),
    [stateId]: { ...stateValue(stateId), ...patch },
  };
}

function customStates() {
  return Array.isArray(props.system.worldCustomStates) ? props.system.worldCustomStates : [];
}

function addCustomState() {
  props.system.worldCustomStates = [
    ...customStates(),
    {
      id: `custom-state-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      label: '',
      die: null,
      permanent: false,
      note: '',
    },
  ];
}

function updateCustomState(id, patch) {
  props.system.worldCustomStates = customStates().map((state) => (
    state.id === id ? { ...state, ...patch } : state
  ));
}

function removeCustomState(id) {
  props.system.worldCustomStates = customStates().filter((state) => state.id !== id);
}

function listRows(listId) {
  const rows = props.system.worldLists?.[listId];

  return Array.isArray(rows) ? rows : [];
}

function setListRows(listId, rows) {
  props.system.worldLists = {
    ...(props.system.worldLists ?? {}),
    [listId]: rows,
  };
}
</script>

<template>
  <div v-if="!worldPreset" class="cortex-section">
    <div class="cortex-section__hint">
      Пресет мира ещё не настроен мастером. Откройте на полке действий
      «Пресет мира», чтобы задать Отличия, трейт-сеты и поля.
    </div>
  </div>

  <template v-else>
    <DistinctionsEditor
      :model-value="system.distinctions ?? []"
      :label="worldPreset.distinctions.label"
      :count="worldPreset.distinctions.count"
      @update:model-value="system.distinctions = $event"
    />

    <div v-for="set in worldPreset.traitSets" :key="set.id" class="cortex-section">
      <div class="cortex-section__head">
        <h3 class="cortex-section__title">{{ set.label }}</h3>
        <span class="cortex-section__hint">
          {{ set.mode === 'fixed' ? 'фиксированный набор; выберите кубик или «—»' : 'открытый набор; трейты задаёт игрок' }}
        </span>
      </div>

      <template v-if="set.mode === 'fixed'">
        <div v-if="set.traits.length === 0" class="cortex-empty">
          Мастер ещё не добавил трейты в этот сет.
        </div>
        <div v-for="trait in set.traits" :key="trait.id" class="cortex-row">
          <div class="cortex-row__grow">
            <span class="cortex-sheet__value">{{ trait.label }}</span>
          </div>
          <div class="cortex-row__fixed">
            <select
              class="cortex-select"
              :value="fixedValue(set, trait)"
              :aria-label="`Кубик: ${trait.label}`"
              @change="setFixedValue(set, trait, $event.target.value)"
            >
              <option value="">—</option>
              <option v-for="die in DIE_STEPS" :key="die" :value="die">{{ die }}</option>
            </select>
          </div>
        </div>
      </template>

      <TraitListEditor
        v-else
        :model-value="openTraits(set.id)"
        add-label="Добавить трейт"
        @update:model-value="setOpenTraits(set.id, $event)"
      />
    </div>

    <div v-if="worldPreset.trackers.length > 0" class="cortex-section">
      <div class="cortex-section__head">
        <h3 class="cortex-section__title">Трекеры</h3>
        <span class="cortex-section__hint">клик по ячейке заполняет трекер до неё</span>
      </div>
      <div v-for="tracker in worldPreset.trackers" :key="tracker.id" class="cortex-sheet__row">
        <span class="cortex-sheet__label">
          {{ tracker.label }}: {{ trackerValue(tracker) }} / {{ tracker.count }}
        </span>
        <div class="cortex-step-cells">
          <button
            v-for="cell in tracker.count"
            :key="cell"
            type="button"
            class="cortex-step-cell"
            :class="{ 'cortex-step-cell--filled': cell <= trackerValue(tracker) }"
            :aria-label="`${tracker.label}: ячейка ${cell}`"
            @click.left.exact.prevent="setTrackerValue(tracker, cell)"
          />
        </div>
      </div>
    </div>

    <div v-if="worldPreset.fields.length > 0" class="cortex-section">
      <div class="cortex-section__head">
        <h3 class="cortex-section__title">Поля</h3>
        <span class="cortex-section__hint">дополнительные поля пресета мира</span>
      </div>
      <div v-for="field in worldPreset.fields" :key="field.id" class="cortex-sheet__row">
        <label class="cortex-sheet__label" :for="`cortex-world-field-${field.id}`">
          {{ field.label }}
        </label>
        <UInput
          v-if="field.type === 'text'"
          :id="`cortex-world-field-${field.id}`"
          :model-value="fieldValue(field)"
          class="cortex-control"
          @update:model-value="setFieldValue(field, $event)"
        />
        <UTextarea
          v-else-if="field.type === 'textarea'"
          :id="`cortex-world-field-${field.id}`"
          :model-value="fieldValue(field)"
          :rows="3"
          class="cortex-control"
          @update:model-value="setFieldValue(field, $event)"
        />
        <UInputNumber
          v-else-if="field.type === 'number'"
          :id="`cortex-world-field-${field.id}`"
          :model-value="fieldValue(field)"
          :step="1"
          @update:model-value="setFieldValue(field, $event)"
        />
        <select
          v-else-if="field.type === 'select'"
          :id="`cortex-world-field-${field.id}`"
          class="cortex-select"
          :value="fieldValue(field)"
          @change="setFieldValue(field, $event.target.value)"
        >
          <option
            v-for="option in field.options ?? []"
            :key="option.value"
            :value="option.value"
          >
            {{ option.label }}
          </option>
        </select>
        <select
          v-else
          :id="`cortex-world-field-${field.id}`"
          class="cortex-select"
          :value="fieldValue(field)"
          @change="setFieldValue(field, $event.target.value)"
        >
          <option value="">—</option>
          <option v-for="die in DIE_STEPS" :key="die" :value="die">{{ die }}</option>
        </select>
      </div>
    </div>

    <div class="cortex-section">
      <div class="cortex-section__head">
        <h3 class="cortex-section__title">Состояния</h3>
        <span class="cortex-section__hint">обязательные виды из пресета и свои</span>
      </div>

      <div v-if="worldPreset.states.length === 0 && customStates().length === 0" class="cortex-empty">
        Состояний пока нет.
      </div>

      <div v-for="state in worldPreset.states" :key="state.id" class="cortex-row">
        <div class="cortex-row__grow">
          <span class="cortex-sheet__value">{{ state.label }}</span>
        </div>
        <div class="cortex-row__fixed">
          <select
            class="cortex-select"
            :value="stateValue(state.id).die ?? ''"
            :aria-label="`Кубик: ${state.label}`"
            @change="updateStateValue(state.id, { die: $event.target.value || null })"
          >
            <option value="">нет</option>
            <option v-for="die in DIE_STEPS" :key="die" :value="die">{{ die }}</option>
          </select>
        </div>
        <label class="cortex-checkbox">
          <input
            type="checkbox"
            :checked="stateValue(state.id).permanent"
            @change="updateStateValue(state.id, { permanent: $event.target.checked })"
          />
          Стойкая
        </label>
        <div class="cortex-row__grow">
          <UInput
            :model-value="stateValue(state.id).note"
            placeholder="Как снять / заметка"
            class="cortex-control"
            @update:model-value="updateStateValue(state.id, { note: $event })"
          />
        </div>
      </div>

      <div v-for="state in customStates()" :key="state.id" class="cortex-row">
        <div class="cortex-row__grow">
          <UInput
            :model-value="state.label"
            placeholder="Своё состояние"
            class="cortex-control"
            @update:model-value="updateCustomState(state.id, { label: $event })"
          />
        </div>
        <div class="cortex-row__fixed">
          <select
            class="cortex-select"
            :value="state.die ?? ''"
            aria-label="Кубик своего состояния"
            @change="updateCustomState(state.id, { die: $event.target.value || null })"
          >
            <option value="">нет</option>
            <option v-for="die in DIE_STEPS" :key="die" :value="die">{{ die }}</option>
          </select>
        </div>
        <label class="cortex-checkbox">
          <input
            type="checkbox"
            :checked="Boolean(state.permanent)"
            @change="updateCustomState(state.id, { permanent: $event.target.checked })"
          />
          Стойкая
        </label>
        <div class="cortex-row__grow">
          <UInput
            :model-value="state.note"
            placeholder="Заметка"
            class="cortex-control"
            @update:model-value="updateCustomState(state.id, { note: $event })"
          />
        </div>
        <div class="cortex-row__fixed">
          <UButton
            variant="ghost"
            color="error"
            icon="tabler:trash"
            aria-label="Удалить своё состояние"
            @click.left.exact.prevent="removeCustomState(state.id)"
          />
        </div>
      </div>

      <div>
        <UButton
          variant="soft"
          color="neutral"
          icon="tabler:plus"
          size="xs"
          @click.left.exact.prevent="addCustomState"
        >
          Добавить своё состояние
        </UButton>
      </div>
    </div>

    <WorldListEditor
      v-for="list in worldPreset.lists"
      :key="list.id"
      :list="list"
      :model-value="listRows(list.id)"
      @update:model-value="setListRows(list.id, $event)"
    />
  </template>
</template>
