import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck, Plus, Trash2 } from 'lucide-react';
import { api, formatDate, formatWeight, todayLocalDate } from '../utils/format.js';
import InfoTip from '../components/InfoTip.jsx';

export default function StockTakePage({ notify }) {
  const [tab, setTab] = useState('AUDIT');
  const [sessions, setSessions] = useState([]);
  const [active, setActive] = useState(null);
  const [deadData, setDeadData] = useState({ days: 90, items: [] });
  const [deadDays, setDeadDays] = useState('90');
  const [scanCode, setScanCode] = useState('');

  async function loadSessions() {
    const list = await api('/api/stock-takes');
    setSessions(list);
    if (active) {
      const still = list.find((x) => x.id === active.id);
      if (still) setActive(await api(`/api/stock-takes/${active.id}`));
    }
  }

  async function loadDeadStock(daysVal = deadDays) {
    const res = await api(`/api/inventory/dead-stock?days=${encodeURIComponent(daysVal)}`);
    setDeadData(res);
  }

  useEffect(() => {
    loadSessions();
    loadDeadStock(deadDays);
  }, []);

  async function startNewAudit() {
    try {
      const created = await api('/api/stock-takes', {
        method: 'POST',
        body: JSON.stringify({ audit_date: todayLocalDate(), title: `Stock Take (${todayLocalDate()})` }),
      });
      setActive(created);
      notify(`Started audit ${created.audit_no} with ${created.items.length} tagged items.`);
      loadSessions();
    } catch (err) {
      notify(err.message);
    }
  }

  async function toggleCounted(it) {
    if (!active || active.status === 'COMPLETED') return;
    const nextCounted = !it.is_counted;
    const updated = await api(`/api/stock-takes/${active.id}/items/${it.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        is_counted: nextCounted,
        counted_qty: nextCounted ? it.expected_qty : 0,
        counted_net: nextCounted ? it.expected_net : 0,
      }),
    });
    setActive(updated);
    loadSessions();
  }

  async function handleScanSubmit(e) {
    e.preventDefault();
    if (!active || !scanCode.trim()) return;
    const q = scanCode.trim().toUpperCase();
    const match = active.items.find((x) => x.tag_code.toUpperCase() === q);
    if (!match) {
      notify(`Tag "${q}" not found in this stock audit.`);
      return;
    }
    if (!match.is_counted) await toggleCounted(match);
    else notify(`${q} is already counted.`);
    setScanCode('');
  }

  async function completeAudit() {
    if (!active) return;
    if (!window.confirm(`Complete audit ${active.audit_no}? Variance: ${active.variance_net} g`)) return;
    const done = await api(`/api/stock-takes/${active.id}/complete`, { method: 'POST' });
    setActive(done);
    notify(`Audit ${done.audit_no} completed!`);
    loadSessions();
  }

  async function deleteDraft(st) {
    if (!window.confirm(`Delete in-progress audit ${st.audit_no}?`)) return;
    await api(`/api/stock-takes/${st.id}`, { method: 'DELETE' });
    if (active?.id === st.id) setActive(null);
    loadSessions();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <div className="page-header">
        <div>
          <h1>
            Physical Stock Take & Dead Stock Alerts
            <InfoTip text="Count/scan every tray at day-end to catch missing pieces or grams immediately, and see old items sitting unsold past your target days." />
          </h1>
          <p className="page-subtitle">Daily tag verification audits and slow-moving / dead stock watchlist.</p>
        </div>
        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          <div className="tabs" role="tablist">
            <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'AUDIT'} onClick={() => setTab('AUDIT')}>
              <ClipboardCheck size={14} style={{ verticalAlign: '-2px', marginInlineEnd: 4 }} /> Stock Take
            </button>
            <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'DEAD'} onClick={() => setTab('DEAD')}>
              <AlertTriangle size={14} style={{ verticalAlign: '-2px', marginInlineEnd: 4 }} /> Dead Stock ({deadData.items.length})
            </button>
          </div>
          {tab === 'AUDIT' && (
            <button type="button" className="btn btn-primary" onClick={startNewAudit}>
              <Plus size={15} /> Start New Audit
            </button>
          )}
        </div>
      </div>

      {tab === 'AUDIT' ? (
        <div style={{ display: 'grid', gridTemplateColumns: active ? '280px 1fr' : '1fr', gap: '1rem', alignItems: 'start' }}>
          <section className="card">
            <h2 className="card-title" style={{ marginBottom: '0.5rem' }}>Audit Sessions ({sessions.length})</h2>
            {sessions.length === 0 ? (
              <p className="page-subtitle">No stock takes yet. Click “Start New Audit” to snapshot your current showcase.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {sessions.map((st) => (
                  <div
                    key={st.id}
                    style={{
                      border: `1px solid ${active?.id === st.id ? 'var(--gold-strong)' : 'var(--border)'}`,
                      background: active?.id === st.id ? 'var(--gold-soft)' : '#fff',
                      borderRadius: 7,
                      padding: '0.55rem 0.65rem',
                      cursor: 'pointer',
                    }}
                    onClick={async () => setActive(await api(`/api/stock-takes/${st.id}`))}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>{st.audit_no}</strong>
                      <span className={`badge ${st.status === 'COMPLETED' ? 'badge-green' : 'badge-gold'}`}>{st.status}</span>
                    </div>
                    <div className="field-hint">{formatDate(st.audit_date)} · {st.total_counted_pcs}/{st.total_expected_pcs} pcs</div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 600, color: Number(st.variance_net) === 0 ? 'var(--emerald)' : 'var(--rose)' }}>
                      Variance: {Number(st.variance_net) >= 0 ? '+' : ''}{formatWeight(st.variance_net)}
                    </div>
                    {st.status !== 'COMPLETED' && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        style={{ marginTop: 4 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteDraft(st);
                        }}
                      >
                        <Trash2 size={12} /> Delete
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {active && (
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div className="card-header" style={{ marginBottom: 0 }}>
                <div>
                  <h2 className="card-title">{active.title} ({active.audit_no})</h2>
                  <span className="field-hint">
                    Counted {active.total_counted_pcs}/{active.total_expected_pcs} pcs · {formatWeight(active.total_counted_net)} / {formatWeight(active.total_expected_net)} · Variance{' '}
                    <strong style={{ color: Number(active.variance_net) === 0 ? 'var(--emerald)' : 'var(--rose)' }}>
                      {Number(active.variance_net) >= 0 ? '+' : ''}{formatWeight(active.variance_net)}
                    </strong>
                  </span>
                </div>
                {active.status !== 'COMPLETED' && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={completeAudit}>
                    <CheckCircle2 size={14} /> Complete & Lock
                  </button>
                )}
              </div>

              {active.status !== 'COMPLETED' && (
                <form onSubmit={handleScanSubmit} style={{ display: 'flex', gap: '0.45rem' }}>
                  <input
                    type="search"
                    placeholder="Scan barcode tag (e.g. GLD-1001) and press Enter..."
                    value={scanCode}
                    onChange={(e) => setScanCode(e.target.value)}
                    style={{ flex: 1 }}
                  />
                  <button type="submit" className="btn btn-sm">Mark Counted</button>
                </form>
              )}

              <div className="table-wrapper">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Counted</th>
                      <th>Tag</th>
                      <th>Item</th>
                      <th className="num">Expected</th>
                      <th className="num">Counted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(active.items || []).map((it) => (
                      <tr key={it.id}>
                        <td>
                          <input
                            type="checkbox"
                            disabled={active.status === 'COMPLETED'}
                            checked={Boolean(it.is_counted)}
                            onChange={() => toggleCounted(it)}
                          />
                        </td>
                        <th>{it.tag_code}</th>
                        <td>{it.item_name} <span className="field-hint">({it.purity_percent}%)</span></td>
                        <td className="num">{it.expected_qty} pc · {formatWeight(it.expected_net)}</td>
                        <td className="num">
                          {it.is_counted
                            ? <span className="badge badge-green">{it.counted_qty} pc · {formatWeight(it.counted_net)}</span>
                            : <span className="badge badge-red">Missing</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      ) : (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <label htmlFor="dead-days" style={{ fontSize: '0.86rem', fontWeight: 600 }}>
              Show items unsold for more than (days):
              <InfoTip text="Items sitting in your showcase longer than this many days are highlighted so you can re-tag, offer a festival discount, or melt/redesign them." />
            </label>
            <input id="dead-days" type="number" min="1" value={deadDays} onChange={(e) => setDeadDays(e.target.value)} style={{ maxInlineSize: 90 }} />
            <button type="button" className="btn btn-sm btn-primary" onClick={() => loadDeadStock(deadDays)}>Check Dead Stock</button>
          </div>

          <div className="table-wrapper">
            <table className="erp-table responsive-stack">
              <thead>
                <tr>
                  <th>Tag</th>
                  <th>Item</th>
                  <th>Category</th>
                  <th className="num">Net Wt</th>
                  <th>In Stock Since</th>
                  <th className="num">Age (Days)</th>
                </tr>
              </thead>
              <tbody>
                {deadData.items.length === 0 ? (
                  <tr><td colSpan={6}>Great! No items have been sitting unsold longer than {deadData.days} days.</td></tr>
                ) : deadData.items.map((it) => (
                  <tr key={it.id}>
                    <th>{it.tag_code}</th>
                    <td>{it.name} ({it.purity_percent}%)</td>
                    <td>{it.category}</td>
                    <td className="num">{formatWeight(it.net_weight)}</td>
                    <td>{formatDate(it.stock_since)}</td>
                    <td className="num"><span className="badge badge-red">{it.age_days} days</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
