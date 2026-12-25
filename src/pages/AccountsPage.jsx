import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Landmark, Plus, Settings2, Trash2, UserPlus, X } from 'lucide-react';
import { api, formatDate, formatINR, formatWeight, todayLocalDate } from '../utils/format.js';
import InfoTip from '../components/InfoTip.jsx';

export default function AccountsPage({ notify }) {
  const [data, setData] = useState(null);
  const [authError, setAuthError] = useState('');
  const [tab, setTab] = useState('CASH_BANK'); // CASH_BANK | METAL | BANKS
  const [cbFilter, setCbFilter] = useState('ALL');
  const [metalFilter, setMetalFilter] = useState('ALL');

  const openingDlg = useRef(null);
  const cbDlg = useRef(null);
  const trfDlg = useRef(null);
  const metalDlg = useRef(null);
  const bankDlg = useRef(null);
  const addSupDlg = useRef(null);
  const accDlg = useRef(null);

  const [accForm, setAccForm] = useState({
    id: null,
    name: '',
    account_group: 'EXPENSE',
    opening_balance: '0',
    notes: '',
  });

  const [openForm, setOpenForm] = useState({
    opening_cash: '0',
    opening_bank: '0',
    opening_gold_fine: '0',
    opening_gold_995: '0',
    opening_silver_fine: '0',
    opening_balance_date: todayLocalDate(),
  });

  const [bankForm, setBankForm] = useState({
    id: null,
    bank_name: '',
    account_no_last4: '',
    ifsc: '',
    opening_balance: '0',
    is_default: false,
  });

  const [cbForm, setCbForm] = useState({
    entry_type: 'INCOME',
    payment_mode: 'CASH',
    bank_account_id: '',
    account_id: '',
    category: 'Capital / Deposit',
    amount: '',
    entry_date: todayLocalDate(),
    notes: '',
  });

  const [trfForm, setTrfForm] = useState({
    direction: 'CASH_TO_BANK',
    from_bank_id: '',
    to_bank_id: '',
    amount: '',
    entry_date: todayLocalDate(),
    notes: '',
  });

  const [metalForm, setMetalForm] = useState({
    metal_code: 'GOLD_995',
    entry_type: 'IN',
    gross_weight: '',
    rate_per_10g: '',
    record_payment: true,
    payment_mode: 'CASH',
    bank_account_id: '',
    cash_amount: '',
    supplier_id: '',
    book_type: 'INTERNAL',
    category: 'Bullion Purchase',
    entry_date: todayLocalDate(),
    notes: '',
  });

  const [supForm, setSupForm] = useState({ name: '', phone: '', city: '' });

  async function load() {
    try {
      const res = await api('/api/accounts/summary');
      setAuthError('');
      setData(res);
      const firstBankId = res.bankAccounts?.[0]?.id ? String(res.bankAccounts[0].id) : '';
      setCbForm((prev) => ({ ...prev, bank_account_id: prev.bank_account_id || firstBankId }));
      setTrfForm((prev) => ({
        ...prev,
        from_bank_id: prev.from_bank_id || firstBankId,
        to_bank_id: prev.to_bank_id || (res.bankAccounts?.[1]?.id ? String(res.bankAccounts[1].id) : firstBankId),
      }));
      setMetalForm((prev) => ({ ...prev, bank_account_id: prev.bank_account_id || firstBankId }));
    } catch (err) {
      setAuthError(err.message || 'Owner PIN required to view Cash, Bank & Metal balances.');
    }
  }

  useEffect(() => {
    load();
  }, []);

  function openOpeningModal() {
    setOpenForm({
      opening_cash: String(data?.cash?.opening ?? 0),
      opening_bank: String(data?.bank?.opening ?? 0),
      opening_gold_fine: String(data?.gold999?.opening ?? 0),
      opening_gold_995: String(data?.gold995?.opening ?? 0),
      opening_silver_fine: String(data?.silver?.opening ?? 0),
      opening_balance_date: data?.openingDate || todayLocalDate(),
    });
    openingDlg.current?.showModal();
  }

  async function saveOpening(e) {
    e.preventDefault();
    await api('/api/accounts/opening', {
      method: 'PUT',
      body: JSON.stringify({
        opening_cash: Number(openForm.opening_cash || 0),
        opening_bank: Number(openForm.opening_bank || 0),
        opening_gold_fine: Number(openForm.opening_gold_fine || 0),
        opening_gold_995: Number(openForm.opening_gold_995 || 0),
        opening_silver_fine: Number(openForm.opening_silver_fine || 0),
        opening_balance_date: openForm.opening_balance_date,
      }),
    });
    openingDlg.current?.close();
    notify('Opening balances saved!');
    load();
  }

  function openAddBank(bk = null) {
    if (bk) {
      setBankForm({
        id: bk.id,
        bank_name: bk.bank_name,
        account_no_last4: bk.account_no_last4 || '',
        ifsc: bk.ifsc || '',
        opening_balance: String(bk.opening_balance || 0),
        is_default: Boolean(bk.is_default),
      });
    } else {
      setBankForm({ id: null, bank_name: '', account_no_last4: '', ifsc: '', opening_balance: '0', is_default: false });
    }
    bankDlg.current?.showModal();
  }

  async function saveBank(e) {
    e.preventDefault();
    const method = bankForm.id ? 'PUT' : 'POST';
    const url = bankForm.id ? `/api/bank-accounts/${bankForm.id}` : '/api/bank-accounts';
    await api(url, {
      method,
      body: JSON.stringify({
        ...bankForm,
        opening_balance: Number(bankForm.opening_balance || 0),
      }),
    });
    bankDlg.current?.close();
    notify(bankForm.id ? 'Bank account updated!' : 'Bank account added!');
    load();
  }

  async function deleteBank(id) {
    if (!window.confirm('Delete this bank account? (Its past transactions will stay in Bank / Unassigned.)')) return;
    await api(`/api/bank-accounts/${id}`, { method: 'DELETE' });
    load();
  }

  async function saveCashBank(e) {
    e.preventDefault();
    await api('/api/cashbook', {
      method: 'POST',
      body: JSON.stringify({
        ...cbForm,
        amount: Number(cbForm.amount || 0),
        bank_account_id: cbForm.payment_mode !== 'CASH' && cbForm.bank_account_id ? Number(cbForm.bank_account_id) : null,
        account_id: cbForm.account_id ? Number(cbForm.account_id) : null,
      }),
    });
    cbDlg.current?.close();
    setCbForm((prev) => ({ ...prev, amount: '', notes: '' }));
    notify('Cash / Bank entry saved!');
    load();
  }

  function openAddAccount(acc = null) {
    if (acc) {
      setAccForm({
        id: acc.id,
        name: acc.name,
        account_group: acc.account_group,
        opening_balance: String(acc.opening_balance || 0),
        notes: acc.notes || '',
      });
    } else {
      setAccForm({ id: null, name: '', account_group: 'EXPENSE', opening_balance: '0', notes: '' });
    }
    accDlg.current?.showModal();
  }

  async function saveAccount(e) {
    e.preventDefault();
    try {
      const method = accForm.id ? 'PUT' : 'POST';
      const url = accForm.id ? `/api/accounts/ledgers/${accForm.id}` : '/api/accounts/ledgers';
      await api(url, {
        method,
        body: JSON.stringify({ ...accForm, opening_balance: Number(accForm.opening_balance || 0) }),
      });
      accDlg.current?.close();
      notify(accForm.id ? 'Account updated!' : 'Account created!');
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  async function deleteAccount(id) {
    if (!window.confirm('Delete this Account / Ledger? Past cashbook entries stay intact.')) return;
    await api(`/api/accounts/ledgers/${id}`, { method: 'DELETE' });
    load();
  }

  async function saveTransfer(e) {
    e.preventDefault();
    await api('/api/accounts/transfer', {
      method: 'POST',
      body: JSON.stringify({
        ...trfForm,
        amount: Number(trfForm.amount || 0),
        from_bank_id: trfForm.from_bank_id ? Number(trfForm.from_bank_id) : null,
        to_bank_id: trfForm.to_bank_id ? Number(trfForm.to_bank_id) : null,
      }),
    });
    trfDlg.current?.close();
    setTrfForm((prev) => ({ ...prev, amount: '', notes: '' }));
    notify('Transfer recorded!');
    load();
  }

  function openMetalModal() {
    const r995 = data?.rates?.find((r) => r.metal_code === 'GOLD_995')?.rate_per_10g || '';
    setMetalForm((prev) => ({
      ...prev,
      metal_code: 'GOLD_995',
      entry_type: 'IN',
      gross_weight: '',
      rate_per_10g: String(r995 || ''),
      cash_amount: '',
      notes: '',
    }));
    metalDlg.current?.showModal();
  }

  function handleMetalWtOrRate(nextWt, nextRate, nextCode = metalForm.metal_code) {
    const w = Number(nextWt) || 0;
    const r = Number(nextRate) || 0;
    const autoAmt = w > 0 && r > 0 ? Math.round((w * r) / 10) : '';
    setMetalForm((prev) => ({
      ...prev,
      metal_code: nextCode,
      gross_weight: nextWt,
      rate_per_10g: nextRate,
      cash_amount: autoAmt !== '' ? String(autoAmt) : prev.cash_amount,
    }));
  }

  async function saveMetal(e) {
    e.preventDefault();
    const w = Number(metalForm.gross_weight || 0);
    if (w <= 0) {
      notify('Enter weight greater than 0.');
      return;
    }
    await api('/api/metal-ledger', {
      method: 'POST',
      body: JSON.stringify({
        ...metalForm,
        gross_weight: w,
        supplier_id: metalForm.supplier_id ? Number(metalForm.supplier_id) : null,
        bank_account_id: metalForm.record_payment && !['CASH', 'CREDIT'].includes(metalForm.payment_mode) && metalForm.bank_account_id
          ? Number(metalForm.bank_account_id)
          : null,
        cash_amount: metalForm.record_payment ? Number(metalForm.cash_amount || 0) : 0,
      }),
    });
    metalDlg.current?.close();
    notify(
      metalForm.record_payment
        ? 'Metal Vault & Cash/Bank updated together!'
        : 'Metal Vault updated!'
    );
    load();
  }

  async function quickAddSupplier(e) {
    e.preventDefault();
    const created = await api('/api/suppliers', { method: 'POST', body: JSON.stringify(supForm) });
    setSupForm({ name: '', phone: '', city: '' });
    addSupDlg.current?.close();
    await load();
    setMetalForm((prev) => ({ ...prev, supplier_id: String(created.id) }));
    notify(`Supplier "${created.name}" added & selected!`);
  }

  async function deleteCashEntry(id) {
    if (!window.confirm('Delete this cash/bank entry?')) return;
    await api(`/api/cashbook/${id}`, { method: 'DELETE' });
    load();
  }

  async function deleteMetalEntry(id) {
    if (!window.confirm('Delete this metal entry? (Any linked bullion cash/bank entry will also be removed.)')) return;
    await api(`/api/metal-ledger/${id}`, { method: 'DELETE' });
    load();
  }

  if (authError) {
    return (
      <section className="card">
        <h2 className="card-title">Owner Access Required</h2>
        <p className="field-hint">{authError}</p>
      </section>
    );
  }

  const cash = data?.cash || { opening: 0, totalIn: 0, totalOut: 0, closing: 0 };
  const bank = data?.bank || { opening: 0, totalIn: 0, totalOut: 0, closing: 0, unassignedClosing: 0 };
  const g999 = data?.gold999 || { opening: 0, totalIn: 0, totalOut: 0, closing: 0 };
  const g995 = data?.gold995 || { opening: 0, totalIn: 0, totalOut: 0, closing: 0 };
  const goldEq = data?.gold || { closing: 0 };
  const silver = data?.silver || { opening: 0, totalIn: 0, totalOut: 0, closing: 0 };
  const banks = data?.banks || [];
  const suppliers = data?.suppliers || [];
  const tallyAccounts = data?.tallyAccounts || [];

  const filteredCb = (data?.cashbook || []).filter((r) => {
    const isCash = String(r.payment_mode || '').toUpperCase() === 'CASH';
    if (cbFilter === 'CASH') return isCash;
    if (cbFilter === 'BANK') return !isCash;
    if (cbFilter.startsWith('BANK:')) return String(r.bank_account_id || '') === cbFilter.slice(5);
    return true;
  });

  const filteredMetal = (data?.metalLedger || []).filter((r) => {
    if (metalFilter === 'GOLD_999') return r.metal_code === 'GOLD_999';
    if (metalFilter === 'GOLD_995') return r.metal_code === 'GOLD_995';
    if (metalFilter === 'SILVER_999') return r.metal_group === 'SILVER';
    return true;
  });

  const metalFinePreview = metalForm.metal_code === 'GOLD_995'
    ? (Number(metalForm.gross_weight) || 0) * 0.995
    : (Number(metalForm.gross_weight) || 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="page-header">
        <div>
          <h1>
            Cash, Bank & Metal Vault
            <InfoTip text="Manage multiple bank accounts, Fine Gold (999), Gold Bullion (995), and Fine Silver (999). Buying or selling bullion here updates both your Metal Vault and Cash/Bank account together in one click." />
          </h1>
          <p className="page-subtitle">
            Connected Cash, Multiple Banks & Bullion (999 / 995 / Silver){data?.openingDate ? ` · Opening date: ${formatDate(data.openingDate)}` : ''}.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={openOpeningModal}>
            <Settings2 size={15} /> Opening Balances
          </button>
          <button type="button" className="btn" onClick={() => openAddBank(null)}>
            <Landmark size={15} /> Add Bank
          </button>
          <button type="button" className="btn" onClick={() => trfDlg.current?.showModal()}>
            <ArrowLeftRight size={15} /> Transfer
          </button>
          <button type="button" className="btn" onClick={() => cbDlg.current?.showModal()}>
            <Plus size={15} /> Cash / Bank Entry
          </button>
          <button type="button" className="btn btn-primary" onClick={openMetalModal}>
            <Plus size={15} /> Bullion / Metal In-Out
          </button>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <span className="stat-label">Cash in Drawer</span>
          <span className="stat-value" style={{ color: cash.closing >= 0 ? 'var(--emerald)' : 'var(--rose)' }}>{formatINR(cash.closing)}</span>
          <span className="stat-meta">Open {formatINR(cash.opening, 0)} · +{formatINR(cash.totalIn, 0)} · -{formatINR(cash.totalOut, 0)}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Total Bank / UPI / RTGS</span>
          <span className="stat-value" style={{ color: bank.closing >= 0 ? 'var(--emerald)' : 'var(--rose)' }}>{formatINR(bank.closing)}</span>
          <span className="stat-meta">{banks.length} bank account{banks.length === 1 ? '' : 's'} · +{formatINR(bank.totalIn, 0)} · -{formatINR(bank.totalOut, 0)}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Gold Vault (999 + 995)</span>
          <span className="stat-value" style={{ color: 'var(--gold-strong)' }}>{formatWeight(goldEq.closing)} <span style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-muted)' }}>fine eq.</span></span>
          <span className="stat-meta">999: {g999.closing.toFixed(3)}g · 995: {g995.closing.toFixed(3)}g</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Fine Silver (999)</span>
          <span className="stat-value">{formatWeight(silver.closing)}</span>
          <span className="stat-meta">Open {silver.opening.toFixed(3)}g · +{silver.totalIn.toFixed(3)}g · -{silver.totalOut.toFixed(3)}g</span>
        </div>
      </div>

      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'CASH_BANK'} className="tab-btn" onClick={() => setTab('CASH_BANK')}>
          Cash & Bank Ledger ({filteredCb.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'METAL'} className="tab-btn" onClick={() => setTab('METAL')}>
          Metal Vault ({filteredMetal.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'BANKS'} className="tab-btn" onClick={() => setTab('BANKS')}>
          Bank Accounts ({banks.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'ACCOUNTS'} className="tab-btn" onClick={() => setTab('ACCOUNTS')}>
          Accounts / Ledgers ({tallyAccounts.length})
        </button>
      </div>

      {tab === 'ACCOUNTS' && (
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              Accounts / Ledgers (Tally-style)
              <InfoTip text="Create any custom account like Shop Rent, Staff Salary, Electricity, Gold Loan, Owner Capital, Drawings, or Misc Income. Selecting an account in Cash / Bank Entry tracks its live balance automatically." />
            </h2>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => openAddAccount(null)}>
              <Plus size={14} /> Add Account
            </button>
          </div>
          <div className="table-wrapper">
            <table className="erp-table responsive-stack">
              <thead>
                <tr>
                  <th>Account Name</th>
                  <th>Group</th>
                  <th className="num">Opening</th>
                  <th className="num">In (+)</th>
                  <th className="num">Out (-)</th>
                  <th className="num">Balance</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {tallyAccounts.length === 0 ? (
                  <tr><td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No accounts yet. Click "+ Add Account".</td></tr>
                ) : tallyAccounts.map((a) => (
                  <tr key={a.id}>
                    <th>
                      {a.name}
                      {a.notes && <div className="field-hint">{a.notes}</div>}
                    </th>
                    <td><span className="badge badge-indigo">{a.account_group}</span></td>
                    <td className="num">{formatINR(a.opening)}</td>
                    <td className="num" style={{ color: 'var(--emerald)' }}>+{formatINR(a.totalIn)}</td>
                    <td className="num" style={{ color: 'var(--rose)' }}>-{formatINR(a.totalOut)}</td>
                    <td className="num"><strong>{formatINR(a.closing)}</strong></td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" className="btn btn-sm" onClick={() => openAddAccount(a)}>Edit</button>
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteAccount(a.id)}><Trash2 size={13} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'BANKS' && (
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Your Bank Accounts</h2>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => openAddBank(null)}>
              <Plus size={14} /> Add Bank Account
            </button>
          </div>
          <div className="table-wrapper">
            <table className="erp-table responsive-stack">
              <thead>
                <tr>
                  <th>Bank Account</th>
                  <th>IFSC / Last 4</th>
                  <th className="num">Opening</th>
                  <th className="num">In (+)</th>
                  <th className="num">Out (-)</th>
                  <th className="num">Closing</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {banks.length === 0 ? (
                  <tr><td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No bank accounts added yet. Click "+ Add Bank Account" (e.g., HDFC Current, SBI Savings).</td></tr>
                ) : banks.map((bk) => (
                  <tr key={bk.id}>
                    <th>
                      {bk.bank_name}
                      {bk.is_default ? <span className="badge badge-gold" style={{ marginInlineStart: 6 }}>Default</span> : null}
                    </th>
                    <td>{bk.ifsc || '—'} {bk.account_no_last4 ? `· ••${bk.account_no_last4}` : ''}</td>
                    <td className="num">{formatINR(bk.opening)}</td>
                    <td className="num" style={{ color: 'var(--emerald)' }}>+{formatINR(bk.totalIn)}</td>
                    <td className="num" style={{ color: 'var(--rose)' }}>-{formatINR(bk.totalOut)}</td>
                    <td className="num"><strong>{formatINR(bk.closing)}</strong></td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" className="btn btn-sm" onClick={() => openAddBank(bk)}>Edit</button>
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteBank(bk.id)}><Trash2 size={13} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
                {Math.abs(bank.unassignedClosing) > 0.01 && (
                  <tr>
                    <th><em>Unassigned Bank / UPI / RTGS</em></th>
                    <td>Older / unlinked</td>
                    <td className="num">—</td>
                    <td className="num">—</td>
                    <td className="num">—</td>
                    <td className="num"><strong>{formatINR(bank.unassignedClosing)}</strong></td>
                    <td>—</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'CASH_BANK' && (
        <section className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: 8 }}>
            <strong style={{ fontSize: '0.92rem' }}>Cash & Bank Transactions</strong>
            <select value={cbFilter} onChange={(e) => setCbFilter(e.target.value)} aria-label="Filter cash or bank">
              <option value="ALL">All Accounts (Cash + Banks)</option>
              <option value="CASH">Cash in Drawer Only</option>
              <option value="BANK">All Banks / UPI / RTGS / Card</option>
              {banks.map((bk) => (
                <option key={bk.id} value={`BANK:${bk.id}`}>Bank: {bk.bank_name}</option>
              ))}
            </select>
          </div>
          <div tabIndex={0} role="region" aria-label="Cash and bank ledger" className="table-wrapper">
            <table className="erp-table responsive-stack">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Account / Mode</th>
                  <th>Category</th>
                  <th>Notes / Ref</th>
                  <th className="num">Amount (₹)</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredCb.length === 0 ? (
                  <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No transactions yet.</td></tr>
                ) : filteredCb.map((r) => (
                  <tr key={r.id}>
                    <td>{formatDate(r.entry_date)}</td>
                    <td>
                      <span className="badge badge-indigo">{r.payment_mode}</span>
                      {r.bank_name && <div className="field-hint">{r.bank_name}</div>}
                    </td>
                    <td>{r.category}</td>
                    <td>{r.notes || r.reference_no || '—'}</td>
                    <td className="num">
                      <strong style={{ color: r.entry_type === 'INCOME' ? 'var(--emerald)' : 'var(--rose)' }}>
                        {r.entry_type === 'INCOME' ? '+' : '-'}{formatINR(r.amount)}
                      </strong>
                    </td>
                    <td>
                      <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteCashEntry(r.id)} title="Delete entry">
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'METAL' && (
        <section className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: 8 }}>
            <strong style={{ fontSize: '0.92rem' }}>Bullion & Fine Metal Movements (999 / 995 / Silver 999)</strong>
            <select value={metalFilter} onChange={(e) => setMetalFilter(e.target.value)} aria-label="Filter metal">
              <option value="ALL">All Metals</option>
              <option value="GOLD_999">Gold Fine (999)</option>
              <option value="GOLD_995">Gold Bullion (995)</option>
              <option value="SILVER_999">Silver Fine (999)</option>
            </select>
          </div>
          <div tabIndex={0} role="region" aria-label="Metal ledger" className="table-wrapper">
            <table className="erp-table responsive-stack">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Metal</th>
                  <th>Category / Book</th>
                  <th>Notes / Payment</th>
                  <th className="num">Weight (g)</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredMetal.length === 0 ? (
                  <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No bullion movements yet. Click "Bullion / Metal In-Out" to record a purchase or issue.</td></tr>
                ) : filteredMetal.map((r) => (
                  <tr key={r.id}>
                    <td>{formatDate(r.entry_date)}</td>
                    <td>
                      <span className={`badge ${r.metal_group === 'SILVER' ? 'badge-silver' : 'badge-gold'}`}>
                        {r.metal_code === 'GOLD_995' ? 'Gold 995' : r.metal_group === 'SILVER' ? 'Silver 999' : 'Gold 999'}
                      </span>
                    </td>
                    <td>
                      {r.category}
                      <div className="field-hint">{r.book_type === 'GST' ? 'GST Purchase' : 'Internal / Non-GST'}</div>
                    </td>
                    <td>
                      <div>{r.notes || r.reference_no || '—'}</div>
                      {Number(r.cash_amount) > 0 && (
                        <div className="field-hint">
                          {r.payment_mode}{r.bank_name ? ` (${r.bank_name})` : ''}: <strong>{formatINR(r.cash_amount)}</strong>
                        </div>
                      )}
                    </td>
                    <td className="num">
                      <strong style={{ color: r.entry_type === 'IN' ? 'var(--emerald)' : 'var(--rose)' }}>
                        {r.entry_type === 'IN' ? '+' : '-'}{(Number(r.gross_weight) || Number(r.weight_fine)).toFixed(3)} g
                      </strong>
                      {r.metal_code === 'GOLD_995' && (
                        <div className="field-hint">Fine eq: {Number(r.weight_fine).toFixed(3)} g</div>
                      )}
                    </td>
                    <td>
                      <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteMetalEntry(r.id)} title="Delete entry">
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Opening Balances */}
      <dialog ref={openingDlg} onCancel={(e) => { e.preventDefault(); openingDlg.current?.close(); }}>
        <div className="dialog-header">
          <h1>Set Opening Balances</h1>
          <button type="button" className="btn btn-sm" onClick={() => openingDlg.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={saveOpening}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="op-cash">Opening Cash in Drawer (₹)</label>
                <input id="op-cash" type="number" step="0.01" value={openForm.opening_cash} onChange={(e) => setOpenForm({ ...openForm, opening_cash: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="op-bank">Unassigned Opening Bank (₹)</label>
                <input id="op-bank" type="number" step="0.01" value={openForm.opening_bank} onChange={(e) => setOpenForm({ ...openForm, opening_bank: e.target.value })} />
                <span className="field-hint">Best: set per-bank opening inside Bank Accounts tab.</span>
              </div>
              <div className="field">
                <label htmlFor="op-gold">Opening Gold Fine 999 (g)</label>
                <input id="op-gold" type="number" step="0.001" value={openForm.opening_gold_fine} onChange={(e) => setOpenForm({ ...openForm, opening_gold_fine: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="op-995">Opening Gold Bullion 995 (g)</label>
                <input id="op-995" type="number" step="0.001" value={openForm.opening_gold_995} onChange={(e) => setOpenForm({ ...openForm, opening_gold_995: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="op-silver">Opening Silver Fine 999 (g)</label>
                <input id="op-silver" type="number" step="0.001" value={openForm.opening_silver_fine} onChange={(e) => setOpenForm({ ...openForm, opening_silver_fine: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="op-date">As of Date</label>
                <input id="op-date" type="date" value={openForm.opening_balance_date} onChange={(e) => setOpenForm({ ...openForm, opening_balance_date: e.target.value })} />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => openingDlg.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Opening Balances</button>
          </div>
        </form>
      </dialog>

      {/* Add / Edit Bank Account */}
      <dialog ref={bankDlg} onCancel={(e) => { e.preventDefault(); bankDlg.current?.close(); }}>
        <div className="dialog-header">
          <h1>{bankForm.id ? 'Edit Bank Account' : 'Add Bank Account'}</h1>
          <button type="button" className="btn btn-sm" onClick={() => bankDlg.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={saveBank}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="bk-name">Bank Name *</label>
                <input id="bk-name" required autoFocus placeholder="e.g. HDFC Current" value={bankForm.bank_name} onChange={(e) => setBankForm({ ...bankForm, bank_name: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="bk-last4">Last 4 Digits</label>
                <input id="bk-last4" placeholder="e.g. 4821" value={bankForm.account_no_last4} onChange={(e) => setBankForm({ ...bankForm, account_no_last4: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="bk-ifsc">IFSC (Optional)</label>
                <input id="bk-ifsc" placeholder="e.g. HDFC0001234" value={bankForm.ifsc} onChange={(e) => setBankForm({ ...bankForm, ifsc: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="bk-open">Opening Balance (₹)</label>
                <input id="bk-open" type="number" step="0.01" value={bankForm.opening_balance} onChange={(e) => setBankForm({ ...bankForm, opening_balance: e.target.value })} />
              </div>
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: '0.75rem', fontSize: '0.88rem' }}>
              <input type="checkbox" checked={bankForm.is_default} onChange={(e) => setBankForm({ ...bankForm, is_default: e.target.checked })} />
              Set as default bank account
            </label>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => bankDlg.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Bank</button>
          </div>
        </form>
      </dialog>

      {/* Cash / Bank Entry */}
      <dialog ref={cbDlg} onCancel={(e) => { e.preventDefault(); cbDlg.current?.close(); }}>
        <div className="dialog-header">
          <h1>Add / Subtract Cash or Bank</h1>
          <button type="button" className="btn btn-sm" onClick={() => cbDlg.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={saveCashBank}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="cb-type">Type</label>
                <select id="cb-type" value={cbForm.entry_type} onChange={(e) => setCbForm({ ...cbForm, entry_type: e.target.value })}>
                  <option value="INCOME">+ Add (Money In / Income)</option>
                  <option value="EXPENSE">- Subtract (Money Out / Expense)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="cb-mode">Mode</label>
                <select id="cb-mode" value={cbForm.payment_mode} onChange={(e) => setCbForm({ ...cbForm, payment_mode: e.target.value })}>
                  <option value="CASH">Cash (Drawer)</option>
                  <option value="BANK">Bank Transfer</option>
                  <option value="RTGS">RTGS / NEFT</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Card</option>
                </select>
              </div>
              {cbForm.payment_mode !== 'CASH' && banks.length > 0 && (
                <div className="field">
                  <label htmlFor="cb-bank">Bank Account</label>
                  <select id="cb-bank" value={cbForm.bank_account_id} onChange={(e) => setCbForm({ ...cbForm, bank_account_id: e.target.value })}>
                    <option value="">Unassigned / General Bank</option>
                    {banks.map((bk) => <option key={bk.id} value={bk.id}>{bk.bank_name}</option>)}
                  </select>
                </div>
              )}
              <div className="field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <label htmlFor="cb-acc">Account / Ledger (Tally)</label>
                  <button type="button" className="btn btn-sm" style={{ padding: '0.12rem 0.45rem', fontSize: '0.74rem' }} onClick={() => openAddAccount(null)}>
                    <Plus size={12} /> Add
                  </button>
                </div>
                <select
                  id="cb-acc"
                  value={cbForm.account_id}
                  onChange={(e) => {
                    const id = e.target.value;
                    const found = tallyAccounts.find((x) => String(x.id) === String(id));
                    setCbForm((prev) => ({
                      ...prev,
                      account_id: id,
                      category: found ? found.name : prev.category,
                      entry_type: found?.account_group === 'EXPENSE' ? 'EXPENSE' : found?.account_group === 'INCOME' ? 'INCOME' : prev.entry_type,
                    }));
                  }}
                >
                  <option value="">Custom / Manual Category</option>
                  {tallyAccounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.account_group})</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="cb-cat">Category</label>
                <input id="cb-cat" required value={cbForm.category} onChange={(e) => setCbForm({ ...cbForm, category: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="cb-amt">Amount (₹) *</label>
                <input id="cb-amt" type="number" step="0.01" required value={cbForm.amount} onChange={(e) => setCbForm({ ...cbForm, amount: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="cb-date">Date</label>
                <input id="cb-date" type="date" value={cbForm.entry_date} onChange={(e) => setCbForm({ ...cbForm, entry_date: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="cb-note">Notes / Ref</label>
                <input id="cb-note" value={cbForm.notes} onChange={(e) => setCbForm({ ...cbForm, notes: e.target.value })} />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => cbDlg.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Entry</button>
          </div>
        </form>
      </dialog>

      {/* Transfer Cash <-> Bank or Bank <-> Bank */}
      <dialog ref={trfDlg} onCancel={(e) => { e.preventDefault(); trfDlg.current?.close(); }}>
        <div className="dialog-header">
          <h1>Transfer Funds (Cash ↔ Bank / Bank ↔ Bank)</h1>
          <button type="button" className="btn btn-sm" onClick={() => trfDlg.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={saveTransfer}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="trf-dir">Direction</label>
                <select id="trf-dir" value={trfForm.direction} onChange={(e) => setTrfForm({ ...trfForm, direction: e.target.value })}>
                  <option value="CASH_TO_BANK">Deposit: Cash → Bank</option>
                  <option value="BANK_TO_CASH">Withdraw: Bank → Cash</option>
                  <option value="BANK_TO_BANK">Bank → Another Bank</option>
                </select>
              </div>
              {(trfForm.direction === 'BANK_TO_CASH' || trfForm.direction === 'BANK_TO_BANK') && (
                <div className="field">
                  <label htmlFor="trf-from">From Bank</label>
                  <select id="trf-from" value={trfForm.from_bank_id} onChange={(e) => setTrfForm({ ...trfForm, from_bank_id: e.target.value })}>
                    <option value="">General Bank</option>
                    {banks.map((bk) => <option key={bk.id} value={bk.id}>{bk.bank_name}</option>)}
                  </select>
                </div>
              )}
              {(trfForm.direction === 'CASH_TO_BANK' || trfForm.direction === 'BANK_TO_BANK') && (
                <div className="field">
                  <label htmlFor="trf-to">To Bank</label>
                  <select id="trf-to" value={trfForm.to_bank_id} onChange={(e) => setTrfForm({ ...trfForm, to_bank_id: e.target.value })}>
                    <option value="">General Bank</option>
                    {banks.map((bk) => <option key={bk.id} value={bk.id}>{bk.bank_name}</option>)}
                  </select>
                </div>
              )}
              <div className="field">
                <label htmlFor="trf-amt">Amount (₹) *</label>
                <input id="trf-amt" type="number" step="0.01" required value={trfForm.amount} onChange={(e) => setTrfForm({ ...trfForm, amount: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="trf-date">Date</label>
                <input id="trf-date" type="date" value={trfForm.entry_date} onChange={(e) => setTrfForm({ ...trfForm, entry_date: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="trf-note">Note / Slip No.</label>
                <input id="trf-note" value={trfForm.notes} onChange={(e) => setTrfForm({ ...trfForm, notes: e.target.value })} />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => trfDlg.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Record Transfer</button>
          </div>
        </form>
      </dialog>

      {/* Connected Bullion / Metal In-Out Dialog */}
      <dialog ref={metalDlg} style={{ maxInlineSize: 760, inlineSize: '96vw' }} onCancel={(e) => { e.preventDefault(); metalDlg.current?.close(); }}>
        <div className="dialog-header">
          <h1>Bullion / Fine Metal In-Out (Connected to Cash & Bank)</h1>
          <button type="button" className="btn btn-sm" onClick={() => metalDlg.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={saveMetal}>
          <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="ml-m">Metal Purity</label>
                <select
                  id="ml-m"
                  value={metalForm.metal_code}
                  onChange={(e) => {
                    const code = e.target.value;
                    const rateKey = code === 'GOLD_999' ? 'GOLD_24K' : code;
                    const r = data?.rates?.find((x) => x.metal_code === rateKey)?.rate_per_10g || '';
                    handleMetalWtOrRate(metalForm.gross_weight, String(r || metalForm.rate_per_10g), code);
                  }}
                >
                  <option value="GOLD_999">Fine Gold (999 / 24K)</option>
                  <option value="GOLD_995">Gold Bullion (995 / 99.5%)</option>
                  <option value="SILVER_999">Fine Silver (999)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="ml-t">Action</label>
                <select id="ml-t" value={metalForm.entry_type} onChange={(e) => setMetalForm({ ...metalForm, entry_type: e.target.value, category: e.target.value === 'IN' ? 'Bullion Purchase' : 'Bullion Sale / Issue' })}>
                  <option value="IN">+ Add (Bullion Bought / Received In)</option>
                  <option value="OUT">- Subtract (Sold / Issued Out)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="ml-w">Weight (g) *</label>
                <input id="ml-w" type="number" step="0.001" required value={metalForm.gross_weight} onChange={(e) => handleMetalWtOrRate(e.target.value, metalForm.rate_per_10g)} />
                {metalForm.metal_code === 'GOLD_995' && Number(metalForm.gross_weight) > 0 && (
                  <span className="field-hint">24K Fine Eq: <strong>{metalFinePreview.toFixed(3)} g</strong></span>
                )}
              </div>
              <div className="field">
                <label htmlFor="ml-r">Rate (₹ / 10g)</label>
                <input id="ml-r" type="number" step="1" value={metalForm.rate_per_10g} onChange={(e) => handleMetalWtOrRate(metalForm.gross_weight, e.target.value)} />
              </div>
              <div className="field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <label htmlFor="ml-sup">Supplier (Optional)</label>
                  <button type="button" className="btn btn-sm" style={{ padding: '0.12rem 0.45rem', fontSize: '0.74rem' }} onClick={() => addSupDlg.current?.showModal()}>
                    <UserPlus size={12} /> Add
                  </button>
                </div>
                <select id="ml-sup" value={metalForm.supplier_id} onChange={(e) => setMetalForm({ ...metalForm, supplier_id: e.target.value })}>
                  <option value="">Direct / Walk-in Bullion Dealer</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="ml-bktype">Book Type</label>
                <select id="ml-bktype" value={metalForm.book_type} onChange={(e) => setMetalForm({ ...metalForm, book_type: e.target.value })}>
                  <option value="INTERNAL">Internal / Cash (Non-GST)</option>
                  <option value="GST">GST Tax Purchase</option>
                </select>
              </div>
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, fontSize: '0.88rem' }}>
              <input type="checkbox" checked={metalForm.record_payment} onChange={(e) => setMetalForm({ ...metalForm, record_payment: e.target.checked })} />
              Also update {metalForm.entry_type === 'IN' ? 'deduct from' : 'add to'} Cash / Bank / Supplier Credit
            </label>

            {metalForm.record_payment && (
              <div className="form-grid" style={{ background: 'var(--gold-soft)', padding: '0.75rem', borderRadius: 8, border: '1px solid #f2dca4' }}>
                <div className="field">
                  <label htmlFor="ml-amt">Total Amount (₹) *</label>
                  <input id="ml-amt" type="number" step="0.01" required value={metalForm.cash_amount} onChange={(e) => setMetalForm({ ...metalForm, cash_amount: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="ml-pm">Payment Mode</label>
                  <select id="ml-pm" value={metalForm.payment_mode} onChange={(e) => setMetalForm({ ...metalForm, payment_mode: e.target.value })}>
                    <option value="CASH">Cash (Drawer)</option>
                    <option value="RTGS">RTGS / NEFT</option>
                    <option value="BANK">Bank Transfer</option>
                    <option value="UPI">UPI</option>
                    {metalForm.supplier_id && <option value="CREDIT">On Supplier Credit (Unpaid)</option>}
                  </select>
                </div>
                {!['CASH', 'CREDIT'].includes(metalForm.payment_mode) && banks.length > 0 && (
                  <div className="field">
                    <label htmlFor="ml-bk">Bank Account</label>
                    <select id="ml-bk" value={metalForm.bank_account_id} onChange={(e) => setMetalForm({ ...metalForm, bank_account_id: e.target.value })}>
                      <option value="">General / Unassigned Bank</option>
                      {banks.map((bk) => <option key={bk.id} value={bk.id}>{bk.bank_name}</option>)}
                    </select>
                  </div>
                )}
              </div>
            )}

            <div className="form-grid">
              <div className="field">
                <label htmlFor="ml-d">Date</label>
                <input id="ml-d" type="date" value={metalForm.entry_date} onChange={(e) => setMetalForm({ ...metalForm, entry_date: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="ml-n">Notes / Ref</label>
                <input id="ml-n" value={metalForm.notes} onChange={(e) => setMetalForm({ ...metalForm, notes: e.target.value })} placeholder="e.g. 10g 995 bar bought cash" />
              </div>
            </div>
            <div className="field-hint">
              Internal / Non-GST bullion entries stay strictly in your Vault & Cashbook and do NOT appear in GST Tax Invoices or GSTR-1/3B exports.
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => metalDlg.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Bullion Entry</button>
          </div>
        </form>
      </dialog>

      {/* Inline Add Supplier */}
      <dialog ref={addSupDlg} onCancel={(e) => { e.preventDefault(); addSupDlg.current?.close(); }}>
        <div className="dialog-header">
          <h1>Add Supplier / Bullion Dealer</h1>
          <button type="button" className="btn btn-sm" onClick={() => addSupDlg.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={quickAddSupplier}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="ms-n">Name *</label>
                <input id="ms-n" required autoFocus value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="ms-p">Phone</label>
                <input id="ms-p" value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="ms-c">City</label>
                <input id="ms-c" value={supForm.city} onChange={(e) => setSupForm({ ...supForm, city: e.target.value })} />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => addSupDlg.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save</button>
          </div>
        </form>
      </dialog>
      {/* Add / Edit Tally Account Dialog */}
      <dialog ref={accDlg} onCancel={(e) => { e.preventDefault(); accDlg.current?.close(); }}>
        <div className="dialog-header">
          <h1>{accForm.id ? 'Edit Account / Ledger' : 'Add New Account / Ledger'}</h1>
          <button type="button" className="btn btn-sm" onClick={() => accDlg.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={saveAccount}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="ta-name">Account Name *</label>
                <input id="ta-name" required autoFocus placeholder="e.g. Shop Rent, Gold Loan, Tea" value={accForm.name} onChange={(e) => setAccForm({ ...accForm, name: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="ta-grp">Group</label>
                <select id="ta-grp" value={accForm.account_group} onChange={(e) => setAccForm({ ...accForm, account_group: e.target.value })}>
                  <option value="EXPENSE">Expense (Indirect / Direct)</option>
                  <option value="INCOME">Income</option>
                  <option value="CAPITAL">Capital / Owner Drawings</option>
                  <option value="ASSET">Asset (Deposit / Furniture / Advance)</option>
                  <option value="LIABILITY">Liability (Loan / Payable)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="ta-op">Opening Balance (₹)</label>
                <input id="ta-op" type="number" step="0.01" value={accForm.opening_balance} onChange={(e) => setAccForm({ ...accForm, opening_balance: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="ta-n">Notes</label>
                <input id="ta-n" value={accForm.notes} onChange={(e) => setAccForm({ ...accForm, notes: e.target.value })} />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => accDlg.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Account</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
