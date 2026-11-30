/**
 * Η μηχανή κανόνων: ό,τι έκανε το Power Query + η DAX, σε ένα σημείο.
 *
 * Είσοδος: οι πίνακες που αναγνωρίστηκαν από τα Excel + οι ρυθμίσεις της έκθεσης.
 * Έξοδος: «γεγονότα» (οικονομικά, εκθέτες, stands, εισιτήρια) με εβδομάδα,
 *          και η λίστα ελέγχων.
 */
import type { DetectedTable, TableKind } from './detect';
import { columnReader, KIND_LABEL } from './detect';
import type { DayNum } from './normalize';
import { afmKey, fmtDay, isBlank, norm, num, round2, text, toDay, todayDay, weekday } from './normalize';
import type { ResolvedExhibition } from '../config/exhibitions';
import type { SpaceType } from '../config/pavilions';
import { EXPLICIT, OUTDOOR_KEYWORDS } from '../config/pavilions';

// ───────────────────────────── Τύποι ─────────────────────────────

export const CATEGORIES = ['Ενοίκιο', 'Κατασκευή', 'Δικαίωμα Εγγραφής', 'Λοιπές Παρεπόμενες Παροχές'] as const;
export type Category = (typeof CATEGORIES)[number];
export const UNALLOCATED = 'Μη κατανεμημένο (Mixed)';
export const UNMAPPED = 'Χωρίς αντιστοίχιση';
export type Bucket = Category | typeof UNALLOCATED | typeof UNMAPPED;
export const BUCKETS: Bucket[] = [...CATEGORIES, UNALLOCATED, UNMAPPED];

/** Εβδομάδα: 1, 2, … · 0 = πριν το Week 1 · null = χωρίς ημερομηνία */
export type Week = number | null;

export interface WeekInfo {
  index: number;
  start: DayNum;
  end: DayNum;
  label: string;
}

export interface FinFact {
  exKey: string;
  afm: string;
  name: string;
  service: string;
  bucket: Bucket;
  amount: number;
  week: Week;
  viaMixed: boolean;
}

export interface Exhibitor {
  key: string;
  afm: string;
  name: string;
  firstWeek: Week;
  /** Έχει τουλάχιστον μία γραμμή σε «οικονομική» κατάσταση */
  paying: boolean;
  statuses: string[];
  standKeys: string[];
  /** Αξία (ΓΕΝΙΚΟ ΣΥΝΟΛΟ) των γραμμών συμμετοχής που ΔΕΝ είναι οικονομικές */
  concessionValue: number;
}

export interface Stand {
  key: string;
  pavilion: string;
  sqm: number | null;
  type: SpaceType | 'Αταξινόμητο';
  firstWeek: Week;
  /** Το χρησιμοποιεί τουλάχιστον ένας εκθέτης που πληρώνει */
  paying: boolean;
}

export interface TicketFact {
  week: Week;
  net: number;
  count: number;
}

export type Severity = 'error' | 'warning' | 'info';

export interface Issue {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  /** Γραμμές για τη λίστα λεπτομερειών */
  rows?: Record<string, string | number>[];
  /** Δείχνεται ως banner στην κορυφή */
  banner?: boolean;
}

export interface Model {
  weeks: WeekInfo[];
  week1Start: DayNum | null;
  firstDeclaration: { day: DayNum; name: string } | null;
  fin: FinFact[];
  exhibitors: Exhibitor[];
  stands: Stand[];
  tickets: TicketFact[];
  issues: Issue[];
  loaded: Record<TableKind, boolean>;
}

// ───────────────────────────── Βοηθοί ─────────────────────────────

/** Η Τρίτη στην ή πριν από την ημερομηνία (οι εβδομάδες είναι Τρίτη → Δευτέρα). */
export function tuesdayOnOrBefore(day: DayNum): DayNum {
  const diff = (weekday(day) - 2 + 7) % 7;
  return day - diff;
}

export function weekOf(day: DayNum | null, week1Start: DayNum | null): Week {
  if (day === null || week1Start === null) return null;
  const w = Math.floor((day - week1Start) / 7) + 1;
  return w < 1 ? 0 : w;
}

