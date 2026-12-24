<script setup>
/**
 * Публичный read-only лист чужого актёра.
 *
 * При `mode === 'public'` показываются Отличия и трейт-сеты; при
 * `mode === 'states'` — только состояния. Заметки, ОС, трекеры, поля, списки
 * пресета мира и любые редакторы сюда не попадают.
 */
import { computed, ref, watch } from 'vue';
import { collectActorStates } from '../../../../rules.js';
import { resolveAssetUrl } from '../../utils/assetUrl.js';
import {
  ACTOR_VIEW_PUBLIC,
  collectPublicTraitSets,
  filterFilledActorStates,
} from './actorVisibility.js';

const props = defineProps({
  actor: { type: Object, required: true },
  mode: { type: String, default: 'states' },
  worldPreset: { type: Object, default: null },
  worldPort: [String, Number],
});

const portraitFailed = ref(false);
const system = computed(() => (
  props.actor?.system && typeof props.actor.system === 'object' ? props.actor.system : {}
));
const isNpc = computed(() => Boolean(system.value.isNpc || props.actor?.isNpc));
const showTraits = computed(() => props.mode === ACTOR_VIEW_PUBLIC);
const traitSets = computed(() => (
  showTraits.value
    ? collectPublicTraitSets(system.value, { worldPreset: props.worldPreset })
    : []
));
const states = computed(() => filterFilledActorStates(
  collectActorStates(system.value, { worldPreset: props.worldPreset }),
));

const portraitUrl = computed(() => {
  const path = props.actor?.avatar || props.actor?.token?.imageUrl || '';
  const port = Number(props.worldPort) || undefined;

  return resolveAssetUrl(path, port);
});
const showPortrait = computed(() => Boolean(portraitUrl.value) && !portraitFailed.value);

watch(portraitUrl, () => {
  portraitFailed.value = false;
});
</script>

<template>
  <div class="cortex-sheet">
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
          <h2 class="cortex-summary-name">{{ actor.name || 'Персонаж' }}</h2>
          <div v-if="isNpc" class="cortex-summary-badges">
            <span class="cortex-chip cortex-chip--npc">НПЦ</span>
          </div>
          <div v-if="mode !== 'public'" class="cortex-section__hint">
            Остальное скрыто мастером.
          </div>
        </div>
      </div>
    </div>

    <template v-if="showTraits">
      <div v-for="set in traitSets" :key="set.id" class="cortex-section">
        <div class="cortex-section__head">
          <h3 class="cortex-section__title">{{ set.label }}</h3>
          <span v-if="set.kind === 'distinctions'" class="cortex-section__hint">
            при броске: d8 помогает · d4 мешает (+1 ОС)
          </span>
        </div>

        <div class="cortex-trait-items-grid">
          <div v-for="trait in set.traits" :key="trait.id" class="cortex-trait-item">
            <span class="cortex-trait-item__label">{{ trait.label }}</span>
            <span class="cortex-chip">
              {{ set.kind === 'distinctions' ? 'd8 / d4' : trait.die }}
            </span>
          </div>
        </div>
      </div>
    </template>

    <div class="cortex-section">
      <div class="cortex-section__head">
        <h3 class="cortex-section__title">Состояния</h3>
        <span class="cortex-section__hint">видны всем участникам</span>
      </div>

      <div v-if="states.length === 0" class="cortex-empty">
        Состояний нет.
      </div>

      <div v-for="state in states" :key="state.id" class="cortex-row">
        <div class="cortex-row__grow">
          <span class="cortex-sheet__value">{{ state.label }}</span>
        </div>
        <div class="cortex-row__fixed">
          <span class="cortex-die-badge">{{ state.die || '—' }}</span>
        </div>
        <span v-if="state.permanent" class="cortex-chip">Стойкая</span>
        <div v-if="state.note" class="cortex-row__grow cortex-state-note">
          {{ state.note }}
        </div>
      </div>
    </div>
  </div>
</template>
