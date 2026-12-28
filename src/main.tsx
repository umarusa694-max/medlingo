import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

declare const __MEDLINGO_IS_BUILD__: boolean;

const isProductionBundle =
  typeof __MEDLINGO_IS_BUILD__ !== 'undefined' ? __MEDLINGO_IS_BUILD__ : import.meta.env.PROD;

function setupServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  if (isProductionBundle) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => {
        reg.update().catch(() => {});
        if (!hadController) {
          refreshing = true; // Avoid unnecessary reload on first install activation
        }
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              installing.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        });
      })
      .catch((err) => {
        console.warn('[PWA] Service worker registration skipped:', err?.message || err);
      });
  } else {
    // Development mode uses Vite HMR modules and must never cache stale dev shells
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
  }
}

if (document.readyState === 'complete') {
  setupServiceWorker();
} else {
  window.addEventListener('load', setupServiceWorker);
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
