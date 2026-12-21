/**
 * Серверная часть игровой системы `cortex-prime` для VTTG.
 *
 * Контракт VttSystem структурный: обязательны только id/name/version.
 * Чистые правила — в `rules.js` (фасад `src/shared/`), пресеты — `src/shared/presets/`,
 * опциональные фичи — `src/shared/features/`.
 */

import {
  addHitchesToDoomPool,
  createDefaultActorTemplate,
  DOOM_POOL_OWNER_ID,
  DOOM_POOL_SCOPE,
  DOOM_POOL_SETTING,
  DOOM_POOL_SETTING_KEY,
  normalizeActorSystem,
  normalizeDoomPool,
} from './rules.js';

export class CortexPrimeSystem {
  id = 'cortex-prime';

  name = 'Cortex Prime';

  version = '0.1.0';

  api = null;

  /** Серверное API мира (records/settings) доступно после запуска мира. */
  init(api) {
    this.api = api;
  }

  destroy() {
    this.api = null;
  }

  /**
   * Опциональные правила мира. Сейчас — Doom Pool (по умолчанию выключен).
   */
  getSystemSettings() {
    return [DOOM_POOL_SETTING];
  }

  /**
   * В Cortex Prime нет фиксированной очереди по инициативе: ход передаётся
   * по договорённости или по обстановке.
   */
  getTurnOrder() {
    return { mode: 'none' };
  }

  /**
   * События правил от клиента. Пока одно: добавление d6 в Doom Pool за хитчи.
   * Проверяем форму, включённость правила и границы, пишем запись мира.
   */
  handleClientEvent(payload) {
    if (!payload || typeof payload !== 'object' || payload.type !== 'doomPool.addHitches') {
      return [];
    }

    const amount = Math.trunc(Number(payload.amount));

    if (!Number.isFinite(amount) || amount < 1 || amount > 30) {
      return [];
    }

    const api = this.api;

    if (!api) {
      return [];
    }

    if (api.settings?.get?.(DOOM_POOL_SETTING_KEY) !== true) {
      return [];
    }

    let current;

    try {
      current = api.records?.get?.(DOOM_POOL_SCOPE, DOOM_POOL_OWNER_ID);
    } catch {
      current = undefined;
    }

    const pool = normalizeDoomPool(current);
    const next = addHitchesToDoomPool(pool, amount);

    try {
      api.records?.set?.(DOOM_POOL_SCOPE, DOOM_POOL_OWNER_ID, { dice: next }, 'all');
    } catch {
      // Запись не обязательна для самого броска — карточка уже ушла в чат.
    }

    return [];
  }

  /**
   * Приводит данные актёра к ожидаемой форме. Вызывается ядром при загрузке
   * мира, перед сохранением и на клиенте при получении сущности.
   * @param {Record<string, unknown>} actor
   * @returns {Record<string, unknown>}
   */
  normalizeActor(actor) {
    if (!actor || typeof actor !== 'object') {
      return actor;
    }

    return {
      ...actor,
      name: typeof actor.name === 'string' && actor.name.trim() ? actor.name : 'Новый персонаж',
      system: normalizeActorSystem(actor.system),
    };
  }

  /**
   * @param {Record<string, unknown>} partial
   * @returns {Record<string, unknown>}
   */
  normalizeActorData(partial) {
    if (!partial || typeof partial !== 'object') {
      return partial;
    }

    return {
      ...partial,
      ...(partial.system ? { system: normalizeActorSystem(partial.system) } : {}),
    };
  }

  /**
   * Структурная проверка актёра. Бросает Error при нарушении.
   * @param {Record<string, unknown>} actor
   */
  validateActor(actor) {
    if (!actor || typeof actor !== 'object') {
      throw new Error('Актёр должен быть объектом');
    }

    if (typeof actor.name !== 'string' || !actor.name.trim()) {
      throw new Error('У актёра должно быть имя');
    }

    if (actor.system !== undefined && (typeof actor.system !== 'object' || actor.system === null)) {
      throw new Error('Поле system должно быть объектом');
    }
  }

  /**
   * @param {Record<string, unknown>} partial
   */
  validateActorData(partial) {
    if (!partial || typeof partial !== 'object') {
      throw new Error('Данные актёра должны быть объектом');
    }

    if (partial.name !== undefined && (typeof partial.name !== 'string' || !partial.name.trim())) {
      throw new Error('Имя актёра не может быть пустым');
    }
  }

  /**
   * Значения по умолчанию для нового актёра (базовый Cortex Prime).
   * @returns {Record<string, unknown>}
   */
  createDefaultActor() {
    return createDefaultActorTemplate();
  }
}
