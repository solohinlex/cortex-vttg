<script setup>
/**
 * Роллер пула Cortex Prime.
 *
 * Собирает пул из трейт-сетов актёра и ручных дополнений, бросает через
 * diceRollerStore VTTG (parseAndRoll + 3D-анимация), даёт выбрать 2 кубика в
 * сумму и 1 в эффект (с учётом хитчей), применяет изменение ОС и отправляет
 * карточку в чат.
 */
import { computed, reactive, ref, watch } from 'vue';
import { HIDDEN_ENTITY_NAME, isEntityNameHidden } from '@vtt/shared';
import { emitEntityChange } from '@/core/entityUtils';
import { Z_INDEX } from '@/shared_ui/consts';
import { useDiceRollerStore } from '@/stores/diceRollerStore';
import { useSystemRecordsStore } from '@/stores/systemRecordsStore';
import { useSystemSettingsStore } from '@/stores/systemSettingsStore';
import { useTargetStore } from '@/stores/targetStore';
import { useWorldCountersStore } from '@/stores/worldCountersStore';
import { useWorldStore } from '@/stores/worldStore';
import { getActiveSocket } from '@/system-runtime/activeSocket';
import {
  DEFAULT_DOOM_POOL,
  DIE_STEPS,
  DOOM_POOL_OWNER_ID,
  DOOM_POOL_SCOPE,
  DOOM_POOL_SETTING_KEY,
  SCENE_TRAITS_OWNER_ID,
  addHitchesToDoomPool,
  buildCreatureTraitSets,
  buildPoolDice,
  buildPoolFormula,
  buildSceneRecordScope,
  buildSceneTraitPoolEntries,
  collectActorStates,
  collectTraitSets,
  computePlotPointChange,
  distributeRolledDice,
  formatDoomPool,
  normalizeDoomPool,
  normalizeSceneTraits,
  poolPlotPointCost,
} from '../../rules.js';
import { useRollSelection } from './composables/useRollSelection.js';
import { SYSTEM_ID } from './consts.js';
import { getSystemApi } from './systemApi.js';
import ManualDiceEditor from './components/ManualDiceEditor.vue';
import { PLAYER_HITCHES_KIND } from './features/rolls/hitchPayload.js';
import { buildRawRollCard, updateOrSendChatCard } from './features/rolls/rollCard.js';
import { resolveTargetActor } from './features/rolls/targetActor.js';
import { readStoredWorldPreset } from './features/world/worldPresetRecord.js';

const props = defineProps({
  open: Boolean,
  actor: { type: Object, default: null },
  creature: { type: Object, default: null },
  socket: { type: Object, default: null },
  modalId: String,
  zIndex: Number,
  savedPosition: Object,
  savedSize: Object,
  minimized: Boolean,
  allowMultiple: Boolean,
  positionOffset: Number,
});

const emit = defineEmits(['update:open', 'rolled', 'bring-to-front', 'update:minimized']);

const diceRollerStore = useDiceRollerStore();
const settingsStore = useSystemSettingsStore();
const recordsStore = useSystemRecordsStore();
const countersStore = useWorldCountersStore();
const worldStore = useWorldStore();
const targetStore = useTargetStore();

const GM_POINTS_COUNTER_ID = `${SYSTEM_ID}:gmPlotPoints`;
const SELF_STATES_SET_ID = 'states:self';
const TARGET_STATES_SET_ID = 'states:target';
const clone = (value) => JSON.parse(JSON.stringify(value ?? null));
const doomPoolEnabled = computed(() => settingsStore.getValue(DOOM_POOL_SETTING_KEY) === true);
const sourceEntity = () => props.creature ?? props.actor ?? null;
const sourceEntityId = () => sourceEntity()?.id ?? '';
const resolveSocket = () => props.socket ?? getActiveSocket?.() ?? null;

const phase = ref('build');
const rolling = ref(false);
const done = ref(false);
const error = ref('');
const status = ref('');
const selectedBySet = ref({});
const selectedSceneTraits = ref([]);
const hinderedTraits = ref([]);
const doomSpendIndexes = ref([]);
const manual = reactive({
  assets: [],
  paidExtras: [],
  helps: [],
  complications: [],
});
const snapshot = ref(null);
const activeFormula = ref('');
const activeSpentBefore = ref(0);
const activeHinderGain = ref(0);
const activeDoomSpent = ref([]);
const activeDoomRemaining = ref([]);
const activeOpposition = ref([]);
const activeMessageId = ref(null);
const rolledDice = ref([]);
const thirdTotal = ref(false);
const thirdDoomIndex = ref(-1);
const thirdDoomDie = ref(null);
const thirdDoomRoll = ref(null);

const {
  usableCount,
  selectionResult,
  isInTotal,
  isEffectKey,
  isActiveHitch,
  totalDisabled,
  effectDisabled,
  hitchToggleDisabled,
  toggleTotal,
  toggleEffect,
  toggleHitch,
  clearSelection,
  applySuggestion,
} = useRollSelection({
  rolled: rolledDice,
  third: thirdTotal,
  locked: done,
  onChange: () => {
    error.value = '';
  },
});

function resetState() {
  phase.value = 'build';
  rolling.value = false;
  done.value = false;
  error.value = '';
  status.value = '';
  selectedBySet.value = {};
  selectedSceneTraits.value = [];
  hinderedTraits.value = [];
  doomSpendIndexes.value = [];
  manual.assets = [];
  manual.paidExtras = [];
  manual.helps = [];
  manual.complications = [];
  snapshot.value = sourceEntity() ? clone(sourceEntity()) : null;
  activeFormula.value = '';
  activeSpentBefore.value = 0;
  activeHinderGain.value = 0;
  activeDoomSpent.value = [];
  activeDoomRemaining.value = [];
  activeOpposition.value = [];
  activeMessageId.value = null;
  rolledDice.value = [];
  clearSelection();
  thirdTotal.value = false;
  thirdDoomIndex.value = -1;
  thirdDoomDie.value = null;
  thirdDoomRoll.value = null;
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      resetState();
    }
  },
  { immediate: true },
);

watch(
  sourceEntityId,
  () => {
    if (props.open) {
      resetState();
    }
  },
);

const system = computed(() => snapshot.value?.system ?? {});
const actorName = computed(() => snapshot.value?.name || 'Персонаж');
const isCreature = computed(() => Boolean(props.creature) || snapshot.value?.entityType === 'creature');
const isNpc = computed(() => Boolean(system.value.isNpc) || isCreature.value);
const npcUsesDoomPool = computed(() => isNpc.value && doomPoolEnabled.value);
const npcUsesGmPoints = computed(() => isNpc.value && !doomPoolEnabled.value);
const gmEntityGenitive = computed(() => (isCreature.value ? 'существа' : 'НПЦ'));

/** Имя для чата: скрытое имя существа (token.showName !== true) не раскрываем. */
const chatName = computed(() => {
  if (isCreature.value && snapshot.value) {
    const entity = props.creature ?? snapshot.value;
    const hiddenName = HIDDEN_ENTITY_NAME || 'Неизвестный';

    try {
      if (typeof isEntityNameHidden !== 'function' || isEntityNameHidden(entity)) {
        return hiddenName;
      }
    } catch {
      return hiddenName;
    }
  }

  return actorName.value;
});

