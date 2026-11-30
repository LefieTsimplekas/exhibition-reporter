import type { ResolvedExhibition } from '../config/exhibitions';
import { CATEGORIES, UNALLOCATED, UNMAPPED, summarize, type Model, type Summary, type Week } from '../engine/engine';
import { exportToExcel } from '../storage';
import { eur, int, sqm } from './format';

interface Row { label: string; s: Summary; cumulative: number; kind: 'week' | 'extra' | 'total' }

export function WeeklyTable({ model, cfg, upto }: { model: Model; cfg: ResolvedExhibition; upto: number | null }) {
  const rows: Row[] = [];
  let cum = 0;
  const push = (label: string, inc: (w: Week) => boolean, kind: Row['kind']) => {
    const s = summarize(model, inc);
    if (kind !== 'total') cum += s.revenue;
    rows.push({ label, s, cumulative: kind === 'total' ? s.revenue : cum, kind });
  };

  const before = summarize(model, (w) => w === 0);
  if (before.revenue || before.exhibitors || before.ticketsCount) push('Πριν το Week 1', (w) => w === 0, 'extra');
  for (const w of model.weeks) if (upto === null || w.index <= upto) push(w.label, (x) => x === w.index, 'week');
  if (upto === null) {
    const none = summarize(model, (w) => w === null);
    if (none.revenue || none.exhibitors || none.ticketsCount) push('Χωρίς εβδομάδα (χωρίς ημερομηνία)', (w) => w === null, 'extra');
  }
  push(upto === null ? 'Σύνολο' : `Σύνολο έως Week ${upto}`, (w) => upto === null || (w !== null && w <= upto), 'total');

  const pending = (s: Summary) => s.byBucket[UNALLOCATED] + s.byBucket[UNMAPPED];
  const showPending = rows.some((r) => Math.abs(pending(r.s)) > 0.005);
  const showSqm = model.loaded.stands;

  function onExport() {
    exportToExcel(`${cfg.id}-εβδομάδες.xlsx`, [
      {
        name: 'Ανά εβδομάδα',
        rows: rows.map((r) => ({
          Εβδομάδα: r.label,
          'Νέοι εκθέτες': r.s.exhibitors,
          ...(showSqm ? { 'Τ.μ.': r.s.sqm, 'Τ.μ. στεγασμένα': r.s.sqmIndoor, 'Τ.μ. υπαίθρια': r.s.sqmOutdoor } : {}),
          ...Object.fromEntries(CATEGORIES.map((c) => [c, r.s.byBucket[c]])),
          ...(showPending ? { 'Προς τακτοποίηση': pending(r.s) } : {}),
          'Έσοδα εκθετών': r.s.finTotal,
          ...(cfg.tickets ? { 'Εισιτήρια (τεμ.)': r.s.ticketsCount, 'Εισιτήρια (€)': r.s.ticketsNet } : {}),
          'Συνολικό έσοδο': r.s.revenue,
          'Σωρευτικό έσοδο': r.cumulative,
        })),
      },
    ]);
  }

  return (
    <div className="card table-card">
      <div className="table-head">
        <p className="muted">Οι εκθέτες και τα τ.μ. μετράνε μία φορά, στην εβδομάδα της πρώτης δήλωσής τους, ώστε οι εβδομάδες να αθροίζουν στο σύνολο.</p>
        <button className="ghost small" onClick={onExport}>Εξαγωγή σε Excel</button>
      </div>
      <div className="scroll">
        <table className="data">
          <thead>
            <tr>
              <th className="left">Εβδομάδα</th>
              <th>Νέοι εκθέτες</th>
              {showSqm && <th>Τ.μ.</th>}
              {CATEGORIES.map((c) => <th key={c}>{c}</th>)}
              {showPending && <th>Προς τακτοποίηση</th>}
              <th>Έσοδα εκθετών</th>
              {cfg.tickets && <th>Εισιτήρια</th>}
              {cfg.tickets && <th>Εισιτήρια €</th>}
              <th>Συνολικό έσοδο</th>
              <th>Σωρευτικό</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className={r.kind}>
                <td className="left">{r.label}</td>
                <td>{int(r.s.exhibitors)}</td>
                {showSqm && <td title={`Στεγασμένα ${sqm(r.s.sqmIndoor)} · Υπαίθρια ${sqm(r.s.sqmOutdoor)}`}>{sqm(r.s.sqm)}</td>}
                {CATEGORIES.map((c) => <td key={c}>{eur(r.s.byBucket[c])}</td>)}
                {showPending && <td className={Math.abs(pending(r.s)) > 0.005 ? 'warn-cell' : ''}>{eur(pending(r.s))}</td>}
                <td>{eur(r.s.finTotal)}</td>
                {cfg.tickets && <td>{int(r.s.ticketsCount)}</td>}
                {cfg.tickets && <td>{eur(r.s.ticketsNet)}</td>}
                <td className="strong">{eur(r.s.revenue)}</td>
                <td>{r.kind === 'total' ? '' : eur(r.cumulative)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
