/**
 * Пресет «Нефритовая Империя» (Jade Empire) для Cortex Prime.
 *
 * Содержит только структурные данные хака (названия, порядок шагов, циклы
 * первоэлементов), без текстов официальных книг. Тексты правил и лор живут
 * в LoreCraft.
 */

import {
  isDie,
  normalizeDistinctions,
  normalizePlotPoints,
  normalizeTraitList,
} from '../core.js';

export const PRESET_ID = 'jade-empire';

export const PRESET_LABEL = 'Нефритовая Империя';

/** Ступени совершенствования: ключ, подпись, кубик ступени. */
export const CULTIVATION_STEPS = [
  { key: 'mortal', label: 'Смертный', die: 'd4' },
  { key: 'body', label: 'Тело', die: 'd6' },
  { key: 'desire', label: 'Желания', die: 'd8' },
  { key: 'aspiration', label: 'Стремления', die: 'd8' },
  { key: 'heart', label: 'Сердце', die: 'd10' },
  { key: 'word', label: 'Слово', die: 'd10' },
  { key: 'gaze', label: 'Взор', die: 'd10' },
  { key: 'revelation', label: 'Откровение', die: 'd12' },
  { key: 'arhat', label: 'Архат', die: 'd12' },
];

export const STEP_TRACK_CELLS = 10;

export const PATHS = [
  { key: 'minor', label: 'Малый' },
  { key: 'demonic', label: 'Демонический' },
];

/** Первоэлементы в порядке циклов у-син. */
export const ELEMENTS = [
  { key: 'wood', label: 'Дерево' },
  { key: 'fire', label: 'Огонь' },
  { key: 'earth', label: 'Земля' },
  { key: 'metal', label: 'Металл' },
  { key: 'water', label: 'Вода' },
];

/**
 * Цикл превосходства (подавление): каждый элемент подавляет следующий.
 * Дерево → Земля → Вода → Огонь → Металл → Дерево.
 */
export const OVERCOMES = {
  wood: 'earth',
  earth: 'water',
  water: 'fire',
  fire: 'metal',
  metal: 'wood',
};

/**
 * Цикл питания: каждый элемент питает следующий.
 * Дерево → Огонь → Земля → Металл → Вода → Дерево.
 */
export const NOURISHES = {
  wood: 'fire',
  fire: 'earth',
  earth: 'metal',
  metal: 'water',
  water: 'wood',
};

/** Обратный цикл питания: кто питает элемент. */
export const NOURISHED_BY = Object.fromEntries(
  Object.entries(NOURISHES).map(([from, to]) => [to, from]),
);

/**
 * Каноническая схема первоэлементов по основному элементу (d10):
 * питаемый по циклу питания — d8, подавляемый по циклу превосходства — d4,
 * остальные два — d6.
 *
 * @param {string} mainElement
 * @returns {Record<string, string>}
 */
export function createElementScheme(mainElement) {
  const scheme = Object.fromEntries(ELEMENTS.map(({ key }) => [key, 'd6']));

  if (!Object.hasOwn(OVERCOMES, mainElement)) {
    return scheme;
  }

  scheme[mainElement] = 'd10';
  scheme[NOURISHES[mainElement]] = 'd8';
  scheme[OVERCOMES[mainElement]] = 'd4';

  return scheme;
}

/** Открытые трейт-сеты хака (в порядке отображения на листе). */
export const OPEN_TRAIT_SETS = [
  { key: 'skills', label: 'Навыки' },
  { key: 'arts', label: 'Магические искусства' },
  { key: 'service', label: 'Служба' },
  { key: 'possessions', label: 'Имущество' },
];

/** Виды порчи/последствий. */
export const CORRUPTION_TYPES = [
  { key: 'qi', label: 'Мутная ци' },
  { key: 'physical', label: 'Телесная' },
  { key: 'mental', label: 'Ментальная' },
];

/** Стартовые значения хака для нового персонажа. */
export function createJadeEmpireDefaults() {
  const mainElement = 'fire';

  return {
    preset: PRESET_ID,
    plotPoints: 1,
    isNpc: false,
    path: 'minor',
    step: 'mortal',
    stepTrack: 0,
    magicCap: 'd4',
    practice: '',
    mainElement,
    // Закрытый сет первоэлементов: значения расставляет мастер/игрок по схеме
    // d10 / d8 / d6 / d6 / d4 (основной, питаемый, два прочих, подавляемый).
    elements: createElementScheme(mainElement),
    distinctions: [
      { id: 'distinction-1', label: '', die: 'd8' },
      { id: 'distinction-2', label: '', die: 'd8' },
      { id: 'distinction-3', label: '', die: 'd8' },
    ],
    traitSets: {
      skills: [],
      arts: [],
      service: [],
      possessions: [],
    },
    relations: [],
    consumables: [],
    techniques: [],
    corruption: {
      qi: { die: null, permanent: false, note: '' },
      physical: { die: null, permanent: false, note: '' },
      mental: { die: null, permanent: false, note: '' },
    },
    meditationNotes: '',
    breakthroughNotes: '',
    notes: '',
  };
}

