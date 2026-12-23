<script setup>
/**
 * Лист существа VTTG (конвенционное окно `CreatureSheet`).
 *
 * Существо — лёгкая сущность мастера: 1–4 базовых трейта и заметки, без
 * пресета, Отличий, состояний и личных ОС. Бросок открывает общий роллер,
 * где существо использует ресурс мастера, трейты сцены и состояния цели.
 */
import { computed, onMounted, ref, watch } from 'vue';
import { emitEntityChange } from '@/core/entityUtils';
import { useModalManager } from '@/shared_ui/composables/useModalManager';
import { useWorldStore } from '@/stores/worldStore';
import {
  CREATURE_MAX_TRAITS,
  DEFAULT_CREATURE_DIE,
  DIE_STEPS,
  createDefaultCreature,
  normalizeCreatureSystem,
} from '../../../../rules.js';
import { resolveAssetUrl } from '../../utils/assetUrl.js';
import CortexRollModal from '../../CortexRollModal.vue';

const props = defineProps({
  open: Boolean,
  creatureId: String,
  worldId: String,
  creatures: { type: Array, default: undefined },
  socket: { type: Object, default: null },
  zIndex: Number,
  modalId: String,
  isAdmin: Boolean,
  savedPosition: Object,
  savedSize: Object,
  minimized: Boolean,
  allowMultiple: Boolean,
  positionOffset: Number,
  worldPort: [Number, String],
  initialData: Object,
  draftSave: Function,
});

const emit = defineEmits(['update:open', 'save', 'close', 'bring-to-front', 'update:minimized']);

const modalManager = useModalManager();
const worldStore = useWorldStore();

