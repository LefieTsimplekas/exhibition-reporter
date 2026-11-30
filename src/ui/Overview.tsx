import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ResolvedExhibition } from '../config/exhibitions';
import { CATEGORIES, UNALLOCATED, UNMAPPED, summarize, type Model, type Week } from '../engine/engine';
import { eur, eur0, int, sqm } from './format';

/** Κατηγορικά χρώματα σε σταθερή σειρά (επικυρωμένη παλέτα) */
const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'];
const PENDING_COLOR = '#9c9c9c';

interface Props {
  model: Model;
  include: (w: Week) => boolean;
  cfg: ResolvedExhibition;
  upto: number | null;
}

export function Overview({ model, include, cfg, upto }: Props) {
  const s = summarize(model, include);
  const pending = s.byBucket[UNALLOCATED] + s.byBucket[UNMAPPED];
  const partBase = cfg.participationStatuses.join(' + ');
  const finBase = cfg.financialStatuses.join(' + ');

  const chartWeeks = model.weeks.filter((w) => upto === null || w.index <= upto);
  const data = chartWeeks.map((w) => {
    const x = summarize(model, (wk) => wk === w.index);
    return {
      name: `W${w.index}`,
      label: w.label,
      ...Object.fromEntries(CATEGORIES.map((c) => [c, x.byBucket[c]])),
      'Προς τακτοποίηση': x.byBucket[UNALLOCATED] + x.byBucket[UNMAPPED],
      Εισιτήρια: x.ticketsNet,
    };
  });
  const keys: string[] = [...CATEGORIES, ...(cfg.tickets ? ['Εισιτήρια'] : [])];
  const showPending = data.some((d) => Math.abs(d['Προς τακτοποίηση']) > 0.005);

  return (
    <div className="overview">
      <div className="tiles">
        <Tile label="Συνολικό έσοδο" value={eur(s.revenue)} hint={cfg.tickets ? 'Εκθέτες + εισιτήρια' : 'Εκθέτες'} hero />
        <Tile label="Έσοδα εκθετών" value={eur(s.finTotal)} hint={`Καταστάσεις: ${finBase}`} />
        <Tile label="Εκθέτες" value={int(s.exhibitors)} hint={`Μοναδικοί (ΑΦΜ + επωνυμία) · ${partBase}`} />
        <Tile
          label="Τετραγωνικά μέτρα"
          value={model.loaded.stands ? sqm(s.sqm) : 'Χωρίς Stands'}
          hint={model.loaded.stands ? `Στεγασμένα ${sqm(s.sqmIndoor)} · Υπαίθρια ${sqm(s.sqmOutdoor)}` : 'Φορτώστε το αρχείο Stands'}
        />
        {cfg.tickets && <Tile label="Εισιτήρια" value={eur(s.ticketsNet)} hint={`${int(s.ticketsCount)} εισιτήρια · καθαρή αξία`} />}
      </div>

      <h3>Έσοδα εκθετών ανά κατηγορία</h3>
      <div className="tiles small">
        {CATEGORIES.map((c, i) => (
          <Tile key={c} label={c} value={eur(s.byBucket[c])} swatch={SERIES[i]} hint={s.finTotal ? `${((s.byBucket[c] / s.finTotal) * 100).toFixed(1)}% των εσόδων εκθετών` : ''} />
        ))}
        {Math.abs(pending) > 0.005 && (
          <Tile label="Προς τακτοποίηση" value={eur(pending)} swatch={PENDING_COLOR} hint="Χωρίς αντιστοίχιση ή Mixed χωρίς κατανομή · δείτε τους Ελέγχους" warn />
        )}
      </div>

      <h3>Παραχωρήσεις (δεν μετράνε στα έσοδα)</h3>
      <div className="tiles small">
        <Tile label="Εκθέτες χωρίς χρέωση" value={int(s.concession.exhibitors)} hint={cfg.participationStatuses.filter((x) => !cfg.financialStatuses.includes(x)).join(' + ')} />
        <Tile label="Τ.μ. παραχωρήσεων" value={model.loaded.stands ? sqm(s.concession.sqm) : '–'} hint="Stands που δεν τα μοιράζονται με πληρωτή εκθέτη" />
        <Tile label="Αξία παραχωρήσεων" value={eur(s.concession.value)} hint="ΓΕΝΙΚΟ ΣΥΝΟΛΟ των γραμμών τους" />
      </div>

      {data.length > 0 && (
        <>
          <h3>Έσοδα ανά εβδομάδα</h3>
          <div className="chart">
            <ResponsiveContainer width="100%" height={320}>
              <BarChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }} barCategoryGap="20%">
                <CartesianGrid vertical={false} stroke="#ececec" />
                <XAxis dataKey="name" tickLine={false} axisLine={{ stroke: '#d0d0d0' }} tick={{ fill: '#666', fontSize: 12 }} />
                <YAxis tickFormatter={(v: number) => eur0(v)} tickLine={false} axisLine={false} tick={{ fill: '#666', fontSize: 12 }} width={90} />
                <Tooltip
                  cursor={{ fill: 'rgba(0,0,0,0.04)' }}
                  labelFormatter={(_l, p) => (p?.[0]?.payload?.label as string) ?? ''}
                  formatter={(v: number, n: string) => [eur(v), n]}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} formatter={(v: string) => <span style={{ color: '#191919' }}>{v}</span>} />
                {keys.map((k, i) => (
                  <Bar key={k} dataKey={k} stackId="a" fill={SERIES[i]} stroke="#fff" strokeWidth={1} />
                ))}
                {showPending && <Bar dataKey="Προς τακτοποίηση" stackId="a" fill={PENDING_COLOR} stroke="#fff" strokeWidth={1} />}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </div>
  );
}

function Tile({ label, value, hint, hero, swatch, warn }: { label: string; value: string; hint?: string; hero?: boolean; swatch?: string; warn?: boolean }) {
  return (
    <div className={`tile ${hero ? 'hero' : ''} ${warn ? 'warn' : ''}`}>
      <div className="tile-label">
        {swatch && <span className="swatch" style={{ background: swatch }} />}
        {label}
      </div>
      <div className="tile-value">{value}</div>
      {hint && <div className="tile-hint">{hint}</div>}
    </div>
  );
}
