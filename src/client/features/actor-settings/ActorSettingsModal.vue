<script setup>
/**
 * Окно настроек актёра/токена (конвенционное имя `ActorSettingsModal`).
 *
 * Мастер и владелец могут менять портрет и картинку фишки, мастер — ещё и
 * управляющих (`ownerIds`) и публичность. Картинки выбираются из файлов мира
 * через AssetBrowser (если известен порт мира) либо вводятся путём/URL.
 */
import { computed, onMounted, ref, watch } from 'vue';
import AssetBrowser from '@/shared_ui/components/AssetBrowser.vue';
import { emitEntityChange } from '@/core/entityUtils';
import { useChatStore } from '@/stores/chatStore';
import { useWorldStore } from '@/stores/worldStore';
import { resolveAssetUrl } from '../../utils/assetUrl.js';

const props = defineProps({
  open: Boolean,
  zIndex: Number,
  modalId: String,
  savedPosition: Object,
  savedSize: Object,
  minimized: Boolean,
  allowMultiple: Boolean,
  positionOffset: Number,
  actorId: String,
  actorData: Object,
  onSave: Function,
  onDelete: Function,
  isAdmin: Boolean,
  worldId: String,
  users: Array,
  socket: Object,
  worldPort: [Number, String],
});

const emit = defineEmits(['update:open', 'close', 'bring-to-front', 'update:minimized', 'save']);

const worldStore = useWorldStore();
const chatStore = useChatStore();

const avatar = ref('');
const tokenImageUrl = ref('');
const showName = ref(false);
const isPublic = ref(false);
const isNpc = ref(false);
const selectedOwnerIds = ref([]);
const avatarBrowserOpen = ref(false);
const tokenBrowserOpen = ref(false);
const saving = ref(false);
const status = ref('');
const error = ref('');

const actor = computed(() => {
  if (props.actorData?.id) {
    return props.actorData;
  }

  const id = props.actorId;
  const actors = worldStore.currentWorld?.actors ?? [];

  return id ? actors.find((entry) => entry.id === id) ?? null : null;
});

const currentWorld = computed(() => worldStore.currentWorld ?? null);
const isGm = computed(() => Boolean(worldStore.isGM));
const currentUserId = computed(
  () => worldStore.currentUser?.id ?? worldStore.connectionState?.loggedAsUserId ?? null,
);

const availableUsers = computed(() => {
  if (Array.isArray(props.users) && props.users.length > 0) {
    return props.users;
  }

  return currentWorld.value?.users ?? [];
});

const activeSocket = computed(() => props.socket ?? chatStore.getSocket?.() ?? null);
const worldPort = computed(() => Number(props.worldPort ?? currentWorld.value?.port) || undefined);

const actorFolderPath = computed(() => {
  const id = actor.value?.id ?? props.actorId;

  return id ? `data/actors/${id}` : '';
});

const canEdit = computed(() => {
  if (isGm.value) {
    return true;
  }

  const data = actor.value;

  if (!data || !currentUserId.value) {
    return false;
  }

  return (Array.isArray(data.ownerIds) && data.ownerIds.includes(currentUserId.value))
    || data.ownerId === currentUserId.value;
});

const avatarPreview = computed(() => resolveAssetUrl(avatar.value, worldPort.value));
const tokenPreview = computed(
  () => resolveAssetUrl(tokenImageUrl.value, worldPort.value) || avatarPreview.value,
);

function initForm() {
  const data = actor.value;

  avatar.value = typeof data?.avatar === 'string' ? data.avatar : '';
  // VTTG берёт картинку фишки только из token.imageUrl (не из avatar),
  // поэтому по умолчанию подставляем портрет и в поле токена.
  tokenImageUrl.value = typeof data?.token?.imageUrl === 'string' && data.token.imageUrl
    ? data.token.imageUrl
    : avatar.value;
  showName.value = Boolean(data?.token?.showName);
  isPublic.value = Boolean(data?.isPublic);
  isNpc.value = Boolean(data?.system?.isNpc);
  selectedOwnerIds.value = Array.isArray(data?.ownerIds)
    ? [...data.ownerIds]
    : data?.ownerId
      ? [data.ownerId]
      : [];
  avatarBrowserOpen.value = false;
  tokenBrowserOpen.value = false;
  status.value = '';
  error.value = '';
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      initForm();
    }
  },
);

