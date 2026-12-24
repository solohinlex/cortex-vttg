/**
 * Доступы пользователя мира: текущий пользователь, мастер и владение
 * сущностью. Единые правила для листа, настроек, видимости и кнопок броска.
 */

/**
 * Управляет ли пользователь сущностью: по `ownerIds`, без списка — по `ownerId`.
 * Без пользователя — отказ (fail-closed).
 * @param {unknown} entity
 * @param {unknown} userId
 * @returns {boolean}
 */
export function isActorOwnedByUser(entity, userId) {
  if (!entity || typeof entity !== 'object' || typeof userId !== 'string' || !userId) {
    return false;
  }

  if (Array.isArray(entity.ownerIds)) {
    return entity.ownerIds.includes(userId);
  }

  return entity.ownerId === userId;
}

/**
 * Идентификатор текущего пользователя мира (пустая строка, если ещё неизвестен).
 * @param {{ currentUser?: { id?: unknown }, connectionState?: { loggedAsUserId?: unknown } } | null | undefined} worldStore
 * @returns {string}
 */
export function resolveCurrentUserId(worldStore) {
  const id = worldStore?.currentUser?.id ?? worldStore?.connectionState?.loggedAsUserId;

  return typeof id === 'string' ? id : '';
}

/**
 * Признак мастера в текущем мире.
 * @param {{ isGM?: unknown } | null | undefined} worldStore
 * @returns {boolean}
 */
export function isWorldGm(worldStore) {
  return worldStore?.isGM === true;
}
