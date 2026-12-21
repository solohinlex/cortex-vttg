<script setup>
/**
 * Лист персонажа Cortex Prime (M1).
 *
 * Универсальное ядро: ОС, заметки, пользовательские трейт-сеты (пресет custom).
 * Пресет «Нефритовая Империя»: профиль, трекер ступени, отличия, первоэлементы
 * с помощником циклов у-син, открытые трейт-сеты, отношения, техники,
 * расходники и порча.
 */
import { computed, ref, watch } from 'vue';
import { emitEntityChange } from '@/core/entityUtils';
import { useModalManager } from '@/shared_ui/composables/useModalManager';
import { DIE_STEPS, normalizeActorSystem } from '../../rules.js';
import {
  CULTIVATION_STEPS,
  OPEN_TRAIT_SETS,
  PATHS,
  PRESET_ID,
  PRESET_LABEL,
  STEP_TRACK_CELLS,
} from '../../presets/jade-empire.js';
import ConsumablesEditor from './components/ConsumablesEditor.vue';
import CorruptionEditor from './components/CorruptionEditor.vue';
import ElementsEditor from './components/ElementsEditor.vue';
import RelationsEditor from './components/RelationsEditor.vue';
import TechniquesEditor from './components/TechniquesEditor.vue';
import TraitListEditor from './components/TraitListEditor.vue';
import TraitSetsEditor from './components/TraitSetsEditor.vue';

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

const clone = (value) => JSON.parse(JSON.stringify(value ?? null));
const trackCells = Array.from({ length: STEP_TRACK_CELLS }, (_, index) => index + 1);

const draft = ref(null);
const base = ref(null);
const createdId = ref(null);
const saving = ref(false);
const status = ref('');
const statusIsError = ref(false);

const actorFromWorld = computed(() => {
  const id = props.actorId || createdId.value;

  return id ? props.actors?.find((entry) => entry.id === id) ?? null : null;
});

function toDraft(actor) {
  const source = clone(actor) ?? {};
  const actorType = source.actorType || props.actorType || 'character';

  return {
    ...source,
    entityType: 'actor',
    actorType,
    name: typeof source.name === 'string' && source.name.trim() ? source.name : 'Новый персонаж',
    system: normalizeActorSystem(source.system),
  };
}

function cleanForWrite(actor) {
  const copy = clone(actor) ?? {};

  delete copy.ownerId;
  delete copy.ownerIds;

  return copy;
}

function tracked(actor) {
  if (!actor) {
    return '';
  }

  return JSON.stringify({ name: actor.name ?? '', system: actor.system ?? {} });
}

const dirty = computed(() => tracked(draft.value) !== tracked(base.value));

function resetFromWorld(actor) {
  base.value = clone(actor);
  draft.value = toDraft(actor);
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

    // После создания/сохранения или при внешнем обновлении, пока черновик
    // чистый, подтягиваем свежую сущность мира.
    if (!dirty.value) {
      resetFromWorld(actor);
    }
  },
  { deep: true },
);

const system = computed(() => draft.value?.system ?? {});
const isJadeEmpire = computed(() => system.value.preset === PRESET_ID);
const presetLabel = computed(() => (isJadeEmpire.value ? PRESET_LABEL : 'Универсальный Cortex'));
const currentStep = computed(
  () => CULTIVATION_STEPS.find((step) => step.key === system.value.step) ?? CULTIVATION_STEPS[0],
);

function setPreset(event) {
  if (!draft.value) {
    return;
  }

  const preset = event.target.value;
  const current = draft.value.system ?? {};

  if (preset === PRESET_ID) {
    draft.value.system = normalizeActorSystem({ ...current, preset: PRESET_ID });
  } else {
    const customSets = Array.isArray(current.customSets) && current.customSets.length > 0
      ? current.customSets
      : [{ id: 'set-1', label: 'Трейт-сет 1', traits: [] }];

    draft.value.system = normalizeActorSystem({
      ...current,
      preset: 'custom',
      customSets,
    });
  }
}

function setStepTrack(cell) {
  if (!draft.value) {
    return;
  }

  const current = Number(draft.value.system.stepTrack) || 0;

  draft.value.system.stepTrack = current === cell ? cell - 1 : cell;
}

function updateDistinction(index, patch) {
  if (!draft.value) {
    return;
  }

  const list = draft.value.system.distinctions ?? [];

  draft.value.system.distinctions = list.map((entry, i) => (
    i === index ? { ...entry, ...patch } : entry
  ));
}

function close() {
  emit('update:open', false);
}

