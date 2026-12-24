/**
 * Видимость чужого листа актёра и компактное представление его состояний.
 *
 * Правила:
 * - мастер и владелец видят полный редактируемый лист;
 * - остальные при `isPublic: true` — публичный read-only лист (Отличия, трейты,
 *   состояния);
 * - остальные при `isPublic: false`/не задано — только состояния.
 *
 * Состояния не являются спойлерами: они нужны всем участникам как цель в
 * бросках и «Оппозиции», поэтому показываются при любом режиме.
 */
import { collectTraitSets } from '../../../../rules.js';
import { isActorOwnedByUser } from '../rolls/hitchPayload.js';

export const ACTOR_VIEW_FULL = 'full';
export const ACTOR_VIEW_PUBLIC = 'public';
export const ACTOR_VIEW_STATES = 'states';

/**
 * @param {unknown} actor
 * @param {{ isGM?: boolean, userId?: string | null }} [context]
 * @returns {'full' | 'public' | 'states'}
 */
export function resolveActorViewMode(actor, context = {}) {
  if (context && context.isGM === true) {
    return ACTOR_VIEW_FULL;
  }

  const userId = context && typeof context.userId === 'string' ? context.userId : '';

  if (isActorOwnedByUser(actor, userId)) {
    return ACTOR_VIEW_FULL;
  }

  if (actor && typeof actor === 'object' && actor.isPublic === true) {
    return ACTOR_VIEW_PUBLIC;
  }

  return ACTOR_VIEW_STATES;
}

/**
 * Трейт-сеты для публичного листа без пустых заглушек Отличий.
 * @param {Record<string, unknown>} [system]
 * @param {{ worldPreset?: unknown }} [context]
 * @returns {{ id: string, label: string, kind: string, traits: { id: string, label: string, die: string }[] }[]}
 */
export function collectPublicTraitSets(system, context = {}) {
  const source = system && typeof system === 'object' ? system : {};
  const rawDistinctions = Array.isArray(source.distinctions) ? source.distinctions : [];

  return collectTraitSets(source, context)
    .map((set) => {
      if (set.kind !== 'distinctions') {
        return set;
      }

      const traits = set.traits.filter((trait, index) => {
        const raw = rawDistinctions.find((entry) => entry && entry.id === trait.id)
          ?? rawDistinctions[index];

        return typeof raw?.label === 'string' && raw.label.trim().length > 0;
      });

      return { ...set, traits };
    })
    .filter((set) => Array.isArray(set.traits) && set.traits.length > 0);
}

/**
 * Заполнено ли состояние: есть кубик, стойкость или заметка.
 * Пустые предустановленные состояния пресета мира не считаются активными.
 * @param {{ label?: unknown, die?: unknown, permanent?: unknown, note?: unknown }} state
 * @returns {boolean}
 */
export function isActorStateFilled(state) {
  if (!state || typeof state !== 'object') {
    return false;
  }

  const label = typeof state.label === 'string' ? state.label.trim() : '';

  if (!label) {
    return false;
  }

  if (typeof state.die === 'string' && state.die.trim()) {
    return true;
  }

  if (state.permanent === true) {
    return true;
  }

  return typeof state.note === 'string' && state.note.trim().length > 0;
}

/**
 * Оставляет только заполненные состояния (для чипов на фишках и публичного листа).
 * @param {unknown[]} states
 * @returns {unknown[]}
 */
export function filterFilledActorStates(states) {
  return (Array.isArray(states) ? states : []).filter(isActorStateFilled);
}

/**
 * Можно ли открыть лист с токена чужому игроку.
 * Только публичный актёр (не существо), и только не мастеру и не владельцу:
 * у непубличного лист показывает одни состояния, а они и так видны на фишке.
 * @param {{ entity?: unknown, isGM?: boolean, canControl?: boolean }} context
 * @returns {boolean}
 */
export function canOpenActorSheetFromToken(context = {}) {
  const entity = context.entity;

  if (!entity || typeof entity !== 'object' || entity.entityType !== 'actor') {
    return false;
  }

  if (entity.isPublic !== true) {
    return false;
  }

  return !context.isGM && !context.canControl;
}

/**
 * Короткая подпись состояния: «Название d8» или «Название» без кубика.
 * @param {{ label?: unknown, die?: unknown }} state
 * @returns {string}
 */
export function describeActorState(state) {
  const label = typeof state?.label === 'string' ? state.label.trim() : '';

  if (!label) {
    return '';
  }

  const die = typeof state?.die === 'string' && state.die.trim() ? state.die.trim() : '';

  return die ? `${label} ${die}` : label;
}

/**
 * Полный текст подсказки по состояниям (по одному состоянию на строку).
 * @param {unknown[]} states
 * @returns {string}
 */
export function buildActorStatesTooltip(states) {
  if (!Array.isArray(states)) {
    return '';
  }

  return states
    .map((state) => {
      const summary = describeActorState(state);

      if (!summary) {
        return '';
      }

      const details = [];

      if (state.permanent) {
        details.push('стойкая');
      }

      const note = typeof state.note === 'string' ? state.note.trim() : '';

      if (note) {
        details.push(note);
      }

      return details.length > 0 ? `${summary} — ${details.join('; ')}` : summary;
    })
    .filter(Boolean)
    .join('\n');
}

/**
 * Компактный список состояний для фишки: первые `limit` и счётчик скрытых.
 * @param {unknown[]} states
 * @param {number} [limit]
 * @returns {{
 *   visible: { id?: string, label: string, die?: string | null, permanent?: boolean, note?: string }[],
 *   hiddenCount: number,
 *   total: number,
 * }}
 */
export function summarizeActorStates(states, limit = 3) {
  const list = (Array.isArray(states) ? states : []).filter(
    (state) => state && typeof state === 'object' && typeof state.label === 'string' && state.label.trim(),
  );
  const max = Math.max(1, Math.trunc(Number(limit) || 3));

  return {
    visible: list.slice(0, max),
    hiddenCount: Math.max(0, list.length - max),
    total: list.length,
  };
}
