<script setup>
/**
 * Редактор собственного (живого) пресета мира.
 *
 * Мастер задаёт название, Отличия (заголовок и количество), трейт-сеты
 * (`fixed` — фиксированный набор трейтов, `open` — трейты формирует игрок),
 * трекеры, поля (включая выбор), простые списки-таблицы и обязательные виды
 * состояний; пресет можно экспортировать и импортировать JSON-файлом.
 * Определение хранится в отдельной мировой записи (`world` /
 * `cortex-prime-preset`, `{ worldPreset }`); в старых мирах читается из
 * общей записи с Doom Pool, а при сохранении переносится в новую.
 */
import { computed, ref, watch } from 'vue';
import { useSystemRecordsStore } from '@/stores/systemRecordsStore';
import { useWorldStore } from '@/stores/worldStore';
import TraitListEditor from '../../components/TraitListEditor.vue';
import {
  DIE_STEPS,
  LEGACY_WORLD_OWNER_ID,
  WORLD_DISTINCTIONS_MAX,
  WORLD_DISTINCTIONS_MIN,
  WORLD_FIELD_TYPES,
  WORLD_LIST_COLUMN_TYPES,
  WORLD_PRESET_FIELD,
  WORLD_PRESET_OWNER_ID,
  WORLD_RECORD_SCOPE,
  WORLD_TRACKER_MAX_CELLS,
  WORLD_TRACKER_MIN_CELLS,
  createEmptyWorldPreset,
  normalizeWorldPreset,
} from '../../../shared/index.js';
import { readStoredWorldPreset } from './worldPresetRecord.js';

const props = defineProps({
  open: Boolean,
  modalId: String,
  zIndex: Number,
  savedPosition: Object,
  savedSize: Object,
  minimized: Boolean,
  allowMultiple: Boolean,
  positionOffset: Number,
});

const emit = defineEmits(['update:open', 'bring-to-front', 'update:minimized']);

const recordsStore = useSystemRecordsStore();
const worldStore = useWorldStore();

const draft = ref(createEmptyWorldPreset());
const saving = ref(false);
const status = ref('');
const error = ref('');
const fileInput = ref(null);

const isGm = computed(() => Boolean(worldStore.isGM));
const existingPreset = computed(() => readStoredWorldPreset(recordsStore));
const distinctionCountOptions = Array.from(
  { length: WORLD_DISTINCTIONS_MAX - WORLD_DISTINCTIONS_MIN + 1 },
  (_, index) => WORLD_DISTINCTIONS_MIN + index,
);
const fieldTypeLabels = {
  text: 'Текст',
  textarea: 'Многострочный текст',
  number: 'Число',
  die: 'Кубик (d4–d12)',
  select: 'Выбор из вариантов',
};
const listColumnTypeLabels = {
  text: 'Текст',
  textarea: 'Многострочный текст',
  number: 'Число',
  die: 'Кубик',
  checkbox: 'Флажок',
  select: 'Выбор',
};

const clone = (value) => JSON.parse(JSON.stringify(value ?? null));

function newId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function resetDraft() {
  draft.value = clone(existingPreset.value ?? createEmptyWorldPreset());
  saving.value = false;
  status.value = '';
  error.value = '';
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      resetDraft();
    }
  },
  { immediate: true },
);

function defaultForType(type) {
  if (type === 'number') {
    return 0;
  }

  if (type === 'die') {
    return 'd6';
  }

  return '';
}

function addSet() {
  draft.value.traitSets = [
    ...(draft.value.traitSets ?? []),
    { id: newId('world-set'), label: 'Новый трейт-сет', mode: 'fixed', traits: [] },
  ];
  status.value = '';
}

function updateSet(index, patch) {
  draft.value.traitSets = draft.value.traitSets.map((set, i) => (
    i === index ? { ...set, ...patch } : set
  ));
  status.value = '';
}

function setMode(index, mode) {
  const set = draft.value.traitSets[index];

  if (!set) {
    return;
  }

  draft.value.traitSets = draft.value.traitSets.map((item, i) => {
    if (i !== index) {
      return item;
    }

    if (mode === 'open') {
      return { id: item.id, label: item.label, mode: 'open' };
    }

    return { ...item, mode: 'fixed', traits: Array.isArray(item.traits) ? item.traits : [] };
  });
  status.value = '';
}

