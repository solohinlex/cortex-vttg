/**
 * Глубокая копия JSON-данных системы (без функций, дат и циклических ссылок).
 * @param {unknown} value
 * @returns {any}
 */
export function cloneJson(value) {
  return JSON.parse(JSON.stringify(value ?? null));
}