const worldPreset = computed(() => readStoredWorldPreset(recordsStore));
const traitSets = computed(() => {
  if (isCreature.value) {
    return buildCreatureTraitSets(system.value);
  }

  return collectTraitSets(system.value, { worldPreset: worldPreset.value });
});
const distinctionSet = computed(() => traitSets.value.find((set) => set.id === 'distinctions') ?? null);

const ownStates = computed(() => {
  if (isCreature.value) {
    return [];
  }

  return collectActorStates(system.value, { worldPreset: worldPreset.value });
});
const worldActors = computed(() => worldStore.currentWorld?.actors ?? []);
const currentActorId = computed(() => snapshot.value?.id ?? props.actor?.id ?? props.creature?.id ?? null);
const targetEntityId = computed(() => {
  const id = targetStore.targetActorId;

  return typeof id === 'string' ? id : '';
});
const targetStoreName = computed(() => {
  const name = targetStore.targetName;

  return typeof name === 'string' ? name : '';
});
const targetSelf = computed(() => Boolean(
  targetEntityId.value && currentActorId.value && targetEntityId.value === currentActorId.value
));
const targetActor = computed(() => resolveTargetActor({
  targetActorId: targetEntityId.value,
  actors: worldActors.value,
  excludeActorId: currentActorId.value,
}));
const targetLabel = computed(() => targetActor.value?.name || targetStoreName.value || 'Цель');
const targetStates = computed(() => (
  targetActor.value
    ? collectActorStates(targetActor.value.system ?? {}, { worldPreset: worldPreset.value })
    : []
));
const ownStateTraits = computed(() => ownStates.value
  .filter((state) => state.die)
  .map((state) => ({ id: state.id, label: state.label, die: state.die })));
const targetStateTraits = computed(() => targetStates.value
  .filter((state) => state.die)
  .map((state) => ({ id: state.id, label: state.label, die: state.die })));
const stateTraitSets = computed(() => {
  const sets = [];

  if (ownStateTraits.value.length > 0) {
    sets.push({
      id: SELF_STATES_SET_ID,
      label: 'Свои состояния',
      kind: 'state',
      traits: ownStateTraits.value,
    });
  }

  if (targetStateTraits.value.length > 0) {
    sets.push({
      id: TARGET_STATES_SET_ID,
      label: 'Состояния цели',
      kind: 'state',
      traits: targetStateTraits.value,
    });
  }

  return sets;
});

const gmCounter = computed(() => countersStore.findCounter(SYSTEM_ID, 'gmPlotPoints'));
const gmPoints = computed(() => Number(gmCounter.value?.value) || 0);

const doomRecordValue = computed(() => recordsStore.getRecord(DOOM_POOL_SCOPE, DOOM_POOL_OWNER_ID));
const doomPoolDice = computed(() => {
  if (doomRecordValue.value === undefined) {
    return [...DEFAULT_DOOM_POOL];
  }

  return normalizeDoomPool(doomRecordValue.value, DEFAULT_DOOM_POOL);
});

const doomSpendDice = computed(() => doomSpendIndexes.value
  .map((index) => doomPoolDice.value[index])
  .filter(Boolean));

const sceneScope = computed(() => buildSceneRecordScope(worldStore.currentScene?.id ?? null));
const sceneTraits = computed(() => {
  if (!sceneScope.value) {
    return [];
  }

  return normalizeSceneTraits(
    recordsStore.getRecord(sceneScope.value, SCENE_TRAITS_OWNER_ID),
  ).traits;
});

watch(
  sceneTraits,
  (traits) => {
    const ids = new Set(traits.map((trait) => trait.id));

    selectedSceneTraits.value = selectedSceneTraits.value.filter((id) => ids.has(id));
  },
  { deep: true },
);

watch(targetEntityId, () => {
  if ((selectedBySet.value[TARGET_STATES_SET_ID] ?? []).length > 0) {
    selectedBySet.value = {
      ...selectedBySet.value,
      [TARGET_STATES_SET_ID]: [],
    };
  }
});

watch(targetStateTraits, (traits) => {
  const ids = new Set(traits.map((trait) => trait.id));
  const current = selectedBySet.value[TARGET_STATES_SET_ID] ?? [];
  const next = current.filter((id) => ids.has(id));

  if (next.length !== current.length) {
    selectedBySet.value = {
      ...selectedBySet.value,
      [TARGET_STATES_SET_ID]: next,
    };
  }
});

function isSceneTraitSelected(traitId) {
  return selectedSceneTraits.value.includes(traitId);
}

function toggleSceneTrait(traitId) {
  if (phase.value !== 'build') {
    return;
  }

  selectedSceneTraits.value = selectedSceneTraits.value.includes(traitId)
    ? selectedSceneTraits.value.filter((id) => id !== traitId)
    : [...selectedSceneTraits.value, traitId];
}

function isHindered(set, trait) {
  return hinderedTraits.value.includes(`${set.id}:${trait.id}`);
}

function traitDieForRoll(set, trait) {
  if (set.kind === 'distinctions' && isHindered(set, trait)) {
    return 'd4';
  }

  return trait.die;
}

const effectiveSets = computed(() => traitSets.value.map((set) => {
  if (set.kind !== 'distinctions') {
    return set;
  }

  return {
    ...set,
    traits: set.traits.map((trait) => ({
      ...trait,
      die: traitDieForRoll(set, trait),
    })),
  };
}));

const selectedPool = computed(() => {
  const base = buildPoolDice({
    sets: [...effectiveSets.value, ...stateTraitSets.value],
    selectedBySet: selectedBySet.value,
    assets: manual.assets,
    paidExtras: npcUsesDoomPool.value ? [] : manual.paidExtras,
    helps: manual.helps,
  });

  const sceneEntries = buildSceneTraitPoolEntries(
    { traits: sceneTraits.value },
    selectedSceneTraits.value,
  );
  const withScene = [...base, ...sceneEntries];

  if (!npcUsesDoomPool.value) {
    return withScene;
  }

  const doomEntries = doomSpendDice.value.map((die, index) => ({
    key: `doom:${index}:${die}`,
    die,
    label: `Doom Pool ${die}`,
    source: 'Doom Pool',
    kind: 'doom',
    ppCost: 0,
  }));

  return [...withScene, ...doomEntries];
});

const spentBefore = computed(() => {
  if (isNpc.value && doomPoolEnabled.value) {
    return 0;
  }

  return poolPlotPointCost(selectedPool.value);
});

const startPlotPoints = computed(() => Number(snapshot.value?.system?.plotPoints) || 0);
const availablePlotPoints = computed(() => {
  if (isNpc.value) {
    if (npcUsesGmPoints.value) {
      return gmPoints.value - spentBefore.value;
    }

    return 0;
  }

  return startPlotPoints.value - spentBefore.value;
});
const parseFormula = computed(() => buildPoolFormula(selectedPool.value));

/** Сколько кубиков Doom Pool нужно отдать за доп. трейты НПЦ. */
const doomTraitCost = computed(() => {
  if (!npcUsesDoomPool.value) {
    return 0;
  }

  return selectedPool.value
    .filter((entry) => entry.kind === 'trait' && entry.ppCost > 0)
    .reduce((sum, entry) => sum + (Number(entry.ppCost) || 0), 0);
});

