import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { initLocale } from '$lib/i18n/index.svelte';

const target = document.getElementById('app');
if (!target) {
  throw new Error('Root element #app not found');
}

// Prevent iOS Safari pinch-to-zoom gestures on mobile
if (typeof document !== 'undefined') {
  const preventGesture = (event: Event) => event.preventDefault();
  document.addEventListener('gesturestart', preventGesture, { passive: false });
  document.addEventListener('gesturechange', preventGesture, { passive: false });
}

void initLocale().finally(() => {
  mount(App, { target });
});
