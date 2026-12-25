import { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Download, Plus, Trash2, TrendingUp } from 'lucide-react';
import { api, downloadCSV, formatDate, formatINR, formatWeight, getOwnerToken, todayLocalDate } from '../utils/format.js';
import InfoTip from '../components/InfoTip.jsx';

export default function ReportsPage({ rates = [], initialTab, notify }) {
  const today = todayLocalDate();
  const monthStart = `${today.slice(0, 7)}-01`;
  const [tab, setTab] = useState(initialTab || 'PNL'); // PNL | HISTORY | GST_CASH
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [summary, setSummary] = useState(null);
  const [cashbook, setCashbook] = useState([]);
  const [rateHistory, setRateHistory] = useState([]);
  const [histFilter, setHistFilter] = useState('GOLD_22K');

  const [histForm, setHistForm] = useState({
    metal_code: 'GOLD_22K',
    rate_per_10g: '',
    recorded_date: today,
    notes: '',
  });

  const [entryForm, setEntryForm] = useState({
    entry_type: 'EXPENSE',
    category: 'Shop Expense',
    amount: '',
    payment_mode: 'CASH',
    entry_date: today,
    notes: '',
  });

  const [authError, setAuthError] = useState('');

  async function load() {
    try {
      const [rep, cb, hist] = await Promise.all([
        api(`/api/reports/summary?from=${from}&to=${to}`),
        api('/api/cashbook'),
        api('/api/rates/history'),
      ]);
      setAuthError('');
      setSummary(rep);
      setCashbook(cb);
      setRateHistory(hist);
    } catch (err) {
      setAuthError(err.message || 'Owner PIN required to view reports.');
    }
  }

  async function downloadCaExport(formatKey, filename) {
    try {
      const token = getOwnerToken();
      const res = await fetch(`/api/reports/gstr-export?from=${from}&to=${to}&format=${formatKey}`, {
        headers: token ? { 'X-Owner-Token': token } : {},
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Could not download export.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify(`Downloaded ${filename}!`);
    } catch (err) {
      notify(err.message);
    }
  }

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    load();
  }, [from, to]);

  async function addCashbook(e) {
    e.preventDefault();
    await api('/api/cashbook', {
      method: 'POST',
      body: JSON.stringify({ ...entryForm, amount: Number(entryForm.amount) }),
    });
    setEntryForm({ ...entryForm, amount: '', notes: '' });
    notify('Cashbook entry added.');
    load();
  }

  async function deleteEntry(id) {
    await api(`/api/cashbook/${id}`, { method: 'DELETE' });
    load();
  }

  async function addRateHistory(e) {
    e.preventDefault();
    await api('/api/rates/history', {
      method: 'POST',
      body: JSON.stringify({
        ...histForm,
        rate_per_10g: Number(histForm.rate_per_10g),
      }),
    });
    setHistForm({ ...histForm, rate_per_10g: '', notes: '' });
    notify('Historical rate logged.');
    load();
  }

  async function deleteHist(id) {
    await api(`/api/rates/history/${id}`, { method: 'DELETE' });
    load();
  }

  const taxSales = summary?.salesByType?.find((s) => s.bill_type === 'TAX_INVOICE') || { count: 0, grand_total: 0, cgst_total: 0, sgst_total: 0, igst_total: 0 };
  const estSales = summary?.salesByType?.find((s) => s.bill_type === 'ESTIMATE') || { count: 0, grand_total: 0 };
  const income = summary?.cashbookTotals?.find((c) => c.entry_type === 'INCOME')?.total || 0;
  const expense = summary?.cashbookTotals?.find((c) => c.entry_type === 'EXPENSE')?.total || 0;
  const pnl = summary?.pnl || {
    soldMetalRevenue: 0,
    soldMetalCost: 0,
    metalMargin: 0,
    soldMakingEarned: 0,
    soldStoneEarned: 0,
    discountsGiven: 0,
    cashExpenses: 0,
    karigarLabour: 0,
    grossSalesProfit: 0,
    netRealizedProfit: 0,
    stockCurrentValue: 0,
    stockPurchaseCost: 0,
    stockUnrealizedGain: 0,
  };

  const chartSeries = useMemo(() => {
    const filtered = rateHistory
      .filter((h) => h.metal_code === histFilter)
      .slice()
      .sort((a, b) => a.recorded_date.localeCompare(b.recorded_date) || a.id - b.id);
    if (filtered.length === 0) return { points: [], min: 0, max: 0, path: '' };
    const vals = filtered.map((x) => Number(x.rate_per_10g));
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = Math.max(1, max - min);
    const w = 640;
    const h = 160;
    const padX = 24;
    const padY = 20;
    const pts = filtered.map((item, idx) => {
      const x = filtered.length === 1 ? w / 2 : padX + (idx / (filtered.length - 1)) * (w - padX * 2);
      const y = h - padY - ((Number(item.rate_per_10g) - min) / span) * (h - padY * 2);
      return { x, y, ...item };
    });
    const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    return { points: pts, min, max, path, w, h };
  }, [rateHistory, histFilter]);

  if (authError) {
    return (
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', maxInlineSize: 520 }}>
        <h2 className="card-title">Owner Access Required</h2>
        <p className="page-subtitle">{authError}</p>
        <p className="field-hint">Click the <strong>Staff Mode / Unlock Owner</strong> button in the top bar and enter your Owner PIN.</p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="page-header">
        <div>
          <h1>Profit & Loss, Rate History & Reports</h1>
          <p className="page-subtitle">Realized P&L, stock appreciation (Bought @ vs Today), Gold/Silver price history, GST & Cashbook.</p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <input type="date" aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ padding: '0.45rem', borderRadius: 8, border: '1px solid var(--border-strong)' }} />
          <span>to</span>
          <input type="date" aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} style={{ padding: '0.45rem', borderRadius: 8, border: '1px solid var(--border-strong)' }} />
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Report panels">
        <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'PNL'} onClick={() => setTab('PNL')}>
          Profit & Loss (P&L)
        </button>
        <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'HISTORY'} onClick={() => setTab('HISTORY')}>
          Gold / Silver Price History
        </button>
        <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'GST_CASH'} onClick={() => setTab('GST_CASH')}>
          GST, Wastage & Cashbook
        </button>
      </div>

      {tab === 'PNL' && (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <span className="stat-label">Net Realized Profit / Loss</span>
              <span className="stat-value" style={{ color: pnl.netRealizedProfit >= 0 ? 'var(--emerald)' : 'var(--rose)' }}>
                {formatINR(pnl.netRealizedProfit)}
              </span>
              <span className="stat-meta">Making + Stone + Metal Margin − Expenses</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Making & Stone Earned</span>
              <span className="stat-value">{formatINR(pnl.soldMakingEarned + pnl.soldStoneEarned)}</span>
              <span className="stat-meta">Making {formatINR(pnl.soldMakingEarned)} · Stone {formatINR(pnl.soldStoneEarned)}</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Unsold Stock Value (Today)</span>
              <span className="stat-value">{formatINR(pnl.stockCurrentValue)}</span>
              <span className="stat-meta">Bought Cost: {formatINR(pnl.stockPurchaseCost)}</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Stock Rate Gain / Loss</span>
              <span className="stat-value" style={{ color: pnl.stockUnrealizedGain >= 0 ? 'var(--emerald)' : 'var(--rose)' }}>
                {pnl.stockUnrealizedGain >= 0 ? '+' : ''}{formatINR(pnl.stockUnrealizedGain)}
              </span>
              <span className="stat-meta">Appreciation on current inventory vs bought rate</span>
            </div>
          </div>

          <div className="two-col">
            <section className="card">
              <div className="card-header">
                <h2 className="card-title">Profit & Loss Statement ({formatDate(from)} – {formatDate(to)})</h2>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', fontSize: '0.93rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Metal Sales Revenue:</span><strong>{formatINR(pnl.soldMetalRevenue)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                  <span>Less: Cost of Metal Sold:</span><span>-{formatINR(pnl.soldMetalCost)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Metal Rate Margin:</span><strong>{formatINR(pnl.metalMargin)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Making Charges Earned:</span><strong>{formatINR(pnl.soldMakingEarned)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Stone Charges Earned:</span><strong>{formatINR(pnl.soldStoneEarned)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--rose)' }}>
                  <span>Less: Discounts Given:</span><span>-{formatINR(pnl.discountsGiven)}</span>
                </div>
                {(Number(pnl.returnsMetalMargin || 0) !== 0 || Number(pnl.returnsMaking || 0) !== 0 || Number(pnl.returnsStone || 0) !== 0) && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--rose)' }}>
                    <span>Less: Sales Returns (Margin + Making + Stone):</span>
                    <span>-{formatINR(Number(pnl.returnsMetalMargin || 0) + Number(pnl.returnsMaking || 0) + Number(pnl.returnsStone || 0))}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 6 }}>
                  <strong>Gross Sales Profit:</strong><strong>{formatINR(pnl.grossSalesProfit)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--rose)' }}>
                  <span>Less: Showroom Expenses (Cashbook):</span><span>-{formatINR(pnl.cashExpenses)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--rose)' }}>
                  <span>Less: Karigar Labour:</span><span>-{formatINR(pnl.karigarLabour)}</span>
                </div>
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  borderTop: '2px solid var(--border-strong)',
                  paddingTop: 8,
                  fontSize: '1.15rem',
                  fontWeight: 800,
                  color: pnl.netRealizedProfit >= 0 ? 'var(--emerald)' : 'var(--rose)',
                }}>
                  <span>Net Realized Profit:</span>
                  <span>{formatINR(pnl.netRealizedProfit)}</span>
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <h2 className="card-title">Sales Breakdown (Tax vs Estimate)</h2>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', fontSize: '0.93rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>GST Tax Invoices ({taxSales.count}):</span>
                  <strong>{formatINR(taxSales.grand_total)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Rough Estimate Slips ({estSales.count}):</span>
                  <strong>{formatINR(estSales.grand_total)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 6 }}>
                  <span>Total Billing Volume:</span>
                  <strong>{formatINR(taxSales.grand_total + estSales.grand_total)}</strong>
                </div>
                <div className="callout-info" style={{ marginTop: '0.5rem' }}>
                  <strong>Tip:</strong> When adding stock or receiving purchases, fill in <strong>Bought @ Rate (₹/10g)</strong> so both your Realized P&L and Stock Appreciation update automatically as today’s market rate moves!
                </div>
              </div>
            </section>
          </div>

          {summary?.stockFine && (
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
              <div className="card-header" style={{ marginBlockEnd: 0 }}>
                <h2 className="card-title">Net Stock & Fine Equivalent Valuation (24K Gold / 999 Silver)</h2>
                <span className="badge badge-gold">
                  Total Value @ Today: {formatINR(summary.stockFine.totalValue)}
                </span>
              </div>

              <div className="two-col">
                <div className="stat-card" style={{ background: 'var(--gold-soft)', borderColor: '#f2dca4' }}>
                  <span className="stat-label" style={{ color: 'var(--gold-strong)' }}>
                    Gold Stock ({summary.stockFine.gold.pcs} pcs)
                  </span>
                  <span className="stat-value" style={{ color: 'var(--gold-strong)' }}>
                    {formatWeight(summary.stockFine.gold.fineWeight)} <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>Fine (24K)</span>
                  </span>
                  <span className="stat-meta" style={{ color: '#5d4004' }}>
                    Net Wt: {formatWeight(summary.stockFine.gold.netWeight)} · Value @ {formatINR(summary.stockFine.gold.ratePer10g, 0)}/10g ={' '}
                    <strong>{formatINR(summary.stockFine.gold.currentValue)}</strong>
                  </span>
                </div>

                <div className="stat-card" style={{ background: 'var(--silver-soft)', borderColor: '#d7dee5' }}>
                  <span className="stat-label" style={{ color: 'var(--silver)' }}>
                    Silver Stock ({summary.stockFine.silver.pcs} pcs)
                  </span>
                  <span className="stat-value" style={{ color: 'var(--silver)' }}>
                    {formatWeight(summary.stockFine.silver.fineWeight)} <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>Fine (999)</span>
                  </span>
                  <span className="stat-meta">
                    Net Wt: {formatWeight(summary.stockFine.silver.netWeight)} · Value @ {formatINR(summary.stockFine.silver.ratePer10g, 0)}/10g ={' '}
                    <strong>{formatINR(summary.stockFine.silver.currentValue)}</strong>
                  </span>
                </div>
              </div>

              <div tabIndex={0} role="region" aria-label="Purity-wise fine stock breakdown" className="table-wrapper">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Metal & Purity</th>
                      <th className="num">Qty (pcs)</th>
                      <th className="num">Net Weight</th>
                      <th className="num">Fine Weight (24K / 999)</th>
                      <th className="num">Value @ Today’s Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.stockFine.byPurity.length === 0 ? (
                      <tr><td colSpan={5}>No in-stock items.</td></tr>
                    ) : summary.stockFine.byPurity.map((r, i) => (
                      <tr key={i}>
                        <td>
                          <span className={`badge ${r.metal_group === 'SILVER' ? 'badge-silver' : 'badge-gold'}`}>
                            {r.metal_group} · {r.purity_percent}%
                          </span>
                        </td>
                        <td className="num">{r.pcs}</td>
                        <td className="num">{formatWeight(r.netWeight)}</td>
                        <td className="num"><strong>{formatWeight(r.fineWeight)}</strong></td>
                        <td className="num"><strong>{formatINR(r.currentValue)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {tab === 'HISTORY' && (
        <>
          <section className="card">
            <div className="card-header">
              <h2 className="card-title"><TrendingUp size={17} style={{ verticalAlign: 'text-bottom' }} /> Gold / Silver Rate Trend (₹ per 10g)</h2>
              <select
                aria-label="Filter rate chart by metal"
                value={histFilter}
                onChange={(e) => setHistFilter(e.target.value)}
                style={{ padding: '0.4rem 0.7rem', borderRadius: 8, border: '1px solid var(--border-strong)' }}
              >
                {rates.map((r) => <option key={r.metal_code} value={r.metal_code}>{r.metal_label}</option>)}
              </select>
            </div>

            {chartSeries.points.length === 0 ? (
              <p className="page-subtitle">No rate history logged for this purity yet. Log one below or update rates from the top bar.</p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <svg viewBox={`0 0 ${chartSeries.w} ${chartSeries.h}`} style={{ inlineSize: '100%', maxBlockSize: '210px', background: 'var(--bg-canvas)', borderRadius: 10 }}>
                  <path d={chartSeries.path} fill="none" stroke="var(--gold)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                  {chartSeries.points.map((p) => (
                    <g key={p.id}>
                      <circle cx={p.x} cy={p.y} r="5" fill="var(--gold-strong)" stroke="#fff" strokeWidth="2" />
                      <text x={p.x} y={p.y - 10} textAnchor="middle" fontSize="10" fontWeight="700" fill="#1c1917">
                        {formatINR(p.rate_per_10g, 0)}
                      </text>
                      <text x={p.x} y={chartSeries.h - 4} textAnchor="middle" fontSize="9.5" fill="#6b6358">
                        {p.recorded_date.slice(5)}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Purchase Lots: Bought @ Rate vs Today’s Live Rate</h2>
            </div>
            <div tabIndex={0} role="region" aria-label="Purchase price comparison" className="table-wrapper">
              <table className="erp-table responsive-stack">
                <thead>
                  <tr>
                    <th>Receipt</th>
                    <th>Date</th>
                    <th>Item Lot</th>
                    <th className="num">Net Wt</th>
                    <th className="num">Bought @ /10g</th>
                    <th className="num">Today /10g</th>
                    <th className="num">Difference /10g</th>
                    <th className="num">Lot Value Gain/Loss</th>
                  </tr>
                </thead>
                <tbody>
                  {!summary?.lotComparisons?.length ? (
                    <tr><td colSpan={8}>No purchase lots recorded yet.</td></tr>
                  ) : summary.lotComparisons.map((l) => (
                    <tr key={l.id}>
                      <th>{l.receipt_no}</th>
                      <td data-label="Date">{formatDate(l.receipt_date)}</td>
                      <td data-label="Item">
                        {l.item_desc}
                        <div className="field-hint">{l.metal_group} · {l.purity_percent}% · Wastage {l.wastage_percent}%</div>
                      </td>
                      <td data-label="Net Wt" className="num">{formatWeight(l.net_weight)}</td>
                      <td data-label="Bought @" className="num">{l.bought_rate_10g > 0 ? formatINR(l.bought_rate_10g, 0) : '—'}</td>
                      <td data-label="Today" className="num"><strong>{formatINR(l.today_rate_10g, 0)}</strong></td>
                      <td data-label="Diff" className="num">
                        {l.bought_rate_10g > 0 ? (
                          <span className={`badge ${l.diff_per_10g >= 0 ? 'badge-green' : 'badge-red'}`}>
                            {l.diff_per_10g >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                            {formatINR(Math.abs(l.diff_per_10g), 0)} ({l.pct_change}%)
                          </span>
                        ) : '—'}
                      </td>
                      <td data-label="Gain/Loss" className="num">
                        {l.bought_rate_10g > 0 ? (
                          <strong style={{ color: l.total_gain >= 0 ? 'var(--emerald)' : 'var(--rose)' }}>
                            {l.total_gain >= 0 ? '+' : ''}{formatINR(l.total_gain)}
                          </strong>
                        ) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Log / View Rate History</h2>
            </div>

            <form onSubmit={addRateHistory} className="form-grid" style={{ marginBottom: '1rem', alignItems: 'end' }}>
              <div className="field">
                <label htmlFor="rh-metal">Metal & Purity</label>
                <select id="rh-metal" value={histForm.metal_code} onChange={(e) => setHistForm({ ...histForm, metal_code: e.target.value })}>
                  {rates.map((r) => <option key={r.metal_code} value={r.metal_code}>{r.metal_label}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="rh-date">Date *</label>
                <input id="rh-date" type="date" required value={histForm.recorded_date} onChange={(e) => setHistForm({ ...histForm, recorded_date: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="rh-rate">Rate (₹ per 10g) *</label>
                <input id="rh-rate" type="number" step="1" required placeholder="e.g. 129000" value={histForm.rate_per_10g} onChange={(e) => setHistForm({ ...histForm, rate_per_10g: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="rh-notes">Notes</label>
                <input id="rh-notes" placeholder="e.g. Bought 10g chain" value={histForm.notes} onChange={(e) => setHistForm({ ...histForm, notes: e.target.value })} />
              </div>
              <button type="submit" className="btn btn-primary"><Plus size={16} /> Log Rate</button>
            </form>

            <div tabIndex={0} role="region" aria-label="Historical rates log" className="table-wrapper">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Metal & Purity</th>
                    <th className="num">Rate (₹ / 10g)</th>
                    <th className="num">Rate (₹ / g)</th>
                    <th>Notes</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {rateHistory.map((h) => (
                    <tr key={h.id}>
                      <td>{formatDate(h.recorded_date)}</td>
                      <td>
                        <span className={`badge ${h.metal_group === 'SILVER' ? 'badge-silver' : 'badge-gold'}`}>
                          {h.metal_label}
                        </span>
                      </td>
                      <td className="num"><strong>{formatINR(h.rate_per_10g, 0)}</strong></td>
                      <td className="num">{formatINR(Number(h.rate_per_10g) / 10)}</td>
                      <td>{h.notes || '—'}</td>
                      <td>
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteHist(h.id)} aria-label="Delete rate log">
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {tab === 'GST_CASH' && (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <span className="stat-label">GST Tax Invoices</span>
              <span className="stat-value">{formatINR(taxSales.grand_total)}</span>
              <span className="stat-meta">{taxSales.count} bills · GST: {formatINR(taxSales.cgst_total + taxSales.sgst_total + taxSales.igst_total)}</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Rough Estimate Slips</span>
              <span className="stat-value">{formatINR(estSales.grand_total)}</span>
              <span className="stat-meta">{estSales.count} slips (non-GST)</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Cashbook Net Flow</span>
              <span className="stat-value">{formatINR(income - expense)}</span>
              <span className="stat-meta">In: {formatINR(income)} · Out: {formatINR(expense)}</span>
            </div>
          </div>

          <div className="two-col">
            <section className="card">
              <div className="card-header">
                <h2 className="card-title">
                  CA / Tally & GST Exports
                  <InfoTip text="One-click monthly files for your CA: GSTR-1 (B2B/B2C + Credit Notes), GSTR-3B summary, HSN 7113 summary, and Tally Prime Sales XML import file." />
                </h2>
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => downloadCaExport('gstr1-csv', `GSTR1-${from}-to-${to}.csv`)}>
                    <Download size={13} /> GSTR-1 CSV
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => downloadCaExport('gstr3b-csv', `GSTR3B-${from}-to-${to}.csv`)}>
                    <Download size={13} /> GSTR-3B CSV
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => downloadCaExport('hsn-csv', `HSN-7113-${from}-to-${to}.csv`)}>
                    <Download size={13} /> HSN Summary
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => downloadCaExport('tally-xml', `Tally-Sales-${from}-to-${to}.xml`)}>
                    <Download size={13} /> Tally XML
                  </button>
                </div>
              </div>
              <div tabIndex={0} role="region" aria-label="GST sales register" className="table-wrapper">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Invoice</th>
                      <th>Date</th>
                      <th>Customer</th>
                      <th className="num">Taxable</th>
                      <th className="num">GST</th>
                      <th className="num">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!summary?.gstInvoices?.length ? (
                      <tr><td colSpan={6}>No GST invoices in this range.</td></tr>
                    ) : summary.gstInvoices.map((inv) => (
                      <tr key={inv.id}>
                        <th>{inv.bill_no}</th>
                        <td>{formatDate(inv.bill_date)}</td>
                        <td>{inv.customer_name}</td>
                        <td className="num">{formatINR(inv.taxable_amount)}</td>
                        <td className="num">{formatINR(inv.cgst_amount + inv.sgst_amount + inv.igst_amount)}</td>
                        <td className="num"><strong>{formatINR(inv.grand_total)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <h2 className="card-title">Received Jewellery Wastage Summary</h2>
              </div>
              <div tabIndex={0} role="region" aria-label="Wastage summary" className="table-wrapper">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Metal</th>
                      <th className="num">Receipts</th>
                      <th className="num">Net Wt</th>
                      <th className="num">Pure Fine</th>
                      <th className="num">Wastage Wt</th>
                      <th className="num">Payable Fine</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!summary?.wastageSummary?.length ? (
                      <tr><td colSpan={6}>No receipts in this date range.</td></tr>
                    ) : summary.wastageSummary.map((w) => (
                      <tr key={w.metal_group}>
                        <th>{w.metal_group}</th>
                        <td className="num">{w.receipts}</td>
                        <td className="num">{formatWeight(w.total_net)}</td>
                        <td className="num">{formatWeight(w.total_pure)}</td>
                        <td className="num"><span className="badge badge-amber">{formatWeight(w.total_wastage)}</span></td>
                        <td className="num"><strong>{formatWeight(w.total_payable_fine)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Cashbook (Showroom Income & Expenses)</h2>
            </div>

            <form onSubmit={addCashbook} className="form-grid" style={{ marginBottom: '1rem', alignItems: 'end' }}>
              <div className="field">
                <label htmlFor="cb-type">Type</label>
                <select id="cb-type" value={entryForm.entry_type} onChange={(e) => setEntryForm({ ...entryForm, entry_type: e.target.value })}>
                  <option value="EXPENSE">Expense (Out)</option>
                  <option value="INCOME">Income (In)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="cb-cat">Category *</label>
                <input id="cb-cat" required value={entryForm.category} onChange={(e) => setEntryForm({ ...entryForm, category: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="cb-amt">Amount (₹) *</label>
                <input id="cb-amt" type="number" step="1" required value={entryForm.amount} onChange={(e) => setEntryForm({ ...entryForm, amount: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="cb-mode">Mode</label>
                <select id="cb-mode" value={entryForm.payment_mode} onChange={(e) => setEntryForm({ ...entryForm, payment_mode: e.target.value })}>
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="BANK">Bank</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="cb-notes">Notes</label>
                <input id="cb-notes" value={entryForm.notes} onChange={(e) => setEntryForm({ ...entryForm, notes: e.target.value })} />
              </div>
              <button type="submit" className="btn btn-primary"><Plus size={16} /> Add Entry</button>
            </form>

            <div tabIndex={0} role="region" aria-label="Cashbook entries" className="table-wrapper">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Type</th>
                    <th>Category</th>
                    <th>Mode</th>
                    <th>Notes</th>
                    <th className="num">Amount</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {cashbook.map((c) => (
                    <tr key={c.id}>
                      <td>{formatDate(c.entry_date)}</td>
                      <td>
                        <span className={`badge ${c.entry_type === 'INCOME' ? 'badge-green' : 'badge-red'}`}>
                          {c.entry_type}
                        </span>
                      </td>
                      <td>{c.category}</td>
                      <td>{c.payment_mode}</td>
                      <td>{c.notes || c.reference_no || '—'}</td>
                      <td className="num"><strong>{formatINR(c.amount)}</strong></td>
                      <td>
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteEntry(c.id)} aria-label="Delete entry">
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
