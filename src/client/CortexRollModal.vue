<script setup>
/**
 * Роллер пула Cortex Prime (M2).
 *
 * Собирает пул из трейт-сетов актёра и ручных дополнений, бросает через
 * diceRollerStore VTTG (parseAndRoll + 3D-анимация), даёт выбрать 2 кубика в
 * сумму и 1 в эффект (с учётом хитчей), применяет изменение ОС и отправляет
 * карточку в чат.
 */
import { computed, reactive, ref, watch } from 'vue';
import { emitEntityChange } from '@/core/entityUtils';
import { Z_INDEX } from '@/shared_ui/consts';
import { useDiceRollerStore } from '@/stores/diceRollerStore';
import { useSystemSettingsStore } from '@/stores/systemSettingsStore';
import {
  DOOM_POOL_SETTING_KEY,
  buildPoolDice,
  buildPoolFormula,
  collectOppositionTraits,
  collectTraitSets,
  computePlotPointChange,
  distributeRolledDice,
  DIE_STEPS,
  evaluateCortexSelection,
  poolPlotPointCost,
  requiredTotalCount,
  suggestRollSelection,
} from '../../rules.js';
import { getSystemApi } from './systemApi.js';
import ManualDiceEditor from './components/ManualDiceEditor.vue';

const props = defineProps({
  open: Boolean,
  actor: { type: Object, default: null },
  socket: { type: Object, default: null },
});

const emit = defineEmits(['update:open', 'rolled']);

const diceRollerStore = useDiceRollerStore();
const settingsStore = useSystemSettingsStore();

const clone = (value) => JSON.parse(JSON.stringify(value ?? null));
const doomPoolEnabled = computed(() => settingsStore.getValue(DOOM_POOL_SETTING_KEY) === true);

const phase = ref('build');
const rolling = ref(false);
const done = ref(false);
const error = ref('');
const status = ref('');
const selectedBySet = ref({});
const manual = reactive({
  assets: [],
  paidExtras: [],
  helps: [],
  complications: [],
});
const snapshot = ref(null);
const activePool = ref([]);
const activeFormula = ref('');
const activeRawRollData = ref(null);
const activeSpentBefore = ref(0);
const activeOpposition = ref([]);
const rolledDice = ref([]);
const totalKeys = ref([]);
const effectKey = ref(null);
const thirdTotal = ref(false);

function resetState() {
  phase.value = 'build';
  rolling.value = false;
  done.value = false;
  error.value = '';
  status.value = '';
  selectedBySet.value = {};
  manual.assets = [];
  manual.paidExtras = [];
  manual.helps = [];
  manual.complications = [];
  snapshot.value = props.actor ? clone(props.actor) : null;
  activePool.value = [];
  activeFormula.value = '';
  activeRawRollData.value = null;
  activeSpentBefore.value = 0;
  activeOpposition.value = [];
  rolledDice.value = [];
  totalKeys.value = [];
  effectKey.value = null;
  thirdTotal.value = false;
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      resetState();
    }
  },
);

watch(
  () => props.actor?.id,
  () => {
    if (props.open) {
      resetState();
    }
  },
);

const system = computed(() => snapshot.value?.system ?? {});
const actorName = computed(() => snapshot.value?.name || 'Персонаж');
const traitSets = computed(() => collectTraitSets(system.value));

const selectedPool = computed(() => buildPoolDice({
  sets: traitSets.value,
  selectedBySet: selectedBySet.value,
  assets: manual.assets,
  paidExtras: manual.paidExtras,
  helps: manual.helps,
}));

const spentBefore = computed(() => poolPlotPointCost(selectedPool.value));
const startPlotPoints = computed(() => Number(snapshot.value?.system?.plotPoints) || 0);
const availablePlotPoints = computed(() => startPlotPoints.value - spentBefore.value);
const parseFormula = computed(() => buildPoolFormula(selectedPool.value));
const canRoll = computed(() => (
  selectedPool.value.length > 0
  && availablePlotPoints.value >= 0
  && !rolling.value
));

const angryRelations = computed(() => collectOppositionTraits(system.value));

function isTraitSelected(setId, traitId) {
  return (selectedBySet.value[setId] ?? []).includes(traitId);
}