async function save() {
  if (!draft.value || saving.value) {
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
      const outcome = await emitEntityChange(
        props.socket,
        cleanForWrite(currentBase),
        payload,
      );

      if (outcome?.ok) {
        base.value = clone(payload);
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
      <div v-if="draft" class="cortex-sheet">
        <!-- Основное -->
        <div class="cortex-section">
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
                <option :value="PRESET_ID">{{ PRESET_LABEL }}</option>
                <option value="custom">Универсальный Cortex</option>
              </select>
            </div>
          </div>

          <div class="cortex-sheet__grid">
            <div class="cortex-sheet__row">
              <label class="cortex-sheet__label" for="cortex-actor-pp">Очки сюжета (ОС)</label>
              <UInputNumber
                id="cortex-actor-pp"
                v-model="draft.system.plotPoints"
                :min="0"
                :step="1"
              />
            </div>
            <div class="cortex-sheet__row">
              <span class="cortex-sheet__label">Текущий пресет</span>
              <span class="cortex-sheet__value">{{ presetLabel }}</span>
            </div>
          </div>
        </div>

        <!-- Пресет «Нефритовая Империя» -->
        <template v-if="isJadeEmpire">
          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Путь и совершенствование</h3>
              <span class="cortex-chip">{{ currentStep.label }} · {{ currentStep.die }}</span>
            </div>

            <div class="cortex-sheet__grid cortex-sheet__grid--three">
              <div class="cortex-sheet__row">
                <label class="cortex-sheet__label" for="cortex-path">Путь</label>
                <select id="cortex-path" v-model="system.path" class="cortex-select">
                  <option v-for="path in PATHS" :key="path.key" :value="path.key">
                    {{ path.label }}
                  </option>
                </select>
              </div>
              <div class="cortex-sheet__row">
                <label class="cortex-sheet__label" for="cortex-step">Ступень</label>
                <select id="cortex-step" v-model="system.step" class="cortex-select">
                  <option v-for="step in CULTIVATION_STEPS" :key="step.key" :value="step.key">
                    {{ step.label }} ({{ step.die }})
                  </option>
                </select>
              </div>
              <div class="cortex-sheet__row">
                <label class="cortex-sheet__label" for="cortex-magic-cap">Потолок магии</label>
                <select id="cortex-magic-cap" v-model="system.magicCap" class="cortex-select">
                  <option v-for="die in DIE_STEPS" :key="die" :value="die">{{ die }}</option>
                </select>
              </div>
            </div>

            <div class="cortex-sheet__row">
              <label class="cortex-sheet__label" for="cortex-practice">Практика ступени</label>
              <UInput
                id="cortex-practice"
                v-model="system.practice"
                placeholder="Что практикую / чего избегаю"
                class="cortex-control"
              />
            </div>

            <div class="cortex-sheet__row">
              <span class="cortex-sheet__label">
                Трекер ступени: {{ system.stepTrack }} / {{ STEP_TRACK_CELLS }}
              </span>
              <div class="cortex-step-cells">
                <button
                  v-for="cell in trackCells"
                  :key="cell"
                  type="button"
                  class="cortex-step-cell"
                  :class="{ 'cortex-step-cell--filled': cell <= system.stepTrack }"
                  :aria-label="`Клетка трекера ${cell}`"
                  @click.left.exact.prevent="setStepTrack(cell)"
                />
              </div>
            </div>
          </div>

          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Отличия</h3>
              <span class="cortex-section__hint">d8 — помогает, d4 — мешает (+1 ОС)</span>
            </div>
            <div v-for="(distinction, index) in system.distinctions" :key="distinction.id" class="cortex-row">
              <div class="cortex-row__grow">
                <UInput
                  :model-value="distinction.label"
                  :placeholder="`Отличие ${index + 1}`"
                  class="cortex-control"
                  @update:model-value="updateDistinction(index, { label: $event })"
                />
              </div>
              <div class="cortex-row__fixed">
                <select
                  class="cortex-select"
                  :value="distinction.die"
                  :aria-label="`Кубик отличия ${index + 1}`"
                  @change="updateDistinction(index, { die: $event.target.value })"
                >
                  <option v-for="die in DIE_STEPS" :key="die" :value="die">{{ die }}</option>
                </select>
              </div>
            </div>
          </div>

          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Первоэлементы</h3>
              <span class="cortex-section__hint">закрытый сет · циклы у-син</span>
            </div>
            <ElementsEditor
              v-model="draft.system.elements"
              :main-element="system.mainElement"
              @update:main-element="draft.system.mainElement = $event"
            />
          </div>

          <div v-for="set in OPEN_TRAIT_SETS" :key="set.key" class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">{{ set.label }}</h3>
            </div>
            <TraitListEditor
              v-model="draft.system.traitSets[set.key]"
              :add-label="`Добавить: ${set.label}`"
            />
          </div>

          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Отношения</h3>
              <span class="cortex-section__hint">благоволит — в пул; злится — в оппозицию</span>
            </div>
            <RelationsEditor v-model="draft.system.relations" />
          </div>

          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Личные техники</h3>
            </div>
            <TechniquesEditor v-model="draft.system.techniques" />
          </div>

          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Расходники</h3>
            </div>
            <ConsumablesEditor v-model="draft.system.consumables" />
          </div>

          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Порча и последствия</h3>
            </div>
            <CorruptionEditor v-model="draft.system.corruption" />
          </div>

          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Медитация и прорыв предела</h3>
            </div>
            <div class="cortex-sheet__row">
              <label class="cortex-sheet__label" for="cortex-meditation">Медитация</label>
              <UTextarea
                id="cortex-meditation"
                v-model="system.meditationNotes"
                :rows="2"
                class="cortex-control"
              />
            </div>
            <div class="cortex-sheet__row">
              <label class="cortex-sheet__label" for="cortex-breakthrough">Прорыв предела</label>
              <UTextarea
                id="cortex-breakthrough"
                v-model="system.breakthroughNotes"
                :rows="2"
                class="cortex-control"
              />
            </div>
          </div>
        </template>

        <!-- Универсальное ядро Cortex -->
        <template v-else>
          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Трейт-сеты</h3>
              <span class="cortex-section__hint">из каждого сета в пул берётся один кубик</span>
            </div>
            <TraitSetsEditor v-model="draft.system.customSets" />
          </div>
        </template>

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
          class="cortex-sheet__status"
          :class="{ 'cortex-sheet__status--error': statusIsError }"
        >
          {{ status }}
        </span>
        <div class="cortex-sheet__actions">
          <UButton
            variant="ghost"
            color="neutral"
            @click.left.exact.prevent="close"
          >
            Закрыть
          </UButton>
          <UButton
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
</template>
