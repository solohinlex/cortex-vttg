/**
 * Живой собственный пресет мира.
 *
 * Определение хранится в отдельной мировой записи (`world` / `cortex-prime-preset`,
 * `{ worldPreset }`). В старых мирах пресет лежал рядом с Doom Pool в записи
 * `world` / `cortex-prime` — читаем его оттуда как запасной вариант, пока мастер
 * не сохранит пресет заново. Пресет задаёт Отличия (заголовок и
 * количество), трейт-сеты (`fixed` — трейты задаёт мастер; `open` — трейты
 * формирует игрок), трекеры с кликабельными ячейками, дополнительные поля
 * (текст, многострочный текст, число, кубик, выбор), простые списки-таблицы
 * и обязательные виды состояний (у персонажа — свои значения и свои
 * дополнительные состояния).
 */
import {
  isDie,
  normalizePlotPoints,
  normalizeTraitList,
} from '../core.js';

export const WORLD_PRESET_ID = 'world';
export const WORLD_PRESET_LABEL = 'Пресет мира';
export const WORLD_RECORD_SCOPE = 'world';
/** Запись пресета мира — отдельно от Doom Pool, чтобы писатели не мешали друг другу. */
export const WORLD_PRESET_OWNER_ID = 'cortex-prime-preset';
/** Прежняя общая запись (Doom Pool + пресет) — только для чтения старых миров. */
export const LEGACY_WORLD_OWNER_ID = 'cortex-prime';
export const WORLD_PRESET_FIELD = 'worldPreset';

export const WORLD_FIELD_TYPES = ['text', 'textarea', 'number', 'die', 'select'];
export const WORLD_LIST_COLUMN_TYPES = ['text', 'textarea', 'number', 'die', 'checkbox', 'select'];
export const WORLD_DISTINCTIONS_MIN = 1;
export const WORLD_DISTINCTIONS_MAX = 5;
export const WORLD_TRACKER_MIN_CELLS = 1;
export const WORLD_TRACKER_MAX_CELLS = 20;

/**
 * @param {unknown} value
 * @returns {{ value: string, label: string }[]}
 */
function normalizeSelectOptions(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  const result = [];
  const seen = new Set();

  value.forEach((item, index) => {
    let rawValue = '';
    let rawLabel = '';

    if (typeof item === 'string') {
      rawValue = item.trim();
      rawLabel = rawValue;
    } else if (item && typeof item === 'object') {
      rawValue = typeof item.value === 'string' && item.value.trim()
        ? item.value.trim()
        : typeof item.id === 'string' && item.id.trim()
          ? item.id.trim()
          : '';
      rawLabel = typeof item.label === 'string' ? item.label.trim() : '';
    } else {
      return;
    }

    if (!rawValue && !rawLabel) {
      return;
    }

    const optionValue = rawValue || rawLabel;
    const optionLabel = rawLabel || rawValue;

    if (!optionValue || seen.has(optionValue)) {
      return;
    }

    seen.add(optionValue);
    result.push({
      value: optionValue,
      label: optionLabel || `Вариант ${index + 1}`,
    });
  });

  return result;
}

/**
 * @param {string} type
 * @param {unknown} value
 */
function normalizeFieldDefault(type, value) {
  if (type === 'number') {
    const number = Number(value);

    return Number.isFinite(number) ? number : 0;
  }

  if (type === 'die') {
    if (value === null || value === '') {
      return null;
    }

    return isDie(value) ? value : 'd6';
  }

  return typeof value === 'string' ? value : '';
}

/**
 * @param {unknown} value
 */
function normalizeListColumns(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.map((item, index) => {
    const entry = item && typeof item === 'object' ? item : {};
    const id = typeof entry.id === 'string' && entry.id ? entry.id : `column-${index + 1}`;
    const label = typeof entry.label === 'string' && entry.label.trim()
      ? entry.label.trim()
      : `Колонка ${index + 1}`;
    const type = WORLD_LIST_COLUMN_TYPES.includes(entry.type) ? entry.type : 'text';

    if (type === 'select') {
      return {
        id,
        label,
        type,
        options: normalizeSelectOptions(entry.options),
      };
    }

    return { id, label, type };
  });
}

