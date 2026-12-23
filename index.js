/**
 * Серверная часть игровой системы `cortex-prime` для VTTG.
 *
 * Контракт VttSystem структурный: обязательны только id/name/version.
 * Чистые правила — в `rules.js` (фасад `src/shared/`), пресеты — `src/shared/presets/`,
 * опциональные фичи — `src/shared/features/`.
 */

import {
  applyDoomPoolHitches,
  createDefaultActorTemplate,
  createDefaultCreature as createCreatureTemplate,
  DOOM_POOL_OWNER_ID,
  DOOM_POOL_SCOPE,
  DOOM_POOL_SETTING,
  DOOM_POOL_SETTING_KEY,
  formatCreatureBadge,
  normalizeActorSystem,
  normalizeCreatureSystem,
  readWorldPresetFromRecords,
  WORLD_PRESET_OWNER_ID,
  WORLD_RECORD_SCOPE,
} from './rules.js';

export class CortexPrimeSystem {
  id = 'cortex-prime';

  name = 'Cortex Prime';

  version = '0.7.0';

  api = null;

  /** Серверное API мира (records/settings) доступно после запуска мира. */
  init(api) {
    this.api = api;
  }

  /**
   * Прежняя мировая запись (Doom Pool; в старых мирах — ещё и пресет).
   * `null`, если запись недоступна.
   */
  readWorldRecord() {
    try {
      return this.api?.records?.get?.(WORLD_RECORD_SCOPE, DOOM_POOL_OWNER_ID) ?? null;
    } catch {
      return null;
    }
  }

  /** Отдельная запись пресета мира. `null`, если недоступна. */
  readWorldPresetRecord() {
    try {
      return this.api?.records?.get?.(WORLD_RECORD_SCOPE, WORLD_PRESET_OWNER_ID) ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Контекст нормализации для пресета мира. Пустой объект, если пресета нет
   * или запись ещё не поднята.
   */
  worldPresetContext() {
    const preset = readWorldPresetFromRecords(
      this.readWorldPresetRecord(),
      this.readWorldRecord(),
    );

    return preset ? { worldPreset: preset } : {};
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
   * Мировые счётчики: резервный ресурс мастера для НПЦ, когда Doom Pool
   * выключен. Скрыт от игроков, меняет только мастер.
   */
  getWorldCounters() {
    return [
      {
        ownerId: this.id,
        key: 'gmPlotPoints',
        label: 'ОС мастера',
        icon: 'tabler:star',
        value: 0,
        min: 0,
        visibility: 'gm',
        editors: 'gm',
      },
    ];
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
   * Проверяем форму, включённость правила, права отправителя (context из
   * хоста: сущность существует и ею можно управлять) и границы, пишем запись мира.
   */
  handleClientEvent(payload, context) {
    if (!payload || typeof payload !== 'object' || payload.type !== 'doomPool.addHitches') {
      return [];
    }

    const api = this.api;

    if (!api || api.settings?.get?.(DOOM_POOL_SETTING_KEY) !== true) {
      return [];
    }

    if (!context || typeof context !== 'object') {
      return [];
    }

    const actorId = typeof payload.actorId === 'string' ? payload.actorId.trim() : '';

    if (!actorId) {
      return [];
    }

    try {
      const entity = typeof context.getEntity === 'function' ? context.getEntity(actorId) : null;

      if (!entity || typeof context.canControl !== 'function' || context.canControl(entity) !== true) {
        return [];
      }
    } catch {
      return [];
    }

    let current;

    try {
      current = api.records?.get?.(DOOM_POOL_SCOPE, DOOM_POOL_OWNER_ID);
    } catch {
      current = undefined;
    }

    const applied = applyDoomPoolHitches(current, payload.amount);

    if (!applied || applied.added < 1) {
      return [];
    }

    try {
      const existing = current && typeof current === 'object' ? current : {};
      api.records?.set?.(DOOM_POOL_SCOPE, DOOM_POOL_OWNER_ID, { ...existing, dice: applied.dice }, 'all');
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
      system: normalizeActorSystem(actor.system, this.worldPresetContext()),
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
      ...(partial.system
        ? { system: normalizeActorSystem(partial.system, this.worldPresetContext()) }
        : {}),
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
    const context = this.worldPresetContext();

    return createDefaultActorTemplate(context);
  }

  /**
   * Приводит данные существа VTTG к ожидаемой форме: имя, трейты (не больше
   * четырёх), заметки; остальные поля сохраняются.
   * @param {Record<string, unknown>} creature
   * @returns {Record<string, unknown>}
   */
  normalizeCreature(creature) {
    if (!creature || typeof creature !== 'object') {
      return creature;
    }

    return {
      ...creature,
      name: typeof creature.name === 'string' && creature.name.trim()
        ? creature.name
        : 'Новое существо',
      system: normalizeCreatureSystem(creature.system),
    };
  }

  /**
   * Структурная проверка существа. Бросает Error при нарушении.
   * @param {Record<string, unknown>} creature
   */
  validateCreature(creature) {
    if (!creature || typeof creature !== 'object') {
      throw new Error('Существо должно быть объектом');
    }

    if (typeof creature.name !== 'string' || !creature.name.trim()) {
      throw new Error('У существа должно быть имя');
    }

    if (
      creature.system !== undefined
      && (typeof creature.system !== 'object' || creature.system === null)
    ) {
      throw new Error('Поле system должно быть объектом');
    }
  }

  /**
   * Значения по умолчанию для нового существа (без id).
   * @returns {Record<string, unknown>}
   */
  createDefaultCreature() {
    return createCreatureTemplate();
  }

  /**
   * Короткий бейдж существа в списке существ: кубики трейтов.
   * @param {Record<string, unknown>} creature
   * @returns {string | undefined}
   */
  getEntityListBadge(creature) {
    if (!creature || typeof creature !== 'object') {
      return undefined;
    }

    return formatCreatureBadge(creature.system);
  }
}
