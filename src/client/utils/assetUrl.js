/**
 * Преобразует путь к файлу мира (или готовый URL) в адрес для <img>.
 * Пути из AssetBrowser обычно относительные (`data/actors/<id>/file.png`).
 *
 * @param {string} url путь или URL
 * @param {number | undefined} worldPort порт сервера мира
 * @returns {string}
 */
export function resolveAssetUrl(url, worldPort) {
  if (!url) {
    return '';
  }

  if (
    url.startsWith('http://')
    || url.startsWith('https://')
    || url.startsWith('blob:')
    || url.startsWith('data:')
  ) {
    return url;
  }

  const clean = url.replace(/^\/+/, '');

  if (clean.startsWith('public/')) {
    const tail = clean.slice('public/'.length);

    if (worldPort) {
      const base = `${window.location.protocol}//${window.location.hostname}:${worldPort}`;

      return `${base}/world-assets/${tail}`;
    }

    return `/world-assets/${tail}`;
  }

  if (worldPort) {
    const base = `${window.location.protocol}//${window.location.hostname}:${worldPort}`;

    return `${base}/world/${clean}`;
  }

  return `/${clean}`;
}
