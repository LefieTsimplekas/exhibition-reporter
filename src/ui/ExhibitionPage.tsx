import { useEffect, useMemo, useState } from 'react';
import type { ResolvedExhibition } from '../config/exhibitions';
import { KIND_LABEL, type TableKind } from '../engine/detect';
import { buildModel, type Model, type Week } from '../engine/engine';
import { fmtDay } from '../engine/normalize';
import { clearExhibition, loadExhibition, mergeTables, readFiles, saveExhibition, type StoredExhibition } from '../storage';
import { dateTime } from './format';
import { Overview } from './Overview';
import { WeeklyTable } from './WeeklyTable';
import { ExhibitorsTable } from './ExhibitorsTable';
import { IssuesList, Banners } from './Issues';

type Tab = 'overview' | 'weeks' | 'exhibitors' | 'issues';
const KINDS: TableKind[] = ['exhibitors', 'mapping', 'mixed', 'stands', 'tickets'];

export function ExhibitionPage({ cfg }: { cfg: ResolvedExhibition }) {
  const [stored, setStored] = useState<StoredExhibition | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [upto, setUpto] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    loadExhibition(cfg.id).then(setStored);
  }, [cfg.id]);

  const model: Model | null = useMemo(() => (stored && stored.tables.length ? buildModel(stored.tables, cfg) : null), [stored, cfg]);
  const include = (w: Week) => upto === null || (w !== null && w <= upto);

  async function onFiles(list: FileList | null) {
    if (!list || !list.length || !stored) return;
    setBusy(true);
    setMessage(null);
    try {
      const files = [...list];
      const { tables, skipped } = await readFiles(files);
      if (!tables.length) {
        setMessage('Δεν αναγνωρίστηκε κανένας πίνακας στα αρχεία. Ελέγξτε ότι είναι τα σωστά exports.');
        return;
      }
      const merged = mergeTables(stored.tables, tables);
      const m = buildModel(merged, cfg);
      const next: StoredExhibition = {
        tables: merged,
        history: [
          ...stored.history,
          { at: new Date().toISOString(), files: files.map((f) => f.name), kinds: [...new Set(tables.map((t) => t.kind))], week1Start: m.week1Start },
        ].slice(-52),
      };
      await saveExhibition(cfg.id, next);
      setStored(next);
      setUpto(null);
      const found = [...new Set(tables.map((t) => KIND_LABEL[t.kind]))].join(', ');
      setMessage(`Ενημερώθηκαν: ${found}.` + (skipped.length ? ` Αγνοήθηκαν ${skipped.length} φύλλα που δεν αναγνωρίστηκαν (${skipped.map((s) => s.sheetName).join(', ')}).` : ''));
    } catch (e) {
      setMessage('Σφάλμα ανάγνωσης: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }

  async function onClear() {
    // Επιβεβαίωση με δεύτερο κλικ (χωρίς αναδυόμενο παράθυρο του browser)
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    await clearExhibition(cfg.id);
    setStored({ tables: [], history: [] });
    setMessage('Τα δεδομένα διαγράφηκαν από αυτόν τον browser.');
  }

  if (!stored) return <div className="card">Φόρτωση…</div>;

  // Μετατόπιση Week 1 σε σχέση με την προηγούμενη φόρτωση
  const h = stored.history;
  const shift =
    h.length >= 2 && h[h.length - 1].week1Start !== null && h[h.length - 2].week1Start !== null && h[h.length - 1].week1Start !== h[h.length - 2].week1Start
      ? { from: h[h.length - 2].week1Start!, to: h[h.length - 1].week1Start! }
      : null;

  const lastLoad = h.length ? h[h.length - 1] : null;
  const errorCount = model ? model.issues.filter((i) => i.severity === 'error').length : 0;
  const warnCount = model ? model.issues.filter((i) => i.severity === 'warning').length : 0;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{cfg.name}</h1>
          <div className="meta">
            {lastLoad ? <>Τελευταία ενημέρωση: <strong>{dateTime(lastLoad.at)}</strong></> : 'Δεν έχουν φορτωθεί δεδομένα ακόμα'}
            {model?.firstDeclaration && model.week1Start !== null && (
              <> · Week 1 από <strong>{fmtDay(model.week1Start)}</strong> (πρώτη δήλωση: {fmtDay(model.firstDeclaration.day)}, {model.firstDeclaration.name})</>
            )}
          </div>
        </div>
        {model && model.weeks.length > 0 && (
          <label className="upto">
            Έως εβδομάδα
            <select value={upto ?? ''} onChange={(e) => setUpto(e.target.value === '' ? null : Number(e.target.value))}>
              <option value="">Όλες (σύνολο)</option>
              {model.weeks.map((w) => (
                <option key={w.index} value={w.index}>{w.label}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      {shift && (
        <div className="banner warning">
          <strong>Η έναρξη του Week 1 άλλαξε</strong> από {fmtDay(shift.from)} σε {fmtDay(shift.to)} σε σχέση με την προηγούμενη φόρτωση.
          Οι εβδομάδες μετατοπίστηκαν κατά {Math.round((shift.from - shift.to) / 7)}. Ελέγξτε τη νέα πρώτη δήλωση.
        </div>
      )}
      {model && <Banners issues={model.issues} onOpen={() => setTab('issues')} />}

      <section
        className={`dropzone ${dragOver ? 'over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); onFiles(e.dataTransfer.files); }}
      >
        <div className="dz-main">
          <strong>{busy ? 'Ανάγνωση αρχείων…' : 'Σύρετε εδώ τα Excel της έκθεσης'}</strong>
          <span className="muted">ή <label className="link">επιλέξτε αρχεία<input type="file" accept=".xlsx,.xls,.xlsm,.csv" multiple hidden onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} /></label>. Τα αρχεία δεν ανεβαίνουν πουθενά: διαβάζονται μόνο σε αυτόν τον browser.</span>
          {message && <span className="dz-msg">{message}</span>}
        </div>
        <ul className="kinds">
          {KINDS.filter((k) => k !== 'tickets' || cfg.tickets).map((k) => {
            const t = stored.tables.filter((x) => x.kind === k);
            return (
              <li key={k} className={t.length ? 'ok' : 'missing'}>
                <span className="kind-name">{KIND_LABEL[k]}</span>
                <span className="kind-file">{t.length ? `${t.map((x) => x.fileName).join(', ')} · ${dateTime(t[0].loadedAt)}` : 'δεν έχει φορτωθεί'}</span>
              </li>
            );
          })}
        </ul>
        {stored.tables.length > 0 && (
          <button className={`ghost small ${confirmClear ? 'danger' : ''}`} onClick={onClear} onBlur={() => setConfirmClear(false)}>
            {confirmClear ? 'Πατήστε ξανά για επιβεβαίωση διαγραφής' : 'Διαγραφή δεδομένων'}
          </button>
        )}
      </section>

      {model && (
        <>
          <nav className="tabs">
            <button className={tab === 'overview' ? 'active' : ''} onClick={() => setTab('overview')}>Σύνοψη</button>
            <button className={tab === 'weeks' ? 'active' : ''} onClick={() => setTab('weeks')}>Ανά εβδομάδα</button>
            <button className={tab === 'exhibitors' ? 'active' : ''} onClick={() => setTab('exhibitors')}>Εκθέτες</button>
            <button className={tab === 'issues' ? 'active' : ''} onClick={() => setTab('issues')}>
              Έλεγχοι {errorCount + warnCount > 0 && <span className={`pill ${errorCount ? 'error' : 'warning'}`}>{errorCount + warnCount}</span>}
            </button>
          </nav>
          {tab === 'overview' && <Overview model={model} include={include} cfg={cfg} upto={upto} />}
          {tab === 'weeks' && <WeeklyTable model={model} cfg={cfg} upto={upto} />}
          {tab === 'exhibitors' && <ExhibitorsTable model={model} include={include} cfg={cfg} />}
          {tab === 'issues' && <IssuesList issues={model.issues} cfg={cfg} />}
        </>
      )}
    </div>
  );
}
