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
