<script setup>
/**
 * Состояния актёра на фишке сцены (`api.tokenDisplay`, `placement: 'append'`).
 *
 * Показываем компактные чипы для всех участников независимо от `isPublic`:
 * состояния нужны как цель в бросках. Полный список с заметками — в подсказке.
 */
import { computed } from 'vue';
import { useModalManager } from '@/shared_ui/composables/useModalManager';
import { useChatStore } from '@/stores/chatStore';
import { useSystemRecordsStore } from '@/stores/systemRecordsStore';
import { useWorldStore } from '@/stores/worldStore';
import { collectActorStates } from '../../../../rules.js';
import { readStoredWorldPreset } from '../world/worldPresetRecord.js';
import {
  buildActorStatesTooltip,
  canOpenActorSheetFromToken,
  filterFilledActorStates,
  summarizeActorStates,
} from './actorVisibility.js';

const props = defineProps({
  tokenId: String,
  entityId: String,
  entity: { type: Object, default: null },
  resources: { type: Array, default: () => [] },
  primaryResource: { type: Object, default: null },
  mode: String,
  stateLabel: String,
  color: String,
  width: Number,
  position: String,
  isGM: Boolean,
  canControl: Boolean,
});

const recordsStore = useSystemRecordsStore();
const worldStore = useWorldStore();
const chatStore = useChatStore();
const { openModal } = useModalManager();
const worldPreset = computed(() => readStoredWorldPreset(recordsStore));

const states = computed(() => {
  const entity = props.entity;

  if (!entity || typeof entity !== 'object' || entity.entityType === 'creature') {
    return [];
  }

  return filterFilledActorStates(
    collectActorStates(entity.system ?? {}, { worldPreset: worldPreset.value }),
  );
});

const compact = computed(() => summarizeActorStates(states.value, 3));
const tooltip = computed(() => buildActorStatesTooltip(states.value));

const showSheetButton = computed(() => canOpenActorSheetFromToken({
  entity: props.entity,
  isGM: props.isGM,
  canControl: props.canControl,
}));
const sheetTooltip = 'Открыть лист персонажа';

function openActorSheet() {
  const entity = props.entity;
  const actorId = entity?.id || props.entityId;

  if (!actorId) {
    return;
  }

  const world = worldStore.currentWorld ?? null;
  const actors = Array.isArray(world?.actors) && world.actors.some((entry) => entry?.id === actorId)
    ? world.actors
    : [entity].filter(Boolean);

  openModal('ActorModal', {
    actorId,
    worldId: world?.id,
    actors,
    socket: chatStore.getSocket?.() ?? null,
    isAdmin: Boolean(worldStore.isGM ?? props.isGM),
    users: world?.users ?? [],
    worldPort: world?.port,
  });
}
</script>

<template>
  <div
    v-if="compact.total > 0 || showSheetButton"
    class="cortex-token-states pointer-events-auto"
    :title="tooltip"
  >
    <span
      v-for="state in compact.visible"
      :key="state.id || state.label"
      class="cortex-state-chip"
      :class="{ 'cortex-state-chip--permanent': state.permanent }"
    >
      <span class="cortex-state-chip__label">{{ state.label }}</span>
      <span v-if="state.die" class="cortex-state-chip__die">{{ state.die }}</span>
    </span>
    <span v-if="compact.hiddenCount > 0" class="cortex-state-chip cortex-state-chip--more">
      +{{ compact.hiddenCount }}
    </span>
    <button
      v-if="showSheetButton"
      type="button"
      class="cortex-token-sheet-button"
      :title="sheetTooltip"
      :aria-label="sheetTooltip"
      @click.stop.prevent="openActorSheet"
    >
      <UIcon name="tabler:user" class="cortex-token-sheet-button__icon" />
      <span>Лист</span>
    </button>
  </div>
</template>