function toggleTrait(setId, traitId) {
  if (phase.value !== 'build') {
    return;
  }

  const current = selectedBySet.value[setId] ?? [];
  const next = current.includes(traitId)
    ? current.filter((id) => id !== traitId)
    : [...current, traitId];

  selectedBySet.value = { ...selectedBySet.value, [setId]: next };
}

function setExtraCost(setId) {
  return Math.max(0, (selectedBySet.value[setId]?.length ?? 0) - 1);
}

function usableCount(rolled) {
  return (rolled ?? []).filter((entry) => !entry.hitch).length;
}

const currentUsableCount = computed(() => usableCount(rolledDice.value));
const requiredTotal = computed(() => requiredTotalCount(currentUsableCount.value, thirdTotal.value));
const selectionResult = computed(() => evaluateCortexSelection(rolledDice.value, {
  totalKeys: totalKeys.value,
  effectKey: effectKey.value,
  third: thirdTotal.value,
}));

const availableForThird = computed(() => startPlotPoints.value - activeSpentBefore.value);
const thirdDisabled = computed(() => (
  phase.value !== 'result'
  || done.value
  || currentUsableCount.value < 3
  || availableForThird.value < 1
));

const ppPreview = computed(() => computePlotPointChange({
  spentBefore: activeSpentBefore.value,
  third: thirdTotal.value,
  hitches: selectionResult.value.hitches,
}));

function isInTotal(key) {
  return totalKeys.value.includes(key);
}

function isEffectKey(key) {
  return effectKey.value === key;
}

function totalDisabled(entry) {
  if (phase.value !== 'result' || done.value || entry.hitch || currentUsableCount.value < 3) {
    return true;
  }

  if (isInTotal(entry.key)) {
    return false;
  }

  return totalKeys.value.length >= requiredTotal.value;
}

function effectDisabled(entry) {
  if (phase.value !== 'result' || done.value || entry.hitch || currentUsableCount.value < 3) {
    return true;
  }

  if (isEffectKey(entry.key)) {
    return false;
  }

  return isInTotal(entry.key);
}

function toggleTotal(entry) {
  if (totalDisabled(entry)) {
    return;
  }

  error.value = '';

  if (isInTotal(entry.key)) {
    totalKeys.value = totalKeys.value.filter((key) => key !== entry.key);

    return;
  }

  if (effectKey.value === entry.key) {
    effectKey.value = null;
  }

  totalKeys.value = [...totalKeys.value, entry.key];
}

function toggleEffect(entry) {
  if (effectDisabled(entry)) {
    return;
  }

  error.value = '';

  if (isEffectKey(entry.key)) {
    effectKey.value = null;

    return;
  }

  effectKey.value = entry.key;
}

