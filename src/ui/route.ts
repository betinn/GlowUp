/**
 * The two addresses of the app: the home screen and the document photo tool, `/3x4`, which a search or a shared
 * link opens straight. Moving between them changes the address without loading the page again, and the back
 * button of the browser goes back.
 */

import { ID_PHOTO_PATH, screenOfPath, ui } from './state.svelte';

const TITLES = {
  home: 'Glowup: editor de fotos online no navegador',
  idphoto: 'Foto 3x4 para documento, pronta para imprimir | Glowup',
} as const;

/** The address of a screen, next to the page the app was served from. */
function addressOf(screen: 'home' | 'idphoto'): string {
  const base = location.pathname.replace(new RegExp(`/${ID_PHOTO_PATH}/?$`), '/');
  return screen === 'idphoto' ? `${base}${ID_PHOTO_PATH}` : base;
}

function show(screen: 'home' | 'idphoto'): void {
  ui.screen = screen;
  document.title = TITLES[screen];
}

/** Opens the document photo tool, with its own address. */
export function goIdPhoto(): void {
  history.pushState({ glowup: 'idphoto' }, '', addressOf('idphoto'));
  show('idphoto');
}

/** Leaves the document photo tool for the home screen: back in history when the app came from there. */
export function leaveIdPhoto(): void {
  if ((history.state as { glowup?: string } | null)?.glowup === 'idphoto') history.back();
  else {
    history.replaceState(null, '', addressOf('home'));
    show('home');
  }
}

/** Follows the back and forward buttons between the two addresses. Other screens keep their own way back. */
export function followAddress(): void {
  addEventListener('popstate', () => {
    const screen = screenOfPath(location.pathname);
    if (screen === 'idphoto' || ui.screen === 'idphoto') show(screen === 'idphoto' ? 'idphoto' : 'home');
  });
}
