/**
 * Αναγνώριση πινάκων από φύλλα Excel.
 *
 * Ο χρήστης ρίχνει ό,τι αρχεία έχει (ένα ή πολλά, με ένα ή πολλά φύλλα).
 * Κάθε φύλλο αναγνωρίζεται από τις επικεφαλίδες του, όχι από το όνομα αρχείου,
 * και η γραμμή επικεφαλίδων εντοπίζεται ακόμα κι αν το export έχει τίτλους από πάνω.
 */
import { norm } from './normalize';

export type TableKind = 'exhibitors' | 'mapping' | 'mixed' | 'stands' | 'tickets';

export const KIND_LABEL: Record<TableKind, string> = {
  exhibitors: 'Εκθέτες',
  mapping: 'Mapping παροχών',
  mixed: 'Mixed_Παροχές',
  stands: 'Stands (τ.μ.)',
  tickets: 'Εισιτήρια',
};

export interface RawSheet {
  fileName: string;
  sheetName: string;
  rows: unknown[][];
}

export interface DetectedTable {
  kind: TableKind;
  fileName: string;
  sheetName: string;
  header: string[];
  rows: unknown[][];
}

/** Εναλλακτικά ονόματα στηλών (συγκρίνονται κανονικοποιημένα). */
export const COLS = {
  afm: ['ΑΦΜ', 'Α.Φ.Μ.'],
  name: ['ΕΠΩΝΥΜΙΑ ΚΑΤΑΛΟΓΟΥ', 'ΕΠΩΝΥΜΙΑ'],
  service: ['ΠΑΡΟΧΗ'],
  total: ['ΓΕΝΙΚΟ ΣΥΝΟΛΟ'],
  status: ['ΚΑΤΑΣΤΑΣΗ'],
  date: ['ΗΜ/ΝΙΑ ΑΠΟΣΤΟΛΗΣ'],
  pavilion: ['ΠΕΡΙΠΤΕΡΟ', 'PAVILION'],
  stand: ['STAND', 'ΣΤΑΝΤ'],
  declaration: ['ΔΗΛΩΣΗ GR', 'ΔΗΛΩΣΗ'],
  category: ['ΚΑΤΗΓΟΡΙΑ', 'CATEGORY'],
  rent: ['ΕΝΟΙΚΙΟ'],
  construction: ['ΚΑΤΑΣΚΕΥΗ'],
  registration: ['ΔΙΚΑΙΩΜΑ ΕΓΓΡΑΦΗΣ'],
  ancillary: ['ΛΟΙΠΕΣ ΠΑΡΕΠΟΜΕΝΕΣ ΠΑΡΟΧΕΣ', 'ΛΟΙΠΕΣ ΠΑΡΟΧΕΣ'],
  standKey: ['STANDKEY', 'STAND KEY'],
  sqm: ['SQUARE_METERS', 'SQUARE METERS', 'ΤΜ', 'Τ.Μ.', 'ΤΕΤΡΑΓΩΝΙΚΑ', 'ΤΕΤΡΑΓΩΝΙΚΑ ΜΕΤΡΑ', 'SQM'],
  purchaseDate: ['PURCHASE DATE', 'ΗΜΕΡΟΜΗΝΙΑ ΑΓΟΡΑΣ'],
  netValue: ['NET VALUE', 'ΚΑΘΑΡΗ ΑΞΙΑ'],
  numTickets: ['NUMOFTICKETS', 'NUM OF TICKETS', 'ΑΡΙΘΜΟΣ ΕΙΣΙΤΗΡΙΩΝ'],
} as const;

export type ColKey = keyof typeof COLS;

/** Βρίσκει τη θέση μιας στήλης: πρώτα ακριβές ταίριασμα, μετά «ξεκινά με». */
export function findCol(header: string[], aliases: readonly string[]): number {
  const h = header.map(norm);
  for (const a of aliases) {
    const i = h.indexOf(norm(a));
    if (i >= 0) return i;
  }
  for (const a of aliases) {
    const na = norm(a);
    if (na.length < 4) continue; // πολύ σύντομα ονόματα μόνο με ακριβές ταίριασμα
    const i = h.findIndex((x) => x !== '' && x.startsWith(na));
    if (i >= 0) return i;
  }
  return -1;
}

const has = (header: string[], key: ColKey) => findCol(header, COLS[key]) >= 0;

/** Ποιο είδος πίνακα είναι, με βάση τις επικεφαλίδες. Η σειρά έχει σημασία. */
export function classify(header: string[]): TableKind | null {
  if (has(header, 'purchaseDate') && has(header, 'netValue')) return 'tickets';
  if (has(header, 'service') && has(header, 'rent') && has(header, 'construction')) return 'mixed';
  if (has(header, 'service') && has(header, 'status') && has(header, 'total')) return 'exhibitors';
  if (has(header, 'service') && has(header, 'category')) return 'mapping';
  if (has(header, 'sqm') && (has(header, 'standKey') || has(header, 'stand'))) return 'stands';
  return null;
}

/** Εντοπίζει τη γραμμή επικεφαλίδων στις πρώτες 25 γραμμές. */
export function detectSheet(sheet: RawSheet): DetectedTable | null {
  const limit = Math.min(sheet.rows.length, 25);
  for (let r = 0; r < limit; r++) {
    const header = (sheet.rows[r] ?? []).map((c) => (c === null || c === undefined ? '' : String(c)));
    const kind = classify(header);
    if (kind) {
      return {
        kind,
        fileName: sheet.fileName,
        sheetName: sheet.sheetName,
        header,
        rows: sheet.rows.slice(r + 1),
      };
    }
  }
  return null;
}

/** Βοηθός για ανάγνωση γραμμών ως αντικείμενα με τα πεδία που χρειαζόμαστε. */
export function columnReader(header: string[], keys: ColKey[], overrides: Partial<Record<ColKey, string>> = {}) {
  const idx = {} as Record<ColKey, number>;
  for (const k of keys) {
    const aliases = overrides[k] ? [overrides[k] as string, ...COLS[k]] : COLS[k];
    idx[k] = findCol(header, aliases);
  }
  return {
    idx,
    get(row: unknown[], key: ColKey): unknown {
      const i = idx[key];
      return i >= 0 ? row[i] : undefined;
    },
  };
}
