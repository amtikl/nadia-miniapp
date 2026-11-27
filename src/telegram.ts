// Pembalut tipis di atas Telegram WebApp JS API.
// Menyokong Mod Telegram Sebenar dan Mod Simulasi Browser.

export interface TgUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export interface MainButtonApi {
  isVisible: boolean;
  setText(text: string): MainButtonApi;
  setParams(params: {
    text?: string;
    color?: string;
    text_color?: string;
    is_active?: boolean;
    is_visible?: boolean;
  }): MainButtonApi;
  show(): MainButtonApi;
  hide(): MainButtonApi;
  enable(): MainButtonApi;
  disable(): MainButtonApi;
  showProgress(leaveActive?: boolean): MainButtonApi;
  hideProgress(): MainButtonApi;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
}

export interface BackButtonApi {
  isVisible: boolean;
  show(): void;
  hide(): void;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
}

export interface WebApp {
  initData: string;
  initDataUnsafe: { user?: TgUser; [key: string]: unknown };
  colorScheme: 'light' | 'dark';
  themeParams: Record<string, string>;
  MainButton?: MainButtonApi;
  BackButton?: BackButtonApi;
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
  if (isInTelegram()) {
    try {
      wa.ready();
      wa.expand();
    } catch { /* versi lama */ }
  }
  return wa;
}

export function applyTheme(wa?: WebApp, forcedScheme?: 'light' | 'dark'): void {
  const inTg = isInTelegram();
  const scheme = forcedScheme || (inTg ? wa?.colorScheme : 'light') || 'light';
  const dark = scheme === 'dark';
  const p = inTg ? (wa?.themeParams || {}) : {};

  const vars: Record<string, string> = {
    '--tg-bg': p.bg_color || (dark ? '#17212b' : '#ffffff'),
    '--tg-text': p.text_color || (dark ? '#f1f5f9' : '#0f172a'),
    '--tg-hint': p.hint_color || (dark ? '#8e9bab' : '#64748b'),
    '--tg-button': p.button_color || '#3390ec',
    '--tg-button-text': p.button_text_color || '#ffffff',
    '--tg-secondary-bg': p.secondary_bg_color || (dark ? '#232e3c' : '#f1f5f9'),
    '--tg-border': dark ? '#334155' : '#e2e8f0',
  };
  Object.entries(vars).forEach(([k, v]) =>
    document.documentElement.style.setProperty(k, v));
  document.body.dataset.theme = scheme;
}

export function haptic(kind: 'light' | 'medium' | 'success' | 'error' = 'light'): void {
  if (!isInTelegram()) return;
  try {
    const type = kind === 'success' ? 'medium' : kind === 'error' ? 'heavy' : kind;
    getWebApp()?.HapticFeedback?.impactOccurred(type);
  } catch { /* abaikan */ }
}

export function showAlert(message: string): void {
  if (isInTelegram()) {
    try {
      const wa = getWebApp();
      if (wa) {
        wa.showAlert(message);
        return;
      }
    } catch { /* fallback */ }
  }
  window.alert(message);
}

export function syncMainButton(opts: {
  visible: boolean;
  text: string;
  color?: string;
  loading?: boolean;
  disabled?: boolean;
}): void {
  if (!isInTelegram()) return;
  const mb = getWebApp()?.MainButton;
  if (!mb) return;
  try {
    mb.setParams({
      text: opts.text,
      color: opts.color || '#3390ec',
      text_color: '#ffffff',
      is_visible: opts.visible,
      is_active: !opts.disabled && !opts.loading,
    });
    if (opts.loading) mb.showProgress(false);
    else mb.hideProgress();
  } catch { /* versi lama */ }
}

export function syncBackButton(visible: boolean): void {
  if (!isInTelegram()) return;
  const bb = getWebApp()?.BackButton;
  if (!bb) return;
  try {
    if (visible) bb.show();
    else bb.hide();
  } catch { /* versi lama */ }
}
