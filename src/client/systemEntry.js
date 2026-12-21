/**
 * Точка входа клиентской части системы `cortex-prime`.
 *
 * Собирается Vite в один IIFE-бандл `client.js`: модули приложения (`@/…`,
 * `vue`, `@vtt/shared`) остаются внешними и берутся из `globalThis.__VTTHost`
 * и `globalThis.Vue` во время работы.
 */

/* global VTTSystems */
import { SYSTEM_ID, SYSTEM_NAME, SYSTEM_VERSION } from './consts.js';
import { useSystemSettingsStore } from '@/stores/systemSettingsStore';
import CortexSheet from './CortexSheet.vue';
import ActorSettingsModal from './features/actor-settings/ActorSettingsModal.vue';
import DoomPoolModal from './features/doom-pool/DoomPoolModal.vue';
import OppositionModal from './features/opposition/OppositionModal.vue';
import { setSystemApi } from './systemApi.js';
import { createDefaultActorTemplate, DOOM_POOL_SETTING_KEY } from '../../rules.js';
import './system.css';

VTTSystems.register(SYSTEM_ID, (api) => {
  setSystemApi(api);

  api.defineSystem({
    id: SYSTEM_ID,
    name: SYSTEM_NAME,
    version: SYSTEM_VERSION,

    /** Шаблон нового персонажа (без id). */
    createDefaultActor() {
      return createDefaultActorTemplate();
    },
  });

  api.actorSheet({
    actorType: 'character',
    label: 'Персонаж',
    icon: 'tabler:user',
    component: CortexSheet,
  });

  // Модалки мира/мастера: открываются через modalManager.openModal, не требуют листа.
  api.modal('ActorSettingsModal', ActorSettingsModal);
  api.modal('DoomPoolModal', DoomPoolModal);
  api.modal('OppositionModal', OppositionModal);

  const { openModal } = api.modalManager();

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

        if (isGM) {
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