/**
 * @param {unknown} value
 */
function normalizeListDefinitions(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.map((item, index) => {
    const entry = item && typeof item === 'object' ? item : {};
    const id = typeof entry.id === 'string' && entry.id ? entry.id : `world-list-${index + 1}`;
    const label = typeof entry.label === 'string' && entry.label.trim()
      ? entry.label.trim()
      : `Список ${index + 1}`;

    return {
      id,
      label,
      columns: normalizeListColumns(entry.columns),
    };
  });
}

/**
 * @param {unknown} value
 */
function normalizeStateDefinitions(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.map((item, index) => {
    const entry = item && typeof item === 'object' ? item : {};
    const id = typeof entry.id === 'string' && entry.id ? entry.id : `world-state-${index + 1}`;
    const label = typeof entry.label === 'string' && entry.label.trim()
      ? entry.label.trim()
      : `Состояние ${index + 1}`;

    return { id, label };
  });
}

/**
 * Нормализует определение пресета мира.
 * @param {unknown} value
 */
export function normalizeWorldPreset(value) {
  const source = value && typeof value === 'object' ? value : {};
  const distinctionsSource = source.distinctions && typeof source.distinctions === 'object'
    ? source.distinctions
    : {};
  const rawCount = Math.trunc(Number(distinctionsSource.count));
  const count = Number.isFinite(rawCount)
    ? Math.min(WORLD_DISTINCTIONS_MAX, Math.max(WORLD_DISTINCTIONS_MIN, rawCount))
    : 3;

  const traitSets = Array.isArray(source.traitSets)
    ? source.traitSets.map((item, index) => {
      const entry = item && typeof item === 'object' ? item : {};
      const id = typeof entry.id === 'string' && entry.id ? entry.id : `world-set-${index + 1}`;
      const label = typeof entry.label === 'string' && entry.label.trim()
        ? entry.label.trim()
        : `Трейт-сет ${index + 1}`;

      if (entry.mode === 'open') {
        return { id, label, mode: 'open' };
      }

      return {
        id,
        label,
        mode: 'fixed',
        traits: normalizeTraitList(entry.traits, `${id}-trait`),
      };
    })
    : [];

  const fields = Array.isArray(source.fields)
    ? source.fields.map((item, index) => {
      const entry = item && typeof item === 'object' ? item : {};
      const id = typeof entry.id === 'string' && entry.id ? entry.id : `world-field-${index + 1}`;
      const label = typeof entry.label === 'string' && entry.label.trim()
        ? entry.label.trim()
        : `Поле ${index + 1}`;
      const type = WORLD_FIELD_TYPES.includes(entry.type) ? entry.type : 'text';

      if (type === 'select') {
        const options = normalizeSelectOptions(entry.options);
        const rawDefault = typeof entry.default === 'string' ? entry.default : '';

        return {
          id,
          label,
          type,
          options,
          default: options.some((option) => option.value === rawDefault)
            ? rawDefault
            : options[0]?.value ?? '',
        };
      }

      return {
        id,
        label,
        type,
        default: normalizeFieldDefault(type, entry.default),
      };
    })
    : [];

  const trackers = Array.isArray(source.trackers)
    ? source.trackers.map((item, index) => {
      const entry = item && typeof item === 'object' ? item : {};
      const id = typeof entry.id === 'string' && entry.id ? entry.id : `world-tracker-${index + 1}`;
      const label = typeof entry.label === 'string' && entry.label.trim()
        ? entry.label.trim()
        : `Трекер ${index + 1}`;
      const rawTrackerCount = Math.trunc(Number(entry.count));
      const trackerCount = Number.isFinite(rawTrackerCount)
        ? Math.min(WORLD_TRACKER_MAX_CELLS, Math.max(WORLD_TRACKER_MIN_CELLS, rawTrackerCount))
        : 10;

      return { id, label, count: trackerCount };
    })
    : [];

  return {
    label: typeof source.label === 'string' && source.label.trim()
      ? source.label.trim()
      : WORLD_PRESET_LABEL,
    distinctions: {
      label: typeof distinctionsSource.label === 'string' && distinctionsSource.label.trim()
        ? distinctionsSource.label.trim()
        : 'Отличия',
      count,
    },
    traitSets,
    trackers,
    fields,
    lists: normalizeListDefinitions(source.lists),
    states: normalizeStateDefinitions(source.states),
  };
}

