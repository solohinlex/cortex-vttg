<script setup>
/**
 * Подтверждение удаления актёра или существа.
 *
 * Регистрируется в `api.uiSystem` как `actorDeleteConfirmModal` и
 * `creatureDeleteConfirmModal`: без этих слотов ядро VTTG не умеет удалять
 * сущности из панелей. Удаление выполняет сервер по событию
 * `actor:deleted` / `creature:deleted`.
 */
import { computed, ref } from 'vue';
import { Z_INDEX } from '@/shared_ui/consts';

const props = defineProps({
  open: Boolean,
  actor: { type: Object, default: null },
  creature: { type: Object, default: null },
  socket: { type: Object, default: null },
});

const emit = defineEmits(['update:open', 'deleted']);

const error = ref('');

const target = computed(() => props.creature ?? props.actor ?? null);
const isCreature = computed(() => Boolean(props.creature) || target.value?.entityType === 'creature');
const title = computed(() => (isCreature.value ? 'Удалить существо' : 'Удалить персонажа'));
const question = computed(() => (isCreature.value ? 'Удалить существо' : 'Удалить персонажа'));

function close() {
  error.value = '';
  emit('update:open', false);
}

function executeDelete() {
  const entity = target.value;

  if (!entity?.id) {
    error.value = 'Сущность не найдена';

    return;
  }

  if (!props.socket) {
    error.value = 'Нет соединения с миром';

    return;
  }

  error.value = '';

  try {
    props.socket.emit(isCreature.value ? 'creature:deleted' : 'actor:deleted', entity.id);
    emit('update:open', false);
    emit('deleted');
  } catch (deleteError) {
    error.value = deleteError instanceof Error ? deleteError.message : 'Не удалось удалить';
  }
}
</script>

<template>
  <UDraggableModal
    :open="open"
    :title="title"
    :draggable="false"
    blocking
    :z-index="Z_INDEX.MODAL_ELEVATED"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <div v-if="target" class="cortex-sheet">
        <div class="cortex-section">
          <div class="cortex-section__head">
            <h3 class="cortex-section__title">{{ question }} «{{ target.name }}»?</h3>
          </div>
          <div class="cortex-section__hint">
            Действие необратимо: сущность и её фишки на сценах будут удалены.
          </div>
        </div>
        <div v-if="error" class="cortex-error">{{ error }}</div>
      </div>
    </template>

    <template #footer>
      <div class="cortex-sheet__footer">
        <span class="cortex-sheet__status">{{ error }}</span>
        <div class="cortex-sheet__actions">
          <UButton variant="ghost" color="neutral" @click.left.exact.prevent="close">
            Отмена
          </UButton>
          <UButton
            color="error"
            icon="tabler:trash"
            :disabled="!target"
            @click.left.exact.prevent="executeDelete"
          >
            Удалить
          </UButton>
        </div>
      </div>
    </template>
  </UDraggableModal>
</template>
