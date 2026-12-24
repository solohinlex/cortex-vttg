<script setup>
/**
 * Модалка мастера «Оппозиция»: бросок пула оппозиции из Doom Pool (если
 * правило включено), трейтов выбранного противника, ручных кубиков и
 * осложнений. Возможности (1 у мастера) не растят Doom Pool и не дают ОС.
 */
import { computed, ref, watch } from 'vue';
import { useDiceRollerStore } from '@/stores/diceRollerStore';
import { useSystemRecordsStore } from '@/stores/systemRecordsStore';
import { useSystemSettingsStore } from '@/stores/systemSettingsStore';
import { useTargetStore } from '@/stores/targetStore';
import { useWorldStore } from '@/stores/worldStore';
import {
  buildPoolFormula,
  buildSceneRecordScope,
  buildSceneTraitPoolEntries,
  collectActorStates,
  DEFAULT_DOOM_POOL,
  distributeRolledDice,
  DOOM_POOL_OWNER_ID,
  DOOM_POOL_SCOPE,
  DOOM_POOL_SETTING_KEY,
  normalizeDoomPool,
  normalizeSceneTraits,
  SCENE_TRAITS_OWNER_ID,
} from '../../../shared/index.js';
import { getSystemApi } from '../../systemApi.js';
import { useRollSelection } from '../../composables/useRollSelection.js';
import ManualDiceEditor from '../../components/ManualDiceEditor.vue';
import { buildRawRollCard, updateOrSendChatCard } from '../rolls/rollCard.js';
import { resolveTargetActor } from '../rolls/targetActor.js';
import { readStoredWorldPreset } from '../world/worldPresetRecord.js';

const props = defineProps({
  open: Boolean,
  modalId: String,
  zIndex: Number,
  savedPosition: Object,
  savedSize: Object,
  minimized: Boolean,
  allowMultiple: Boolean,
  positionOffset: Number,
});

const emit = defineEmits(['update:open', 'bring-to-front', 'update:minimized']);

const diceRollerStore = useDiceRollerStore();
const settingsStore = useSystemSettingsStore();
const recordsStore = useSystemRecordsStore();
const worldStore = useWorldStore();
const targetStore = useTargetStore();

const phase = ref('build');
const rolling = ref(false);
const done = ref(false);
const error = ref('');
const status = ref('');
const selectedDoom = ref([]);
const selectedSceneTraits = ref([]);
const selectedTargetStates = ref([]);
const manualTraits = ref([]);
const complications = ref([]);
const targetInput = ref(null);
const activePool = ref([]);
const activeFormula = ref('');
const activeRawRollData = ref(null);
const activeTarget = ref(null);
const activeOppositionActorId = ref(null);
const activeDoomPaid = ref([]);
const activeTargetActorName = ref('');
const activeTargetStateLabels = ref([]);
const activeMessageId = ref(null);
const rolledDice = ref([]);

const doomEnabled = computed(() => settingsStore.getValue(DOOM_POOL_SETTING_KEY) === true);
const doomRecord = computed(() => recordsStore.getRecord(DOOM_POOL_SCOPE, DOOM_POOL_OWNER_ID));
const doomDice = computed(() => {
  if (doomRecord.value === undefined) {
    return [...DEFAULT_DOOM_POOL];
  }

  return normalizeDoomPool(doomRecord.value, DEFAULT_DOOM_POOL);
});
const sceneScope = computed(() => buildSceneRecordScope(worldStore.currentScene?.id ?? null));
const sceneTraits = computed(() => {
  if (!sceneScope.value) {
    return [];
  }

  return normalizeSceneTraits(
    recordsStore.getRecord(sceneScope.value, SCENE_TRAITS_OWNER_ID),
  ).traits;
});
const worldPreset = computed(() => readStoredWorldPreset(recordsStore));
const actors = computed(() => worldStore.currentWorld?.actors ?? []);
const targetEntityId = computed(() => {
  const id = targetStore.targetActorId;

  return typeof id === 'string' ? id : '';
});
const targetStoreName = computed(() => {
  const name = targetStore.targetName;

  return typeof name === 'string' ? name : '';
});
const targetActor = computed(() => resolveTargetActor({
  targetActorId: targetEntityId.value,
  actors: actors.value,
}));
const targetName = computed(() => targetActor.value?.name || targetStoreName.value || 'Цель');
const targetStates = computed(() => (
  targetActor.value
    ? collectActorStates(targetActor.value.system ?? {}, { worldPreset: worldPreset.value })
      .filter((state) => state.die)
    : []
));