function removeSet(index) {
  draft.value.traitSets = draft.value.traitSets.filter((_, i) => i !== index);
  status.value = '';
}

function clampTrackerCount(value) {
  const number = Math.trunc(Number(value));

  return Number.isFinite(number)
    ? Math.min(WORLD_TRACKER_MAX_CELLS, Math.max(WORLD_TRACKER_MIN_CELLS, number))
    : 10;
}

function addTracker() {
  draft.value.trackers = [
    ...(draft.value.trackers ?? []),
    { id: newId('world-tracker'), label: 'Новый трекер', count: 10 },
  ];
  status.value = '';
}

function updateTracker(index, patch) {
  draft.value.trackers = (draft.value.trackers ?? []).map((tracker, i) => (
    i === index ? { ...tracker, ...patch } : tracker
  ));
  status.value = '';
}

function removeTracker(index) {
  draft.value.trackers = (draft.value.trackers ?? []).filter((_, i) => i !== index);
  status.value = '';
}

function addStateKind() {
  draft.value.states = [
    ...(draft.value.states ?? []),
    { id: newId('world-state'), label: 'Новое состояние' },
  ];
  status.value = '';
}

function updateStateKind(index, patch) {
  draft.value.states = (draft.value.states ?? []).map((state, i) => (
    i === index ? { ...state, ...patch } : state
  ));
  status.value = '';
}

function removeStateKind(index) {
  draft.value.states = (draft.value.states ?? []).filter((_, i) => i !== index);
  status.value = '';
}

function addList() {
  draft.value.lists = [
    ...(draft.value.lists ?? []),
    { id: newId('world-list'), label: 'Новый список', columns: [] },
  ];
  status.value = '';
}

function updateList(index, patch) {
  draft.value.lists = (draft.value.lists ?? []).map((list, i) => (
    i === index ? { ...list, ...patch } : list
  ));
  status.value = '';
}

function removeList(index) {
  draft.value.lists = (draft.value.lists ?? []).filter((_, i) => i !== index);
  status.value = '';
}

function addColumn(listIndex) {
  draft.value.lists = (draft.value.lists ?? []).map((list, i) => (
    i === listIndex
      ? {
        ...list,
        columns: [
          ...(list.columns ?? []),
          { id: newId('world-column'), label: 'Новая колонка', type: 'text' },
        ],
      }
      : list
  ));
  status.value = '';
}

function updateColumn(listIndex, columnIndex, patch) {
  draft.value.lists = (draft.value.lists ?? []).map((list, i) => {
    if (i !== listIndex) {
      return list;
    }

    return {
      ...list,
      columns: (list.columns ?? []).map((column, j) => (
        j === columnIndex ? { ...column, ...patch } : column
      )),
    };
  });
  status.value = '';
}

function setColumnType(listIndex, columnIndex, type) {
  if (type === 'select') {
    updateColumn(listIndex, columnIndex, {
      type,
      options: [{ value: 'option-1', label: 'Вариант 1' }],
    });

    return;
  }

  updateColumn(listIndex, columnIndex, { type });
}

function removeColumn(listIndex, columnIndex) {
  draft.value.lists = (draft.value.lists ?? []).map((list, i) => (
    i === listIndex
      ? { ...list, columns: (list.columns ?? []).filter((_, j) => j !== columnIndex) }
      : list
  ));
  status.value = '';
}

function addColumnOption(listIndex, columnIndex) {
  const column = draft.value.lists?.[listIndex]?.columns?.[columnIndex];

  if (!column) {
    return;
  }

  const options = Array.isArray(column.options) ? [...column.options] : [];

  updateColumn(listIndex, columnIndex, {
    options: [...options, { value: newId('option'), label: `Вариант ${options.length + 1}` }],
  });
}

function updateColumnOption(listIndex, columnIndex, optionIndex, patch) {
  const column = draft.value.lists?.[listIndex]?.columns?.[columnIndex];

  if (!column) {
    return;
  }

  const options = (column.options ?? []).map((option, i) => (
    i === optionIndex ? { ...option, ...patch } : option
  ));

  updateColumn(listIndex, columnIndex, { options });
}

function removeColumnOption(listIndex, columnIndex, optionIndex) {
  const column = draft.value.lists?.[listIndex]?.columns?.[columnIndex];

  if (!column) {
    return;
  }

  updateColumn(listIndex, columnIndex, {
    options: (column.options ?? []).filter((_, i) => i !== optionIndex),
  });
}

