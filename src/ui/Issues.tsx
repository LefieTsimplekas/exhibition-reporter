import { useState } from 'react';
import type { ResolvedExhibition } from '../config/exhibitions';
import type { Issue, Severity } from '../engine/engine';
import { exportToExcel } from '../storage';

const ICON: Record<Severity, string> = { error: '⛔', warning: '⚠', info: 'ℹ' };
const LABEL: Record<Severity, string> = { error: 'Σφάλμα', warning: 'Προειδοποίηση', info: 'Πληροφορία' };

export function Banners({ issues, onOpen }: { issues: Issue[]; onOpen: () => void }) {
  const list = issues.filter((i) => i.banner);
  if (!list.length) return null;
  return (
    <div className="banners">
      {list.map((i) => (
        <div key={i.id} className={`banner ${i.severity}`}>
          <span>
            <span aria-hidden>{ICON[i.severity]}</span> <strong>{i.title}.</strong> {i.detail}
          </span>
          {i.rows && <button className="link-btn" onClick={onOpen}>Προβολή</button>}
        </div>
      ))}
    </div>
  );
}

export function IssuesList({ issues, cfg }: { issues: Issue[]; cfg: ResolvedExhibition }) {
  const order: Severity[] = ['error', 'warning', 'info'];
  const sorted = [...issues].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));

  if (!sorted.length) {
    return <div className="card ok-card">✓ Όλοι οι έλεγχοι πέρασαν. Δεν βρέθηκαν προβλήματα στα δεδομένα.</div>;
  }

  function onExport() {
    exportToExcel(
      `${cfg.id}-έλεγχοι.xlsx`,
      sorted.filter((i) => i.rows?.length).map((i, n) => ({ name: `${n + 1}. ${i.title.replace(/[\\/?*[\]:]/g, ' ')}`, rows: i.rows! })),
    );
  }

  return (
    <div className="issues">
      <div className="table-head">
        <span className="muted">{sorted.length} έλεγχοι με ευρήματα</span>
        <button className="ghost small" onClick={onExport}>Εξαγωγή σε Excel</button>
      </div>
      {sorted.map((i) => <IssueCard key={i.id} issue={i} />)}
    </div>
  );
}

function IssueCard({ issue }: { issue: Issue }) {
  const [open, setOpen] = useState(issue.severity === 'error');
  const cols = issue.rows?.length ? Object.keys(issue.rows[0]) : [];
  return (
    <div className={`card issue ${issue.severity}`}>
      <button className="issue-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="sev">{ICON[issue.severity]} {LABEL[issue.severity]}</span>
        <strong>{issue.title}</strong>
        {issue.rows && <span className="muted">{open ? '▾' : '▸'}</span>}
      </button>
      <p>{issue.detail}</p>
      {open && issue.rows && (
        <div className="scroll">
          <table className="data compact">
            <thead>
              <tr>{cols.map((c) => <th key={c} className="left">{c}</th>)}</tr>
            </thead>
            <tbody>
              {issue.rows.slice(0, 500).map((r, idx) => (
                <tr key={idx}>{cols.map((c) => <td key={c} className="left">{String(r[c] ?? '')}</td>)}</tr>
              ))}
            </tbody>
          </table>
          {issue.rows.length > 500 && <p className="muted">Εμφανίζονται οι πρώτες 500 από {issue.rows.length}. Δείτε όλες με εξαγωγή.</p>}
        </div>
      )}
    </div>
  );
}
