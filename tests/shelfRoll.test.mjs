import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveShelfRollTarget,
  SHELF_ROLL_REASON_MULTIPLE,
  SHELF_ROLL_REASON_NONE,
  SHELF_ROLL_REASON_UNAVAILABLE,
} from '../src/client/features/rolls/shelfRoll.js';

const tokens = [
  { id: 't-hero', actorId: 'a-hero' },
  { id: 't-ally', actorId: 'a-ally' },
  { id: 't-other', actorId: 'a-other' },
  { id: 't-creature', actorId: 'c-beast' },
  { id: 't-orphan', actorId: 'missing-entity' },
];
const actors = [
  { id: 'a-hero', name: 'Герой', ownerIds: ['u1'] },
  { id: 'a-ally', name: 'Союзник', ownerId: 'u1' },
  { id: 'a-other', name: 'Чужой', ownerIds: ['u2'] },
];
const creatures = [
  { id: 'c-beast', name: 'Зверь', ownerIds: ['u1'] },
  { id: 'c-wild', name: 'Дикий зверь' },
];

test('полка: 0 выбранных — отказ', () => {
  const result = resolveShelfRollTarget({
    tokenIds: [],
    tokens,
    actors,
    creatures,
    isGM: false,
    userId: 'u1',
  });

  assert.equal(result.entity, null);
  assert.equal(result.reason, SHELF_ROLL_REASON_NONE);
});

test('полка: один свой персонаж — можно бросать', () => {
  const result = resolveShelfRollTarget({
    tokenIds: ['t-hero'],
    tokens,
    actors,
    creatures,
    isGM: false,
    userId: 'u1',
  });

  assert.equal(result.entity?.id, 'a-hero');
  assert.equal(result.kind, 'actor');
  assert.equal(result.reason, '');
});

test('полка: чужой персонаж игроку недоступен, мастеру доступен', () => {
  const player = resolveShelfRollTarget({
    tokenIds: ['t-other'],
    tokens,
    actors,
    creatures,
    isGM: false,
    userId: 'u1',
  });

  assert.equal(player.entity, null);
  assert.equal(player.reason, SHELF_ROLL_REASON_UNAVAILABLE);

  const gm = resolveShelfRollTarget({
    tokenIds: ['t-other'],
    tokens,
    actors,
    creatures,
    isGM: true,
    userId: 'gm',
  });

  assert.equal(gm.entity?.id, 'a-other');
  assert.equal(gm.kind, 'actor');
});

test('полка: свой и чужой выбраны — бросается единственный доступный', () => {
  const result = resolveShelfRollTarget({
    tokenIds: ['t-hero', 't-other'],
    tokens,
    actors,
    creatures,
    isGM: false,
    userId: 'u1',
  });

  assert.equal(result.entity?.id, 'a-hero');
  assert.equal(result.kind, 'actor');
});

test('полка: несколько доступных — не бросаем', () => {
  const player = resolveShelfRollTarget({
    tokenIds: ['t-hero', 't-ally'],
    tokens,
    actors,
    creatures,
    isGM: false,
    userId: 'u1',
  });

  assert.equal(player.entity, null);
  assert.equal(player.reason, SHELF_ROLL_REASON_MULTIPLE);

  const gm = resolveShelfRollTarget({
    tokenIds: ['t-hero', 't-ally'],
    tokens,
    actors,
    creatures,
    isGM: true,
    userId: 'gm',
  });

  assert.equal(gm.entity, null);
  assert.equal(gm.reason, SHELF_ROLL_REASON_MULTIPLE);
});

test('полка: существо подчиняется тем же правилам доступа', () => {
  const owned = resolveShelfRollTarget({
    tokenIds: ['t-creature'],
    tokens,
    actors,
    creatures,
    isGM: false,
    userId: 'u1',
  });

  assert.equal(owned.entity?.id, 'c-beast');
  assert.equal(owned.kind, 'creature');

  const gm = resolveShelfRollTarget({
    tokenIds: ['t-orphan'],
    tokens,
    actors,
    creatures: [...creatures, { id: 'c-wild', name: 'Дикий зверь' }],
    isGM: true,
    userId: 'gm',
  });

  assert.equal(gm.entity, null);
  assert.equal(gm.reason, SHELF_ROLL_REASON_UNAVAILABLE);
});

test('полка: без пользователя и без прав мастера — отказ (fail-closed)', () => {
  const result = resolveShelfRollTarget({
    tokenIds: ['t-hero'],
    tokens,
    actors,
    creatures,
    isGM: false,
    userId: '',
  });

  assert.equal(result.entity, null);
  assert.equal(result.reason, SHELF_ROLL_REASON_UNAVAILABLE);
});

test('полка: битые и дублирующиеся фишки не ломают выбор', () => {
  const duplicate = resolveShelfRollTarget({
    tokenIds: ['t-hero', 't-hero', 42, '', null],
    tokens,
    actors,
    creatures,
    isGM: false,
    userId: 'u1',
  });

  assert.equal(duplicate.entity?.id, 'a-hero');

  const missing = resolveShelfRollTarget({
    tokenIds: ['t-orphan', 'unknown-token'],
    tokens,
    actors,
    creatures,
    isGM: false,
    userId: 'u1',
  });

  assert.equal(missing.entity, null);
  assert.equal(missing.reason, SHELF_ROLL_REASON_UNAVAILABLE);
});
