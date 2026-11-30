// Φτιάχνει συνθετικά (ψεύτικα) Excel για δοκιμή: npm run sample
// Περιέχουν σκόπιμα μερικά προβλήματα για να φαίνονται οι Έλεγχοι.
import * as XLSX from 'xlsx';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'sample-data';
mkdirSync(out, { recursive: true });

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const xl = (y, m, d) => Date.UTC(y, m - 1, d) / 86400000 + 25569;
const start = xl(2026, 4, 15);

const companies = ['Αγροτική Α.Ε.', 'Βιοτεχνία Βορρά', 'Γεωργικά Εφόδια', 'Δέλτα Τρόφιμα', 'Ελαιουργία Χαλκιδικής', 'Ζυθοποιία Μακεδονίας', 'Ηλιακά Συστήματα', 'Θερμοκήπια Νάουσας', 'Ιχθυοκαλλιέργειες Αιγαίου', 'Κτηνοτροφική Ένωση', 'Λιπάσματα Θεσσαλίας', 'Μηχανήματα Σερρών', 'Νέα Γεωργία ΙΚΕ', 'Ξυλεία Πιερίας', 'Οινοποιείο Αμυνταίου', 'Πτηνοτροφία Κιλκίς', 'Ρυζόμυλοι Χαλάστρας', 'Σπόροι Ελλάδος', 'Τρακτέρ Hellas', 'Υδρολίπανση Ο.Ε.', 'Φυτώρια Βέροιας', 'Χημικά Αγροτικά', 'Ψυκτικές Εφαρμογές', 'Ωμέγα Συσκευασίες'];
const pavilions = ['8', '10', '12', '13', '15', 'ΥΠΑΙΘΡΙΟΣ ΧΩΡΟΣ B10', 'ΥΠΑΙΘΡΙΟΣ ΧΩΡΟΣ Α3'];

const header = ['ΔΗΛΩΣΗ GR', 'ΑΦΜ', 'ΕΠΩΝΥΜΙΑ KΑΤΑΛΟΓΟΥ', 'ΠΑΡΟΧΗ', 'ΓΕΝΙΚΟ ΣΥΝΟΛΟ', 'ΚΑΤΑΣΤΑΣΗ', 'ΗΜ/ΝΙΑ ΑΠΟΣΤΟΛΗΣ', 'ΠΕΡΙΠΤΕΡΟ', 'STAND'];
const rows = [['ΕΞΑΓΩΓΗ ΔΗΛΩΣΕΩΝ ΣΥΜΜΕΤΟΧΗΣ'], ['Δοκιμαστικά δεδομένα'], header];
const stands = new Map();
const mixed = [];
let decl = 1000;

companies.forEach((name, i) => {
  const afm = String(90000000 + i * 1371).padStart(9, '0');
  const pav = pick(pavilions);
  const stand = String(1 + Math.floor(rnd() * 20));
  const sqmv = pav.startsWith('ΥΠΑΙΘΡ') ? 50 + Math.floor(rnd() * 8) * 25 : 12 + Math.floor(rnd() * 6) * 6;
  stands.set(`${pav}-${stand}`, sqmv);
  let status = 'Ολοκληρώθηκε';
  if (i === 5) status = 'Δωρεάν';
  if (i === 11) status = 'Δεν τιμολογείται';
  if (i === 17) status = 'Ακυρώθηκε';
  const day = start + Math.floor(rnd() * 70);
  const date = i === 20 ? null : day; // Ολοκληρώθηκε χωρίς ημερομηνία → ειδοποίηση
  const d = String(decl++);
  const rent = sqmv * (pav.startsWith('ΥΠΑΙΘΡ') ? 45 : 85);
  if (i % 4 === 0) {
    // Μικτή παροχή που χρειάζεται split
    const constr = sqmv * 30;
    const total = rent + constr + 150;
    rows.push([d, afm, name, 'ΠΑΡΑΧΩΡΗΣΗ ΧΡΗΣΗΣ ΧΩΡΟΥ & ΚΑΤΑΣΚΕΥΗ', total, status, date, pav, stand]);
    if (i !== 8) mixed.push([Number(afm), name, 'ΠΑΡΑΧΩΡΗΣΗ ΧΡΗΣΗΣ ΧΩΡΟΥ & ΚΑΤΑΣΚΕΥΗ', total, rent, constr, 150, 0]);
  } else {
    rows.push([d, afm, name, 'ΠΑΡΑΧΩΡΗΣΗ ΧΡΗΣΗΣ ΧΩΡΟΥ', rent, status, date, pav, stand]);
    rows.push([d, afm, name, 'ΔΙΚΑΙΩΜΑ ΕΓΓΡΑΦΗΣ', 150, status, date, pav, stand]);
    if (rnd() < 0.5) rows.push([d, afm, name, pick(['ΗΛΕΚΤΡΙΚΗ ΠΑΡΟΧΗ', 'ΚΑΘΑΡΙΣΜΟΣ ΠΕΡΙΠΤΕΡΟΥ', 'ΚΑΡΤΕΣ ΕΙΣΟΔΟΥ']), 40 + Math.floor(rnd() * 200), status, date, pav, stand]);
    if (rnd() < 0.3) rows.push([d, afm, name, 'ΚΑΤΑΣΚΕΥΗ ΠΕΡΙΠΤΕΡΟΥ', sqmv * 30, status, date, pav, stand]);
  }
});
// Παροχή που δεν υπάρχει στο Mapping
rows.push([String(decl++), '099990001', 'Ωμέγα Συσκευασίες', 'ΔΙΑΦΗΜΙΣΗ ΣΤΟΝ ΚΑΤΑΛΟΓΟ', 350, 'Ολοκληρώθηκε', start + 30, '', '']);
rows.push(['ΣΥΝΟΛΑ', '', '', '', null, '', '', '', '']);

