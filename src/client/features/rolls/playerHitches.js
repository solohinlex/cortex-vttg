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
  describeHitchUndo,
  isActorOwnedByUser,
  parseHitchPayload,
  patchHitchBlocks,
  patchHitchContent,
  removeDoomD6,
  resolveHitchUndoAmounts,
  resolveMessageAuthorId,
} from './hitchPayload.js';

export {
  PLAYER_HITCHES_KIND,
  PLAYER_HITCHES_UNDONE_KIND,
  describeHitchUndo,
  isActorOwnedByUser,
  parseHitchPayload,
  patchHitchBlocks,
  patchHitchContent,
  removeDoomD6,
  resolveHitchUndoAmounts,
  resolveMessageAuthorId,
} from './hitchPayload.js';

/** Защита от повторного списания, если откат уже начал менять мир. */
const startedUndoActions = new Set();

function cleanForWrite(actor) {
  const copy = JSON.parse(JSON.stringify(actor ?? {}));

  delete copy.ownerId;
  delete copy.ownerIds;

  return copy;
}

function findActor(worldStore, actorId) {
  const id = typeof actorId === 'string' ? actorId.trim() : '';

  if (!id) {
    return null;
  }

  return (worldStore.currentWorld?.actors ?? []).find((entry) => entry.id === id) ?? null;
}

function currentUserId(worldStore) {
  const id = worldStore.currentUser?.id ?? worldStore.connectionState?.loggedAsUserId;

  return typeof id === 'string' ? id : '';
}

/**
 * Представление GM-кнопки под карточкой броска игрока: имя персонажа и
 * сколько ОС/d6 реально спишется (не доверяем payload на слово).
 * @param {{ api: any, followUp: any }} input
 */
export function describeHitchUndoAction({ api, followUp }) {
  const payload = parseHitchPayload(followUp?.payload);

  if (!payload || payload.undone || !(Number(payload.hitches) > 0)) {
    return { hidden: true };
  }

  let actorName = '';
  let availablePlotPoints;
  let availableDoomD6;

  try {
    const worldStore = useWorldStore(api.pinia);
    const actor = findActor(worldStore, payload.actorId);

    if (actor) {
      actorName = typeof actor.name === 'string' ? actor.name : '';
      availablePlotPoints = Math.max(0, Math.trunc(Number(actor.system?.plotPoints) || 0));
    }
  } catch {
    // Магазин ещё не готов — покажем кнопку без деталей.
  }

  try {
    const recordsStore = useSystemRecordsStore(api.pinia);
    const dice = normalizeDoomPool(
      recordsStore.getRecord(DOOM_POOL_SCOPE, DOOM_POOL_OWNER_ID),
      [],
    );

    availableDoomD6 = dice.filter((die) => die === 'd6').length;
  } catch {
    // Без записи Doom Pool не уточняем количество кубиков.
  }

  const described = describeHitchUndo({
    actorName,
    payload,
    availablePlotPoints,
    availableDoomD6,
  });

  return { label: described.label, tooltip: described.tooltip };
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

  if (!(Number(payload.hitches) > 0)) {
    return;
  }

  const worldStore = useWorldStore(api.pinia);

  if (!worldStore.isGM) {
    return;
  }

  const actor = findActor(worldStore, payload.actorId);

  if (!actor) {
    throw new Error('Персонаж броска не найден');
  }

  const authorId = resolveMessageAuthorId(message);

  if (!authorId) {
    throw new Error('Не удалось определить автора сообщения');
  }

  const currentId = currentUserId(worldStore);
  const authorIsCurrentGm = Boolean(worldStore.isGM && currentId && authorId === currentId);

  if (!authorIsCurrentGm && !isActorOwnedByUser(actor, authorId)) {
    throw new Error('Персонаж не принадлежит автору броска');
  }

  const guardKey = `${message.id ?? ''}:${followUp.id ?? ''}`;

  if (startedUndoActions.has(guardKey)) {
    return;
  }

  const recordsStore = useSystemRecordsStore(api.pinia);
  const currentRecord = recordsStore.getRecord(DOOM_POOL_SCOPE, DOOM_POOL_OWNER_ID);
  const existing = currentRecord && typeof currentRecord === 'object' ? currentRecord : {};
  const dice = normalizeDoomPool(currentRecord, []);
  const plan = resolveHitchUndoAmounts(payload, {
    availablePlotPoints: Math.max(0, Math.trunc(Number(actor.system?.plotPoints) || 0)),
    availableDoomD6: dice.filter((die) => die === 'd6').length,
  });

  if (!plan.canApply) {
    if (plan.checkFailed) {
      throw new Error('Не удалось проверить остаток ОС и Doom Pool');
    }

    const missing = [];

    if (plan.shortPlotPoints > 0) {
      missing.push(`${plan.shortPlotPoints} ОС`);
    }

    if (plan.shortDoomD6 > 0) {
      missing.push(`${plan.shortDoomD6} d6 Doom Pool`);
    }

    throw new Error(`Недостаточно ресурсов для отмены хитчей: не хватает ${missing.join(' и ')}`);
  }

  const { hitches, ppSubtract, doomRemove } = plan;
  const socket = getActiveSocket();

  startedUndoActions.add(guardKey);

  let mutated = false;

  try {
    if (ppSubtract > 0) {
      if (!socket) {
        throw new Error('Нет соединения с миром');
      }

      const base = cleanForWrite(actor);
      const currentPlotPoints = Math.max(0, Number(base.system?.plotPoints) || 0);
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

        mutated = true;
      }
    }

    if (doomRemove > 0) {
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

        mutated = true;
      }
    }
  } catch (error) {
    if (!mutated) {
      startedUndoActions.delete(guardKey);
    }

    throw error;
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
