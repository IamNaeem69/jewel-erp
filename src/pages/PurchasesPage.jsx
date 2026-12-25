import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, CheckCircle2, Download, Edit3, Eye, IndianRupee, PackagePlus, Plus, Printer, RotateCcw, Trash2, Users, X } from 'lucide-react';
import { api, formatDate, formatINR, formatWeight, todayLocalDate } from '../utils/format.js';
import AddReceiveStockModal from '../components/AddReceiveStockModal.jsx';
import InfoTip from '../components/InfoTip.jsx';

function calcPurchaseDue(p) {
  const isFine = (p.settlement_mode || 'FINE_LEDGER') === 'FINE_LEDGER';
  const isSilver = p.metal_group === 'SILVER';
  const totalGold = isFine && !isSilver ? Number(p.total_fine_payable || 0) : 0;
  const totalSilver = isFine && isSilver ? Number(p.total_fine_payable || 0) : 0;
  const totalCash = Number(p.cash_total || 0);
  const paidGold = Number(p.settled_gold_fine || 0);
  const paidSilver = Number(p.settled_silver_fine || 0);
  const paidCash = Number(p.settled_cash || 0);
  const dueGold = Math.max(0, Number((totalGold - paidGold).toFixed(3)));
  const dueSilver = Math.max(0, Number((totalSilver - paidSilver).toFixed(3)));
  const dueCash = Math.max(0, Number((totalCash - paidCash).toFixed(2)));
  const isSettled = (p.settlement_status === 'SETTLED') || (dueGold <= 0.002 && dueSilver <= 0.002 && dueCash <= 1);
  const hasPaid = paidGold > 0 || paidSilver > 0 || paidCash > 0;
  const status = isSettled ? 'SETTLED' : (hasPaid ? 'PARTIAL' : 'UNPAID');
  return { isFine, isSilver, totalGold, totalSilver, totalCash, paidGold, paidSilver, paidCash, dueGold, dueSilver, dueCash, status };
}

