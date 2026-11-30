import { describe, expect, it } from 'vitest';
import { buildModel, summarize, classifyPavilion, parseCategory, tuesdayOnOrBefore } from './engine';
import { detectSheet, type DetectedTable } from './detect';
import { norm, num, toDay, fmtDay } from './normalize';
import { resolveExhibition } from '../config/exhibitions';

const cfg = resolveExhibition({ id: 't', name: 'Test' });
/** Σειριακός αριθμός Excel για ημερομηνία */
const xl = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / 86400000 + 25569;
const all = () => true;

function sheet(fileName: string, rows: unknown[][]): DetectedTable {
  const t = detectSheet({ fileName, sheetName: 'S', rows });
  if (!t) throw new Error('not detected: ' + fileName);
  return t;
}

// Επικεφαλίδες όπως στο πραγματικό export (λατινικό K στο KΑΤΑΛΟΓΟΥ)
const EX_HEADER = ['ΔΗΛΩΣΗ GR', 'ΑΦΜ', 'ΕΠΩΝΥΜΙΑ KΑΤΑΛΟΓΟΥ', 'ΠΑΡΟΧΗ', 'ΓΕΝΙΚΟ ΣΥΝΟΛΟ', 'ΚΑΤΑΣΤΑΣΗ', 'ΗΜ/ΝΙΑ ΑΠΟΣΤΟΛΗΣ', 'ΠΕΡΙΠΤΕΡΟ', 'STAND'];

function fixture() {
  const exhibitors = sheet('ekthetes.xlsx', [
    ['Export εκθετών'], // τίτλος πριν τις επικεφαλίδες
    [],
    EX_HEADER,
    ['1', '012345678', 'Alpha ΑΕ', 'ΕΝΟΙΚΙΟ ΧΩΡΟΥ', 1000, 'Ολοκληρώθηκε', xl(2026, 4, 15), '13', '5'],
    ['1', '012345678', 'Alpha ΑΕ', 'ΔΙΚΑΙΩΜΑ ΕΓΓΡΑΦΗΣ', 200, 'Ολοκληρώθηκε', xl(2026, 4, 15), '13', '5'],
    // Μικτή παροχή, δύο ίδιες γραμμές (δύο σταντ) → Split Key |1 και |2
    ['2', '99887766', 'Beta ΙΚΕ', 'ΠΑΡΑΧΩΡΗΣΗ ΧΡΗΣΗΣ ΧΩΡΟΥ & ΚΑΤΑΣΚΕΥΗ', 500, 'Ολοκληρώθηκε', '21/04/2026', 'ΥΠΑΙΘΡΙΟΣ ΧΩΡΟΣ B10', '5'],
    ['2', '99887766', 'Beta ΙΚΕ', 'ΠΑΡΑΧΩΡΗΣΗ ΧΡΗΣΗΣ ΧΩΡΟΥ & ΚΑΤΑΣΚΕΥΗ', 500, 'Ολοκληρώθηκε', '21/04/2026', 'ΥΠΑΙΘΡΙΟΣ ΧΩΡΟΣ B10', '6'],
    // Δωρεάν: μετράει σε εκθέτες/τ.μ., όχι στα έσοδα. Ίδιο stand με την Alpha.
    ['3', '111', 'Gamma', 'ΕΝΟΙΚΙΟ ΧΩΡΟΥ', 300, 'Δωρεάν', xl(2026, 4, 28), '13', '5'],
    // Ολοκληρώθηκε χωρίς ημερομηνία → ειδοποίηση
    ['4', '222', 'Delta', 'ΝΕΑ ΠΑΡΟΧΗ', 50, 'Ολοκληρώθηκε', null, '', ''],
    // Ακυρωμένη: δεν μετράει πουθενά
    ['5', '333', 'Epsilon', 'ΕΝΟΙΚΙΟ ΧΩΡΟΥ', 999, 'Ακυρώθηκε', xl(2026, 4, 15), '14', '1'],
    ['ΣΥΝΟΛΑ', '', '', '', 3549, '', '', '', ''],
  ]);
  const mapping = sheet('mapping.xlsx', [
    ['ΠΑΡΟΧΗ', 'Κατηγορία'],
    ['ενοίκιο χώρου', 'Ενοίκιο'], // πεζά/τόνοι: πρέπει να ταιριάζει
    ['ΔΙΚΑΙΩΜΑ ΕΓΓΡΑΦΗΣ', 'Δικαίωμα Εγγραφής'],
    ['ΠΑΡΑΧΩΡΗΣΗ ΧΡΗΣΗΣ ΧΩΡΟΥ & ΚΑΤΑΣΚΕΥΗ', 'Mixed'],
  ]);
  const mixed = sheet('mixed.xlsx', [
    ['ΑΦΜ', 'ΕΠΩΝΥΜΙΑ ΚΑΤΑΛΟΓΟΥ', 'ΠΑΡΟΧΗ', 'ΓΕΝΙΚΟ ΣΥΝΟΛΟ', 'ΕΝΟΙΚΙΟ ', 'ΚΑΤΑΣΚΕΥΗ', 'ΔΙΚΑΙΩΜΑ ΕΓΓΡΑΦΗΣ', 'ΛΟΙΠΕΣ ΠΑΡΕΠΟΜΕΝΕΣ ΠΑΡΟΧΕΣ'],
    [99887766, 'Beta ΙΚΕ', 'ΠΑΡΑΧΩΡΗΣΗ ΧΡΗΣΗΣ ΧΩΡΟΥ & ΚΑΤΑΣΚΕΥΗ', 500, 300, 150, 50, 0],
    [99887766, 'Beta ΙΚΕ', 'ΠΑΡΑΧΩΡΗΣΗ ΧΡΗΣΗΣ ΧΩΡΟΥ & ΚΑΤΑΣΚΕΥΗ', 500, 400, 100, 0, 0],
    [],
  ]);
  const stands = sheet('stands.xlsx', [
    ['StandKey', 'Square_Meters'],
    ['13-5', 30],
    ['13-5', 30], // διπλή γραμμή, μετράει μία φορά
    ['ΥΠΑΙΘΡΙΟΣ ΧΩΡΟΣ B10-5', 40],
    ['ΥΠΑΙΘΡΙΟΣ ΧΩΡΟΣ B10-6', 20],
  ]);
  const tickets = sheet('tickets.xlsx', [
    ['Purchase Date', 'Net Value', 'NumOfTickets'],
    [xl(2026, 4, 13), 10, 1], // Δευτέρα πριν το Week 1
    [xl(2026, 4, 20), 20, 2], // Δευτέρα, τέλος Week 1
    [xl(2026, 4, 21), 30, 3], // Τρίτη, αρχή Week 2
  ]);
  return [exhibitors, mapping, mixed, stands, tickets];
}