export function weekLabel(index: number, start: DayNum): string {
  return `Week ${index} (${fmtDay(start)} - ${fmtDay(start + 6)})`;
}

/** Μετατρέπει την τιμή της στήλης «Κατηγορία» του Mapping σε κανονική κατηγορία. */
export function parseCategory(value: unknown): Category | 'Mixed' | null {
  const n = norm(value);
  if (!n) return null;
  if (n.includes('ΜΙΧΕD') || n.includes('MIXED') || n.includes('ΜΙΚΤ')) return 'Mixed';
  if (n.includes('ΕΝΟΙΚ')) return 'Ενοίκιο';
  if (n.includes('ΚΑΤΑΣΚΕΥ')) return 'Κατασκευή';
  if (n.includes('ΕΓΓΡΑΦ')) return 'Δικαίωμα Εγγραφής';
  if (n.includes('ΛΟΙΠ') || n.includes('ΠΑΡΕΠΟΜ')) return 'Λοιπές Παρεπόμενες Παροχές';
  return null;
}

const EXPLICIT_NORM = new Map(Object.entries(EXPLICIT).map(([k, v]) => [norm(k), v]));

export function classifyPavilion(pavilion: string): SpaceType | 'Αταξινόμητο' {
  const n = norm(pavilion);
  if (!n) return 'Αταξινόμητο';
  const explicit = EXPLICIT_NORM.get(n);
  if (explicit) return explicit;
  if (OUTDOOR_KEYWORDS.some((k) => n.includes(norm(k)))) return 'Υπαίθριο';
  if (/^(ΠΕΡΙΠΤΕΡΟ )?\d+[Α-Ω]?$/.test(n)) return 'Στεγασμένο';
  return 'Αταξινόμητο';
}

function rowIsEmpty(row: unknown[]): boolean {
  return !row || row.every((c) => isBlank(c));
}

/** Ενικός/πληθυντικός: pl(1, 'γραμμή', 'γραμμές') → "1 γραμμή" */
const pl = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const money = (n: number) =>
  n.toLocaleString('el-GR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';

/** Βασικό κλειδί όπως στο Power Query: ΑΦΜ|ΕΠΩΝΥΜΙΑ|ΠΑΡΟΧΗ|ΓΕΝΙΚΟ ΣΥΝΟΛΟ */
function baseKey(afm: unknown, name: unknown, service: unknown, total: number | null): string {
  return [afmKey(afm), norm(name), norm(service), total === null ? '' : round2(total).toFixed(2)].join('|');
}

/** Προσθέτει αύξοντα αριθμό ανά ίδιο βασικό κλειδί, με τη σειρά του αρχείου: …|1, …|2 */
function withOccurrence<T>(items: T[], keyOf: (t: T) => string): { item: T; splitKey: string }[] {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const b = keyOf(item);
    const n = (seen.get(b) ?? 0) + 1;
    seen.set(b, n);
    return { item, splitKey: `${b}|${n}` };
  });
}

// ───────────────────────────── Μηχανή ─────────────────────────────

