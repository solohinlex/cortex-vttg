/**
 * Серверная часть игровой системы `cortex-prime` для VTTG.
 *
 * Контракт VttSystem структурный: обязательны только id/name/version.
 * Правила Cortex — в общем `rules.js`, данные пресетов — в `presets/`.
 */

import { createDefaultActorTemplate, normalizeActorSystem } from './rules.js';

export class CortexPrimeSystem {
  id = 'cortex-prime';

  name = 'Cortex Prime';

  version = '0.1.0';

  /**
   * В Cortex Prime нет фиксированной очереди по инициативе: ход передаётся
   * по договорённости или по обстановке.
   */
  getTurnOrder() {
    return { mode: 'none' };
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
   * Значения по умолчанию для нового актёра (на случай запроса с сервера).
   * @returns {Record<string, unknown>}
   */
  createDefaultActor() {
    return createDefaultActorTemplate();
  }
}
