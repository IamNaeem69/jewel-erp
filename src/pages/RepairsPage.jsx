import { useEffect, useRef, useState } from 'react';
import { BookOpen, CheckCircle2, Edit3, IndianRupee, MessageCircle, Plus, Trash2, UserPlus, Wrench, X } from 'lucide-react';
import { api, formatDate, formatINR, formatWeight, todayLocalDate } from '../utils/format.js';
import InfoTip from '../components/InfoTip.jsx';

export default function RepairsPage({ settings, onWhatsApp, notify }) {
  const [repairs, setRepairs] = useState([]);
  const [karigars, setKarigars] = useState([]);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [folders, setFolders] = useState([]);

  const orderDialog = useRef(null);
  const receiveDialog = useRef(null);
  const karigarDialog = useRef(null);
  const settleDialog = useRef(null);
  const ledgerDialog = useRef(null);
  const [activeKarigar, setActiveKarigar] = useState(null);
  const [ledgerData, setLedgerData] = useState(null);
  const [settleForm, setSettleForm] = useState({
    metal_direction: 'RETURNED',
    gold_metal_code: 'GOLD_999',
    gold_fine_paid: '0',
    silver_fine_paid: '0',
    cash_paid: '0',
    payment_mode: 'RTGS',
    bank_account_id: '',
    tx_date: todayLocalDate(),
    notes: '',
  });

  const [kForm, setKForm] = useState({ name: '', phone: '', specialty: '' });
  const [editingKarigarId, setEditingKarigarId] = useState(null);
  const [orderForm, setOrderForm] = useState({
    order_type: 'CUSTOM_ORDER',
    customer_name: '',
    customer_phone: '',
    karigar_id: '',
    item_desc: '',
    metal_group: 'GOLD',
    issued_metal_code: 'GOLD_999',
    purity_percent: '91.6',
    metal_issued_weight: '0',
    wastage_percent: String(settings?.defaultWastagePct || '3.0'),
    customer_estimate: '0',
    customer_advance: '0',
    due_date: todayLocalDate(),
    notes: '',
  });

  const [activeOrder, setActiveOrder] = useState(null);
  const [recForm, setRecForm] = useState({
    metal_received_gross: '',
    stone_weight: '0',
    wastage_percent: '3.0',
    labour_charge: '0',
    add_to_inventory: true,
    folder_id: '',
    status: 'READY',
  });

  async function load() {
    const [r, k, b, f] = await Promise.all([api('/api/repairs'), api('/api/karigars'), api('/api/bank-accounts'), api('/api/inventory/folders')]);
    setRepairs(r);
    setKarigars(k);
    setBankAccounts(b);
    setFolders(f);
  }

  useEffect(() => {
    load();
  }, []);

  async function saveOrder(e) {
    e.preventDefault();
    await api('/api/repairs', {
      method: 'POST',
      body: JSON.stringify({
        ...orderForm,
        karigar_id: orderForm.karigar_id ? Number(orderForm.karigar_id) : null,
        purity_percent: Number(orderForm.purity_percent),
        metal_issued_weight: Number(orderForm.metal_issued_weight || 0),
        wastage_percent: Number(orderForm.wastage_percent || 0),
        customer_estimate: Number(orderForm.customer_estimate || 0),
        customer_advance: Number(orderForm.customer_advance || 0),
        status: orderForm.karigar_id ? 'WITH_KARIGAR' : 'PENDING',
      }),
    });
    orderDialog.current?.close();
    notify('Repair / Custom Order saved.');
    load();
  }

  function openEditKarigar(k) {
    setEditingKarigarId(k.id);
    setKForm({ name: k.name || '', phone: k.phone || '', specialty: k.specialty || '' });
    karigarDialog.current?.showModal();
  }

  async function deleteKarigar(k) {
    if (!window.confirm(`Delete karigar "${k.name}"?`)) return;
    try {
      await api(`/api/karigars/${k.id}`, { method: 'DELETE' });
      notify(`Deleted karigar "${k.name}".`);
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  async function saveKarigar(e) {
    e.preventDefault();
    try {
      if (editingKarigarId) {
        await api(`/api/karigars/${editingKarigarId}`, { method: 'PUT', body: JSON.stringify(kForm) });
        notify(`Updated karigar "${kForm.name}".`);
      } else {
        const created = await api('/api/karigars', { method: 'POST', body: JSON.stringify(kForm) });
        setKarigars((prev) => [created, ...prev]);
        setOrderForm((prev) => ({ ...prev, karigar_id: String(created.id) }));
        notify(`Karigar "${created.name}" saved & selected!`);
      }
      setEditingKarigarId(null);
      setKForm({ name: '', phone: '', specialty: '' });
      karigarDialog.current?.close();
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  function openReceive(o) {
    setActiveOrder(o);
    setRecForm({
      metal_received_gross: String(o.metal_received_gross || o.metal_issued_weight || ''),
      stone_weight: String(o.stone_weight || 0),
      wastage_percent: String(o.wastage_percent || settings?.defaultWastagePct || 3.0),
      labour_charge: String(o.labour_charge || 0),
      add_to_inventory: !o.inventory_added,
      folder_id: '',
      status: 'READY',
    });
    receiveDialog.current?.showModal();
  }

  async function saveReceive(e) {
    e.preventDefault();
    const updated = await api(`/api/repairs/${activeOrder.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        metal_received_gross: Number(recForm.metal_received_gross || 0),
        stone_weight: Number(recForm.stone_weight || 0),
        wastage_percent: Number(recForm.wastage_percent || 0),
        labour_charge: Number(recForm.labour_charge || 0),
        add_to_inventory: Boolean(recForm.add_to_inventory),
        folder_id: recForm.folder_id ? Number(recForm.folder_id) : null,
        status: recForm.status,
      }),
    });
    receiveDialog.current?.close();
    notify(updated.added_inventory_tag
      ? `Received & added to Inventory (${updated.added_inventory_tag})!`
      : 'Finished jewellery received with wastage accounted!');
    load();
  }

  async function markDelivered(o) {
    await api(`/api/repairs/${o.id}`, { method: 'PUT', body: JSON.stringify({ status: 'DELIVERED' }) });
    notify(`${o.order_no} marked Delivered.`);
    load();
  }

  function openSettleKarigar(k) {
    setActiveKarigar(k);
    const holdsMetal = (Number(k.gold_fine_balance) || 0) > 0 || (Number(k.silver_fine_balance) || 0) > 0;
    setSettleForm({
      metal_direction: holdsMetal ? 'RETURNED' : 'ISSUED',
      gold_metal_code: 'GOLD_999',
      gold_fine_paid: '0',
      silver_fine_paid: '0',
      cash_paid: String(k.cash_balance > 0 ? k.cash_balance : 0),
      payment_mode: 'RTGS',
      bank_account_id: bankAccounts[0]?.id ? String(bankAccounts[0].id) : '',
      tx_date: todayLocalDate(),
      notes: '',
    });
    settleDialog.current?.showModal();
  }

  async function openKarigarLedger(k) {
    try {
      const data = await api(`/api/karigars/${k.id}/ledger`);
      setLedgerData(data);
      ledgerDialog.current?.showModal();
    } catch (err) {
      notify(err.message);
    }
  }

  async function saveSettleKarigar(e) {
    e.preventDefault();
    if (!activeKarigar) return;
    await api(`/api/karigars/${activeKarigar.id}/settle`, {
      method: 'POST',
      body: JSON.stringify({
        metal_direction: settleForm.metal_direction,
        gold_metal_code: settleForm.gold_metal_code,
        gold_fine_paid: Number(settleForm.gold_fine_paid || 0),
        silver_fine_paid: Number(settleForm.silver_fine_paid || 0),
        cash_paid: Number(settleForm.cash_paid || 0),
        payment_mode: settleForm.payment_mode,
        bank_account_id: settleForm.payment_mode !== 'CASH' && settleForm.bank_account_id ? Number(settleForm.bank_account_id) : null,
        tx_date: settleForm.tx_date,
        notes: settleForm.notes,
      }),
    });
    settleDialog.current?.close();
    notify(`Karigar ${activeKarigar.name} updated! Ledger, Vault & Cashbook synced.`);
    load();
  }

  const recNet = Math.max(0, (Number(recForm.metal_received_gross) || 0) - (Number(recForm.stone_weight) || 0));
  const recWastage = recNet * ((Number(recForm.wastage_percent) || 0) / 100);
  const recFineTotal = (recNet * ((Number(activeOrder?.purity_percent) || 91.6) / 100)) + recWastage;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="page-header">
        <div>
          <h1>
            Repairs, Custom Orders & Karigar Hisab
            <InfoTip text="Track raw metal issued to karigars (goldsmiths), finished ornaments received back with wastage %, and labour payable so your fine gold/silver balance with every karigar stays exact." />
          </h1>
          <p className="page-subtitle">Track gold issued to karigars, finished returns with wastage, and customer due dates.</p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={() => karigarDialog.current?.showModal()}>
            <UserPlus size={16} /> Add Karigar
          </button>
          <button type="button" className="btn btn-primary" onClick={() => orderDialog.current?.showModal()}>
            <Plus size={16} /> New Repair / Order
          </button>
        </div>
      </div>

      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Karigar Metal Balance (Hisab)</h2>
        </div>
        <div tabIndex={0} role="region" aria-label="Karigar balances" className="table-wrapper">
          <table className="erp-table responsive-stack">
            <thead>
              <tr>
                <th>Karigar</th>
                <th>Specialty</th>
                <th>Phone</th>
                <th className="num">Gold Balance (g)</th>
                <th className="num">Silver Balance (g)</th>
                <th className="num">Cash Labour Due</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {karigars.map((k) => {
                const gBal = Number(k.gold_fine_balance) || 0;
                const sBal = Number(k.silver_fine_balance) || 0;
                const fmtBal = (val, baseCls) => {
                  if (val > 0.0005) return <span className={`badge ${baseCls}`}>{formatWeight(val)} · With Karigar</span>;
                  if (val < -0.0005) return <span className="badge badge-red">{formatWeight(Math.abs(val))} · You Owe</span>;
                  return <span className="badge badge-green">0.000 g · Settled</span>;
                };
                return (
                  <tr key={k.id}>
                    <th>{k.name}</th>
                    <td data-label="Specialty">{k.specialty || '—'}</td>
                    <td data-label="Phone">{k.phone || '—'}</td>
                    <td data-label="Gold Balance" className="num">{fmtBal(gBal, 'badge-gold')}</td>
                    <td data-label="Silver Balance" className="num">{fmtBal(sBal, 'badge-silver')}</td>
                    <td data-label="Cash Labour" className="num">{formatINR(k.cash_balance || 0)}</td>
                    <td data-label="Action">
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => openSettleKarigar(k)}>
                          <IndianRupee size={13} /> Pay / Settle
                        </button>
                        <button type="button" className="btn btn-sm" onClick={() => openKarigarLedger(k)}>
                          <BookOpen size={13} /> Ledger
                        </button>
                        <button type="button" className="btn btn-sm" onClick={() => openEditKarigar(k)} title="Edit Karigar">
                          <Edit3 size={13} />
                        </button>
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteKarigar(k)} title="Delete Karigar">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <h2 className="card-title"><Wrench size={16} style={{ verticalAlign: 'text-bottom' }} /> Orders & Repairs</h2>
        </div>
        <div tabIndex={0} role="region" aria-label="Repairs and custom orders" className="table-wrapper">
          <table className="erp-table responsive-stack">
            <thead>
              <tr>
                <th>Order No</th>
                <th>Customer</th>
                <th>Item & Karigar</th>
                <th className="num">Issued Wt</th>
                <th className="num">Received Net / Wastage</th>
                <th className="num">Estimate / Adv</th>
                <th>Due Date</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {repairs.map((r) => (
                <tr key={r.id}>
                  <th>{r.order_no}</th>
                  <td data-label="Customer">
                    <strong>{r.customer_name}</strong>
                    <div className="field-hint">{r.customer_phone}</div>
                  </td>
                  <td data-label="Item">
                    {r.item_desc}
                    <div className="field-hint">Karigar: {r.karigar_name || 'In-house'}</div>
                  </td>
                  <td data-label="Issued" className="num">{formatWeight(r.metal_issued_weight)}</td>
                  <td data-label="Received" className="num">
                    {r.metal_received_net > 0 ? (
                      <>
                        {formatWeight(r.metal_received_net)}
                        <div className="field-hint">Wastage {r.wastage_percent}% ({formatWeight(r.wastage_weight)})</div>
                      </>
                    ) : 'Pending'}
                  </td>
                  <td data-label="Estimate" className="num">
                    {formatINR(r.customer_estimate)}
                    <div className="field-hint">Adv: {formatINR(r.customer_advance)}</div>
                  </td>
                  <td data-label="Due">{formatDate(r.due_date)}</td>
                  <td data-label="Status">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <span className={`badge ${r.status === 'DELIVERED' || r.status === 'READY' ? 'badge-green' : 'badge-amber'}`}>
                        {r.status}
                      </span>
                      {Number(r.inventory_added) === 1 && (
                        <span className="badge badge-indigo">In Stock ✓</span>
                      )}
                    </div>
                  </td>
                  <td data-label="Actions">
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      {r.status !== 'DELIVERED' && (
                        <button type="button" className="btn btn-sm" onClick={() => openReceive(r)}>
                          Receive (Wastage)
                        </button>
                      )}
                      {r.status === 'READY' && (
                        <button type="button" className="btn btn-sm btn-emerald" onClick={() => markDelivered(r)}>
                          <CheckCircle2 size={14} /> Deliver
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onWhatsApp({
                          name: r.customer_name,
                          phone: r.customer_phone || '',
                          message: r.status === 'READY'
                            ? `Namaste ${r.customer_name} ji, your jewellery order ${r.order_no} (${r.item_desc}) is READY for pickup at ${settings?.shopName || 'our showroom'}.`
                            : `Namaste ${r.customer_name} ji, update from ${settings?.shopName || 'our showroom'} on your order ${r.order_no} (${r.item_desc}): current status is ${r.status}.`,
                          templates: [
                            {
                              label: 'Order Ready',
                              text: `Namaste ${r.customer_name} ji, your jewellery order ${r.order_no} (${r.item_desc}) is READY for pickup at ${settings?.shopName || 'our showroom'}.`,
                            },
                            {
                              label: 'In Progress',
                              text: `Namaste ${r.customer_name} ji, your order ${r.order_no} (${r.item_desc}) is currently in process and expected by ${formatDate(r.due_date)}.`,
                            },
                          ],
                        })}
                      >
                        <MessageCircle size={14} style={{ color: '#15803d' }} /> WhatsApp
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <dialog ref={orderDialog} aria-labelledby="ord-title">
        <div className="dialog-header">
          <h1 id="ord-title">New Repair / Custom Order</h1>
          <button type="button" className="btn btn-sm" onClick={() => orderDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={saveOrder}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="ro-type">Job Type</label>
                <select id="ro-type" value={orderForm.order_type} onChange={(e) => setOrderForm({ ...orderForm, order_type: e.target.value })}>
                  <option value="CUSTOM_ORDER">Custom Jewellery Order</option>
                  <option value="REPAIR">Customer Repair / Polish</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="ro-cust">Customer Name *</label>
                <input id="ro-cust" required autofocus value={orderForm.customer_name} onChange={(e) => setOrderForm({ ...orderForm, customer_name: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="ro-phone">Phone</label>
                <input id="ro-phone" value={orderForm.customer_phone} onChange={(e) => setOrderForm({ ...orderForm, customer_phone: e.target.value })} />
              </div>
              <div className="field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <label htmlFor="ro-kar">Assign Karigar</label>
                  <button type="button" className="btn btn-sm" style={{ padding: '0.12rem 0.45rem', fontSize: '0.74rem' }} onClick={() => karigarDialog.current?.showModal()}>
                    <UserPlus size={12} /> Add
                  </button>
                </div>
                <select id="ro-kar" value={orderForm.karigar_id} onChange={(e) => setOrderForm({ ...orderForm, karigar_id: e.target.value })}>
                  <option value="">In-House / Select Later</option>
                  {karigars.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="ro-desc">Work Description *</label>
                <input id="ro-desc" required value={orderForm.item_desc} onChange={(e) => setOrderForm({ ...orderForm, item_desc: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="ro-imc">Issued Metal Purity</label>
                <select id="ro-imc" value={orderForm.issued_metal_code} onChange={(e) => setOrderForm({ ...orderForm, issued_metal_code: e.target.value, metal_group: e.target.value === 'SILVER_999' ? 'SILVER' : 'GOLD' })}>
                  <option value="GOLD_999">Fine Gold (999 / 24K)</option>
                  <option value="GOLD_995">Gold Bullion (995 / 99.5%)</option>
                  <option value="SILVER_999">Fine Silver (999)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="ro-iss">Metal Issued to Karigar (g)</label>
                <input id="ro-iss" type="number" step="0.001" value={orderForm.metal_issued_weight} onChange={(e) => setOrderForm({ ...orderForm, metal_issued_weight: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="ro-est">Customer Estimate (₹)</label>
                <input id="ro-est" type="number" step="1" value={orderForm.customer_estimate} onChange={(e) => setOrderForm({ ...orderForm, customer_estimate: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="ro-adv">Customer Advance (₹)</label>
                <input id="ro-adv" type="number" step="1" value={orderForm.customer_advance} onChange={(e) => setOrderForm({ ...orderForm, customer_advance: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="ro-due">Due Date</label>
                <input id="ro-due" type="date" value={orderForm.due_date} onChange={(e) => setOrderForm({ ...orderForm, due_date: e.target.value })} />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => orderDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Order</button>
          </div>
        </form>
      </dialog>

      <dialog ref={receiveDialog} aria-labelledby="rec-kar-title">
        <div className="dialog-header">
          <h1 id="rec-kar-title">Receive Finished Jewellery ({activeOrder?.order_no})</h1>
          <button type="button" className="btn btn-sm" onClick={() => receiveDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={saveReceive}>
          <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="rk-gross">Received Gross Wt (g) *</label>
                <input id="rk-gross" type="number" step="0.001" required autofocus value={recForm.metal_received_gross} onChange={(e) => setRecForm({ ...recForm, metal_received_gross: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="rk-stone">Stone Weight (g)</label>
                <input id="rk-stone" type="number" step="0.001" value={recForm.stone_weight} onChange={(e) => setRecForm({ ...recForm, stone_weight: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="rk-was">Karigar Wastage (%) *</label>
                <input id="rk-was" type="number" step="0.1" required value={recForm.wastage_percent} onChange={(e) => setRecForm({ ...recForm, wastage_percent: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="rk-lab">Karigar Labour (₹)</label>
                <input id="rk-lab" type="number" step="1" value={recForm.labour_charge} onChange={(e) => setRecForm({ ...recForm, labour_charge: e.target.value })} />
              </div>
            </div>
            <div className="callout-info">
              Net Wt: <strong>{recNet.toFixed(3)} g</strong> · Wastage Wt: <strong>{recWastage.toFixed(3)} g</strong> ·
              Fine Accounted (Touch + Wastage): <strong>{recFineTotal.toFixed(3)} g</strong>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.65rem' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontWeight: 600, fontSize: '0.88rem' }}>
                <input
                  type="checkbox"
                  checked={recForm.add_to_inventory}
                  disabled={Boolean(activeOrder?.inventory_added)}
                  onChange={(e) => setRecForm({ ...recForm, add_to_inventory: e.target.checked })}
                />
                {activeOrder?.inventory_added ? 'Already added to Showroom Stock ✓' : 'Also add finished item to Showroom Stock'}
              </label>
              {recForm.add_to_inventory && !activeOrder?.inventory_added && (
                <select value={recForm.folder_id} onChange={(e) => setRecForm({ ...recForm, folder_id: e.target.value })} aria-label="Folder">
                  <option value="">Folder: Auto / Unfiled</option>
                  {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              )}
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => receiveDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Mark Ready & Update Hisab</button>
          </div>
        </form>
      </dialog>

      <dialog ref={karigarDialog} aria-labelledby="kar-title">
        <div className="dialog-header">
          <h1 id="kar-title">{editingKarigarId ? 'Edit Karigar' : 'Add Karigar'}</h1>
          <button type="button" className="btn btn-sm" onClick={() => { setEditingKarigarId(null); karigarDialog.current?.close(); }}><X size={16} /> Close</button>
        </div>
        <form onSubmit={saveKarigar}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="k-name">Karigar Name *</label>
                <input id="k-name" required autofocus value={kForm.name} onChange={(e) => setKForm({ ...kForm, name: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="k-phone">Phone</label>
                <input id="k-phone" value={kForm.phone} onChange={(e) => setKForm({ ...kForm, phone: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="k-spec">Specialty</label>
                <input id="k-spec" value={kForm.specialty} onChange={(e) => setKForm({ ...kForm, specialty: e.target.value })} />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => { setEditingKarigarId(null); karigarDialog.current?.close(); }}>Cancel</button>
            <button type="submit" className="btn btn-primary">{editingKarigarId ? 'Update Karigar' : 'Save Karigar'}</button>
          </div>
        </form>
      </dialog>

      <dialog ref={settleDialog} aria-labelledby="k-settle-title" onCancel={(e) => { e.preventDefault(); settleDialog.current?.close(); }}>
        <div className="dialog-header">
          <h1 id="k-settle-title">Pay / Settle Karigar — {activeKarigar?.name}</h1>
          <button type="button" className="btn btn-sm" onClick={() => settleDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={saveSettleKarigar}>
          <div className="dialog-body">
            <div className="field" style={{ marginBottom: '0.75rem' }}>
              <label htmlFor="ks-dir">Fine Metal Direction</label>
              <select
                id="ks-dir"
                value={settleForm.metal_direction}
                onChange={(e) => setSettleForm({ ...settleForm, metal_direction: e.target.value })}
              >
                <option value="RETURNED">Karigar Returned Fine Metal to Me (- Karigar Balance, + My Vault)</option>
                <option value="ISSUED">I Gave Fine Metal to Karigar (+ Karigar Balance, - My Vault)</option>
              </select>
              <span className="field-hint">
                Current Gold: <strong>{formatWeight(Math.abs(activeKarigar?.gold_fine_balance || 0))}</strong>{' '}
                {(activeKarigar?.gold_fine_balance || 0) > 0 ? '(With Karigar)' : (activeKarigar?.gold_fine_balance || 0) < 0 ? '(You Owe)' : '(Settled)'}
              </span>
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="ks-gm">Gold Purity</label>
                <select id="ks-gm" value={settleForm.gold_metal_code} onChange={(e) => setSettleForm({ ...settleForm, gold_metal_code: e.target.value })}>
                  <option value="GOLD_999">Fine Gold (999 / 24K)</option>
                  <option value="GOLD_995">Gold Bullion (995)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="ks-g">Gold {settleForm.metal_direction === 'RETURNED' ? 'Returned' : 'Given'} (g)</label>
                <input id="ks-g" type="number" step="0.001" value={settleForm.gold_fine_paid} onChange={(e) => setSettleForm({ ...settleForm, gold_fine_paid: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="ks-s">Fine Silver {settleForm.metal_direction === 'RETURNED' ? 'Returned' : 'Given'} (g)</label>
                <input id="ks-s" type="number" step="0.001" value={settleForm.silver_fine_paid} onChange={(e) => setSettleForm({ ...settleForm, silver_fine_paid: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="ks-c">Cash / Bank / RTGS Paid (₹)</label>
                <input id="ks-c" type="number" step="1" value={settleForm.cash_paid} onChange={(e) => setSettleForm({ ...settleForm, cash_paid: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="ks-m">Payment Mode</label>
                <select id="ks-m" value={settleForm.payment_mode} onChange={(e) => setSettleForm({ ...settleForm, payment_mode: e.target.value })}>
                  <option value="RTGS">RTGS / NEFT</option>
                  <option value="BANK">Bank Transfer</option>
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                </select>
              </div>
              {settleForm.payment_mode !== 'CASH' && bankAccounts.length > 0 && (
                <div className="field">
                  <label htmlFor="ks-bk">Bank Account</label>
                  <select id="ks-bk" value={settleForm.bank_account_id} onChange={(e) => setSettleForm({ ...settleForm, bank_account_id: e.target.value })}>
                    <option value="">General / Unassigned Bank</option>
                    {bankAccounts.map((bk) => <option key={bk.id} value={bk.id}>{bk.bank_name}</option>)}
                  </select>
                </div>
              )}
              <div className="field">
                <label htmlFor="ks-d">Date</label>
                <input id="ks-d" type="date" value={settleForm.tx_date} onChange={(e) => setSettleForm({ ...settleForm, tx_date: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="ks-n">Note / UTR</label>
                <input id="ks-n" value={settleForm.notes} onChange={(e) => setSettleForm({ ...settleForm, notes: e.target.value })} />
              </div>
            </div>
            <div className="field-hint" style={{ marginTop: '0.6rem' }}>
              Tracked in <strong>Karigar Ledger</strong>, <strong>Cash, Bank & Metal Vault</strong>, and <strong>Cashbook</strong> automatically.
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => settleDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Record Entry</button>
          </div>
        </form>
      </dialog>

      {/* Karigar Ledger / History Modal */}
      <dialog ref={ledgerDialog} style={{ maxInlineSize: 780, inlineSize: '96vw' }} onCancel={(e) => { e.preventDefault(); ledgerDialog.current?.close(); }}>
        <div className="dialog-header">
          <h1>Karigar Hisab & Ledger — {ledgerData?.karigar?.name}</h1>
          <button type="button" className="btn btn-sm" onClick={() => ledgerDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div className="stats-grid">
            <div className="stat-card">
              <span className="stat-label">Gold Balance</span>
              <span className="stat-value" style={{ fontSize: '1.1rem' }}>
                {formatWeight(Math.abs(ledgerData?.karigar?.gold_fine_balance || 0))}{' '}
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  {(ledgerData?.karigar?.gold_fine_balance || 0) > 0 ? 'With Karigar' : (ledgerData?.karigar?.gold_fine_balance || 0) < 0 ? 'You Owe' : 'Settled'}
                </span>
              </span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Silver Balance</span>
              <span className="stat-value" style={{ fontSize: '1.1rem' }}>
                {formatWeight(Math.abs(ledgerData?.karigar?.silver_fine_balance || 0))}
              </span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Cash Labour Due</span>
              <span className="stat-value" style={{ fontSize: '1.1rem' }}>
                {formatINR(ledgerData?.karigar?.cash_balance || 0)}
              </span>
            </div>
          </div>

          <section>
            <h2 className="card-title" style={{ marginBottom: '0.45rem' }}>Metal & Payment Transactions ({ledgerData?.transactions?.length || 0})</h2>
            <div className="table-wrapper">
              <table className="erp-table">
                <thead>
                  <tr><th>Date</th><th>Type</th><th>Mode</th><th className="num">Amount / Wt</th><th>Notes</th></tr>
                </thead>
                <tbody>
                  {!ledgerData?.transactions?.length ? (
                    <tr><td colSpan={5} style={{ color: 'var(--text-muted)' }}>No settlement transactions yet.</td></tr>
                  ) : ledgerData.transactions.map((t) => (
                    <tr key={t.id}>
                      <td>{formatDate(t.tx_date)}</td>
                      <td><span className="badge badge-indigo">{t.tx_type.replace(/_/g, ' ')}</span></td>
                      <td>{t.payment_mode}</td>
                      <td className="num">
                        <strong>
                          {(String(t.payment_mode).startsWith('FINE_') || ['GOLD_999', 'GOLD_995', 'SILVER_999'].includes(String(t.payment_mode)) || t.tx_type === 'ORDER_RECEIVED') ? `${Number(t.amount).toFixed(3)} g` : formatINR(t.amount)}
                        </strong>
                      </td>
                      <td>{t.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="card-title" style={{ marginBottom: '0.45rem' }}>Assigned Orders ({ledgerData?.orders?.length || 0})</h2>
            <div className="table-wrapper">
              <table className="erp-table">
                <thead>
                  <tr><th>Order</th><th>Item</th><th className="num">Issued</th><th className="num">Fine Accounted</th><th className="num">Labour</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {!ledgerData?.orders?.length ? (
                    <tr><td colSpan={6} style={{ color: 'var(--text-muted)' }}>No orders assigned yet.</td></tr>
                  ) : ledgerData.orders.map((o) => (
                    <tr key={o.id}>
                      <td><strong>{o.order_no}</strong></td>
                      <td>{o.item_desc}</td>
                      <td className="num">{formatWeight(o.metal_issued_weight)}</td>
                      <td className="num">{formatWeight(o.total_fine_accounted)}</td>
                      <td className="num">{formatINR(o.labour_charge)}</td>
                      <td><span className="badge badge-green">{o.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </dialog>
    </div>
  );
}