function applySuggestion() {
  const suggestion = suggestRollSelection(rolledDice.value, { third: thirdTotal.value });

  totalKeys.value = suggestion.totalKeys;
  effectKey.value = suggestion.effectKey;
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

function buildOpposition(fromManual) {
  const relations = collectOppositionTraits(snapshot.value?.system).map((trait) => ({
    key: `relation:${trait.id}`,
    label: trait.label,
    die: trait.die,
    source: 'Отношение',
  }));
  const complications = (fromManual ?? []).map((row, index) => ({
    key: `complication:${row.id ?? index}`,
    label: row.label?.trim() || 'Осложнение',
    die: DIE_STEPS.includes(row.die) ? row.die : 'd6',
    source: 'Осложнение',
  }));

  return [...relations, ...complications];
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

    activePool.value = pool;
    activeFormula.value = formula;
    activeRawRollData.value = rawRollData;
    activeSpentBefore.value = poolPlotPointCost(pool);
    activeOpposition.value = buildOpposition(manual.complications);

    const rolled = distributeRolledDice(pool, rawRollData);

    if (diceRollerStore.enable3dDice && diceRollerStore.isDiceBoxReady) {
      try {
        diceRollerStore.animateRoll({
          formula,
          total: rawRollData.total,
          dice: rawRollData.dice,
          details: rawRollData.details ?? '',
          label: `${actorName.value}: бросок пула`,
        });

        await diceRollerStore.waitForNextAnimation();
      } catch (animationError) {
        console.warn('[cortex-prime] 3D-анимация броска не запустилась:', animationError);
      }
    }

    rolledDice.value = rolled;
    thirdTotal.value = false;
    const suggestion = suggestRollSelection(rolled, { third: false });

    totalKeys.value = suggestion.totalKeys;
    effectKey.value = suggestion.effectKey;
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
  const actorId = snapshot.value?.id ?? props.actor?.id ?? null;
  const totalDiceText = result.totalDice.map((entry) => `${entry.die}=${entry.value}`).join(' + ') || '—';
  const effectText = result.effectDice
    ? `${result.effectDice.die}=${result.effectDice.value}`
    : 'кубика не осталось (d4)';
  const hitchText = result.hitches > 0
    ? doomPoolEnabled.value
      ? ` · хитчи: ${result.hitches} (+${result.hitches} ОС, +${result.hitches}d6 в Doom Pool)`
      : ` · хитчи: ${result.hitches} (+${result.hitches} ОС)`
    : '';
  const label = `${actorName.value}: сумма ${result.total}, эффект ${result.effectDie}${hitchText}`;

  const rows = [
    {
      icon: 'tabler:sum',
      name: 'Сумма',
      value: String(result.total),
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
    rows.push({
      icon: 'tabler:alert-triangle',
      name: 'Хитчи',
      value: String(result.hitches),
      detail: doomPoolEnabled.value
        ? `+${result.hitches} ОС игроку; +${result.hitches}d6 в Doom Pool`
        : `+${result.hitches} ОС игроку`,
      accent: 'warning',
    });
  }

  if (ppChange.spent > 0 || ppChange.gained > 0) {
    rows.push({
      icon: 'tabler:adjustments',
      name: 'Очки сюжета',
      value: `${ppChange.delta >= 0 ? '+' : ''}${ppChange.delta}`,
      detail: `потрачено ${ppChange.spent}, получено ${ppChange.gained}${ppNote ? `; ${ppNote}` : ''}`,
      accent: ppChange.delta < 0 ? 'warning' : 'success',
    });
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
    title: actorName.value,
    badge: {
      label: `Сумма ${result.total} · эффект ${result.effectDie}`,
      accent: result.hitches > 0 ? 'warning' : 'success',
    },
    rows,
  };
  const options = {
    ...(actorId ? { speakerEntityId: actorId } : {}),
    blocks: [block],
  };

  // Карточка отправляется текстом с блоками, без rollData: иначе ChatStore
  // заново прокрутит 3D-кубики по сообщению (второй раз после анимации в окне).
  getSystemApi().chat().sendMessage(label, 'text', undefined, undefined, options);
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
    const ppChange = computePlotPointChange({
      spentBefore: activeSpentBefore.value,
      third: thirdTotal.value,
      hitches: result.hitches,
    });
    const currentActor = props.actor ?? snapshot.value;
    let ppNote = '';

    if (currentActor && ppChange.delta !== 0) {
      if (!props.socket) {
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
      const outcome = await emitEntityChange(props.socket, base, nextActor);

      if (outcome?.ok) {
        ppNote = `ОС: ${currentPlotPoints} → ${nextActor.system.plotPoints}`;
      } else {
        ppNote = `ОС не обновлены${outcome?.reason ? `: ${outcome.reason}` : ''}`;
      }
    } else if (ppChange.delta !== 0) {
      ppNote = 'ОС не обновлены: нет актёра';
    }

    buildChatMessage(result, ppChange, ppNote);

    if (doomPoolEnabled.value && result.hitches > 0 && props.socket) {
      props.socket.emit('system:client-event', {
        type: 'doomPool.addHitches',
        amount: result.hitches,
        actorId: snapshot.value?.id ?? null,
      });
    }

    done.value = true;
    phase.value = 'done';
    status.value = ppNote || 'Бросок отправлен в чат';
    emit('rolled', {
      total: result.total,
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
    :z-index="Z_INDEX.MODAL_ELEVATED"
    :blocking="true"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <div class="cortex-sheet">
        <div v-if="!snapshot" class="cortex-empty">Персонаж не выбран.</div>

        <!-- Шаг 1: сбор пула -->
        <template v-else-if="phase === 'build'">
          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Пул</h3>
              <span class="cortex-chip">ОС персонажа: {{ startPlotPoints }}</span>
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
                {{ entry.die }} {{ entry.label }}<template v-if="entry.ppCost > 0"> · −{{ entry.ppCost }} ОС</template>
              </span>
            </div>
            <div class="cortex-section__hint">
              Потрачено ОС до броска: {{ spentBefore }} · остаток: {{ availablePlotPoints }}
            </div>
            <div v-if="availablePlotPoints < 0" class="cortex-error">
              Недостаточно ОС: нужно {{ spentBefore }}, есть {{ startPlotPoints }}.
            </div>
          </div>

          <div v-for="set in traitSets" :key="set.id" class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">{{ set.label }}</h3>
              <span v-if="setExtraCost(set.id) > 0" class="cortex-chip">
                доп. кубики: −{{ setExtraCost(set.id) }} ОС
              </span>
              <span v-else class="cortex-section__hint">один кубик бесплатно</span>
            </div>
            <div class="cortex-trait-grid">
              <button
                v-for="trait in set.traits"
                :key="trait.id"
                type="button"
                class="cortex-trait-chip"
                :class="{ 'cortex-trait-chip--selected': isTraitSelected(set.id, trait.id) }"
                @click.left.exact.prevent="toggleTrait(set.id, trait.id)"
              >
                <span class="cortex-die-badge">{{ trait.die }}</span>
                <span>{{ trait.label }}</span>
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
            v-model="manual.paidExtras"
            title="Дополнительные кубики за ОС"
            hint="по 1 ОС за кубик"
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

          <div v-if="angryRelations.length > 0" class="cortex-section__hint">
            Отношения со знаком «злится» уйдут в оппозицию:
            <span v-for="trait in angryRelations" :key="trait.id" class="cortex-chip">
              {{ trait.die }} {{ trait.label }}
            </span>
          </div>
        </template>

        <!-- Шаг 2: результат и выбор кубиков -->
        <template v-else-if="phase === 'result'">
          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Результат броска</h3>
              <span class="cortex-chip">{{ activeFormula }}</span>
            </div>
            <div class="cortex-roll-grid">
              <div
                v-for="entry in rolledDice"
                :key="entry.key"
                class="cortex-roll-die"
                :class="{
                  'cortex-roll-die--hitch': entry.hitch,
                  'cortex-roll-die--total': isInTotal(entry.key),
                  'cortex-roll-die--effect': isEffectKey(entry.key),
                }"
              >
                <div class="cortex-roll-die__head">
                  <span class="cortex-die-badge">{{ entry.die }}</span>
                  <strong class="cortex-roll-die__value">{{ entry.value }}</strong>
                </div>
                <div class="cortex-roll-die__label">{{ entry.label }}</div>
                <div v-if="entry.hitch" class="cortex-section__hint">хитч</div>
                <div v-else-if="currentUsableCount >= 3" class="cortex-roll-die__roles">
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
                </div>
              </div>
            </div>
            <div class="cortex-section__hint">
              Клик «В сумму» / «Эффект» назначает роль кубика. Хитчи в сумму и эффект не идут.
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

            <label class="cortex-checkbox">
              <input
                type="checkbox"
                :checked="thirdTotal"
                :disabled="thirdDisabled"
                @change="toggleThird"
              />
              Третий кубик в сумму (−1 ОС; доступно ОС: {{ availableForThird }})
            </label>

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

            <div v-if="selectionResult.hitches > 0" class="cortex-section__hint">
              Хитчи: {{ selectionResult.hitches }} → +{{ selectionResult.hitches }} ОС игроку<template v-if="doomPoolEnabled">,
              +{{ selectionResult.hitches }}d6 в Doom Pool</template>.
            </div>

            <div class="cortex-section__hint">
              ОС: потрачено {{ ppPreview.spent }}, получено {{ ppPreview.gained }},
              изменение {{ ppPreview.delta >= 0 ? '+' : '' }}{{ ppPreview.delta }}
              → станет {{ Math.max(0, startPlotPoints + ppPreview.delta) }}.
            </div>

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
            {{ phase === 'done' ? 'Закрыть' : 'Отмена' }}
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
            Бросить в чат
          </UButton>
        </div>
      </div>
    </template>
  </UDraggableModal>
</template>
