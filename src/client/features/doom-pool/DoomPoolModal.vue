<script setup>
/**
 * Модалка Doom Pool (опциональная фича мира).
 * Мастер может добавлять d6, забирать нижний кубик (возможность), сливать и
 * делить кубики, сбрасывать пул к 2d6. Игроки видят пул только для чтения.
 */
import { computed, ref, watch } from 'vue';
import { useModalManager } from '@/shared_ui/composables/useModalManager';
import { useSystemRecordsStore } from '@/stores/systemRecordsStore';
import { useSystemSettingsStore } from '@/stores/systemSettingsStore';
import { useWorldStore } from '@/stores/worldStore';
import {
  addDoomDie,
  DEFAULT_DOOM_POOL,
  DOOM_POOL_OWNER_ID,
  DOOM_POOL_SCOPE,
  DOOM_POOL_SETTING_KEY,
  formatDoomPool,
  hasCriticalDoomPool,
  MAX_DOOM_POOL_DICE,
  mergeDoomDice,
  mergeableDoomDice,
  normalizeDoomPool,
  removeDoomDie,
  splitDoomDie,
  takeLowestDoomDie,
} from '../../../shared/index.js';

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

const recordsStore = useSystemRecordsStore();
const settingsStore = useSystemSettingsStore();
const worldStore = useWorldStore();
const { openModal } = useModalManager();

const localDice = ref(null);
const status = ref('');
const error = ref('');

const enabled = computed(() => settingsStore.getValue(DOOM_POOL_SETTING_KEY) === true);
const isGm = computed(() => Boolean(worldStore.isGM));

const recordValue = computed(() => recordsStore.getRecord(DOOM_POOL_SCOPE, DOOM_POOL_OWNER_ID));

const recordDice = computed(() => {
  const value = recordValue.value;

  if (value === undefined) {
    return [...DEFAULT_DOOM_POOL];
  }

  return normalizeDoomPool(value, DEFAULT_DOOM_POOL);
});

const dice = computed(() => localDice.value ?? recordDice.value);
const critical = computed(() => hasCriticalDoomPool(dice.value));
const mergeable = computed(() => mergeableDoomDice(dice.value));
const formatted = computed(() => formatDoomPool(dice.value));

watch(
  recordValue,
  () => {
    localDice.value = null;
  },
  { deep: true },
);

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      localDice.value = null;
      status.value = '';
      error.value = '';
    }
  },
);

function mergeLabel(die) {
  const steps = ['d6', 'd8', 'd10', 'd12'];
  const index = steps.indexOf(die);

  return `2×${die} → ${steps[index + 1]}`;
}

function applyNext(next, message) {
  if (!isGm.value || !Array.isArray(next)) {
    return;
  }

  localDice.value = next;
  status.value = message;
  error.value = '';

  try {
    const currentRecord = recordsStore.getRecord(DOOM_POOL_SCOPE, DOOM_POOL_OWNER_ID);
    const existing = currentRecord && typeof currentRecord === 'object' ? currentRecord : {};
    const outcome = recordsStore.setRecord(
      DOOM_POOL_SCOPE,
      DOOM_POOL_OWNER_ID,
      { ...existing, dice: next },
      'all',
    );

    if (outcome && typeof outcome.then === 'function') {
      outcome.catch((reason) => {
        error.value = reason instanceof Error ? reason.message : 'Не удалось сохранить Doom Pool';
        localDice.value = null;
      });
    }
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Не удалось сохранить Doom Pool';
    localDice.value = null;
  }
}

function addDie() {
  if (dice.value.length >= MAX_DOOM_POOL_DICE) {
    error.value = `Пул заполнен: максимум ${MAX_DOOM_POOL_DICE} кубиков`;
    status.value = '';

    return;
  }

  applyNext(addDoomDie(dice.value, 'd6'), 'Добавлен d6');
}

function removeAt(index) {
  applyNext(removeDoomDie(dice.value, index), 'Кубик убран из пула');
}

function takeLowest() {
  const { pool, die } = takeLowestDoomDie(dice.value);

  if (!die) {
    return;
  }

  applyNext(pool, `Забран нижний кубик: ${die}`);
}

function merge(die) {
  const next = mergeDoomDice(dice.value, die);

  if (next) {
    applyNext(next, `Слияние: 2×${die}`);
  }
}

function splitAt(index) {
  const die = dice.value[index];
  const next = splitDoomDie(dice.value, index);

  if (next) {
    applyNext(next, die === 'd6' ? 'd6 убран из пула' : `Деление ${die}`);
  }
}