/**
 * @param {unknown} value
 * @param {Record<string, { die: string | null, permanent: boolean, note: string }>} defaults
 */
function normalizeCorruption(value, defaults) {
  const source = value && typeof value === 'object' ? value : {};
  const result = {};

  for (const [key, fallback] of Object.entries(defaults)) {
    const entry = source[key] && typeof source[key] === 'object' ? source[key] : {};

    result[key] = {
      die: isDie(entry.die) ? entry.die : null,
      permanent: Boolean(entry.permanent),
      note: typeof entry.note === 'string' ? entry.note : fallback.note,
    };
  }

  return result;
}

/**
 * Нормализует систему актёра с пресетом «Нефритовая Империя».
 * Посторонние поля не удаляются, чтобы переключение пресетов не теряло данные.
 * @param {Record<string, unknown>} [data]
 * @returns {Record<string, unknown>}
 */
export function normalizeJadeSystem(data) {
  const source = data && typeof data === 'object' ? data : {};
  const defaults = createJadeEmpireDefaults();
  const sourceElements = source.elements && typeof source.elements === 'object' ? source.elements : {};
  const traitSets = source.traitSets && typeof source.traitSets === 'object' ? source.traitSets : {};

  return {
    ...source,
    preset: PRESET_ID,
    plotPoints: normalizePlotPoints(source.plotPoints, defaults.plotPoints),
    isNpc: Boolean(source.isNpc),
    path: typeof source.path === 'string' ? source.path : defaults.path,
    step: typeof source.step === 'string' ? source.step : defaults.step,
    stepTrack: Number.isFinite(Number(source.stepTrack))
      ? Math.min(STEP_TRACK_CELLS, Math.max(0, Math.trunc(Number(source.stepTrack))))
      : defaults.stepTrack,
    magicCap: isDie(source.magicCap) ? source.magicCap : defaults.magicCap,
    practice: typeof source.practice === 'string' ? source.practice : defaults.practice,
    mainElement: typeof source.mainElement === 'string' ? source.mainElement : defaults.mainElement,
    elements: Object.fromEntries(
      ELEMENTS.map(({ key }) => [
        key,
        isDie(sourceElements[key]) ? sourceElements[key] : defaults.elements[key],
      ]),
    ),
    distinctions: normalizeDistinctions(source.distinctions),
    traitSets: {
      skills: normalizeTraitList(traitSets.skills, 'skill'),
      arts: normalizeTraitList(traitSets.arts, 'art'),
      service: normalizeTraitList(traitSets.service, 'service'),
      possessions: normalizeTraitList(traitSets.possessions, 'possession'),
    },
    relations: Array.isArray(source.relations) ? source.relations.map((item, index) => {
      const entry = item && typeof item === 'object' ? item : {};

      return {
        id: typeof entry.id === 'string' && entry.id ? entry.id : `relation-${index + 1}`,
        who: typeof entry.who === 'string' ? entry.who : '',
        die: isDie(entry.die) ? entry.die : 'd6',
        sign: ['favorable', 'neutral', 'angry'].includes(entry.sign) ? entry.sign : 'neutral',
        note: typeof entry.note === 'string' ? entry.note : '',
      };
    }) : [],
    consumables: Array.isArray(source.consumables) ? source.consumables.map((item, index) => {
      const entry = item && typeof item === 'object' ? item : {};

      return {
        id: typeof entry.id === 'string' && entry.id ? entry.id : `consumable-${index + 1}`,
        name: typeof entry.name === 'string' ? entry.name : '',
        count: Number.isFinite(Number(entry.count)) ? Math.max(0, Math.trunc(Number(entry.count))) : 1,
        note: typeof entry.note === 'string' ? entry.note : '',
      };
    }) : [],
    techniques: Array.isArray(source.techniques) ? source.techniques.map((item, index) => {
      const entry = item && typeof item === 'object' ? item : {};

      return {
        id: typeof entry.id === 'string' && entry.id ? entry.id : `technique-${index + 1}`,
        name: typeof entry.name === 'string' ? entry.name : '',
        basis: typeof entry.basis === 'string' ? entry.basis : '',
        die: isDie(entry.die) ? entry.die : 'd6',
        tags: typeof entry.tags === 'string' ? entry.tags : '',
        property: typeof entry.property === 'string' ? entry.property : '',
        sfx: typeof entry.sfx === 'string' ? entry.sfx : '',
        limit: typeof entry.limit === 'string' ? entry.limit : '',
      };
    }) : [],
    corruption: normalizeCorruption(source.corruption, defaults.corruption),
    meditationNotes: typeof source.meditationNotes === 'string' ? source.meditationNotes : '',
    breakthroughNotes: typeof source.breakthroughNotes === 'string' ? source.breakthroughNotes : '',
    notes: typeof source.notes === 'string' ? source.notes : '',
  };
}

