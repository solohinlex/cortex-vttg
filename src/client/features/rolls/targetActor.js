/**
 * Разбор цели из стандартного выбора цели VTTG (`useTargetStore`) для окон
 * броска и «Оппозиции».
 */

/**
 * Находит актёра-цель в списке персонажей мира.
 * Свой собственный персонаж целью состояний быть не может — возвращается null.
 * @param {{ targetActorId?: unknown, actors?: unknown, excludeActorId?: unknown }} [input]
 * @returns {Record<string, any> | null}
 */
export function resolveTargetActor({ targetActorId, actors, excludeActorId } = {}) {
  const id = typeof targetActorId === 'string' ? targetActorId.trim() : '';

  if (!id) {
    return null;
  }

  const exclude = typeof excludeActorId === 'string' ? excludeActorId.trim() : '';

  if (exclude && id === exclude) {
    return null;
  }

  if (!Array.isArray(actors)) {
    return null;
  }

  return actors.find((actor) => actor && typeof actor === 'object' && actor.id === id) ?? null;
}