/** Пустой пресет мира по умолчанию (для редактора). */
export function createEmptyWorldPreset() {
  return normalizeWorldPreset({});
}

/**
 * Читает пресет из мировой записи (объект с `worldPreset`). `null`, если его нет.
 * @param {unknown} record
 */
export function readWorldPresetFromRecord(record) {
  if (!record || typeof record !== 'object') {
    return null;
  }

  const source = record[WORLD_PRESET_FIELD];

  return source && typeof source === 'object' ? normalizeWorldPreset(source) : null;
}

/**
 * Читает пресет из первой записи, где он есть: новая запись, затем старая.
 * @param {...unknown} records
 */
export function readWorldPresetFromRecords(...records) {
  for (const record of records) {
    const preset = readWorldPresetFromRecord(record);

    if (preset) {
      return preset;
    }
  }

  return null;
}

/**
 * @param {number} count
 * @param {unknown} value
 */
function normalizeDistinctionsForCount(value, count) {
  const list = Array.isArray(value) ? value : [];
  const result = [];

  for (let index = 0; index < count; index += 1) {
    const entry = list[index] && typeof list[index] === 'object' ? list[index] : {};

    result.push({
      id: typeof entry.id === 'string' && entry.id ? entry.id : `distinction-${index + 1}`,
      label: typeof entry.label === 'string' ? entry.label : '',
      die: 'd8',
    });
  }

  return result;
}

/** @param {unknown} source */
function normalizeFixedMaps(source) {
  const result = {};

  if (!source || typeof source !== 'object') {
    return result;
  }

  for (const [setId, map] of Object.entries(source)) {
    if (!map || typeof map !== 'object') {
      continue;
    }

    const normalized = {};

    for (const [traitId, value] of Object.entries(map)) {
      if (value === null) {
        normalized[traitId] = null;
      } else if (isDie(value)) {
        normalized[traitId] = value;
      }
    }

    result[setId] = normalized;
  }

  return result;
}

/** @param {unknown} source */
function normalizeOpenMaps(source) {
  const result = {};

  if (!source || typeof source !== 'object') {
    return result;
  }

  for (const [setId, list] of Object.entries(source)) {
    if (!Array.isArray(list)) {
      continue;
    }

    result[setId] = normalizeTraitList(list, `${setId}-trait`);
  }

  return result;
}

/** @param {unknown} source */
function normalizeRawFields(source) {
  const result = {};

  if (!source || typeof source !== 'object') {
    return result;
  }

  for (const [key, value] of Object.entries(source)) {
    if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) {
      result[key] = value;
    }
  }

  return result;
}

/** @param {unknown} source */
function normalizeTrackerValues(source) {
  const result = {};

  if (!source || typeof source !== 'object') {
    return result;
  }

  for (const [key, value] of Object.entries(source)) {
    const number = Math.trunc(Number(value));

    if (Number.isFinite(number) && number >= 0) {
      result[key] = number;
    }
  }

  return result;
}

/** @param {unknown} source */
function normalizeRawLists(source) {
  const result = {};

  if (!source || typeof source !== 'object') {
    return result;
  }

  for (const [listId, rows] of Object.entries(source)) {
    if (!Array.isArray(rows)) {
      continue;
    }

    result[listId] = rows
      .filter((row) => row && typeof row === 'object' && !Array.isArray(row))
      .map((row) => ({ ...row }));
  }

  return result;
}

/**
 * Значение колонки списка по умолчанию.
 * @param {{ type: string, options?: { value: string, label: string }[] }} column
 */
