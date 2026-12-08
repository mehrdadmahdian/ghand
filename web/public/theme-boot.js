// Runs before the app: paint with the last theme shown so colours don't flash.
try { document.documentElement.dataset.theme = localStorage.getItem('theme-last') || 'blue' } catch (e) { document.documentElement.dataset.theme = 'blue' }