function reset() {
  applyNext([...DEFAULT_DOOM_POOL], 'Пул сброшен к 2d6');
}

function openOppositionRoll() {
  openModal('OppositionModal', {});
}

function close() {
  emit('update:open', false);
}
</script>

<template>
  <UDraggableModal
    :open="open"
    title="Doom Pool"
    subtitle="Cortex Prime · опциональное правило"
    :initial-width="620"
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
        <div v-if="!enabled" class="cortex-section">
          <div class="cortex-section__hint">
            Правило Doom Pool выключено в настройках мира мастера.
          </div>
        </div>

        <template v-else>
          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Пул мастера</h3>
              <span class="cortex-chip">{{ formatted }}</span>
            </div>
            <div class="cortex-sheet__grid">
              <div class="cortex-sheet__row">
                <span class="cortex-sheet__label">Кубиков в пуле</span>
                <span class="cortex-sheet__value">{{ dice.length }}</span>
              </div>
              <div class="cortex-sheet__row">
                <span class="cortex-sheet__label">Запись</span>
                <span class="cortex-sheet__value">
                  {{ recordValue === undefined ? 'по умолчанию (не создана)' : 'сохранена' }}
                </span>
              </div>
            </div>

            <div v-if="critical" class="cortex-error">
              В пуле 2d12 — мастер может немедленно завершить сцену и сбросить пул к 2d6.
            </div>

            <div v-if="dice.length === 0" class="cortex-empty">
              Пул пуст.
            </div>
            <div v-else class="cortex-doom-dice">
              <div v-for="(die, index) in dice" :key="`${index}-${die}`" class="cortex-doom-die">
                <span class="cortex-die-badge">{{ die }}</span>
                <div v-if="isGm" class="cortex-doom-die__actions">
                  <button
                    type="button"
                    class="cortex-role-btn"
                    title="Убрать кубик из пула"
                    @click.left.exact.prevent="removeAt(index)"
                  >
                    ×
                  </button>
                  <button
                    type="button"
                    class="cortex-role-btn"
                    title="Разделить кубик (d8 → 2d6; d6 уходит из пула)"
                    @click.left.exact.prevent="splitAt(index)"
                  >
                    ÷
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div v-if="isGm" class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Управление</h3>
              <span class="cortex-section__hint">только мастер</span>
            </div>
            <div class="cortex-doom-actions">
              <UButton
                variant="soft"
                color="error"
                icon="tabler:plus"
                size="xs"
                @click.left.exact.prevent="addDie"
              >
                Добавить d6
              </UButton>
              <UButton
                variant="soft"
                color="neutral"
                icon="tabler:arrow-down"
                size="xs"
                :disabled="dice.length === 0"
                @click.left.exact.prevent="takeLowest"
              >
                Забрать нижний
              </UButton>
              <UButton
                variant="soft"
                color="neutral"
                icon="tabler:refresh"
                size="xs"
                @click.left.exact.prevent="reset"
              >
                Сбросить к 2d6
              </UButton>
            </div>

            <div v-if="mergeable.length > 0" class="cortex-doom-actions">
              <UButton
                v-for="die in mergeable"
                :key="die"
                variant="soft"
                color="primary"
                icon="tabler:arrows-merge"
                size="xs"
                @click.left.exact.prevent="merge(die)"
              >
                {{ mergeLabel(die) }}
              </UButton>
            </div>

            <div class="cortex-section__hint">
              «Забрать нижний» использует возможность за 1 ОС: убирает самый младший кубик пула.
            </div>
          </div>

          <div v-else class="cortex-section__hint">
            Изменять Doom Pool может только мастер.
          </div>
        </template>

        <div v-if="status" class="cortex-section__hint">{{ status }}</div>
        <div v-if="error" class="cortex-error">{{ error }}</div>
      </div>
    </template>

    <template #footer>
      <div class="cortex-sheet__footer">
        <span class="cortex-sheet__status">{{ formatted }}</span>
        <div class="cortex-sheet__actions">
          <UButton
            v-if="isGm && enabled"
            variant="soft"
            color="primary"
            icon="tabler:dice"
            @click.left.exact.prevent="openOppositionRoll"
          >
            Бросить пул
          </UButton>
          <UButton variant="ghost" color="neutral" @click.left.exact.prevent="close">
            Закрыть
          </UButton>
        </div>
      </div>
    </template>
  </UDraggableModal>
</template>
