/**
 * Build a Web App Manifest payload for a specific standalone entry route.
 * Keeps `scope: '/'` so login/workspace redirects stay inside the standalone app shell.
 */
export function buildPwaManifest({ id, name, shortName, description, startUrl }) {
  return {
    id,
    name,
    short_name: shortName || name,
    description,
    start_url: startUrl,
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#FFFFFF',
    theme_color: '#FFFFFF',
    lang: 'id',
    icons: [
      { src: '/img/logo.png', sizes: '256x256', type: 'image/png', purpose: 'any' },
    ],
  };
}
