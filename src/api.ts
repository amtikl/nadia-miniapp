import { getInitData, isInTelegram } from './telegram';
import { callMockApi } from './mockData';

const DEFAULT_GAS_URL =
  'https://script.google.com/macros/s/AKfycbzPmQqS3ouYQF8N_iwqeq00bOnJEzpiQKWr_Mqv4ef30bXOhvJ3VryRorOnAbJkvAs/exec';

const GAS_URL = (import.meta.env.VITE_GAS_URL || DEFAULT_GAS_URL).trim();

export interface Booking {
  bid: string;
  dest: string;
  purpose: string;
  when: string;
  vehicle: string;
  status: string;
  date: string;
  time: string;
  pax: string;
  returnDate: string;
  returnTime: string;
}

export interface Config {
  vehicles: string[];
  timeSlots: string[];
  bookedDates?: Record<string, string[]>;
}

export interface StaffOption {
  nickname: string;
  fullname: string;
  role: string;
  unit: string;
}

export interface Hello {
  version: string;
  user: {
    id: string;
    username: string;
    firstName: string;
    displayName: string;
    staff: StaffOption | null;
  };
  unclaimedStaff?: StaffOption[];
}

const MESSAGES: Record<string, string> = {
  bad_signature: 'Sesi Telegram tidak sah. Tutup dan buka semula Mini App ya.',
  missing_hash: 'Sesi Telegram tidak sah. Tutup dan buka semula Mini App ya.',
  bad_init_data: 'Sesi Telegram tidak sah. Tutup dan buka semula Mini App ya.',
  expired: 'Sesi sudah tamat tempoh. Tutup dan buka semula Mini App ya.',
  bot_token_missing: 'Bot belum dikonfigurasi. Sila hubungi pentadbir.',
  invalid_input: 'Sila lengkapkan semua medan dengan betul.',
  past_date: 'Tarikh bertolak tidak boleh sebelum hari ini.',
  invalid_return: 'Tarikh atau masa pulang mestilah selepas waktu bertolak.',
  vehicle_full: 'Maaf, kenderaan pada tarikh itu dah ditempah orang lain.',
  already_claimed: 'Nama ini baru sahaja dipautkan oleh akaun lain.',
  already_linked: 'Akaun Telegram anda sudah pun dipautkan.',
  staff_not_found: 'Nama staf tidak dijumpai dalam senarai.',
  server_busy: 'Pelayan sibuk sekejap. Cuba tekan semula ya.',
  unknown_action: 'Fungsi ini belum tersedia.',
  server_error: 'Gangguan server. Cuba sebentar lagi ya.',
};

export function friendlyError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Berlaku ralat. Cuba sebentar lagi ya.';
}

export async function callApi<T>(
  action: string,
  payload: Record<string, unknown> = {},
  mockProfileKey = 'amir',
): Promise<T> {
  if (!isInTelegram()) {
    return callMockApi<T>(action, payload, mockProfileKey);
  }

  const initData = getInitData();
  if (!initData) {
    throw new Error('Buka Mini App ini terus dari Telegram ya.');
  }

  const res = await fetch(GAS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: `miniapp:${action}`, initData, ...payload }),
    redirect: 'follow',
  });

  let json: Record<string, unknown>;
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    throw new Error(`Respons server bukan JSON (status ${res.status}).`);
  }

  if (json.ok !== true) {
    const code = String(json.error || 'server_error');
    throw new Error(MESSAGES[code] || MESSAGES.server_error);
  }
  return json as unknown as T;
}

// ---- Pembantu format tarikh & masa Bahasa Melayu (selaras dengan Calendar.gs) ----
export const MALAY_MONTHS = [
  '', 'Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun',
  'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember',
];
export const WDAYS_SHORT = ['Is', 'Se', 'Ra', 'Kh', 'Ju', 'Sa', 'Ah'];
export const HARI_LONG = ['Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu', 'Ahad'];

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatDateHuman(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '—';
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}

export function dateHumanLong(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '—';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dayName = HARI_LONG[(dt.getDay() + 6) % 7];
  return `${dayName}, ${formatDateHuman(iso)}`;
}

export function slotLabel(hhmm: string): string {
  if (!hhmm) return '—';
  const parts = hhmm.split(':');
  const h = parseInt(parts[0], 10);
  const m = parts[1] || '00';
  if (!Number.isFinite(h)) return hhmm;
  const suffix = h < 12 ? 'pagi' : h === 12 ? 'tengah hari' : h < 19 ? 'petang' : 'malam';
  const h12 = h >= 1 && h <= 12 ? h : h > 12 ? h - 12 : 12;
  return `${h12}:${m} ${suffix}`;
}

export function slotLabelShort(hhmm: string): string {
  if (!hhmm) return '—';
  const parts = hhmm.split(':');
  const h = parseInt(parts[0], 10);
  const m = parts[1] || '00';
  if (!Number.isFinite(h)) return hhmm;
  const suffix = h < 12 ? 'pg' : h === 12 ? 'tgh' : h < 19 ? 'ptg' : 'mlm';
  const h12 = h >= 1 && h <= 12 ? h : h > 12 ? h - 12 : 12;
  return `${h12}:${m} ${suffix}`;
}

export function addDaysToISO(iso: string, days: number): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function diffNights(startISO: string, endISO: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startISO) || !/^\d{4}-\d{2}-\d{2}$/.test(endISO)) return 0;
  const [y1, m1, d1] = startISO.split('-').map(Number);
  const [y2, m2, d2] = endISO.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.max(0, Math.round((t2 - t1) / 86400000));
}