export function buildModel(tables: DetectedTable[], cfg: ResolvedExhibition, today: DayNum = todayDay()): Model {
  const issues: Issue[] = [];
  const byKind = (k: TableKind) => tables.filter((t) => t.kind === k);
  const loaded = {
    exhibitors: byKind('exhibitors').length > 0,
    mapping: byKind('mapping').length > 0,
    mixed: byKind('mixed').length > 0,
    stands: byKind('stands').length > 0,
    tickets: byKind('tickets').length > 0,
  };

  const participation = new Set(cfg.participationStatuses.map(norm));
  const financial = new Set(cfg.financialStatuses.map(norm));

  // ── Mapping ──
  const mapping = new Map<string, Category | 'Mixed'>();
  const mappingConflicts: Record<string, string | number>[] = [];
  const badCategories: Record<string, string | number>[] = [];
  for (const t of byKind('mapping')) {
    const r = columnReader(t.header, ['service', 'category']);
    for (const row of t.rows) {
      if (rowIsEmpty(row)) continue;
      const service = text(r.get(row, 'service'));
      if (!service) continue;
      const rawCat = r.get(row, 'category');
      const cat = parseCategory(rawCat);
      if (!cat) {
        badCategories.push({ Παροχή: service, Κατηγορία: text(rawCat) || '(κενό)' });
        continue;
      }
      const k = norm(service);
      const prev = mapping.get(k);
      if (prev && prev !== cat) mappingConflicts.push({ Παροχή: service, Πρώτη: prev, Δεύτερη: cat });
      if (!prev) mapping.set(k, cat);
    }
  }

  // ── Mixed_Παροχές ──
  interface Alloc { rent: number; construction: number; registration: number; ancillary: number; total: number | null; label: string; used: boolean }
  const mixed = new Map<string, Alloc>();
  for (const t of byKind('mixed')) {
    const r = columnReader(t.header, ['afm', 'name', 'service', 'total', 'rent', 'construction', 'registration', 'ancillary']);
    const rows = t.rows.filter((row) => !rowIsEmpty(row) && !isBlank(r.get(row, 'afm')));
    for (const { item: row, splitKey } of withOccurrence(rows, (row) =>
      baseKey(r.get(row, 'afm'), r.get(row, 'name'), r.get(row, 'service'), num(r.get(row, 'total'))),
    )) {
      mixed.set(splitKey, {
        rent: num(r.get(row, 'rent')) ?? 0,
        construction: num(r.get(row, 'construction')) ?? 0,
        registration: num(r.get(row, 'registration')) ?? 0,
        ancillary: num(r.get(row, 'ancillary')) ?? 0,
        total: num(r.get(row, 'total')),
        label: `${text(r.get(row, 'name'))} · ${text(r.get(row, 'service'))}`,
        used: false,
      });
    }
  }

  // ── Stands ──
  const standSqm = new Map<string, number>();
  for (const t of byKind('stands')) {
    const r = columnReader(t.header, ['standKey', 'pavilion', 'stand', 'sqm']);
    for (const row of t.rows) {
      if (rowIsEmpty(row)) continue;
      let key = text(r.get(row, 'standKey'));
      if (!key) {
        const p = text(r.get(row, 'pavilion'));
        const s = text(r.get(row, 'stand'));
        if (!p && !s) continue;
        key = `${p}-${s}`;
      }
      const sqm = num(r.get(row, 'sqm'));
      if (sqm === null) continue;
      const k = norm(key);
      // Ίδιο stand σε πολλές γραμμές: κρατάμε μία τιμή (MAX), δεν αθροίζουμε
      standSqm.set(k, Math.max(standSqm.get(k) ?? 0, sqm));
    }
  }

  // ── Εκθέτες: καθάρισμα γραμμών ──
  interface ExRow {
    afm: string; name: string; service: string; total: number | null; status: string;
    day: DayNum | null; pavilion: string; stand: string; rawDate: unknown; line: number; file: string;
  }
  const exRows: ExRow[] = [];
  for (const t of byKind('exhibitors')) {
    const r = columnReader(
      t.header,
      ['afm', 'name', 'service', 'total', 'status', 'date', 'pavilion', 'stand', 'declaration'],
      { date: cfg.dateColumn },
    );
    if (r.idx.date < 0) {
      issues.push({
        id: 'no-date-column', severity: 'error', banner: true,
        title: `Δεν βρέθηκε η στήλη ημερομηνίας «${cfg.dateColumn}»`,
        detail: `Στο αρχείο ${t.fileName} δεν υπάρχει η στήλη από την οποία βγαίνουν οι εβδομάδες. Ελέγξτε τη ρύθμιση dateColumn της έκθεσης.`,
      });
    }
    t.rows.forEach((row, i) => {
      if (rowIsEmpty(row)) return;
      // Γραμμές συνόλων του export
      if (norm(r.get(row, 'declaration')) === 'ΣΥΝΟΛΑ' || norm(r.get(row, 'afm')) === 'ΣΥΝΟΛΑ') return;
      if (isBlank(r.get(row, 'afm')) && isBlank(r.get(row, 'service'))) return;
      const rawDate = r.get(row, 'date');
      exRows.push({
        afm: text(r.get(row, 'afm')),
        name: text(r.get(row, 'name')),
        service: text(r.get(row, 'service')),
        total: num(r.get(row, 'total')),
        status: text(r.get(row, 'status')),
        day: toDay(rawDate),
        rawDate,
        pavilion: text(r.get(row, 'pavilion')),
        stand: text(r.get(row, 'stand')),
        line: i + 2,
        file: t.fileName,
      });
    });
  }

  // ── Εβδομάδες: ξεκινούν από την πρώτη δήλωση (γραμμές συμμετοχής) ──
  const partRows = exRows.filter((x) => participation.has(norm(x.status)));
  const finRows = exRows.filter((x) => financial.has(norm(x.status)));
  let firstDeclaration: Model['firstDeclaration'] = null;
  for (const x of partRows) {
    if (x.day !== null && (firstDeclaration === null || x.day < firstDeclaration.day)) {
      firstDeclaration = { day: x.day, name: x.name };
    }
  }

  // Εισιτήρια (διαβάζονται εδώ γιατί μπορεί να χρειαστούν για fallback έναρξης)
  interface TRow { day: DayNum | null; net: number; count: number }
  const tRows: TRow[] = [];
  for (const t of byKind('tickets')) {
    const r = columnReader(t.header, ['purchaseDate', 'netValue', 'numTickets']);
    for (const row of t.rows) {
      if (rowIsEmpty(row)) continue;
      const net = num(r.get(row, 'netValue'));
      const day = toDay(r.get(row, 'purchaseDate'));
      if (net === null && day === null) continue;
      tRows.push({ day, net: net ?? 0, count: num(r.get(row, 'numTickets')) ?? 0 });
    }
  }

  let week1Start: DayNum | null = firstDeclaration ? tuesdayOnOrBefore(firstDeclaration.day) : null;
  if (week1Start === null && tRows.some((t) => t.day !== null)) {
    const minT = Math.min(...tRows.filter((t) => t.day !== null).map((t) => t.day as number));
    week1Start = tuesdayOnOrBefore(minT);
    issues.push({
      id: 'weeks-from-tickets', severity: 'info',
      title: 'Οι εβδομάδες υπολογίστηκαν από τα εισιτήρια',
      detail: 'Δεν υπάρχουν δηλώσεις εκθετών με ημερομηνία, οπότε το Week 1 ξεκινά από την πρώτη αγορά εισιτηρίου.',
    });
  }

  // ── Οικονομικά γεγονότα ──
  const exKeyOf = (afm: string, name: string) => `${afmKey(afm)}|${norm(name)}`;
  const fin: FinFact[] = [];
  const unmapped = new Map<string, { count: number; amount: number }>();
  const mixedNoAlloc: Record<string, string | number>[] = [];
  const allocMismatch: Record<string, string | number>[] = [];
  const nullTotals: Record<string, string | number>[] = [];

  const exWithKeys = withOccurrence(exRows, (x) => baseKey(x.afm, x.name, x.service, x.total));
  const finSet = new Set(finRows);
  for (const { item: x, splitKey } of exWithKeys) {
    if (!finSet.has(x)) {
      // Σημαδεύουμε και τις μη οικονομικές γραμμές που έχουν κατανομή, για να μη βγουν «ορφανές»
      const a = mixed.get(splitKey);
      if (a) a.used = true;
      continue;
    }
    const week = weekOf(x.day, week1Start);
    const base = { exKey: exKeyOf(x.afm, x.name), afm: x.afm, name: x.name, service: x.service, week };
    if (x.total === null) {
      nullTotals.push({ Εκθέτης: x.name, ΑΦΜ: x.afm, Παροχή: x.service, Γραμμή: x.line });
      continue;
    }
    const alloc = mixed.get(splitKey);
    const cat = mapping.get(norm(x.service));
    if (alloc) {
      alloc.used = true;
      const parts: [Category, number][] = [
        ['Ενοίκιο', alloc.rent],
        ['Κατασκευή', alloc.construction],
        ['Δικαίωμα Εγγραφής', alloc.registration],
        ['Λοιπές Παρεπόμενες Παροχές', alloc.ancillary],
      ];
      let sum = 0;
      for (const [c, v] of parts) {
        if (v !== 0) fin.push({ ...base, bucket: c, amount: v, viaMixed: true });
        sum += v;
      }
      const diff = round2(x.total - sum);
      if (Math.abs(diff) >= 0.01) {
        fin.push({ ...base, bucket: UNALLOCATED, amount: diff, viaMixed: true });
        allocMismatch.push({ Εκθέτης: x.name, Παροχή: x.service, 'Γενικό σύνολο': money(x.total), 'Άθροισμα κατανομής': money(sum), Διαφορά: money(diff) });
      }
    } else if (cat === 'Mixed') {
      fin.push({ ...base, bucket: UNALLOCATED, amount: x.total, viaMixed: false });
      mixedNoAlloc.push({ Εκθέτης: x.name, ΑΦΜ: x.afm, Παροχή: x.service, Ποσό: money(x.total), 'Split Key': splitKey });
    } else if (cat) {
      fin.push({ ...base, bucket: cat, amount: x.total, viaMixed: false });
    } else {
      fin.push({ ...base, bucket: UNMAPPED, amount: x.total, viaMixed: false });
      const u = unmapped.get(x.service) ?? { count: 0, amount: 0 };
      u.count++;
      u.amount += x.total;
      unmapped.set(x.service, u);
    }
  }

  // ── Εκθέτες & stands (βάση συμμετοχής) ──
  const exMap = new Map<string, Exhibitor>();
  const standMap = new Map<string, Stand & { users: Set<string> }>();
  const minWeek = (a: Week, b: Week): Week => (a === null ? b : b === null ? a : Math.min(a, b));
  for (const x of partRows) {
    const key = exKeyOf(x.afm, x.name);
    const week = weekOf(x.day, week1Start);
    const isFin = financial.has(norm(x.status));
    let e = exMap.get(key);
    if (!e) {
      e = { key, afm: x.afm, name: x.name, firstWeek: week, paying: false, statuses: [], standKeys: [], concessionValue: 0 };
      exMap.set(key, e);
    } else {
      e.firstWeek = minWeek(e.firstWeek, week);
    }
    if (isFin) e.paying = true;
    else e.concessionValue += x.total ?? 0;
    if (!e.statuses.includes(x.status)) e.statuses.push(x.status);

    if (x.pavilion || x.stand) {
      const display = `${x.pavilion}-${x.stand}`;
      const sk = norm(display);
      if (!e.standKeys.includes(sk)) e.standKeys.push(sk);
      let s = standMap.get(sk);
      if (!s) {
        s = {
          key: display, pavilion: x.pavilion,
          sqm: loaded.stands ? standSqm.get(sk) ?? null : null,
          type: classifyPavilion(x.pavilion), firstWeek: week, paying: false, users: new Set(),
        };
        standMap.set(sk, s);
      } else {
        s.firstWeek = minWeek(s.firstWeek, week);
      }
      s.users.add(key);
    }
  }
  const exhibitors = [...exMap.values()];
  for (const e of exhibitors) {
    if (e.paying) for (const sk of e.standKeys) standMap.get(sk)!.paying = true;
    e.concessionValue = round2(e.concessionValue);
  }
  const stands: Stand[] = [...standMap.values()].map(({ users: _u, ...s }) => s);

  // ── Εισιτήρια ──
  const tickets: TicketFact[] = tRows.map((t) => ({ week: weekOf(t.day, week1Start), net: t.net, count: t.count }));

  // ── Λίστα εβδομάδων ──
  let maxWeek = 0;
  for (const w of [...fin.map((f) => f.week), ...exhibitors.map((e) => e.firstWeek), ...tickets.map((t) => t.week)]) {
    if (w !== null && w > maxWeek) maxWeek = w;
  }
  const weeks: WeekInfo[] = [];
  if (week1Start !== null) {
    for (let i = 1; i <= maxWeek; i++) {
      const start = week1Start + (i - 1) * 7;
      weeks.push({ index: i, start, end: start + 6, label: weekLabel(i, start) });
    }
  }

  // ───────────────────────────── Έλεγχοι ─────────────────────────────

  // Δύο φύλλα του ίδιου είδους αθροίζονται: αν είναι αντίγραφα, διπλομετράνε
  for (const k of Object.keys(loaded) as TableKind[]) {
    const list = byKind(k);
    if (list.length > 1) {
      issues.push({
        id: `duplicate-kind-${k}`, severity: 'warning', banner: k === 'exhibitors' || k === 'tickets',
        title: `${list.length} φύλλα αναγνωρίστηκαν ως ${KIND_LABEL[k]} και ενώθηκαν`,
        detail: 'Αν κάποιο είναι αντίγραφο ή σύνοψη των ίδιων δεδομένων, τα νούμερα διπλομετρούνται. Αφαιρέστε το από το αρχείο ή μετονομάστε τις στήλες του.',
        rows: list.map((t) => ({ Αρχείο: t.fileName, Φύλλο: t.sheetName, Γραμμές: t.rows.length })),
      });
    }
  }

  if (!loaded.exhibitors) {
    issues.push({ id: 'no-exhibitors', severity: 'error', banner: true, title: 'Δεν έχει φορτωθεί αρχείο Εκθετών', detail: 'Ρίξτε το export των εκθετών για να υπολογιστούν τα νούμερα.' });
  }
  if (loaded.exhibitors && !loaded.mapping) {
    issues.push({ id: 'no-mapping', severity: 'error', banner: true, title: 'Δεν έχει φορτωθεί Mapping παροχών', detail: 'Χωρίς Mapping όλα τα έσοδα εμφανίζονται ως «Χωρίς αντιστοίχιση».' });
  }

  const missingDate = partRows.filter((x) => x.day === null);
  if (missingDate.length) {
    const amt = missingDate.filter((x) => finSet.has(x)).reduce((s, x) => s + (x.total ?? 0), 0);
    issues.push({
      id: 'missing-date', severity: 'error', banner: true,
      title: `${pl(missingDate.length, 'γραμμή', 'γραμμές')} χωρίς ημερομηνία δήλωσης`,
      detail: `Δεν εμφανίζονται σε καμία εβδομάδα (μπαίνουν στο «Χωρίς εβδομάδα»). Οικονομικό ποσό που επηρεάζεται: ${money(amt)}.`,
      rows: missingDate.map((x) => ({ Εκθέτης: x.name, ΑΦΜ: x.afm, Παροχή: x.service, Κατάσταση: x.status, Ποσό: x.total === null ? '' : money(x.total), 'Τιμή στήλης': text(x.rawDate) || '(κενό)', Γραμμή: x.line })),
    });
  }

  const future = partRows.filter((x) => x.day !== null && x.day > today);
  if (future.length) {
    issues.push({
      id: 'future-date', severity: 'warning',
      title: `${pl(future.length, 'γραμμή', 'γραμμές')} με ημερομηνία στο μέλλον`,
      detail: 'Πιθανό λάθος καταχώρησης στην ημερομηνία δήλωσης.',
      rows: future.map((x) => ({ Εκθέτης: x.name, Παροχή: x.service, Ημερομηνία: fmtDay(x.day!), Γραμμή: x.line })),
    });
  }

  if (unmapped.size) {
    const total = [...unmapped.values()].reduce((s, u) => s + u.amount, 0);
    issues.push({
      id: 'unmapped', severity: 'error', banner: true,
      title: `${pl(unmapped.size, 'παροχή', 'παροχές')} χωρίς αντιστοίχιση σε κατηγορία`,
      detail: `Ποσό ${money(total)} εμφανίζεται ως «${UNMAPPED}». Προσθέστε τις παροχές στο Mapping της έκθεσης.`,
      rows: [...unmapped.entries()].map(([s, u]) => ({ Παροχή: s, Γραμμές: u.count, Ποσό: money(u.amount) })),
    });
  }
  if (badCategories.length) {
    issues.push({ id: 'bad-category', severity: 'error', title: `${pl(badCategories.length, 'γραμμή', 'γραμμές')} Mapping με άγνωστη κατηγορία`, detail: `Επιτρεπτές: ${CATEGORIES.join(', ')}, Mixed.`, rows: badCategories });
  }
  if (mappingConflicts.length) {
    issues.push({ id: 'mapping-conflict', severity: 'warning', title: `${pl(mappingConflicts.length, 'παροχή', 'παροχές')} με δύο διαφορετικές κατηγορίες στο Mapping`, detail: 'Κρατήθηκε η πρώτη.', rows: mappingConflicts });
  }
  if (mixedNoAlloc.length) {
    issues.push({
      id: 'mixed-no-alloc', severity: 'error', banner: true,
      title: `${pl(mixedNoAlloc.length, 'μικτή γραμμή', 'μικτές γραμμές')} χωρίς κατανομή στο Mixed_Παροχές`,
      detail: `Το ποσό τους εμφανίζεται ως «${UNALLOCATED}». Προσθέστε τις στο Mixed_Παροχές με το ίδιο ΑΦΜ, επωνυμία, παροχή και γενικό σύνολο.`,
      rows: mixedNoAlloc,
    });
  }
  if (allocMismatch.length) {
    issues.push({ id: 'alloc-mismatch', severity: 'warning', title: `${pl(allocMismatch.length, 'κατανομή', 'κατανομές')} που δεν αθροίζουν στο γενικό σύνολο`, detail: `Η διαφορά εμφανίζεται ως «${UNALLOCATED}».`, rows: allocMismatch });
  }
  const orphans = [...mixed.entries()].filter(([, a]) => !a.used);
  if (orphans.length) {
    issues.push({
      id: 'mixed-orphans', severity: 'warning',
      title: `${pl(orphans.length, 'γραμμή', 'γραμμές')} του Mixed_Παροχές χωρίς αντίστοιχη γραμμή Εκθετών`,
      detail: 'Πιθανή αλλαγή ποσού, επωνυμίας ή παροχής στο νέο export. Η κατανομή τους δεν χρησιμοποιείται.',
      rows: orphans.map(([k, a]) => ({ Γραμμή: a.label, 'Split Key': k })),
    });
  }
  if (nullTotals.length) {
    issues.push({ id: 'null-totals', severity: 'error', banner: true, title: `${pl(nullTotals.length, 'οικονομική γραμμή', 'οικονομικές γραμμές')} χωρίς ΓΕΝΙΚΟ ΣΥΝΟΛΟ`, detail: 'Δεν μετράνε στα έσοδα.', rows: nullTotals });
  }

  const blankStatus = exRows.filter((x) => !x.status);
  if (blankStatus.length) {
    issues.push({ id: 'blank-status', severity: 'warning', title: `${pl(blankStatus.length, 'γραμμή', 'γραμμές')} χωρίς κατάσταση`, detail: 'Δεν μετράνε πουθενά.', rows: blankStatus.map((x) => ({ Εκθέτης: x.name, Παροχή: x.service, Γραμμή: x.line })) });
  }
  const otherStatuses = new Map<string, number>();
  for (const x of exRows) {
    if (x.status && !participation.has(norm(x.status)) && !financial.has(norm(x.status))) {
      otherStatuses.set(x.status, (otherStatuses.get(x.status) ?? 0) + 1);
    }
  }
  if (otherStatuses.size) {
    issues.push({
      id: 'other-statuses', severity: 'info',
      title: `Καταστάσεις που δεν μετράνε: ${[...otherStatuses.keys()].join(', ')}`,
      detail: 'Είναι εκτός των λιστών της έκθεσης. Αν κάποια πρέπει να μετράει, προστίθεται στις ρυθμίσεις.',
      rows: [...otherStatuses.entries()].map(([s, c]) => ({ Κατάσταση: s, Γραμμές: c })),
    });
  }

  if (loaded.exhibitors && !loaded.stands) {
    issues.push({ id: 'no-stands', severity: 'info', title: 'Δεν έχει φορτωθεί αρχείο Stands', detail: 'Τα τετραγωνικά μέτρα δεν υπολογίζονται.' });
  }
  if (loaded.stands) {
    const missing = stands.filter((s) => s.sqm === null);
    if (missing.length) {
      issues.push({ id: 'stand-missing', severity: 'warning', title: `${pl(missing.length, 'stand δεν βρέθηκε', 'stands δεν βρέθηκαν')} στο αρχείο Stands`, detail: 'Τα τ.μ. τους δεν μετράνε. Ελέγξτε τη γραφή ΠΕΡΙΠΤΕΡΟ-STAND.', rows: missing.map((s) => ({ Stand: s.key })) });
    }
  }
  const unclassified = [...new Set(stands.filter((s) => s.type === 'Αταξινόμητο').map((s) => s.pavilion || '(κενό)'))];
  if (unclassified.length) {
    issues.push({
      id: 'pavilion-unclassified', severity: 'warning',
      title: `${pl(unclassified.length, 'περίπτερο', 'περίπτερα')} χωρίς κατηγορία Στεγασμένο/Υπαίθριο`,
      detail: 'Προσθέστε τα στην κοινή λίστα περιπτέρων (src/config/pavilions.ts).',
      rows: unclassified.map((p) => ({ Περίπτερο: p })),
    });
  }

  if (cfg.tickets) {
    const noDate = tRows.filter((t) => t.day === null);
    if (noDate.length) issues.push({ id: 'tickets-no-date', severity: 'warning', title: `${pl(noDate.length, 'αγορά', 'αγορές')} εισιτηρίων χωρίς ημερομηνία`, detail: 'Μπαίνουν στο «Χωρίς εβδομάδα».' });
    const before = tickets.filter((t) => t.week === 0);
    if (before.length) {
      issues.push({
        id: 'tickets-before', severity: 'warning',
        title: `${pl(before.length, 'αγορά', 'αγορές')} εισιτηρίων πριν το Week 1`,
        detail: `Αξία ${money(before.reduce((s, t) => s + t.net, 0))}. Εμφανίζονται στη γραμμή «Πριν το Week 1».`,
      });
    }
  }

  return { weeks, week1Start, firstDeclaration, fin, exhibitors, stands, tickets, issues, loaded };
}

