/**
 * Доступ к `api`, который ядро передаёт в `VTTSystems.register` при входе в мир.
 * Компоненты системы (лист, роллер) берут отсюда `api.chat()` и другие ручки.
 */

let currentApi = null;

/** @param {unknown} api */
export function setSystemApi(api) {
  currentApi = api;
}

/** @returns {any} */
export function getSystemApi() {
  if (!currentApi) {
    throw new Error('Системное API ещё не инициализировано');
  }

  return currentApi;
}
