<script setup>
/**
 * Лист персонажа Cortex Prime.
 *
 * Общие поля (имя, пресет, ОС, заметки) + секции выбранного пресета из
 * клиентского реестра пресетов. Роллер и Doom Pool — отдельные модалки.
 */
import { computed, ref, watch } from 'vue';
import { emitEntityChange } from '@/core/entityUtils';
import { useModalManager } from '@/shared_ui/composables/useModalManager';
import { useSystemRecordsStore } from '@/stores/systemRecordsStore';
import { useWorldStore } from '@/stores/worldStore';
import {
  getPreset,
  listPresets,
  normalizeActorSystem,
  WORLD_PRESET_ID,
} from '../../rules.js';
import { getPresetSections } from './presets/index.js';
import { readStoredWorldPreset } from './features/world/worldPresetRecord.js';
import { resolveAssetUrl } from './utils/assetUrl.js';
import ActorSummaryView from './features/actor-visibility/ActorSummaryView.vue';
import { resolveActorViewMode } from './features/actor-visibility/actorVisibility.js';
import CortexRollModal from './CortexRollModal.vue';

const props = defineProps({
  open: Boolean,
  actorId: String,
  actorType: String,
  defaultActor: Object,
  worldId: String,
  actors: { type: Array, default: () => [] },
  socket: { type: Object, default: null },
  modalId: String,
  zIndex: Number,
  savedPosition: Object,
  savedSize: Object,
  minimized: Boolean,
  isAdmin: Boolean,
  users: { type: Array, default: () => [] },
  worldPort: [String, Number],
});

const emit = defineEmits(['update:open', 'save', 'close', 'bring-to-front', 'update:minimized']);

const modalManager = useModalManager();
const recordsStore = useSystemRecordsStore();
const worldStore = useWorldStore();

const isGm = computed(() => Boolean(worldStore.isGM));
const currentUserId = computed(
  () => worldStore.currentUser?.id ?? worldStore.connectionState?.loggedAsUserId ?? null,
);

const clone = (value) => JSON.parse(JSON.stringify(value ?? null));

/**
 * Контейнеры system, которых могло не быть у старых актёров до появления
 * новых пресетов/состояний. Их отправляем как `set` целиком: сервер не
 * применяет вложенные операции к отсутствующему ключу.
 */
const MIGRATION_CONTAINER_KEYS = [
  'states',
  'customSets',
  'worldFixedSets',
  'worldOpenSets',
  'worldFields',
  'worldTrackers',
  'worldLists',
  'worldStateValues',
  'worldCustomStates',
];

const worldPreset = computed(() => readStoredWorldPreset(recordsStore));

const draft = ref(null);
const base = ref(null);
const createdId = ref(null);
const saving = ref(false);
const status = ref('');
const statusIsError = ref(false);
const isRollOpen = ref(false);

const presetOptions = computed(() => {
  const options = listPresets(worldPreset.value);

  if (draft.value?.system?.preset === WORLD_PRESET_ID && !worldPreset.value) {
    options.push({ id: WORLD_PRESET_ID, label: 'Пресет мира (не задан)' });
  }

  return options;
});

const actorFromWorld = computed(() => {
  const id = props.actorId || createdId.value;

  return id ? props.actors?.find((entry) => entry.id === id) ?? null : null;
});

/**
 * Полный лист — мастеру и владельцу; остальным — публичный read-only
 * (Отличия, трейт-сеты и состояния) либо только состояния при закрытом листе.
 * Новый несохранённый персонаж всегда редактируется.
 */
const viewMode = computed(() => {
  const actor = actorFromWorld.value;

  if (!actor) {
    return 'full';
  }

  return resolveActorViewMode(actor, {
    isGM: isGm.value,
    userId: currentUserId.value,
  });
});

function toDraft(actor) {
  const source = clone(actor) ?? {};
  const actorType = source.actorType || props.actorType || 'character';

  return {
    ...source,
    entityType: 'actor',
    actorType,
    name: typeof source.name === 'string' && source.name.trim() ? source.name : 'Новый персонаж',
    system: normalizeActorSystem(source.system, { worldPreset: worldPreset.value }),
  };
}

function cleanForWrite(actor) {
  const copy = clone(actor) ?? {};

  delete copy.ownerId;
  delete copy.ownerIds;

  return copy;
}