watch(
  () => actor.value?.id,
  () => {
    if (props.open) {
      initForm();
    }
  },
);

onMounted(() => {
  if (props.open) {
    initForm();
  }
});

function toggleOwner(userId) {
  if (!isGm.value) {
    return;
  }

  selectedOwnerIds.value = selectedOwnerIds.value.includes(userId)
    ? selectedOwnerIds.value.filter((id) => id !== userId)
    : [...selectedOwnerIds.value, userId];
}

function toggleAvatarBrowser() {
  avatarBrowserOpen.value = !avatarBrowserOpen.value;

  if (avatarBrowserOpen.value) {
    tokenBrowserOpen.value = false;
  }
}

function toggleTokenBrowser() {
  tokenBrowserOpen.value = !tokenBrowserOpen.value;

  if (tokenBrowserOpen.value) {
    avatarBrowserOpen.value = false;
  }
}

function useAvatarForToken() {
  if (!canEdit.value) {
    return;
  }

  tokenImageUrl.value = avatar.value.trim();
}

function cleanBase(data) {
  const copy = JSON.parse(JSON.stringify(data ?? {}));

  delete copy.ownerId;

  if (!isGm.value) {
    delete copy.ownerIds;
  }

  return copy;
}

async function save() {
  const data = actor.value;

  if (!data || saving.value || !canEdit.value) {
    return;
  }

  const socket = activeSocket.value;

  if (!socket) {
    error.value = 'Нет соединения с миром';

    return;
  }

  error.value = '';
  status.value = '';
  saving.value = true;

  try {
    const base = cleanBase(data);
    const draft = cleanBase(data);
    const avatarValue = avatar.value.trim();
    const imageValue = tokenImageUrl.value.trim();

    draft.avatar = avatarValue || undefined;
    draft.token = {
      ...(base.token ?? {}),
      ...(imageValue ? { imageUrl: imageValue } : { imageUrl: undefined }),
      showName: Boolean(showName.value),
    };

    if (isGm.value) {
      draft.ownerIds = [...selectedOwnerIds.value];
      draft.isPublic = Boolean(isPublic.value);
      draft.system = {
        ...(draft.system ?? {}),
        isNpc: Boolean(isNpc.value),
      };
    }

    if (draft.avatar === undefined) {
      delete draft.avatar;
    }

    if (draft.token?.imageUrl === undefined) {
      delete draft.token.imageUrl;
    }

    const outcome = await emitEntityChange(socket, base, draft);

    if (!outcome?.ok) {
      error.value = `Не удалось сохранить${outcome?.reason ? `: ${outcome.reason}` : ''}`;

      return;
    }

    status.value = 'Сохранено';
    props.onSave?.({
      avatar: draft.avatar,
      token: draft.token,
      ...(isGm.value ? { ownerIds: draft.ownerIds, isPublic: draft.isPublic, system: draft.system } : {}),
    });
    emit('save', draft);
    emit('update:open', false);
  } catch (saveError) {
    error.value = saveError instanceof Error ? saveError.message : 'Ошибка сохранения';
  } finally {
    saving.value = false;
  }
}

function close() {
  emit('update:open', false);
  emit('close');
}
</script>

