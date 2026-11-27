import { getInitData } from './telegram';

const GAS_URL = (import.meta.env.VITE_GAS_URL || '').trim();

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
}

export interface Hello {
  version: string;
  user: {
    id: string;
    username: string;
    firstName: string;
    displayName: string;
    staff: { nickname: string; fullname: string; role: string; unit: string } | null;
  };
}

const MESSAGES: Record<string, string> = {
  bad_signature: 'Sesi Telegram tidak sah. Tutup dan buka semula Mini App ya.',
  missing_hash: 'Sesi Telegram tidak sah. Tutup dan buka semula Mini App ya.',
  bad_init_data: 'Sesi Telegram tidak sah. Tutup dan buka semula Mini App ya.',
  expired: 'Sesi sudah tamat tempoh. Tutup dan buka semula Mini App ya.',
  bot_token_missing: 'Bot belum dikonfigurasi. Sila hubungi pentadbir.',
  invalid_input: 'Sila lengkapkan semua medan dengan betul.',
  vehicle_full: 'Maaf, kenderaan pada tarikh itu dah ditempah orang lain.',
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
): Promise<T> {
  const initData = getInitData();
  if (!initData) {
    throw new Error('Buka Mini App ini terus dari Telegram ya.');
  }
  if (!GAS_URL) {
    throw new Error('VITE_GAS_URL belum diset dalam .env.');
  }

  const res = await fetch(GAS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: `miniapp:${action}`, initData, ...payload }),
    redirect: 'follow',
  });

  let json: Record<string, unknown>;
  try {
    json = await res.json() as Record<string, unknown>;
  } catch {
    throw new Error(`Respons server bukan JSON (status ${res.status}).`);
  }

  if (json.ok !== true) {
    const code = String(json.error || 'server_error');
    throw new Error(MESSAGES[code] || MESSAGES.server_error);
  }
  return json as unknown as T;
}
