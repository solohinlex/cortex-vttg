/**
 * Выбор доступной сущности для кнопки броска на полке действий.
 *
 * Кнопка бросает только за выбранных на сцене и доступных пользователю
 * персонажей/существ: ровно одна доступная сущность — можно, ноль или больше
 * одной — нельзя. Мастеру доступны все сущности, игроку — только те, которыми
 * он владеет (`ownerIds`, без списка — `ownerId`). Без пользователя и без прав
 * мастера — отказ (fail-closed).
 */
import { isActorOwnedByUser } from '../../utils/access.js';

export const SHELF_ROLL_REASON_NONE = 'none';
export const SHELF_ROLL_REASON_UNAVAILABLE = 'unavailable';
export const SHELF_ROLL_REASON_MULTIPLE = 'multiple';

/**
 * @param {unknown} value
 * @returns {value is Record<string, any>}
 */
function isEntity(value) {
  return Boolean(value) && typeof value === 'object' && typeof value.id === 'string' && value.id;
}

/**
 * @param {{
 *   tokenIds?: unknown,
 *   tokens?: unknown,
 *   actors?: unknown,
 *   creatures?: unknown,
 *   isGM?: unknown,
 *   userId?: unknown,
 * }} [input]
 * @returns {{
 *   entity: Record<string, any> | null,
 *   kind: 'actor' | 'creature' | null,
 *   reason: string,
 * }}
 */
export function resolveShelfRollTarget({
  tokenIds,
  tokens,
  actors,
  creatures,
  isGM = false,
  userId = '',
} = {}) {
  const ids = Array.isArray(tokenIds)
    ? [...new Set(tokenIds.filter((id) => typeof id === 'string' && id))]
    : [];

  if (ids.length === 0) {
    return { entity: null, kind: null, reason: SHELF_ROLL_REASON_NONE };
  }

  const tokenList = Array.isArray(tokens) ? tokens : [];
  const actorById = new Map(
    (Array.isArray(actors) ? actors : []).filter(isEntity).map((actor) => [actor.id, actor]),
  );
  const creatureById = new Map(
    (Array.isArray(creatures) ? creatures : []).filter(isEntity).map((creature) => [creature.id, creature]),
  );
  const gm = isGM === true;
  const candidates = [];
  const seen = new Set();

  for (const tokenId of ids) {
    const token = tokenList.find((entry) => entry && typeof entry === 'object' && entry.id === tokenId);

    if (!token || typeof token.actorId !== 'string') {
      continue;
    }

    const actor = actorById.get(token.actorId) ?? null;
    const creature = actor ? null : creatureById.get(token.actorId) ?? null;
    const entity = actor ?? creature;

    if (!entity || seen.has(entity.id)) {
      continue;
    }

    if (!gm && !isActorOwnedByUser(entity, userId)) {
      continue;
    }

    seen.add(entity.id);
    candidates.push({ entity, kind: actor ? 'actor' : 'creature' });
  }

  if (candidates.length === 0) {
    return { entity: null, kind: null, reason: SHELF_ROLL_REASON_UNAVAILABLE };
  }

  if (candidates.length > 1) {
    return { entity: null, kind: null, reason: SHELF_ROLL_REASON_MULTIPLE };
  }

  return { entity: candidates[0].entity, kind: candidates[0].kind, reason: '' };
}
