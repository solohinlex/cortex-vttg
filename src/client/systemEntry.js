/**
 * Точка входа клиентской части системы `cortex-prime`.
 *
 * Собирается Vite в один IIFE-бандл `client.js`: модули приложения (`@/…`,
 * `vue`, `@vtt/shared`) остаются внешними и берутся из `globalThis.__VTTHost`
 * и `globalThis.Vue` во время работы.
 */

/* global VTTSystems */
import { SYSTEM_ID, SYSTEM_NAME, SYSTEM_VERSION } from './consts.js';
import { useSystemRecordsStore } from '@/stores/systemRecordsStore';
import { useSystemSettingsStore } from '@/stores/systemSettingsStore';
import { useWorldStore } from '@/stores/worldStore';
import CortexSheet from './CortexSheet.vue';
import CortexRollModal from './CortexRollModal.vue';
import DeleteConfirmModal from './components/DeleteConfirmModal.vue';
import ActorSettingsModal from './features/actor-settings/ActorSettingsModal.vue';
import ActorStatesTokenDisplay from './features/actor-visibility/ActorStatesTokenDisplay.vue';
import SelectedActorStates from './features/actor-visibility/SelectedActorStates.vue';
import CompendiumDataModal from './features/compendium/CompendiumDataModal.vue';
import CreatureSettingsModal from './features/creatures/CreatureSettingsModal.vue';
import CreatureSheet from './features/creatures/CreatureSheet.vue';
import GlossaryDetailModal from './features/compendium/GlossaryDetailModal.vue';
import GlossaryListItem from './features/compendium/GlossaryListItem.vue';
import DoomPoolModal from './features/doom-pool/DoomPoolModal.vue';
import OppositionModal from './features/opposition/OppositionModal.vue';
import SceneTraitsModal from './features/scene/SceneTraitsModal.vue';
import WorldPresetModal from './features/world/WorldPresetModal.vue';
import { PLAYER_HITCHES_KIND } from './features/rolls/hitchPayload.js';
import {
  describeHitchUndoAction,
  undoPlayerHitches,
} from './features/rolls/playerHitches.js';
import {
  resolveShelfRollTarget,
  SHELF_ROLL_REASON_MULTIPLE,
  SHELF_ROLL_REASON_UNAVAILABLE,
} from './features/rolls/shelfRoll.js';
import { setSystemApi } from './systemApi.js';
import {
  createDefaultActorTemplate,
  createDefaultCreature as createCreatureTemplate,
  DOOM_POOL_SETTING_KEY,
  formatCreatureBadge,
} from '../../rules.js';
import { readStoredWorldPreset } from './features/world/worldPresetRecord.js';
import './system.css';

