// Lets phones install the website as an app ("Add to Home screen").
// The banner, the step-by-step guide and the Help page card are in src/components/InstallApp.js.
export default function manifest() {
  return {
    name: 'Lanka Women E-Market',
    short_name: 'Women E-Market',
    description: 'Shop authentic handicrafts, agri-products and textiles directly from women entrepreneurs across Sri Lanka.',
    id: '/',
    start_url: '/?source=app',
    scope: '/',
    lang: 'si',
    dir: 'ltr',
    display: 'standalone',
    orientation: 'portrait',
    // Cinnamon & Saffron palette (app/palette.css): cream page, cinnamon bar
    background_color: '#faf4ea',
    theme_color: '#7a3e1d',
    categories: ['shopping', 'business', 'lifestyle'],
    prefer_related_applications: false,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    // Pictures shown in the install window on Android (phone shape) and on computers (wide)
    screenshots: [
      { src: '/icons/screenshot-store.png', sizes: '540x1170', type: 'image/png', form_factor: 'narrow', label: 'Shop from women entrepreneurs' },
      { src: '/icons/screenshot-orders.png', sizes: '540x1170', type: 'image/png', form_factor: 'narrow', label: 'Follow your order step by step' },
      { src: '/icons/screenshot-wide.png', sizes: '1280x800', type: 'image/png', form_factor: 'wide', label: 'Lanka Women E-Market' },
    ],
    // Long-press the app icon for these
    shortcuts: [
      { name: 'Store', url: '/store', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'My orders', url: '/account#orders', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Help', url: '/support', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