// ───────────────────────────── Συνόψεις ─────────────────────────────

export interface Summary {
  exhibitors: number;
  sqm: number;
  sqmIndoor: number;
  sqmOutdoor: number;
  byBucket: Record<Bucket, number>;
  finTotal: number;
  ticketsCount: number;
  ticketsNet: number;
  revenue: number;
  concession: { exhibitors: number; sqm: number; value: number };
}

const emptyBuckets = () => Object.fromEntries(BUCKETS.map((b) => [b, 0])) as Record<Bucket, number>;

/**
 * Σύνοψη για ένα σύνολο εβδομάδων.
 * Εκθέτες και τ.μ. μετράνε μία φορά, στην πρώτη τους εβδομάδα,
 * ώστε οι εβδομάδες να αθροίζουν ακριβώς στο σύνολο.
 */
export function summarize(model: Model, include: (w: Week) => boolean): Summary {
  const byBucket = emptyBuckets();
  for (const f of model.fin) if (include(f.week)) byBucket[f.bucket] += f.amount;
  const finTotal = BUCKETS.reduce((s, b) => s + byBucket[b], 0);

  const ex = model.exhibitors.filter((e) => include(e.firstWeek));
  const st = model.stands.filter((s) => include(s.firstWeek));
  const sqmOf = (list: Stand[]) => list.reduce((s, x) => s + (x.sqm ?? 0), 0);

  const tk = model.tickets.filter((t) => include(t.week));
  const ticketsNet = tk.reduce((s, t) => s + t.net, 0);

  const freeEx = ex.filter((e) => !e.paying);
  const freeStands = st.filter((s) => !s.paying);

  return {
    exhibitors: ex.length,
    sqm: sqmOf(st),
    sqmIndoor: sqmOf(st.filter((s) => s.type === 'Στεγασμένο')),
    sqmOutdoor: sqmOf(st.filter((s) => s.type === 'Υπαίθριο')),
    byBucket,
    finTotal,
    ticketsCount: tk.reduce((s, t) => s + t.count, 0),
    ticketsNet,
    revenue: finTotal + ticketsNet,
    concession: {
      exhibitors: freeEx.length,
      sqm: sqmOf(freeStands),
      value: freeEx.reduce((s, e) => s + e.concessionValue, 0),
    },
  };
}

/** Ανά εκθέτη: έσοδα ανά κατηγορία (για τον πίνακα εκθετών). */
export function revenueByExhibitor(model: Model, include: (w: Week) => boolean): Map<string, Record<Bucket, number>> {
  const out = new Map<string, Record<Bucket, number>>();
  for (const f of model.fin) {
    if (!include(f.week)) continue;
    let r = out.get(f.exKey);
    if (!r) out.set(f.exKey, (r = emptyBuckets()));
    r[f.bucket] += f.amount;
  }
  return out;
}
