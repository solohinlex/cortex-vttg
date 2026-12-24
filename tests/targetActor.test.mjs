import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveTargetActor } from '../src/client/features/rolls/targetActor.js';

const actors = [
  { id: 'a1', name: 'Первый' },
  { id: 'a2', name: 'Второй' },
];

test('цель: находит актёра по выбранной цели', () => {
  const target = resolveTargetActor({ targetActorId: 'a2', actors, excludeActorId: 'a1' });

  assert.equal(target?.id, 'a2');
});

test('цель: свой персонаж целью состояний не считается', () => {
  assert.equal(resolveTargetActor({ targetActorId: 'a1', actors, excludeActorId: 'a1' }), null);
  assert.equal(resolveTargetActor({ targetActorId: 'a1', actors }), actors[0]);
});

test('цель: пустая или неизвестная цель даёт null', () => {
  assert.equal(resolveTargetActor({ targetActorId: '', actors }), null);
  assert.equal(resolveTargetActor({ targetActorId: null, actors }), null);
  assert.equal(resolveTargetActor({ targetActorId: 'missing', actors }), null);
  assert.equal(resolveTargetActor({ targetActorId: 'a1', actors: null }), null);
});