describe('κανονικοποίηση', () => {
  it('ταιριάζει λατινικά γράμματα, τόνους και κενά', () => {
    expect(norm('ΕΠΩΝΥΜΙΑ KΑΤΑΛΟΓΟΥ')).toBe(norm('ΕΠΩΝΥΜΙΑ ΚΑΤΑΛΟΓΟΥ'));
    expect(norm('ΕΝΟΙΚΙΟ ')).toBe('ΕΝΟΙΚΙΟ');
    expect(norm('Ολοκληρώθηκε')).toBe(norm('ΟΛΟΚΛΗΡΩΘΗΚΕ'));
  });
  it('διαβάζει ποσά και ημερομηνίες', () => {
    expect(num('1.234,56')).toBe(1234.56);
    expect(num('1,234.56')).toBe(1234.56);
    expect(num('')).toBeNull();
    expect(fmtDay(toDay('15/04/2026')!)).toBe('15/04/2026');
    expect(fmtDay(toDay(xl(2026, 4, 15) + 0.75)!)).toBe('15/04/2026');
  });
  it('εβδομάδα Τρίτη → Δευτέρα', () => {
    expect(fmtDay(tuesdayOnOrBefore(toDay('15/04/2026')!))).toBe('14/04/2026');
    expect(fmtDay(tuesdayOnOrBefore(toDay('14/04/2026')!))).toBe('14/04/2026');
    expect(fmtDay(tuesdayOnOrBefore(toDay('20/04/2026')!))).toBe('14/04/2026');
  });
  it('κατηγορίες και περίπτερα', () => {
    expect(parseCategory('Mixed')).toBe('Mixed');
    expect(parseCategory('Λοιπές Παρεπόμενες Παροχές')).toBe('Λοιπές Παρεπόμενες Παροχές');
    expect(classifyPavilion('ΥΠΑΙΘΡΙΟΣ ΧΩΡΟΣ B10')).toBe('Υπαίθριο');
    expect(classifyPavilion('13')).toBe('Στεγασμένο');
    expect(classifyPavilion('Κάτι άλλο')).toBe('Αταξινόμητο');
  });
});