export function defaultWorldListColumnValue(column) {
  if (column?.type === 'number') {
    return 0;
  }

  if (column?.type === 'checkbox') {
    return false;
  }

  if (column?.type === 'die') {
    return 'd6';
  }

  if (column?.type === 'select') {
    return column.options?.[0]?.value ?? '';
  }

  return '';
}

/**
 * @param {{ type: string, options?: { value: string, label: string }[] }} column
 * @param {unknown} value
 */
function normalizeListColumnValue(column, value) {
  if (!column) {
    return value;
  }

  if (column.type === 'number') {
    const number = Number(value);

    return Number.isFinite(number) ? number : 0;
  }

  if (column.type === 'checkbox') {
    return Boolean(value);
  }

  if (column.type === 'die') {
    if (isDie(value)) {
      return value;
    }

    return value === null || value === '' ? null : 'd6';
  }

  if (column.type === 'select') {
    const options = Array.isArray(column.options) ? column.options : [];
    const selected = typeof value === 'string' ? value : '';

    return options.some((option) => option.value === selected)
      ? selected
      : options[0]?.value ?? '';
  }

  return typeof value === 'string' ? value : '';
}

/**
 * Создаёт пустую строку списка с id и значениями колонок по умолчанию.
 * @param {{ id: string, columns: { id: string, type: string, options?: any[] }[] }} list
 * @param {string} [id]
 */
