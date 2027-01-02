// Збирає в www/ лише те, що потрібно застосунку на iPhone.
// review.html (звірка для адміністратора), screens.html (усі екрани) і zgoda.html (сторінка для батьків у браузері) в застосунок не йдуть.
import { rmSync, mkdirSync, cpSync } from 'node:fs';
const FILES = ['index.html', 'app.js', 'backend.js', 'photos.js', 'screens.js', 'screens-auth.js',
  'manifest.webmanifest', 'apple-touch-icon.png', 'favicon.ico', 'favicon-32.png', 'favicon-48.png', 'favicon-96.png',
  'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
const DIRS = ['vendor', 'img'];
rmSync('www', { recursive: true, force: true });
mkdirSync('www');
for (const f of FILES) cpSync(f, 'www/' + f);
for (const d of DIRS) cpSync(d, 'www/' + d, { recursive: true });
console.log('www/ готово:', FILES.length, 'файлів і', DIRS.join(', '));
