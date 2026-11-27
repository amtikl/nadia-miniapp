import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addDaysToISO,
  callApi,
  dateHumanLong,
  diffNights,
  formatDateHuman,
  friendlyError,
  MALAY_MONTHS,
  slotLabel,
  slotLabelShort,
  todayISO,
  WDAYS_SHORT,
  type Booking,
  type Config,
  type Hello,
} from './api';
import { getMockBookedDates, MOCK_PROFILES, resetMockBookings } from './mockData';
import {
  applyTheme,
  getTgUser,
  getWebApp,
  haptic,
  initTelegram,
  isInTelegram,
  showAlert,
  syncBackButton,
  syncMainButton,
} from './telegram';

type Step = 1 | 2 | 3 | 4 | 5;
type ReturnMode = 'same_day' | 'other_date' | 'one_way';

interface FormState {
  dest: string;
  purpose: string;
  vehicle: string;
  pax: number;
  date: string;
  time: string;
  returnMode: ReturnMode;
  returnDate: string;
  returnTime: string;
}

const DEST_QUICK = [
  { label: 'Kuala Lumpur', icon: '🏙️' },
  { label: 'Terengganu', icon: '🌊' },
  { label: 'Melaka', icon: '🏛️' },
  { label: 'Johor', icon: '🌴' },
  { label: 'Pulau Pinang', icon: '🌉' },
  { label: 'KLIA', icon: '✈️' },
  { label: 'Putrajaya', icon: '🏢' },
];

const PURPOSE_QUICK = [
  { label: 'Mesyuarat', icon: '📋' },
  { label: 'Kursus / Bengkel', icon: '🎓' },
  { label: 'Program Pelajar', icon: '🎒' },
  { label: 'Urusan Rasmi', icon: '💼' },
];

const ALL_RETURN_SLOTS = ['10:00', '12:00', '13:00', '14:30', '16:30', '17:00', '18:00', '20:00', '21:00', '22:00', '23:00'];
const OVERNIGHT_RETURN_SLOTS = ['10:00', '12:00', '14:30', '17:00', '18:00', '21:00'];

const STATUS_CLASS: Record<string, string> = {
  pending: 'badge warn',
  approved: 'badge ok',
  diluluskan: 'badge ok',
  rejected: 'badge bad',
  ditolak: 'badge bad',
};

function badgeClass(status: string): string {
  return STATUS_CLASS[status.trim().toLowerCase()] || 'badge';
}

function vehicleMeta(name: string): { icon: string; title: string; cap: number; desc: string } {
  const low = name.toLowerCase();
  if (low.includes('hiace') || low.includes('van')) {
    return { icon: '🚐', title: name, cap: 11, desc: 'Muat ~11 pax · Rombongan' };
  }
  return { icon: '🚗', title: name, cap: 4, desc: 'Muat 4 pax · Pantas' };
}

function makeInitialForm(cfg: Config): FormState {
  return {
    dest: '',
    purpose: '',
    vehicle: cfg.vehicles[0] || 'Hiace (van)',
    pax: 2,
    date: '',
    time: cfg.timeSlots[0] || '08:00',
    returnMode: 'same_day',
    returnDate: '',
    returnTime: '17:00',
  };
}

