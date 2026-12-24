/**
 * Чистые хелперы для GM-действия «Не учитывать хитчи»: разбор payload,
 * удаление d6 из Doom Pool и правка блоков/текста карточки чата.
 * Без импортов хоста — используются и в `playerHitches.js`, и в тестах.
 */
import { SYSTEM_ID } from '../../consts.js';

export const PLAYER_HITCHES_KIND = `${SYSTEM_ID}:player-hitches`;
export const PLAYER_HITCHES_UNDONE_KIND = `${SYSTEM_ID}:player-hitches-undone`;

/**
 * @param {unknown} raw
 * @returns {Record<string, any> | null}
 */
export function parseHitchPayload(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw;
  }

  if (typeof raw !== 'string' || !raw.trim()) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw);

    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Автор сообщения чата. Сервер штампует его сам, клиенту он не подконтролен.
 * @param {unknown} message
 * @returns {string}
 */
export function resolveMessageAuthorId(message) {
  if (!message || typeof message !== 'object') {
    return '';
  }

  for (const candidate of [message.authorId, message.authorUserId, message.author?.id]) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }

  return '';
}

/**
 * Управляет ли пользователь актёром: по `ownerIds`, без списка — по `ownerId`.
 * @param {unknown} actor
 * @param {unknown} userId
 * @returns {boolean}
 */
export function isActorOwnedByUser(actor, userId) {
  if (!actor || typeof actor !== 'object' || typeof userId !== 'string' || !userId) {
    return false;
  }

  if (Array.isArray(actor.ownerIds)) {
    return actor.ownerIds.includes(userId);
  }

  return actor.ownerId === userId;
}

/**
 * Сколько ОС и d6 требуется списать откатом и хватает ли на это остатка.
 * Требуемые суммы ограничены числом хитчей (защита от подмены payload), но по
 * остатку не обрезаются: если ресурсов не хватает хотя бы на одно из списаний,
 * откат не должен менять ничего (`canApply: false`).
 * @param {Record<string, any> | null} payload
 * @param {{ availablePlotPoints?: number, availableDoomD6?: number }} [limits]
 * @returns {{
 *   hitches: number,
 *   ppSubtract: number,
 *   doomRemove: number,
 *   availablePlotPoints: number | null,
 *   availableDoomD6: number | null,
 *   shortPlotPoints: number,
 *   shortDoomD6: number,
 *   checkFailed: boolean,
 *   canApply: boolean,
 * }}
 */
export function resolveHitchUndoAmounts(payload, limits = {}) {
  const hitches = Math.max(0, Math.trunc(Number(payload?.hitches) || 0));
  const required = (value) => Math.min(hitches, Math.max(0, Math.trunc(Number(value) || 0)));
  const available = (value) => {
    if (value === undefined || value === null || value === '') {
      return null;
    }

    const count = Number(value);

    return Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : null;
  };
  const ppSubtract = required(payload?.ppSubtract);
  const doomRemove = required(payload?.doomRemove);
  const availablePlotPoints = available(limits.availablePlotPoints);
  const availableDoomD6 = available(limits.availableDoomD6);
  const ppOk = ppSubtract === 0
    || (availablePlotPoints !== null && availablePlotPoints >= ppSubtract);
  const doomOk = doomRemove === 0
    || (availableDoomD6 !== null && availableDoomD6 >= doomRemove);
  const shortPlotPoints = ppOk
    ? 0
    : (availablePlotPoints === null ? ppSubtract : ppSubtract - availablePlotPoints);
  const shortDoomD6 = doomOk
    ? 0
    : (availableDoomD6 === null ? doomRemove : doomRemove - availableDoomD6);
  const checkFailed = (ppSubtract > 0 && availablePlotPoints === null)
    || (doomRemove > 0 && availableDoomD6 === null);

  return {
    hitches,
    ppSubtract,
    doomRemove,
    availablePlotPoints,
    availableDoomD6,
    shortPlotPoints,
    shortDoomD6,
    checkFailed,
    canApply: ppOk && doomOk,
  };
}

/**
 * Подпись и подсказка GM-кнопки с именем персонажа и суммой списания.
 * При нехватке ресурсов ничего не спишется — мастер поправит вручную.
 * @param {{ actorName?: string, payload: Record<string, any> | null,
 *   availablePlotPoints?: number, availableDoomD6?: number }} input
 * @returns {{
 *   hitches: number, ppSubtract: number, doomRemove: number,
 *   canApply: boolean, label: string, tooltip: string,
 * }}
 */
