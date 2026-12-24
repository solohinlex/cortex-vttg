<script setup>
/**
 * Состояния выделенного актёра справа от хотбара
 * (`api.uiSystem.selectedEntityActions`).
 *
 * Работает для всех участников и не зависит от `isPublic` и от настройки
 * показа здоровья на фишке. У существ состояний нет — слот ничего не рисует.
 */
import { computed } from 'vue';
import { useSystemRecordsStore } from '@/stores/systemRecordsStore';
import { useWorldStore } from '@/stores/worldStore';
import { collectActorStates } from '../../../../rules.js';
import { readStoredWorldPreset } from '../world/worldPresetRecord.js';
import { buildActorStatesTooltip, filterFilledActorStates } from './actorVisibility.js';

const props = defineProps({
  entityId: String,
  worldId: String,
  socket: { type: Object, default: null },
});

const worldStore = useWorldStore();
const recordsStore = useSystemRecordsStore();
const worldPreset = computed(() => readStoredWorldPreset(recordsStore));

const actor = computed(() => {
  if (!props.entityId) {
    return null;
  }

  const actors = worldStore.currentWorld?.actors;

  return Array.isArray(actors)
    ? actors.find((entry) => entry && entry.id === props.entityId) ?? null
    : null;
});

const states = computed(() => (
  actor.value
    ? filterFilledActorStates(
      collectActorStates(actor.value.system ?? {}, { worldPreset: worldPreset.value }),
    )
    : []
));
const tooltip = computed(() => buildActorStatesTooltip(states.value));
</script>

<template>
  <div
    v-if="states.length > 0"
    class="cortex-selected-states"
    :title="tooltip"
  >
    <span
      v-for="state in states"
      :key="state.id || state.label"
      class="cortex-state-chip"
      :class="{ 'cortex-state-chip--permanent': state.permanent }"
    >
      <span class="cortex-state-chip__label">{{ state.label }}</span>
      <span v-if="state.die" class="cortex-state-chip__die">{{ state.die }}</span>
    </span>
  </div>
</template>