const clone = (value) => JSON.parse(JSON.stringify(value ?? null));
const newTraitId = () => `creature-trait-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

const draft = ref(null);
const base = ref(null);
const createdId = ref(null);
const saving = ref(false);
const status = ref('');
const statusIsError = ref(false);
const isRollOpen = ref(false);
const portraitFailed = ref(false);

const isReadOnly = computed(() => !props.draftSave && !props.socket);

const creatureList = computed(() => {
  if (Array.isArray(props.creatures)) {
    return props.creatures;
  }

  const fromWorld = worldStore.currentWorld?.creatures;

  return Array.isArray(fromWorld) ? fromWorld : [];
});

const currentId = computed(() => props.creatureId || createdId.value || '');

const creatureFromWorld = computed(() => {
  if (!currentId.value) {
    return null;
  }

  return creatureList.value.find((entry) => entry.id === currentId.value) ?? null;
});

const savedCreature = computed(() => creatureFromWorld.value ?? (base.value?.id ? base.value : null));

function toDraft(creature) {
  const source = clone(creature) ?? {};

  return {
    ...source,
    entityType: 'creature',
    name: typeof source.name === 'string' && source.name.trim() ? source.name : 'Новое существо',
    system: normalizeCreatureSystem(source.system),
  };
}

function cleanForWrite(creature) {
  const copy = clone(creature) ?? {};

  delete copy.ownerId;
  delete copy.ownerIds;

  return copy;
}

function canonical(value) {
  if (Array.isArray(value)) {
    return value.map(canonical);
  }

  if (value && typeof value === 'object') {
    const result = {};

    for (const key of Object.keys(value).sort()) {
      result[key] = canonical(value[key]);
    }

    return result;
  }

  return value;
}

function tracked(creature) {
  if (!creature) {
    return '';
  }

  return JSON.stringify(canonical({
    name: creature.name ?? '',
    system: creature.system ?? {},
  }));
}

const dirty = computed(() => tracked(draft.value) !== tracked(base.value));

function resetState() {
  createdId.value = null;
  status.value = '';
  statusIsError.value = false;
  portraitFailed.value = false;

  const existing = creatureFromWorld.value;

  if (existing) {
    const next = toDraft(existing);

    base.value = clone(next);
    draft.value = clone(next);

    return;
  }

  if (props.initialData) {
    const next = toDraft(props.initialData);

    base.value = clone(next);
    draft.value = clone(next);

    return;
  }

  const next = toDraft(createDefaultCreature());

  next.id = `creature-${crypto.randomUUID()}`;
  base.value = null;
  draft.value = next;
}

onMounted(() => {
  if (props.open) {
    resetState();
  }
});

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      resetState();
    }
  },
);

watch(
  () => props.creatureId,
  (id) => {
    if (props.open && id !== createdId.value) {
      resetState();
    }
  },
);

watch(
  creatureFromWorld,
  (creature) => {
    if (!creature || saving.value || dirty.value) {
      return;
    }

    const next = toDraft(creature);

    base.value = clone(next);
    draft.value = clone(next);
  },
  { deep: true },
);

const system = computed(() => draft.value?.system ?? {});
const traits = computed(() => (Array.isArray(system.value.traits) ? system.value.traits : []));

const portraitUrl = computed(() => {
  const path = draft.value?.avatar || draft.value?.token?.imageUrl || '';
  const port = Number(props.worldPort ?? worldStore.currentWorld?.port) || undefined;

  return resolveAssetUrl(path, port);
});

const showPortrait = computed(() => Boolean(portraitUrl.value) && !portraitFailed.value);

watch(portraitUrl, () => {
  portraitFailed.value = false;
});

function updateTrait(index, patch) {
  if (!draft.value) {
    return;
  }

  draft.value.system.traits = traits.value.map((trait, i) => (
    i === index ? { ...trait, ...patch } : trait
  ));
}

function addTrait() {
  if (!draft.value || traits.value.length >= CREATURE_MAX_TRAITS) {
    return;
  }

  draft.value.system.traits = [
    ...traits.value,
    { id: newTraitId(), label: '', die: DEFAULT_CREATURE_DIE },
  ];
}

function removeTrait(index) {
  if (!draft.value || traits.value.length <= 1) {
    return;
  }

  draft.value.system.traits = traits.value.filter((_, i) => i !== index);
}

function close() {
  emit('update:open', false);
  emit('close');
}

function openRoll() {
  if (!savedCreature.value) {
    status.value = 'Сначала сохраните существо';
    statusIsError.value = true;

    return;
  }

  if (dirty.value) {
    status.value = 'Сохраните существо перед броском';
    statusIsError.value = true;

    return;
  }

  status.value = '';
  statusIsError.value = false;
  isRollOpen.value = true;
}

async function save() {
  if (!draft.value || saving.value || isReadOnly.value) {
    return;
  }

  const name = String(draft.value.name ?? '').trim();

  if (!name) {
    status.value = 'Укажите имя существа';
    statusIsError.value = true;

    return;
  }

  draft.value.name = name;
  status.value = '';
  statusIsError.value = false;
  saving.value = true;

  try {
    const payload = cleanForWrite(toDraft(draft.value));

    if (props.draftSave) {
      props.draftSave(payload);
      base.value = clone(payload);
      draft.value = clone(payload);
      status.value = 'Сохранено';
      emit('save', payload);

      return;
    }

    const isCreating = !props.creatureId && !createdId.value;

    if (isCreating) {
      if (!props.socket) {
        throw new Error('Нет соединения с миром');
      }

      const id = payload.id || `creature-${crypto.randomUUID()}`;

      payload.id = id;
      payload.entityType = 'creature';
      draft.value.id = id;
      props.socket.emit('creature:created', payload);
      base.value = clone(payload);
      draft.value = clone(payload);
      createdId.value = id;

      if (props.modalId) {
        modalManager.updateModalProps?.(props.modalId, { creatureId: id });
      }

      emit('save', payload);
      status.value = 'Существо создано';

      return;
    }

    if (!props.socket) {
      throw new Error('Нет соединения с миром');
    }

    const currentBase = base.value ?? draft.value;
    const outcome = await emitEntityChange(
      props.socket,
      cleanForWrite(currentBase),
      payload,
    );

    if (outcome?.ok) {
      base.value = clone(payload);
      draft.value = clone(payload);
      status.value = 'Сохранено';
      emit('save', payload);
    } else {
      status.value = `Не удалось сохранить${outcome?.reason ? `: ${outcome.reason}` : ''}`;
      statusIsError.value = true;
    }
  } catch (error) {
    status.value = error instanceof Error ? error.message : 'Ошибка сохранения';
    statusIsError.value = true;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <UDraggableModal
    :open="open"
    :title="draft?.name || 'Существо'"
    subtitle="Cortex Prime · Существо"
    :z-index="zIndex"
    :modal-id="modalId"
    :saved-position="savedPosition"
    :saved-size="savedSize"
    :minimized="minimized"
    :initial-width="720"
    initial-height="80vh"
    @update:open="emit('update:open', $event)"
    @update:minimized="emit('update:minimized', $event)"
    @bring-to-front="emit('bring-to-front')"
  >
    <template #body>
      <div v-if="!draft" class="cortex-sheet">
        <div class="cortex-empty">Существо не найдено.</div>
      </div>

      <div v-else class="cortex-sheet">
        <div class="cortex-section">
          <div class="cortex-hero">
            <div class="cortex-portrait">
              <img
                v-if="showPortrait"
                :src="portraitUrl"
                alt="Портрет существа"
                class="cortex-portrait__img"
                @error="portraitFailed = true"
              />
              <UIcon v-else name="tabler:paw" class="cortex-portrait__icon" />
            </div>

            <div class="cortex-hero__body">
              <div class="cortex-sheet__grid">
                <div class="cortex-sheet__row">
                  <label class="cortex-sheet__label" for="cortex-creature-name">Имя существа</label>
                  <UInput
                    id="cortex-creature-name"
                    v-model="draft.name"
                    icon="tabler:paw"
                    class="cortex-control"
                    :disabled="isReadOnly"
                  />
                </div>
                <div class="cortex-sheet__row">
                  <span class="cortex-sheet__label">Ресурс</span>
                  <span class="cortex-sheet__value">Doom Pool / ОС мастера</span>
                </div>
              </div>
              <div class="cortex-section__hint">
                Существо не имеет личных ОС и состояний: в броске ему доступны 1–{{ CREATURE_MAX_TRAITS }}
                базовых трейта, трейты сцены, состояния цели и ресурс мастера.
              </div>
            </div>
          </div>
        </div>

        <div class="cortex-section">
          <div class="cortex-section__head">
            <h3 class="cortex-section__title">Базовые трейты</h3>
            <span class="cortex-chip">{{ traits.length }} / {{ CREATURE_MAX_TRAITS }}</span>
          </div>
          <div class="cortex-section__hint">
            Все базовые трейты существа бесплатны в пуле; подписи без названия в бросок не попадают.
          </div>

          <div v-if="traits.length === 0" class="cortex-empty">
            Трейтов пока нет.
          </div>

          <div v-for="(trait, index) in traits" :key="trait.id" class="cortex-row">
            <div class="cortex-row__grow">
              <UInput
                :model-value="trait.label"
                :placeholder="`Трейт ${index + 1}`"
                class="cortex-control"
                :disabled="isReadOnly"
                @update:model-value="updateTrait(index, { label: $event })"
              />
            </div>
            <div class="cortex-row__fixed">
              <select
                class="cortex-select"
                :value="trait.die"
                aria-label="Кубик трейта"
                :disabled="isReadOnly"
                @change="updateTrait(index, { die: $event.target.value })"
              >
                <option v-for="die in DIE_STEPS" :key="die" :value="die">{{ die }}</option>
              </select>
            </div>
            <div class="cortex-row__fixed">
              <UButton
                variant="ghost"
                color="error"
                icon="tabler:trash"
                aria-label="Удалить трейт"
                :disabled="isReadOnly || traits.length <= 1"
                @click.left.exact.prevent="removeTrait(index)"
              />
            </div>
          </div>

          <div>
            <UButton
              variant="soft"
              color="neutral"
              icon="tabler:plus"
              size="xs"
              :disabled="isReadOnly || traits.length >= CREATURE_MAX_TRAITS"
              @click.left.exact.prevent="addTrait"
            >
              Добавить трейт
            </UButton>
          </div>
        </div>

        <div class="cortex-section">
          <div class="cortex-section__head">
            <h3 class="cortex-section__title">Заметки</h3>
          </div>
          <UTextarea v-model="draft.system.notes" :rows="4" :disabled="isReadOnly" class="cortex-control" />
        </div>
      </div>
    </template>

    <template #footer>
      <div class="cortex-sheet__footer">
        <span
          class="cortex-sheet__status"
          :class="{ 'cortex-sheet__status--error': statusIsError }"
        >
          {{ status }}
        </span>
        <div class="cortex-sheet__actions">
          <UButton
            v-if="!isReadOnly"
            variant="soft"
            color="primary"
            icon="tabler:dice"
            @click.left.exact.prevent="openRoll"
          >
            Бросить пул
          </UButton>
          <UButton variant="ghost" color="neutral" @click.left.exact.prevent="close">
            Закрыть
          </UButton>
          <UButton
            v-if="!isReadOnly"
            color="primary"
            icon="tabler:device-floppy"
            :loading="saving"
            @click.left.exact.prevent="save"
          >
            Сохранить
          </UButton>
        </div>
      </div>
    </template>
  </UDraggableModal>

  <CortexRollModal
    v-model:open="isRollOpen"
    :creature="savedCreature"
    :socket="props.socket"
  />
</template>