function addField() {
  draft.value.fields = [
    ...(draft.value.fields ?? []),
    { id: newId('world-field'), label: 'Новое поле', type: 'text', default: '' },
  ];
  status.value = '';
}

function updateField(index, patch) {
  draft.value.fields = draft.value.fields.map((field, i) => (
    i === index ? { ...field, ...patch } : field
  ));
  status.value = '';
}

function setFieldType(index, type) {
  if (type === 'select') {
    updateField(index, {
      type,
      options: [{ value: 'option-1', label: 'Вариант 1' }],
      default: 'option-1',
    });

    return;
  }

  updateField(index, { type, default: defaultForType(type) });
}

function removeField(index) {
  draft.value.fields = draft.value.fields.filter((_, i) => i !== index);
  status.value = '';
}

function addFieldOption(fieldIndex) {
  const field = draft.value.fields[fieldIndex];

  if (!field) {
    return;
  }

  const options = Array.isArray(field.options) ? [...field.options] : [];
  const option = { value: newId('option'), label: `Вариант ${options.length + 1}` };
  const nextOptions = [...options, option];

  updateField(fieldIndex, {
    options: nextOptions,
    default: field.default || option.value,
  });
}

function updateFieldOption(fieldIndex, optionIndex, patch) {
  const field = draft.value.fields[fieldIndex];

  if (!field) {
    return;
  }

  const options = (field.options ?? []).map((option, i) => (
    i === optionIndex ? { ...option, ...patch } : option
  ));

  updateField(fieldIndex, { options });
}

function removeFieldOption(fieldIndex, optionIndex) {
  const field = draft.value.fields[fieldIndex];

  if (!field) {
    return;
  }

  const options = (field.options ?? []).filter((_, i) => i !== optionIndex);
  const defaultValue = options.some((option) => option.value === field.default)
    ? field.default
    : options[0]?.value ?? '';

  updateField(fieldIndex, { options, default: defaultValue });
}

function cleanPresetForSave() {
  const normalized = normalizeWorldPreset(draft.value);

  normalized.traitSets = normalized.traitSets.map((set) => {
    if (set.mode !== 'fixed') {
      return set;
    }

    return {
      ...set,
      traits: set.traits.filter((trait) => trait.label.trim()),
    };
  });

  return normalized;
}

async function save() {
  if (!isGm.value || saving.value) {
    return;
  }

  saving.value = true;
  status.value = '';
  error.value = '';

  try {
    const preset = cleanPresetForSave();
    const outcome = recordsStore.setRecord(
      WORLD_RECORD_SCOPE,
      WORLD_PRESET_OWNER_ID,
      { [WORLD_PRESET_FIELD]: preset },
      'all',
    );

    if (outcome && typeof outcome.then === 'function') {
      await outcome;
    }

    // Старый мир: убираем пресет из общей записи с Doom Pool, сохраняя dice.
    try {
      const legacyRecord = recordsStore.getRecord(WORLD_RECORD_SCOPE, LEGACY_WORLD_OWNER_ID);

      if (
        legacyRecord
        && typeof legacyRecord === 'object'
        && Object.prototype.hasOwnProperty.call(legacyRecord, WORLD_PRESET_FIELD)
      ) {
        const cleaned = { ...legacyRecord };
        delete cleaned[WORLD_PRESET_FIELD];
        const cleanupOutcome = recordsStore.setRecord(
          WORLD_RECORD_SCOPE,
          LEGACY_WORLD_OWNER_ID,
          cleaned,
          'all',
        );

        if (cleanupOutcome && typeof cleanupOutcome.then === 'function') {
          await cleanupOutcome;
        }
      }
    } catch {
      // Новая запись уже сохранена — остаток старой перенесётся позже.
    }

    draft.value = clone(preset);
    status.value = 'Пресет мира сохранён';
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Не удалось сохранить пресет мира';
  } finally {
    saving.value = false;
  }
}

