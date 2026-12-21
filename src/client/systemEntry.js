/**
 * Точка входа клиентской части системы `cortex-prime`.
 *
 * Собирается Vite в один IIFE-бандл `client.js`: модули приложения (`@/…`,
 * `vue`, `@vtt/shared`) остаются внешними и берутся из `globalThis.__VTTHost`
 * и `globalThis.Vue` во время работы.
 */

/* global VTTSystems */
import { SYSTEM_ID, SYSTEM_NAME, SYSTEM_VERSION } from './consts.js';
import CortexSheet from './CortexSheet.vue';
import { createDefaultActorTemplate } from '../../rules.js';
import './system.css';

VTTSystems.register(SYSTEM_ID, (api) => {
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
});
