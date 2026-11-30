/**
 * Ρυθμίσεις ανά έκθεση.
 *
 * Νέα έκθεση = μία νέα εγγραφή εδώ. Δεν χρειάζεται αλλαγή σε κώδικα.
 * Ό,τι δεν δηλώνεται, παίρνει τις τιμές του DEFAULTS.
 */

export interface ExhibitionConfig {
  /** Μοναδικός κωδικός, μπαίνει στο link: …/#/<id> */
  id: string;
  /** Όνομα που βλέπει ο χρήστης */
  name: string;
  /** Καταστάσεις που μετράνε σε αριθμό εκθετών και τ.μ. */
  participationStatuses?: string[];
  /** Καταστάσεις που μετράνε στα οικονομικά (έσοδα) */
  financialStatuses?: string[];
  /** Στήλη ημερομηνίας από την οποία βγαίνουν οι εβδομάδες (υπογραφή δήλωσης) */
  dateColumn?: string;
  /** Αν η έκθεση έχει εισιτήρια */
  tickets?: boolean;
}

export const DEFAULTS: Required<Omit<ExhibitionConfig, 'id' | 'name'>> = {
  participationStatuses: ['Ολοκληρώθηκε', 'Δεν τιμολογείται', 'Δωρεάν'],
  financialStatuses: ['Ολοκληρώθηκε'],
  dateColumn: 'ΗΜ/ΝΙΑ ΑΠΟΣΤΟΛΗΣ',
  tickets: true,
};

export const EXHIBITIONS: ExhibitionConfig[] = [
  { id: '86-FGE-2027', name: 'FGEnergy 2027' },
  { id: 'demo', name: 'Δοκιμαστική έκθεση (δείγμα δεδομένων)' },
  // Παράδειγμα πραγματικής έκθεσης:
  // { id: 'deth-2026', name: '90ή ΔΕΘ 2026' },
  // { id: 'zootechnia-2027', name: 'Zootechnia 2027', tickets: false },
];

export type ResolvedExhibition = Required<ExhibitionConfig>;

export function resolveExhibition(cfg: ExhibitionConfig): ResolvedExhibition {
  return { ...DEFAULTS, ...cfg } as ResolvedExhibition;
}
