// Pembalut tipis di atas Telegram WebApp JS API.
// Boleh ditukar ke @telegram-apps/sdk kemudian tanpa ubah App.tsx.

export interface TgUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export interface WebApp {
  initData: string;
  initDataUnsafe: { user?: TgUser; [key: string]: unknown };
  colorScheme: 'light' | 'dark';
  themeParams: Record<string, string>;
  ready(): void;
  expand(): void;
  close(): void;
  onEvent(event: string, cb: () => void): void;
  showAlert(message: string): void;
  HapticFeedback?: {
    impactOccurred(type: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): void;
  };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: WebApp };
  }
}

export function getWebApp(): WebApp | undefined {
  return window.Telegram?.WebApp;
}

export function isInTelegram(): boolean {
  return !!getWebApp()?.initData;
}

export function getInitData(): string {
  return getWebApp()?.initData || '';
}

export function getTgUser(): TgUser | undefined {
  return getWebApp()?.initDataUnsafe?.user;
}

export function initTelegram(): WebApp | undefined {
  const wa = getWebApp();
  if (!wa) return undefined;
  wa.ready();
  try { wa.expand(); } catch { /* versi lama */ }
  return wa;
}

export function applyTheme(wa?: WebApp): void {
  const p = wa?.themeParams || {};
  const dark = wa?.colorScheme === 'dark';
  const vars: Record<string, string> = {
    '--tg-bg': p.bg_color || (dark ? '#17212b' : '#ffffff'),
    '--tg-text': p.text_color || (dark ? '#ffffff' : '#0f172a'),
    '--tg-hint': p.hint_color || (dark ? '#8e9bab' : '#6b7280'),
    '--tg-button': p.button_color || '#3390ec',
    '--tg-button-text': p.button_text_color || '#ffffff',
    '--tg-secondary-bg': p.secondary_bg_color || (dark ? '#232e3c' : '#f1f3f5'),
    '--tg-border': p.hint_color || (dark ? '#3b4a5a' : '#e5e7eb'),
  };
  Object.entries(vars).forEach(([k, v]) =>
    document.documentElement.style.setProperty(k, v));
  document.body.dataset.theme = wa?.colorScheme || 'light';
}

export function haptic(kind: 'light' | 'medium' | 'success' | 'error' = 'light'): void {
  try {
    const type = kind === 'success' ? 'medium' : kind === 'error' ? 'heavy' : kind;
    getWebApp()?.HapticFeedback?.impactOccurred(type);
  } catch { /* di luar Telegram */ }
}

export function showAlert(message: string): void {
  try {
    const wa = getWebApp();
    if (wa) wa.showAlert(message);
    else window.alert(message);
  } catch {
    window.alert(message);
  }
}
