// Data & pengawal simulasi untuk Mod Mockup Browser (apabila dibuka di luar Telegram).
import type { Booking, Config, Hello } from './api';

export interface MockProfile {
  key: string;
  label: string;
  hello: Hello;
}

export const MOCK_PROFILES: MockProfile[] = [
  {
    key: 'amir',
    label: 'Encik Amir (Pentadbiran)',
    hello: {
      version: 'mockup-4stage-v1',
      user: {
        id: '900001',
        username: 'amir_kkpp',
        firstName: 'Amir',
        displayName: 'Encik Amir',
        staff: {
          nickname: 'Encik Amir',
          fullname: 'Amiruddin bin Ahmad',
          role: 'Pegawai Tadbir',
          unit: 'Unit Pentadbiran',
        },
      },
    },
  },
  {
    key: 'siti',
    label: 'Puan Siti (Akademik)',
    hello: {
      version: 'mockup-4stage-v1',
      user: {
        id: '900002',
        username: 'siti_kkpp',
        firstName: 'Siti',
        displayName: 'Puan Siti',
        staff: {
          nickname: 'Puan Siti',
          fullname: 'Siti Nurhaliza binti Hassan',
          role: 'Pensyarah',
          unit: 'Unit Kejuruteraan',
        },
      },
    },
  },
  {
    key: 'baru',
    label: 'Staf Baharu (Belum Paut ID)',
    hello: {
      version: 'mockup-4stage-v1',
      user: {
        id: '900099',
        username: 'staf_baru',
        firstName: 'Rizal',
        displayName: 'Rizal',
        staff: null,
      },
      unclaimedStaff: [
        { nickname: 'RIZAL', fullname: 'TS. MD RIZAL BIN RAMLI', role: 'Pengarah', unit: '' },
        { nickname: 'ROHANIZAH', fullname: 'ROHANIZAH BINTI RAHMAT', role: 'Timbalan Pengarah (Akademik)', unit: '' },
        { nickname: 'AMUTHA', fullname: 'AMUTHA A/P MUNIA NENDI', role: 'Pegawai Peperiksaan', unit: '' },
      ],
    },
  },
];

export const MOCK_CONFIG: Config = {
  vehicles: ['Hiace (van)', 'Persona (kereta)'],
  timeSlots: ['08:00', '09:00', '10:00', '14:00', '15:00', '20:00'],
};

const STORAGE_KEY = 'nadia_mock_bookings_v1';

function addDaysISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getMockBookedDates(): Record<string, string[]> {
  return {
    [addDaysISO(2)]: ['Hiace (van)'],
    [addDaysISO(4)]: ['Persona (kereta)'],
    [addDaysISO(6)]: ['Hiace (van)', 'Persona (kereta)'],
  };
}

function initialMockBookings(): Booking[] {
  const d3 = addDaysISO(3);
  const d5 = addDaysISO(5);
  return [
    {
      bid: 'BK20261125-DEMO01',
      dest: 'Putrajaya',
      purpose: 'Mesyuarat Penyelarasan JPPKK',
      when: `${d3} 08:00`,
      vehicle: 'Persona (kereta)',
      status: 'Approved',
      date: d3,
      time: '08:00',
      pax: '3',
      returnDate: d3,
      returnTime: '17:00',
    },
    {
      bid: 'BK20261126-DEMO02',
      dest: 'Kuantan',
      purpose: 'Lawatan Industri Pelajar',
      when: `${d5} 09:00`,
      vehicle: 'Hiace (van)',
      status: 'Pending',
      date: d5,
      time: '09:00',
      pax: '10',
      returnDate: '',
      returnTime: '',
    },
  ];
}

export function loadMockBookings(): Booking[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as Booking[];
    }
  } catch { /* abaikan */ }
  const seed = initialMockBookings();
  saveMockBookings(seed);
  return seed;
}

export function saveMockBookings(list: Booking[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch { /* abaikan */ }
}

export function resetMockBookings(): Booking[] {
  const seed = initialMockBookings();
  saveMockBookings(seed);
  return seed;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function callMockApi<T>(
  action: string,
  payload: Record<string, unknown>,
  profileKey: string,
): Promise<T> {
  await delay(action === 'create_booking' ? 500 : 180);

  if (action === 'hello') {
    const found = MOCK_PROFILES.find((p) => p.key === profileKey) || MOCK_PROFILES[0];
    return { ok: true, ...found.hello } as unknown as T;
  }

  if (action === 'claim_profile') {
    const fn = String(payload.fullname || '').trim();
    const list = (MOCK_PROFILES.find((p) => p.key === 'baru')?.hello.unclaimedStaff) || [];
    const hit = list.find((s) => s.fullname === fn) || { nickname: fn, fullname: fn, role: 'Staf', unit: '' };
    return { ok: true, staff: hit, displayName: hit.nickname || hit.fullname } as unknown as T;
  }

  if (action === 'config') {
    return { ok: true, ...MOCK_CONFIG, bookedDates: getMockBookedDates() } as unknown as T;
  }

  if (action === 'availability') {
    const date = String(payload.date || '');
    const vehicle = String(payload.vehicle || '');
    const map = getMockBookedDates();
    const full = (map[date] || []).includes(vehicle);
    return { ok: true, date, vehicle, full } as unknown as T;
  }

  if (action === 'my_bookings') {
    return { ok: true, bookings: loadMockBookings() } as unknown as T;
  }

  if (action === 'create_booking') {
    const p = (payload.payload || {}) as Record<string, unknown>;
    const date = String(p.date || '');
    const vehicle = String(p.vehicle || '');
    const map = getMockBookedDates();
    if ((map[date] || []).includes(vehicle)) {
      throw new Error('Maaf, kenderaan pada tarikh itu dah ditempah orang lain.');
    }

    const now = new Date();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    const bid = `BK${ymd}-${rand}`;

    const newItem: Booking = {
      bid,
      dest: String(p.dest || ''),
      purpose: String(p.purpose || ''),
      when: `${date} ${String(p.time || '')}`,
      vehicle,
      status: 'Pending',
      date,
      time: String(p.time || ''),
      pax: String(p.pax || '1'),
      returnDate: String(p.returnDate || ''),
      returnTime: String(p.returnTime || ''),
    };

    const current = loadMockBookings();
    saveMockBookings([newItem, ...current]);
    return { ok: true, bid } as unknown as T;
  }

  throw new Error('Fungsi ini belum tersedia.');
}
