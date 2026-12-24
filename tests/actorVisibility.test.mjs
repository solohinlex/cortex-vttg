import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTOR_VIEW_FULL,
  ACTOR_VIEW_PUBLIC,
  ACTOR_VIEW_STATES,
  buildActorStatesTooltip,
  canOpenActorSheetFromToken,
  collectPublicTraitSets,
  describeActorState,
  filterFilledActorStates,
  isActorStateFilled,
  resolveActorViewMode,
  summarizeActorStates,
} from '../src/client/features/actor-visibility/actorVisibility.js';

test('видимость листа: мастер и владелец видят полный лист', () => {
  const privateActor = { id: 'a1', ownerIds: ['u1'], isPublic: false };

  assert.equal(resolveActorViewMode(privateActor, { isGM: true, userId: 'gm' }), ACTOR_VIEW_FULL);
  assert.equal(resolveActorViewMode(privateActor, { isGM: false, userId: 'u1' }), ACTOR_VIEW_FULL);
  assert.equal(
    resolveActorViewMode({ id: 'a2', ownerId: 'u1', isPublic: false }, { userId: 'u1' }),
    ACTOR_VIEW_FULL,
  );
  assert.equal(
    resolveActorViewMode({ id: 'a3', ownerIds: ['u2', 'u3'] }, { userId: 'u2' }),
    ACTOR_VIEW_FULL,
  );
});

test('видимость листа: чужой видит трейты только у публичного актёра', () => {
  assert.equal(
    resolveActorViewMode({ ownerIds: ['u1'], isPublic: true }, { userId: 'u2' }),
    ACTOR_VIEW_PUBLIC,
  );
  assert.equal(
    resolveActorViewMode({ ownerIds: ['u1'], isPublic: false }, { userId: 'u2' }),
    ACTOR_VIEW_STATES,
  );
  assert.equal(
    resolveActorViewMode({ ownerIds: ['u1'] }, { userId: 'u2' }),
    ACTOR_VIEW_STATES,
  );
  assert.equal(
    resolveActorViewMode({ ownerIds: ['u1'], isPublic: 'true' }, { userId: 'u2' }),
    ACTOR_VIEW_STATES,
  );
  assert.equal(
    resolveActorViewMode({ ownerIds: [], ownerId: 'u1', isPublic: true }, { userId: 'u1' }),
    ACTOR_VIEW_PUBLIC,
  );
  assert.equal(resolveActorViewMode(null, { userId: 'u2' }), ACTOR_VIEW_STATES);
});

test('публичные трейты: пустые Отличия и трейты не попадают в просмотр', () => {
  const sets = collectPublicTraitSets({
    preset: 'custom',
    distinctions: [
      { id: 'distinction-1', label: 'Смекалка' },
      { id: 'distinction-2', label: '  ' },
      {},
    ],
    customSets: [
      {
        id: 'skills',
        label: 'Навыки',
        traits: [
          { id: 't1', label: 'Стрельба', die: 'd8' },
          { id: 't2', label: ' ', die: 'd6' },
        ],
      },
      { id: 'empty', label: 'Пустой', traits: [] },
    ],
  });

  assert.deepEqual(sets.map((set) => set.id), ['distinctions', 'skills']);
  assert.deepEqual(sets[0].traits.map((trait) => trait.label), ['Смекалка']);
  assert.equal(sets[0].traits[0].die, 'd8');
  assert.deepEqual(
    sets[1].traits.map((trait) => [trait.label, trait.die]),
    [['Стрельба', 'd8']],
  );

  assert.deepEqual(collectPublicTraitSets({ preset: 'custom', distinctions: [] }), []);
});

test('состояния: подпись, подсказка и компактный список для фишки', () => {
  assert.equal(describeActorState({ label: ' Ранен ', die: 'd8' }), 'Ранен d8');
  assert.equal(describeActorState({ label: 'Испуг', die: null }), 'Испуг');
  assert.equal(describeActorState({ label: '  ' }), '');

  const states = [
    { id: 's1', label: 'Ранен', die: 'd8', permanent: true, note: 'Лечение' },
    { id: 's2', label: 'Испуг', die: null, permanent: false, note: '' },
    { id: 's3', label: 'Оглушён', die: 'd6', permanent: false, note: 'Конец сцены' },
    { id: 's4', label: 'Связан', die: 'd8', permanent: false, note: '' },
  ];

  assert.equal(
    buildActorStatesTooltip(states),
    'Ранен d8 — стойкая; Лечение\nИспуг\nОглушён d6 — Конец сцены\nСвязан d8',
  );

  const compact = summarizeActorStates(states, 3);

  assert.equal(compact.total, 4);
  assert.equal(compact.hiddenCount, 1);
  assert.deepEqual(compact.visible.map((state) => state.id), ['s1', 's2', 's3']);
  assert.deepEqual(summarizeActorStates([{ label: ' ' }, null], 2), {
    visible: [],
    hiddenCount: 0,
    total: 0,
  });
});
test('пустые состояния пресета мира не выводятся на фишках и в публичном листе', () => {
  const empty = { id: 'muddy-qi', label: 'Мутная ци', die: null, permanent: false, note: '' };

  assert.equal(isActorStateFilled(empty), false);
  assert.equal(isActorStateFilled({ label: ' ', die: 'd8' }), false);
  assert.equal(isActorStateFilled({ label: 'Мутная ци', die: 'd6', permanent: false, note: '' }), true);
  assert.equal(isActorStateFilled({ label: 'Мутная ци', die: null, permanent: true, note: '' }), true);
  assert.equal(isActorStateFilled({ label: 'Мутная ци', die: null, permanent: false, note: 'до конца сцены' }), true);
  assert.equal(isActorStateFilled(null), false);

  assert.deepEqual(
    filterFilledActorStates([
      empty,
      { id: 'body', label: 'Телесная порча', die: 'd8', permanent: false, note: '' },
      { id: 'mind', label: 'Ментальная порча', die: null, permanent: false, note: '' },
      null,
    ]).map((state) => state.id),
    ['body'],
  );
  assert.deepEqual(filterFilledActorStates(null), []);
});
test('кнопка листа на токене: только публичный чужой актёр', () => {
  const actor = { id: 'a1', entityType: 'actor', isPublic: true };
  const privateActor = { id: 'a2', entityType: 'actor', isPublic: false };
  const creature = { id: 'c1', entityType: 'creature' };

  assert.equal(canOpenActorSheetFromToken({ entity: actor, isGM: false, canControl: false }), true);
  assert.equal(canOpenActorSheetFromToken({ entity: privateActor, isGM: false, canControl: false }), false);
  assert.equal(canOpenActorSheetFromToken({ entity: actor, isGM: false, canControl: true }), false);
  assert.equal(canOpenActorSheetFromToken({ entity: actor, isGM: true, canControl: false }), false);
  assert.equal(canOpenActorSheetFromToken({ entity: creature, isGM: false, canControl: false }), false);
  assert.equal(canOpenActorSheetFromToken({ entity: null, isGM: false, canControl: false }), false);
});