<template>
  <UDraggableModal
    :open="open"
    title="Настройки персонажа"
    :subtitle="actor?.name || ''"
    :initial-width="640"
    initial-height="85vh"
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
        <div v-if="!actor" class="cortex-empty">Персонаж не найден.</div>

        <template v-else>
          <div v-if="!canEdit" class="cortex-section__hint">
            Менять настройки может мастер или владелец персонажа.
          </div>

          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Портрет</h3>
            </div>
            <div class="cortex-entity-preview">
              <img v-if="avatarPreview" :src="avatarPreview" alt="Портрет" class="cortex-entity-preview__img" />
              <span v-else class="cortex-section__hint">Портрет не задан</span>
            </div>
            <div class="cortex-row">
              <div class="cortex-row__grow">
                <UInput
                  v-model="avatar"
                  placeholder="Путь к файлу или URL портрета"
                  :disabled="!canEdit"
                  class="cortex-control"
                />
              </div>
              <div v-if="worldPort" class="cortex-row__fixed">
                <UButton
                  variant="soft"
                  color="neutral"
                  size="sm"
                  icon="tabler:folder"
                  :disabled="!canEdit"
                  @click.left.exact.prevent="toggleAvatarBrowser"
                >
                  {{ avatarBrowserOpen ? 'Скрыть файлы' : 'Выбрать файл' }}
                </UButton>
              </div>
            </div>
            <div v-if="avatarBrowserOpen && worldPort" class="cortex-asset-browser">
              <AssetBrowser
                v-model="avatar"
                :world-port="worldPort"
                :root-path="actorFolderPath"
                :initial-path="actorFolderPath"
              />
            </div>
          </div>

          <div class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Картинка токена</h3>
              <span class="cortex-section__hint">
                именно она рисуется на фишке; портрет — отдельно
              </span>
            </div>
            <div class="cortex-entity-preview cortex-entity-preview--token">
              <img v-if="tokenPreview" :src="tokenPreview" alt="Токен" class="cortex-entity-preview__img cortex-entity-preview__img--token" />
              <span v-else class="cortex-section__hint">Картинка не задана</span>
            </div>
            <div class="cortex-row">
              <div class="cortex-row__grow">
                <UInput
                  v-model="tokenImageUrl"
                  placeholder="Путь к файлу или URL картинки токена"
                  :disabled="!canEdit"
                  class="cortex-control"
                />
              </div>
              <div class="cortex-row__fixed">
                <UButton
                  v-if="avatar"
                  variant="soft"
                  color="neutral"
                  size="sm"
                  icon="tabler:user"
                  :disabled="!canEdit"
                  @click.left.exact.prevent="useAvatarForToken"
                >
                  Как портрет
                </UButton>
              </div>
              <div v-if="worldPort" class="cortex-row__fixed">
                <UButton
                  variant="soft"
                  color="neutral"
                  size="sm"
                  icon="tabler:folder"
                  :disabled="!canEdit"
                  @click.left.exact.prevent="toggleTokenBrowser"
                >
                  {{ tokenBrowserOpen ? 'Скрыть файлы' : 'Выбрать файл' }}
                </UButton>
              </div>
            </div>
            <div v-if="tokenBrowserOpen && worldPort" class="cortex-asset-browser">
              <AssetBrowser
                v-model="tokenImageUrl"
                :world-port="worldPort"
                :root-path="actorFolderPath"
                :initial-path="actorFolderPath"
              />
            </div>
            <label class="cortex-checkbox">
              <input
                type="checkbox"
                :checked="showName"
                :disabled="!canEdit"
                @change="showName = $event.target.checked"
              />
              Показывать имя на фишке
            </label>
          </div>

          <div v-if="isGm" class="cortex-section">
            <div class="cortex-section__head">
              <h3 class="cortex-section__title">Доступ и владельцы</h3>
              <span class="cortex-section__hint">управляет только мастер</span>
            </div>
            <div v-if="availableUsers.length === 0" class="cortex-empty">
              В мире нет пользователей.
            </div>
            <div v-else class="cortex-list">
              <label
                v-for="user in availableUsers"
                :key="user.id"
                class="cortex-checkbox"
              >
                <input
                  type="checkbox"
                  :checked="selectedOwnerIds.includes(user.id)"
                  @change="toggleOwner(user.id)"
                />
                {{ user.username || user.name || user.id }}
                <span v-if="user.role" class="cortex-chip">{{ user.role }}</span>
              </label>
            </div>
            <label class="cortex-checkbox">
              <input
                type="checkbox"
                :checked="isPublic"
                @change="isPublic = $event.target.checked"
              />
              Публичный персонаж
            </label>
            <label class="cortex-checkbox">
              <input
                type="checkbox"
                :checked="isNpc"
                @change="isNpc = $event.target.checked"
              />
              НПЦ (ресурс мастера вместо личных ОС)
            </label>
          </div>

          <div v-if="status" class="cortex-section__hint">{{ status }}</div>
          <div v-if="error" class="cortex-error">{{ error }}</div>
        </template>
      </div>
    </template>

    <template #footer>
      <div class="cortex-sheet__footer">
        <span class="cortex-sheet__status">{{ error }}</span>
        <div class="cortex-sheet__actions">
          <UButton variant="ghost" color="neutral" @click.left.exact.prevent="close">
            Закрыть
          </UButton>
          <UButton
            color="primary"
            icon="tabler:device-floppy"
            :loading="saving"
            :disabled="!actor || !canEdit"
            @click.left.exact.prevent="save"
          >
            Сохранить
          </UButton>
        </div>
      </div>
    </template>
  </UDraggableModal>
</template>
