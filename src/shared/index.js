/**
 * Общие (сервер + клиент) правила системы Cortex Prime: ядро, пресеты и
 * опциональные фичи. Импортируется и серверным `index.js`, и клиентским бандлом.
 */

export * from './core.js';
export * from './creatures.js';
export * from './presets/base.js';
export * from './presets/index.js';
export * from './presets/world.js';
export * from './features/doom-pool.js';
export * from './features/scene-traits.js';
