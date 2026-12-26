import { mount } from 'svelte';
import en from '../../lang/en.json';
import App from './App.svelte';

function lookup(path: string): string {
  const value = path.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], en);
  return typeof value === 'string' ? value : path;
}

Object.assign(globalThis, {
  game: {
    i18n: {
      localize: lookup,
      format: (path: string, data: Record<string, unknown>) => lookup(path).replace(/\{(\w+)\}/g, (_, key: string) => String(data[key])),
    },
  },
});

mount(App, { target: document.getElementById('app')! });
