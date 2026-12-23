<script setup>
/**
 * Трейты текущей сцены: мастер добавляет и редактирует («Пожар 1d8»,
 * «Толпа крестьян 2d6»), игроки смотрят. Хранится записью сцены
 * `scene:<id>` с видимостью `all`.
 */
import { computed, ref, watch } from 'vue';
import { useModalManager } from '@/shared_ui/composables/useModalManager';
import { useSystemRecordsStore } from '@/stores/systemRecordsStore';
import { useWorldStore } from '@/stores/worldStore';
import {
  DIE_STEPS,
  SCENE_TRAITS_OWNER_ID,
  SCENE_TRAIT_MAX_COUNT,
  buildSceneRecordScope,
  normalizeSceneTraits,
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
  compact: Boolean,
});

const emit = defineEmits(['update:open', 'bring-to-front', 'update:minimized']);

const { openModal } = useModalManager();
const recordsStore = useSystemRecordsStore();
const worldStore = useWorldStore();

const draft = ref([]);
const saving = ref(false);
const status = ref('');
const error = ref('');

const isGm = computed(() => Boolean(worldStore.isGM));
const currentScene = computed(() => worldStore.currentScene ?? null);
const sceneId = computed(() => currentScene.value?.id ?? null);
const sceneName = computed(() => currentScene.value?.name ?? '');
const scope = computed(() => buildSceneRecordScope(sceneId.value));
const recordValue = computed(() => (
  scope.value ? recordsStore.getRecord(scope.value, SCENE_TRAITS_OWNER_ID) : undefined
));
const recordTraits = computed(() => normalizeSceneTraits(recordValue.value).traits);
const countOptions = Array.from({ length: SCENE_TRAIT_MAX_COUNT }, (_, index) => index + 1);

