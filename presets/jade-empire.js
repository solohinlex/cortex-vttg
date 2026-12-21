/**
 * Пресет «Нефритовая Империя» (Jade Empire) для Cortex Prime.
 *
 * Содержит только структурные данные хака (названия, порядок шагов, циклы
 * первоэлементов), без текстов официальных книг. Тексты правил и лор живут
 * в LoreCraft.
 */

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
