import { useEffect, useRef, useState } from 'react';
import { CalendarClock, IndianRupee, MessageCircle, Plus, X } from 'lucide-react';
import { api, formatDate, formatINR, todayLocalDate } from '../utils/format.js';
import InfoTip from '../components/InfoTip.jsx';

export default function SchemesPage({ settings, onWhatsApp, notify }) {
  const [schemes, setSchemes] = useState([]);
  const newDialog = useRef(null);
  const instDialog = useRef(null);

  const [form, setForm] = useState({
    customer_name: '',
    customer_phone: '',
    plan_name: 'Swarna Labh 11+1',
    monthly_amount: '5000',
    total_months: '11',
    bonus_amount: '5000',
    start_date: todayLocalDate(),
  });

  const [activeScheme, setActiveScheme] = useState(null);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [instForm, setInstForm] = useState({ amount: '', payment_mode: 'UPI', bank_account_id: '', paid_date: todayLocalDate() });

  async function load() {
    const [sc, bk] = await Promise.all([api('/api/schemes'), api('/api/bank-accounts')]);
    setSchemes(sc);
    setBankAccounts(bk || []);
  }

  useEffect(() => {
    load();
  }, []);

  async function createScheme(e) {
    e.preventDefault();
    await api('/api/schemes', {
      method: 'POST',
      body: JSON.stringify({
        ...form,
        monthly_amount: Number(form.monthly_amount),
        total_months: Number(form.total_months),
        bonus_amount: Number(form.bonus_amount),
      }),
    });
    newDialog.current?.close();
    notify('Gold scheme plan created.');
    load();
  }

  function openInstallment(s) {
    setActiveScheme(s);
    setInstForm({ amount: String(s.monthly_amount), payment_mode: 'UPI', bank_account_id: bankAccounts[0]?.id ? String(bankAccounts[0].id) : '', paid_date: todayLocalDate() });
    instDialog.current?.showModal();
  }

  async function saveInstallment(e) {
    e.preventDefault();
    await api(`/api/schemes/${activeScheme.id}/installment`, {
      method: 'POST',
      body: JSON.stringify({ ...instForm, amount: Number(instForm.amount) }),
    });
    instDialog.current?.close();
    notify('Scheme installment recorded.');
    load();
  }

  async function redeemScheme(s) {
    await api(`/api/schemes/${s.id}/redeem`, { method: 'POST' });
    notify(`${s.scheme_no} marked as Redeemed.`);
    load();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="page-header">
        <div>
          <h1>
            Gold Schemes & Kitty Plans
            <InfoTip text="Manage monthly customer saving plans (like 11+1). Each installment updates the cashbook automatically; once redeemed, a scheme is locked against duplicate entries." />
          </h1>
          <p className="page-subtitle">Monthly gold saving plans, installment tracking, maturity bonuses, and redemptions.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => newDialog.current?.showModal()}>
          <Plus size={16} /> Enroll New Scheme
        </button>
      </div>

      <div className="stats-grid">
        {schemes.map((s) => {
          const pct = Math.min(100, Math.round((s.months_paid / Math.max(1, s.total_months)) * 100));
          return (
            <article key={s.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{s.scheme_no}</strong>
                <span className={`badge ${s.status === 'MATURED' || s.status === 'REDEEMED' ? 'badge-green' : 'badge-gold'}`}>
                  {s.status}
                </span>
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{s.customer_name}</div>
                <div className="field-hint">{s.plan_name} · {s.customer_phone || 'No phone'}</div>
              </div>
              <div style={{ fontSize: '0.88rem' }}>
                Monthly: <strong>{formatINR(s.monthly_amount)}</strong> · Bonus: <strong>{formatINR(s.bonus_amount)}</strong>
              </div>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: 4 }}>
                  <span>{s.months_paid} / {s.total_months} months</span>
                  <strong>{formatINR(s.total_deposited)} deposited</strong>
                </div>
                <div style={{ blockSize: 8, background: 'var(--bg-subtle)', borderRadius: 999, overflow: 'hidden' }}>
                  <div style={{ blockSize: '100%', inlineSize: `${pct}%`, background: 'var(--gold)' }} />
                </div>
              </div>
              <div className="field-hint">
                <CalendarClock size={13} style={{ verticalAlign: 'text-bottom' }} /> Matures: {formatDate(s.maturity_date)}
              </div>
              <div style={{ display: 'flex', gap: '0.4rem', marginTop: 'auto', paddingTop: 4 }}>
                {s.status === 'ACTIVE' && (
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => openInstallment(s)}>
                    <IndianRupee size={14} /> Pay Installment
                  </button>
                )}
                {s.status !== 'REDEEMED' && (
                  <button type="button" className="btn btn-sm" onClick={() => redeemScheme(s)}>
                    Mark Redeemed
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onWhatsApp({
                    name: s.customer_name,
                    phone: s.customer_phone || '',
                    message: `Namaste ${s.customer_name} ji! Update for your ${s.plan_name} (${s.scheme_no}) at ${settings?.shopName || 'our showroom'}: ${s.months_paid}/${s.total_months} installments (${formatINR(s.total_deposited)}) deposited. Next installment: ${formatINR(s.monthly_amount)}. Thank you!`,
                  })}
                >
                  <MessageCircle size={14} style={{ color: '#15803d' }} /> WhatsApp
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <dialog ref={newDialog} aria-labelledby="sch-title">
        <div className="dialog-header">
          <h1 id="sch-title">New Gold Scheme / Kitty Plan</h1>
          <button type="button" className="btn btn-sm" onClick={() => newDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={createScheme}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="sc-name">Customer Name *</label>
                <input id="sc-name" required autofocus value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="sc-phone">Phone</label>
                <input id="sc-phone" value={form.customer_phone} onChange={(e) => setForm({ ...form, customer_phone: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="sc-plan">Plan Name</label>
                <input id="sc-plan" value={form.plan_name} onChange={(e) => setForm({ ...form, plan_name: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="sc-amt">Monthly Installment (₹) *</label>
                <input id="sc-amt" type="number" step="100" required value={form.monthly_amount} onChange={(e) => setForm({ ...form, monthly_amount: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="sc-months">Duration (Months)</label>
                <input id="sc-months" type="number" min="1" value={form.total_months} onChange={(e) => setForm({ ...form, total_months: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="sc-bonus">Showroom Bonus (₹)</label>
                <input id="sc-bonus" type="number" step="100" value={form.bonus_amount} onChange={(e) => setForm({ ...form, bonus_amount: e.target.value })} />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => newDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Create Scheme</button>
          </div>
        </form>
      </dialog>

      <dialog ref={instDialog} aria-labelledby="inst-title">
        <div className="dialog-header">
          <h1 id="inst-title">Record Installment — {activeScheme?.scheme_no}</h1>
          <button type="button" className="btn btn-sm" onClick={() => instDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={saveInstallment}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="in-amt">Amount (₹) *</label>
                <input id="in-amt" type="number" step="1" required autofocus value={instForm.amount} onChange={(e) => setInstForm({ ...instForm, amount: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="in-mode">Payment Mode</label>
                <select id="in-mode" value={instForm.payment_mode} onChange={(e) => setInstForm({ ...instForm, payment_mode: e.target.value })}>
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                  <option value="CARD">Card</option>
                  <option value="BANK">Bank Transfer</option>
                </select>
              </div>
              {instForm.payment_mode !== 'CASH' && bankAccounts.length > 0 && (
                <div className="field">
                  <label htmlFor="in-bk">Received Into Bank</label>
                  <select id="in-bk" value={instForm.bank_account_id} onChange={(e) => setInstForm({ ...instForm, bank_account_id: e.target.value })}>
                    <option value="">General / Unassigned Bank</option>
                    {bankAccounts.map((bk) => <option key={bk.id} value={bk.id}>{bk.bank_name}</option>)}
                  </select>
                </div>
              )}
              <div className="field">
                <label htmlFor="in-date">Paid Date</label>
                <input id="in-date" type="date" value={instForm.paid_date} onChange={(e) => setInstForm({ ...instForm, paid_date: e.target.value })} />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => instDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Installment</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
