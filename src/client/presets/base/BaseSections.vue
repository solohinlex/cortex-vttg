<script setup>
/**
 * Секции листа базового пресета Cortex Prime:
 * Отличия ×3 + пользовательские трейт-сеты.
 */
import DistinctionsEditor from '../../components/DistinctionsEditor.vue';
import TraitSetsEditor from '../../components/TraitSetsEditor.vue';

const props = defineProps({
  system: { type: Object, required: true },
});
</script>

<template>
  <DistinctionsEditor
    :model-value="system.distinctions"
    @update:model-value="system.distinctions = $event"
  />

  <div class="cortex-section">
    <div class="cortex-section__head">
      <h3 class="cortex-section__title">Трейт-сеты</h3>
      <span class="cortex-section__hint">из каждого сета в пул берётся один кубик</span>
    </div>
    <TraitSetsEditor v-model="system.customSets" />
  </div>
</template>