describe('μηχανή', () => {
  const model = buildModel(fixture(), cfg, toDay('30/11/2026')!);

  it('αναγνωρίζει όλους τους πίνακες', () => {
    expect(Object.values(model.loaded).every(Boolean)).toBe(true);
  });

  it('Week 1 από την πρώτη δήλωση', () => {
    expect(model.weeks[0].label).toBe('Week 1 (14/04/2026 - 20/04/2026)');
    expect(model.firstDeclaration?.name).toBe('Alpha ΑΕ');
    expect(model.weeks.length).toBe(3);
  });

  it('οικονομικά: μόνο Ολοκληρώθηκε, splits με |1 και |2', () => {
    const s = summarize(model, all);
    expect(s.byBucket['Ενοίκιο']).toBe(1000 + 300 + 400);
    expect(s.byBucket['Κατασκευή']).toBe(150 + 100);
    expect(s.byBucket['Δικαίωμα Εγγραφής']).toBe(200 + 50);
    expect(s.byBucket['Χωρίς αντιστοίχιση']).toBe(50);
    // Σύνολο = άθροισμα ΓΕΝΙΚΟ ΣΥΝΟΛΟ των «Ολοκληρώθηκε»
    expect(s.finTotal).toBe(1000 + 200 + 500 + 500 + 50);
  });

  it('συμμετοχή: Ολοκληρώθηκε + Δωρεάν, μοναδικά stands', () => {
    const s = summarize(model, all);
    expect(s.exhibitors).toBe(4); // Alpha, Beta, Gamma, Delta
    expect(s.sqm).toBe(30 + 40 + 20); // το 13-5 μία φορά
    expect(s.sqmOutdoor).toBe(60);
    expect(s.sqmIndoor).toBe(30);
    expect(s.concession).toEqual({ exhibitors: 1, sqm: 0, value: 300 }); // το stand το μοιράζεται με πληρωτή
  });

  it('εβδομάδες αθροίζουν στο σύνολο', () => {
    const total = summarize(model, all);
    const perWeek = [0, 1, 2, 3, null].map((w) => summarize(model, (x) => x === w));
    expect(perWeek.reduce((s, x) => s + x.revenue, 0)).toBe(total.revenue);
    expect(perWeek.reduce((s, x) => s + x.exhibitors, 0)).toBe(total.exhibitors);
    expect(perWeek.reduce((s, x) => s + x.sqm, 0)).toBe(total.sqm);
    expect(summarize(model, (w) => w === 1).finTotal).toBe(1200);
    expect(summarize(model, (w) => w === 2).finTotal).toBe(1000);
    expect(summarize(model, (w) => w === null).finTotal).toBe(50);
  });

  it('εισιτήρια στις εβδομάδες των εκθετών', () => {
    expect(summarize(model, (w) => w === 0).ticketsNet).toBe(10);
    expect(summarize(model, (w) => w === 1).ticketsNet).toBe(20);
    expect(summarize(model, (w) => w === 2).ticketsNet).toBe(30);
  });

  it('έλεγχοι', () => {
    const ids = model.issues.map((i) => i.id);
    expect(ids).toContain('missing-date');
    expect(ids).toContain('unmapped');
    expect(ids).toContain('tickets-before');
    expect(ids).toContain('other-statuses');
    expect(ids).not.toContain('mixed-no-alloc');
    expect(ids).not.toContain('mixed-orphans');
    expect(ids).not.toContain('stand-missing');
  });

  it('μικτή χωρίς κατανομή και ορφανή κατανομή', () => {
    const [ex, map, , st, tk] = fixture();
    const changedMixed = sheet('mixed.xlsx', [
      ['ΑΦΜ', 'ΕΠΩΝΥΜΙΑ ΚΑΤΑΛΟΓΟΥ', 'ΠΑΡΟΧΗ', 'ΓΕΝΙΚΟ ΣΥΝΟΛΟ', 'ΕΝΟΙΚΙΟ', 'ΚΑΤΑΣΚΕΥΗ', 'ΔΙΚΑΙΩΜΑ ΕΓΓΡΑΦΗΣ', 'ΛΟΙΠΕΣ ΠΑΡΕΠΟΜΕΝΕΣ ΠΑΡΟΧΕΣ'],
      [99887766, 'Beta ΙΚΕ', 'ΠΑΡΑΧΩΡΗΣΗ ΧΡΗΣΗΣ ΧΩΡΟΥ & ΚΑΤΑΣΚΕΥΗ', 500, 300, 100, 0, 0], // αθροίζει 400 ≠ 500
      [99887766, 'Beta ΙΚΕ', 'ΠΑΡΑΧΩΡΗΣΗ ΧΡΗΣΗΣ ΧΩΡΟΥ & ΚΑΤΑΣΚΕΥΗ', 450, 450, 0, 0, 0], // άλλο ποσό → ορφανή
    ]);
    const m = buildModel([ex, map, changedMixed, st, tk], cfg, toDay('30/11/2026')!);
    const ids = m.issues.map((i) => i.id);
    expect(ids).toContain('alloc-mismatch');
    expect(ids).toContain('mixed-no-alloc');
    expect(ids).toContain('mixed-orphans');
    // Το σύνολο παραμένει ίδιο: τίποτα δεν χάνεται
    expect(summarize(m, all).finTotal).toBe(2250);
  });
});