const book = (name, sheets) => {
  const wb = XLSX.utils.book_new();
  for (const [sn, data] of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(data), sn);
  XLSX.writeFile(wb, `${out}/${name}`);
};

book('Εκθέτες_export.xlsx', [['Export', rows]]);
// Helper tables σε ένα βιβλίο, όπως το GeneratorWorkbook
book('Βοηθητικά_έκθεσης.xlsx', [
  ['Mapping', [
    ['ΠΑΡΟΧΗ', 'Κατηγορία'],
    ['ΠΑΡΑΧΩΡΗΣΗ ΧΡΗΣΗΣ ΧΩΡΟΥ', 'Ενοίκιο'],
    ['ΠΑΡΑΧΩΡΗΣΗ ΧΡΗΣΗΣ ΧΩΡΟΥ & ΚΑΤΑΣΚΕΥΗ', 'Mixed'],
    ['ΔΙΚΑΙΩΜΑ ΕΓΓΡΑΦΗΣ', 'Δικαίωμα Εγγραφής'],
    ['ΚΑΤΑΣΚΕΥΗ ΠΕΡΙΠΤΕΡΟΥ', 'Κατασκευή'],
    ['ΗΛΕΚΤΡΙΚΗ ΠΑΡΟΧΗ', 'Λοιπές Παρεπόμενες Παροχές'],
    ['ΚΑΘΑΡΙΣΜΟΣ ΠΕΡΙΠΤΕΡΟΥ', 'Λοιπές Παρεπόμενες Παροχές'],
    ['ΚΑΡΤΕΣ ΕΙΣΟΔΟΥ', 'Λοιπές Παρεπόμενες Παροχές'],
  ]],
  ['Mixed_Παροχές', [['ΑΦΜ', 'ΕΠΩΝΥΜΙΑ ΚΑΤΑΛΟΓΟΥ', 'ΠΑΡΟΧΗ', 'ΓΕΝΙΚΟ ΣΥΝΟΛΟ', 'ΕΝΟΙΚΙΟ ', 'ΚΑΤΑΣΚΕΥΗ', 'ΔΙΚΑΙΩΜΑ ΕΓΓΡΑΦΗΣ', 'ΛΟΙΠΕΣ ΠΑΡΕΠΟΜΕΝΕΣ ΠΑΡΟΧΕΣ'], ...mixed]],
  ['Stands', [['StandKey', 'Square_Meters'], ...[...stands.entries()]]],
]);

const tickets = [['Purchase Date', 'Net Value', 'NumOfTickets']];
for (let k = 0; k < 400; k++) {
  const n = 1 + Math.floor(rnd() * 4);
  tickets.push([start - 3 + Math.floor(rnd() * 80) + rnd() * 0.9, n * 8.06, n]);
}
book('Εισιτήρια.xlsx', [['Sales', tickets]]);
console.log(`OK → ${out}/ (${rows.length - 3} γραμμές εκθετών, ${mixed.length} mixed, ${stands.size} stands, ${tickets.length - 1} αγορές)`);
