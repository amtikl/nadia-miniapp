import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  callApi,
  friendlyError,
  type Booking,
  type Config,
  type Hello,
} from './api';
import {
  applyTheme,
  getTgUser,
  haptic,
  initTelegram,
  isInTelegram,
  showAlert,
} from './telegram';

interface FormState {
  dest: string;
  purpose: string;
  date: string;
  time: string;
  vehicle: string;
  pax: string;
  returnDate: string;
  returnTime: string;
}

const EMPTY_FORM: FormState = {
  dest: '', purpose: '', date: '', time: '',
  vehicle: '', pax: '1', returnDate: '', returnTime: '',
};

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

export default function App() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hello, setHello] = useState<Hello | null>(null);
  const [config, setConfig] = useState<Config>({ vehicles: [], timeSlots: [] });
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [tab, setTab] = useState<'list' | 'new'>('list');
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [success, setSuccess] = useState('');

  const refreshBookings = useCallback(async () => {
    const res = await callApi<{ bookings: Booking[] }>('my_bookings');
    setBookings(res.bookings || []);
  }, []);

  useEffect(() => {
    const wa = initTelegram();
    applyTheme(wa);

    if (!isInTelegram()) {
      setError('Mini App ini perlu dibuka terus dalam Telegram.');
      setLoading(false);
      return;
    }

    let alive = true;
    (async () => {
      try {
        const [h, c] = await Promise.all([
          callApi<Hello>('hello'),
          callApi<Config>('config'),
        ]);
        if (!alive) return;
        setHello(h);
        setConfig(c);
        setForm((f) => ({
          ...f,
          vehicle: c.vehicles[0] || '',
          time: c.timeSlots[0] || '',
        }));
        await refreshBookings();
      } catch (e) {
        if (alive) setError(friendlyError(e));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [refreshBookings]);

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function checkAvailability() {
    setChecking(true);
    setError('');
    try {
      const res = await callApi<{ full: boolean }>('availability', {
        date: form.date,
        vehicle: form.vehicle,
      });
      haptic(res.full ? 'error' : 'success');
      showAlert(
        res.full
          ? 'Maaf, kenderaan ini dah penuh pada tarikh tersebut. Pilih tarikh / kenderaan lain.'
          : 'Kenderaan masih tersedia pada tarikh ini.',
      );
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setChecking(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      const res = await callApi<{ bid: string }>('create_booking', {
        payload: {
          dest: form.dest.trim(),
          purpose: form.purpose.trim(),
          date: form.date,
          time: form.time,
          vehicle: form.vehicle,
          pax: Number(form.pax),
          returnDate: form.returnDate,
          returnTime: form.returnTime,
        },
      });
      haptic('success');
      setSuccess(res.bid);
      setForm({ ...EMPTY_FORM, vehicle: config.vehicles[0] || '', time: config.timeSlots[0] || '' });
      await refreshBookings();
      showAlert(`Tempahan ${res.bid} dihantar untuk kelulusan. Terima kasih!`);
    } catch (err) {
      setError(friendlyError(err));
      haptic('error');
    } finally {
      setSubmitting(false);
    }
  }

  const displayName =
    hello?.user.displayName || getTgUser()?.first_name || 'Tuan/Puan';

  return (
    <div className="app">
      <header className="header">
        <div className="avatar">N</div>
        <div>
          <h1>Assalamualaikum, {displayName} 👋</h1>
          <p className="sub">Pembantu Tempahan Kenderaan KKPP</p>
        </div>
      </header>

      {error && <div className="banner error" role="alert">{error}</div>}
      {success && (
        <div className="banner success" role="status">
          ✅ Tempahan <strong>{success}</strong> berjaya dihantar untuk kelulusan.
        </div>
      )}

      <nav className="tabs" aria-label="Navigasi">
        <button
          type="button"
          className={tab === 'list' ? 'tab active' : 'tab'}
          onClick={() => setTab('list')}
        >
          Tempahan Saya
        </button>
        <button
          type="button"
          className={tab === 'new' ? 'tab active' : 'tab'}
          onClick={() => setTab('new')}
        >
          + Tempah Baharu
        </button>
      </nav>

      {loading ? (
        <div className="center"><div className="spinner" /><p>Sedang memuatkan…</p></div>
      ) : tab === 'list' ? (
        <section>
          {bookings.length === 0 ? (
            <div className="card empty">
              <p>Belum ada tempahan lagi.</p>
              <button type="button" className="btn" onClick={() => setTab('new')}>
                Buat tempahan pertama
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
                    <div><dt>Tarikh</dt><dd>{b.date || b.when}</dd></div>
                    <div><dt>Masa</dt><dd>{b.time || '—'}</dd></div>
                    <div><dt>Kenderaan</dt><dd>{b.vehicle || '—'}</dd></div>
                    <div><dt>Penumpang</dt><dd>{b.pax || '—'}</dd></div>
                    <div><dt>Pulang</dt><dd>{b.returnDate || b.returnTime || 'Sehala'}</dd></div>
                  </dl>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section>
          <form className="card form" onSubmit={submit}>
            <label>
              <span>Destinasi</span>
              <input
                required
                placeholder="Contoh: KLIA"
                value={form.dest}
                onChange={(e) => setField('dest', e.target.value)}
              />
            </label>

            <label>
              <span>Urusan / tujuan</span>
              <input
                required
                placeholder="Contoh: mesyuarat"
                value={form.purpose}
                onChange={(e) => setField('purpose', e.target.value)}
              />
            </label>

            <div className="grid">
              <label>
                <span>Tarikh bertolak</span>
                <input
                  required
                  type="date"
                  value={form.date}
                  onChange={(e) => setField('date', e.target.value)}
                />
              </label>
              <label>
                <span>Masa</span>
                <select
                  required
                  value={form.time}
                  onChange={(e) => setField('time', e.target.value)}
                >
                  {config.timeSlots.map((s) => <option key={s} value={s}>{s}</option>)}
                  {!form.time && <option value="">Pilih masa</option>}
                </select>
              </label>
            </div>

            <div className="grid">
              <label>
                <span>Kenderaan</span>
                <select
                  required
                  value={form.vehicle}
                  onChange={(e) => setField('vehicle', e.target.value)}
                >
                  {config.vehicles.map((v) => <option key={v} value={v}>{v}</option>)}
                  {!form.vehicle && <option value="">Pilih kenderaan</option>}
                </select>
              </label>
              <label>
                <span>Bil. penumpang</span>
                <input
                  required
                  type="number"
                  min={1}
                  max={20}
                  value={form.pax}
                  onChange={(e) => setField('pax', e.target.value)}
                />
              </label>
            </div>

            <div className="grid">
              <label>
                <span>Tarikh pulang <em>(optional)</em></span>
                <input
                  type="date"
                  value={form.returnDate}
                  onChange={(e) => setField('returnDate', e.target.value)}
                />
              </label>
              <label>
                <span>Masa pulang <em>(optional)</em></span>
                <input
                  type="time"
                  value={form.returnTime}
                  onChange={(e) => setField('returnTime', e.target.value)}
                />
              </label>
            </div>

            <div className="row actions">
              <button
                type="button"
                className="btn ghost"
                disabled={checking || !form.date || !form.vehicle}
                onClick={checkAvailability}
              >
                {checking ? 'Semak…' : 'Semak ketersediaan'}
              </button>
              <button type="submit" className="btn" disabled={submitting}>
                {submitting ? 'Menghantar…' : 'Hantar tempahan'}
              </button>
            </div>
          </form>
        </section>
      )}

      <footer className="footer">Nadia · {hello?.version || 'Mini App'}</footer>
    </div>
  );
}