export function createWorldListRow(list, id) {
  const rowId = id || `${list.id}-row-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const row = { id: rowId };

  for (const column of list.columns ?? []) {
    row[column.id] = defaultWorldListColumnValue(column);
  }

  return row;
}

/**
 * @param {unknown} rows
 * @param {{ id: string, columns: { id: string, type: string, options?: any[] }[] }} list
 */
function normalizeListRows(rows, list) {
  if (!Array.isArray(rows)) {
    return [];
  }

  return rows.map((item, index) => {
    const entry = item && typeof item === 'object' ? item : {};
    const row = {
      ...entry,
      id: typeof entry.id === 'string' && entry.id ? entry.id : `${list.id}-row-${index + 1}`,
    };

    for (const column of list.columns ?? []) {
      row[column.id] = normalizeListColumnValue(column, entry[column.id]);
    }

    return row;
  });
}

/** @param {unknown} value */
function normalizeStateEntry(value) {
  const entry = value && typeof value === 'object' ? value : {};

  return {
    die: isDie(entry.die) ? entry.die : null,
    permanent: Boolean(entry.permanent),
    note: typeof entry.note === 'string' ? entry.note : '',
  };
}

/** @param {unknown} source */
function normalizeStateValues(source) {
  const result = {};

  if (!source || typeof source !== 'object') {
    return result;
  }

  for (const [stateId, value] of Object.entries(source)) {
    result[stateId] = normalizeStateEntry(value);
  }

  return result;
}

/** @param {unknown} value */
function normalizeCustomStates(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.map((item, index) => {
    const entry = item && typeof item === 'object' ? item : {};

    return {
      id: typeof entry.id === 'string' && entry.id ? entry.id : `custom-state-${index + 1}`,
      label: typeof entry.label === 'string' ? entry.label : '',
      die: isDie(entry.die) ? entry.die : null,
      permanent: Boolean(entry.permanent),
      note: typeof entry.note === 'string' ? entry.note : '',
    };
  });
}

/**
 * Значение поля персонажа по определению поля мира.
 * @param {{ type: string, default: any, options?: { value: string, label: string }[] }} field
 * @param {unknown} value
 */
export function normalizeWorldFieldValue(field, value) {
  if (field.type === 'number') {
    if (value === undefined || value === null || value === '') {
      return field.default;
    }

    const number = Number(value);

    return Number.isFinite(number) ? number : field.default;
  }

  if (field.type === 'die') {
    if (value === undefined) {
      return field.default;
    }

    if (value === null || value === '') {
      return null;
    }

    return isDie(value) ? value : field.default;
  }

  if (field.type === 'select') {
    const options = Array.isArray(field.options) ? field.options : [];
    const selected = typeof value === 'string' ? value : '';

    if (value === undefined) {
      return field.default;
    }

    return options.some((option) => option.value === selected)
      ? selected
      : field.default;
  }

  return typeof value === 'string' ? value : field.default;
}

/**
 * Стартовые данные персонажа с пресетом мира.
 * @param {unknown} worldPreset
 */
export function createWorldDefaults(worldPreset) {
  const preset = normalizeWorldPreset(worldPreset);
  const worldFixedSets = {};
  const worldOpenSets = {};
  const worldFields = {};
  const worldTrackers = {};
  const worldLists = {};
  const worldStateValues = {};

  for (const set of preset.traitSets) {
    if (set.mode === 'fixed') {
      worldFixedSets[set.id] = {};
    } else {
      worldOpenSets[set.id] = [];
    }
  }

  for (const field of preset.fields) {
    worldFields[field.id] = field.default;
  }

  for (const tracker of preset.trackers) {
    worldTrackers[tracker.id] = 0;
  }

  for (const list of preset.lists) {
    worldLists[list.id] = [];
  }

  for (const state of preset.states) {
    worldStateValues[state.id] = { die: null, permanent: false, note: '' };
  }

  return {
    preset: WORLD_PRESET_ID,
    plotPoints: 1,
    isNpc: false,
    distinctions: normalizeDistinctionsForCount(undefined, preset.distinctions.count),
    worldFixedSets,
    worldOpenSets,
    worldFields,
    worldTrackers,
    worldLists,
    worldStateValues,
    worldCustomStates: [],
    notes: '',
  };
}

/**
 * Нормализует систему актёра с пресетом мира. Если `worldPreset` передан,
 * структура подстраивается под живое определение мира; неизвестные ключи
 * сохраняются, чтобы удалённые сеты/поля/списки/состояния не теряли данные.
 * @param {Record<string, unknown>} [data]
 * @param {unknown} [worldPreset]
 */
export function normalizeWorldSystem(data, worldPreset = null) {
  const source = data && typeof data === 'object' ? data : {};
  const base = {
    ...source,
    preset: WORLD_PRESET_ID,
    plotPoints: normalizePlotPoints(source.plotPoints, 1),
    isNpc: Boolean(source.isNpc),
    notes: typeof source.notes === 'string' ? source.notes : '',
  };
  const fixed = normalizeFixedMaps(source.worldFixedSets);
  const open = normalizeOpenMaps(source.worldOpenSets);
  const rawFields = normalizeRawFields(source.worldFields);
  const rawTrackers = normalizeTrackerValues(source.worldTrackers);
  const rawLists = normalizeRawLists(source.worldLists);
  const rawStateValues = normalizeStateValues(source.worldStateValues);
  const customStates = normalizeCustomStates(source.worldCustomStates);

  if (!worldPreset) {
    const distinctions = normalizeDistinctionsForCount(
      source.distinctions,
      Array.isArray(source.distinctions) && source.distinctions.length > 0
        ? source.distinctions.length
        : 3,
    );

    return {
      ...base,
      distinctions,
      worldFixedSets: fixed,
      worldOpenSets: open,
      worldFields: rawFields,
      worldTrackers: rawTrackers,
      worldLists: rawLists,
      worldStateValues: rawStateValues,
      worldCustomStates: customStates,
    };
  }

  const preset = normalizeWorldPreset(worldPreset);
  const fixedSets = { ...fixed };

  for (const set of preset.traitSets) {
    if (set.mode !== 'fixed') {
      continue;
    }

    fixedSets[set.id] = { ...(fixed[set.id] ?? {}) };
  }

  const openSets = { ...open };

  for (const set of preset.traitSets) {
    if (set.mode !== 'open') {
      continue;
    }

    openSets[set.id] = Array.isArray(open[set.id]) ? open[set.id] : [];
  }

  const fields = { ...rawFields };
  const sourceFields = source.worldFields && typeof source.worldFields === 'object'
    ? source.worldFields
    : {};

  for (const field of preset.fields) {
    const raw = Object.hasOwn(sourceFields, field.id) ? sourceFields[field.id] : undefined;

    fields[field.id] = normalizeWorldFieldValue(field, raw);
  }

  const trackers = { ...rawTrackers };

  for (const tracker of preset.trackers) {
    const current = rawTrackers[tracker.id];

    trackers[tracker.id] = Number.isFinite(current)
      ? Math.min(tracker.count, Math.max(0, current))
      : 0;
  }

  const lists = { ...rawLists };

  for (const list of preset.lists) {
    lists[list.id] = normalizeListRows(rawLists[list.id] ?? [], list);
  }

  const stateValues = { ...rawStateValues };

  for (const state of preset.states) {
    stateValues[state.id] = normalizeStateEntry(rawStateValues[state.id]);
  }

  const existingDistinctions = Array.isArray(source.distinctions) ? source.distinctions : [];
  const storedCount = Math.min(20, Math.max(preset.distinctions.count, existingDistinctions.length));

  return {
    ...base,
    distinctions: normalizeDistinctionsForCount(source.distinctions, storedCount),
    worldFixedSets: fixedSets,
    worldOpenSets: openSets,
    worldFields: fields,
    worldTrackers: trackers,
    worldLists: lists,
    worldStateValues: stateValues,
    worldCustomStates: customStates,
  };
}

/**
 * Трейт-сеты пресета мира для роллера.
 * @param {Record<string, unknown>} [system]
 * @param {unknown} [worldPreset]
 */
export function buildWorldTraitSets(system, worldPreset) {
  if (!worldPreset) {
    return [];
  }

  const preset = normalizeWorldPreset(worldPreset);
  const source = system && typeof system === 'object' ? system : {};
  const sets = [];
  const distinctions = normalizeDistinctionsForCount(
    source.distinctions,
    preset.distinctions.count,
  ).map((entry, index) => ({
    id: entry.id,
    label: entry.label.trim() ? entry.label.trim() : `Отличие ${index + 1}`,
    die: 'd8',
  }));

  sets.push({
    id: 'distinctions',
    label: preset.distinctions.label,
    kind: 'distinctions',
    traits: distinctions,
  });

  const fixedMaps = source.worldFixedSets && typeof source.worldFixedSets === 'object'
    ? source.worldFixedSets
    : {};
  const openMaps = source.worldOpenSets && typeof source.worldOpenSets === 'object'
    ? source.worldOpenSets
    : {};

  for (const set of preset.traitSets) {
    if (set.mode === 'fixed') {
      const map = fixedMaps[set.id] && typeof fixedMaps[set.id] === 'object'
        ? fixedMaps[set.id]
        : {};
      const traits = [];

      for (const trait of set.traits) {
        const label = trait.label.trim();

        if (!label) {
          continue;
        }

        let die = trait.die;

        if (Object.hasOwn(map, trait.id)) {
          if (map[trait.id] === null) {
            continue;
          }

          if (isDie(map[trait.id])) {
            die = map[trait.id];
          }
        }

        traits.push({ id: trait.id, label, die });
      }

      if (traits.length > 0) {
        sets.push({ id: set.id, label: set.label, kind: 'world-fixed', traits });
      }
    } else {
      const list = Array.isArray(openMaps[set.id]) ? openMaps[set.id] : [];
      const traits = normalizeTraitList(list, `${set.id}-trait`)
        .filter((trait) => trait.label.trim())
        .map((trait) => ({
          id: trait.id,
          label: trait.label.trim(),
          die: trait.die,
        }));

      if (traits.length > 0) {
        sets.push({ id: set.id, label: set.label, kind: 'world-open', traits });
      }
    }
  }

  return sets;
}

export const worldPreset = {
  id: WORLD_PRESET_ID,
  label: WORLD_PRESET_LABEL,
  createDefaults: createWorldDefaults,
  normalizeSystem: normalizeWorldSystem,
  buildTraitSets: buildWorldTraitSets,
};