/** Свободные кубики Doom Pool (не выбранные как «в пул») для оплаты доп. трейтов. */
const doomPaymentDice = computed(() => {
  if (!npcUsesDoomPool.value || doomTraitCost.value === 0) {
    return [];
  }

  const available = doomPoolDice.value
    .map((die, index) => ({ die, index }))
    .filter(({ index }) => !doomSpendIndexes.value.includes(index));

  return available.slice(0, doomTraitCost.value);
});

const doomPaymentShort = computed(() => (
  npcUsesDoomPool.value && doomPaymentDice.value.length < doomTraitCost.value
));

const canRoll = computed(() => {
  if (selectedPool.value.length === 0 || rolling.value || doomPaymentShort.value) {
    return false;
  }

  if (isNpc.value && doomPoolEnabled.value) {
    return true;
  }

  return availablePlotPoints.value >= 0;
});

/** Доступно ОС/ОС мастера для третьего кубика в сумму (до его покупки). */
const availableForThird = computed(() => (
  (isNpc.value ? gmPoints.value : startPlotPoints.value) - activeSpentBefore.value
));

const thirdDisabled = computed(() => (
  phase.value !== 'result'
  || done.value
  || usableCount.value < 3
  || availableForThird.value < 1
));

const ppPreview = computed(() => computePlotPointChange({
  spentBefore: activeSpentBefore.value,
  third: thirdTotal.value,
  hitches: selectionResult.value.hitches,
  hinder: activeHinderGain.value,
}));

const npcGmSpentTotal = computed(() => (
  activeSpentBefore.value + (thirdTotal.value ? 1 : 0)
));

const npcGmPointsAfter = computed(() => (
  gmPoints.value - npcGmSpentTotal.value + activeHinderGain.value
));

/** Итоговая сумма: выбранные кубики плюс третий кубик из Doom Pool (если брошен). */
const effectiveTotal = computed(() => (
  selectionResult.value.total + (thirdDoomRoll.value?.value ?? 0)
));

const hinderedSelectedCount = computed(() => {
  if (!distinctionSet.value) {
    return 0;
  }

  const selected = selectedBySet.value[distinctionSet.value.id] ?? [];

  return distinctionSet.value.traits.filter(
    (trait) => selected.includes(trait.id) && isHindered(distinctionSet.value, trait),
  ).length;
});

function isTraitSelected(setId, traitId) {
  return (selectedBySet.value[setId] ?? []).includes(traitId);
}

function toggleTrait(setId, traitId) {
  if (phase.value !== 'build') {
    return;
  }

  const current = selectedBySet.value[setId] ?? [];
  let next;

  if (current.includes(traitId)) {
    next = current.filter((id) => id !== traitId);
    hinderedTraits.value = hinderedTraits.value.filter((key) => key !== `${setId}:${traitId}`);
  } else {
    next = [...current, traitId];
  }

  selectedBySet.value = { ...selectedBySet.value, [setId]: next };
}

function toggleHinder(set, trait) {
  if (phase.value !== 'build' || set.kind !== 'distinctions') {
    return;
  }

  if (!isTraitSelected(set.id, trait.id)) {
    return;
  }

  const key = `${set.id}:${trait.id}`;

  hinderedTraits.value = hinderedTraits.value.includes(key)
    ? hinderedTraits.value.filter((item) => item !== key)
    : [...hinderedTraits.value, key];
}

function hinderLabel(set, trait) {
  const active = isHindered(set, trait);
  const reward = doomPoolEnabled.value ? '+d6 в Doom Pool' : '+1 ОС мастера';

  if (isNpc.value) {
    return active ? `d4 · ${reward} ✓` : `Использовать d4 (${reward})`;
  }

  return active ? 'd4 · +1 ОС ✓' : 'Использовать d4 (+1 ОС)';
}

function toggleDoomSpend(index) {
  if (phase.value !== 'build' || !npcUsesDoomPool.value) {
    return;
  }

  doomSpendIndexes.value = doomSpendIndexes.value.includes(index)
    ? doomSpendIndexes.value.filter((item) => item !== index)
    : [...doomSpendIndexes.value, index];
}

watch(doomPoolDice, (dice) => {
  doomSpendIndexes.value = doomSpendIndexes.value.filter((index) => index < dice.length);
});

function setExtraCost(setId) {
  const allSets = [...traitSets.value, ...stateTraitSets.value];
  const set = allSets.find((entry) => entry.id === setId);

  if (set?.freeTraits) {
    return 0;
  }

  return Math.max(0, (selectedBySet.value[setId]?.length ?? 0) - 1);
}

function adjustGmPoints(delta) {
  try {
    const outcome = countersStore.adjust(GM_POINTS_COUNTER_ID, delta);

    if (outcome && typeof outcome.catch === 'function') {
      outcome.catch((reason) => {
        error.value = reason instanceof Error ? reason.message : 'Не удалось изменить ОС мастера';
      });
    }
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Не удалось изменить ОС мастера';
  }
}

function toggleThird(event) {
  if (event.target.checked && thirdDisabled.value) {
    event.target.checked = false;

    return;
  }

  thirdTotal.value = event.target.checked;
  error.value = '';
  applySuggestion();
}

function selectThirdDoom(event) {
  if (phase.value !== 'result' || done.value) {
    return;
  }

  error.value = '';

  const index = Number(event.target.value);

  if (!Number.isInteger(index) || index < 0 || index >= activeDoomRemaining.value.length) {
    thirdDoomIndex.value = -1;
    thirdDoomDie.value = null;
    thirdDoomRoll.value = null;

    return;
  }

  const die = activeDoomRemaining.value[index];

  try {
    const raw = diceRollerStore.parseAndRoll(buildPoolFormula([die]));

    if (!raw) {
      throw new Error('Роллер не вернул результат броска');
    }

    const [rolled] = distributeRolledDice(
      [{ key: 'third-doom', die, label: 'Doom Pool', kind: 'doom', ppCost: 0 }],
      raw,
    );

    if (!rolled) {
      throw new Error('Роллер не вернул значение кубика Doom Pool');
    }

    thirdDoomIndex.value = index;
    thirdDoomDie.value = die;
    thirdDoomRoll.value = { die, value: rolled.value };
  } catch (reason) {
    thirdDoomIndex.value = -1;
    thirdDoomDie.value = null;
    thirdDoomRoll.value = null;
    error.value = reason instanceof Error ? reason.message : 'Не удалось бросить кубик Doom Pool';
  }
}

function buildOpposition(fromManual) {
  return (fromManual ?? []).map((row, index) => ({
    key: `complication:${row.id ?? index}`,
    label: row.label?.trim() || 'Осложнение',
    die: DIE_STEPS.includes(row.die) ? row.die : 'd6',
    source: 'Осложнение',
  }));
}

function subtractDice(pool, toRemove) {
  const result = [...(pool ?? [])];

  for (const die of toRemove ?? []) {
    const index = result.indexOf(die);

    if (index >= 0) {
      result.splice(index, 1);
    }
  }

  return result;
}