function exportPreset() {
  status.value = '';
  error.value = '';

  try {
    const preset = cleanPresetForSave();
    const blob = new Blob([JSON.stringify(preset, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = String(preset.label || 'world-preset')
      .toLowerCase()
      .replace(/[^a-z0-9а-яё]+/gi, '-')
      .replace(/^-+|-+$/g, '') || 'world-preset';

    link.href = url;
    link.download = `${slug}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    status.value = 'Пресет экспортирован в JSON-файл';
  } catch (reason) {
    error.value = reason instanceof Error
      ? `Не удалось экспортировать пресет: ${reason.message}`
      : 'Не удалось экспортировать пресет';
  }
}

function chooseImportFile() {
  fileInput.value?.click();
}

async function onImportFile(event) {
  const file = event.target?.files?.[0];

  if (event.target) {
    event.target.value = '';
  }

  if (!file) {
    return;
  }

  status.value = '';
  error.value = '';

  try {
    const text = await file.text();
    const parsed = JSON.parse(text);

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Файл не содержит объект пресета');
    }

    draft.value = normalizeWorldPreset(parsed);
    status.value = 'Пресет загружен из файла. Нажмите «Сохранить», чтобы записать его в мир.';
  } catch (reason) {
    error.value = reason instanceof Error
      ? `Не удалось загрузить пресет: ${reason.message}`
      : 'Не удалось загрузить пресет';
  }
}

function close() {
  emit('update:open', false);
}
</script>

<template>
  <UDraggableModal
    :open="open"
    title="Пресет мира"
    subtitle="Cortex Prime · живой собственный пресет"
    :initial-width="780"
    :z-index="zIndex"
    :modal-id="modalId"
    :saved-position="savedPosition"
    :saved-size="savedSize"
    :minimized="minimized"
    @update:open="emit('update:open', $event)"
    @update:minimized="emit('update:minimized', $event)"
    @bring-to-front="emit('bring-to-front')"
  >
    <template #body>
      <div class="cortex-sheet">
        <div v-if="!isGm" class="cortex-section">
          <div class="cortex-section__hint">
            Настраивать пресет мира может только мастер.
          </div>
        </div>

        <template v-else>
          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Основное</h3>
              <span class="cortex-chip">{{ existingPreset ? 'сохранён' : 'новый' }}</span>
            </div>
            <div class="cortex-sheet__grid">
              <div class="cortex-sheet__row">
                <label class="cortex-sheet__label" for="cortex-world-preset-label">Название пресета</label>
                <UInput
                  id="cortex-world-preset-label"
                  :model-value="draft.label"
                  placeholder="Например, «Мой хак»"
                  class="cortex-control"
                  @update:model-value="draft.label = $event"
                />
              </div>
              <div class="cortex-sheet__row">
                <label class="cortex-sheet__label" for="cortex-world-distinctions-label">Заголовок Отличий</label>
                <UInput
                  id="cortex-world-distinctions-label"
                  :model-value="draft.distinctions.label"
                  placeholder="Отличия"
                  class="cortex-control"
                  @update:model-value="draft.distinctions.label = $event"
                />
              </div>
              <div class="cortex-sheet__row">
                <label class="cortex-sheet__label" for="cortex-world-distinctions-count">Количество Отличий</label>
                <select
                  id="cortex-world-distinctions-count"
                  class="cortex-select"
                  :value="draft.distinctions.count"
                  @change="draft.distinctions.count = Number($event.target.value)"
                >
                  <option v-for="count in distinctionCountOptions" :key="count" :value="count">
                    {{ count }}
                  </option>
                </select>
              </div>
            </div>
            <div class="cortex-section__hint">
              Подписи Отличий остаются личными у каждого персонажа; количество и заголовок общие.
            </div>
          </div>

          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Трейт-сеты</h3>
              <span class="cortex-section__hint">фиксированные или открытые (трейты задаёт игрок)</span>
            </div>
            <div v-if="draft.traitSets.length === 0" class="cortex-empty">
              Трейт-сетов пока нет. Добавьте первый.
            </div>
            <div v-for="(set, index) in draft.traitSets" :key="set.id" class="cortex-section">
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
                  <select
                    class="cortex-select"
                    :value="set.mode"
                    aria-label="Вид трейт-сета"
                    @change="setMode(index, $event.target.value)"
                  >
                    <option value="fixed">Фиксированный</option>
                    <option value="open">Открытый</option>
                  </select>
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

              <template v-if="set.mode === 'fixed'">
                <div class="cortex-section__hint">
                  Названия трейтов задаёт мастер; игрок меняет кубики (d4–d12) или ставит «—».
                </div>
                <TraitListEditor
                  :model-value="set.traits"
                  add-label="Добавить трейт"
                  empty-text="Трейтов пока нет"
                  @update:model-value="updateSet(index, { traits: $event })"
                />
              </template>
              <div v-else class="cortex-section__hint">
                Мастер задаёт только название сета; трейты и кубики игрок добавляет на листе сам.
              </div>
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

          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Трекеры</h3>
              <span class="cortex-section__hint">кликабельные ячейки: значение равно номеру ячейки</span>
            </div>
            <div v-if="draft.trackers.length === 0" class="cortex-empty">
              Трекеров пока нет. Добавьте первый.
            </div>
            <div v-for="(tracker, index) in draft.trackers" :key="tracker.id" class="cortex-row">
              <div class="cortex-row__grow">
                <UInput
                  :model-value="tracker.label"
                  placeholder="Название трекера"
                  class="cortex-control"
                  @update:model-value="updateTracker(index, { label: $event })"
                />
              </div>
              <div class="cortex-row__fixed">
                <UInputNumber
                  :model-value="tracker.count"
                  :min="WORLD_TRACKER_MIN_CELLS"
                  :max="WORLD_TRACKER_MAX_CELLS"
                  :step="1"
                  aria-label="Число ячеек"
                  @update:model-value="updateTracker(index, { count: clampTrackerCount($event) })"
                />
              </div>
              <div class="cortex-row__fixed">
                <UButton
                  variant="ghost"
                  color="error"
                  icon="tabler:trash"
                  aria-label="Удалить трекер"
                  @click.left.exact.prevent="removeTracker(index)"
                />
              </div>
            </div>
            <div class="cortex-section__hint">
              На листе персонажа мастер/игрок заполняет ячейки кликом: текущее значение станет равно номеру ячейки,
              повторный клик по последней заполненной — на одну меньше.
            </div>
            <div>
              <UButton
                variant="soft"
                color="neutral"
                icon="tabler:plus"
                size="xs"
                @click.left.exact.prevent="addTracker"
              >
                Добавить трекер
              </UButton>
            </div>
          </div>

          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Состояния</h3>
              <span class="cortex-section__hint">обязательные виды состояний; свои игрок добавит на листе</span>
            </div>
            <div v-if="draft.states.length === 0" class="cortex-empty">
              Видов состояний пока нет. Добавьте первый.
            </div>
            <div v-for="(state, index) in draft.states" :key="state.id" class="cortex-row">
              <div class="cortex-row__grow">
                <UInput
                  :model-value="state.label"
                  placeholder="Название состояния"
                  class="cortex-control"
                  @update:model-value="updateStateKind(index, { label: $event })"
                />
              </div>
              <div class="cortex-row__fixed">
                <UButton
                  variant="ghost"
                  color="error"
                  icon="tabler:trash"
                  aria-label="Удалить вид состояния"
                  @click.left.exact.prevent="removeStateKind(index)"
                />
              </div>
            </div>
            <div class="cortex-section__hint">
              Эти виды показываются у каждого персонажа; игрок может добавлять свои состояния по ходу игры.
            </div>
            <div>
              <UButton
                variant="soft"
                color="neutral"
                icon="tabler:plus"
                size="xs"
                @click.left.exact.prevent="addStateKind"
              >
                Добавить вид состояния
              </UButton>
            </div>
          </div>

          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Поля листа</h3>
              <span class="cortex-section__hint">текст, число, кубик или выбор</span>
            </div>
            <div v-if="draft.fields.length === 0" class="cortex-empty">
              Дополнительных полей пока нет.
            </div>
            <div v-for="(field, index) in draft.fields" :key="field.id" class="cortex-section">
              <div class="cortex-row">
                <div class="cortex-row__grow">
                  <UInput
                    :model-value="field.label"
                    placeholder="Название поля"
                    class="cortex-control"
                    @update:model-value="updateField(index, { label: $event })"
                  />
                </div>
                <div class="cortex-row__fixed">
                  <select
                    class="cortex-select"
                    :value="field.type"
                    aria-label="Тип поля"
                    @change="setFieldType(index, $event.target.value)"
                  >
                    <option v-for="type in WORLD_FIELD_TYPES" :key="type" :value="type">
                      {{ fieldTypeLabels[type] }}
                    </option>
                  </select>
                </div>
                <div class="cortex-row__fixed">
                  <UButton
                    variant="ghost"
                    color="error"
                    icon="tabler:trash"
                    aria-label="Удалить поле"
                    @click.left.exact.prevent="removeField(index)"
                  />
                </div>
              </div>
              <div class="cortex-row">
                <div class="cortex-row__grow">
                  <span class="cortex-sheet__label">Значение по умолчанию</span>
                </div>
                <div class="cortex-row__fixed">
                  <UInput
                    v-if="field.type === 'text'"
                    :model-value="field.default ?? ''"
                    placeholder="По умолчанию"
                    class="cortex-control"
                    @update:model-value="updateField(index, { default: $event })"
                  />
                  <UTextarea
                    v-else-if="field.type === 'textarea'"
                    :model-value="field.default ?? ''"
                    :rows="2"
                    placeholder="По умолчанию"
                    class="cortex-control"
                    @update:model-value="updateField(index, { default: $event })"
                  />
                  <UInputNumber
                    v-else-if="field.type === 'number'"
                    :model-value="field.default ?? 0"
                    :step="1"
                    @update:model-value="updateField(index, { default: $event ?? 0 })"
                  />
                  <select
                    v-else-if="field.type === 'select'"
                    class="cortex-select"
                    :value="field.default ?? ''"
                    aria-label="Вариант по умолчанию"
                    @change="updateField(index, { default: $event.target.value })"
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
                    class="cortex-select"
                    :value="field.default ?? ''"
                    aria-label="Кубик по умолчанию"
                    @change="updateField(index, { default: $event.target.value || null })"
                  >
                    <option value="">—</option>
                    <option v-for="die in DIE_STEPS" :key="die" :value="die">{{ die }}</option>
                  </select>
                </div>
              </div>

              <template v-if="field.type === 'select'">
                <div class="cortex-section__hint">Варианты выбора (значение сохраняется у персонажа):</div>
                <div v-if="(field.options ?? []).length === 0" class="cortex-empty">
                  Вариантов пока нет.
                </div>
                <div
                  v-for="(option, optionIndex) in field.options ?? []"
                  :key="option.value || optionIndex"
                  class="cortex-row"
                >
                  <div class="cortex-row__fixed">
                    <UInput
                      :model-value="option.value"
                      placeholder="Значение"
                      class="cortex-control"
                      @update:model-value="updateFieldOption(index, optionIndex, { value: $event })"
                    />
                  </div>
                  <div class="cortex-row__grow">
                    <UInput
                      :model-value="option.label"
                      placeholder="Подпись"
                      class="cortex-control"
                      @update:model-value="updateFieldOption(index, optionIndex, { label: $event })"
                    />
                  </div>
                  <div class="cortex-row__fixed">
                    <UButton
                      variant="ghost"
                      color="error"
                      icon="tabler:trash"
                      aria-label="Удалить вариант"
                      @click.left.exact.prevent="removeFieldOption(index, optionIndex)"
                    />
                  </div>
                </div>
                <div>
                  <UButton
                    variant="soft"
                    color="neutral"
                    icon="tabler:plus"
                    size="xs"
                    @click.left.exact.prevent="addFieldOption(index)"
                  >
                    Добавить вариант
                  </UButton>
                </div>
              </template>
            </div>
            <div>
              <UButton
                variant="soft"
                color="neutral"
                icon="tabler:plus"
                size="xs"
                @click.left.exact.prevent="addField"
              >
                Добавить поле
              </UButton>
            </div>
          </div>

          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Списки</h3>
              <span class="cortex-section__hint">простые таблицы: отношения, техники, расходники и т. п.</span>
            </div>
            <div v-if="draft.lists.length === 0" class="cortex-empty">
              Списков пока нет. Добавьте первый.
            </div>
            <div v-for="(list, listIndex) in draft.lists" :key="list.id" class="cortex-section">
              <div class="cortex-row">
                <div class="cortex-row__grow">
                  <UInput
                    :model-value="list.label"
                    placeholder="Название списка"
                    class="cortex-control"
                    @update:model-value="updateList(listIndex, { label: $event })"
                  />
                </div>
                <div class="cortex-row__fixed">
                  <UButton
                    variant="ghost"
                    color="error"
                    icon="tabler:trash"
                    aria-label="Удалить список"
                    @click.left.exact.prevent="removeList(listIndex)"
                  />
                </div>
              </div>

              <div v-if="(list.columns ?? []).length === 0" class="cortex-empty">
                Колонок пока нет.
              </div>
              <div
                v-for="(column, columnIndex) in list.columns ?? []"
                :key="column.id"
                class="cortex-section"
              >
                <div class="cortex-row">
                  <div class="cortex-row__grow">
                    <UInput
                      :model-value="column.label"
                      placeholder="Название колонки"
                      class="cortex-control"
                      @update:model-value="updateColumn(listIndex, columnIndex, { label: $event })"
                    />
                  </div>
                  <div class="cortex-row__fixed">
                    <select
                      class="cortex-select"
                      :value="column.type"
                      aria-label="Тип колонки"
                      @change="setColumnType(listIndex, columnIndex, $event.target.value)"
                    >
                      <option v-for="type in WORLD_LIST_COLUMN_TYPES" :key="type" :value="type">
                        {{ listColumnTypeLabels[type] }}
                      </option>
                    </select>
                  </div>
                  <div class="cortex-row__fixed">
                    <UButton
                      variant="ghost"
                      color="error"
                      icon="tabler:trash"
                      aria-label="Удалить колонку"
                      @click.left.exact.prevent="removeColumn(listIndex, columnIndex)"
                    />
                  </div>
                </div>

                <template v-if="column.type === 'select'">
                  <div v-if="(column.options ?? []).length === 0" class="cortex-section__hint">
                    Вариантов выбора пока нет.
                  </div>
                  <div
                    v-for="(option, optionIndex) in column.options ?? []"
                    :key="option.value || optionIndex"
                    class="cortex-row"
                  >
                    <div class="cortex-row__fixed">
                      <UInput
                        :model-value="option.value"
                        placeholder="Значение"
                        class="cortex-control"
                        @update:model-value="updateColumnOption(listIndex, columnIndex, optionIndex, { value: $event })"
                      />
                    </div>
                    <div class="cortex-row__grow">
                      <UInput
                        :model-value="option.label"
                        placeholder="Подпись"
                        class="cortex-control"
                        @update:model-value="updateColumnOption(listIndex, columnIndex, optionIndex, { label: $event })"
                      />
                    </div>
                    <div class="cortex-row__fixed">
                      <UButton
                        variant="ghost"
                        color="error"
                        icon="tabler:trash"
                        aria-label="Удалить вариант"
                        @click.left.exact.prevent="removeColumnOption(listIndex, columnIndex, optionIndex)"
                      />
                    </div>
                  </div>
                  <div>
                    <UButton
                      variant="soft"
                      color="neutral"
                      icon="tabler:plus"
                      size="xs"
                      @click.left.exact.prevent="addColumnOption(listIndex, columnIndex)"
                    >
                      Добавить вариант
                    </UButton>
                  </div>
                </template>
              </div>

              <div>
                <UButton
                  variant="soft"
                  color="neutral"
                  icon="tabler:plus"
                  size="xs"
                  @click.left.exact.prevent="addColumn(listIndex)"
                >
                  Добавить колонку
                </UButton>
              </div>
            </div>
            <div>
              <UButton
                variant="soft"
                color="neutral"
                icon="tabler:plus"
                size="xs"
                @click.left.exact.prevent="addList"
              >
                Добавить список
              </UButton>
            </div>
          </div>
        </template>

        <input
          ref="fileInput"
          type="file"
          accept=".json,application/json"
          style="display: none"
          @change="onImportFile"
        />

        <div v-if="status" class="cortex-section__hint">{{ status }}</div>
        <div v-if="error" class="cortex-error">{{ error }}</div>
      </div>
    </template>

    <template #footer>
      <div class="cortex-sheet__footer">
        <span class="cortex-sheet__status">{{ status }}</span>
        <div class="cortex-sheet__actions">
          <UButton
            v-if="isGm"
            variant="soft"
            color="neutral"
            icon="tabler:upload"
            @click.left.exact.prevent="chooseImportFile"
          >
            Импорт
          </UButton>
          <UButton
            v-if="isGm"
            variant="soft"
            color="neutral"
            icon="tabler:download"
            @click.left.exact.prevent="exportPreset"
          >
            Экспорт
          </UButton>
          <UButton
            v-if="isGm"
            variant="soft"
            color="primary"
            icon="tabler:device-floppy"
            :loading="saving"
            @click.left.exact.prevent="save"
          >
            Сохранить
          </UButton>
          <UButton variant="ghost" color="neutral" @click.left.exact.prevent="close">
            Закрыть
          </UButton>
        </div>
      </div>
    </template>
  </UDraggableModal>
</template>
