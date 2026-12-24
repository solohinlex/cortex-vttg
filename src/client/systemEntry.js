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
  api.hooks?.on?.('world:closed', () => {
    sceneTraitsPanelOpened = false;
  });
  openSceneTraitsPanel();

  // Полка действий слева от хотбара: инструменты мира не привязаны к листу.
  if (typeof api.actionShelf === 'function') {
    const shelf = api.actionShelf({
      list: ({ isGM }) => {
        const buttons = [];
        let doomEnabled = false;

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