/** Приводит объект к каноническому виду (порядок ключей не важен). */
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

function tracked(actor) {
  if (!actor) {
    return '';
  }

  return JSON.stringify(canonical({
    name: actor.name ?? '',
    system: actor.system ?? {},
  }));
}

const dirty = computed(() => tracked(draft.value) !== tracked(base.value));

function resetFromWorld(actor) {
  const next = toDraft(actor);

  base.value = clone(next);
  draft.value = clone(next);
}

if (actorFromWorld.value) {
  resetFromWorld(actorFromWorld.value);
} else if (props.defaultActor) {
  base.value = null;
  draft.value = toDraft(props.defaultActor);
} else {
  base.value = null;
  draft.value = toDraft({ system: {} });
}

watch(
  actorFromWorld,
  (actor) => {
    if (!actor || saving.value) {
      return;
    }

    if (!dirty.value) {
      resetFromWorld(actor);
    }
  },
  { deep: true },
);

const system = computed(() => draft.value?.system ?? {});
const preset = computed(() => getPreset(system.value.preset, worldPreset.value));
const presetSections = computed(() => getPresetSections(system.value.preset));

watch(worldPreset, (next) => {
  if (!draft.value || draft.value.system?.preset !== WORLD_PRESET_ID) {
    return;
  }

  draft.value.system = normalizeActorSystem(draft.value.system, { worldPreset: next });
});

const portraitFailed = ref(false);
const portraitUrl = computed(() => {
  const data = actorFromWorld.value ?? draft.value;
  const path = data?.avatar || data?.token?.imageUrl || '';

  return resolveAssetUrl(path, props.worldPort);
});
const showPortrait = computed(() => Boolean(portraitUrl.value) && !portraitFailed.value);

watch(portraitUrl, () => {
  portraitFailed.value = false;
});

function setPreset(event) {
  if (!draft.value) {
    return;
  }

  const presetId = event.target.value;

  draft.value.system = normalizeActorSystem(
    { ...draft.value.system, preset: presetId },
    { worldPreset: worldPreset.value },
  );
}

function close() {
  emit('update:open', false);
}

function openRoll() {
  if (viewMode.value !== 'full') {
    return;
  }

  if (!actorFromWorld.value) {
    status.value = 'Сначала сохраните персонажа';
    statusIsError.value = true;

    return;
  }

  if (dirty.value) {
    status.value = 'Сохраните лист перед броском';
    statusIsError.value = true;

    return;
  }

  status.value = '';
  statusIsError.value = false;
  isRollOpen.value = true;
}