async function rollPool() {
  if (!canRoll.value) {
    return;
  }

  error.value = '';
  rolling.value = true;

  try {
    const pool = selectedPool.value.map((entry) => ({ ...entry }));
    const formula = buildPoolFormula(pool);
    const rawRollData = diceRollerStore.parseAndRoll(formula);

    if (!rawRollData) {
      throw new Error('Роллер не вернул результат броска');
    }

    activeFormula.value = formula;
    activeSpentBefore.value = spentBefore.value;
    activeHinderGain.value = hinderedSelectedCount.value;
    activeDoomSpent.value = npcUsesDoomPool.value
      ? [...doomSpendDice.value, ...doomPaymentDice.value.map(({ die }) => die)]
      : [];
    activeDoomRemaining.value = npcUsesDoomPool.value
      ? subtractDice(doomPoolDice.value, activeDoomSpent.value)
      : [];
    activeOpposition.value = buildOpposition(manual.complications);

    const rolled = distributeRolledDice(pool, rawRollData);
    const actorId = snapshot.value?.id ?? props.actor?.id ?? props.creature?.id ?? null;
    const rawCard = buildRawRollCard({
      title: chatName.value,
      rolled,
      speakerEntityId: actorId,
    });

    // Фиксируем бросок в чате сразу: закрытие окна без подтверждения не отменит его.
    const messageId = getSystemApi().chat().sendMessage(
      rawCard.content,
      'text',
      undefined,
      undefined,
      rawCard.options,
    );

    activeMessageId.value = messageId ?? null;

    if (diceRollerStore.enable3dDice && diceRollerStore.isDiceBoxReady) {
      try {
        diceRollerStore.animateRoll({
          formula,
          total: rawRollData.total,
          dice: rawRollData.dice,
          details: rawRollData.details ?? '',
          label: `${chatName.value}: бросок пула`,
        });

        await diceRollerStore.waitForNextAnimation();
      } catch (animationError) {
        console.warn('[cortex-prime] 3D-анимация броска не запустилась:', animationError);
      }
    }

    rolledDice.value = rolled;
    thirdTotal.value = false;
    thirdDoomIndex.value = -1;
    thirdDoomDie.value = null;
    thirdDoomRoll.value = null;
    clearSelection();
    applySuggestion();
    phase.value = 'result';
  } catch (rollError) {
    error.value = rollError instanceof Error ? rollError.message : 'Не удалось бросить пул';
  } finally {
    rolling.value = false;
  }
}

function cleanForWrite(actor) {
  const copy = clone(actor) ?? {};

  delete copy.ownerId;
  delete copy.ownerIds;

  return copy;
}

function buildChatMessage(result, ppChange, ppNote) {
  const actorId = snapshot.value?.id ?? props.actor?.id ?? props.creature?.id ?? null;
  const isNpcActor = isNpc.value;
  const total = effectiveTotal.value;
  const doomTotalDetail = thirdDoomRoll.value
    ? ` + ${thirdDoomRoll.value.die}=${thirdDoomRoll.value.value} (Doom Pool)`
    : '';
  const totalDiceText = `${result.totalDice.map((entry) => `${entry.die}=${entry.value}`).join(' + ') || '—'}${doomTotalDetail}`;
  const effectText = result.effectDice
    ? `${result.effectDice.die}=${result.effectDice.value}`
    : 'кубика не осталось (d4)';
  let hitchText = '';

  if (result.hitches > 0) {
    if (isNpcActor) {
      hitchText = ` · возможности: ${result.hitches}`;
    } else if (doomPoolEnabled.value) {
      hitchText = ` · хитчи: ${result.hitches} (+${result.hitches} ОС, +${result.hitches}d6 в Doom Pool)`;
    } else {
      hitchText = ` · хитчи: ${result.hitches} (+${result.hitches} ОС)`;
    }
  }

  const hinderValue = activeHinderGain.value;
  const hinderText = hinderValue > 0
    ? isNpcActor
      ? doomPoolEnabled.value
        ? ` · Отличия d4: +${hinderValue}d6 в Doom Pool`
        : ` · Отличия d4: +${hinderValue} ОС мастера`
      : ` · Отличия d4: +${hinderValue} ОС`
    : '';
  const label = `${chatName.value}: сумма ${total}, эффект ${result.effectDie}${hitchText}${hinderText}`;

  const rows = [
    {
      icon: 'tabler:sum',
      name: 'Сумма',
      value: String(total),
      detail: totalDiceText,
      accent: 'success',
    },
    {
      icon: 'tabler:star',
      name: 'Эффект-кубик',
      value: result.effectDie,
      detail: effectText,
      accent: 'primary',
    },
  ];

  if (result.hitches > 0) {
    const ignoredNote = result.ignoredHitches > 0
      ? `; не использовано: ${result.ignoredHitches}`
      : '';

    rows.push({
      icon: 'tabler:alert-triangle',
      name: isNpcActor ? 'Возможности' : 'Хитчи',
      value: String(result.hitches),
      detail: (isNpcActor
        ? `1 у ${gmEntityGenitive.value}/мастера — возможность; мастер применяет вручную`
        : doomPoolEnabled.value
          ? `+${result.hitches} ОС игроку; +${result.hitches}d6 в Doom Pool`
          : `+${result.hitches} ОС игроку`) + ignoredNote,
      accent: 'warning',
    });
  }

  if (!isNpcActor && ppChange.hinder > 0) {
    rows.push({
      icon: 'tabler:mood-sad',
      name: 'Отличия (d4)',
      value: `+${ppChange.hinder} ОС`,
      detail: 'помехи: Отличия использованы как d4',
      accent: 'primary',
    });
  }

  if (isNpcActor && activeHinderGain.value > 0) {
    rows.push({
      icon: 'tabler:mood-sad',
      name: 'Отличия (d4)',
      value: doomPoolEnabled.value
        ? `+${activeHinderGain.value}d6 в Doom Pool`
        : `+${activeHinderGain.value} ОС мастера`,
      detail: 'помехи НПЦ: Отличия использованы как d4',
      accent: 'primary',
    });
  }

  if (!isNpcActor && (ppChange.spent > 0 || ppChange.gained > 0)) {
    rows.push({
      icon: 'tabler:adjustments',
      name: 'Очки сюжета',
      value: `${ppChange.delta >= 0 ? '+' : ''}${ppChange.delta}`,
      detail: `потрачено ${ppChange.spent}, получено ${ppChange.gained} (хитчи ${ppChange.hitches}, помехи ${ppChange.hinder})${ppNote ? `; ${ppNote}` : ''}`,
      accent: ppChange.delta < 0 ? 'warning' : 'success',
    });
  }

  if (isNpcActor && npcUsesDoomPool.value) {
    const spentDice = [...activeDoomSpent.value];

    if (thirdDoomRoll.value) {
      spentDice.push(thirdDoomRoll.value.die);
    }

    if (spentDice.length > 0) {
      rows.push({
        icon: 'tabler:skull',
        name: 'Doom Pool',
        value: `−${spentDice.length}`,
        detail: `потрачено: ${spentDice.join(' + ')}`,
        accent: 'warning',
      });
    }
  }

  if (isNpcActor && npcUsesGmPoints.value) {
    const spent = activeSpentBefore.value + (thirdTotal.value ? 1 : 0);

    if (spent > 0) {
      rows.push({
        icon: 'tabler:star',
        name: 'ОС мастера',
        value: `−${spent}`,
        detail: ppNote || `потрачено ${spent}`,
        accent: 'warning',
      });
    }
  }

  for (const opposition of activeOpposition.value) {
    rows.push({
      icon: 'tabler:shield',
      name: `В оппозицию: ${opposition.label}`,
      value: opposition.die,
      detail: opposition.source,
      accent: 'neutral',
    });
  }

  const block = {
    icon: 'tabler:dice',
    title: chatName.value,
    badge: {
      label: `Сумма ${total} · эффект ${result.effectDie}`,
      accent: result.hitches > 0 ? 'warning' : isNpcActor ? 'neutral' : 'success',
    },
    rows,
  };
  const options = {
    ...(actorId ? { speakerEntityId: actorId } : {}),
    blocks: [block],
  };

  // Карточка отправляется текстом с блоками, без rollData: иначе ChatStore
  // заново прокрутит 3D-кубики по сообщению (второй раз после анимации в окне).
  return { content: label, options };
}

