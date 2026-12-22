/**
 * Чистые хелперы для карточки броска в чате.
 *
 * Сразу после броска кубиков в чат отправляется сырая карточка со всеми
 * выпавшими значениями, а при подтверждении раскладки это же сообщение
 * обновляется итоговой карточкой. Так бросок нельзя «отменить» закрытием окна.
 */

/**
 * Обновляет существующее сообщение чата, а если это не удалось (или id ещё
 * нет) — отправляет карточку новым сообщением. Нужно, чтобы подтверждение
 * раскладки не теряло уже зафиксированный бросок.
 *
 * @param {any} chat
 * @param {string | null | undefined} messageId
 * @param {{ content: string, options: Record<string, any> }} card
 * @returns {Promise<string | undefined>}
 */
export async function updateOrSendChatCard(chat, messageId, card) {
  if (!chat) {
    throw new Error('Чат недоступен');
  }

  if (messageId && typeof chat.updateMessage === 'function') {
    try {
      const outcome = chat.updateMessage(messageId, {
        content: card.content,
        blocks: card.options?.blocks ?? [],
      });

      if (outcome && typeof outcome.then === 'function') {
        await outcome;
      }

      return messageId;
    } catch (error) {
      console.warn('[cortex-prime] не удалось обновить карточку броска:', error);
    }
  }

  return chat.sendMessage(
    card.content,
    'text',
    undefined,
    undefined,
    card.options,
  );
}

/**
 * Собирает сырую карточку броска: все кубики и их значения, без выбора
 * суммы и эффекта.
 *
 * @param {{
 *   title: string,
 *   rolled: { die: string, value: number, label?: string, hitch?: boolean }[],
 *   speakerEntityId?: string | null,
 * }} input
 * @returns {{ content: string, options: Record<string, any> }}
 */
export function buildRawRollCard({ title, rolled, speakerEntityId }) {
  const safeTitle = typeof title === 'string' && title.trim() ? title.trim() : 'Бросок';
  const entries = Array.isArray(rolled) ? rolled : [];
  const rows = entries.map((entry, index) => ({
    icon: entry.hitch ? 'tabler:alert-triangle' : 'tabler:dice',
    name: entry.label?.trim() || `Кубик ${index + 1}`,
    value: `${entry.die}=${entry.value}`,
    detail: entry.hitch ? 'выпала 1' : 'результат кубика',
    accent: entry.hitch ? 'warning' : 'neutral',
  }));

  const block = {
    icon: 'tabler:dice',
    title: safeTitle,
    badge: {
      label: 'Результат не выбран',
      accent: 'neutral',
    },
    rows,
  };
  const options = {
    ...(speakerEntityId ? { speakerEntityId } : {}),
    blocks: [block],
  };

  return {
    content: `${safeTitle}: бросок (результат не выбран)`,
    options,
  };
}