async function save() {
  if (!draft.value || saving.value || viewMode.value !== 'full') {
    return;
  }

  const name = String(draft.value.name ?? '').trim();

  if (!name) {
    status.value = 'Укажите имя персонажа';
    statusIsError.value = true;

    return;
  }

  draft.value.name = name;
  status.value = '';
  statusIsError.value = false;
  saving.value = true;

  try {
    const payload = cleanForWrite(toDraft(draft.value));
    const isCreating = !props.actorId && !createdId.value;

    if (isCreating) {
      const id = payload.id || `actor-${crypto.randomUUID()}`;

      payload.id = id;
      draft.value.id = id;

      if (!props.socket) {
        throw new Error('Нет соединения с миром');
      }

      props.socket.emit('actor:created', payload);

      base.value = clone(payload);
      draft.value = clone(payload);
      createdId.value = id;

      if (props.modalId) {
        modalManager.updateModalProps?.(props.modalId, { actorId: id });
      }

      emit('save', payload);
      status.value = 'Персонаж создан';
    } else {
      if (!props.socket) {
        throw new Error('Нет соединения с миром');
      }

      const currentBase = base.value ?? draft.value;
      const patchBase = cleanForWrite(currentBase);

      // Старые актёры могли быть сохранены до появления новых контейнеров
      // системы (состояния, мировой пресет и т.п.): сервер не применяет
      // вложенные операции к отсутствующему ключу. Эти поля отправляем как
      // `set` целиком, чтобы патч работал и для старых данных.
      if (patchBase.system && typeof patchBase.system === 'object') {
        const patchSystem = { ...patchBase.system };

        for (const key of MIGRATION_CONTAINER_KEYS) {
          delete patchSystem[key];
        }

        patchBase.system = patchSystem;
      }

      const outcome = await emitEntityChange(
        props.socket,
        patchBase,
        payload,
      );

      if (outcome?.ok) {
        base.value = clone(payload);
        draft.value = clone(payload);
        status.value = 'Сохранено';
      } else {
        status.value = `Не удалось сохранить${outcome?.reason ? `: ${outcome.reason}` : ''}`;
        statusIsError.value = true;
      }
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
    :title="draft?.name || 'Персонаж'"
    subtitle="Cortex Prime"
    :z-index="zIndex"
    :modal-id="modalId"
    :saved-position="savedPosition"
    :saved-size="savedSize"
    :minimized="minimized"
    :initial-width="920"
    initial-height="85vh"
    @update:open="emit('update:open', $event)"
    @update:minimized="emit('update:minimized', $event)"
    @bring-to-front="emit('bring-to-front')"
  >
    <template #body>
      <ActorSummaryView
        v-if="draft && viewMode !== 'full'"
        :actor="actorFromWorld"
        :mode="viewMode"
        :world-preset="worldPreset"
        :world-port="props.worldPort"
      />
      <div v-else-if="draft" class="cortex-sheet">
        <div class="cortex-section">
          <div class="cortex-hero">
            <div class="cortex-portrait">
              <img
                v-if="showPortrait"
                :src="portraitUrl"
                alt="Портрет персонажа"
                class="cortex-portrait__img"
                @error="portraitFailed = true"
              />
              <UIcon v-else name="tabler:user" class="cortex-portrait__icon" />
            </div>

            <div class="cortex-hero__body">
              <div class="cortex-sheet__grid">
                <div class="cortex-sheet__row">
                  <label class="cortex-sheet__label" for="cortex-actor-name">Имя персонажа</label>
                  <UInput
                    id="cortex-actor-name"
                    v-model="draft.name"
                    icon="tabler:user"
                    class="cortex-control"
                  />
                </div>
                <div class="cortex-sheet__row">
                  <label class="cortex-sheet__label" for="cortex-actor-preset">Пресет</label>
                  <select
                    id="cortex-actor-preset"
                    class="cortex-select"
                    :value="system.preset"
                    @change="setPreset"
                  >
                    <option v-for="option in presetOptions" :key="option.id" :value="option.id">
                      {{ option.label }}
                    </option>
                  </select>
                </div>
              </div>

              <div class="cortex-sheet__grid">
                <div v-if="!system.isNpc" class="cortex-sheet__row">
                  <label class="cortex-sheet__label" for="cortex-actor-pp">Очки сюжета (ОС)</label>
                  <UInputNumber
                    id="cortex-actor-pp"
                    v-model="draft.system.plotPoints"
                    :min="0"
                    :step="1"
                  />
                </div>
                <div v-else class="cortex-sheet__row">
                  <span class="cortex-sheet__label">Ресурс</span>
                  <span class="cortex-sheet__value">НПЦ: Doom Pool / ОС мастера</span>
                </div>
                <div class="cortex-sheet__row">
                  <span class="cortex-sheet__label">Текущий пресет</span>
                  <span class="cortex-sheet__value">
                    {{ preset.label }}
                    <span v-if="system.isNpc" class="cortex-chip cortex-chip--npc">НПЦ</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <component :is="presetSections" :system="draft.system" :world-preset="worldPreset" />

        <div class="cortex-section">
          <div class="cortex-section__head">
            <h3 class="cortex-section__title">Заметки</h3>
          </div>
          <UTextarea v-model="draft.system.notes" :rows="4" class="cortex-control" />
        </div>
      </div>
    </template>

    <template #footer>
      <div class="cortex-sheet__footer">
        <span
          v-if="viewMode === 'full'"
          class="cortex-sheet__status"
          :class="{ 'cortex-sheet__status--error': statusIsError }"
        >
          {{ status }}
        </span>
        <span v-else />
        <div class="cortex-sheet__actions">
          <UButton
            v-if="viewMode === 'full'"
            variant="soft"
            color="primary"
            icon="tabler:dice"
            @click.left.exact.prevent="openRoll"
          >
            Бросить пул
          </UButton>
          <UButton
            variant="ghost"
            color="neutral"
            @click.left.exact.prevent="close"
          >
            Закрыть
          </UButton>
          <UButton
            v-if="viewMode === 'full'"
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
    :actor="actorFromWorld"
    :socket="props.socket"
  />
</template>