const freeDoomPaymentDice = computed(() => doomDice.value
  .map((die, index) => ({ die, index }))
  .filter(({ index }) => !selectedDoom.value.includes(index)));
const targetStateExtraCount = computed(() => Math.max(0, selectedTargetStates.value.length - 1));
const targetStatePaymentDice = computed(() => (
  freeDoomPaymentDice.value.slice(0, targetStateExtraCount.value)
));
const targetStatePaymentShort = computed(() => (
  targetStateExtraCount.value > 0
  && (!doomEnabled.value || targetStatePaymentDice.value.length < targetStateExtraCount.value)
));
const maxTargetStates = computed(() => (
  doomEnabled.value ? 1 + freeDoomPaymentDice.value.length : 1
));

function resetState() {
  phase.value = 'build';
  rolling.value = false;
  done.value = false;
  error.value = '';
  status.value = '';
  selectedDoom.value = doomDice.value.map((_, index) => index);
  selectedSceneTraits.value = [];
  selectedTargetStates.value = [];
  manualTraits.value = [];
  complications.value = [];
  targetInput.value = null;
  activePool.value = [];
  activeFormula.value = '';
  activeRawRollData.value = null;
  activeTarget.value = null;
  activeOppositionActorId.value = null;
  activeDoomPaid.value = [];
  activeTargetActorName.value = '';
  activeTargetStateLabels.value = [];
  activeMessageId.value = null;
  rolledDice.value = [];
  clearSelection();
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      resetState();
    }
  },
);

watch(doomDice, (dice) => {
  if (props.open && phase.value === 'build') {
    selectedDoom.value = dice.map((_, index) => index);
  }
});

watch(
  sceneTraits,
  (traits) => {
    const ids = new Set(traits.map((trait) => trait.id));

    selectedSceneTraits.value = selectedSceneTraits.value.filter((id) => ids.has(id));
  },
  { deep: true },
);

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

function toggleDoom(index) {
  if (phase.value !== 'build') {
    return;
  }

  selectedDoom.value = selectedDoom.value.includes(index)
    ? selectedDoom.value.filter((item) => item !== index)
    : [...selectedDoom.value, index];
}

watch(targetEntityId, () => {
  selectedTargetStates.value = [];
  error.value = '';
});

watch(
  targetStates,
  (states) => {
    const ids = new Set(states.map((state) => state.id));

    selectedTargetStates.value = selectedTargetStates.value.filter((id) => ids.has(id));
  },
  { deep: true },
);

watch(
  maxTargetStates,
  (limit) => {
    if (selectedTargetStates.value.length > limit) {
      selectedTargetStates.value = selectedTargetStates.value.slice(0, limit);
    }
  },
);

function isTargetStateSelected(stateId) {
  return selectedTargetStates.value.includes(stateId);
}

function toggleTargetState(stateId) {
  if (phase.value !== 'build') {
    return;
  }

  if (selectedTargetStates.value.includes(stateId)) {
    selectedTargetStates.value = selectedTargetStates.value.filter((id) => id !== stateId);
    error.value = '';
    return;
  }

  if (selectedTargetStates.value.length >= maxTargetStates.value) {
    error.value = doomEnabled.value
      ? 'Недостаточно свободных кубиков Doom Pool для дополнительных состояний цели.'
      : 'Без Doom Pool можно выбрать только одно состояние цели.';
    return;
  }

  error.value = '';
  selectedTargetStates.value = [...selectedTargetStates.value, stateId];
}