export default function App() {
  const inTg = isInTelegram();
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [mockProfile, setMockProfile] = useState<string>(MOCK_PROFILES[0].key);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hello, setHello] = useState<Hello | null>(null);
  const [config, setConfig] = useState<Config>({
    vehicles: ['Hiace (van)', 'Persona (kereta)'],
    timeSlots: ['08:00', '09:00', '10:00', '14:00', '15:00', '20:00'],
  });
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [tab, setTab] = useState<'new' | 'list'>('new');
  const [step, setStep] = useState<Step>(1);
  const [form, setForm] = useState<FormState>(() => makeInitialForm(config));

  const [customDest, setCustomDest] = useState(false);
  const [customPurpose, setCustomPurpose] = useState(false);
  const [customTime, setCustomTime] = useState(false);
  const [jadualPhase, setJadualPhase] = useState<'pergi' | 'pulang'>('pergi');
  const [customReturnTime, setCustomReturnTime] = useState(false);

  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth() + 1);
  const [retCalYear, setRetCalYear] = useState(now.getFullYear());
  const [retCalMonth, setRetCalMonth] = useState(now.getMonth() + 1);
  const [liveFullDates, setLiveFullDates] = useState<Record<string, boolean>>({});
  const [checkingDate, setCheckingDate] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submittedBid, setSubmittedBid] = useState('');

  const [selectedStaffName, setSelectedStaffName] = useState('');
  const [staffQuery, setStaffQuery] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [skipClaim, setSkipClaim] = useState(false);

  const mockBookedMap = useMemo(() => getMockBookedDates(), []);

  const refreshBookings = useCallback(async (profileKey: string) => {
    const res = await callApi<{ bookings: Booking[] }>('my_bookings', {}, profileKey);
    setBookings(res.bookings || []);
  }, []);

  useEffect(() => {
    const wa = initTelegram();
    applyTheme(wa, inTg ? undefined : theme);
  }, [inTg, theme]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    (async () => {
      try {
        const [h, c] = await Promise.all([
          callApi<Hello>('hello', {}, mockProfile),
          callApi<Config>('config', {}, mockProfile),
        ]);
        if (!alive) return;
        setHello(h);
        setConfig(c);
        setForm((f) => ({
          ...f,
          vehicle: f.vehicle || c.vehicles[0] || 'Hiace (van)',
          time: f.time || c.timeSlots[0] || '08:00',
        }));
        await refreshBookings(mockProfile);
      } catch (e) {
        if (alive) setError(friendlyError(e));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [mockProfile, refreshBookings]);

  const displayName =
    hello?.user.displayName || getTgUser()?.first_name || 'Tuan/Puan';

  const needsClaim =
    !loading && !!hello && !hello.user.staff && (hello.unclaimedStaff?.length || 0) > 0 && !skipClaim;

  const filteredStaff = useMemo(() => {
    const list = hello?.unclaimedStaff || [];
    const q = staffQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.fullname.toLowerCase().includes(q) ||
        s.nickname.toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q),
    );
  }, [hello?.unclaimedStaff, staffQuery]);

  const handleClaimProfile = useCallback(async () => {
    if (!selectedStaffName) {
      setError('Sila pilih nama anda daripada senarai terlebih dahulu.');
      haptic('error');
      return;
    }
    setClaiming(true);
    setError('');
    try {
      const res = await callApi<{ staff: Hello['user']['staff']; displayName: string }>(
        'claim_profile',
        { fullname: selectedStaffName },
        mockProfile,
      );
      haptic('success');
      setHello((prev) =>
        prev
          ? {
              ...prev,
              user: { ...prev.user, staff: res.staff, displayName: res.displayName },
              unclaimedStaff: [],
            }
          : prev,
      );
      await refreshBookings(mockProfile);
    } catch (e) {
      haptic('error');
      setError(friendlyError(e));
    } finally {
      setClaiming(false);
    }
  }, [selectedStaffName, mockProfile, refreshBookings]);

  function setField<K extends keyof FormState>(key: K, val: FormState[K]) {
    setForm((f) => ({ ...f, [key]: val }));
  }

  function isDateFull(iso: string): boolean {
    const fromCfg = config.bookedDates?.[iso] || (!inTg ? mockBookedMap[iso] : []) || [];
    return fromCfg.includes(form.vehicle) || !!liveFullDates[`${iso}__${form.vehicle}`];
  }

  async function selectDate(iso: string) {
    if (iso < todayISO()) return;
    if (isDateFull(iso)) {
      haptic('error');
      showAlert(`Maaf, ${form.vehicle} sudah penuh pada ${formatDateHuman(iso)}.`);
      return;
    }
    haptic('light');
    setForm((f) => ({
      ...f,
      date: iso,
      returnDate: f.returnMode === 'other_date' && f.returnDate && f.returnDate < iso ? iso : f.returnDate,
    }));

    if (inTg) {
      setCheckingDate(true);
      try {
        const res = await callApi<{ full: boolean }>('availability', {
          date: iso,
          vehicle: form.vehicle,
        });
        if (res.full) {
          setLiveFullDates((prev) => ({ ...prev, [`${iso}__${form.vehicle}`]: true }));
          setField('date', '');
          haptic('error');
          showAlert(`Maaf, ${form.vehicle} baru sahaja penuh pada ${formatDateHuman(iso)}.`);
        }
      } catch { /* abaikan ralat rangkaian sementara */ }
      finally { setCheckingDate(false); }
    }
  }

  function stepPergiError(): string | null {
    if (!form.date) return 'Sila pilih tarikh bertolak pada kalendar.';
    if (form.date < todayISO()) return 'Tarikh bertolak tidak boleh sebelum hari ini.';
    if (!form.time) return 'Sila pilih masa bertolak.';
    return null;
  }

  function stepPulangError(): string | null {
    if (form.returnMode === 'same_day') {
      if (!form.returnTime) return 'Sila pilih jangkaan masa pulang.';
      if (form.returnTime <= form.time) {
        return 'Masa pulang mesti selepas masa bertolak bagi perjalanan balik hari sama.';
      }
    }
    if (form.returnMode === 'other_date') {
      if (!form.returnDate) return 'Sila pilih tarikh pulang.';
      if (form.returnDate <= form.date) {
        return 'Bagi perjalanan bermalam, sila pilih tarikh pulang selepas tarikh pergi (atau pilih Balik Hari).';
      }
      if (!form.returnTime) return 'Sila pilih jangkaan masa pulang.';
    }
    return null;
  }

  function stepError(s: Step): string | null {
    if (s === 1) {
      if (!form.dest.trim()) return 'Sila pilih atau taip destinasi perjalanan.';
    }
    if (s === 2) {
      if (!form.purpose.trim()) return 'Sila pilih atau nyatakan tujuan perjalanan.';
    }
    if (s === 3) {
      if (!form.vehicle) return 'Sila pilih jenis kenderaan.';
      if (form.pax < 1) return 'Bilangan penumpang sekurang-kurangnya 1 orang.';
    }
    if (s === 4) {
      return stepPergiError() || stepPulangError();
    }
    return null;
  }

  const submitBooking = useCallback(async () => {
    const err = stepError(1) || stepError(2) || stepError(3) || stepError(4);
    if (err) {
      setError(err);
      haptic('error');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const rDate =
        form.returnMode === 'one_way'
          ? ''
          : form.returnMode === 'same_day'
            ? form.date
            : form.returnDate;
      const rTime = form.returnMode === 'one_way' ? '' : form.returnTime;
      const purposeFull = form.purpose.trim();

      const res = await callApi<{ bid: string }>(
        'create_booking',
        {
          payload: {
            dest: form.dest.trim(),
            purpose: purposeFull,
            date: form.date,
            time: form.time,
            vehicle: form.vehicle,
            pax: form.pax,
            returnDate: rDate,
            returnTime: rTime,
          },
        },
        mockProfile,
      );
      haptic('success');
      setSubmittedBid(res.bid);
      await Promise.all([
        refreshBookings(mockProfile),
        callApi<Config>('config', {}, mockProfile).then(setConfig).catch(() => {}),
      ]);
    } catch (e) {
      haptic('error');
      setError(friendlyError(e));
    } finally {
      setSubmitting(false);
    }
  }, [form, mockProfile, refreshBookings]);

  const handleNext = useCallback(() => {
    if (step === 4 && jadualPhase === 'pergi') {
      const errP = stepPergiError();
      if (errP) {
        setError(errP);
        haptic('error');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      setError('');
      haptic('light');
      if (form.returnMode === 'same_day' && (!form.returnTime || form.returnTime <= form.time)) {
        const validSlots = ALL_RETURN_SLOTS.filter((s) => s > form.time);
        if (validSlots.length > 0) {
          setField('returnTime', validSlots.includes('17:00') ? '17:00' : validSlots[0]);
          setCustomReturnTime(false);
        } else {
          setField('returnTime', '');
          setCustomReturnTime(true);
        }
      }
      if (form.returnMode === 'other_date' && (!form.returnDate || form.returnDate <= form.date)) {
        setField('returnDate', addDaysToISO(form.date, 1));
      }
      const refIso = form.returnDate && form.returnDate > form.date ? form.returnDate : form.date;
      if (/^\d{4}-\d{2}-\d{2}$/.test(refIso)) {
        const [ry, rm] = refIso.split('-').map(Number);
        setRetCalYear(ry);
        setRetCalMonth(rm);
      }
      setJadualPhase('pulang');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const err = step === 4 ? stepPulangError() : stepError(step);
    if (err) {
      setError(err);
      haptic('error');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setError('');
    haptic('light');
    if (step < 5) {
      if (step === 3) setJadualPhase('pergi');
      setStep((step + 1) as Step);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      void submitBooking();
    }
  }, [step, jadualPhase, form, submitBooking]);

  const handleBack = useCallback(() => {
    setError('');
    haptic('light');
    if (step === 4 && jadualPhase === 'pulang') {
      setJadualPhase('pergi');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (step === 5) {
      setJadualPhase('pulang');
      setStep(4);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (step > 1) {
      setStep((step - 1) as Step);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [step, jadualPhase]);

  // Segerak Telegram Native MainButton & BackButton apabila dalam Telegram sebenar
  useEffect(() => {
    if (!inTg) return;
    if (needsClaim) {
      syncMainButton({
        visible: true,
        text: '✅ SAHKAN PROFIL SAYA',
        color: '#22c55e',
        loading: claiming,
        disabled: !selectedStaffName,
      });
      syncBackButton(false);
      return;
    }
    const showMain = tab === 'new' && !submittedBid && !loading;
    const mainLabel =
      step === 1
        ? 'TUJUAN PERJALANAN →'
        : step === 2
          ? 'PILIH KENDERAAN →'
          : step === 3
            ? 'JADUAL PERGI →'
            : step === 4 && jadualPhase === 'pergi'
              ? 'JADUAL PULANG →'
              : step === 4 && jadualPhase === 'pulang'
                ? 'SEMAK RINGKASAN →'
                : '📤 HANTAR TEMPAHAN';
    syncMainButton({
      visible: showMain,
      text: mainLabel,
      color: step === 5 ? '#22c55e' : '#3390ec',
      loading: submitting,
      disabled: checkingDate,
    });
    syncBackButton(tab === 'new' && step > 1 && !submittedBid);
  }, [inTg, tab, step, jadualPhase, submittedBid, loading, submitting, checkingDate]);

  useEffect(() => {
    if (!inTg) return;
    const wa = getWebApp();
    const mb = wa?.MainButton;
    const bb = wa?.BackButton;
    const onMainClick = needsClaim ? () => void handleClaimProfile() : handleNext;
    if (mb) mb.onClick(onMainClick);
    if (bb) bb.onClick(handleBack);
    return () => {
      try {
        mb?.offClick(onMainClick);
        bb?.offClick(handleBack);
      } catch { /* abaikan */ }
    };
  }, [inTg, needsClaim, handleClaimProfile, handleNext, handleBack]);

  function startNewBooking() {
    setSubmittedBid('');
    setForm(makeInitialForm(config));
    setCustomDest(false);
    setCustomPurpose(false);
    setCustomTime(false);
    setJadualPhase('pergi');
    setCustomReturnTime(false);
    setStep(1);
    setError('');
    setTab('new');
  }

  function prevMonth() {
    if (calMonth === 1) {
      setCalYear((y) => y - 1);
      setCalMonth(12);
    } else {
      setCalMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (calMonth === 12) {
      setCalYear((y) => y + 1);
      setCalMonth(1);
    } else {
      setCalMonth((m) => m + 1);
    }
  }

  const calCells = useMemo(() => {
    const firstDay = new Date(calYear, calMonth - 1, 1).getDay();
    const offset = (firstDay + 6) % 7;
    const lastDay = new Date(calYear, calMonth, 0).getDate();
    const cells: Array<{ day: number; iso: string } | null> = [];
    for (let i = 0; i < offset; i++) cells.push(null);
    for (let d = 1; d <= lastDay; d++) {
      const iso = `${calYear}-${String(calMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, iso });
    }
    return cells;
  }, [calYear, calMonth]);

  const retCalCells = useMemo(() => {
    const firstDay = new Date(retCalYear, retCalMonth - 1, 1).getDay();
    const offset = (firstDay + 6) % 7;
    const lastDay = new Date(retCalYear, retCalMonth, 0).getDate();
    const cells: Array<{ day: number; iso: string } | null> = [];
    for (let i = 0; i < offset; i++) cells.push(null);
    for (let d = 1; d <= lastDay; d++) {
      const iso = `${retCalYear}-${String(retCalMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, iso });
    }
    return cells;
  }, [retCalYear, retCalMonth]);

  const availableReturnSlots = useMemo(() => {
    if (form.returnMode === 'one_way') return [];
    if (form.returnMode === 'other_date') return OVERNIGHT_RETURN_SLOTS;
    return ALL_RETURN_SLOTS.filter((s) => !form.time || s > form.time).slice(0, 6);
  }, [form.returnMode, form.time]);

  function prevRetMonth() {
    if (retCalMonth === 1) {
      setRetCalYear((y) => y - 1);
      setRetCalMonth(12);
    } else {
      setRetCalMonth((m) => m - 1);
    }
  }

  function nextRetMonth() {
    if (retCalMonth === 12) {
      setRetCalYear((y) => y + 1);
      setRetCalMonth(1);
    } else {
      setRetCalMonth((m) => m + 1);
    }
  }

  const selectedVehMeta = vehicleMeta(form.vehicle);
  const tripBadge =
    form.returnMode === 'one_way'
      ? '➡️ Sehala Sahaja'
      : form.returnMode === 'same_day'
        ? '↩️ Balik Hari Sama'
        : '🌙 Bermalam';

  return (
    <div className={`app ${inTg ? 'in-tg' : ''}`}>
      {!inTg && (
        <div className="mockbar">
          <div className="mockbar-left">
            <span className="mock-pill">🧪 Mod Mockup Browser</span>
            <select
              aria-label="Profil Simulasi"
              className="mock-select"
              value={mockProfile}
              onChange={(e) => setMockProfile(e.target.value)}
            >
              {MOCK_PROFILES.map((p) => (
                <option key={p.key} value={p.key}>{p.label}</option>
              ))}
            </select>
          </div>
          <div className="mockbar-right">
            <button
              type="button"
              className="mock-btn"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              title="Tukar Tema Cerah/Gelap"
            >
              {theme === 'light' ? '🌙 Gelap' : '☀️ Cerah'}
            </button>
            <button
              type="button"
              className="mock-btn"
              onClick={() => {
                setBookings(resetMockBookings());
                startNewBooking();
              }}
              title="Set semula data simulasi"
            >
              ↺ Reset
            </button>
          </div>
        </div>
      )}

      <header className="header">
        <div className="avatar">N</div>
        <div>
          <h1>Hai, {displayName} 👋</h1>
          <p className="sub">Nadia · Tempahan Kenderaan KKPP</p>
        </div>
      </header>

      <nav className="tabs" aria-label="Navigasi">
        <button
          type="button"
          className={tab === 'new' ? 'tab active' : 'tab'}
          onClick={() => setTab('new')}
        >
          🚗 Tempah Baharu
        </button>
        <button
          type="button"
          className={tab === 'list' ? 'tab active' : 'tab'}
          onClick={() => setTab('list')}
        >
          📋 Tempahan Saya ({bookings.length})
        </button>
      </nav>

      {error && (
        <div className="banner error" role="alert">
          ⚠️ {error}
        </div>
      )}

      {loading ? (
        <div className="center">
          <div className="spinner" />
          <p>Menyediakan Nadia…</p>
        </div>
      ) : needsClaim ? (
        <section className="card claim-card">
          <h2 className="stage-title">👋 Selamat datang ke Sistem Tempahan Kenderaan, Nadia - Asistant Digital disini</h2>
          <p className="sub">
            Sila pilih nama anda <strong>sekali sahaja</strong> untuk pautkan akaun Telegram dengan rekod staf:
          </p>
          <input
            className="input-box"
            placeholder="🔍 Cari nama atau jawatan…"
            value={staffQuery}
            onChange={(e) => setStaffQuery(e.target.value)}
          />
          <div className="staff-list">
            {filteredStaff.length === 0 ? (
              <p className="hint center-txt">Tiada nama sepadan dengan carian.</p>
            ) : (
              filteredStaff.map((s) => {
                const active = selectedStaffName === s.fullname;
                return (
                  <button
                    key={s.fullname}
                    type="button"
                    className={`staff-item ${active ? 'selected' : ''}`}
                    onClick={() => {
                      haptic('light');
                      setSelectedStaffName(s.fullname);
                    }}
                  >
                    <div>
                      <div className="staff-fn">{s.fullname}</div>
                      <div className="staff-role">{s.role || s.nickname}</div>
                    </div>
                    {active && <span className="staff-chk">✓</span>}
                  </button>
                );
              })
            )}
          </div>
          {!inTg && (
            <button
              type="button"
              className="btn btn-submit full-w"
              disabled={!selectedStaffName || claiming}
              onClick={() => void handleClaimProfile()}
            >
              {claiming ? 'Menyimpan…' : '✅ Sahkan Profil Saya'}
            </button>
          )}
          <button
            type="button"
            className="skip-link"
            onClick={() => setSkipClaim(true)}
          >
            Nama tiada dalam senarai? Teruskan dahulu →
          </button>
        </section>
      ) : tab === 'list' ? (
        <section>
          {bookings.length === 0 ? (
            <div className="card empty">
              <p>Belum ada tempahan direkodkan.</p>
              <button type="button" className="btn" onClick={() => setTab('new')}>
                + Buat Tempahan Pertama
              </button>
            </div>
          ) : (
            <div className="list">
              {bookings.map((b) => (
                <article className="card booking" key={b.bid}>
                  <div className="row between">
                    <span className={badgeClass(b.status)}>{b.status || 'Pending'}</span>
                    <span className="hint mono">{b.bid}</span>
                  </div>
                  <h2>📍 {b.dest || '—'}</h2>
                  <p className="sub">{b.purpose || '—'}</p>
                  <dl className="meta">
                    <div><dt>Pergi</dt><dd>{formatDateHuman(b.date)} · {slotLabel(b.time)}</dd></div>
                    <div>
                      <dt>Pulang</dt>
                      <dd>
                        {b.returnDate
                          ? `${formatDateHuman(b.returnDate)}${b.returnTime ? ` · ${slotLabel(b.returnTime)}` : ''}`
                          : 'Sehala'}
                      </dd>
                    </div>
                    <div><dt>Kenderaan</dt><dd>{b.vehicle || '—'}</dd></div>
                    <div><dt>Penumpang</dt><dd>{b.pax || '—'} orang</dd></div>
                  </dl>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : submittedBid ? (
        <section className="card success-card">
          <div className="success-icon">✅</div>
          <h2>Tempahan Berjaya Dihantar!</h2>
          <p className="mono bid-pill">{submittedBid}</p>
          <p className="sub">
            Permohonan anda untuk ke <strong>{form.dest}</strong> menggunakan{' '}
            <strong>{form.vehicle}</strong> sedang menunggu kelulusan pelulus.
          </p>
          <div className="success-actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                setSubmittedBid('');
                setTab('list');
              }}
            >
              📋 Lihat Tempahan Saya
            </button>
            <button type="button" className="btn ghost" onClick={startNewBooking}>
              + Buat Tempahan Lain
            </button>
            {inTg && (
              <button
                type="button"
                className="btn ghost"
                onClick={() => getWebApp()?.close()}
              >
                Tutup Mini App
              </button>
            )}
          </div>
        </section>
      ) : (
        <>
          {/* Penunjuk 5 Peringkat */}
          <div className="stepper" role="tablist" aria-label="Langkah Tempahan">
            {[
              { n: 1 as Step, label: 'Destinasi' },
              { n: 2 as Step, label: 'Tujuan' },
              { n: 3 as Step, label: 'Kenderaan' },
              { n: 4 as Step, label: 'Jadual' },
              { n: 5 as Step, label: 'Semak' },
            ].map((item) => {
              const active = step === item.n;
              const done = step > item.n;
              return (
                <button
                  key={item.n}
                  type="button"
                  className={`step-pill ${active ? 'active' : ''} ${done ? 'done' : ''}`}
                  onClick={() => {
                    if (item.n < step) {
                      setError('');
                      setStep(item.n);
                    }
                  }}
                >
                  <span className="step-num">{done ? '✓' : item.n}</span>
                  <span className="step-lbl">{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* LANGKAH 1: Destinasi */}
          {step === 1 && (
            <section className="stage">
              <div className="card">
                <h2 className="stage-title">📍 Destinasi</h2>
                <p className="sub">Ketik destinasi pantas atau taip sendiri</p>
                <div className="chips">
                  {DEST_QUICK.map((d) => {
                    const selected = !customDest && form.dest === d.label;
                    return (
                      <button
                        key={d.label}
                        type="button"
                        className={`chip ${selected ? 'selected' : ''}`}
                        onClick={() => {
                          haptic('light');
                          setCustomDest(false);
                          setField('dest', d.label);
                        }}
                      >
                        {d.icon} {d.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className={`chip ${customDest ? 'selected' : ''}`}
                    onClick={() => {
                      haptic('light');
                      setCustomDest(true);
                      if (DEST_QUICK.some((d) => d.label === form.dest)) {
                        setField('dest', '');
                      }
                    }}
                  >
                    ✏️ Lain-lain
                  </button>
                </div>
                <input
                  className="input-box"
                  placeholder="Contoh: Institut Latihan Perindustrian Kuantan"
                  value={form.dest}
                  onChange={(e) => setField('dest', e.target.value)}
                />
              </div>
            </section>
          )}

          {/* LANGKAH 2: Tujuan Perjalanan */}
          {step === 2 && (
            <section className="stage">
              <div className="card">
                <h2 className="stage-title">🎯 Tujuan Perjalanan</h2>
                <p className="sub">Ketik tujuan pantas atau taip sendiri</p>
                <div className="chips">
                  {PURPOSE_QUICK.map((p) => {
                    const selected = !customPurpose && form.purpose === p.label;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        className={`chip ${selected ? 'selected' : ''}`}
                        onClick={() => {
                          haptic('light');
                          setCustomPurpose(false);
                          setField('purpose', p.label);
                        }}
                      >
                        {p.icon} {p.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className={`chip ${customPurpose ? 'selected' : ''}`}
                    onClick={() => {
                      haptic('light');
                      setCustomPurpose(true);
                      if (PURPOSE_QUICK.some((p) => p.label === form.purpose)) {
                        setField('purpose', '');
                      }
                    }}
                  >
                    ✏️ Lain-lain
                  </button>
                </div>
                <input
                  className="input-box"
                  placeholder="Contoh: Mesyuarat Penyelarasan Kurikulum"
                  value={form.purpose}
                  onChange={(e) => setField('purpose', e.target.value)}
                />
              </div>
            </section>
          )}

          {/* LANGKAH 3: Kenderaan & Bilangan Penumpang */}
          {step === 3 && (
            <section className="stage">
              <div className="card">
                <h2 className="stage-title">🚗 Pilih Kenderaan Rasmi</h2>
                <p className="sub">Ketik kad kenderaan yang diperlukan</p>
                <div className="vehicle-grid">
                  {config.vehicles.map((v) => {
                    const meta = vehicleMeta(v);
                    const selected = form.vehicle === v;
                    return (
                      <button
                        key={v}
                        type="button"
                        className={`vehicle-card ${selected ? 'selected' : ''}`}
                        onClick={() => {
                          haptic('light');
                          setField('vehicle', v);
                        }}
                      >
                        {selected && <span className="v-check">✓</span>}
                        <div className="v-icon">{meta.icon}</div>
                        <div className="v-name">{meta.title}</div>
                        <div className="v-desc">{meta.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="card">
                <h2 className="stage-title">👥 Berapa orang penumpang?</h2>
                <div className="pax-stepper">
                  <button
                    type="button"
                    className="pax-btn"
                    onClick={() => {
                      haptic('light');
                      setField('pax', Math.max(1, form.pax - 1));
                    }}
                  >
                    −
                  </button>
                  <div className="pax-val">
                    <strong>{form.pax}</strong>
                    <span>orang</span>
                  </div>
                  <button
                    type="button"
                    className="pax-btn"
                    onClick={() => {
                      haptic('light');
                      setField('pax', Math.min(20, form.pax + 1));
                    }}
                  >
                    +
                  </button>
                </div>

                {form.pax > selectedVehMeta.cap && (
                  <div className="banner warn-box">
                    <span>
                      💡 {form.vehicle} biasanya muat {selectedVehMeta.cap} orang.
                    </span>
                    {config.vehicles.find((v) => vehicleMeta(v).cap >= form.pax) && (
                      <button
                        type="button"
                        className="inline-fix-btn"
                        onClick={() => {
                          const bigger = config.vehicles.find((v) => vehicleMeta(v).cap >= form.pax);
                          if (bigger) setField('vehicle', bigger);
                        }}
                      >
                        Tukar ke Van Hiace
                      </button>
                    )}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* LANGKAH 4: Jadual 2 Sub-Langkah (Pergi -> Pulang) */}
          {step === 4 && (
            <section className="stage">
              <div className="sub-tabs" role="tablist" aria-label="Sub-langkah Jadual">
                <button
                  type="button"
                  className={`sub-tab ${jadualPhase === 'pergi' ? 'active' : ''}`}
                  onClick={() => {
                    setError('');
                    setJadualPhase('pergi');
                  }}
                >
                  🛫 1. Pergi
                </button>
                <button
                  type="button"
                  className={`sub-tab ${jadualPhase === 'pulang' ? 'active' : ''}`}
                  onClick={() => {
                    const errP = stepPergiError();
                    if (errP) {
                      setError(errP);
                      haptic('error');
                      return;
                    }
                    setError('');
                    setJadualPhase('pulang');
                  }}
                >
                  🔙 2. Pulang
                </button>
              </div>

              {jadualPhase === 'pergi' ? (
                <div className="card">
                  <div className="cal-head">
                    <button type="button" className="cal-nav" onClick={prevMonth}>‹</button>
                    <strong>{MALAY_MONTHS[calMonth]} {calYear}</strong>
                    <button type="button" className="cal-nav" onClick={nextMonth}>›</button>
                  </div>
                  <div className="cal-legend">
                    <span><i className="dot free" /> Kosong</span>
                    <span><i className="dot full" /> Penuh ({form.vehicle.split(' ')[0]})</span>
                    <span><i className="dot picked" /> Dipilih</span>
                  </div>
                  <div className="cal-grid">
                    {WDAYS_SHORT.map((w) => (
                      <div key={w} className="cal-wday">{w}</div>
                    ))}
                    {calCells.map((cell, idx) => {
                      if (!cell) return <div key={`e-${idx}`} />;
                      const past = cell.iso < todayISO();
                      const full = !past && isDateFull(cell.iso);
                      const picked = form.date === cell.iso;
                      return (
                        <button
                          key={cell.iso}
                          type="button"
                          disabled={past}
                          className={`cal-day ${past ? 'past' : ''} ${full ? 'full' : ''} ${picked ? 'picked' : ''}`}
                          onClick={() => void selectDate(cell.iso)}
                        >
                          {full ? '✕' : cell.day}
                        </button>
                      );
                    })}
                  </div>
                  {form.date && (
                    <p className="picked-note">
                      📅 Pergi: <strong>{dateHumanLong(form.date)}</strong>
                      {checkingDate ? ' (Menyemak…)' : ''}
                    </p>
                  )}

                  <div className="sub-section">
                    <h2 className="stage-title">🕗 Masa Bertolak</h2>
                    <div className="time-grid">
                      {config.timeSlots.map((s) => (
                        <button
                          key={s}
                          type="button"
                          className={`chip time-chip ${!customTime && form.time === s ? 'selected' : ''}`}
                          onClick={() => {
                            haptic('light');
                            setCustomTime(false);
                            setField('time', s);
                          }}
                        >
                          {slotLabelShort(s)}
                        </button>
                      ))}
                      <button
                        type="button"
                        className={`chip time-chip ${customTime ? 'selected' : ''}`}
                        onClick={() => {
                          haptic('light');
                          setCustomTime(true);
                        }}
                      >
                        ⌨️ Lain
                      </button>
                    </div>
                    {customTime && (
                      <input
                        type="time"
                        className="input-box"
                        value={form.time}
                        onChange={(e) => setField('time', e.target.value)}
                      />
                    )}
                  </div>
                </div>
              ) : (
                <div className="card">
                  <div className="depart-pill">
                    <span>
                      🛫 Pergi: <strong>{dateHumanLong(form.date)}</strong> · {slotLabelShort(form.time)}
                    </span>
                    <button
                      type="button"
                      className="edit-link"
                      onClick={() => {
                        setError('');
                        setJadualPhase('pergi');
                      }}
                    >
                      Ubah
                    </button>
                  </div>

                  <h2 className="stage-title">🔙 Jadual Pulang</h2>
                  <div className="seg-3">
                    {[
                      { id: 'same_day' as ReturnMode, label: '↩️ Balik Hari' },
                      { id: 'other_date' as ReturnMode, label: '🌙 Bermalam' },
                      { id: 'one_way' as ReturnMode, label: '➡️ Sehala' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={`chip seg-btn ${form.returnMode === m.id ? 'selected' : ''}`}
                        onClick={() => {
                          haptic('light');
                          setError('');
                          if (m.id === 'other_date') {
                            const nextDay = addDaysToISO(form.date, 1);
                            const target = form.returnDate && form.returnDate > form.date ? form.returnDate : nextDay;
                            if (/^\d{4}-\d{2}-\d{2}$/.test(target)) {
                              const [ry, rm] = target.split('-').map(Number);
                              setRetCalYear(ry);
                              setRetCalMonth(rm);
                            }
                            setForm((f) => ({ ...f, returnMode: m.id, returnDate: target }));
                          } else {
                            setForm((f) => ({ ...f, returnMode: m.id }));
                          }
                        }}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {form.returnMode === 'one_way' && (
                    <p className="oneway-note">
                      Perjalanan sehala — tiada jadual pulang diperlukan.
                    </p>
                  )}

                  {form.returnMode === 'other_date' && (
                    <div className="sub-section">
                      <div className="cal-head">
                        <button type="button" className="cal-nav" onClick={prevRetMonth}>‹</button>
                        <strong>{MALAY_MONTHS[retCalMonth]} {retCalYear}</strong>
                        <button type="button" className="cal-nav" onClick={nextRetMonth}>›</button>
                      </div>
                      <div className="cal-grid">
                        {WDAYS_SHORT.map((w) => (
                          <div key={w} className="cal-wday">{w}</div>
                        ))}
                        {retCalCells.map((cell, idx) => {
                          if (!cell) return <div key={`re-${idx}`} />;
                          const isDepart = cell.iso === form.date;
                          const past = cell.iso <= form.date;
                          const picked = form.returnDate === cell.iso;
                          const inRange =
                            !!form.returnDate && cell.iso > form.date && cell.iso < form.returnDate;
                          return (
                            <button
                              key={cell.iso}
                              type="button"
                              disabled={past}
                              className={`cal-day ${isDepart ? 'depart-mark' : past ? 'past' : ''} ${inRange ? 'in-range' : ''} ${picked ? 'picked' : ''}`}
                              onClick={() => {
                                haptic('light');
                                setField('returnDate', cell.iso);
                              }}
                            >
                              {isDepart ? '🛫' : cell.day}
                            </button>
                          );
                        })}
                      </div>
                      {form.returnDate && (
                        <p className="picked-note">
                          🌙 {diffNights(form.date, form.returnDate)} malam · Pulang:{' '}
                          <strong>{dateHumanLong(form.returnDate)}</strong>
                        </p>
                      )}
                    </div>
                  )}

                  {form.returnMode !== 'one_way' && (
                    <div className="sub-section">
                      <h2 className="stage-title">🕒 Jangkaan Masa Pulang</h2>
                      <div className="time-grid">
                        {availableReturnSlots.map((s) => (
                          <button
                            key={s}
                            type="button"
                            className={`chip time-chip ${!customReturnTime && form.returnTime === s ? 'selected' : ''}`}
                            onClick={() => {
                              haptic('light');
                              setCustomReturnTime(false);
                              setField('returnTime', s);
                            }}
                          >
                            {slotLabelShort(s)}
                          </button>
                        ))}
                        <button
                          type="button"
                          className={`chip time-chip ${customReturnTime || availableReturnSlots.length === 0 ? 'selected' : ''}`}
                          onClick={() => {
                            haptic('light');
                            setCustomReturnTime(true);
                          }}
                        >
                          ⌨️ Lain
                        </button>
                      </div>
                      {(customReturnTime || availableReturnSlots.length === 0) && (
                        <input
                          type="time"
                          className="input-box"
                          value={form.returnTime}
                          onChange={(e) => setField('returnTime', e.target.value)}
                        />
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* LANGKAH 5: Tiket Ringkasan Ala Durger King */}
          {step === 5 && (
            <section className="stage">
              <div className="card ticket-card">
                <div className="row between ticket-head">
                  <h2>🎫 Ringkasan Tempahan</h2>
                  <span className="badge ok">{tripBadge}</span>
                </div>

                <div className="ticket-row">
                  <div>
                    <div className="t-lbl">Destinasi</div>
                    <div className="t-val">📍 {form.dest}</div>
                  </div>
                  <button type="button" className="edit-link" onClick={() => setStep(1)}>
                    Ubah
                  </button>
                </div>

                <div className="ticket-row">
                  <div>
                    <div className="t-lbl">Tujuan Perjalanan</div>
                    <div className="t-val">🎯 {form.purpose}</div>
                  </div>
                  <button type="button" className="edit-link" onClick={() => setStep(2)}>
                    Ubah
                  </button>
                </div>

                <div className="ticket-row">
                  <div>
                    <div className="t-lbl">Kenderaan & Penumpang</div>
                    <div className="t-val">
                      {selectedVehMeta.icon} {form.vehicle} · {form.pax} orang
                    </div>
                  </div>
                  <button type="button" className="edit-link" onClick={() => setStep(3)}>
                    Ubah
                  </button>
                </div>

                <div className="ticket-row">
                  <div>
                    <div className="t-lbl">Jadual Perjalanan</div>
                    <div className="t-val">
                      📅 Pergi: {dateHumanLong(form.date)} · {slotLabel(form.time)}
                    </div>
                    <div className="t-sub">
                      🔙 Pulang:{' '}
                      {form.returnMode === 'one_way'
                        ? 'Sehala sahaja'
                        : form.returnMode === 'same_day'
                          ? `${dateHumanLong(form.date)} · ${slotLabel(form.returnTime)}`
                          : `${dateHumanLong(form.returnDate)} · ${slotLabel(form.returnTime)}`}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="edit-link"
                    onClick={() => {
                      setJadualPhase('pergi');
                      setStep(4);
                    }}
                  >
                    Ubah
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Bar Tindakan Bawah Lekat (hanya untuk Mod Simulasi Browser; Telegram guna MainButton natif) */}
          {!inTg && (
            <div className="sticky-bar">
              {step > 1 && (
                <button
                  type="button"
                  className="btn ghost"
                  disabled={submitting}
                  onClick={handleBack}
                >
                  ← Kembali
                </button>
              )}
              <button
                type="button"
                className={`btn ${step === 5 ? 'btn-submit' : ''}`}
                disabled={submitting || checkingDate}
                onClick={handleNext}
              >
                {submitting
                  ? 'Menghantar…'
                  : step === 5
                    ? '📤 Hantar Tempahan'
                    : 'Seterusnya →'}
              </button>
            </div>
          )}
        </>
      )}

      <footer className="footer">
        Nadia · {hello?.version || 'Mini App'} {inTg ? '' : '· Simulasi'}
      </footer>
    </div>
  );
}
