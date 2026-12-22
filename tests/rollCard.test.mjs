import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRawRollCard, updateOrSendChatCard } from '../src/client/features/rolls/rollCard.js';

test('сырая карточка броска: все кубики без итоговой суммы', () => {
  const card = buildRawRollCard({
    title: 'Ли Вэй',
    speakerEntityId: 'actor-1',
    rolled: [
      { die: 'd8', value: 5, label: 'Бдительность', hitch: false },
      { die: 'd6', value: 1, label: 'Тревога', hitch: true },
    ],
  });

  assert.equal(card.content, 'Ли Вэй: бросок (результат не выбран)');
  assert.equal(card.options.speakerEntityId, 'actor-1');
  assert.equal(card.options.blocks.length, 1);

  const block = card.options.blocks[0];

  assert.equal(block.title, 'Ли Вэй');
  assert.equal(block.badge.label, 'Результат не выбран');
  assert.deepEqual(
    block.rows.map((row) => [row.name, row.value, row.accent]),
    [
      ['Бдительность', 'd8=5', 'neutral'],
      ['Тревога', 'd6=1', 'warning'],
    ],
  );
});

test('сырая карточка броска: пустой и без названия', () => {
  const card = buildRawRollCard({ title: '  ', rolled: [] });

  assert.equal(card.content, 'Бросок: бросок (результат не выбран)');
  assert.deepEqual(card.options.blocks[0].rows, []);
  assert.equal('speakerEntityId' in card.options, false);
});

test('обновление карточки: существующее сообщение правится, новое не шлётся', async () => {
  const updates = [];
  const sends = [];
  const chat = {
    updateMessage(id, patch) {
      updates.push([id, patch]);
    },
    sendMessage(...args) {
      sends.push(args);
      return 'new-id';
    },
  };
  const card = { content: 'итог', options: { blocks: [{ title: 'A' }] } };
  const result = await updateOrSendChatCard(chat, 'msg-1', card);

  assert.equal(result, 'msg-1');
  assert.deepEqual(updates, [['msg-1', { content: 'итог', blocks: [{ title: 'A' }] }]]);
  assert.deepEqual(sends, []);
});

test('обновление карточки: при ошибке updateMessage шлётся новое сообщение', async () => {
  const sends = [];
  const chat = {
    updateMessage() {
      throw new Error('нельзя обновить');
    },
    sendMessage(...args) {
      sends.push(args);
      return 'new-id';
    },
  };
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    const card = { content: 'итог', options: { blocks: [{ title: 'A' }] } };
    const result = await updateOrSendChatCard(chat, 'msg-1', card);

    assert.equal(result, 'new-id');
    assert.equal(sends.length, 1);
    assert.equal(sends[0][0], 'итог');
    assert.deepEqual(sends[0][4], card.options);
  } finally {
    console.warn = originalWarn;
  }
});

test('обновление карточки: без id сообщение отправляется как новое', async () => {
  const sends = [];
  const chat = {
    sendMessage(...args) {
      sends.push(args);
      return 'msg-2';
    },
  };
  const card = { content: 'итог', options: { blocks: [] } };
  const result = await updateOrSendChatCard(chat, null, card);

  assert.equal(result, 'msg-2');
  assert.equal(sends.length, 1);
});