async function confirmRoll() {
  if (phase.value !== 'result' || done.value || rolling.value) {
    return;
  }

  const result = selectionResult.value;

  if (!result.valid) {
    error.value = result.error ?? 'Проверьте выбор кубиков';

    return;
  }

  error.value = '';
  rolling.value = true;

  try {
    const isNpcActor = isNpc.value;
    let ppChange = { spent: 0, gained: 0, delta: 0, hitches: 0, hinder: 0 };
    let ppNote = '';
    let playerPpHitchesApplied = 0;
    let playerDoomAdded = 0;

    if (!isNpcActor) {
      ppChange = computePlotPointChange({
        spentBefore: activeSpentBefore.value,
        third: thirdTotal.value,
        hitches: result.hitches,
        hinder: activeHinderGain.value,
      });
      const currentActor = props.actor ?? snapshot.value;

      if (currentActor && ppChange.delta !== 0) {
        const socket = resolveSocket();

        if (!socket) {
          throw new Error('Нет соединения с миром');
        }

        const base = cleanForWrite(currentActor);
        const currentPlotPoints = Number(base.system?.plotPoints) || 0;
        const nextActor = {
          ...base,
          system: {
            ...(base.system ?? {}),
            plotPoints: Math.max(0, currentPlotPoints + ppChange.delta),
          },
        };
        const outcome = await emitEntityChange(socket, base, nextActor);

        if (outcome?.ok) {
          ppNote = `ОС: ${currentPlotPoints} → ${nextActor.system.plotPoints}`;
          playerPpHitchesApplied = ppChange.hitches;
        } else {
          ppNote = `ОС не обновлены${outcome?.reason ? `: ${outcome.reason}` : ''}`;
        }
      } else if (ppChange.delta !== 0) {
        ppNote = 'ОС не обновлены: нет актёра';
      } else {
        playerPpHitchesApplied = ppChange.hitches;
      }
    } else if (npcUsesDoomPool.value) {
      const spentDice = [...activeDoomSpent.value];

      if (thirdDoomRoll.value) {
        spentDice.push(thirdDoomRoll.value.die);
      }

      const rewardDice = activeHinderGain.value;

      if (spentDice.length > 0 || rewardDice > 0) {
        try {
          const remaining = subtractDice(doomPoolDice.value, spentDice);
          const nextDice = addHitchesToDoomPool(remaining, rewardDice);
          const currentRecord = recordsStore.getRecord(DOOM_POOL_SCOPE, DOOM_POOL_OWNER_ID);
          const existing = currentRecord && typeof currentRecord === 'object' ? currentRecord : {};
          const outcome = recordsStore.setRecord(
            DOOM_POOL_SCOPE,
            DOOM_POOL_OWNER_ID,
            { ...existing, dice: nextDice },
            'all',
          );

          if (outcome && typeof outcome.then === 'function') {
            await outcome;
          }

          const parts = [];

          if (spentDice.length > 0) {
            parts.push(`убрано ${spentDice.length} (${spentDice.join(', ')})`);
          }

          if (rewardDice > 0) {
            parts.push(`+${rewardDice}d6 за Отличия (d4)`);
          }

          ppNote = `Doom Pool: ${parts.join('; ')}`;
        } catch (recordError) {
          ppNote = `Doom Pool не обновлён${recordError instanceof Error ? `: ${recordError.message}` : ''}`;
        }
      }
    } else if (npcUsesGmPoints.value) {
      const spent = activeSpentBefore.value + (thirdTotal.value ? 1 : 0);
      const reward = activeHinderGain.value;
      const delta = reward - spent;

      if (delta !== 0) {
        try {
          const outcome = countersStore.adjust(GM_POINTS_COUNTER_ID, delta);

          if (outcome && typeof outcome.then === 'function') {
            await outcome;
          }

          if (reward > 0 && spent > 0) {
            ppNote = `ОС мастера: −${spent}, +${reward} за Отличия (d4)`;
          } else if (spent > 0) {
            ppNote = `ОС мастера: −${spent}`;
          } else {
            ppNote = `ОС мастера: +${reward} за Отличия (d4)`;
          }
        } catch (counterError) {
          ppNote = `ОС мастера не обновлены${counterError instanceof Error ? `: ${counterError.message}` : ''}`;
        }
      }
    }

    const finalCard = buildChatMessage(result, ppChange, ppNote);
    const messageId = await updateOrSendChatCard(
      getSystemApi().chat(),
      activeMessageId.value,
      finalCard,
    );
    activeMessageId.value = messageId ?? activeMessageId.value;

    const socket = resolveSocket();

    if (!isNpcActor && doomPoolEnabled.value && result.hitches > 0 && socket) {
      playerDoomAdded = result.hitches;
      socket.emit('system:client-event', {
        type: 'doomPool.addHitches',
        amount: result.hitches,
        actorId: snapshot.value?.id ?? null,
      });
    }

    if (!isNpcActor && result.hitches > 0 && messageId) {
      try {
        const payload = {
          actorId: snapshot.value?.id ?? props.actor?.id ?? props.creature?.id ?? null,
          hitches: result.hitches,
          ppSubtract: playerPpHitchesApplied,
          doomRemove: playerDoomAdded,
          spent: ppChange.spent,
          hinder: ppChange.hinder,
        };

        getSystemApi().chat().appendToMessage?.(
          messageId,
          `Хитчи: ${result.hitches}`,
          'text',
          undefined,
          {
            kind: PLAYER_HITCHES_KIND,
            payload: JSON.stringify(payload),
          },
        );
      } catch (appendError) {
        console.warn('[cortex-prime] не удалось добавить действие отмены хитчей:', appendError);
      }
    }

    done.value = true;
    phase.value = 'done';
    status.value = ppNote || 'Результат подтверждён';
    emit('rolled', {
      total: effectiveTotal.value,
      effectDie: result.effectDie,
      hitches: result.hitches,
      plotPoints: ppChange,
    });
  } catch (confirmError) {
    error.value = confirmError instanceof Error ? confirmError.message : 'Не удалось завершить бросок';
  } finally {
    rolling.value = false;
  }
}

