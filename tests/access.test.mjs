import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isActorOwnedByUser,
  isWorldGm,
  resolveCurrentUserId,
} from '../src/client/utils/access.js';

test('доступ: владение сущностью по ownerIds или ownerId', () => {
  assert.equal(isActorOwnedByUser({ ownerIds: ['u1', 'u2'] }, 'u1'), true);
  assert.equal(isActorOwnedByUser({ ownerIds: ['u1'] }, 'u2'), false);
  assert.equal(isActorOwnedByUser({ ownerId: 'u1' }, 'u1'), true);
  assert.equal(isActorOwnedByUser({ ownerIds: [], ownerId: 'u1' }, 'u1'), false);
  assert.equal(isActorOwnedByUser(null, 'u1'), false);
  assert.equal(isActorOwnedByUser({ ownerIds: ['u1'] }, ''), false);
});

test('доступ: текущий пользователь и признак мастера мира', () => {
  assert.equal(
    resolveCurrentUserId({ currentUser: { id: 'u1' }, connectionState: { loggedAsUserId: 'u2' } }),
    'u1',
  );
  assert.equal(
    resolveCurrentUserId({ currentUser: null, connectionState: { loggedAsUserId: 'u2' } }),
    'u2',
  );
  assert.equal(resolveCurrentUserId(null), '');

  assert.equal(isWorldGm({ isGM: true }), true);
  assert.equal(isWorldGm({ isGM: false }), false);
  assert.equal(isWorldGm({ isGM: 'true' }), false);
  assert.equal(isWorldGm(null), false);
});