/**
 * Трейт-сеты Jade Empire для роллера: Первоэлементы, Отличия, заполненные
 * открытые сеты и благоволящие Отношения.
 * @param {Record<string, unknown>} [system]
 */
export function buildJadeTraitSets(system) {
  const source = system && typeof system === 'object' ? system : {};
  const sets = [];
  const elements = source.elements && typeof source.elements === 'object' ? source.elements : {};

  sets.push({
    id: 'elements',
    label: 'Первоэлементы',
    kind: 'closed',
    traits: ELEMENTS.map((element) => ({
      id: `element-${element.key}`,
      label: element.label,
      die: isDie(elements[element.key]) ? elements[element.key] : 'd6',
    })),
  });

  const distinctions = Array.isArray(source.distinctions) ? source.distinctions : [];

  if (distinctions.length > 0) {
    sets.push({
      id: 'distinctions',
      label: 'Отличия',
      kind: 'distinctions',
      traits: distinctions.map((item, index) => {
        const entry = item && typeof item === 'object' ? item : {};

        return {
          id: typeof entry.id === 'string' && entry.id ? entry.id : `distinction-${index + 1}`,
          label: typeof entry.label === 'string' && entry.label.trim()
            ? entry.label.trim()
            : `Отличие ${index + 1}`,
          die: 'd8',
        };
      }),
    });
  }

  const traitSets = source.traitSets && typeof source.traitSets === 'object' ? source.traitSets : {};

  for (const set of OPEN_TRAIT_SETS) {
    const list = Array.isArray(traitSets[set.key]) ? traitSets[set.key] : [];
    const traits = list
      .filter((item) => item && typeof item.label === 'string' && item.label.trim())
      .map((item, index) => ({
        id: typeof item.id === 'string' && item.id ? item.id : `${set.key}-${index + 1}`,
        label: item.label.trim(),
        die: isDie(item.die) ? item.die : 'd6',
      }));

    if (traits.length > 0) {
      sets.push({ id: `set-${set.key}`, label: set.label, kind: 'open', traits });
    }
  }

  const relations = Array.isArray(source.relations)
    ? source.relations.filter((item) => item && item.sign === 'favorable')
    : [];
  const relationTraits = relations.map((item, index) => ({
    id: typeof item.id === 'string' && item.id ? item.id : `relation-${index + 1}`,
    label: typeof item.who === 'string' && item.who.trim() ? item.who.trim() : `Отношение ${index + 1}`,
    die: isDie(item.die) ? item.die : 'd6',
  }));

  if (relationTraits.length > 0) {
    sets.push({
      id: 'relations',
      label: 'Отношения (благоволят)',
      kind: 'relations',
      traits: relationTraits,
    });
  }

  return sets;
}

/**
 * Разгневанные Отношения уходят в оппозицию против персонажа.
 * @param {Record<string, unknown>} [system]
 */
export function jadeOppositionTraits(system) {
  const source = system && typeof system === 'object' ? system : {};

  if (!Array.isArray(source.relations)) {
    return [];
  }

  return source.relations
    .filter((item) => item && item.sign === 'angry')
    .map((item, index) => ({
      id: typeof item.id === 'string' && item.id ? item.id : `relation-${index + 1}`,
      label: typeof item.who === 'string' && item.who.trim() ? item.who.trim() : `Отношение ${index + 1}`,
      die: isDie(item.die) ? item.die : 'd6',
    }));
}

export const jadeEmpirePreset = {
  id: PRESET_ID,
  label: PRESET_LABEL,
  createDefaults: createJadeEmpireDefaults,
  normalizeSystem: normalizeJadeSystem,
  buildTraitSets: buildJadeTraitSets,
  oppositionTraits: jadeOppositionTraits,
};
