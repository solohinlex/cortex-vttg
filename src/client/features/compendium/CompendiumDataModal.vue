<script setup>
/**
 * Окно раздела компендиума: показывает записи справочника правил
 * с поиском и группировкой по категориям.
 *
 * VTTG открывает это окно по конвенционному имени `CompendiumDataModal`.
 * Записи можно получить либо по `dataFile` узла пака (через сокет),
 * либо по каноническому `dataKind` со всех паков мира.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { loadCompendiumKindByPack } from '@/core/compendiumDataClient';
import { useModalManager } from '@/shared_ui/composables/useModalManager';
import GlossaryListItem from './GlossaryListItem.vue';

const CATEGORY_ORDER = ['Основы', 'Персонаж', 'Мастер', 'В этой системе'];
const OTHER_CATEGORY = 'Прочее';

const props = defineProps({
  open: Boolean,
  modalId: String,
  zIndex: Number,
  savedPosition: Object,
  savedSize: Object,
  minimized: Boolean,
  allowMultiple: Boolean,
  positionOffset: Number,
  socket: Object,
  dataFile: String,
  dataKind: String,
  title: String,
  view: Object,
  authoring: Object,
});

const emit = defineEmits(['update:open', 'bring-to-front', 'update:minimized']);

const { openModal } = useModalManager();

const items = ref([]);
const isLoading = ref(false);
const error = ref('');
const searchQuery = ref('');
const loadedKey = ref('');

const modalTitle = computed(() => props.title || 'Справочник правил');

const filteredItems = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();

  if (!query) {
    return items.value;
  }

  return items.value.filter((entry) => (
    `${entry.name ?? ''} ${entry.category ?? ''} ${entry.description ?? ''}`
      .toLowerCase()
      .includes(query)
  ));
});

const groups = computed(() => {
  const byCategory = new Map();

  for (const entry of filteredItems.value) {
    const category = entry.category || OTHER_CATEGORY;
    const list = byCategory.get(category) ?? [];
    list.push(entry);
    byCategory.set(category, list);
  }

  return [...byCategory.entries()]
    .sort(([left], [right]) => {
      const leftIndex = CATEGORY_ORDER.indexOf(left);
      const rightIndex = CATEGORY_ORDER.indexOf(right);

      if (leftIndex !== -1 || rightIndex !== -1) {
        if (leftIndex === -1) return 1;
        if (rightIndex === -1) return -1;
        return leftIndex - rightIndex;
      }

      return left.localeCompare(right, 'ru');
    })
    .map(([category, entries]) => ({
      category,
      entries: [...entries].sort((left, right) => (
        String(left.name ?? '').localeCompare(String(right.name ?? ''), 'ru')
      )),
    }));
});

function normalizeEntries(raw) {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw.filter((entry) => (
    entry
    && typeof entry === 'object'
    && typeof entry.name === 'string'
    && (entry.type === 'glossary' || entry.type === props.dataKind || !entry.type)
  ));
}

function applyEntries(raw, key) {
  items.value = normalizeEntries(raw);
  loadedKey.value = key;
  isLoading.value = false;
  error.value = '';
}

function handleCompendiumData(dataFile, loadedItems) {
  if (!props.open || !props.dataFile || dataFile !== props.dataFile) {
    return;
  }

  applyEntries(loadedItems, `file:${dataFile}`);
}

async function requestEntries() {
  const socket = props.socket;

  if (!socket) {
    error.value = 'Справочник недоступен: нет соединения с миром.';
    isLoading.value = false;
    return;
  }

  if (props.dataFile) {
    const key = `file:${props.dataFile}`;

    if (loadedKey.value === key) {
      return;
    }

    isLoading.value = true;
    error.value = '';
    socket.emit('compendium:request-data', props.dataFile);
    return;
  }

  const kind = props.dataKind || 'glossary';
  const key = `kind:${kind}`;

  if (loadedKey.value === key) {
    return;
  }

  isLoading.value = true;
  error.value = '';

  try {
    if (typeof loadCompendiumKindByPack !== 'function') {
      throw new Error('Хост не поддерживает загрузку компендиума по типу');
    }

    const packs = await loadCompendiumKindByPack(socket, kind);
    const seen = new Set();
    const merged = [];

    for (const pack of packs ?? []) {
      for (const entry of normalizeEntries(pack?.entries)) {
        const entryId = entry.id ?? `${entry.name}-${merged.length}`;

        if (seen.has(entryId)) {
          continue;
        }

        seen.add(entryId);
        merged.push(entry);
      }
    }

    if (props.open) {
      applyEntries(merged, key);
    }
  } catch (reason) {
    if (props.open) {
      isLoading.value = false;
      error.value = reason instanceof Error ? reason.message : 'Не удалось загрузить справочник';
    }
  }
}

function openEntry(entry) {
  openModal('GlossaryDetailModal', { entry });
}

function resetView() {
  searchQuery.value = '';
  error.value = '';
  loadedKey.value = '';
  items.value = [];
}

onMounted(() => {
  if (props.socket) {
    props.socket.on('compendium:data', handleCompendiumData);
  }

  if (props.open) {
    requestEntries();
  }
});

onUnmounted(() => {
  if (props.socket) {
    props.socket.off('compendium:data', handleCompendiumData);
  }
});

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      requestEntries();
    }
  },
);

watch(
  () => [props.dataFile, props.dataKind],
  () => {
    if (!props.open) {
      return;
    }

    resetView();
    requestEntries();
  },
);
</script>

<template>
  <UDraggableModal
    :open="open"
    :title="modalTitle"
    subtitle="Cortex Prime · базовые правила"
    :initial-width="640"
    :initial-height="640"
    :min-height="320"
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
      <div class="cortex-sheet cortex-glossary-modal">
        <input
          v-model="searchQuery"
          class="cortex-control"
          type="search"
          placeholder="Поиск по справочнику"
          aria-label="Поиск по справочнику"
        >

        <div v-if="isLoading" class="cortex-empty">Загрузка справочника…</div>
        <div v-else-if="error" class="cortex-error">{{ error }}</div>
        <div v-else-if="groups.length === 0" class="cortex-empty">
          {{ searchQuery.trim() ? 'Ничего не найдено.' : 'В справочнике пока нет статей.' }}
        </div>

        <div v-else class="cortex-glossary-groups">
          <section
            v-for="group in groups"
            :key="group.category"
            class="cortex-glossary-group"
          >
            <h3 class="cortex-glossary-group__title">{{ group.category }}</h3>
            <div class="cortex-glossary-group__list">
              <GlossaryListItem
                v-for="entry in group.entries"
                :key="entry.id ?? entry.name"
                flat
                :item="entry"
                @click="openEntry(entry)"
              />
            </div>
          </section>
        </div>
      </div>
    </template>
  </UDraggableModal>
</template>
