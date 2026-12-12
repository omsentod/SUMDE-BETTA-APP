// Web App Manifest — bikin situs bisa "Add to Home Screen" dan terbuka
// dalam mode standalone (tanpa address bar / toolbar browser).
// Next.js otomatis serve file ini di /manifest.webmanifest + inject <link rel="manifest">.
export default function manifest() {
    return {
        id: '/',
        name: 'SUMDE BETTA',
        short_name: 'SUMDE BETTA',
        description: 'Koleksi ikan cupang hias pilihan dan gallery eksklusif SUMDE BETTA.',
        start_url: '/',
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