const poolDice = computed(() => {
  const pool = [];

  if (doomEnabled.value) {
    selectedDoom.value.forEach((index) => {
      const die = doomDice.value[index];

      if (die) {
        pool.push({
          key: `doom:${index}`,
          die,
          label: `Doom Pool ${die}`,
          kind: 'doom',
          ppCost: 0,
        });
      }
    });
  }

  pool.push(...buildSceneTraitPoolEntries(
    { traits: sceneTraits.value },
    selectedSceneTraits.value,
  ));

  if (targetActor.value) {
    const selectedIds = new Set(selectedTargetStates.value);

    for (const state of targetStates.value) {
      if (!selectedIds.has(state.id)) {
        continue;
      }

      pool.push({
        key: `target-state:${state.id}`,
        die: state.die,
        label: `${targetActor.value.name}: ${state.label}`,
        kind: 'target-state',
        ppCost: 0,
      });
    }
  }

  manualTraits.value.forEach((row, index) => {
    pool.push({
      key: `manual:${row.id ?? index}`,
      die: row.die || 'd6',
      label: row.label?.trim() || 'Ручной кубик',
      kind: 'manual',
      ppCost: 0,
    });
  });

  complications.value.forEach((row, index) => {
    pool.push({
      key: `complication:${row.id ?? index}`,
      die: row.die || 'd6',
      label: row.label?.trim() || 'Осложнение',
      kind: 'complication',
      ppCost: 0,
    });
  });

  return pool;
});

const parseFormula = computed(() => buildPoolFormula(poolDice.value));
const canRoll = computed(() => (
  poolDice.value.length > 0 && !rolling.value && !targetStatePaymentShort.value
));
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
  locked: done,
  onChange: () => {
    error.value = '';
  },
});

const isEffect = isEffectKey;

const comparison = computed(() => {
  if (activeTarget.value === null || !selectionResult.value.valid) {
    return null;
  }

  const oppositionWins = selectionResult.value.total > activeTarget.value;

  return {
    oppositionWins,
    label: oppositionWins
      ? `Оппозиция выше ${activeTarget.value} — действие провалено`
      : `Оппозиция не выше ${activeTarget.value} — действие успешно`,
  };
});

async function rollPool() {
  if (!canRoll.value) {
    return;
  }

  error.value = '';
  rolling.value = true;

  try {
    const pool = poolDice.value.map((entry) => ({ ...entry }));
    const formula = buildPoolFormula(pool);
    const raw = diceRollerStore.parseAndRoll(formula);

    if (!raw) {
      throw new Error('Роллер не вернул результат броска');
    }

    activePool.value = pool;
    activeFormula.value = formula;
    activeRawRollData.value = raw;
    activeOppositionActorId.value = targetEntityId.value || null;
    activeDoomPaid.value = targetStatePaymentDice.value.map(({ die }) => die);
    activeTargetActorName.value = targetEntityId.value ? targetName.value : '';
    activeTargetStateLabels.value = selectedTargetStates.value
      .map((stateId) => targetStates.value.find((state) => state.id === stateId))
      .filter(Boolean)
      .map((state) => `${state.label} ${state.die}`);
    const parsedTarget = targetInput.value === null || targetInput.value === '' || targetInput.value === undefined
      ? null
      : Number(targetInput.value);
    activeTarget.value = parsedTarget !== null && Number.isFinite(parsedTarget)
      ? Math.trunc(parsedTarget)
      : null;

    const rolled = distributeRolledDice(pool, raw);

    const rawCard = buildRawRollCard({
      title: activeOppositionActorId.value
        ? `${activeTargetActorName.value || 'Цель'}: оппозиция`
        : 'Мастер: оппозиция',
      rolled,
      speakerEntityId: activeOppositionActorId.value,
    });

    // Фиксируем бросок мастера в чате сразу: закрытие окна не отменит его.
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
          total: raw.total,
          dice: raw.dice,
          details: raw.details ?? '',
          label: 'Мастер: оппозиция',
        });
        await diceRollerStore.waitForNextAnimation();
      } catch (animationError) {
        console.warn('[cortex-prime] 3D-анимация броска не запустилась:', animationError);
      }
    }

    rolledDice.value = rolled;
    clearSelection();
    applySuggestion();
    phase.value = 'result';
  } catch (rollError) {
    error.value = rollError instanceof Error ? rollError.message : 'Не удалось бросить пул';
  } finally {
    rolling.value = false;
  }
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

