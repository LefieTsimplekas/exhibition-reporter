/**
 * Ανάγνωση αρχείων Excel και αποθήκευση στον browser (IndexedDB), ανά έκθεση.
 *
 * Αποθηκεύονται οι πίνακες όπως διαβάστηκαν, όχι τα αποτελέσματα.
 * Έτσι, όταν αναβαθμίζεται η εφαρμογή, τα ίδια δεδομένα ξαναϋπολογίζονται με τους νέους κανόνες.
 */
import { get, set, del } from 'idb-keyval';
import * as XLSX from 'xlsx';
import { detectSheet, type DetectedTable, type TableKind } from './engine/detect';
import type { DayNum } from './engine/normalize';

export interface StoredTable extends DetectedTable {
  loadedAt: string;
}

export interface LoadRecord {
  at: string;
  files: string[];
  kinds: TableKind[];
  week1Start: DayNum | null;
}

export interface StoredExhibition {
  tables: StoredTable[];
  history: LoadRecord[];
}

const key = (id: string) => `exhibition:${id}`;

export async function loadExhibition(id: string): Promise<StoredExhibition> {
  try {
    return ((await get(key(id))) as StoredExhibition | undefined) ?? { tables: [], history: [] };
  } catch {
    return { tables: [], history: [] };
  }
}

export async function saveExhibition(id: string, data: StoredExhibition): Promise<void> {
  try {
    await set(key(id), data);
  } catch {
    /* π.χ. ιδιωτική περιήγηση: η εφαρμογή συνεχίζει χωρίς αποθήκευση */
  }
}

export async function clearExhibition(id: string): Promise<void> {
  try {
    await del(key(id));
  } catch {
    /* αγνοείται */
  }
}

export interface ReadResult {
  tables: DetectedTable[];
  /** Φύλλα που δεν αναγνωρίστηκαν */
  skipped: { fileName: string; sheetName: string }[];
}

export async function readFiles(files: File[]): Promise<ReadResult> {
  const tables: DetectedTable[] = [];
  const skipped: ReadResult['skipped'] = [];
  for (const file of files) {
    const buf = await file.arrayBuffer();
    // raw: ημερομηνίες ως σειριακοί αριθμοί Excel → χωρίς θέματα ζώνης ώρας
    const wb = XLSX.read(buf, { type: 'array', cellDates: false });
    for (const sheetName of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], { header: 1, raw: true, defval: null, blankrows: false });
      const t = detectSheet({ fileName: file.name, sheetName, rows });
      if (t) tables.push(t);
      else skipped.push({ fileName: file.name, sheetName });
    }
  }
  return { tables, skipped };
}

/**
 * Συγχώνευση νέας φόρτωσης: τα είδη πινάκων που ήρθαν τώρα ΑΝΤΙΚΑΘΙΣΤΟΥΝ τα παλιά
 * (το export είναι πάντα πλήρες, άρα δεν προστίθεται, για να μη διπλομετρηθεί).
 * Όσα είδη δεν ήρθαν, μένουν όπως ήταν (π.χ. ανεβάζεις μόνο νέο export εκθετών).
 */
export function mergeTables(previous: StoredTable[], incoming: DetectedTable[]): StoredTable[] {
  const now = new Date().toISOString();
  const kinds = new Set(incoming.map((t) => t.kind));
  return [...previous.filter((t) => !kinds.has(t.kind)), ...incoming.map((t) => ({ ...t, loadedAt: now }))];
}

export function exportToExcel(fileName: string, sheets: { name: string; rows: Record<string, unknown>[] }[]) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(s.rows), s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, fileName);
}
