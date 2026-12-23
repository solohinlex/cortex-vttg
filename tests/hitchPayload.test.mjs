import test from 'node:test';
import assert from 'node:assert/strict';
import {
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
} from '../src/client/features/rolls/hitchPayload.js';

test('хитчи: виды дополнений и разбор payload', () => {
  assert.equal(PLAYER_HITCHES_KIND, 'cortex-prime:player-hitches');
  assert.equal(PLAYER_HITCHES_UNDONE_KIND, 'cortex-prime:player-hitches-undone');

  assert.deepEqual(parseHitchPayload('{"hitches":2}'), { hitches: 2 });
  assert.deepEqual(parseHitchPayload({ hitches: 1 }), { hitches: 1 });
  assert.equal(parseHitchPayload(''), null);
  assert.equal(parseHitchPayload('not json'), null);
  assert.equal(parseHitchPayload('[]'), null);
  assert.equal(parseHitchPayload(null), null);
});

test('хитчи: удаление d6 из Doom Pool', () => {
  assert.deepEqual(removeDoomD6(['d8', 'd6', 'd6', 'd10'], 2), ['d8', 'd10']);
  assert.deepEqual(removeDoomD6(['d8', 'd6', 'd10'], 2), ['d8', 'd10']);
  assert.deepEqual(removeDoomD6(['d8', 'd10'], 1), ['d8', 'd10']);
  assert.deepEqual(removeDoomD6(['d6', 'd6'], 0), ['d6', 'd6']);
  assert.deepEqual(removeDoomD6([], 3), []);
});

test('хитчи: правка блоков карточки после отмены мастером', () => {
  const original = [
    {
      icon: 'tabler:dice',
      badge: { label: 'Сумма 12 · эффект d8', accent: 'warning' },
      rows: [
        { icon: 'tabler:sum', name: 'Сумма', value: '12', accent: 'success' },
        { icon: 'tabler:alert-triangle', name: 'Хитчи', value: '2', detail: 'x', accent: 'warning' },
        { icon: 'tabler:adjustments', name: 'Очки сюжета', value: '+2', detail: 'y', accent: 'success' },
      ],
    },
  ];
  const patched = patchHitchBlocks(original, {
    hitches: 2,
    spent: 1,
    hinder: 0,
  });

  assert.notEqual(patched, original);
  assert.equal(original[0].rows[1].value, '2');
  assert.equal(original[0].rows[2].value, '+2');
  assert.equal(original[0].badge.accent, 'warning');

  const hitchRow = patched[0].rows[1];
  const ppRow = patched[0].rows[2];

  assert.equal(hitchRow.value, '0');
  assert.match(hitchRow.detail, /не использованы мастером \(было 2\)/);
  assert.equal(hitchRow.accent, 'neutral');
  assert.equal(ppRow.value, '-1');
  assert.match(ppRow.detail, /потрачено 1, получено 0/);
  assert.equal(ppRow.accent, 'warning');
  assert.equal(patched[0].badge.accent, 'success');
  assert.equal(patched[0].rows[0].value, '12');

  const positive = patchHitchBlocks(
    [{ rows: [{ name: 'Очки сюжета', value: '+2', accent: 'success' }] }],
    { hitches: 2, spent: 0, hinder: 1 },
  );

  assert.equal(positive[0].rows[0].value, '+1');
  assert.equal(positive[0].rows[0].accent, 'success');
  assert.deepEqual(patchHitchBlocks(null, { hitches: 1 }), []);
});

test('хитчи: правка текста карточки после отмены мастером', () => {
  const content = 'Герой: сумма 12, эффект d8 · хитчи: 2 (+2 ОС, +2d6 в Doom Pool) · Отличия d4: +1 ОС';
  const patched = patchHitchContent(content, { hitches: 2 });

  assert.match(patched, /· хитчи: 0 \(не использованы; было 2\)/);
  assert.match(patched, /Отличия d4: \+1 ОС/);
  assert.equal(patchHitchContent(content, { hitches: 1 }).includes('хитчи: 0'), true);
  assert.equal(patchHitchContent(null, { hitches: 2 }), null);
});

test('хитчи: владение персонажем и автор сообщения', () => {
  assert.equal(isActorOwnedByUser({ ownerIds: ['u1', 'u2'] }, 'u1'), true);
  assert.equal(isActorOwnedByUser({ ownerIds: ['u1'] }, 'u2'), false);
  assert.equal(isActorOwnedByUser({ ownerId: 'u1' }, 'u1'), true);
  assert.equal(isActorOwnedByUser({ ownerIds: [], ownerId: 'u1' }, 'u1'), false);
  assert.equal(isActorOwnedByUser(null, 'u1'), false);
  assert.equal(isActorOwnedByUser({ ownerIds: ['u1'] }, ''), false);

  assert.equal(resolveMessageAuthorId({ authorId: 'u1' }), 'u1');
  assert.equal(resolveMessageAuthorId({ authorId: ' ', authorUserId: 'u2' }), 'u2');
  assert.equal(resolveMessageAuthorId({ author: { id: 'u3' } }), 'u3');
  assert.equal(resolveMessageAuthorId(null), '');
  assert.equal(resolveMessageAuthorId({}), '');
});

test('хитчи: подпись кнопки и ограничение списания по остатку', () => {
  assert.deepEqual(
    resolveHitchUndoAmounts(
      { hitches: 3, ppSubtract: 2, doomRemove: 3 },
      { availablePlotPoints: 1, availableDoomD6: 5 },
    ),
    { hitches: 3, ppSubtract: 1, doomRemove: 3 },
  );
  assert.deepEqual(
    resolveHitchUndoAmounts({ hitches: 2, ppSubtract: 5, doomRemove: 9 }),
    { hitches: 2, ppSubtract: 2, doomRemove: 2 },
  );

  const described = describeHitchUndo({
    actorName: 'Аня',
    payload: { hitches: 2, ppSubtract: 2, doomRemove: 2 },
    availablePlotPoints: 1,
    availableDoomD6: 0,
  });

  assert.equal(described.label, 'Не учитывать хитчи (2) — Аня');
  assert.equal(described.ppSubtract, 1);
  assert.equal(described.doomRemove, 0);
  assert.match(described.tooltip, /Персонаж: Аня/);
  assert.match(described.tooltip, /−1 ОС/);
  assert.doesNotMatch(described.tooltip, /Doom Pool/);

  const unknown = describeHitchUndo({
    payload: { hitches: 1, ppSubtract: 1 },
    availablePlotPoints: 0,
  });

  assert.equal(unknown.label, 'Не учитывать хитчи (1) — Неизвестный персонаж');
  assert.match(unknown.tooltip, /изменений нет/);
});