export function describeHitchUndo({ actorName, payload, availablePlotPoints, availableDoomD6 }) {
  const amounts = resolveHitchUndoAmounts(payload, { availablePlotPoints, availableDoomD6 });
  const name = typeof actorName === 'string' && actorName.trim()
    ? actorName.trim()
    : 'Неизвестный персонаж';
  const label = `Не учитывать хитчи (${amounts.hitches}) — ${name}`;

  if (!amounts.canApply) {
    if (amounts.checkFailed) {
      return {
        ...amounts,
        label,
        tooltip: `Персонаж: ${name}. Не удалось проверить остаток ресурсов — ничего не спишется.`,
      };
    }

    const missing = [];

    if (amounts.shortPlotPoints > 0) {
      missing.push(`${amounts.shortPlotPoints} ОС`);
    }

    if (amounts.shortDoomD6 > 0) {
      missing.push(`${amounts.shortDoomD6} d6 Doom Pool`);
    }

    return {
      ...amounts,
      label,
      tooltip: `Персонаж: ${name}. Нельзя отменить: не хватает ${missing.join(' и ')}. Ничего не спишется — поправьте вручную.`,
    };
  }

  const changes = [];

  if (amounts.ppSubtract > 0) {
    changes.push(`−${amounts.ppSubtract} ОС`);
  }

  if (amounts.doomRemove > 0) {
    changes.push(`−${amounts.doomRemove} d6 из Doom Pool`);
  }

  return {
    ...amounts,
    label,
    tooltip: `Персонаж: ${name}. Спишется: ${changes.length > 0 ? changes.join(', ') : 'изменений нет'}`,
  };
}

/**
 * Убирает до `amount` кубиков d6 из Doom Pool (добавленные сервером в конец).
 * @param {string[]} dice
 * @param {number} amount
 * @returns {string[]}
 */
export function removeDoomD6(dice, amount) {
  const result = [...(dice ?? [])];
  let remaining = Math.max(0, Math.trunc(Number(amount) || 0));

  for (let index = result.length - 1; index >= 0 && remaining > 0; index -= 1) {
    if (result[index] === 'd6') {
      result.splice(index, 1);
      remaining -= 1;
    }
  }

  return result;
}

/**
 * Обновляет блоки карточки броска после отмены хитчей мастером.
 * @param {unknown} blocks
 * @param {{ hitches: number, spent: number, hinder: number }} payload
 * @returns {any[]}
 */
export function patchHitchBlocks(blocks, payload) {
  const cloned = JSON.parse(JSON.stringify(Array.isArray(blocks) ? blocks : []));

  for (const block of cloned) {
    if (!block || typeof block !== 'object' || !Array.isArray(block.rows)) {
      continue;
    }

    for (const row of block.rows) {
      if (!row || typeof row !== 'object') {
        continue;
      }

      if (row.name === 'Хитчи') {
        row.value = '0';
        row.detail = `не использованы мастером (было ${payload.hitches})`;
        row.accent = 'neutral';
      } else if (row.name === 'Очки сюжета') {
        const spent = Math.max(0, Math.trunc(Number(payload.spent) || 0));
        const hinder = Math.max(0, Math.trunc(Number(payload.hinder) || 0));
        const delta = hinder - spent;

        row.value = `${delta >= 0 ? '+' : ''}${delta}`;
        row.detail = `потрачено ${spent}, получено ${hinder} (хитчи 0, помехи ${hinder}; хитчи отменены мастером)`;
        row.accent = delta < 0 ? 'warning' : 'success';
      }
    }

    if (block.badge && block.badge.accent === 'warning') {
      block.badge.accent = 'success';
    }
  }

  return cloned;
}

/**
 * @param {string} content
 * @param {{ hitches: number }} payload
 * @returns {string}
 */
export function patchHitchContent(content, payload) {
  if (typeof content !== 'string') {
    return content;
  }

  return content.replace(
    / · хитчи: \d+ \([^)]*\)/,
    ` · хитчи: 0 (не использованы; было ${payload.hitches})`,
  );
}
