/**
 * Действие мастера «Не учитывать хитчи» для карточки броска игрока:
 * откатывает начисленные за хитчи ОС и кубики d6 в Doom Pool, обновляет
 * карточку в чате и заменяет дополнение с кнопкой на отметку об отмене.
 */
import { emitEntityChange } from '@/core/entityUtils';
import { getActiveSocket } from '@/system-runtime/activeSocket';
import { useSystemRecordsStore } from '@/stores/systemRecordsStore';
import { useWorldStore } from '@/stores/worldStore';
import {
  DOOM_POOL_OWNER_ID,
  DOOM_POOL_SCOPE,
  normalizeDoomPool,
} from '../../../shared/index.js';
import {
  PLAYER_HITCHES_UNDONE_KIND,
  parseHitchPayload,
  patchHitchBlocks,
  patchHitchContent,
  removeDoomD6,
} from './hitchPayload.js';

export {
  PLAYER_HITCHES_KIND,
  PLAYER_HITCHES_UNDONE_KIND,
  parseHitchPayload,
  patchHitchBlocks,
  patchHitchContent,
  removeDoomD6,
} from './hitchPayload.js';

function cleanForWrite(actor) {
  const copy = JSON.parse(JSON.stringify(actor ?? {}));

  delete copy.ownerId;
  delete copy.ownerIds;

  return copy;
}

/**
 * Обработчик GM-действия под карточкой броска игрока.
 * @param {{ api: any, message: any, followUp: any }} input
 */
export async function undoPlayerHitches({ api, message, followUp }) {
  if (!api || !message || !followUp) {
    return;
  }

  const payload = parseHitchPayload(followUp.payload);

  if (!payload || payload.undone) {
    return;
  }

  const hitches = Math.max(0, Math.trunc(Number(payload.hitches) || 0));

  if (hitches < 1) {
    return;
  }

  const worldStore = useWorldStore(api.pinia);

  if (!worldStore.isGM) {
    return;
  }

  const socket = getActiveSocket();
  const ppSubtract = Math.min(hitches, Math.max(0, Math.trunc(Number(payload.ppSubtract) || 0)));
  const doomRemove = Math.min(hitches, Math.max(0, Math.trunc(Number(payload.doomRemove) || 0)));

  if (ppSubtract > 0) {
    const actorId = typeof payload.actorId === 'string' ? payload.actorId : '';
    const actor = (worldStore.currentWorld?.actors ?? []).find((entry) => entry.id === actorId);

    if (!actor) {
      throw new Error('Персонаж не найден');
    }

    if (!socket) {
      throw new Error('Нет соединения с миром');
    }

    const base = cleanForWrite(actor);
    const currentPlotPoints = Number(base.system?.plotPoints) || 0;
    const nextPlotPoints = Math.max(0, currentPlotPoints - ppSubtract);

    if (nextPlotPoints !== currentPlotPoints) {
      const nextActor = {
        ...base,
        system: {
          ...(base.system ?? {}),
          plotPoints: nextPlotPoints,
        },
      };
      const outcome = await emitEntityChange(socket, base, nextActor);

      if (!outcome?.ok) {
        throw new Error(outcome?.reason || 'Не удалось изменить Очки сюжета');
      }
    }
  }

  if (doomRemove > 0) {
    const recordsStore = useSystemRecordsStore(api.pinia);
    const currentRecord = recordsStore.getRecord(DOOM_POOL_SCOPE, DOOM_POOL_OWNER_ID);
    const existing = currentRecord && typeof currentRecord === 'object' ? currentRecord : {};
    const dice = normalizeDoomPool(currentRecord, []);
    const nextDice = removeDoomD6(dice, doomRemove);

    if (nextDice.length !== dice.length) {
      const outcome = recordsStore.setRecord(
        DOOM_POOL_SCOPE,
        DOOM_POOL_OWNER_ID,
        { ...existing, dice: nextDice },
        'all',
      );

      if (outcome && typeof outcome.then === 'function') {
        await outcome;
      }
    }
  }

  const chat = api.chat();

  if (typeof chat.updateMessage === 'function' && message.id) {
    const patch = {};

    if (Array.isArray(message.blocks) && message.blocks.length > 0) {
      patch.blocks = patchHitchBlocks(message.blocks, {
        hitches,
        spent: payload.spent,
        hinder: payload.hinder,
      });
    }

    if (typeof message.content === 'string' && message.content) {
      patch.content = patchHitchContent(message.content, { hitches });
    }

    if (Object.keys(patch).length > 0) {
      chat.updateMessage(message.id, patch);
    }
  }

  if (typeof chat.replaceFollowUp === 'function' && message.id && followUp.id) {
    chat.replaceFollowUp(message.id, followUp.id, {
      type: 'text',
      content: `Хитчи не использованы мастером: ${hitches}`,
      tone: null,
      kind: PLAYER_HITCHES_UNDONE_KIND,
      payload: JSON.stringify({ ...payload, undone: true }),
    });
  }
}
