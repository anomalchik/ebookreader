import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { initLocale } from '$lib/i18n/index.svelte';

const target = document.getElementById('app');
if (!target) {
  throw new Error('Root element #app not found');
}

void initLocale().finally(() => {
  mount(App, { target });
});
