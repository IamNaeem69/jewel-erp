import { useEffect, useRef, useState } from 'react';
import {
  ArrowRightCircle,
  CheckCircle2,
  IndianRupee,
  MessageCircle,
  Printer,
  Send,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { api, formatDate, formatINR, formatWeight, todayLocalDate } from '../utils/format.js';
import AdvancePaymentsModal from '../components/AdvancePaymentsModal.jsx';
import InfoTip from '../components/InfoTip.jsx';

const STAGE_META = {
  BOOKED: { label: 'Booked', cls: 'badge-indigo' },
  WITH_KARIGAR: { label: 'With Karigar', cls: 'badge-amber' },
  WITH_SUPPLIER: { label: 'With Supplier', cls: 'badge-amber' },
  READY: { label: 'Ready', cls: 'badge-green' },
  INVOICED: { label: 'Invoiced', cls: 'badge-green' },
};

export default function ActiveOrdersPage({
  rates,
  settings,
  onPrintBill,
  onTransferBooking,
  onWhatsApp,
  notify,
}) {
  const [tab, setTab] = useState('ACTIVE');
  const [orders, setOrders] = useState([]);
  const [karigars, setKarigars] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [folders, setFolders] = useState([]);
  const [loading, setLoading] = useState(true);

  const [paymentsBooking, setPaymentsBooking] = useState(null);
  const [activeOrder, setActiveOrder] = useState(null);
  const [settleTarget, setSettleTarget] = useState(null); // { type: 'KARIGAR' | 'SUPPLIER', party }

  const forwardDialog = useRef(null);
  const receiveKarigarDialog = useRef(null);
  const receiveSupplierDialog = useRef(null);
  const settleDialog = useRef(null);
  const addPartyDialog = useRef(null);

  const [addPartyType, setAddPartyType] = useState('SUPPLIER'); // 'SUPPLIER' | 'KARIGAR'
  const [newPartyForm, setNewPartyForm] = useState({ name: '', phone: '', extra: '' });

  const [forwardMode, setForwardMode] = useState('KARIGAR');
  const [forwardForm, setForwardForm] = useState({
    karigar_id: '',
    supplier_id: '',
    supplier_name: '',
    issued_metal_code: 'GOLD_999',
    metal_issued_weight: '0',
    wastage_percent: String(settings?.defaultWastagePct || '3.0'),
    due_date: todayLocalDate(),
    notes: '',
  });

  const [kRecForm, setKRecForm] = useState({
    metal_received_gross: '',
    stone_weight: '0',
    wastage_percent: '3.0',
    labour_charge: '0',
    add_to_inventory: true,
    folder_id: '',
  });

  const [sRecForm, setSRecForm] = useState({
    supplier_id: '',
    supplier_name: '',
    receipt_date: todayLocalDate(),
    pieces: '1',
    gross_weight: '',
    stone_weight: '0',
    purity_percent: '91.6',
    wastage_percent: String(settings?.defaultWastagePct || '3.0'),
    labour_type: 'PER_GRAM',
    labour_rate: '0',
    huid_charge_type: 'PER_PIECE',
    huid_rate: '0',
    rate_per_10g: '0',
    settlement_mode: 'FINE_LEDGER',
    add_to_inventory: false,
    notes: '',
  });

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

  async function loadAll() {
    setLoading(true);
    try {
      const scope = tab === 'COMPLETED' ? 'COMPLETED' : 'ACTIVE';
      const [ordList, kList, sList, bList, fList] = await Promise.all([
        api(`/api/active-orders?scope=${scope}`),
        api('/api/karigars'),
        api('/api/suppliers'),
        api('/api/bank-accounts'),
        api('/api/inventory/folders'),
      ]);
      setOrders(ordList);
      setKarigars(kList);
      setSuppliers(sList);
      setBankAccounts(bList);
      setFolders(fList);
    } catch (err) {
      notify(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [tab]);

  function openForward(order) {
    setActiveOrder(order);
    const firstItem = order.items?.[0];
    const isSil = firstItem?.metal_group === 'SILVER';
    setForwardMode('KARIGAR');
    setForwardForm({
      karigar_id: karigars[0]?.id ? String(karigars[0].id) : '',
      supplier_id: suppliers[0]?.id ? String(suppliers[0].id) : '',
      supplier_name: suppliers[0]?.name || '',
      issued_metal_code: isSil ? 'SILVER_999' : 'GOLD_999',
      metal_issued_weight: String(firstItem?.net_weight || 0),
      wastage_percent: String(settings?.defaultWastagePct || '3.0'),
      due_date: order.booked_until_date || todayLocalDate(),
      notes: '',
    });
    forwardDialog.current?.showModal();
  }

  async function submitForward(e) {
    e.preventDefault();
    if (!activeOrder) return;
    const firstItem = activeOrder.items?.[0];
    try {
      if (forwardMode === 'KARIGAR') {
        await api('/api/repairs', {
          method: 'POST',
          body: JSON.stringify({
            order_type: 'CUSTOM_ORDER',
            customer_id: activeOrder.customer_id,
            customer_name: activeOrder.customer_name,
            customer_phone: activeOrder.customer_phone || '',
            karigar_id: forwardForm.karigar_id ? Number(forwardForm.karigar_id) : null,
            item_desc: firstItem ? `${firstItem.item_name} (${activeOrder.bill_no})` : `Custom Order (${activeOrder.bill_no})`,
            metal_group: firstItem?.metal_group || 'GOLD',
            issued_metal_code: forwardForm.issued_metal_code,
            purity_percent: Number(firstItem?.purity_percent || 91.6),
            metal_issued_weight: Number(forwardForm.metal_issued_weight || 0),
            wastage_percent: Number(forwardForm.wastage_percent || 0),
            customer_advance: Number(activeOrder.total_paid || 0),
            due_date: forwardForm.due_date,
            status: 'WITH_KARIGAR',
            source_booking_id: activeOrder.id,
            notes: forwardForm.notes || `Forwarded from booking ${activeOrder.bill_no}`,
          }),
        });
        notify(`Sent ${activeOrder.bill_no} to Karigar!`);
      } else {
        const sup = suppliers.find((x) => String(x.id) === String(forwardForm.supplier_id));
        const res = await api(`/api/active-orders/${activeOrder.id}/forward-supplier`, {
          method: 'POST',
          body: JSON.stringify({
            supplier_id: sup?.id || null,
            supplier_name: sup?.name || forwardForm.supplier_name || '',
            notes: forwardForm.notes,
          }),
        });
        notify(`Sent ${activeOrder.bill_no} to Supplier ${res.supplier_name || ''}!`);
      }
      forwardDialog.current?.close();
      loadAll();
    } catch (err) {
      notify(err.message);
    }
  }

  function openReceiveKarigar(order) {
    setActiveOrder(order);
    const r = order.linked_repair;
    setKRecForm({
      metal_received_gross: String(r?.metal_received_gross || r?.metal_issued_weight || order.items?.[0]?.net_weight || ''),
      stone_weight: String(r?.stone_weight || 0),
      wastage_percent: String(r?.wastage_percent || settings?.defaultWastagePct || 3.0),
      labour_charge: String(r?.labour_charge || 0),
      add_to_inventory: !r?.inventory_added,
      folder_id: '',
    });
    receiveKarigarDialog.current?.showModal();
  }

  async function submitReceiveKarigar(e) {
    e.preventDefault();
    if (!activeOrder?.linked_repair) return;
    try {
      const updated = await api(`/api/repairs/${activeOrder.linked_repair.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          metal_received_gross: Number(kRecForm.metal_received_gross || 0),
          stone_weight: Number(kRecForm.stone_weight || 0),
          wastage_percent: Number(kRecForm.wastage_percent || 0),
          labour_charge: Number(kRecForm.labour_charge || 0),
          add_to_inventory: Boolean(kRecForm.add_to_inventory),
          folder_id: kRecForm.folder_id ? Number(kRecForm.folder_id) : null,
          status: 'READY',
        }),
      });
      receiveKarigarDialog.current?.close();
      notify(updated.added_inventory_tag
        ? `${activeOrder.bill_no} marked READY & added to Inventory (${updated.added_inventory_tag})!`
        : `${activeOrder.bill_no} received from Karigar & marked READY!`);
      loadAll();
    } catch (err) {
      notify(err.message);
    }
  }

  function openReceiveSupplier(order) {
    setActiveOrder(order);
    const firstItem = order.items?.[0];
    const mGroup = firstItem?.metal_group || 'GOLD';
    const rObj = rates.find((x) => x.metal_code === (firstItem?.metal_code || (mGroup === 'SILVER' ? 'SILVER_925' : 'GOLD_22K')));
    setSRecForm({
      supplier_id: suppliers[0]?.id ? String(suppliers[0].id) : '',
      supplier_name: suppliers[0]?.name || '',
      receipt_date: todayLocalDate(),
      pieces: String(firstItem?.quantity || 1),
      gross_weight: String(firstItem?.net_weight || ''),
      stone_weight: String(firstItem?.stone_weight || 0),
      purity_percent: String(firstItem?.purity_percent || (mGroup === 'SILVER' ? 92.5 : 91.6)),
      wastage_percent: String(settings?.defaultWastagePct || '3.0'),
      labour_type: mGroup === 'SILVER' ? 'PER_KG' : 'PER_GRAM',
      labour_rate: '0',
      huid_charge_type: 'PER_PIECE',
      huid_rate: '0',
      rate_per_10g: String(rObj?.rate_per_10g || (firstItem ? Math.round(firstItem.rate_per_gram * 10) : 0)),
      settlement_mode: 'FINE_LEDGER',
      add_to_inventory: false,
      notes: `Custom order ${order.bill_no} for ${order.customer_name}`,
    });
    receiveSupplierDialog.current?.showModal();
  }

  async function submitReceiveSupplier(e) {
    e.preventDefault();
    if (!activeOrder) return;
    const firstItem = activeOrder.items?.[0];
    try {
      await api('/api/purchases', {
        method: 'POST',
        body: JSON.stringify({
          ...sRecForm,
          supplier_id: sRecForm.supplier_id ? Number(sRecForm.supplier_id) : null,
          item_desc: firstItem ? `${firstItem.item_name} (${activeOrder.bill_no})` : `Custom Order (${activeOrder.bill_no})`,
          metal_group: firstItem?.metal_group || 'GOLD',
          metal_code: firstItem?.metal_code || 'GOLD_22K',
          pieces: Number(sRecForm.pieces || 1),
          gross_weight: Number(sRecForm.gross_weight || 0),
          stone_weight: Number(sRecForm.stone_weight || 0),
          purity_percent: Number(sRecForm.purity_percent || 91.6),
          wastage_percent: Number(sRecForm.wastage_percent || 0),
          labour_rate: Number(sRecForm.labour_rate || 0),
          huid_rate: Number(sRecForm.huid_rate || 0),
          rate_per_10g: Number(sRecForm.rate_per_10g || 0),
          source_booking_id: activeOrder.id,
        }),
      });
      receiveSupplierDialog.current?.close();
      notify(`Purchase receipt saved & ${activeOrder.bill_no} marked READY!`);
      loadAll();
    } catch (err) {
      notify(err.message);
    }
  }

  async function markReadyQuick(order) {
    try {
      await api(`/api/active-orders/${order.id}/stage`, {
        method: 'POST',
        body: JSON.stringify({ stage: 'READY' }),
      });
      notify(`${order.bill_no} marked READY for delivery!`);
      loadAll();
    } catch (err) {
      notify(err.message);
    }
  }

  function openSettle(type, party) {
    setSettleTarget({ type, party });
    const holdsMetal = type === 'KARIGAR' && ((Number(party.gold_fine_balance) || 0) > 0 || (Number(party.silver_fine_balance) || 0) > 0);
    setSettleForm({
      metal_direction: holdsMetal ? 'RETURNED' : 'ISSUED',
      gold_metal_code: 'GOLD_999',
      gold_fine_paid: '0',
      silver_fine_paid: '0',
      cash_paid: '0',
      payment_mode: 'RTGS',
      bank_account_id: bankAccounts[0]?.id ? String(bankAccounts[0].id) : '',
      tx_date: todayLocalDate(),
      notes: '',
    });
    settleDialog.current?.showModal();
  }

  function openAddParty(type) {
    setAddPartyType(type);
    setNewPartyForm({ name: '', phone: '', extra: '' });
    addPartyDialog.current?.showModal();
  }

  async function submitAddParty(e) {
    e.preventDefault();
    const nm = newPartyForm.name.trim();
    if (!nm) return;
    try {
      if (addPartyType === 'KARIGAR') {
        const created = await api('/api/karigars', {
          method: 'POST',
          body: JSON.stringify({ name: nm, phone: newPartyForm.phone.trim(), specialty: newPartyForm.extra.trim() }),
        });
        setKarigars((prev) => [created, ...prev]);
        setForwardForm((prev) => ({ ...prev, karigar_id: String(created.id) }));
        notify(`Karigar "${created.name}" saved!`);
      } else {
        const created = await api('/api/suppliers', {
          method: 'POST',
          body: JSON.stringify({ name: nm, phone: newPartyForm.phone.trim(), city: newPartyForm.extra.trim() }),
        });
        setSuppliers((prev) => [created, ...prev]);
        setForwardForm((prev) => ({ ...prev, supplier_id: String(created.id), supplier_name: created.name }));
        setSRecForm((prev) => ({ ...prev, supplier_id: String(created.id), supplier_name: created.name }));
        notify(`Supplier "${created.name}" saved!`);
      }
      addPartyDialog.current?.close();
    } catch (err) {
      notify(err.message);
    }
  }

  async function submitSettle(e) {
    e.preventDefault();
    if (!settleTarget) return;
    try {
      const endpoint = settleTarget.type === 'KARIGAR'
        ? `/api/karigars/${settleTarget.party.id}/settle`
        : `/api/suppliers/${settleTarget.party.id}/settle`;
      await api(endpoint, {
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
      notify(`Payment recorded for ${settleTarget.party.name}! Cash/RTGS added to Cashbook.`);
      loadAll();
    } catch (err) {
      notify(err.message);
    }
  }

  const bookedCount = orders.filter((o) => o.order_stage === 'BOOKED').length;
  const inProgressCount = orders.filter((o) => o.order_stage === 'WITH_KARIGAR' || o.order_stage === 'WITH_SUPPLIER').length;
  const readyCount = orders.filter((o) => o.order_stage === 'READY').length;
  const totalAdvHeld = orders.reduce((s, o) => s + (Number(o.total_paid) || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="page-header">
        <div>
          <h1>
            Active Orders
            <InfoTip text="Track every custom order from customer booking → forwarded to karigar or supplier → received back ready → transferred to Tax Invoice. Completed orders move to the Completed tab so this list stays clean." />
          </h1>
          <p className="page-subtitle">Follow custom orders from booking to karigar/supplier, settlement, and final invoice.</p>
        </div>
      </div>

      {tab === 'ACTIVE' && (
        <div className="stats-grid">
          <div className="stat-card">
            <span className="stat-label">Booked (Not Sent)</span>
            <span className="stat-value">{bookedCount}</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">With Karigar / Supplier</span>
            <span className="stat-value">{inProgressCount}</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">Ready for Delivery</span>
            <span className="stat-value" style={{ color: 'var(--emerald)' }}>{readyCount}</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">Total Advance Held</span>
            <span className="stat-value" style={{ color: 'var(--gold-strong)' }}>{formatINR(totalAdvHeld, 0)}</span>
          </div>
        </div>
      )}

      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'ACTIVE'} className="tab-btn" onClick={() => setTab('ACTIVE')}>
          Active Orders
        </button>
        <button type="button" role="tab" aria-selected={tab === 'PAYABLES'} className="tab-btn" onClick={() => setTab('PAYABLES')}>
          Pay Karigar / Supplier
        </button>
        <button type="button" role="tab" aria-selected={tab === 'COMPLETED'} className="tab-btn" onClick={() => setTab('COMPLETED')}>
          Completed (Invoiced)
        </button>
      </div>

      {tab !== 'PAYABLES' ? (
        <section className="card">
          <div tabIndex={0} role="region" aria-label="Custom orders list" className="table-wrapper">
            <table className="erp-table responsive-stack">
              <thead>
                <tr>
                  <th>Booking</th>
                  <th>Customer & Order</th>
                  <th>Stage & Party</th>
                  <th className="num">Advance Held</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={5}>Loading orders...</td></tr>
                ) : orders.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                      {tab === 'ACTIVE'
                        ? 'No active custom orders right now. Create one under New Bill → Advance Order Booking.'
                        : 'No completed custom orders yet.'}
                    </td>
                  </tr>
                ) : orders.map((o) => {
                  const meta = STAGE_META[o.order_stage] || STAGE_META.BOOKED;
                  const first = o.items?.[0];
                  const totWt = (o.items || []).reduce((s, it) => s + (Number(it.net_weight) || 0), 0);
                  const expired = Boolean(o.booked_until_date && todayLocalDate() > o.booked_until_date && o.order_stage !== 'INVOICED');
                  return (
                    <tr key={o.id}>
                      <th>
                        <div>{o.bill_no}</div>
                        <div className="field-hint">{formatDate(o.bill_date)}</div>
                        {o.booked_until_date && o.order_stage !== 'INVOICED' && (
                          <div className="field-hint" style={{ color: expired ? 'var(--rose)' : undefined, fontWeight: expired ? 700 : 400 }}>
                            {expired ? `Rate expired ${formatDate(o.booked_until_date)}` : `Valid till ${formatDate(o.booked_until_date)}`}
                          </div>
                        )}
                      </th>
                      <td data-label="Customer & Order">
                        <strong>{o.customer_name}</strong>
                        {o.customer_phone && <span className="field-hint"> · {o.customer_phone}</span>}
                        <div style={{ fontSize: '0.84rem', marginTop: 2 }}>
                          {first ? `${first.item_name} (${first.metal_group} ${Number(first.purity_percent)}%)` : 'Custom Order'} · <strong>{formatWeight(totWt)}</strong>
                        </div>
                        {first && (
                          <div className="field-hint">Booked rate: {formatINR(first.rate_per_gram, 0)}/g</div>
                        )}
                      </td>
                      <td data-label="Stage">
                        <span className={`badge ${meta.cls}`}>{meta.label}</span>
                        {o.linked_repair && (
                          <div className="field-hint" style={{ marginTop: 3 }}>
                            Karigar: <strong>{o.linked_repair.karigar_name || 'In-house'}</strong> ({o.linked_repair.order_no})
                          </div>
                        )}
                        {o.linked_purchase && (
                          <div className="field-hint" style={{ marginTop: 3 }}>
                            Supplier: <strong>{o.linked_purchase.supplier_name}</strong> ({o.linked_purchase.receipt_no})
                          </div>
                        )}
                        {o.converted_invoice_no && (
                          <div className="field-hint" style={{ marginTop: 3 }}>
                            Invoice: <strong>{o.converted_invoice_no}</strong>
                          </div>
                        )}
                      </td>
                      <td data-label="Advance" className="num">
                        <strong>{formatINR(o.total_paid)}</strong>
                        {Number(o.old_gold_amount) > 0 && (
                          <div className="field-hint">Incl. Old Metal {formatINR(o.old_gold_amount, 0)}</div>
                        )}
                      </td>
                      <td data-label="Actions">
                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                          {o.order_stage === 'INVOICED' ? (
                            <>
                              {o.converted_invoice_id && (
                                <button type="button" className="btn btn-sm btn-primary" onClick={() => onPrintBill(o.converted_invoice_id)}>
                                  <Printer size={14} /> View {o.converted_invoice_no || 'Invoice'}
                                </button>
                              )}
                              <button type="button" className="btn btn-sm" onClick={() => onPrintBill(o.id)}>
                                Booking Slip
                              </button>
                            </>
                          ) : (
                            <>
                              {o.order_stage === 'BOOKED' && (
                                <>
                                  <button type="button" className="btn btn-sm" onClick={() => openForward(o)}>
                                    <Send size={14} /> Send Out
                                  </button>
                                  <button type="button" className="btn btn-sm" onClick={() => markReadyQuick(o)}>
                                    <CheckCircle2 size={14} /> Mark Ready
                                  </button>
                                </>
                              )}
                              {o.order_stage === 'WITH_KARIGAR' && o.linked_repair && (
                                <button type="button" className="btn btn-sm" onClick={() => openReceiveKarigar(o)}>
                                  <CheckCircle2 size={14} /> Receive (Wastage)
                                </button>
                              )}
                              {o.order_stage === 'WITH_SUPPLIER' && (
                                <button type="button" className="btn btn-sm" onClick={() => openReceiveSupplier(o)}>
                                  <CheckCircle2 size={14} /> Receive Receipt
                                </button>
                              )}
                              <button type="button" className="btn btn-sm btn-primary" onClick={() => onTransferBooking(o.id)}>
                                <ArrowRightCircle size={14} /> Transfer to Invoice
                              </button>
                              <button type="button" className="btn btn-sm" onClick={() => setPaymentsBooking(o)}>
                                <Wallet size={14} /> Payments
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => onWhatsApp({
                                  name: o.customer_name,
                                  phone: o.customer_phone || '',
                                  message: o.order_stage === 'READY'
                                    ? `Namaste ${o.customer_name} ji, your custom jewellery order ${o.bill_no} is READY for pickup at ${settings?.shopName || 'our showroom'}! Advance already received: ${formatINR(o.total_paid)}.`
                                    : `Namaste ${o.customer_name} ji, update from ${settings?.shopName || 'our showroom'} on your order ${o.bill_no}: status is ${meta.label}. Advance received: ${formatINR(o.total_paid)}.`,
                                })}
                              >
                                <MessageCircle size={14} style={{ color: '#15803d' }} />
                              </button>
                              <button type="button" className="btn btn-sm" onClick={() => onPrintBill(o.id)} title="Print Booking Slip">
                                <Printer size={14} />
                              </button>
                            </>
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
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1rem' }}>
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                Karigars
                <InfoTip text="Pay karigars in Fine Gold, Fine Silver, Cash, UPI, or RTGS/Bank. Cash/UPI/RTGS payments automatically record as an Expense in your Cashbook." />
              </h2>
              <button type="button" className="btn btn-sm" onClick={() => openAddParty('KARIGAR')}>
                <UserPlus size={14} /> Add Karigar
              </button>
            </div>
            <div className="table-wrapper">
              <table className="erp-table responsive-stack">
                <thead>
                  <tr>
                    <th>Karigar</th>
                    <th className="num">Gold Fine</th>
                    <th className="num">Silver Fine</th>
                    <th className="num">Labour Cash</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {karigars.length === 0 ? (
                    <tr><td colSpan={5} style={{ color: 'var(--text-muted)' }}>No karigars added yet (add in Repairs & Karigar).</td></tr>
                  ) : karigars.map((k) => (
                    <tr key={k.id}>
                      <th>
                        {k.name}
                        <div className="field-hint">{k.specialty || k.phone || ''}</div>
                      </th>
                      <td data-label="Gold Fine" className="num">{formatWeight(k.gold_fine_balance)}</td>
                      <td data-label="Silver Fine" className="num">{formatWeight(k.silver_fine_balance)}</td>
                      <td data-label="Labour Cash" className="num">{formatINR(k.cash_balance || 0)}</td>
                      <td data-label="Action">
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => openSettle('KARIGAR', k)}>
                          <IndianRupee size={13} /> Pay / Settle
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                Suppliers
                <InfoTip text="Pay suppliers in Fine Gold, Fine Silver, Cash, UPI, or RTGS/Bank. Cash/UPI/RTGS payments automatically record as an Expense in your Cashbook." />
              </h2>
              <button type="button" className="btn btn-sm" onClick={() => openAddParty('SUPPLIER')}>
                <UserPlus size={14} /> Add Supplier
              </button>
            </div>
            <div className="table-wrapper">
              <table className="erp-table responsive-stack">
                <thead>
                  <tr>
                    <th>Supplier</th>
                    <th className="num">Gold Fine</th>
                    <th className="num">Silver Fine</th>
                    <th className="num">Cash Due</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {suppliers.length === 0 ? (
                    <tr><td colSpan={5} style={{ color: 'var(--text-muted)' }}>No suppliers added yet (add in Receipts & Wastage).</td></tr>
                  ) : suppliers.map((s) => (
                    <tr key={s.id}>
                      <th>
                        {s.name}
                        <div className="field-hint">{s.city || s.phone || ''}</div>
                      </th>
                      <td data-label="Gold Fine" className="num">{formatWeight(s.metal_balance_gold_fine)}</td>
                      <td data-label="Silver Fine" className="num">{formatWeight(s.metal_balance_silver_fine)}</td>
                      <td data-label="Cash Due" className="num">{formatINR(s.cash_balance || 0)}</td>
                      <td data-label="Action">
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => openSettle('SUPPLIER', s)}>
                          <IndianRupee size={13} /> Pay / Settle
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Send Out Modal (Karigar or Supplier) */}
      <dialog ref={forwardDialog} onCancel={(e) => { e.preventDefault(); forwardDialog.current?.close(); }}>
        <div className="dialog-header">
          <h1>Send Order {activeOrder?.bill_no} Out</h1>
          <button type="button" className="btn btn-sm" onClick={() => forwardDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={submitForward}>
          <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div className="tabs" role="tablist">
              <button type="button" role="tab" aria-selected={forwardMode === 'KARIGAR'} className="tab-btn" onClick={() => setForwardMode('KARIGAR')}>
                Forward to Karigar
              </button>
              <button type="button" role="tab" aria-selected={forwardMode === 'SUPPLIER'} className="tab-btn" onClick={() => setForwardMode('SUPPLIER')}>
                Forward to Supplier
              </button>
            </div>
            {forwardMode === 'KARIGAR' ? (
              <div className="form-grid">
                <div className="field">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <label htmlFor="ao-k">Select Karigar</label>
                    <button type="button" className="btn btn-sm" style={{ padding: '0.12rem 0.45rem', fontSize: '0.74rem' }} onClick={() => openAddParty('KARIGAR')}>
                      <UserPlus size={12} /> Add
                    </button>
                  </div>
                  <select id="ao-k" value={forwardForm.karigar_id} onChange={(e) => setForwardForm({ ...forwardForm, karigar_id: e.target.value })}>
                    <option value="">In-house / Unassigned</option>
                    {karigars.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="ao-iss">Fine/Metal Issued (g)</label>
                  <input id="ao-iss" type="number" step="0.001" value={forwardForm.metal_issued_weight} onChange={(e) => setForwardForm({ ...forwardForm, metal_issued_weight: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="ao-imc">Issued Metal Purity</label>
                  <select id="ao-imc" value={forwardForm.issued_metal_code} onChange={(e) => setForwardForm({ ...forwardForm, issued_metal_code: e.target.value })}>
                    <option value="GOLD_999">Fine Gold (999 / 24K)</option>
                    <option value="GOLD_995">Gold Bullion (995 / 99.5%)</option>
                    <option value="SILVER_999">Fine Silver (999)</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="ao-wst">Expected Wastage %</label>
                  <input id="ao-wst" type="number" step="0.1" value={forwardForm.wastage_percent} onChange={(e) => setForwardForm({ ...forwardForm, wastage_percent: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="ao-due">Due Date</label>
                  <input id="ao-due" type="date" value={forwardForm.due_date} onChange={(e) => setForwardForm({ ...forwardForm, due_date: e.target.value })} />
                </div>
              </div>
            ) : (
              <div className="form-grid">
                <div className="field">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <label htmlFor="ao-sup">Select Supplier</label>
                    <button type="button" className="btn btn-sm" style={{ padding: '0.12rem 0.45rem', fontSize: '0.74rem' }} onClick={() => openAddParty('SUPPLIER')}>
                      <UserPlus size={12} /> Add
                    </button>
                  </div>
                  <select id="ao-sup" value={forwardForm.supplier_id} onChange={(e) => setForwardForm({ ...forwardForm, supplier_id: e.target.value })}>
                    <option value="">Other / Manual Name</option>
                    {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                {!forwardForm.supplier_id && (
                  <div className="field">
                    <label htmlFor="ao-sup-name">Supplier Name (auto-saves to DB)</label>
                    <input id="ao-sup-name" value={forwardForm.supplier_name} onChange={(e) => setForwardForm({ ...forwardForm, supplier_name: e.target.value })} placeholder="e.g. Balaji Ornaments" required />
                  </div>
                )}
              </div>
            )}
            <div className="field">
              <label htmlFor="ao-notes">Notes (Design / Size / Instructions)</label>
              <input id="ao-notes" value={forwardForm.notes} onChange={(e) => setForwardForm({ ...forwardForm, notes: e.target.value })} />
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => forwardDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Confirm Send</button>
          </div>
        </form>
      </dialog>

      {/* Receive from Karigar */}
      <dialog ref={receiveKarigarDialog} onCancel={(e) => { e.preventDefault(); receiveKarigarDialog.current?.close(); }}>
        <div className="dialog-header">
          <h1>Receive Finished Item — {activeOrder?.bill_no}</h1>
          <button type="button" className="btn btn-sm" onClick={() => receiveKarigarDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={submitReceiveKarigar}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="krec-g">Gross Weight Received (g)</label>
                <input id="krec-g" type="number" step="0.001" required value={kRecForm.metal_received_gross} onChange={(e) => setKRecForm({ ...kRecForm, metal_received_gross: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="krec-s">Stone Weight (g)</label>
                <input id="krec-s" type="number" step="0.001" value={kRecForm.stone_weight} onChange={(e) => setKRecForm({ ...kRecForm, stone_weight: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="krec-w">Wastage %</label>
                <input id="krec-w" type="number" step="0.1" value={kRecForm.wastage_percent} onChange={(e) => setKRecForm({ ...kRecForm, wastage_percent: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="krec-l">Karigar Labour Charge (₹)</label>
                <input id="krec-l" type="number" step="1" value={kRecForm.labour_charge} onChange={(e) => setKRecForm({ ...kRecForm, labour_charge: e.target.value })} />
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.75rem' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontWeight: 600, fontSize: '0.88rem' }}>
                <input
                  type="checkbox"
                  checked={kRecForm.add_to_inventory}
                  disabled={Boolean(activeOrder?.linked_repair?.inventory_added)}
                  onChange={(e) => setKRecForm({ ...kRecForm, add_to_inventory: e.target.checked })}
                />
                {activeOrder?.linked_repair?.inventory_added ? 'Already added to Showroom Stock ✓' : 'Also add finished item to Showroom Stock'}
              </label>
              {kRecForm.add_to_inventory && !activeOrder?.linked_repair?.inventory_added && (
                <select value={kRecForm.folder_id} onChange={(e) => setKRecForm({ ...kRecForm, folder_id: e.target.value })} aria-label="Folder">
                  <option value="">Folder: Auto / Unfiled</option>
                  {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              )}
            </div>
            <div className="field-hint" style={{ marginTop: '0.5rem' }}>
              Updates karigar’s fine metal & cash labour balances, logs in Karigar Ledger, and marks this order <strong>READY</strong>.
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => receiveKarigarDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save & Mark Ready</button>
          </div>
        </form>
      </dialog>

      {/* Receive from Supplier (Purchase Receipt linked to Order) */}
      <dialog ref={receiveSupplierDialog} onCancel={(e) => { e.preventDefault(); receiveSupplierDialog.current?.close(); }}>
        <div className="dialog-header">
          <h1>Supplier Receipt — {activeOrder?.bill_no}</h1>
          <button type="button" className="btn btn-sm" onClick={() => receiveSupplierDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={submitReceiveSupplier}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <label htmlFor="srec-sup">Supplier</label>
                  <button type="button" className="btn btn-sm" style={{ padding: '0.12rem 0.45rem', fontSize: '0.74rem' }} onClick={() => openAddParty('SUPPLIER')}>
                    <UserPlus size={12} /> Add
                  </button>
                </div>
                <select id="srec-sup" value={sRecForm.supplier_id} onChange={(e) => setSRecForm({ ...sRecForm, supplier_id: e.target.value })}>
                  <option value="">Direct Supplier</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="srec-g">Gross Weight (g)</label>
                <input id="srec-g" type="number" step="0.001" required value={sRecForm.gross_weight} onChange={(e) => setSRecForm({ ...sRecForm, gross_weight: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="srec-pur">Purity %</label>
                <input id="srec-pur" type="number" step="0.1" value={sRecForm.purity_percent} onChange={(e) => setSRecForm({ ...sRecForm, purity_percent: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="srec-w">Wastage %</label>
                <input id="srec-w" type="number" step="0.1" value={sRecForm.wastage_percent} onChange={(e) => setSRecForm({ ...sRecForm, wastage_percent: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="srec-lt">Labour Type</label>
                <select id="srec-lt" value={sRecForm.labour_type} onChange={(e) => setSRecForm({ ...sRecForm, labour_type: e.target.value })}>
                  <option value="PER_GRAM">Per Gram</option>
                  <option value="PER_KG">Per Kg</option>
                  <option value="FIXED">Fixed</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="srec-lr">Labour Rate (₹)</label>
                <input id="srec-lr" type="number" step="1" value={sRecForm.labour_rate} onChange={(e) => setSRecForm({ ...sRecForm, labour_rate: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="srec-h">HUID Charge (₹/pc)</label>
                <input id="srec-h" type="number" step="1" value={sRecForm.huid_rate} onChange={(e) => setSRecForm({ ...sRecForm, huid_rate: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="srec-sm">Settlement Mode</label>
                <select id="srec-sm" value={sRecForm.settlement_mode} onChange={(e) => setSRecForm({ ...sRecForm, settlement_mode: e.target.value })}>
                  <option value="FINE_LEDGER">Fine Metal Ledger + Cash Labour</option>
                  <option value="CASH">Full Cash / Bank</option>
                </select>
              </div>
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', marginTop: '0.75rem', fontSize: '0.88rem' }}>
              <input type="checkbox" checked={sRecForm.add_to_inventory} onChange={(e) => setSRecForm({ ...sRecForm, add_to_inventory: e.target.checked })} />
              Also add to Showroom Inventory (leave unchecked if delivering directly to customer)
            </label>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => receiveSupplierDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Receipt & Mark Ready</button>
          </div>
        </form>
      </dialog>

      {/* Pay / Settle Karigar or Supplier Modal */}
      <dialog ref={settleDialog} onCancel={(e) => { e.preventDefault(); settleDialog.current?.close(); }}>
        <div className="dialog-header">
          <h1>Pay {settleTarget?.type === 'KARIGAR' ? 'Karigar' : 'Supplier'} — {settleTarget?.party?.name}</h1>
          <button type="button" className="btn btn-sm" onClick={() => settleDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={submitSettle}>
          <div className="dialog-body">
            {settleTarget?.type === 'KARIGAR' && (
              <div className="field" style={{ marginBottom: '0.75rem' }}>
                <label htmlFor="stl-dir">Fine Metal Direction</label>
                <select id="stl-dir" value={settleForm.metal_direction} onChange={(e) => setSettleForm({ ...settleForm, metal_direction: e.target.value })}>
                  <option value="RETURNED">Karigar Returned Fine Metal to Me (- Balance, + My Vault)</option>
                  <option value="ISSUED">I Gave Fine Metal to Karigar (+ Balance, - My Vault)</option>
                </select>
              </div>
            )}
            <div className="form-grid">
              <div className="field">
                <label htmlFor="stl-gm">Gold Purity</label>
                <select id="stl-gm" value={settleForm.gold_metal_code} onChange={(e) => setSettleForm({ ...settleForm, gold_metal_code: e.target.value })}>
                  <option value="GOLD_999">Fine Gold (999 / 24K)</option>
                  <option value="GOLD_995">Gold Bullion (995)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="stl-g">Gold Paid / Returned (g)</label>
                <input id="stl-g" type="number" step="0.001" value={settleForm.gold_fine_paid} onChange={(e) => setSettleForm({ ...settleForm, gold_fine_paid: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="stl-s">Fine Silver Paid (g)</label>
                <input id="stl-s" type="number" step="0.001" value={settleForm.silver_fine_paid} onChange={(e) => setSettleForm({ ...settleForm, silver_fine_paid: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="stl-c">Cash / Bank / RTGS Amount (₹)</label>
                <input id="stl-c" type="number" step="1" value={settleForm.cash_paid} onChange={(e) => setSettleForm({ ...settleForm, cash_paid: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="stl-m">Payment Mode</label>
                <select id="stl-m" value={settleForm.payment_mode} onChange={(e) => setSettleForm({ ...settleForm, payment_mode: e.target.value })}>
                  <option value="RTGS">RTGS / NEFT</option>
                  <option value="BANK">Bank Transfer</option>
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                </select>
              </div>
              {settleForm.payment_mode !== 'CASH' && bankAccounts.length > 0 && (
                <div className="field">
                  <label htmlFor="stl-bk">Bank Account</label>
                  <select id="stl-bk" value={settleForm.bank_account_id} onChange={(e) => setSettleForm({ ...settleForm, bank_account_id: e.target.value })}>
                    <option value="">General / Unassigned Bank</option>
                    {bankAccounts.map((bk) => <option key={bk.id} value={bk.id}>{bk.bank_name}</option>)}
                  </select>
                </div>
              )}
              <div className="field">
                <label htmlFor="stl-d">Date</label>
                <input id="stl-d" type="date" value={settleForm.tx_date} onChange={(e) => setSettleForm({ ...settleForm, tx_date: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="stl-n">Note / UTR No.</label>
                <input id="stl-n" value={settleForm.notes} onChange={(e) => setSettleForm({ ...settleForm, notes: e.target.value })} placeholder="e.g. RTGS UTR..." />
              </div>
            </div>
            <div className="field-hint" style={{ marginTop: '0.6rem' }}>
              Any Cash, UPI, Bank, or RTGS amount is automatically logged as an Expense in your <strong>Cashbook</strong> and party ledger.
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => settleDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Record Payment</button>
          </div>
        </form>
      </dialog>

      <AdvancePaymentsModal
        booking={paymentsBooking}
        onUpdated={() => loadAll()}
        onPrintSlip={(id) => {
          setPaymentsBooking(null);
          onPrintBill(id);
        }}
        onClose={() => setPaymentsBooking(null)}
        notify={notify}
      />

      {/* Quick Add Supplier / Karigar Dialog */}
      <dialog ref={addPartyDialog} onCancel={(e) => { e.preventDefault(); addPartyDialog.current?.close(); }}>
        <div className="dialog-header">
          <h1>Add New {addPartyType === 'KARIGAR' ? 'Karigar' : 'Supplier'}</h1>
          <button type="button" className="btn btn-sm" onClick={() => addPartyDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={submitAddParty}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="np-name">{addPartyType === 'KARIGAR' ? 'Karigar' : 'Supplier'} Name *</label>
                <input id="np-name" required autoFocus value={newPartyForm.name} onChange={(e) => setNewPartyForm({ ...newPartyForm, name: e.target.value })} placeholder={addPartyType === 'KARIGAR' ? 'e.g. Suresh Soni' : 'e.g. Balaji Ornaments'} />
              </div>
              <div className="field">
                <label htmlFor="np-phone">Phone</label>
                <input id="np-phone" value={newPartyForm.phone} onChange={(e) => setNewPartyForm({ ...newPartyForm, phone: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="np-extra">{addPartyType === 'KARIGAR' ? 'Specialty' : 'City'}</label>
                <input id="np-extra" value={newPartyForm.extra} onChange={(e) => setNewPartyForm({ ...newPartyForm, extra: e.target.value })} />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => addPartyDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save {addPartyType === 'KARIGAR' ? 'Karigar' : 'Supplier'}</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
