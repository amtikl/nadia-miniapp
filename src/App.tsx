import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  callApi,
  dateHumanLong,
  formatDateHuman,
  friendlyError,
  MALAY_MONTHS,
  slotLabel,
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
  note: string;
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

const PAX_QUICK = [1, 2, 4, 8, 10];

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
    note: '',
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

  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth() + 1);
  const [liveFullDates, setLiveFullDates] = useState<Record<string, boolean>>({});
  const [checkingDate, setCheckingDate] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submittedBid, setSubmittedBid] = useState('');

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
      if (!form.date) return 'Sila pilih tarikh bertolak pada kalendar.';
      if (form.date < todayISO()) return 'Tarikh bertolak tidak boleh sebelum hari ini.';
      if (!form.time) return 'Sila pilih masa bertolak.';
      if (form.returnMode === 'same_day') {
        if (!form.returnTime) return 'Sila pilih jangkaan masa pulang.';
        if (form.returnTime <= form.time) {
          return 'Masa pulang mesti selepas masa bertolak bagi perjalanan balik hari sama.';
        }
      }
      if (form.returnMode === 'other_date') {
        if (!form.returnDate) return 'Sila pilih tarikh pulang.';
        if (form.returnDate < form.date) return 'Tarikh pulang tidak boleh sebelum tarikh pergi.';
        if (!form.returnTime) return 'Sila pilih jangkaan masa pulang.';
      }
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
      const purposeFull = form.note.trim()
        ? `${form.purpose.trim()} (${form.note.trim()})`
        : form.purpose.trim();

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
    const err = stepError(step);
    if (err) {
      setError(err);
      haptic('error');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setError('');
    haptic('light');
    if (step < 5) {
      setStep((step + 1) as Step);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      void submitBooking();
    }
  }, [step, form, submitBooking]);

  const handleBack = useCallback(() => {
    setError('');
    haptic('light');
    if (step > 1) {
      setStep((step - 1) as Step);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [step]);

  // Segerak Telegram Native MainButton & BackButton apabila dalam Telegram sebenar
  useEffect(() => {
    if (!inTg) return;
    const showMain = tab === 'new' && !submittedBid && !loading;
    const mainLabel =
      step === 1
        ? 'TUJUAN PERJALANAN →'
        : step === 2
          ? 'PILIH KENDERAAN →'
          : step === 3
            ? 'PILIH TARIKH & MASA →'
            : step === 4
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
  }, [inTg, tab, step, submittedBid, loading, submitting, checkingDate]);

  useEffect(() => {
    if (!inTg) return;
    const wa = getWebApp();
    const mb = wa?.MainButton;
    const bb = wa?.BackButton;
    if (mb) mb.onClick(handleNext);
    if (bb) bb.onClick(handleBack);
    return () => {
      try {
        mb?.offClick(handleNext);
        bb?.offClick(handleBack);
      } catch { /* abaikan */ }
    };
  }, [inTg, handleNext, handleBack]);

  function startNewBooking() {
    setSubmittedBid('');
    setForm(makeInitialForm(config));
    setCustomDest(false);
    setCustomPurpose(false);
    setCustomTime(false);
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
                <div className="chips center-chips">
                  {PAX_QUICK.map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`chip ${form.pax === n ? 'selected' : ''}`}
                      onClick={() => {
                        haptic('light');
                        setField('pax', n);
                      }}
                    >
                      {n} pax
                    </button>
                  ))}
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

          {/* LANGKAH 4: Kalendar, Masa Bertolak & Jadual Pulang */}
          {step === 4 && (
            <section className="stage">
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
                    📅 Tarikh dipilih: <strong>{dateHumanLong(form.date)}</strong>
                    {checkingDate ? ' (Menyemak…)' : ''}
                  </p>
                )}
              </div>

              <div className="card">
                <h2 className="stage-title">🕗 Pukul berapa nak bertolak?</h2>
                <div className="chips">
                  {config.timeSlots.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`chip ${!customTime && form.time === s ? 'selected' : ''}`}
                      onClick={() => {
                        haptic('light');
                        setCustomTime(false);
                        setField('time', s);
                      }}
                    >
                      {slotLabel(s)}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`chip ${customTime ? 'selected' : ''}`}
                    onClick={() => {
                      haptic('light');
                      setCustomTime(true);
                    }}
                  >
                    ⌨️ Masa lain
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

              <div className="card">
                <h2 className="stage-title">
                  🔙 Bila {displayName} dijangka sampai ke kolej?
                </h2>
                <div className="return-modes">
                  {[
                    { id: 'same_day' as ReturnMode, label: '↩️ Balik Hari Sama' },
                    { id: 'other_date' as ReturnMode, label: '📅 Tarikh Lain' },
                    { id: 'one_way' as ReturnMode, label: '➡️ Sehala Sahaja' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`chip ${form.returnMode === m.id ? 'selected' : ''}`}
                      onClick={() => {
                        haptic('light');
                        setForm((f) => ({
                          ...f,
                          returnMode: m.id,
                          returnDate:
                            m.id === 'other_date' && (!f.returnDate || f.returnDate < f.date)
                              ? f.date
                              : f.returnDate,
                        }));
                      }}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {form.returnMode === 'other_date' && (
                  <label className="field-lbl">
                    <span>Tarikh pulang</span>
                    <input
                      type="date"
                      className="input-box"
                      min={form.date || todayISO()}
                      value={form.returnDate}
                      onChange={(e) => setField('returnDate', e.target.value)}
                    />
                  </label>
                )}

                {form.returnMode !== 'one_way' && (
                  <label className="field-lbl">
                    <span>Jangkaan masa pulang</span>
                    <input
                      type="time"
                      className="input-box"
                      value={form.returnTime}
                      onChange={(e) => setField('returnTime', e.target.value)}
                    />
                  </label>
                )}
              </div>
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
                  <button type="button" className="edit-link" onClick={() => setStep(4)}>
                    Ubah
                  </button>
                </div>
              </div>

              <div className="card">
                <label className="field-lbl">
                  <span>📝 Catatan tambahan <em>(opsional)</em></span>
                  <textarea
                    rows={2}
                    className="input-box"
                    placeholder="Contoh: Ambil penumpang di Blok B jam 7:45 pagi…"
                    value={form.note}
                    onChange={(e) => setField('note', e.target.value)}
                  />
                </label>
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