VTTSystems.register(SYSTEM_ID, (api) => {
  setSystemApi(api);

  api.defineSystem({
    id: SYSTEM_ID,
    name: SYSTEM_NAME,
    version: SYSTEM_VERSION,

    /** Шаблон нового персонажа (без id): пресет мира, если он задан. */
    createDefaultActor() {
      let context = {};

      try {
        const recordsStore = useSystemRecordsStore(api.pinia);
        const preset = readStoredWorldPreset(recordsStore);

        if (preset) {
          context = { worldPreset: preset };
        }
      } catch {
        context = {};
      }

      return createDefaultActorTemplate(context);
    },

    /** Шаблон нового существа VTTG (без id). */
    createDefaultCreature() {
      return createCreatureTemplate();
    },

    /** Короткий бейдж существа в списке существ: кубики его трейтов. */
    getEntityListBadge(creature) {
      if (!creature || typeof creature !== 'object') {
        return undefined;
      }

      return formatCreatureBadge(creature.system);
    },
  });

  // Подтверждение удаления актёров и существ: ядро само монтирует эти окна
  // из UI-слотов; без них удалять сущности из панелей нельзя.
  if (typeof api.uiSystem === 'function') {
    api.uiSystem({
      actorDeleteConfirmModal: DeleteConfirmModal,
      creatureDeleteConfirmModal: DeleteConfirmModal,
      selectedEntityActions: SelectedActorStates,
    });
  }

  // Состояния чужих актёров доступны всем: компактно на фишке сцены.
  if (typeof api.tokenDisplay === 'function') {
    api.tokenDisplay({
      id: 'actor-states',
      component: ActorStatesTokenDisplay,
      placement: 'append',
    });
  }

  api.actorSheet({
    actorType: 'character',
    label: 'Персонаж',
    icon: 'tabler:user',
    component: CortexSheet,
  });

  const { openModal } = api.modalManager();

  // Модалки мира/мастера: открываются через modalManager.openModal, не требуют листа.
  api.modal('ActorSettingsModal', ActorSettingsModal);
  api.modal('CreatureSettingsModal', CreatureSettingsModal);
  api.modal('CreatureSheet', CreatureSheet);
  api.modal('CompendiumDataModal', CompendiumDataModal);
  api.modal('GlossaryDetailModal', GlossaryDetailModal);
  api.modal('DoomPoolModal', DoomPoolModal);
  api.modal('OppositionModal', OppositionModal);
  api.modal('SceneTraitsModal', SceneTraitsModal);
  api.modal('WorldPresetModal', WorldPresetModal);
  api.modal('CortexRollModal', CortexRollModal);

  // Справочник правил: базовый компендиум системы (data/srd/glossary).
  api.entityCard({
    type: 'glossary',
    listItemComponent: GlossaryListItem,
    openDetail: (entry) => openModal('GlossaryDetailModal', { entry }),
  });

  if (typeof api.chatFollowUpActions === 'function') {
    api.chatFollowUpActions({
      kind: PLAYER_HITCHES_KIND,
      actions: [
        {
          id: 'ignore-hitches',
          label: 'Не учитывать хитчи',
          icon: 'tabler:arrow-back-up',
          gmOnly: true,
          view: (followUp) => describeHitchUndoAction({ api, followUp }),
          run: ({ message, followUp }) => undoPlayerHitches({ api, message, followUp }),
        },
      ],
    });
  }

  // Компактная панель трейтов сцены на экране: открывается один раз за сессию
  // мира, пока пользователь сам её не скроет. Кнопка на полке действий тоже
  // открывает компактный вариант; мастеру доступна кнопка «Редактировать».
  let sceneTraitsPanelOpened = false;

  // Выделение фишек на сцене (хук `token:selected`) для кнопки броска на полке:
  // контекст полки даёт только одну фишку или fallback-персонажа, а нам важно
  // отличать «выбрано 0», «выбрана одна доступная» и «выбрано несколько».
  const tokenSelection = { sceneId: null, ids: [] };
  let shelf = null;

  function resetTokenSelection() {
    tokenSelection.sceneId = null;
    tokenSelection.ids = [];
  }

  function currentSceneTokenIds(worldStore, context) {
    const sceneId = worldStore.currentScene?.id ?? null;

    if (sceneId && tokenSelection.sceneId === sceneId) {
      return [...tokenSelection.ids];
    }

    const tokenId = typeof context?.tokenId === 'string' ? context.tokenId : '';

    return tokenId ? [tokenId] : [];
  }

  function resolveShelfRoll(worldStore, context = {}) {
    const world = worldStore.currentWorld ?? null;
    const userId = worldStore.currentUser?.id
      ?? worldStore.connectionState?.loggedAsUserId
      ?? '';
    const isGM = worldStore.isGM === true;

    return resolveShelfRollTarget({
      tokenIds: currentSceneTokenIds(worldStore, context),
      tokens: worldStore.currentScene?.tokens,
      actors: world?.actors,
      creatures: world?.creatures,
      isGM,
      userId,
    });
  }

  function describeShelfRollRefusal(reason) {
    if (reason === SHELF_ROLL_REASON_MULTIPLE) {
      return 'Выбрано несколько доступных персонажей — оставьте одного';
    }

    if (reason === SHELF_ROLL_REASON_UNAVAILABLE) {
      return 'Нет прав на бросок выбранной фишкой';
    }

    return 'Выберите на сцене фишку своего персонажа или существа';
  }

  function openShelfRoll(context = {}) {
    let worldStore;

    try {
      worldStore = useWorldStore(api.pinia);
    } catch {
      return;
    }

    const target = resolveShelfRoll(worldStore, context);

    if (!target.entity) {
      return;
    }

    if (target.kind === 'creature') {
      openModal('CortexRollModal', { creature: target.entity });
    } else {
      openModal('CortexRollModal', { actor: target.entity });
    }
  }

  function buildShelfRollButton(worldStore, context) {
    const target = resolveShelfRoll(worldStore, context);

    if (!target.entity) {
      const reason = describeShelfRollRefusal(target.reason);

      return {
        id: 'roll',
        icon: 'tabler:dice',
        label: 'Бросок',
        tooltip: reason,
        disabled: true,
        disabledReason: reason,
      };
    }

    const name = target.entity.name || 'Без имени';

    return {
      id: 'roll',
      icon: 'tabler:dice',
      label: 'Бросок',
      tooltip: `Бросить пул: ${name}`,
      onClick: (clickContext) => openShelfRoll(clickContext ?? context),
    };
  }

  function openCompactSceneTraits() {
    return openModal('SceneTraitsModal', {
      _modalKey: 'scene-traits-panel',
      compact: true,
    });
  }

  function openSceneTraitsPanel() {
    if (sceneTraitsPanelOpened) {
      return;
    }

    try {
      const worldStore = useWorldStore(api.pinia);

      if (!worldStore.currentScene) {
        return;
      }

      openCompactSceneTraits();
      sceneTraitsPanelOpened = true;
    } catch {
      // Интерфейс мира ещё не готов — попробуем на следующем хуке.
    }
  }

  api.hooks?.on?.('render:scene', openSceneTraitsPanel);
  api.hooks?.on?.('ready', openSceneTraitsPanel);
  api.hooks?.on?.('token:selected', (sceneId, tokenIds) => {
    tokenSelection.sceneId = typeof sceneId === 'string' ? sceneId : null;
    tokenSelection.ids = Array.isArray(tokenIds)
      ? tokenIds.filter((id) => typeof id === 'string' && id)
      : [];
    shelf?.refresh?.();
  });
  api.hooks?.on?.('world:closed', () => {
    sceneTraitsPanelOpened = false;
    resetTokenSelection();
  });
  openSceneTraitsPanel();

  // Полка действий слева от хотбара: инструменты мира не привязаны к листу.
  if (typeof api.actionShelf === 'function') {
    shelf = api.actionShelf({
      list: (context = {}) => {
        const buttons = [];
        let doomEnabled = false;
        let worldStore = null;

        try {
          worldStore = useWorldStore(api.pinia);
        } catch {
          worldStore = null;
        }

        const isGM = worldStore ? worldStore.isGM === true : context.isGM === true;

        if (worldStore) {
          buttons.push(buildShelfRollButton(worldStore, context));
        }

        try {
          // Стор настроек мира доступен во время работы приложения.
          const store = useSystemSettingsStore(api.pinia);

          doomEnabled = store.getValue(DOOM_POOL_SETTING_KEY) === true;
        } catch {
          doomEnabled = false;
        }

        if (doomEnabled) {
          buttons.push({
            id: 'doom-pool',
            icon: 'tabler:skull',
            label: 'Doom Pool',
            tooltip: isGM ? 'Пул мастера' : 'Doom Pool (только просмотр)',
            onClick: () => openModal('DoomPoolModal', {}),
          });
        }

        buttons.push({
          id: 'scene-traits',
          icon: 'tabler:flame',
          label: 'Трейты сцены',
          tooltip: isGM ? 'Трейты текущей сцены' : 'Трейты сцены (просмотр)',
          onClick: () => openCompactSceneTraits(),
        });

        if (isGM) {
          buttons.push({
            id: 'world-preset',
            icon: 'tabler:book-2',
            label: 'Пресет мира',
            tooltip: 'Собственный пресет мира',
            onClick: () => openModal('WorldPresetModal', {}),
          });
          buttons.push({
            id: 'opposition',
            icon: 'tabler:swords',
            label: 'Оппозиция',
            tooltip: 'Бросок оппозиции мастера',
            onClick: () => openModal('OppositionModal', {}),
          });
        }

        return buttons;
      },
    });

    api.hooks?.on?.('settings:updated', () => shelf?.refresh?.());
  }
});