function newId() {
  return `scene-trait-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function cloneTraits(list) {
  return (list ?? []).map((item) => ({ ...item }));
}

function resetDraft() {
  draft.value = cloneTraits(recordTraits.value);
  saving.value = false;
  status.value = '';
  error.value = '';
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      resetDraft();
    }
  },
  { immediate: true },
);

watch(sceneId, () => {
  if (props.open) {
    resetDraft();
  }
});

function openFull() {
  openModal('SceneTraitsModal', {});
}

function addTrait() {
  if (!isGm.value) {
    return;
  }

  draft.value = [
    ...draft.value,
    { id: newId(), label: '', die: 'd6', count: 1 },
  ];
  status.value = '';
}

function updateTrait(index, patch) {
  draft.value = draft.value.map((item, i) => (i === index ? { ...item, ...patch } : item));
  status.value = '';
}

function removeTrait(index) {
  if (!isGm.value) {
    return;
  }

  draft.value = draft.value.filter((_, i) => i !== index);
  status.value = '';
}

async function save() {
  if (!isGm.value || !scope.value || saving.value) {
    return;
  }

  saving.value = true;
  status.value = '';
  error.value = '';

  try {
    const traits = normalizeSceneTraits({ traits: draft.value }).traits;
    const existing = recordValue.value && typeof recordValue.value === 'object'
      ? recordValue.value
      : {};
    const outcome = recordsStore.setRecord(
      scope.value,
      SCENE_TRAITS_OWNER_ID,
      { ...existing, traits },
      'all',
    );

    if (outcome && typeof outcome.then === 'function') {
      await outcome;
    }

    draft.value = cloneTraits(traits);
    status.value = traits.length > 0 ? 'Сохранено' : 'Трейты сцены очищены';
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Не удалось сохранить трейты сцены';
  } finally {
    saving.value = false;
  }
}

function close() {
  emit('update:open', false);
}
</script>

<template>
  <UDraggableModal
    :open="open"
    title="Трейты сцены"
    :subtitle="sceneName ? `Сцена: ${sceneName}` : 'Сцена не выбрана'"
    :initial-width="compact ? 300 : 680"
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
      <div v-if="compact" class="cortex-sheet cortex-scene-traits-panel">
        <div v-if="!currentScene" class="cortex-empty">
          Сцена не выбрана.
        </div>

        <div v-else-if="recordTraits.length === 0" class="cortex-empty">
          У сцены пока нет трейтов.
        </div>

        <template v-else>
          <div
            v-for="trait in recordTraits"
            :key="trait.id"
            class="cortex-scene-traits-panel__row"
          >
            <span class="cortex-scene-traits-panel__label">{{ trait.label }}</span>
            <span class="cortex-chip">{{ trait.count }}{{ trait.die }}</span>
          </div>
        </template>
      </div>

      <div v-else class="cortex-sheet">
        <div v-if="!currentScene" class="cortex-section">
          <div class="cortex-section__hint">
            Откройте сцену, чтобы задать её трейты. Трейты принадлежат своей сцене
            и удаляются вместе с ней.
          </div>
        </div>

        <template v-else>
          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Трейты сцены</h3>
              <span class="cortex-chip">{{ recordTraits.length }}</span>
            </div>
            <div class="cortex-section__hint">
              Пример: «Пожар» d8, «Толпа крестьян» 2d6. В бросках выбранный трейт
              добавляет кубики в пул бесплатно.
            </div>

            <template v-if="!isGm">
              <div v-if="recordTraits.length === 0" class="cortex-empty">
                У сцены пока нет трейтов.
              </div>
              <div v-for="trait in recordTraits" :key="trait.id" class="cortex-row">
                <div class="cortex-row__grow">
                  <span class="cortex-sheet__value">{{ trait.label }}</span>
                </div>
                <div class="cortex-row__fixed">
                  <span class="cortex-chip">{{ trait.count }}{{ trait.die }}</span>
                </div>
              </div>
            </template>

            <template v-else>
              <div v-if="draft.length === 0" class="cortex-empty">
                Трейтов пока нет. Добавьте первый.
              </div>
              <div v-for="(trait, index) in draft" :key="trait.id" class="cortex-row">
                <div class="cortex-row__grow">
                  <UInput
                    :model-value="trait.label"
                    placeholder="Название трейта"
                    class="cortex-control"
                    @update:model-value="updateTrait(index, { label: $event })"
                  />
                </div>
                <div class="cortex-row__fixed">
                  <select
                    class="cortex-select"
                    :value="trait.die"
                    aria-label="Кубик трейта"
                    @change="updateTrait(index, { die: $event.target.value })"
                  >
                    <option v-for="die in DIE_STEPS" :key="die" :value="die">{{ die }}</option>
                  </select>
                </div>
                <div class="cortex-row__fixed">
                  <select
                    class="cortex-select"
                    :value="trait.count"
                    aria-label="Количество кубиков"
                    @change="updateTrait(index, { count: Number($event.target.value) })"
                  >
                    <option v-for="count in countOptions" :key="count" :value="count">
                      ×{{ count }}
                    </option>
                  </select>
                </div>
                <div class="cortex-row__fixed">
                  <UButton
                    variant="ghost"
                    color="error"
                    icon="tabler:trash"
                    aria-label="Удалить трейт"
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
                  @click.left.exact.prevent="addTrait"
                >
                  Добавить трейт
                </UButton>
              </div>
            </template>
          </div>

          <div v-if="!isGm" class="cortex-section__hint">
            Изменять трейты сцены может только мастер.
          </div>
        </template>

        <div v-if="status" class="cortex-section__hint">{{ status }}</div>
        <div v-if="error" class="cortex-error">{{ error }}</div>
      </div>
    </template>

    <template #footer>
      <div v-if="compact" class="cortex-sheet__footer cortex-scene-traits-panel__footer">
        <UButton
          v-if="isGm && currentScene"
          variant="soft"
          color="primary"
          icon="tabler:pencil"
          size="xs"
          @click.left.exact.prevent="openFull"
        >
          Редактировать
        </UButton>
        <UButton
          variant="ghost"
          color="neutral"
          size="xs"
          @click.left.exact.prevent="close"
        >
          Скрыть
        </UButton>
      </div>
      <div v-else class="cortex-sheet__footer">
        <span class="cortex-sheet__status">
          {{ isGm && currentScene ? 'Только мастер' : '' }}
        </span>
        <div class="cortex-sheet__actions">
          <UButton
            v-if="isGm && currentScene"
            variant="soft"
            color="primary"
            icon="tabler:device-floppy"
            :loading="saving"
            @click.left.exact.prevent="save"
          >
            Сохранить
          </UButton>
          <UButton variant="ghost" color="neutral" @click.left.exact.prevent="close">
            Закрыть
          </UButton>
        </div>
      </div>
    </template>
  </UDraggableModal>
</template>