function close() {
  emit('update:open', false);
}
</script>

<template>
  <UDraggableModal
    :open="open"
    title="Бросок пула"
    :subtitle="`${actorName} · Cortex Prime`"
    :initial-width="780"
    initial-height="85vh"
    :z-index="zIndex ?? Z_INDEX.MODAL_ELEVATED"
    :modal-id="modalId"
    :saved-position="savedPosition"
    :saved-size="savedSize"
    :minimized="minimized"
    :blocking="true"
    @update:open="emit('update:open', $event)"
    @update:minimized="emit('update:minimized', $event)"
    @bring-to-front="emit('bring-to-front')"
  >
    <template #body>
      <div class="cortex-sheet">
        <div v-if="!snapshot" class="cortex-empty">Персонаж не выбран.</div>

        <!-- Шаг 1: сбор пула -->
        <template v-else-if="phase === 'build'">
          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Пул</h3>
              <span v-if="!isNpc" class="cortex-chip">ОС персонажа: {{ startPlotPoints }}</span>
              <span v-else-if="npcUsesDoomPool" class="cortex-chip">Doom Pool: {{ formatDoomPool(doomPoolDice) }}</span>
              <span v-else class="cortex-chip">ОС мастера: {{ gmPoints }}</span>
            </div>
            <div class="cortex-sheet__grid">
              <div class="cortex-sheet__row">
                <span class="cortex-sheet__label">Формула для роллера</span>
                <span class="cortex-sheet__value">{{ parseFormula || '—' }}</span>
              </div>
              <div class="cortex-sheet__row">
                <span class="cortex-sheet__label">Кубиков в пуле</span>
                <span class="cortex-sheet__value">{{ selectedPool.length }}</span>
              </div>
            </div>
            <div v-if="selectedPool.length > 0" class="cortex-pool-chips">
              <span v-for="entry in selectedPool" :key="entry.key" class="cortex-chip">
                {{ entry.die }} {{ entry.label }}<template v-if="entry.ppCost > 0"> · −{{ entry.ppCost }} {{ npcUsesDoomPool ? 'Doom Pool' : 'ОС' }}</template>
              </span>
            </div>
            <template v-if="!isNpc">
              <div class="cortex-section__hint">
                Потрачено ОС до броска: {{ spentBefore }} · остаток: {{ availablePlotPoints }}
              </div>
              <div v-if="availablePlotPoints < 0" class="cortex-error">
                Недостаточно ОС: нужно {{ spentBefore }}, есть {{ startPlotPoints }}.
              </div>
            </template>
            <template v-else-if="npcUsesGmPoints">
              <div class="cortex-row">
                <span class="cortex-section__hint">
                  Потрачено ОС мастера до броска: {{ spentBefore }} · остаток: {{ availablePlotPoints }}
                </span>
                <UButton variant="ghost" color="neutral" size="xs" @click.left.exact.prevent="adjustGmPoints(-1)">
                  −
                </UButton>
                <UButton variant="ghost" color="neutral" size="xs" @click.left.exact.prevent="adjustGmPoints(1)">
                  +
                </UButton>
              </div>
              <div v-if="availablePlotPoints < 0" class="cortex-error">
                Недостаточно ОС мастера: нужно {{ spentBefore }}, есть {{ gmPoints }}.
              </div>
            </template>
            <template v-else>
              <div class="cortex-section__hint">
                {{ isCreature ? 'Существо' : 'НПЦ' }} тратит кубики Doom Pool; личные ОС не используются.
              </div>
              <div v-if="doomTraitCost > 0" class="cortex-section__hint">
                Оплата доп. трейтов и состояний из Doom Pool: −{{ doomTraitCost }}
                <template v-if="!doomPaymentShort">
                  ({{ doomPaymentDice.map((item) => item.die).join(' + ') }})
                </template>
              </div>
              <div v-if="doomPaymentShort" class="cortex-error">
                Недостаточно свободных кубиков Doom Pool для доп. трейтов: нужно {{ doomTraitCost }}.
              </div>
            </template>
          </div>

          <div v-for="set in traitSets" :key="set.id" class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">{{ set.label }}</h3>
              <span v-if="setExtraCost(set.id) > 0" class="cortex-chip">
                доп. трейты: −{{ setExtraCost(set.id) }}
                {{ npcUsesDoomPool ? 'куб. Doom Pool' : (isNpc ? 'ОС мастера' : 'ОС') }}
              </span>
              <span v-else-if="set.freeTraits" class="cortex-section__hint">
                все базовые трейты бесплатны
              </span>
              <span v-else-if="npcUsesDoomPool" class="cortex-section__hint">
                один трейт бесплатно; каждый следующий — кубик Doom Pool
              </span>
              <span v-else class="cortex-section__hint">один кубик бесплатно</span>
            </div>
            <div class="cortex-trait-grid">
              <div v-for="trait in set.traits" :key="trait.id" class="cortex-trait-cell">
                <button
                  type="button"
                  class="cortex-trait-chip"
                  :class="{ 'cortex-trait-chip--selected': isTraitSelected(set.id, trait.id) }"
                  @click.left.exact.prevent="toggleTrait(set.id, trait.id)"
                >
                  <span class="cortex-die-badge">{{ traitDieForRoll(set, trait) }}</span>
                  <span>{{ trait.label }}</span>
                </button>
                <button
                  v-if="set.kind === 'distinctions' && isTraitSelected(set.id, trait.id)"
                  type="button"
                  class="cortex-role-btn"
                  :class="{ 'cortex-role-btn--active': isHindered(set, trait) }"
                  @click.left.exact.prevent="toggleHinder(set, trait)"
                >
                  {{ hinderLabel(set, trait) }}
                </button>
              </div>
            </div>
          </div>

          <div v-if="ownStates.length > 0" class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Свои состояния</h3>
              <span v-if="setExtraCost(SELF_STATES_SET_ID) > 0" class="cortex-chip">
                доп. состояния: −{{ setExtraCost(SELF_STATES_SET_ID) }}
                {{ npcUsesDoomPool ? 'куб. Doom Pool' : (isNpc ? 'ОС мастера' : 'ОС') }}
              </span>
              <span v-else class="cortex-section__hint">первое бесплатно</span>
            </div>
            <div v-if="ownStateTraits.length === 0" class="cortex-empty">
              Нет состояний с кубиком.
            </div>
            <div v-else class="cortex-trait-grid">
              <button
                v-for="state in ownStateTraits"
                :key="state.id"
                type="button"
                class="cortex-trait-chip"
                :class="{ 'cortex-trait-chip--selected': isTraitSelected(SELF_STATES_SET_ID, state.id) }"
                @click.left.exact.prevent="toggleTrait(SELF_STATES_SET_ID, state.id)"
              >
                <span class="cortex-die-badge">{{ state.die }}</span>
                <span>{{ state.label }}</span>
              </button>
            </div>
          </div>

          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Цель</h3>
              <span class="cortex-section__hint">состояния (слабости) цели помогают в пуле</span>
            </div>
            <div v-if="targetSelf" class="cortex-empty">
              Целью выбран ваш персонаж — выберите другую фишку на сцене.
            </div>
            <div v-else-if="!targetEntityId" class="cortex-empty">
              Цель не выбрана. Выберите фишку на сцене: СКМ или T по фишке, либо «Выбрать цель» в её меню.
            </div>
            <template v-else-if="targetActor">
              <div v-if="targetStateTraits.length === 0" class="cortex-empty">
                У цели нет состояний с кубиком.
              </div>
              <template v-else>
                <div class="cortex-section__head">
                  <span class="cortex-sheet__label">Состояния: {{ targetLabel }}</span>
                  <span v-if="setExtraCost(TARGET_STATES_SET_ID) > 0" class="cortex-chip">
                    доп. состояния: −{{ setExtraCost(TARGET_STATES_SET_ID) }}
                    {{ npcUsesDoomPool ? 'куб. Doom Pool' : (isNpc ? 'ОС мастера' : 'ОС') }}
                  </span>
                  <span v-else class="cortex-section__hint">первое бесплатно</span>
                </div>
                <div class="cortex-trait-grid">
                  <button
                    v-for="state in targetStateTraits"
                    :key="state.id"
                    type="button"
                    class="cortex-trait-chip"
                    :class="{ 'cortex-trait-chip--selected': isTraitSelected(TARGET_STATES_SET_ID, state.id) }"
                    @click.left.exact.prevent="toggleTrait(TARGET_STATES_SET_ID, state.id)"
                  >
                    <span class="cortex-die-badge">{{ state.die }}</span>
                    <span>{{ state.label }}</span>
                  </button>
                </div>
              </template>
            </template>
            <div v-else class="cortex-empty">
              Цель «{{ targetLabel }}»: нет состояний с кубиком.
            </div>
          </div>

          <div v-if="sceneTraits.length > 0" class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Трейты сцены</h3>
              <span class="cortex-section__hint">бесплатно, кубики идут в пул</span>
            </div>
            <div class="cortex-trait-grid">
              <button
                v-for="trait in sceneTraits"
                :key="trait.id"
                type="button"
                class="cortex-trait-chip"
                :class="{ 'cortex-trait-chip--selected': isSceneTraitSelected(trait.id) }"
                @click.left.exact.prevent="toggleSceneTrait(trait.id)"
              >
                <span class="cortex-die-badge">
                  {{ trait.count > 1 ? `${trait.count}${trait.die}` : trait.die }}
                </span>
                <span>{{ trait.label }}</span>
              </button>
            </div>
          </div>

          <div v-if="npcUsesDoomPool" class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Кубики Doom Pool в пул</h3>
              <span class="cortex-section__hint">
                потраченные кубики того же размера добавляются в пул
              </span>
            </div>
            <div v-if="doomPoolDice.length === 0" class="cortex-empty">Doom Pool пуст.</div>
            <div v-else class="cortex-trait-grid">
              <button
                v-for="(die, index) in doomPoolDice"
                :key="`${index}-${die}`"
                type="button"
                class="cortex-trait-chip"
                :class="{ 'cortex-trait-chip--selected': doomSpendIndexes.includes(index) }"
                @click.left.exact.prevent="toggleDoomSpend(index)"
              >
                <span class="cortex-die-badge">{{ die }}</span>
                <span>Doom Pool</span>
              </button>
            </div>
          </div>

          <ManualDiceEditor
            v-model="manual.assets"
            title="Ассеты и временные трейты"
            hint="идут в пул"
            placeholder="Название ассета"
            add-label="Добавить ассет"
          />
          <ManualDiceEditor
            v-if="!npcUsesDoomPool"
            v-model="manual.paidExtras"
            :title="isNpc ? 'Дополнительные кубики за ОС мастера' : 'Дополнительные кубики за ОС'"
            :hint="isNpc ? 'по 1 ОС мастера за кубик' : 'по 1 ОС за кубик'"
            placeholder="Название кубика"
            add-label="Добавить кубик за ОС"
          />
          <ManualDiceEditor
            v-model="manual.helps"
            title="Помощь союзников"
            hint="один подходящий кубик союзника"
            placeholder="Кто помогает"
            add-label="Добавить помощь"
          />
          <ManualDiceEditor
            v-model="manual.complications"
            title="Осложнения (в оппозицию)"
            hint="в пул не входят, попадут в карточку"
            placeholder="Название осложнения"
            add-label="Добавить осложнение"
          />

        </template>

        <!-- Шаг 2: результат и выбор кубиков -->
        <template v-else-if="phase === 'result'">
          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Результат броска</h3>
              <span class="cortex-chip">{{ activeFormula }}</span>
            </div>
            <div class="cortex-section__hint">
              Бросок уже зафиксирован в чате. Если закрыть окно без подтверждения,
              там останутся сырые результаты, а ОС и Doom Pool не изменятся.
            </div>
            <div class="cortex-roll-grid">
              <div
                v-for="entry in rolledDice"
                :key="entry.key"
                class="cortex-roll-die"
                :class="{
                  'cortex-roll-die--hitch': isActiveHitch(entry),
                  'cortex-roll-die--total': isInTotal(entry.key),
                  'cortex-roll-die--effect': isEffectKey(entry.key),
                }"
              >
                <div class="cortex-roll-die__head">
                  <span class="cortex-die-badge">{{ entry.die }}</span>
                  <strong class="cortex-roll-die__value">{{ entry.value }}</strong>
                </div>
                <div class="cortex-roll-die__label">{{ entry.label }}</div>
                <div class="cortex-roll-die__roles">
                  <button
                    v-if="entry.hitch || isActiveHitch(entry) || !(isInTotal(entry.key) || isEffectKey(entry.key))"
                    type="button"
                    class="cortex-role-btn"
                    :class="{ 'cortex-role-btn--active': isActiveHitch(entry) }"
                    :disabled="hitchToggleDisabled(entry)"
                    :title="isActiveHitch(entry) ? 'Не учитывать' : 'Назначить хитчем/возможностью'"
                    @click.left.exact.prevent="toggleHitch(entry)"
                  >
                    {{ isNpc ? 'Возможность' : 'Хитч' }}
                  </button>
                  <template v-if="!entry.hitch && usableCount >= 3">
                    <button
                      type="button"
                      class="cortex-role-btn"
                      :class="{ 'cortex-role-btn--active': isInTotal(entry.key) }"
                      :disabled="totalDisabled(entry)"
                      @click.left.exact.prevent="toggleTotal(entry)"
                    >
                      В сумму
                    </button>
                    <button
                      type="button"
                      class="cortex-role-btn"
                      :class="{ 'cortex-role-btn--active': isEffectKey(entry.key) }"
                      :disabled="effectDisabled(entry)"
                      @click.left.exact.prevent="toggleEffect(entry)"
                    >
                      Эффект
                    </button>
                  </template>
                </div>
              </div>
            </div>
            <div class="cortex-section__hint">
              Клик «В сумму» / «Эффект» назначает роль кубика. 1 в сумму и эффект не идут.
              Хитч или возможность можно снять, а любой невыбранный кубик — назначить вручную.
            </div>
          </div>

          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Итог</h3>
              <UButton
                variant="soft"
                color="neutral"
                icon="tabler:sparkles"
                size="xs"
                :disabled="done"
                @click.left.exact.prevent="applySuggestion"
              >
                Автовыбор
              </UButton>
            </div>

            <label v-if="!npcUsesDoomPool" class="cortex-checkbox">
              <input
                type="checkbox"
                :checked="thirdTotal"
                :disabled="thirdDisabled"
                @change="toggleThird"
              />
              Третий кубик в сумму (−1 {{ isNpc ? 'ОС мастера' : 'ОС' }}; доступно: {{ availableForThird }})
            </label>

            <div v-else class="cortex-sheet__row">
              <label class="cortex-sheet__label" for="cortex-third-doom">
                Третий кубик в сумму из Doom Pool (кубик будет потрачен)
              </label>
              <select
                v-if="activeDoomRemaining.length > 0"
                id="cortex-third-doom"
                class="cortex-select"
                :value="thirdDoomIndex"
                :disabled="done"
                @change="selectThirdDoom"
              >
                <option :value="-1">— не брать —</option>
                <option
                  v-for="(die, index) in activeDoomRemaining"
                  :key="`${index}-${die}`"
                  :value="index"
                >
                  {{ die }} из Doom Pool
                </option>
              </select>
              <span v-else class="cortex-section__hint">
                В Doom Pool не осталось кубиков для третьего в сумму.
              </span>
              <span v-if="thirdDoomRoll" class="cortex-section__hint">
                Бросок из Doom Pool: {{ thirdDoomRoll.die }} = {{ thirdDoomRoll.value }}
              </span>
            </div>

            <div class="cortex-sheet__grid">
              <div class="cortex-sheet__row">
                <span class="cortex-sheet__label">Сумма</span>
                <span class="cortex-sheet__value">
                  {{ selectionResult.valid ? effectiveTotal : '—' }}
                  <template v-if="selectionResult.totalDice.length || thirdDoomRoll">
                    ({{ selectionResult.totalDice.map((die) => `${die.die}=${die.value}`).join(' + ') }}<template v-if="thirdDoomRoll"> + {{ thirdDoomRoll.die }}={{ thirdDoomRoll.value }} (Doom Pool)</template>)
                  </template>
                </span>
              </div>
              <div class="cortex-sheet__row">
                <span class="cortex-sheet__label">Эффект-кубик</span>
                <span class="cortex-sheet__value">
                  {{ selectionResult.valid ? selectionResult.effectDie : '—' }}
                  <template v-if="selectionResult.effectDice">
                    ({{ selectionResult.effectDice.die }}={{ selectionResult.effectDice.value }})
                  </template>
                </span>
              </div>
            </div>

            <div v-if="selectionResult.hitches > 0 || selectionResult.ignoredHitches > 0" class="cortex-section__hint">
              <template v-if="selectionResult.hitches > 0">
                <template v-if="isNpc">
                  Возможности: {{ selectionResult.hitches }} — 1 у {{ isCreature ? 'существа' : 'НПЦ' }}/мастера;
                  мастер применяет вручную, Doom Pool и ОС не меняются.
                </template>
                <template v-else>
                  Хитчи: {{ selectionResult.hitches }} → +{{ selectionResult.hitches }} ОС игроку<template v-if="doomPoolEnabled">,
                  +{{ selectionResult.hitches }}d6 в Doom Pool</template>.
                </template>
              </template>
              <template v-if="selectionResult.ignoredHitches > 0">
                <span v-if="selectionResult.hitches > 0"> </span>
                Не использовано{{ isNpc ? ' возможностей' : ' хитчей' }}: {{ selectionResult.ignoredHitches }}.
              </template>
              <template v-if="selectionResult.extraHitches > 0">
                <span v-if="selectionResult.hitches > 0 || selectionResult.ignoredHitches > 0"> </span>
                Назначено вручную: {{ selectionResult.extraHitches }}.
              </template>
            </div>

            <template v-if="!isNpc">
              <div v-if="activeHinderGain > 0" class="cortex-section__hint">
                Отличия-помехи (d4): {{ activeHinderGain }} → +{{ activeHinderGain }} ОС.
              </div>
              <div class="cortex-section__hint">
                ОС: потрачено {{ ppPreview.spent }}, получено {{ ppPreview.gained }}
                (хитчи {{ ppPreview.hitches }}, помехи {{ ppPreview.hinder }}),
                изменение {{ ppPreview.delta >= 0 ? '+' : '' }}{{ ppPreview.delta }}
                → станет {{ Math.max(0, startPlotPoints + ppPreview.delta) }}.
              </div>
            </template>
            <template v-else>
              <div v-if="activeHinderGain > 0" class="cortex-section__hint">
                Отличия-помехи НПЦ (d4): {{ activeHinderGain }} →
                <template v-if="doomPoolEnabled">+{{ activeHinderGain }}d6 в Doom Pool</template>
                <template v-else>+{{ activeHinderGain }} ОС мастера</template>.
              </div>
              <div v-if="npcUsesGmPoints" class="cortex-section__hint">
                ОС мастера: будет потрачено {{ npcGmSpentTotal }}<template v-if="activeHinderGain">,
                за Отличия +{{ activeHinderGain }}</template>
                → станет {{ npcGmPointsAfter }}.
              </div>
              <div v-else class="cortex-section__hint">
                Из Doom Pool будет потрачено кубиков:
                {{ activeDoomSpent.length + (thirdDoomRoll ? 1 : 0) }}<template v-if="activeHinderGain">;
                за Отличия (d4) +{{ activeHinderGain }}d6</template>.
              </div>
            </template>

            <div v-if="!selectionResult.valid" class="cortex-error">
              {{ selectionResult.error }}
            </div>
            <div v-if="activeOpposition.length > 0" class="cortex-section__hint">
              В оппозицию:
              <span v-for="opposition in activeOpposition" :key="opposition.key" class="cortex-chip">
                {{ opposition.die }} {{ opposition.label }}
              </span>
            </div>
          </div>
        </template>

        <!-- Шаг 3: готово -->
        <template v-else>
          <div class="cortex-section">
            <h3 class="cortex-section__title">Бросок завершён</h3>
            <div class="cortex-section__hint">{{ status }}</div>
          </div>
        </template>

        <div v-if="error" class="cortex-error">{{ error }}</div>
      </div>
    </template>

    <template #footer>
      <div class="cortex-sheet__footer">
        <span class="cortex-sheet__status">{{ status }}</span>
        <div class="cortex-sheet__actions">
          <UButton variant="ghost" color="neutral" @click.left.exact.prevent="close">
            {{ phase === 'done' ? 'Закрыть' : phase === 'result' ? 'Закрыть без подтверждения' : 'Отмена' }}
          </UButton>
          <UButton
            v-if="phase === 'build'"
            color="primary"
            icon="tabler:dice"
            :loading="rolling"
            :disabled="!canRoll"
            @click.left.exact.prevent="rollPool"
          >
            Бросить
          </UButton>
          <UButton
            v-else-if="phase === 'result'"
            color="primary"
            icon="tabler:send"
            :loading="rolling"
            :disabled="!selectionResult.valid || done"
            @click.left.exact.prevent="confirmRoll"
          >
            Подтвердить результат
          </UButton>
        </div>
      </div>
    </template>
  </UDraggableModal>
</template>
