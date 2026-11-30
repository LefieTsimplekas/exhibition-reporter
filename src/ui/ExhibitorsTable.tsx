import { useState } from 'react';
import type { ResolvedExhibition } from '../config/exhibitions';
import { BUCKETS, CATEGORIES, UNALLOCATED, UNMAPPED, revenueByExhibitor, type Model, type Week } from '../engine/engine';
import { norm } from '../engine/normalize';
import { exportToExcel } from '../storage';
import { eur, sqm } from './format';

export function ExhibitorsTable({ model, include, cfg }: { model: Model; include: (w: Week) => boolean; cfg: ResolvedExhibition }) {
  const [q, setQ] = useState('');
  const rev = revenueByExhibitor(model, include);
  const standSqm = new Map(model.stands.map((s) => [norm(s.key), s.sqm ?? 0]));
  const weekLabel = (w: Week) => (w === null ? 'Χωρίς ημ/νία' : w === 0 ? 'Πριν W1' : `W${w}`);

  const rows = model.exhibitors
    .filter((e) => include(e.firstWeek) || rev.has(e.key))
    .map((e) => {
      const r = rev.get(e.key);
      const total = r ? BUCKETS.reduce((s, b) => s + r[b], 0) : 0;
      return {
        e,
        r,
        total,
        sqm: e.standKeys.reduce((s, k) => s + (standSqm.get(k) ?? 0), 0),
        stands: model.stands.filter((s) => e.standKeys.includes(norm(s.key))).map((s) => s.key),
      };
    })
    .filter(({ e }) => !q || norm(e.name).includes(norm(q)) || e.afm.includes(q.trim()))
    .sort((a, b) => b.total - a.total || a.e.name.localeCompare(b.e.name, 'el'));

  const pending = (r?: Record<string, number>) => (r ? r[UNALLOCATED] + r[UNMAPPED] : 0);

  function onExport() {
    exportToExcel(`${cfg.id}-εκθέτες.xlsx`, [
      {
        name: 'Εκθέτες',
        rows: rows.map(({ e, r, total, sqm: m, stands }) => ({
          Εκθέτης: e.name,
          ΑΦΜ: e.afm,
          'Πρώτη εβδομάδα': weekLabel(e.firstWeek),
          Καταστάσεις: e.statuses.join(', '),
          Stands: stands.join(', '),
          'Τ.μ.': m,
          ...Object.fromEntries(CATEGORIES.map((c) => [c, r?.[c] ?? 0])),
          'Προς τακτοποίηση': pending(r),
          'Σύνολο εσόδων': total,
          'Αξία παραχώρησης': e.concessionValue,
        })),
      },
    ]);
  }

  return (
    <div className="card table-card">
      <div className="table-head">
        <input className="search" placeholder="Αναζήτηση εκθέτη ή ΑΦΜ…" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="muted">{rows.length} εκθέτες</span>
        <button className="ghost small" onClick={onExport}>Εξαγωγή σε Excel</button>
      </div>
      <div className="scroll">
        <table className="data">
          <thead>
            <tr>
              <th className="left">Εκθέτης</th>
              <th className="left">ΑΦΜ</th>
              <th>Πρώτη εβδ.</th>
              <th className="left">Κατάσταση</th>
              <th className="left">Stands</th>
              {model.loaded.stands && <th>Τ.μ.</th>}
              {CATEGORIES.map((c) => <th key={c}>{c}</th>)}
              <th>Προς τακτοπ.</th>
              <th>Σύνολο</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ e, r, total, sqm: m, stands }) => (
              <tr key={e.key}>
                <td className="left">{e.name}</td>
                <td className="left mono">{e.afm}</td>
                <td>{weekLabel(e.firstWeek)}</td>
                <td className="left">{e.statuses.join(', ')}</td>
                <td className="left small-text">{stands.join(', ')}</td>
                {model.loaded.stands && <td>{sqm(m)}</td>}
                {CATEGORIES.map((c) => <td key={c}>{eur(r?.[c] ?? 0)}</td>)}
                <td className={Math.abs(pending(r)) > 0.005 ? 'warn-cell' : ''}>{eur(pending(r))}</td>
                <td className="strong">{e.paying ? eur(total) : <span className="muted" title="Παραχώρηση">{eur(e.concessionValue)} (παραχ.)</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {model.loaded.stands && <p className="muted small-text">Στον πίνακα εκθετών, ένα stand που το μοιράζονται δύο εκθέτες εμφανίζεται και στους δύο. Στα σύνολα μετράει μία φορά.</p>}
    </div>
  );
}
