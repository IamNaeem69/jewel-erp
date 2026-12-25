import { useEffect, useRef, useState } from 'react';
import { BookOpen, IndianRupee, MessageCircle, Search, X } from 'lucide-react';
import { api, formatDate, formatINR, todayLocalDate } from '../utils/format.js';
import InfoTip from '../components/InfoTip.jsx';

export default function ActiveUdhaarPage({
  settings,
  onPrintBill,
  onOpenLedger,
  onWhatsApp,
  notify,
}) {
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState({ total_udhaar: 0, pending_customers: 0, unpaid_invoices_count: 0 });
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  const payDialog = useRef(null);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [activeCust, setActiveCust] = useState(null);
  const [payForm, setPayForm] = useState({
    amount: '',
    payment_mode: 'UPI',
    bank_account_id: '',
    tx_date: todayLocalDate(),
    notes: '',
  });

  async function load() {
    setLoading(true);
    try {
      const [data, banks] = await Promise.all([
        api(`/api/active-udhaar?q=${encodeURIComponent(query)}`),
        api('/api/bank-accounts'),
      ]);
      setRows(data.rows || []);
      setSummary(data.summary || { total_udhaar: 0, pending_customers: 0, unpaid_invoices_count: 0 });
      setBankAccounts(banks || []);
    } catch (err) {
      notify(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [query]);

  function openPay(cust) {
    setActiveCust(cust);
    setPayForm({
      amount: String(cust.udhaar_balance || ''),
      payment_mode: 'UPI',
      bank_account_id: bankAccounts[0]?.id ? String(bankAccounts[0].id) : '',
      tx_date: todayLocalDate(),
      notes: '',
    });
    payDialog.current?.showModal();
  }

  async function submitPay(e) {
    e.preventDefault();
    if (!activeCust) return;
    try {
      await api(`/api/customers/${activeCust.id}/payment`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(payForm.amount || 0),
          tx_type: 'UDHAAR_PAYMENT',
          payment_mode: payForm.payment_mode,
          bank_account_id: payForm.payment_mode !== 'CASH' && payForm.bank_account_id ? Number(payForm.bank_account_id) : null,
          tx_date: payForm.tx_date,
          notes: payForm.notes,
        }),
      });
      payDialog.current?.close();
      notify(`Received ${formatINR(payForm.amount)} from ${activeCust.name}! Added to Cashbook.`);
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="page-header">
        <div>
          <h1>
            Active Udhaar
            <InfoTip text="Shows ONLY customers with a pending balance due (above ₹0). Once a customer pays off their Udhaar, they automatically leave this list — your full history stays safe inside Udhaar & Ledger." />
          </h1>
          <p className="page-subtitle">Clean list of pending customer balances — no clutter from settled accounts.</p>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <span className="stat-label">Total Active Udhaar</span>
          <span className="stat-value" style={{ color: 'var(--rose)' }}>{formatINR(summary.total_udhaar)}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Customers Pending</span>
          <span className="stat-value">{summary.pending_customers}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Unpaid Invoices</span>
          <span className="stat-value">{summary.unpaid_invoices_count}</span>
        </div>
      </div>

      <section className="card">
        <div className="field" style={{ marginBottom: '0.85rem', maxInlineSize: 420 }}>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <Search size={16} style={{ position: 'absolute', insetInlineStart: 10, color: 'var(--text-muted)' }} />
            <input
              type="search"
              placeholder="Search name or phone..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ paddingInlineStart: 32, inlineSize: '100%' }}
            />
          </div>
        </div>

        <div tabIndex={0} role="region" aria-label="Active Udhaar balances" className="table-wrapper">
          <table className="erp-table responsive-stack">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Unpaid Invoice(s)</th>
                <th>Since</th>
                <th className="num">Pending Udhaar</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={5}>Loading active balances...</td></tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                    All clear! No pending Udhaar balances right now.
                  </td>
                </tr>
              ) : rows.map((c) => (
                <tr key={c.id}>
                  <th>
                    <div>{c.name}</div>
                    <div className="field-hint">{c.phone || 'No phone saved'}</div>
                  </th>
                  <td data-label="Invoices">
                    {c.unpaid_invoices?.length > 0 ? (
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        {c.unpaid_invoices.map((inv) => (
                          <button
                            key={inv.id}
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '0.18rem 0.45rem', fontSize: '0.76rem' }}
                            onClick={() => onPrintBill(inv.id)}
                          >
                            {inv.bill_no} · {formatINR(inv.balance_due, 0)}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span className="field-hint">Opening / Manual balance</span>
                    )}
                  </td>
                  <td data-label="Since">
                    {c.oldest_due_date ? formatDate(c.oldest_due_date) : '—'}
                  </td>
                  <td data-label="Pending Udhaar" className="num">
                    <strong style={{ color: 'var(--rose)', fontSize: '1.02rem' }}>{formatINR(c.udhaar_balance)}</strong>
                  </td>
                  <td data-label="Actions">
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => openPay(c)}>
                        <IndianRupee size={13} /> Receive
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onWhatsApp({
                          name: c.name,
                          phone: c.phone || '',
                          message: `Namaste ${c.name} ji, gentle reminder from ${settings?.shopName || 'our showroom'}: your pending balance is ${formatINR(c.udhaar_balance)}. Please let us know when convenient. Thank you!`,
                        })}
                      >
                        <MessageCircle size={14} style={{ color: '#15803d' }} /> Remind
                      </button>
                      <button type="button" className="btn btn-sm" onClick={() => onOpenLedger(c.id)}>
                        <BookOpen size={14} /> Ledger
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <dialog ref={payDialog} onCancel={(e) => { e.preventDefault(); payDialog.current?.close(); }}>
        <div className="dialog-header">
          <h1>Receive Udhaar — {activeCust?.name}</h1>
          <button type="button" className="btn btn-sm" onClick={() => payDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={submitPay}>
          <div className="dialog-body">
            <div className="field-hint" style={{ marginBottom: '0.75rem' }}>
              Current pending balance: <strong style={{ color: 'var(--rose)' }}>{formatINR(activeCust?.udhaar_balance || 0)}</strong>
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="au-amt">Amount Received (₹)</label>
                <input id="au-amt" type="number" step="0.01" required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="au-mode">Payment Mode</label>
                <select id="au-mode" value={payForm.payment_mode} onChange={(e) => setPayForm({ ...payForm, payment_mode: e.target.value })}>
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                  <option value="RTGS">RTGS / NEFT</option>
                  <option value="BANK">Bank Transfer</option>
                  <option value="CARD">Card</option>
                </select>
              </div>
              {payForm.payment_mode !== 'CASH' && bankAccounts.length > 0 && (
                <div className="field">
                  <label htmlFor="au-bk">Received Into Bank</label>
                  <select id="au-bk" value={payForm.bank_account_id} onChange={(e) => setPayForm({ ...payForm, bank_account_id: e.target.value })}>
                    <option value="">General / Unassigned Bank</option>
                    {bankAccounts.map((bk) => <option key={bk.id} value={bk.id}>{bk.bank_name}</option>)}
                  </select>
                </div>
              )}
              <div className="field">
                <label htmlFor="au-date">Date</label>
                <input id="au-date" type="date" value={payForm.tx_date} onChange={(e) => setPayForm({ ...payForm, tx_date: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="au-note">Note / Ref</label>
                <input id="au-note" value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} placeholder="Optional note" />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => payDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Record Payment</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
