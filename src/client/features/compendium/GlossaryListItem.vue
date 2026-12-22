<script setup>
/**
 * Строка справочной статьи в компендиуме: название и категория.
 * Термин — справочный текст, поэтому у строки только один жест: клик,
 * открывающий подробное описание.
 */
const props = defineProps({
  item: {
    type: Object,
    required: true,
  },
  flat: Boolean,
});

const emit = defineEmits(['click']);
</script>

<template>
  <div
    class="cortex-glossary-row"
    :class="{ 'cortex-glossary-row--flat': props.flat }"
    @click.left.exact.prevent="emit('click')"
  >
    <span class="cortex-glossary-row__name">{{ props.item.name }}</span>
    <span v-if="props.item.category" class="cortex-glossary-row__category">
      {{ props.item.category }}
    </span>
  </div>
</template>