async function sendChatCard() {
  if (done.value) {
    return;
  }

  const result = selectionResult.value;

  if (!result.valid) {
    error.value = result.error ?? 'Проверьте выбор кубиков';

    return;
  }

  if (targetStatePaymentShort.value) {
    error.value = doomEnabled.value
      ? 'Недостаточно свободных кубиков Doom Pool для оплаты состояний цели.'
      : 'Без Doom Pool можно выбрать только одно состояние цели.';

    return;
  }

  error.value = '';
  rolling.value = true;

  try {
    let paidNote = '';

    if (activeDoomPaid.value.length > 0) {
      const remaining = subtractDice(doomDice.value, activeDoomPaid.value);
      const currentRecord = recordsStore.getRecord(DOOM_POOL_SCOPE, DOOM_POOL_OWNER_ID);
      const existing = currentRecord && typeof currentRecord === 'object' ? currentRecord : {};
      const outcome = recordsStore.setRecord(
        DOOM_POOL_SCOPE,
        DOOM_POOL_OWNER_ID,
        { ...existing, dice: remaining },
        'all',
      );

      if (outcome && typeof outcome.then === 'function') {
        await outcome;
      }

      paidNote = `Doom Pool: −${activeDoomPaid.value.length} (${activeDoomPaid.value.join(', ')})`;
    }

    const totalDiceText = result.totalDice.map((entry) => `${entry.die}=${entry.value}`).join(' + ') || '—';
    const effectText = result.effectDice
      ? `${result.effectDice.die}=${result.effectDice.value}`
      : 'кубика не осталось (d4)';
    const title = activeOppositionActorId.value
      ? `${activeTargetActorName.value || 'Цель'}: оппозиция`
      : 'Мастер: оппозиция';
    const outcome = comparison.value;
    const label = `${title}: сумма ${result.total}, эффект ${result.effectDie}${result.hitches > 0 ? ` · возможности: ${result.hitches}` : ''}`;
    const rows = [
      {
        icon: 'tabler:sum',
        name: 'Сумма',
        value: String(result.total),
        detail: totalDiceText,
        accent: 'warning',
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
      rows.push({
        icon: 'tabler:alert-triangle',
        name: 'Возможности',
        value: String(result.hitches),
        detail: '1 у мастера — возможность; Doom Pool не растёт',
        accent: 'warning',
      });
    }

    if (activeTargetStateLabels.value.length > 0) {
      rows.push({
        icon: 'tabler:user',
        name: `Состояния цели: ${activeTargetActorName.value}`,
        value: String(activeTargetStateLabels.value.length),
        detail: activeTargetStateLabels.value.join(', '),
        accent: 'neutral',
      });
    }

    if (outcome) {
      rows.push({
        icon: 'tabler:scale',
        name: `Сумма действия: ${activeTarget.value}`,
        value: outcome.oppositionWins ? 'Действие провалено' : 'Действие успешно',
        detail: outcome.label,
        accent: outcome.oppositionWins ? 'warning' : 'success',
      });
    }

    const block = {
      icon: 'tabler:swords',
      title,
      badge: {
        label: `Сумма ${result.total} · эффект ${result.effectDie}`,
        accent: result.hitches > 0 ? 'warning' : 'neutral',
      },
      rows,
    };
    const options = {
      ...(activeOppositionActorId.value ? { speakerEntityId: activeOppositionActorId.value } : {}),
      blocks: [block],
    };

    const card = {
      content: label,
      options,
    };
    const messageId = await updateOrSendChatCard(
      getSystemApi().chat(),
      activeMessageId.value,
      card,
    );

    activeMessageId.value = messageId ?? activeMessageId.value;

    done.value = true;
    phase.value = 'done';
    status.value = paidNote
      ? `Результат подтверждён · ${paidNote}`
      : 'Результат подтверждён';
  } catch (sendError) {
    error.value = sendError instanceof Error ? sendError.message : 'Не удалось отправить бросок в чат';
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
    title="Оппозиция"
    subtitle="Бросок мастера · Cortex Prime"
    :initial-width="820"
    initial-height="85vh"
    :z-index="zIndex"
    :modal-id="modalId"
    :saved-position="savedPosition"
    :saved-size="savedSize"
    :minimized="minimized"
    @update:open="emit('update:open', $event)"
    @update:minimized="emit('update:minimized', $event)"
    @bring-to-front="emit('bring-to-front')"
  >
    <template #body>
      <div class="cortex-sheet">
        <template v-if="phase === 'build'">
          <div v-if="doomEnabled" class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Doom Pool</h3>
              <span class="cortex-section__hint">выбранные кубики бросаются; после броска остаются в пуле</span>
            </div>
            <div v-if="doomDice.length === 0" class="cortex-empty">Пул пуст.</div>
            <div v-else class="cortex-trait-grid">
              <button
                v-for="(die, index) in doomDice"
                :key="`${index}-${die}`"
                type="button"
                class="cortex-trait-chip"
                :class="{ 'cortex-trait-chip--selected': selectedDoom.includes(index) }"
                @click.left.exact.prevent="toggleDoom(index)"
              >
                <span class="cortex-die-badge">{{ die }}</span>
                <span>Doom Pool</span>
              </button>
            </div>
          </div>

          <div v-if="sceneTraits.length > 0" class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Трейты сцены</h3>
              <span class="cortex-section__hint">бесплатно, кубики идут в пул оппозиции</span>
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

          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Цель</h3>
              <span class="cortex-section__hint">состояния цели идут в пул оппозиции</span>
            </div>
            <div v-if="!targetEntityId" class="cortex-empty">
              Цель не выбрана. Выберите фишку на сцене: СКМ или T по фишке, либо «Выбрать цель» в её меню.
            </div>

            <template v-else-if="targetActor">
              <div v-if="targetStates.length === 0" class="cortex-empty">
                У цели нет состояний с кубиком.
              </div>
              <template v-else>
                <div class="cortex-section__head">
                  <span class="cortex-sheet__label">Состояния: {{ targetName }}</span>
                  <span v-if="targetStateExtraCount > 0" class="cortex-chip">
                    доп. состояния: −{{ targetStateExtraCount }} куб. Doom Pool
                  </span>
                  <span v-else class="cortex-section__hint">
                    {{ doomEnabled ? 'первое бесплатно; следующие — кубик Doom Pool' : 'без Doom Pool — только одно состояние' }}
                  </span>
                </div>
                <div class="cortex-trait-grid">
                  <button
                    v-for="state in targetStates"
                    :key="state.id"
                    type="button"
                    class="cortex-trait-chip"
                    :class="{ 'cortex-trait-chip--selected': isTargetStateSelected(state.id) }"
                    :disabled="!isTargetStateSelected(state.id) && selectedTargetStates.length >= maxTargetStates"
                    @click.left.exact.prevent="toggleTargetState(state.id)"
                  >
                    <span class="cortex-die-badge">{{ state.die }}</span>
                    <span>{{ state.label }}</span>
                  </button>
                </div>
                <template v-if="doomEnabled">
                  <div class="cortex-section__hint">
                    Свободных кубиков Doom Pool для оплаты: {{ freeDoomPaymentDice.length }}
                    <template v-if="targetStateExtraCount > 0">
                      · будет списано: {{ targetStatePaymentDice.map((item) => item.die).join(' + ') }}
                    </template>
                    <template v-else>
                      · снимите отметку с кубика для броска, чтобы оплатить дополнительные состояния
                    </template>
                  </div>
                  <div v-if="targetStatePaymentShort" class="cortex-error">
                    Недостаточно свободных кубиков Doom Pool для оплаты состояний цели.
                  </div>
                </template>
              </template>
            </template>
            <div v-else class="cortex-empty">
              Цель «{{ targetName }}»: нет состояний с кубиком.
            </div>
          </div>

          <ManualDiceEditor
            v-model="manualTraits"
            title="Свой пул (ручные кубики)"
            hint="добавьте кубики оппозиции вручную"
            placeholder="Название кубика"
            add-label="Добавить кубик"
          />

          <ManualDiceEditor
            v-model="complications"
            title="Осложнения"
            hint="кубики осложнений идут в оппозицию"
            placeholder="Название осложнения"
            add-label="Добавить осложнение"
          />

          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Пул оппозиции</h3>
              <span class="cortex-chip">{{ parseFormula || '—' }}</span>
            </div>
            <div v-if="poolDice.length === 0" class="cortex-empty">
              Выберите кубики Doom Pool, трейты противника или добавьте ручные кубики.
            </div>
            <div v-else class="cortex-pool-chips">
              <span v-for="entry in poolDice" :key="entry.key" class="cortex-chip">
                {{ entry.die }} {{ entry.label }}
              </span>
            </div>
            <div class="cortex-sheet__row">
              <label class="cortex-sheet__label" for="cortex-opposition-target">
                Сравнить с суммой действия / сложностью (необязательно)
              </label>
              <UInputNumber
                id="cortex-opposition-target"
                :model-value="targetInput"
                :step="1"
                @update:model-value="targetInput = $event"
              />
            </div>
          </div>
        </template>

        <template v-else-if="phase === 'result'">
          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Результат броска мастера</h3>
              <span class="cortex-chip">{{ activeFormula }}</span>
            </div>
            <div class="cortex-section__hint">
              Бросок уже зафиксирован в чате. Если закрыть окно без подтверждения,
              там останутся сырые результаты, а Doom Pool не изменится.
            </div>
            <div class="cortex-roll-grid">
              <div
                v-for="entry in rolledDice"
                :key="entry.key"
                class="cortex-roll-die"
                :class="{
                  'cortex-roll-die--hitch': isActiveHitch(entry),
                  'cortex-roll-die--total': isInTotal(entry.key),
                  'cortex-roll-die--effect': isEffect(entry.key),
                }"
              >
                <div class="cortex-roll-die__head">
                  <span class="cortex-die-badge">{{ entry.die }}</span>
                  <strong class="cortex-roll-die__value">{{ entry.value }}</strong>
                </div>
                <div class="cortex-roll-die__label">{{ entry.label }}</div>
                <div class="cortex-roll-die__roles">
                  <button
                    v-if="entry.hitch || isActiveHitch(entry) || !(isInTotal(entry.key) || isEffect(entry.key))"
                    type="button"
                    class="cortex-role-btn"
                    :class="{ 'cortex-role-btn--active': isActiveHitch(entry) }"
                    :disabled="hitchToggleDisabled(entry)"
                    :title="isActiveHitch(entry) ? 'Не учитывать' : 'Назначить возможностью'"
                    @click.left.exact.prevent="toggleHitch(entry)"
                  >
                    Возможность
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
                      :class="{ 'cortex-role-btn--active': isEffect(entry.key) }"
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
              «В сумму» / «Эффект» назначают роль. Возможность в сумму и эффект не идёт;
              отметку можно снять, а любой невыбранный кубик — назначить возможностью.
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
            <div class="cortex-sheet__grid">
              <div class="cortex-sheet__row">
                <span class="cortex-sheet__label">Сумма</span>
                <span class="cortex-sheet__value">
                  {{ selectionResult.valid ? selectionResult.total : '—' }}
                  <template v-if="selectionResult.totalDice.length">
                    ({{ selectionResult.totalDice.map((die) => `${die.die}=${die.value}`).join(' + ') }})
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
                Возможности: {{ selectionResult.hitches }} — 1 у мастера не растит Doom Pool.
              </template>
              <template v-if="selectionResult.ignoredHitches > 0">
                <span v-if="selectionResult.hitches > 0"> </span>
                Не использовано возможностей: {{ selectionResult.ignoredHitches }}.
              </template>
              <template v-if="selectionResult.extraHitches > 0">
                <span v-if="selectionResult.hitches > 0 || selectionResult.ignoredHitches > 0"> </span>
                Назначено вручную: {{ selectionResult.extraHitches }}.
              </template>
            </div>
            <div v-if="comparison" class="cortex-section__hint">{{ comparison.label }}</div>
            <div v-if="!selectionResult.valid" class="cortex-error">{{ selectionResult.error }}</div>
          </div>
        </template>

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
            @click.left.exact.prevent="sendChatCard"
          >
            Подтвердить результат
          </UButton>
        </div>
      </div>
    </template>
  </UDraggableModal>
</template>
