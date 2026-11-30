/**
 * Κανονικοποίηση κειμένων, αριθμών και ημερομηνιών από Excel.
 *
 * Λύνει τα γνωστά προβλήματα των exports:
 *  - λατινικά γράμματα που μοιάζουν με ελληνικά (π.χ. "ΕΠΩΝΥΜΙΑ KΑΤΑΛΟΓΟΥ" με λατινικό K)
 *  - κενά στο τέλος (π.χ. "ΕΝΟΙΚΙΟ ")
 *  - τόνοι και πεζά/κεφαλαία
 *  - ημερομηνίες ως αριθμοί Excel ή ως κείμενο dd/mm/yyyy
 *  - ποσά ως κείμενο με ελληνική μορφή (1.234,56)
 */

const LATIN_TO_GREEK: Record<string, string> = {
  A: 'Α', B: 'Β', E: 'Ε', Z: 'Ζ', H: 'Η', I: 'Ι', K: 'Κ', M: 'Μ',
  N: 'Ν', O: 'Ο', P: 'Ρ', T: 'Τ', Y: 'Υ', X: 'Χ',
};

/** Κλειδί σύγκρισης: κεφαλαία, χωρίς τόνους, ελληνικά αντί για όμοια λατινικά, ενιαία κενά. */
export function norm(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[ABEZHIKMNOPTYX]/g, (c) => LATIN_TO_GREEK[c] ?? c)
    .replace(/Σ|ς/g, 'Σ')
    .replace(/[^0-9A-ZΑ-Ω]+/g, ' ')
    .trim();
}

/** Καθαρό κείμενο για εμφάνιση. */
export function text(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

export function isBlank(value: unknown): boolean {
  return text(value) === '';
}

/** Αριθμός από κελί. Επιστρέφει null αν δεν είναι αριθμός. */
export function num(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  let s = String(value).replace(/[€\s]/g, '').trim();
  if (s === '' || s === '-') return null;
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    // Το τελευταίο διαχωριστικό είναι το δεκαδικό
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (hasComma) {
    s = s.replace(',', '.');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Ημερομηνία ως «αριθμός ημέρας» (ημέρες από 1/1/1970, UTC), χωρίς ώρα.
 * Δουλεύουμε με ακέραιες ημέρες για να μην υπάρχουν θέματα ζώνης ώρας.
 */
export type DayNum = number;

export function toDay(value: unknown): DayNum | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    // Σειριακός αριθμός Excel (1900 system)
    if (value < 1 || value > 2958465) return null;
    return Math.floor(value) - 25569;
  }
  if (value instanceof Date) {
    if (isNaN(value.getTime())) return null;
    return Math.floor(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()) / 86400000);
  }
  const s = String(value).trim();
  // dd/mm/yyyy ή dd-mm-yyyy ή dd.mm.yyyy (με προαιρετική ώρα)
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    return dayFromYMD(y, Number(m[2]), Number(m[1]));
  }
  // yyyy-mm-dd
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return dayFromYMD(Number(m[1]), Number(m[2]), Number(m[3]));
  return null;
}

function dayFromYMD(y: number, mo: number, d: number): DayNum | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCDate() !== d) return null;
  return Math.floor(t / 86400000);
}

/** 0 = Κυριακή, 1 = Δευτέρα, 2 = Τρίτη … */
export function weekday(day: DayNum): number {
  return new Date(day * 86400000).getUTCDay();
}

export function fmtDay(day: DayNum): string {
  const d = new Date(day * 86400000);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getUTCFullYear()}`;
}

export function todayDay(): DayNum {
  const now = new Date();
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
}

/** ΑΦΜ ως κλειδί: μόνο ψηφία, χωρίς μηδενικά μπροστά (το "012345678" ταιριάζει με 12345678). */
export function afmKey(value: unknown): string {
  const digits = text(value).replace(/\D/g, '');
  const stripped = digits.replace(/^0+/, '');
  return stripped || text(value).toUpperCase();
}
