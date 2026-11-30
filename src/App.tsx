import { useEffect, useState, type FormEvent } from 'react';
import { EXHIBITIONS, resolveExhibition } from './config/exhibitions';
import { ExhibitionPage } from './ui/ExhibitionPage';
import { APP_VERSION } from './version';

const LAST_KEY = 'lastExhibition';
const CHANGE_PATH = 'change';

/** Hash routing (…/#/86-FGE-2027), ώστε τα links να δουλεύουν στο GitHub Pages. */
function useHashPath(): string {
  const read = () => decodeURIComponent(window.location.hash.replace(/^#\/?/, ''));
  const [path, setPath] = useState(read);
  useEffect(() => {
    const on = () => setPath(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return path;
}

/** Ο κωδικός ταιριάζει χωρίς διάκριση πεζών/κεφαλαίων και κενών. */
const sameCode = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();
const findExhibition = (code: string) => EXHIBITIONS.find((e) => sameCode(e.id, code));

function remember(id: string | null) {
  try {
    if (id) localStorage.setItem(LAST_KEY, id);
    else localStorage.removeItem(LAST_KEY);
  } catch {
    /* χωρίς αποθήκευση: απλά δεν θυμάται */
  }
}

function lastExhibition(): string | null {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
}

export function App() {
  const path = useHashPath();
  const cfg = path && path !== CHANGE_PATH ? findExhibition(path) : undefined;

  // Στην αρχική: αν ο χρήστης έχει ξαναμπεί, πάει κατευθείαν στην έκθεσή του
  useEffect(() => {
    if (path === '') {
      const last = lastExhibition();
      if (last && findExhibition(last)) window.location.replace(`#/${findExhibition(last)!.id}`);
    }
    if (cfg) remember(cfg.id);
  }, [path, cfg]);

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">Εβδομαδιαίο Report Εκθέσεων</span>
        <span className="topbar-right">
          {cfg && <a href={`#/${CHANGE_PATH}`} className="small-text">Αλλαγή έκθεσης</a>}
          <span className="version">v{APP_VERSION}</span>
        </span>
      </header>
      <main>
        {(path === '' || path === CHANGE_PATH) && <CodeEntry />}
        {cfg && <ExhibitionPage key={cfg.id} cfg={resolveExhibition(cfg)} />}
        {path !== '' && path !== CHANGE_PATH && !cfg && <CodeEntry wrongCode={path} />}
      </main>
    </div>
  );
}

function CodeEntry({ wrongCode }: { wrongCode?: string }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState(wrongCode ? `Δεν βρέθηκε έκθεση με κωδικό «${wrongCode}».` : '');

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const found = findExhibition(code);
    if (!found) {
      setError(`Δεν βρέθηκε έκθεση με κωδικό «${code.trim()}». Ελέγξτε τον κωδικό.`);
      return;
    }
    remember(found.id);
    window.location.hash = `#/${found.id}`;
  }

  return (
    <div className="code-entry card">
      <h1>Είσοδος στην έκθεση</h1>
      <p className="muted">Πληκτρολογήστε τον κωδικό της έκθεσής σας, π.χ. <span className="nowrap">86-FGE-2027</span>.</p>
      <form onSubmit={onSubmit}>
        <input
          className="code-input"
          value={code}
          onChange={(e) => { setCode(e.target.value); setError(''); }}
          placeholder="Κωδικός έκθεσης"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          aria-label="Κωδικός έκθεσης"
        />
        <button type="submit" className="primary" disabled={!code.trim()}>Είσοδος</button>
      </form>
      {error && <p className="code-error" role="alert">{error}</p>}
      <p className="muted small-text">Την επόμενη φορά θα μπαίνετε κατευθείαν στην έκθεσή σας από αυτόν τον browser.</p>
    </div>
  );
}