export default function PurchasesPage({ rates, settings, initialTab = 'RECEIPTS', notify }) {
  const [tab, setTab] = useState(initialTab === 'BILLS' ? 'BILLS' : 'RECEIPTS');
  const [purchases, setPurchases] = useState([]);
  const [allBills, setAllBills] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [karigars, setKarigars] = useState([]);
  const [folders, setFolders] = useState([]);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [unifiedOpen, setUnifiedOpen] = useState(false);

  const [billSearch, setBillSearch] = useState('');
  const [billKindFilter, setBillKindFilter] = useState('ALL');
  const [billBookFilter, setBillBookFilter] = useState('ALL');
  const [billStatusFilter, setBillStatusFilter] = useState('ALL');
  const [billFrom, setBillFrom] = useState('');
  const [billTo, setBillTo] = useState('');

  const [viewBill, setViewBill] = useState(null);
  const [editBill, setEditBill] = useState(null);
  const [editMeta, setEditMeta] = useState({ supplier_bill_no: '', book_type: 'INTERNAL', gst_amount: '0', notes: '' });
  const [editingSupId, setEditingSupId] = useState(null);
  const [returnTarget, setReturnTarget] = useState(null);
  const [returnForm, setReturnForm] = useState({ net_weight: '', pieces: '', tx_date: todayLocalDate(), reason: '' });
  const [bullionPayTarget, setBullionPayTarget] = useState(null);
  const [bullionPayForm, setBullionPayForm] = useState({ amount: '', payment_mode: 'BANK', bank_account_id: '', tx_date: todayLocalDate(), notes: '' });

  const supplierDialog = useRef(null);
  const settleDialog = useRef(null);
  const ledgerDialog = useRef(null);
  const viewBillDialog = useRef(null);
  const editMetaDialog = useRef(null);
  const returnDialog = useRef(null);
  const bullionPayDialog = useRef(null);

  useEffect(() => {
    setTab(initialTab === 'BILLS' ? 'BILLS' : 'RECEIPTS');
  }, [initialTab]);

  const [supForm, setSupForm] = useState({ name: '', phone: '', city: '', gstin: '', pan: '', state: '', address: '', notes: '' });
  const [settleTarget, setSettleTarget] = useState(null); // { kind: 'SUPPLIER' | 'PURCHASE', data, title, dueGold, dueSilver, dueCash, defaultRateGold, defaultRateSilver }
  const [settleMode, setSettleMode] = useState('METAL'); // 'METAL' | 'RATE_CUT' | 'CUSTOM'
  const [settleForm, setSettleForm] = useState({
    gold_metal_code: 'GOLD_999',
    gold_fine_paid: '0',
    silver_fine_paid: '0',
    cash_paid: '0',
    rate_cut_gold_10g: '',
    rate_cut_silver_10g: '',
    rate_cut_gold_g: '0',
    rate_cut_silver_g: '0',
    payment_mode: 'BANK',
    bank_account_id: '',
    tx_date: todayLocalDate(),
    notes: '',
  });
  const [ledgerData, setLedgerData] = useState(null);

  const gold24Rate = Number(rates.find((r) => r.metal_code === 'GOLD_24K')?.rate_per_10g || 0);
  const silver999Rate = Number(rates.find((r) => r.metal_code === 'SILVER_999')?.rate_per_10g || 0);

  async function load() {
    const [p, ab, s, f, k, b] = await Promise.all([
      api('/api/purchases'),
      api('/api/purchase-bills'),
      api('/api/suppliers'),
      api('/api/inventory/folders'),
      api('/api/karigars'),
      api('/api/bank-accounts'),
    ]);
    setPurchases(p);
    setAllBills(ab);
    setSuppliers(s);
    setFolders(f);
    setKarigars(k);
    setBankAccounts(b);
  }

  useEffect(() => {
    load();
  }, []);

  const summary = useMemo(() => {
    let supGold = 0;
    let supSilver = 0;
    let supCash = 0;
    for (const s of suppliers) {
      supGold += Math.max(0, Number(s.metal_balance_gold_fine || 0));
      supSilver += Math.max(0, Number(s.metal_balance_silver_fine || 0));
      supCash += Math.max(0, Number(s.cash_balance || 0));
    }
    let directGold = 0;
    let directSilver = 0;
    let directCash = 0;
    let unpaidCount = 0;
    for (const p of purchases) {
      const due = calcPurchaseDue(p);
      if (due.status !== 'SETTLED') unpaidCount += 1;
      if (!p.supplier_id && !p.karigar_id) {
        directGold += due.dueGold;
        directSilver += due.dueSilver;
        directCash += due.dueCash;
      }
    }
    const totalGold = supGold + directGold;
    const totalSilver = supSilver + directSilver;
    const totalCash = supCash + directCash;
    const goldValue = (totalGold * gold24Rate) / 10;
    const silverValue = (totalSilver * silver999Rate) / 10;
    return {
      totalGold,
      totalSilver,
      totalCash,
      directCount: purchases.filter((p) => !p.supplier_id && !p.karigar_id && calcPurchaseDue(p).status !== 'SETTLED').length,
      unpaidCount,
      goldValue,
      silverValue,
      estTotal: totalCash + goldValue + silverValue,
    };
  }, [suppliers, purchases, gold24Rate, silver999Rate]);

  function openSettleSupplier(s) {
    const dueGold = Math.max(0, Number(s.metal_balance_gold_fine || 0));
    const dueSilver = Math.max(0, Number(s.metal_balance_silver_fine || 0));
    const dueCash = Math.max(0, Number(s.cash_balance || 0));
    const hasMetal = dueGold > 0 || dueSilver > 0;
    setSettleTarget({
      kind: 'SUPPLIER',
      data: s,
      title: `Pay / Settle Supplier — ${s.name}`,
      dueGold,
      dueSilver,
      dueCash,
      defaultRateGold: gold24Rate,
      defaultRateSilver: silver999Rate,
    });
    setSettleMode(hasMetal ? 'METAL' : 'CUSTOM');
    setSettleForm({
      gold_metal_code: 'GOLD_999',
      gold_fine_paid: dueGold > 0 ? String(dueGold) : '0',
      silver_fine_paid: dueSilver > 0 ? String(dueSilver) : '0',
      cash_paid: dueCash > 0 ? String(dueCash) : '0',
      rate_cut_gold_10g: String(gold24Rate || ''),
      rate_cut_silver_10g: String(silver999Rate || ''),
      rate_cut_gold_g: '0',
      rate_cut_silver_g: '0',
      payment_mode: 'BANK',
      bank_account_id: bankAccounts[0]?.id ? String(bankAccounts[0].id) : '',
      tx_date: todayLocalDate(),
      notes: '',
    });
    settleDialog.current?.showModal();
  }

  function openSettlePurchase(p) {
    const due = calcPurchaseDue(p);
    const refRateGold = Number(p.fine_rate_per_10g || 0) > 0 && p.metal_group === 'GOLD'
      ? Number(p.fine_rate_per_10g)
      : gold24Rate;
    const refRateSilver = Number(p.fine_rate_per_10g || 0) > 0 && p.metal_group === 'SILVER'
      ? Number(p.fine_rate_per_10g)
      : silver999Rate;
    setSettleTarget({
      kind: 'PURCHASE',
      data: p,
      title: `Pay Receipt ${p.receipt_no} — ${p.supplier_name}`,
      dueGold: due.dueGold,
      dueSilver: due.dueSilver,
      dueCash: due.dueCash,
      defaultRateGold: refRateGold,
      defaultRateSilver: refRateSilver,
    });
    setSettleMode(due.dueGold > 0 || due.dueSilver > 0 ? 'METAL' : 'CUSTOM');
    setSettleForm({
      gold_metal_code: 'GOLD_999',
      gold_fine_paid: due.dueGold > 0 ? String(due.dueGold) : '0',
      silver_fine_paid: due.dueSilver > 0 ? String(due.dueSilver) : '0',
      cash_paid: due.dueCash > 0 ? String(due.dueCash) : '0',
      rate_cut_gold_10g: String(refRateGold || ''),
      rate_cut_silver_10g: String(refRateSilver || ''),
      rate_cut_gold_g: '0',
      rate_cut_silver_g: '0',
      payment_mode: 'BANK',
      bank_account_id: bankAccounts[0]?.id ? String(bankAccounts[0].id) : '',
      tx_date: todayLocalDate(),
      notes: '',
    });
    settleDialog.current?.showModal();
  }

  function applyQuickMode(mode) {
    if (!settleTarget) return;
    setSettleMode(mode);
    const gRate = Number(settleForm.rate_cut_gold_10g || settleTarget.defaultRateGold || gold24Rate);
    const sRate = Number(settleForm.rate_cut_silver_10g || settleTarget.defaultRateSilver || silver999Rate);
    if (mode === 'METAL') {
      setSettleForm((prev) => ({
        ...prev,
        gold_fine_paid: settleTarget.dueGold > 0 ? String(settleTarget.dueGold) : '0',
        silver_fine_paid: settleTarget.dueSilver > 0 ? String(settleTarget.dueSilver) : '0',
        cash_paid: settleTarget.dueCash > 0 ? String(settleTarget.dueCash) : '0',
        rate_cut_gold_g: '0',
        rate_cut_silver_g: '0',
      }));
    } else if (mode === 'RATE_CUT') {
      const goldCash = (settleTarget.dueGold * gRate) / 10;
      const silCash = (settleTarget.dueSilver * sRate) / 10;
      const total = Math.round((goldCash + silCash + settleTarget.dueCash) * 100) / 100;
      setSettleForm((prev) => ({
        ...prev,
        gold_fine_paid: '0',
        silver_fine_paid: '0',
        rate_cut_gold_g: settleTarget.dueGold > 0 ? String(settleTarget.dueGold) : '0',
        rate_cut_silver_g: settleTarget.dueSilver > 0 ? String(settleTarget.dueSilver) : '0',
        rate_cut_gold_10g: String(gRate || ''),
        rate_cut_silver_10g: String(sRate || ''),
        cash_paid: String(total),
      }));
    } else {
      // Split: start with 0 metal paid and pre-fill remaining gold/silver to settle in ₹ at current rate
      const goldCash = (settleTarget.dueGold * gRate) / 10;
      const silCash = (settleTarget.dueSilver * sRate) / 10;
      const total = Math.round((goldCash + silCash + settleTarget.dueCash) * 100) / 100;
      setSettleForm((prev) => ({
        ...prev,
        gold_fine_paid: '0',
        silver_fine_paid: '0',
        rate_cut_gold_g: settleTarget.dueGold > 0 ? String(settleTarget.dueGold) : '0',
        rate_cut_silver_g: settleTarget.dueSilver > 0 ? String(settleTarget.dueSilver) : '0',
        rate_cut_gold_10g: String(gRate || ''),
        rate_cut_silver_10g: String(sRate || ''),
        cash_paid: String(total),
      }));
    }
  }

  function updateSplitMetal(patch) {
    setSettleForm((prev) => {
      const next = { ...prev, ...patch };
      if (settleMode === 'SPLIT' && settleTarget) {
        const gGross = Number(next.gold_fine_paid || 0);
        const gFine = next.gold_metal_code === 'GOLD_995' ? gGross * 0.995 : gGross;
        const sFine = Number(next.silver_fine_paid || 0);
        const remG = Math.max(0, Number((settleTarget.dueGold - gFine).toFixed(3)));
        const remS = Math.max(0, Number((settleTarget.dueSilver - sFine).toFixed(3)));
        next.rate_cut_gold_g = String(remG);
        next.rate_cut_silver_g = String(remS);
        const gRate = Number(next.rate_cut_gold_10g || 0);
        const sRate = Number(next.rate_cut_silver_10g || 0);
        const extraCash = settleTarget.dueCash || 0;
        next.cash_paid = String(Math.round((((remG * gRate) / 10) + ((remS * sRate) / 10) + extraCash) * 100) / 100);
      }
      return next;
    });
  }

  function updateRateCutField(patch) {
    setSettleForm((prev) => {
      const next = { ...prev, ...patch };
      const gGrams = Number(next.rate_cut_gold_g || 0);
      const sGrams = Number(next.rate_cut_silver_g || 0);
      const gRate = Number(next.rate_cut_gold_10g || 0);
      const sRate = Number(next.rate_cut_silver_10g || 0);
      const extraCash = settleTarget ? settleTarget.dueCash : 0;
      next.cash_paid = String(Math.round((((gGrams * gRate) / 10) + ((sGrams * sRate) / 10) + extraCash) * 100) / 100);
      return next;
    });
  }

  const settlePreview = useMemo(() => {
    if (!settleTarget) return null;
    const goldGross = Number(settleForm.gold_fine_paid || 0);
    const goldFineEq = settleForm.gold_metal_code === 'GOLD_995' ? goldGross * 0.995 : goldGross;
    const silPaid = Number(settleForm.silver_fine_paid || 0);
    const cashPaid = Number(settleForm.cash_paid || 0);
    const usesRateCut = settleMode === 'RATE_CUT' || settleMode === 'SPLIT';
    const rcGold = usesRateCut ? Number(settleForm.rate_cut_gold_g || 0) : 0;
    const rcSil = usesRateCut ? Number(settleForm.rate_cut_silver_g || 0) : 0;
    const rcGoldAmt = (rcGold * Number(settleForm.rate_cut_gold_10g || 0)) / 10;
    const rcSilAmt = (rcSil * Number(settleForm.rate_cut_silver_10g || 0)) / 10;
    const rcTotalAmt = rcGoldAmt + rcSilAmt;

    const remGold = Number((settleTarget.dueGold - goldFineEq - rcGold).toFixed(3));
    const remSilver = Number((settleTarget.dueSilver - silPaid - rcSil).toFixed(3));
    const cashToCharges = rcTotalAmt > 0 ? Math.max(0, cashPaid - rcTotalAmt) : cashPaid;
    const remCash = Number((settleTarget.dueCash - cashToCharges).toFixed(2));
    return { goldFineEq, rcGold, rcSil, rcGoldAmt, rcSilAmt, rcTotalAmt, remGold, remSilver, remCash };
  }, [settleTarget, settleForm, settleMode]);

  async function saveSettle(e) {
    e.preventDefault();
    if (!settleTarget) return;
    const isRateCut = settleMode === 'RATE_CUT' || settleMode === 'SPLIT';
    const rcGold = isRateCut ? Number(settleForm.rate_cut_gold_g || 0) : 0;
    const rcSil = isRateCut ? Number(settleForm.rate_cut_silver_g || 0) : 0;
    const rcAmount = isRateCut
      ? Number((((rcGold * Number(settleForm.rate_cut_gold_10g || 0)) / 10) + ((rcSil * Number(settleForm.rate_cut_silver_10g || 0)) / 10)).toFixed(2))
      : 0;

    const payload = {
      gold_metal_code: settleForm.gold_metal_code,
      gold_fine_paid: Number(settleForm.gold_fine_paid || 0),
      silver_fine_paid: Number(settleForm.silver_fine_paid || 0),
      cash_paid: Number(settleForm.cash_paid || 0),
      cash_converted_gold_fine: rcGold,
      cash_converted_silver_fine: rcSil,
      cash_converted_amount: rcAmount,
      payment_mode: settleForm.payment_mode,
      bank_account_id: settleForm.payment_mode !== 'CASH' && settleForm.bank_account_id ? Number(settleForm.bank_account_id) : null,
      tx_date: settleForm.tx_date || todayLocalDate(),
      notes: settleForm.notes,
    };

    try {
      if (settleTarget.kind === 'PURCHASE') {
        await api(`/api/purchases/${settleTarget.data.id}/settle`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify(`Payment recorded for ${settleTarget.data.receipt_no}.`);
      } else {
        await api(`/api/suppliers/${settleTarget.data.id}/settle`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify(`Payment recorded for ${settleTarget.data.name}.`);
      }
      settleDialog.current?.close();
      setSettleTarget(null);
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  function openEditSupplier(s) {
    setEditingSupId(s.id);
    setSupForm({
      name: s.name || '',
      phone: s.phone || '',
      city: s.city || '',
      gstin: s.gstin || '',
      pan: s.pan || '',
      state: s.state || '',
      address: s.address || '',
      notes: s.notes || '',
    });
    supplierDialog.current?.showModal();
  }

  async function deleteSupplier(s) {
    if (!window.confirm(`Delete supplier "${s.name}"?`)) return;
    try {
      await api(`/api/suppliers/${s.id}`, { method: 'DELETE' });
      notify(`Deleted supplier "${s.name}".`);
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  async function saveSupplier(e) {
    e.preventDefault();
    try {
      if (editingSupId) {
        await api(`/api/suppliers/${editingSupId}`, { method: 'PUT', body: JSON.stringify(supForm) });
        notify(`Updated supplier "${supForm.name}".`);
      } else {
        const created = await api('/api/suppliers', { method: 'POST', body: JSON.stringify(supForm) });
        setSuppliers((prev) => [created, ...prev]);
        notify(`Supplier "${created.name}" saved!`);
      }
      setEditingSupId(null);
      setSupForm({ name: '', phone: '', city: '', gstin: '', pan: '', state: '', address: '', notes: '' });
      supplierDialog.current?.close();
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  function openReturnPurchase(p) {
    setReturnTarget(p);
    setReturnForm({ net_weight: String(p.net_weight || ''), pieces: String(p.pieces || 1), tx_date: todayLocalDate(), reason: '' });
    returnDialog.current?.showModal();
  }

  async function saveReturnPurchase(e) {
    e.preventDefault();
    if (!returnTarget) return;
    try {
      await api(`/api/purchases/${returnTarget.id}/return`, {
        method: 'POST',
        body: JSON.stringify({
          net_weight: Number(returnForm.net_weight || 0),
          pieces: Number(returnForm.pieces || 0),
          tx_date: returnForm.tx_date,
          reason: returnForm.reason,
        }),
      });
      returnDialog.current?.close();
      setReturnTarget(null);
      notify('Returned to supplier! Balance and stock updated.');
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  function openPayBullion(b) {
    setBullionPayTarget(b);
    setBullionPayForm({
      amount: String(b.cash_total || ''),
      payment_mode: 'BANK',
      bank_account_id: bankAccounts[0]?.id ? String(bankAccounts[0].id) : '',
      tx_date: todayLocalDate(),
      notes: '',
    });
    bullionPayDialog.current?.showModal();
  }

  async function savePayBullion(e) {
    e.preventDefault();
    if (!bullionPayTarget) return;
    try {
      await api(`/api/metal-ledger/${bullionPayTarget.raw_id}/settle`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(bullionPayForm.amount || 0),
          payment_mode: bullionPayForm.payment_mode,
          bank_account_id: bullionPayForm.payment_mode !== 'CASH' && bullionPayForm.bank_account_id ? Number(bullionPayForm.bank_account_id) : null,
          tx_date: bullionPayForm.tx_date,
          notes: bullionPayForm.notes,
        }),
      });
      bullionPayDialog.current?.close();
      setBullionPayTarget(null);
      notify('Bullion bill marked paid! Cashbook & supplier balance updated.');
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  async function openSupplierLedger(s) {
    try {
      const data = await api(`/api/suppliers/${s.id}/ledger`);
      setLedgerData(data);
      ledgerDialog.current?.showModal();
    } catch (err) {
      notify(err.message);
    }
  }

  const filteredBills = useMemo(() => {
    const q = billSearch.trim().toLowerCase();
    return allBills.filter((b) => {
      if (billKindFilter !== 'ALL' && b.bill_kind !== billKindFilter) return false;
      if (billBookFilter !== 'ALL' && (b.book_type || 'INTERNAL') !== billBookFilter) return false;
      const st = b.bill_kind === 'BULLION' ? (b.settlement_status || 'SETTLED') : calcPurchaseDue(b).status;
      if (billStatusFilter !== 'ALL' && st !== billStatusFilter) return false;
      if (billFrom && (b.bill_date || '') < billFrom) return false;
      if (billTo && (b.bill_date || '') > billTo) return false;
      if (q) {
        const hay = `${b.bill_no} ${b.supplier_bill_no || ''} ${b.supplier_name || ''} ${b.item_desc || ''} ${b.huid_codes || ''} ${b.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allBills, billSearch, billKindFilter, billBookFilter, billStatusFilter, billFrom, billTo]);

  const billTotals = useMemo(() => {
    let fineGold = 0;
    let fineSilver = 0;
    let totalInr = 0;
    let gstInr = 0;
    let pendingInr = 0;
    for (const b of filteredBills) {
      if (b.metal_group === 'SILVER') fineSilver += Number(b.total_fine_payable || 0);
      else fineGold += Number(b.total_fine_payable || 0);
      totalInr += Number(b.cash_total || 0);
      gstInr += Number(b.gst_amount || 0);
      if (b.bill_kind === 'JEWELLERY') {
        pendingInr += calcPurchaseDue(b).dueCash;
      } else if (b.settlement_status !== 'SETTLED') {
        pendingInr += Number(b.cash_total || 0);
      }
    }
    return { count: filteredBills.length, fineGold, fineSilver, totalInr, gstInr, pendingInr };
  }, [filteredBills]);

  function openViewBill(b) {
    setViewBill(b);
    viewBillDialog.current?.showModal();
  }

  function openEditBillMeta(b) {
    setEditBill(b);
    setEditMeta({
      supplier_bill_no: b.supplier_bill_no || '',
      book_type: b.book_type || 'INTERNAL',
      taxable_value: String(b.taxable_value || b.cash_total || 0),
      gst_mode: b.gst_mode || 'CGST_SGST',
      gst_rate: String(b.gst_rate || settings?.gstRate || 3),
      gst_amount: String(b.gst_amount || 0),
      notes: b.notes || '',
    });
    editMetaDialog.current?.showModal();
  }

  async function saveEditBillMeta(e) {
    e.preventDefault();
    if (!editBill) return;
    try {
      await api(`/api/purchases/${editBill.id}/meta`, {
        method: 'PUT',
        body: JSON.stringify({
          supplier_bill_no: editMeta.supplier_bill_no,
          book_type: editMeta.book_type,
          taxable_value: Number(editMeta.taxable_value || 0),
          gst_mode: editMeta.gst_mode,
          gst_rate: Number(editMeta.gst_rate || 0),
          gst_amount: editMeta.book_type === 'GST' ? editMeta.gst_amount : 0,
          notes: editMeta.notes,
        }),
      });
      editMetaDialog.current?.close();
      setEditBill(null);
      notify('Purchase bill GST details updated!');
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  function exportBillsCsv() {
    const headers = ['Ref No', 'Supplier Bill No', 'Date', 'Type', 'Book', 'Supplier', 'Supplier GSTIN', 'Supplier State', 'Item', 'Metal', 'Net Wt (g)', 'Purity %', 'Wastage %', 'Fine Wt (g)', 'Taxable Value (INR)', 'CGST (INR)', 'SGST (INR)', 'IGST (INR)', 'Total GST (INR)', 'Bill Amount (INR)', 'Status', 'Notes'];
    const rows = filteredBills.map((b) => {
      const st = b.bill_kind === 'BULLION' ? (b.settlement_status || 'SETTLED') : calcPurchaseDue(b).status;
      return [
        b.bill_no,
        b.supplier_bill_no || '',
        b.bill_date || '',
        b.bill_kind,
        b.book_type === 'GST' ? 'GST' : 'Non-GST',
        b.supplier_name || '',
        b.supplier_gstin || '',
        b.supplier_state || '',
        b.item_desc || '',
        b.metal_group || '',
        Number(b.net_weight || 0).toFixed(3),
        b.purity_percent ?? '',
        b.wastage_percent ?? 0,
        Number(b.total_fine_payable || 0).toFixed(3),
        Number(b.taxable_value || 0).toFixed(2),
        Number(b.cgst_amount || 0).toFixed(2),
        Number(b.sgst_amount || 0).toFixed(2),
        Number(b.igst_amount || 0).toFixed(2),
        Number(b.gst_amount || 0).toFixed(2),
        Number(b.cash_total || 0).toFixed(2),
        Number(b.gst_amount || 0).toFixed(2),
        st,
        (b.notes || '').replaceAll('\n', ' '),
      ];
    });
    const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `purchase-bills-${todayLocalDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="page-header">
        <div>
          <h1>
            {tab === 'BILLS' ? 'Saved Purchase Bills' : 'Jewellery Receipts & Wastage'}
            <InfoTip text={tab === 'BILLS' ? 'Complete register of all incoming Purchase Bills — both Jewellery Lots from suppliers/karigars (PUR-) and Bullion Purchases (BUL-). Filter by GST vs Non-GST, add Supplier Invoice Numbers, print Purchase Vouchers, or export CSV for your CA.' : 'Record supplier stock received with actual purity + wastage % (touch), labour charges, and HUID charges. Shows exact Fine Gold, Fine Silver, and Cash / Bank / RTGS balances to pay.'} />
          </h1>
          <p className="page-subtitle">
            {tab === 'BILLS'
              ? 'All saved purchase bills & bullion vouchers from wholesalers, karigars & dealers.'
              : <>Every incoming lot tracks <strong>Purity + Wastage = Total Fine Payable</strong> and lets you settle in <strong>Fine Metal, Cash, or RTGS</strong>.</>}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={() => supplierDialog.current?.showModal()}>
            <Users size={16} /> Add Supplier
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setUnifiedOpen(true)}>
            <PackagePlus size={16} /> Add / Receive Stock
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'RECEIPTS' ? 'btn-primary' : ''}`}
          onClick={() => setTab('RECEIPTS')}
        >
          Receipts & Supplier Balances ({purchases.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'BILLS' ? 'btn-primary' : ''}`}
          onClick={() => setTab('BILLS')}
        >
          Saved Purchase Bills ({allBills.length})
        </button>
      </div>

      {tab === 'BILLS' ? (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-label">Purchase Bills</div>
              <div className="stat-value">{billTotals.count}</div>
              <div className="stat-hint">Jewellery lots + bullion vouchers</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Total Gold Fine</div>
              <div className="stat-value" style={{ color: 'var(--gold-strong)' }}>{formatWeight(billTotals.fineGold)}</div>
              <div className="stat-hint">Fine weight across shown bills</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Total Silver Fine</div>
              <div className="stat-value">{formatWeight(billTotals.fineSilver)}</div>
              <div className="stat-hint">Fine silver across shown bills</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Bill Value (₹)</div>
              <div className="stat-value">{formatINR(billTotals.totalInr)}</div>
              <div className="stat-hint">
                {billTotals.gstInr > 0 ? `Incl. GST ${formatINR(billTotals.gstInr)} · ` : ''}Pending ₹{Math.round(billTotals.pendingInr).toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          <section className="card">
            <div className="card-header" style={{ flexWrap: 'wrap', gap: '0.6rem' }}>
              <h2 className="card-title">Purchase Bill Register (Jewellery & Bullion)</h2>
              <button type="button" className="btn btn-sm" onClick={exportBillsCsv}>
                <Download size={14} /> Export CSV (CA)
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.9rem', alignItems: 'center' }}>
              <input
                type="search"
                value={billSearch}
                onChange={(e) => setBillSearch(e.target.value)}
                placeholder="Search bill no, supplier bill no, supplier, item, HUID..."
                style={{ flex: '1 1 230px', padding: '0.42rem 0.65rem', borderRadius: 8, border: '1px solid var(--border-strong)' }}
              />
              <select value={billKindFilter} onChange={(e) => setBillKindFilter(e.target.value)} aria-label="Filter by bill type">
                <option value="ALL">All Types</option>
                <option value="JEWELLERY">Jewellery Lots</option>
                <option value="BULLION">Bullion Purchases</option>
              </select>
              <select value={billBookFilter} onChange={(e) => setBillBookFilter(e.target.value)} aria-label="Filter by book">
                <option value="ALL">All Books</option>
                <option value="GST">GST Bills</option>
                <option value="INTERNAL">Non-GST / Cash</option>
              </select>
              <select value={billStatusFilter} onChange={(e) => setBillStatusFilter(e.target.value)} aria-label="Filter by status">
                <option value="ALL">All Status</option>
                <option value="UNPAID">Unpaid</option>
                <option value="PARTIAL">Partial</option>
                <option value="SETTLED">Settled</option>
              </select>
              <input type="date" value={billFrom} onChange={(e) => setBillFrom(e.target.value)} aria-label="From date" />
              <input type="date" value={billTo} onChange={(e) => setBillTo(e.target.value)} aria-label="To date" />
            </div>

            <div tabIndex={0} role="region" aria-label="Saved purchase bills" className="table-wrapper">
              <table className="erp-table responsive-stack">
                <thead>
                  <tr>
                    <th>Bill / Ref No</th>
                    <th>Supplier Bill No</th>
                    <th>Date</th>
                    <th>Type / Book</th>
                    <th>Supplier</th>
                    <th>Particulars</th>
                    <th className="num">Fine Wt</th>
                    <th className="num">Amount (₹)</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBills.length === 0 ? (
                    <tr>
                      <td colSpan={10} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1rem' }}>
                        No purchase bills match your filters.
                      </td>
                    </tr>
                  ) : filteredBills.map((b) => {
                    const due = b.bill_kind === 'JEWELLERY' ? calcPurchaseDue(b) : { status: b.settlement_status || 'SETTLED' };
                    return (
                      <tr key={b.id}>
                        <th>{b.bill_no}</th>
                        <td data-label="Supplier Bill No">
                          {b.supplier_bill_no ? <strong>{b.supplier_bill_no}</strong> : <span className="field-hint">—</span>}
                        </td>
                        <td data-label="Date">{formatDate(b.bill_date)}</td>
                        <td data-label="Type / Book">
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'flex-start' }}>
                            <span className={`badge ${b.bill_kind === 'BULLION' ? 'badge-indigo' : 'badge-gold'}`}>
                              {b.bill_kind === 'BULLION' ? 'Bullion' : 'Jewellery'}
                            </span>
                            <span className={`badge ${b.book_type === 'GST' ? 'badge-green' : 'badge-silver'}`}>
                              {b.book_type === 'GST' ? 'GST Bill' : 'Non-GST'}
                            </span>
                          </div>
                        </td>
                        <td data-label="Supplier">{b.supplier_name}</td>
                        <td data-label="Particulars">
                          {b.item_desc}
                          <div className="field-hint">
                            Net {formatWeight(b.net_weight)} · {b.purity_percent}%
                            {Number(b.wastage_percent || 0) > 0 ? ` + ${b.wastage_percent}% was` : ''}
                          </div>
                        </td>
                        <td data-label="Fine Wt" className="num"><strong>{formatWeight(b.total_fine_payable)}</strong></td>
                        <td data-label="Amount" className="num">
                          <strong>{formatINR(b.cash_total)}</strong>
                          {Number(b.gst_amount || 0) > 0 && <div className="field-hint">GST {formatINR(b.gst_amount)}</div>}
                        </td>
                        <td data-label="Status">
                          <span className={`badge ${due.status === 'SETTLED' ? 'badge-green' : due.status === 'PARTIAL' ? 'badge-amber' : 'badge-red'}`}>
                            {due.status}
                          </span>
                        </td>
                        <td data-label="Actions">
                          <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                            <button type="button" className="btn btn-sm" onClick={() => openViewBill(b)} title="View / Print Purchase Voucher">
                              <Eye size={13} /> View
                            </button>
                            {b.bill_kind === 'JEWELLERY' && (
                              <button type="button" className="btn btn-sm" onClick={() => openEditBillMeta(b)} title="Add Supplier Bill No / GST">
                                <Edit3 size={13} />
                              </button>
                            )}
                            {b.bill_kind === 'JEWELLERY' && due.status !== 'SETTLED' && (
                              <button type="button" className="btn btn-sm btn-primary" onClick={() => openSettlePurchase(b)} title="Pay / Settle">
                                <IndianRupee size={13} /> Pay
                              </button>
                            )}
                            {b.bill_kind === 'BULLION' && due.status !== 'SETTLED' && (
                              <button type="button" className="btn btn-sm btn-primary" onClick={() => openPayBullion(b)} title="Pay this bullion credit bill">
                                <IndianRupee size={13} /> Pay
                              </button>
                            )}
                            {b.bill_kind === 'JEWELLERY' && Number(b.net_weight) > 0 && (
                              <button type="button" className="btn btn-sm" onClick={() => openReturnPurchase(b)} title="Return to Supplier">
                                <RotateCcw size={13} />
                              </button>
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
        </>
      ) : (
      <>

      {/* Live Settlement Summary KPIs */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">Fine Gold to Pay</div>
          <div className="stat-value" style={{ color: 'var(--gold-strong)' }}>{formatWeight(summary.totalGold)}</div>
          <div className="stat-hint">
            {summary.totalGold > 0 && gold24Rate > 0 ? `≈ ${formatINR(summary.goldValue, 0)} @ 24K rate` : 'All gold balances clear'}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Fine Silver to Pay</div>
          <div className="stat-value">{formatWeight(summary.totalSilver)}</div>
          <div className="stat-hint">
            {summary.totalSilver > 0 && silver999Rate > 0 ? `≈ ${formatINR(summary.silverValue, 0)} @ 999 rate` : 'All silver balances clear'}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Cash / Bank / RTGS to Pay</div>
          <div className="stat-value" style={{ color: summary.totalCash > 0 ? 'var(--rose)' : 'var(--emerald)' }}>
            {formatINR(summary.totalCash)}
          </div>
          <div className="stat-hint">
            Cash bills, labour & HUID charges{summary.directCount > 0 ? ` (incl. ${summary.directCount} direct)` : ''}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Est. Total Settlement</div>
          <div className="stat-value">{formatINR(summary.estTotal, 0)}</div>
          <div className="stat-hint">{summary.unpaidCount} unpaid / partial receipt(s)</div>
        </div>
      </div>

      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Supplier Metal & Cash Balances</h2>
        </div>
        <div tabIndex={0} role="region" aria-label="Supplier balances" className="table-wrapper">
          <table className="erp-table responsive-stack">
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Phone / City</th>
                <th className="num">Gold Fine Payable</th>
                <th className="num">Silver Fine Payable</th>
                <th className="num">Cash / RTGS Payable</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {suppliers.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1rem' }}>
                    No named suppliers yet. Add a supplier above, or settle any Direct Supplier receipt directly in the table below.
                  </td>
                </tr>
              ) : suppliers.map((s) => {
                const gBal = Number(s.metal_balance_gold_fine || 0);
                const sBal = Number(s.metal_balance_silver_fine || 0);
                const cBal = Number(s.cash_balance || 0);
                const hasDue = gBal > 0.002 || sBal > 0.002 || cBal > 1;
                return (
                  <tr key={s.id}>
                    <th>
                      {s.name}
                      {s.gstin && <div className="field-hint">GSTIN: {s.gstin}</div>}
                    </th>
                    <td data-label="Contact">
                      {s.phone || '—'} · {s.city || '—'}
                      {s.state && <div className="field-hint">{s.state}</div>}
                    </td>
                    <td data-label="Gold Fine" className="num">
                      <span className="badge badge-gold">{formatWeight(gBal)}</span>
                      {gBal > 0 && gold24Rate > 0 && (
                        <div className="field-hint">≈ {formatINR((gBal * gold24Rate) / 10, 0)}</div>
                      )}
                    </td>
                    <td data-label="Silver Fine" className="num">
                      <span className="badge badge-silver">{formatWeight(sBal)}</span>
                      {sBal > 0 && silver999Rate > 0 && (
                        <div className="field-hint">≈ {formatINR((sBal * silver999Rate) / 10, 0)}</div>
                      )}
                    </td>
                    <td data-label="Cash / RTGS" className="num">
                      <strong style={{ color: cBal > 0 ? 'var(--rose)' : 'inherit' }}>{formatINR(cBal)}</strong>
                    </td>
                    <td data-label="Actions">
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${hasDue ? 'btn-primary' : ''}`}
                          onClick={() => openSettleSupplier(s)}
                        >
                          <IndianRupee size={13} /> Pay / Settle
                        </button>
                        <button type="button" className="btn btn-sm" onClick={() => openSupplierLedger(s)}>
                          <BookOpen size={13} /> Ledger
                        </button>
                        <button type="button" className="btn btn-sm" onClick={() => openEditSupplier(s)} title="Edit Supplier">
                          <Edit3 size={13} />
                        </button>
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteSupplier(s)} title="Delete Supplier">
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
          <h2 className="card-title">Incoming Jewellery Receipts (Wastage, Labour & HUID Ledger)</h2>
        </div>
        <div tabIndex={0} role="region" aria-label="Incoming jewellery receipts" className="table-wrapper">
          <table className="erp-table responsive-stack">
            <thead>
              <tr>
                <th>Receipt No</th>
                <th>Date</th>
                <th>Supplier</th>
                <th>Item Lot</th>
                <th className="num">Net Wt</th>
                <th className="num">Touch (Pur + Was)</th>
                <th className="num">Fine / Charges</th>
                <th className="num">Balance Due to Pay</th>
                <th>Status / Action</th>
              </tr>
            </thead>
            <tbody>
              {purchases.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1rem' }}>
                    No receipts recorded yet. Click <strong>Add / Receive Stock</strong> to log an incoming lot.
                  </td>
                </tr>
              ) : purchases.map((p) => {
                const labAmt = Number(p.labour_amount ?? 0);
                const huidAmt = Number(p.huid_amount ?? 0);
                const due = calcPurchaseDue(p);
                return (
                  <tr key={p.id}>
                    <th>{p.receipt_no}</th>
                    <td data-label="Date">{formatDate(p.receipt_date)}</td>
                    <td data-label="Supplier">
                      {p.supplier_name}
                      {!p.supplier_id && <div className="field-hint">Direct (no ledger)</div>}
                    </td>
                    <td data-label="Item Lot">
                      {p.item_desc}
                      <div className="field-hint">
                        {p.pieces} {p.unit === 'PAIR' ? `PAIR (${p.pieces * 2} pcs)` : 'pcs'} · {p.metal_group}
                        {p.huid_codes ? ` · HUID: ${p.huid_codes}` : ''}
                      </div>
                    </td>
                    <td data-label="Net Wt" className="num">{formatWeight(p.net_weight)}</td>
                    <td data-label="Touch" className="num">
                      <strong>{Number(p.purity_percent) + Number(p.wastage_percent)}%</strong>
                      <div className="field-hint">{p.purity_percent}% + {p.wastage_percent}% was</div>
                    </td>
                    <td data-label="Fine / Charges" className="num">
                      <strong>{formatWeight(p.total_fine_payable)}</strong>
                      <div className="field-hint">
                        Pure {formatWeight(p.pure_fine_weight)} + Was {formatWeight(p.wastage_weight)}
                      </div>
                      {(labAmt > 0 || huidAmt > 0) && (
                        <div className="field-hint">
                          Lab {formatINR(labAmt, 0)}{huidAmt > 0 ? ` · HUID ${formatINR(huidAmt, 0)}` : ''}
                        </div>
                      )}
                    </td>
                    <td data-label="Balance Due" className="num">
                      {due.status === 'SETTLED' ? (
                        <span className="badge badge-green"><CheckCircle2 size={12} /> Paid / Settled</span>
                      ) : due.isFine ? (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                          <span className="badge badge-gold">
                            {formatWeight(due.isSilver ? due.dueSilver : due.dueGold)} {due.isSilver ? 'Silver' : 'Gold'}
                          </span>
                          {due.dueCash > 0 && (
                            <strong style={{ fontSize: '0.82rem', color: 'var(--rose)' }}>+ {formatINR(due.dueCash)}</strong>
                          )}
                          <span className="field-hint">Fine Metal Mode</span>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                          <strong style={{ color: 'var(--rose)' }}>{formatINR(due.dueCash)}</strong>
                          {due.paidCash > 0 && <span className="field-hint">Paid {formatINR(due.paidCash)}</span>}
                          <span className="field-hint">Cash / RTGS Rate</span>
                        </div>
                      )}
                    </td>
                    <td data-label="Action">
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                        {due.status === 'SETTLED' ? (
                          <span className="field-hint" style={{ color: 'var(--emerald)', fontWeight: 600 }}>Done</span>
                        ) : (
                          <>
                            {due.status === 'PARTIAL' && <span className="badge badge-amber">Partial</span>}
                            <button type="button" className="btn btn-sm btn-primary" onClick={() => openSettlePurchase(p)}>
                              <IndianRupee size={13} /> Pay / Settle
                            </button>
                          </>
                        )}
                        {Number(p.net_weight) > 0 && (
                          <button type="button" className="btn btn-sm" onClick={() => openReturnPurchase(p)} title="Return part or all of this lot back to supplier">
                            <RotateCcw size={12} /> Return
                          </button>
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
      </>
      )}

      {/* View / Print Purchase Voucher Modal */}
      <dialog ref={viewBillDialog} aria-labelledby="vb-title" style={{ maxInlineSize: 700, inlineSize: '95%' }}>
        <div className="dialog-header">
          <h1 id="vb-title">Purchase Bill / Voucher — {viewBill?.bill_no}</h1>
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => window.print()}>
              <Printer size={14} /> Print
            </button>
            <button type="button" className="btn btn-sm" onClick={() => viewBillDialog.current?.close()}>
              <X size={16} /> Close
            </button>
          </div>
        </div>
        {viewBill && (
          <div className="dialog-body printable-area" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBlockEnd: '2px solid var(--border)', paddingBottom: '0.65rem' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.15rem' }}>{settings.shopName || 'JewelFlow Showroom'}</h2>
                {settings.address && <div className="field-hint">{settings.address}</div>}
                {settings.gstin && <div className="field-hint">GSTIN: {settings.gstin}</div>}
              </div>
              <div style={{ textAlign: 'end' }}>
                <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--gold-strong)' }}>
                  {viewBill.bill_kind === 'BULLION' ? 'BULLION PURCHASE VOUCHER' : 'PURCHASE BILL / RECEIPT'}
                </div>
                <div className="field-hint">Ref No: <strong>{viewBill.bill_no}</strong></div>
                {viewBill.supplier_bill_no && <div className="field-hint">Supplier Bill No: <strong>{viewBill.supplier_bill_no}</strong></div>}
                <div className="field-hint">Date: <strong>{formatDate(viewBill.bill_date)}</strong></div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', fontSize: '0.88rem' }}>
              <div>
                <strong>Supplier:</strong> {viewBill.supplier_name}
                {viewBill.supplier_gstin && <div className="field-hint">GSTIN: {viewBill.supplier_gstin}</div>}
                {viewBill.supplier_state && <div className="field-hint">State: {viewBill.supplier_state}</div>}
              </div>
              <div><strong>Book Type:</strong> {viewBill.book_type === 'GST' ? 'GST Tax Purchase Bill' : 'Non-GST / Cash / Internal'}</div>
              <div><strong>Settlement Mode:</strong> {viewBill.settlement_mode === 'CASH' ? 'Cash / Bank / RTGS Rate' : 'Fine Metal Ledger'}</div>
              <div><strong>Status:</strong> {viewBill.bill_kind === 'BULLION' ? (viewBill.settlement_status || 'SETTLED') : calcPurchaseDue(viewBill).status}</div>
            </div>

            <table className="erp-table">
              <thead>
                <tr>
                  <th>Particulars</th>
                  <th className="num">Net Wt</th>
                  <th className="num">Purity + Was</th>
                  <th className="num">Fine Wt</th>
                  <th className="num">Amount (₹)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <strong>{viewBill.item_desc}</strong>
                    {viewBill.pieces ? (
                      <div className="field-hint">{viewBill.pieces} {viewBill.unit === 'PAIR' ? `PAIR (${viewBill.pieces * 2} pcs)` : 'pcs'} · {viewBill.metal_group}</div>
                    ) : null}
                    {viewBill.huid_codes && <div className="field-hint">HUID: {viewBill.huid_codes}</div>}
                  </td>
                  <td className="num">{formatWeight(viewBill.net_weight)}</td>
                  <td className="num">{viewBill.purity_percent}%{Number(viewBill.wastage_percent || 0) > 0 ? ` + ${viewBill.wastage_percent}%` : ''}</td>
                  <td className="num"><strong>{formatWeight(viewBill.total_fine_payable)}</strong></td>
                  <td className="num"><strong>{formatINR(viewBill.cash_total)}</strong></td>
                </tr>
              </tbody>
            </table>

            {viewBill.bill_kind === 'JEWELLERY' && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                <span>Pure Fine: <strong>{formatWeight(viewBill.pure_fine_weight)}</strong></span>
                <span>Wastage: <strong>{formatWeight(viewBill.wastage_weight)}</strong></span>
                <span>Labour: <strong>{formatINR(viewBill.labour_amount || 0)}</strong></span>
                <span>HUID: <strong>{formatINR(viewBill.huid_amount || 0)}</strong></span>
                {Number(viewBill.gst_amount || 0) > 0 && (
                  <span>
                    {viewBill.gst_mode === 'IGST'
                      ? <>IGST ({viewBill.gst_rate || 3}%): <strong>{formatINR(viewBill.igst_amount || viewBill.gst_amount)}</strong></>
                      : <>CGST: <strong>{formatINR(viewBill.cgst_amount || 0)}</strong> · SGST: <strong>{formatINR(viewBill.sgst_amount || 0)}</strong></>}
                  </span>
                )}
              </div>
            )}

            {viewBill.notes && (
              <div className="field-hint"><strong>Notes:</strong> {viewBill.notes}</div>
            )}
          </div>
        )}
      </dialog>

      {/* Edit Supplier Bill No / Book Type / GST Modal */}
      <dialog ref={editMetaDialog} aria-labelledby="em-title">
        <div className="dialog-header">
          <h1 id="em-title">Edit Bill Details — {editBill?.bill_no}</h1>
          <button type="button" className="btn btn-sm" onClick={() => editMetaDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={saveEditBillMeta}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="em-sbn">Supplier Bill / Invoice No</label>
                <input id="em-sbn" value={editMeta.supplier_bill_no} onChange={(e) => setEditMeta({ ...editMeta, supplier_bill_no: e.target.value })} placeholder="e.g. BLJ/2026/104" />
              </div>
              <div className="field">
                <label htmlFor="em-bk">Bill Book Type</label>
                <select id="em-bk" value={editMeta.book_type} onChange={(e) => setEditMeta({ ...editMeta, book_type: e.target.value })}>
                  <option value="INTERNAL">Non-GST / Cash / Kachcha</option>
                  <option value="GST">GST Tax Purchase Bill</option>
                </select>
              </div>
              {editMeta.book_type === 'GST' && (
                <>
                  <div className="field">
                    <label htmlFor="em-tax">Taxable Value (₹)</label>
                    <input
                      id="em-tax"
                      type="number"
                      step="any"
                      min="0"
                      value={editMeta.taxable_value}
                      onChange={(e) => {
                        const tv = e.target.value;
                        const g = Math.round(((Number(tv || 0) * Number(editMeta.gst_rate || 0)) / 100) * 100) / 100;
                        setEditMeta({ ...editMeta, taxable_value: tv, gst_amount: String(g) });
                      }}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="em-gm">GST Type</label>
                    <select id="em-gm" value={editMeta.gst_mode} onChange={(e) => setEditMeta({ ...editMeta, gst_mode: e.target.value })}>
                      <option value="CGST_SGST">Same State (CGST + SGST)</option>
                      <option value="IGST">Other State (IGST)</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="em-gr">GST Rate (%)</label>
                    <input
                      id="em-gr"
                      type="number"
                      step="any"
                      min="0"
                      value={editMeta.gst_rate}
                      onChange={(e) => {
                        const gr = e.target.value;
                        const g = Math.round(((Number(editMeta.taxable_value || 0) * Number(gr || 0)) / 100) * 100) / 100;
                        setEditMeta({ ...editMeta, gst_rate: gr, gst_amount: String(g) });
                      }}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="em-gst">Total GST (₹)</label>
                    <input id="em-gst" type="number" step="any" min="0" value={editMeta.gst_amount} onChange={(e) => setEditMeta({ ...editMeta, gst_amount: e.target.value })} />
                    <span className="field-hint">
                      {editMeta.gst_mode === 'IGST'
                        ? `IGST: ${formatINR(Number(editMeta.gst_amount || 0))}`
                        : `CGST ${formatINR(Number(editMeta.gst_amount || 0) / 2)} + SGST ${formatINR(Number(editMeta.gst_amount || 0) / 2)}`}
                    </span>
                  </div>
                </>
              )}
              <div className="field" style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="em-notes">Notes</label>
                <input id="em-notes" value={editMeta.notes} onChange={(e) => setEditMeta({ ...editMeta, notes: e.target.value })} placeholder="Optional bill remark" />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => editMetaDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Details</button>
          </div>
        </form>
      </dialog>

      {/* Unified Pay / Settle Modal (works for BOTH a Supplier & an individual Receipt) */}
      <dialog ref={settleDialog} aria-labelledby="settle-title">
        <div className="dialog-header">
          <h1 id="settle-title">{settleTarget?.title || 'Pay / Settle'}</h1>
          <button type="button" className="btn btn-sm" onClick={() => settleDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        {settleTarget && (
          <form onSubmit={saveSettle} noValidate>
            <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div className="callout-info" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.85rem', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>Currently Payable</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', marginTop: 4, alignItems: 'center' }}>
                    {settleTarget.dueGold > 0 && (
                      <span className="badge badge-gold">
                        Gold Fine: {formatWeight(settleTarget.dueGold)}
                        {settleTarget.defaultRateGold > 0 ? ` (≈ ${formatINR((settleTarget.dueGold * settleTarget.defaultRateGold) / 10, 0)})` : ''}
                      </span>
                    )}
                    {settleTarget.dueSilver > 0 && (
                      <span className="badge badge-silver">
                        Silver Fine: {formatWeight(settleTarget.dueSilver)}
                        {settleTarget.defaultRateSilver > 0 ? ` (≈ ${formatINR((settleTarget.dueSilver * settleTarget.defaultRateSilver) / 10, 0)})` : ''}
                      </span>
                    )}
                    {settleTarget.dueCash > 0 && (
                      <span className="badge badge-red">Cash / Charges: {formatINR(settleTarget.dueCash)}</span>
                    )}
                    {settleTarget.dueGold <= 0 && settleTarget.dueSilver <= 0 && settleTarget.dueCash <= 0 && (
                      <span className="badge badge-green">Balance Clear (0)</span>
                    )}
                  </div>
                </div>
              </div>

              {(settleTarget.dueGold > 0 || settleTarget.dueSilver > 0) && (
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  <span className="field-hint" style={{ fontWeight: 600 }}>How are you paying?</span>
                  <button
                    type="button"
                    className={`btn btn-sm ${settleMode === 'METAL' ? 'btn-primary' : ''}`}
                    onClick={() => applyQuickMode('METAL')}
                  >
                    All Fine Metal
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${settleMode === 'RATE_CUT' ? 'btn-primary' : ''}`}
                    onClick={() => applyQuickMode('RATE_CUT')}
                  >
                    All Cash / RTGS
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${settleMode === 'SPLIT' ? 'btn-primary' : ''}`}
                    onClick={() => applyQuickMode('SPLIT')}
                  >
                    Split: Metal + ₹ Balance
                  </button>
                </div>
              )}

              {/* STEP 1: Physical Fine Metal Given Now (only shown for metals you actually owe) */}
              {settleMode !== 'RATE_CUT' && (settleTarget.dueGold > 0 || settleTarget.dueSilver > 0) && (
                <div style={{ padding: '0.75rem', borderRadius: 10, background: 'var(--bg-subtle, #f9f6ef)', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--gold-strong)', marginBottom: '0.5rem' }}>
                    {settleMode === 'SPLIT' ? 'Step 1 — Fine Metal You Gave Now' : 'Fine Metal Paid (from Vault)'}
                  </div>
                  <div className="form-grid">
                    {settleTarget.dueGold > 0 && (
                      <>
                        <div className="field">
                          <label htmlFor="sp-gm">Gold Purity</label>
                          <select id="sp-gm" value={settleForm.gold_metal_code} onChange={(e) => updateSplitMetal({ gold_metal_code: e.target.value })}>
                            <option value="GOLD_999">Fine Gold (999 / 24K)</option>
                            <option value="GOLD_995">Gold Bullion (995 · ×0.995 fine)</option>
                          </select>
                        </div>
                        <div className="field">
                          <label htmlFor="sp-gold">Gold Given (g)</label>
                          <input
                            id="sp-gold"
                            type="number"
                            step="any"
                            min="0"
                            placeholder="e.g. 8"
                            value={settleForm.gold_fine_paid}
                            onChange={(e) => updateSplitMetal({ gold_fine_paid: e.target.value })}
                          />
                          {settleForm.gold_metal_code === 'GOLD_995' && Number(settleForm.gold_fine_paid) > 0 && (
                            <span className="field-hint">= {(Number(settleForm.gold_fine_paid) * 0.995).toFixed(3)} g fine eq.</span>
                          )}
                        </div>
                      </>
                    )}
                    {settleTarget.dueSilver > 0 && (
                      <div className="field">
                        <label htmlFor="sp-sil">Silver Given (g)</label>
                        <input
                          id="sp-sil"
                          type="number"
                          step="any"
                          min="0"
                          value={settleForm.silver_fine_paid}
                          onChange={(e) => updateSplitMetal({ silver_fine_paid: e.target.value })}
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 2: Remaining Metal Converted to ₹ */}
              {(settleMode === 'RATE_CUT' || settleMode === 'SPLIT') && (settleTarget.dueGold > 0 || settleTarget.dueSilver > 0) && (
                <div style={{ padding: '0.75rem', borderRadius: 10, background: '#fdfaf2', border: '1px solid #f0dfb0' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--gold-strong)', marginBottom: '0.5rem' }}>
                    {settleMode === 'SPLIT' ? 'Step 2 — Remaining Metal Paid in ₹' : 'Metal Settled in ₹ (Rate-Cut)'}
                  </div>
                  <div className="form-grid">
                    {settleTarget.dueGold > 0 && (
                      <>
                        <div className="field">
                          <label htmlFor="rc-gg">Remaining Gold (g)</label>
                          <input
                            id="rc-gg"
                            type="number"
                            step="any"
                            min="0"
                            value={settleForm.rate_cut_gold_g}
                            onChange={(e) => updateRateCutField({ rate_cut_gold_g: e.target.value })}
                          />
                          {settlePreview && settlePreview.rcGoldAmt > 0 && (
                            <span className="field-hint">= <strong>{formatINR(settlePreview.rcGoldAmt)}</strong></span>
                          )}
                        </div>
                        <div className="field">
                          <label htmlFor="rc-gr">Rate (₹ / 10g)</label>
                          <input
                            id="rc-gr"
                            type="number"
                            step="any"
                            value={settleForm.rate_cut_gold_10g}
                            onChange={(e) => updateRateCutField({ rate_cut_gold_10g: e.target.value })}
                          />
                        </div>
                      </>
                    )}
                    {settleTarget.dueSilver > 0 && (
                      <>
                        <div className="field">
                          <label htmlFor="rc-sg">Remaining Silver (g)</label>
                          <input
                            id="rc-sg"
                            type="number"
                            step="any"
                            min="0"
                            value={settleForm.rate_cut_silver_g}
                            onChange={(e) => updateRateCutField({ rate_cut_silver_g: e.target.value })}
                          />
                          {settlePreview && settlePreview.rcSilAmt > 0 && (
                            <span className="field-hint">= <strong>{formatINR(settlePreview.rcSilAmt)}</strong></span>
                          )}
                        </div>
                        <div className="field">
                          <label htmlFor="rc-sr">Rate (₹ / 10g)</label>
                          <input
                            id="rc-sr"
                            type="number"
                            step="any"
                            value={settleForm.rate_cut_silver_10g}
                            onChange={(e) => updateRateCutField({ rate_cut_silver_10g: e.target.value })}
                          />
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 3: Cash / Bank / RTGS Paid Now */}
              <div style={{ padding: '0.75rem', borderRadius: 10, border: '1px solid var(--border)' }}>
                {settleMode === 'SPLIT' && (
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-main)', marginBottom: '0.5rem' }}>
                    Step 3 — Total Cash / Bank / RTGS Paid Now
                  </div>
                )}
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="sp-cash">Amount Paid (₹)</label>
                    <input
                      id="sp-cash"
                      type="number"
                      step="any"
                      min="0"
                      value={settleForm.cash_paid}
                      onChange={(e) => setSettleForm({ ...settleForm, cash_paid: e.target.value })}
                    />
                    {settleMode === 'SPLIT' && settleTarget.dueCash > 0 && (
                      <span className="field-hint">
                        Includes {formatINR(settlePreview?.rcTotalAmt || 0)} metal + {formatINR(settleTarget.dueCash)} charges
                      </span>
                    )}
                  </div>
                  <div className="field">
                    <label htmlFor="sp-mode">Payment Mode</label>
                    <select id="sp-mode" value={settleForm.payment_mode} onChange={(e) => setSettleForm({ ...settleForm, payment_mode: e.target.value })}>
                      <option value="BANK">Bank / RTGS</option>
                      <option value="UPI">UPI</option>
                      <option value="CASH">Cash</option>
                    </select>
                  </div>
                  {settleForm.payment_mode !== 'CASH' && (
                    <div className="field">
                      <label htmlFor="sp-bk">Bank Account</label>
                      <select id="sp-bk" value={settleForm.bank_account_id} onChange={(e) => setSettleForm({ ...settleForm, bank_account_id: e.target.value })}>
                        <option value="">General / Unassigned Bank</option>
                        {bankAccounts.map((bk) => <option key={bk.id} value={bk.id}>{bk.bank_name}</option>)}
                      </select>
                    </div>
                  )}
                  <div className="field">
                    <label htmlFor="sp-date">Payment Date</label>
                    <input id="sp-date" type="date" value={settleForm.tx_date} onChange={(e) => setSettleForm({ ...settleForm, tx_date: e.target.value })} />
                  </div>
                  <div className="field" style={{ gridColumn: '1 / -1' }}>
                    <label htmlFor="sp-notes">Notes / UTR / Ref No</label>
                    <input id="sp-notes" value={settleForm.notes} onChange={(e) => setSettleForm({ ...settleForm, notes: e.target.value })} placeholder="e.g. RTGS ref or bullion bar note" />
                  </div>
                </div>
              </div>

              {settlePreview && (
                <div className="callout-info" style={{ fontSize: '0.84rem' }}>
                  <strong>After this payment:</strong>{' '}
                  {settleTarget.dueGold > 0 && <>Gold Fine: <strong>{formatWeight(settlePreview.remGold)}</strong> · </>}
                  {settleTarget.dueSilver > 0 && <>Silver Fine: <strong>{formatWeight(settlePreview.remSilver)}</strong> · </>}
                  Cash / Charges: <strong>{formatINR(settlePreview.remCash)}</strong>
                  {Math.abs(settlePreview.remGold) <= 0.002 && Math.abs(settlePreview.remSilver) <= 0.002 && Math.abs(settlePreview.remCash) <= 1 && (
                    <span className="badge badge-green" style={{ marginLeft: 8 }}>Fully Settled ✓</span>
                  )}
                </div>
              )}
            </div>
            <div className="dialog-footer">
              <button type="button" className="btn" onClick={() => settleDialog.current?.close()}>Cancel</button>
              <button type="submit" className="btn btn-primary">Record Payment</button>
            </div>
          </form>
        )}
      </dialog>

      {/* Supplier Ledger Modal */}
      <dialog ref={ledgerDialog} aria-labelledby="sup-led-title" style={{ maxInlineSize: 780, inlineSize: '95%' }}>
        <div className="dialog-header">
          <h1 id="sup-led-title">Supplier Ledger — {ledgerData?.supplier?.name}</h1>
          <button type="button" className="btn btn-sm" onClick={() => ledgerDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        {ledgerData && (
          <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span className="badge badge-gold">Gold Due: {formatWeight(ledgerData.supplier.metal_balance_gold_fine)}</span>
              <span className="badge badge-silver">Silver Due: {formatWeight(ledgerData.supplier.metal_balance_silver_fine)}</span>
              <span className="badge badge-red">Cash / RTGS Due: {formatINR(ledgerData.supplier.cash_balance)}</span>
            </div>

            <div>
              <h3 style={{ margin: '0 0 0.4rem', fontSize: '0.92rem' }}>Payments Recorded ({ledgerData.transactions?.length || 0})</h3>
              <div className="table-wrapper">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type</th>
                      <th>Mode</th>
                      <th className="num">Amount / Wt</th>
                      <th>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(!ledgerData.transactions || ledgerData.transactions.length === 0) ? (
                      <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No payments recorded yet.</td></tr>
                    ) : ledgerData.transactions.map((t) => (
                      <tr key={t.id}>
                        <td>{formatDate(t.tx_date)}</td>
                        <td>{t.tx_type.replaceAll('_', ' ')}</td>
                        <td>{t.payment_mode}</td>
                        <td className="num">
                          {t.tx_type.includes('GOLD') || t.tx_type.includes('SILVER') || t.tx_type === 'METAL_RECEIVED' || t.tx_type === 'METAL_ISSUED' || t.tx_type === 'ORDER_RECEIVED'
                            ? formatWeight(t.amount)
                            : formatINR(t.amount)}
                        </td>
                        <td>{t.notes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 style={{ margin: '0 0 0.4rem', fontSize: '0.92rem' }}>Stock Receipts ({ledgerData.purchases?.length || 0})</h3>
              <div className="table-wrapper">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Receipt</th>
                      <th>Date</th>
                      <th>Item</th>
                      <th className="num">Fine Wt</th>
                      <th className="num">Cash / Charges</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(!ledgerData.purchases || ledgerData.purchases.length === 0) ? (
                      <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No receipts yet.</td></tr>
                    ) : ledgerData.purchases.map((p) => {
                      const due = calcPurchaseDue(p);
                      return (
                        <tr key={p.id}>
                          <th>{p.receipt_no}</th>
                          <td>{formatDate(p.receipt_date)}</td>
                          <td>{p.item_desc}</td>
                          <td className="num">{formatWeight(p.total_fine_payable)}</td>
                          <td className="num">{formatINR(p.cash_total)}</td>
                          <td>
                            <span className={`badge ${due.status === 'SETTLED' ? 'badge-green' : due.status === 'PARTIAL' ? 'badge-amber' : 'badge-red'}`}>
                              {due.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </dialog>

      <dialog ref={supplierDialog} aria-labelledby="sup-title">
        <div className="dialog-header">
          <h1 id="sup-title">{editingSupId ? 'Edit Supplier' : 'Add Supplier'}</h1>
          <button type="button" className="btn btn-sm" onClick={() => { setEditingSupId(null); supplierDialog.current?.close(); }}><X size={16} /> Close</button>
        </div>
        <form onSubmit={saveSupplier}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="sup-name">Supplier Name *</label>
                <input id="sup-name" required autofocus value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="sup-phone">Phone</label>
                <input id="sup-phone" value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="sup-city">City</label>
                <input id="sup-city" value={supForm.city} onChange={(e) => setSupForm({ ...supForm, city: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="sup-gstin">Supplier GSTIN</label>
                <input id="sup-gstin" value={supForm.gstin} onChange={(e) => setSupForm({ ...supForm, gstin: e.target.value.toUpperCase() })} placeholder="e.g. 07ABCDE1234F1Z5" />
              </div>
              <div className="field">
                <label htmlFor="sup-state">State &amp; Code</label>
                <input id="sup-state" value={supForm.state} onChange={(e) => setSupForm({ ...supForm, state: e.target.value })} placeholder="e.g. Delhi (07)" />
              </div>
              <div className="field">
                <label htmlFor="sup-pan">Supplier PAN</label>
                <input id="sup-pan" value={supForm.pan} onChange={(e) => setSupForm({ ...supForm, pan: e.target.value.toUpperCase() })} placeholder="Optional PAN" />
              </div>
              <div className="field" style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="sup-addr">Address</label>
                <input id="sup-addr" value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} placeholder="Optional full street address" />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => { setEditingSupId(null); supplierDialog.current?.close(); }}>Cancel</button>
            <button type="submit" className="btn btn-primary"><Plus size={16} /> {editingSupId ? 'Update Supplier' : 'Save Supplier'}</button>
          </div>
        </form>
      </dialog>

      <dialog ref={returnDialog} aria-labelledby="ret-sup-title">
        <div className="dialog-header">
          <h1 id="ret-sup-title">Return to Supplier — {returnTarget?.receipt_no}</h1>
          <button type="button" className="btn btn-sm" onClick={() => returnDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={saveReturnPurchase}>
          <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div className="callout-info">
              Reduces what you owe <strong>{returnTarget?.supplier_name}</strong> and removes the returned weight from your stock.
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="rs-wt">Return Net Weight (g) *</label>
                <input id="rs-wt" type="number" step="0.001" required max={returnTarget?.net_weight || undefined} value={returnForm.net_weight} onChange={(e) => setReturnForm({ ...returnForm, net_weight: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="rs-pcs">Return Qty (pcs/pairs)</label>
                <input id="rs-pcs" type="number" min="0" step="1" value={returnForm.pieces} onChange={(e) => setReturnForm({ ...returnForm, pieces: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="rs-date">Return Date</label>
                <input id="rs-date" type="date" value={returnForm.tx_date} onChange={(e) => setReturnForm({ ...returnForm, tx_date: e.target.value })} />
              </div>
              <div className="field" style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="rs-why">Reason</label>
                <input id="rs-why" value={returnForm.reason} onChange={(e) => setReturnForm({ ...returnForm, reason: e.target.value })} placeholder="e.g. Damaged piece / exchange" />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => returnDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Confirm Return</button>
          </div>
        </form>
      </dialog>

      <dialog ref={bullionPayDialog} aria-labelledby="bp-title">
        <div className="dialog-header">
          <h1 id="bp-title">Pay Bullion Bill — {bullionPayTarget?.bill_no}</h1>
          <button type="button" className="btn btn-sm" onClick={() => bullionPayDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={savePayBullion}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="bp-amt">Amount Paid (₹) *</label>
                <input id="bp-amt" type="number" step="0.01" required value={bullionPayForm.amount} onChange={(e) => setBullionPayForm({ ...bullionPayForm, amount: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="bp-mode">Payment Mode</label>
                <select id="bp-mode" value={bullionPayForm.payment_mode} onChange={(e) => setBullionPayForm({ ...bullionPayForm, payment_mode: e.target.value })}>
                  <option value="BANK">Bank / RTGS</option>
                  <option value="RTGS">RTGS</option>
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                </select>
              </div>
              {bullionPayForm.payment_mode !== 'CASH' && bankAccounts.length > 0 && (
                <div className="field">
                  <label htmlFor="bp-bk">Paid From Bank</label>
                  <select id="bp-bk" value={bullionPayForm.bank_account_id} onChange={(e) => setBullionPayForm({ ...bullionPayForm, bank_account_id: e.target.value })}>
                    <option value="">General / Unassigned Bank</option>
                    {bankAccounts.map((bk) => <option key={bk.id} value={bk.id}>{bk.bank_name}</option>)}
                  </select>
                </div>
              )}
              <div className="field">
                <label htmlFor="bp-date">Payment Date</label>
                <input id="bp-date" type="date" value={bullionPayForm.tx_date} onChange={(e) => setBullionPayForm({ ...bullionPayForm, tx_date: e.target.value })} />
              </div>
              <div className="field" style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="bp-note">Notes / UTR</label>
                <input id="bp-note" value={bullionPayForm.notes} onChange={(e) => setBullionPayForm({ ...bullionPayForm, notes: e.target.value })} />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => bullionPayDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Record Payment</button>
          </div>
        </form>
      </dialog>

      <AddReceiveStockModal
        open={unifiedOpen}
        defaultSource="SUPPLIER"
        rates={rates}
        settings={settings}
        folders={folders}
        suppliers={suppliers}
        karigars={karigars}
        onSuppliersChange={setSuppliers}
        onKarigarsChange={setKarigars}
        onSaved={load}
        onClose={() => setUnifiedOpen(false)}
        notify={notify}
      />
    </div>
  );
}
