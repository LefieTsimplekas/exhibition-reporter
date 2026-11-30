import { useEffect, useState } from 'react';
import { EXHIBITIONS, resolveExhibition } from './config/exhibitions';
import { ExhibitionPage } from './ui/ExhibitionPage';
import { APP_VERSION } from './version';

/** Hash routing (…/#/deth-2026), ώστε τα links να δουλεύουν στο GitHub Pages. */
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

export function App() {
  const path = useHashPath();
  const cfg = EXHIBITIONS.find((e) => e.id === path);

  return (
    <div className="app">
      <header className="topbar">
        <a href="#/" className="brand">Εβδομαδιαίο Report Εκθέσεων</a>
        <span className="version">v{APP_VERSION}</span>
      </header>
      <main>
        {path === '' && <Home />}
        {path !== '' && cfg && <ExhibitionPage key={cfg.id} cfg={resolveExhibition(cfg)} />}
        {path !== '' && !cfg && (
          <div className="card">
            <h2>Δεν βρέθηκε η έκθεση «{path}»</h2>
            <p>Ελέγξτε το link ή επιλέξτε από τη <a href="#/">λίστα εκθέσεων</a>.</p>
          </div>
        )}
      </main>
    </div>
  );
}

function Home() {
  return (
    <div className="home">
      <h1>Επιλέξτε έκθεση</h1>
      <p className="muted">Κάθε έκθεση έχει το δικό της link. Βάλτε το στα αγαπημένα σας.</p>
      <div className="exhibition-list">
        {EXHIBITIONS.map((e) => (
          <a key={e.id} className="exhibition-item" href={`#/${e.id}`}>
            <strong>{e.name}</strong>
            <span className="muted">#/{e.id}</span>
          </a>
        ))}
      </div>
    </div>
  );
}
