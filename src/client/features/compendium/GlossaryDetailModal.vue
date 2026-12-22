<script setup>
/**
 * Подробное описание статьи справочника компендиума.
 */
import { computed } from 'vue';

const props = defineProps({
  open: Boolean,
  modalId: String,
  zIndex: Number,
  savedPosition: Object,
  savedSize: Object,
  minimized: Boolean,
  allowMultiple: Boolean,
  positionOffset: Number,
  entry: Object,
});

const emit = defineEmits(['update:open', 'bring-to-front', 'update:minimized']);

const paragraphs = computed(() => (
  String(props.entry?.description ?? '')
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean)
));
</script>

<template>
  <UDraggableModal
    :open="open"
    :title="entry?.name ?? 'Статья справочника'"
    :subtitle="entry?.category ? `Cortex Prime · ${entry.category}` : 'Cortex Prime'"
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
        <div v-if="!entry" class="cortex-empty">Статья не выбрана.</div>
        <template v-else>
          <div class="cortex-section">
            <div class="cortex-glossary-detail__text">
              <p v-for="(part, index) in paragraphs" :key="index">{{ part }}</p>
            </div>
          </div>
          <div class="cortex-section__hint">
            Собственное изложение правил Cortex Prime; это не текст официальной книги.
          </div>
        </template>
      </div>
    </template>

    <template #footer>
      <div class="cortex-sheet__footer">
        <span class="cortex-sheet__status">{{ entry?.category ?? '' }}</span>
        <div class="cortex-sheet__actions">
          <UButton
            variant="soft"
            color="neutral"
            @click.left.exact.prevent="emit('update:open', false)"
          >
            Закрыть
          </UButton>
        </div>
      </div>
    </template>
  </UDraggableModal>
</template>
