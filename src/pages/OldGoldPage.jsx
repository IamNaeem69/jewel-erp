import { useEffect, useRef, useState } from 'react';
import { Flame, FlaskConical, Plus, Printer, X } from 'lucide-react';
import { api, formatDate, formatINR, formatWeight, todayLocalDate } from '../utils/format.js';
import InfoTip from '../components/InfoTip.jsx';

export default function OldGoldPage({ rates = [], notify }) {
  const [data, setData] = useState({ items: [], summary: {} });
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const addDialog = useRef(null);
  const testDialog = useRef(null);
  const meltDialog = useRef(null);
  const printDialog = useRef(null);
  const [printRow, setPrintRow] = useState(null);

  const live24k = rates.find((r) => r.metal_code === 'GOLD_24K')?.rate_per_10g || 78500;
  const [addForm, setAddForm] = useState({
    metal_group: 'GOLD',
    customer_name: '',
    item_desc: 'Old Gold Jewellery',
    gross_weight: '',
    purity_percent: '75',
    deduction_percent: '2',
    rate_per_10g: String(live24k),
  });
  const [testTarget, setTestTarget] = useState(null);
  const [testForm, setTestForm] = useState({ tested_purity: '', deduction_percent: '0', notes: '' });
  const [meltForm, setMeltForm] = useState({ melted_fine_weight: '', melted_date: todayLocalDate(), notes: '' });

  async function load() {
    const res = await api('/api/old-gold');
    setData(res);
  }

  useEffect(() => {
    load();
  }, []);

  const items = data.items || [];
  const s = data.summary || {};

  function toggleSelect(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleAdd(e) {
    e.preventDefault();
    try {
      await api('/api/old-gold', { method: 'POST', body: JSON.stringify(addForm) });
      addDialog.current?.close();
      setAddForm({ metal_group: 'GOLD', customer_name: '', item_desc: 'Old Gold Jewellery', gross_weight: '', purity_percent: '75', deduction_percent: '2', rate_per_10g: String(live24k) });
      notify('Old gold/silver purchase added to vault!');
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  function openTest(row) {
    setTestTarget(row);
    setTestForm({
      tested_purity: String(row.tested_purity > 0 ? row.tested_purity : row.purity_percent),
      deduction_percent: String(row.deduction_percent || 0),
      notes: row.melt_notes || '',
    });
    testDialog.current?.showModal();
  }

  async function handleTest(e) {
    e.preventDefault();
    try {
      await api(`/api/old-gold/${testTarget.id}/test`, { method: 'POST', body: JSON.stringify(testForm) });
      testDialog.current?.close();
      notify('Lab tested purity updated!');
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  const selectedUnmelted = items.filter((r) => selectedIds.has(r.id) && r.status !== 'MELTED');
  const expectedSelectedFine = selectedUnmelted.reduce((sum, r) => sum + Number(r.net_fine_weight || 0), 0);

  async function handleMelt(e) {
    e.preventDefault();
    try {
      const res = await api('/api/old-gold/melt', {
        method: 'POST',
        body: JSON.stringify({
          ids: selectedUnmelted.map((r) => r.id),
          melted_fine_weight: Number(meltForm.melted_fine_weight),
          melted_date: meltForm.melted_date,
          notes: meltForm.notes,
        }),
      });
      meltDialog.current?.close();
      setSelectedIds(new Set());
      notify(`Melted batch ${res.batchNo}: ${res.recoveredFine.toFixed(3)}g fine recovered (diff ${res.varianceFine >= 0 ? '+' : ''}${res.varianceFine.toFixed(3)}g)`);
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <div className="page-header">
        <div>
          <h1>
            Old Gold Purity Testing & Melting Recovery
            <InfoTip text="Track customer exchange old gold from HELD -> lab tested purity -> melted 24K fine gold recovered. Shows exact gain or loss between expected purity and actual bar recovered." />
          </h1>
          <p className="page-subtitle">Track exchange gold from counter receipt to lab test and refinery melting recovery.</p>
        </div>
        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn"
            disabled={selectedUnmelted.length === 0}
            onClick={() => {
              setMeltForm({ melted_fine_weight: expectedSelectedFine.toFixed(3), melted_date: todayLocalDate(), notes: '' });
              meltDialog.current?.showModal();
            }}
          >
            <Flame size={15} /> Melt Selected ({selectedUnmelted.length})
          </button>
          <button type="button" className="btn btn-primary" onClick={() => addDialog.current?.showModal()}>
            <Plus size={15} /> Add Old Gold
          </button>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <span className="stat-label">
            Held / Un-melted Stock
            <InfoTip text="Total gross weight of exchange gold still sitting in your shop safe waiting for testing or melting." />
          </span>
          <span className="stat-value">{formatWeight(s.heldGross)}</span>
          <span className="stat-meta">{s.heldCount || 0} item(s) · Est. {formatWeight(s.heldEstFine)} 24K fine</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">
            Est. Fine Value (Today)
            <InfoTip text="Estimated value of your held old gold calculated using today’s live 24K Gold rate." />
          </span>
          <span className="stat-value">{formatINR(s.heldEstValue || 0, 0)}</span>
          <span className="stat-meta">At {formatINR(s.live24kRate || live24k, 0)} /10g</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">
            Melted 24K Recovered
            <InfoTip text="Actual pure 24K fine gold received back from refinery after melting all completed batches." />
          </span>
          <span className="stat-value">{formatWeight(s.meltedActualFine)}</span>
          <span className="stat-meta">Expected {formatWeight(s.meltedExpectedFine)} ({s.meltedCount || 0} items)</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">
            Melting Gain / Loss
            <InfoTip text="Positive (+) means you recovered more fine gold than expected. Negative (-) means purity came lower or melting loss occurred." />
          </span>
          <span className="stat-value" style={{ color: Number(s.varianceFine) >= 0 ? 'var(--emerald)' : 'var(--rose)' }}>
            {Number(s.varianceFine) >= 0 ? '+' : ''}{formatWeight(s.varianceFine)}
          </span>
          <span className="stat-meta">{formatINR(s.varianceValue || 0, 0)} value impact</span>
        </div>
      </div>

      <section className="card">
        <div className="table-wrapper" role="region" aria-label="Old gold stock table">
          <table className="erp-table responsive-stack">
            <thead>
              <tr>
                <th>Melt?</th>
                <th>Item / Customer</th>
                <th className="num">Gross Wt</th>
                <th className="num">Purity (Paid / Tested)</th>
                <th className="num">Expected Fine</th>
                <th className="num">Recovered Fine</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan={8}>No old gold entries yet. Exchange gold from Billing appears here automatically!</td></tr>
              ) : items.map((r) => {
                const diff = r.status === 'MELTED' ? (Number(r.melted_fine_weight) - Number(r.net_fine_weight)) : null;
                return (
                  <tr key={r.id}>
                    <td>
                      {r.status !== 'MELTED' && (
                        <input
                          type="checkbox"
                          checked={selectedIds.has(r.id)}
                          onChange={() => toggleSelect(r.id)}
                          aria-label={`Select ${r.item_desc} for melting`}
                        />
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                        <span className={`badge ${r.metal_group === 'SILVER' ? 'badge-silver' : 'badge-gold'}`}>
                          {r.metal_group === 'SILVER' ? 'SILVER' : 'GOLD'}
                        </span>
                        <strong>{r.item_desc}</strong>
                      </div>
                      <div className="field-hint">
                        {r.customer_name} · {formatDate(r.created_at?.slice(0, 10))}
                        {Number(r.rate_per_10g) > 0 ? ` · Rate ${formatINR(r.rate_per_10g, 0)}/10g` : ''}
                        {Number(r.amount) > 0 ? ` · Paid ${formatINR(r.amount, 0)}` : ''}
                      </div>
                    </td>
                    <td className="num">{formatWeight(r.gross_weight)}</td>
                    <td className="num">
                      {Number(r.purity_percent)}%
                      {Number(r.tested_purity) > 0 && <div className="field-hint">Tested: <strong>{Number(r.tested_purity)}%</strong></div>}
                    </td>
                    <td className="num">{formatWeight(r.net_fine_weight)}</td>
                    <td className="num">
                      {r.status === 'MELTED' ? (
                        <div>
                          <strong>{formatWeight(r.melted_fine_weight)}</strong>
                          <div style={{ fontSize: '0.75rem', color: diff >= 0 ? 'var(--emerald)' : 'var(--rose)' }}>
                            {diff >= 0 ? '+' : ''}{diff.toFixed(3)} g
                          </div>
                        </div>
                      ) : '—'}
                    </td>
                    <td>
                      <span className={`badge ${r.status === 'MELTED' ? 'badge-green' : r.status === 'TESTED' ? 'badge-indigo' : 'badge-gold'}`}>
                        {r.status}{r.melt_batch_no ? ` · ${r.melt_batch_no}` : ''}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => { setPrintRow(r); printDialog.current?.showModal(); }}
                          title="Print Old Gold / Silver Purchase Slip"
                        >
                          <Printer size={13} /> Slip
                        </button>
                        {r.status !== 'MELTED' ? (
                          <button type="button" className="btn btn-sm" onClick={() => openTest(r)}>
                            <FlaskConical size={13} /> Test Purity
                          </button>
                        ) : (
                          <span className="field-hint">{formatDate(r.melted_date)}</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <dialog ref={addDialog} aria-labelledby="add-og-title">
        <div className="dialog-header">
          <h1 id="add-og-title">Add Direct Old Gold Purchase</h1>
          <button type="button" className="btn btn-sm" onClick={() => addDialog.current?.close()}><X size={15} /> Close</button>
        </div>
        <form onSubmit={handleAdd}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="og-metal">Metal</label>
                <select
                  id="og-metal"
                  value={addForm.metal_group}
                  onChange={(e) => {
                    const mg = e.target.value;
                    const rateRow = rates.find((r) => r.metal_code === (mg === 'SILVER' ? 'SILVER_999' : 'GOLD_24K'));
                    setAddForm({
                      ...addForm,
                      metal_group: mg,
                      item_desc: mg === 'SILVER' ? 'Old Silver Jewellery' : 'Old Gold Jewellery',
                      purity_percent: mg === 'SILVER' ? '65' : '75',
                      rate_per_10g: rateRow ? String(rateRow.rate_per_10g) : addForm.rate_per_10g,
                    });
                  }}
                >
                  <option value="GOLD">Gold</option>
                  <option value="SILVER">Silver</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="og-cust">Customer Name</label>
                <input id="og-cust" value={addForm.customer_name} onChange={(e) => setAddForm({ ...addForm, customer_name: e.target.value })} placeholder="Walk-in Purchase" />
              </div>
              <div className="field">
                <label htmlFor="og-desc">Item Description *</label>
                <input id="og-desc" required value={addForm.item_desc} onChange={(e) => setAddForm({ ...addForm, item_desc: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="og-wt">Gross Weight (g) *</label>
                <input id="og-wt" type="number" step="0.001" required value={addForm.gross_weight} onChange={(e) => setAddForm({ ...addForm, gross_weight: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="og-pur">Estimated Purity (%)</label>
                <input id="og-pur" type="number" step="0.1" value={addForm.purity_percent} onChange={(e) => setAddForm({ ...addForm, purity_percent: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="og-ded">Deduction / Dirt (%) <InfoTip text="Percentage deducted for solder/dirt when calculating expected fine gold." /></label>
                <input id="og-ded" type="number" step="0.1" value={addForm.deduction_percent} onChange={(e) => setAddForm({ ...addForm, deduction_percent: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="og-rate">Rate (₹ / 10g fine)</label>
                <input id="og-rate" type="number" step="1" value={addForm.rate_per_10g} onChange={(e) => setAddForm({ ...addForm, rate_per_10g: e.target.value })} />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => addDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Old Gold</button>
          </div>
        </form>
      </dialog>

      <dialog ref={testDialog} aria-labelledby="test-og-title">
        <div className="dialog-header">
          <h1 id="test-og-title">Record Lab Purity Test — {testTarget?.item_desc}</h1>
          <button type="button" className="btn btn-sm" onClick={() => testDialog.current?.close()}><X size={15} /> Close</button>
        </div>
        <form onSubmit={handleTest}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="tp-pur">Tested Purity (%) <InfoTip text="Enter the exact Karatmeter/XRF or fire-assay purity reading." /></label>
                <input id="tp-pur" type="number" step="0.01" required value={testForm.tested_purity} onChange={(e) => setTestForm({ ...testForm, tested_purity: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="tp-ded">Deduction (%)</label>
                <input id="tp-ded" type="number" step="0.01" value={testForm.deduction_percent} onChange={(e) => setTestForm({ ...testForm, deduction_percent: e.target.value })} />
              </div>
            </div>
            <div className="field" style={{ marginTop: '0.6rem' }}>
              <label htmlFor="tp-note">Lab / Test Note</label>
              <input id="tp-note" value={testForm.notes} onChange={(e) => setTestForm({ ...testForm, notes: e.target.value })} placeholder="e.g. XRF reading from local assay centre" />
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => testDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Lab Result</button>
          </div>
        </form>
      </dialog>

      <dialog ref={meltDialog} aria-labelledby="melt-og-title">
        <div className="dialog-header">
          <h1 id="melt-og-title">Melt Old Gold Batch ({selectedUnmelted.length} items)</h1>
          <button type="button" className="btn btn-sm" onClick={() => meltDialog.current?.close()}><X size={15} /> Close</button>
        </div>
        <form onSubmit={handleMelt}>
          <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            <div className="callout-info">
              Total Expected 24K Fine Gold: <strong>{formatWeight(expectedSelectedFine)}</strong>
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="ml-wt">Actual Recovered 24K Fine (g) *</label>
                <input id="ml-wt" type="number" step="0.001" required value={meltForm.melted_fine_weight} onChange={(e) => setMeltForm({ ...meltForm, melted_fine_weight: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="ml-dt">Melting Date</label>
                <input id="ml-dt" type="date" value={meltForm.melted_date} onChange={(e) => setMeltForm({ ...meltForm, melted_date: e.target.value })} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="ml-note">Refinery / Melting Note</label>
              <input id="ml-note" value={meltForm.notes} onChange={(e) => setMeltForm({ ...meltForm, notes: e.target.value })} placeholder="e.g. Melted at Shree Refinery" />
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => meltDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Record Melted Recovery</button>
          </div>
        </form>
      </dialog>

      <dialog ref={printDialog} aria-labelledby="og-pr-title" style={{ maxInlineSize: 520, inlineSize: '95%' }}>
        <div className="dialog-header">
          <h1 id="og-pr-title">Old {printRow?.metal_group === 'SILVER' ? 'Silver' : 'Gold'} Purchase Slip</h1>
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => window.print()}><Printer size={14} /> Print</button>
            <button type="button" className="btn btn-sm" onClick={() => printDialog.current?.close()}><X size={15} /> Close</button>
          </div>
        </div>
        {printRow && (
          <div className="dialog-body printable-area" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBlockEnd: '2px solid var(--border)', paddingBottom: '0.5rem' }}>
              <div>
                <strong>{printRow.metal_group === 'SILVER' ? 'OLD SILVER PURCHASE SLIP' : 'OLD GOLD PURCHASE SLIP'}</strong>
                <div className="field-hint">Slip Ref: OG-{printRow.id}</div>
              </div>
              <div className="field-hint">{formatDate(printRow.created_at?.slice(0, 10))}</div>
            </div>
            <div style={{ fontSize: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <div><strong>Seller Name:</strong> {printRow.customer_name}</div>
              <div><strong>Item:</strong> {printRow.item_desc}</div>
              <div><strong>Gross Weight:</strong> {formatWeight(printRow.gross_weight)}</div>
              <div style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid var(--border)', fontSize: '1.1rem', fontWeight: 700 }}>
                Agreed Purchase Value: {formatINR(printRow.amount)}
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '1.5rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              <span>Seller Signature</span>
              <span>Showroom Signature</span>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
