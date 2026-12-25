import { useEffect, useState } from 'react';
import { Calculator, CheckCircle2, Clock, Edit3, MessageCircle, Plus, Printer, Receipt, Search, Trash2, Wallet, X } from 'lucide-react';
import AdvancePaymentsModal from '../components/AdvancePaymentsModal.jsx';
import InfoTip from '../components/InfoTip.jsx';
import ScaleReadButton from '../components/ScaleReadButton.jsx';
import {
  api,
  buildBillWhatsAppText,
  buildRateLockPolicyText,
  computeBookedUntilDate,
  formatDate,
  formatINR,
  resizeImageToDataUrl,
  todayLocalDate,
} from '../utils/format.js';

export default function BillingPage({
  rates,
  settings,
  initialTab,
  transferBookingId,
  onTransferConsumed,
  onPrintBill,
  onWhatsApp,
  notify,
}) {
  const [tab, setTab] = useState(initialTab || 'NEW');
  const [inventory, setInventory] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [bills, setBills] = useState([]);
  const [billFilter, setBillFilter] = useState('ALL');
  const [billSearch, setBillSearch] = useState('');
  const [showVoided, setShowVoided] = useState(false);

  const [billType, setBillType] = useState('TAX_INVOICE');
  const [gstMode, setGstMode] = useState('CGST_SGST');
  const [billDate, setBillDate] = useState(todayLocalDate);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [custName, setCustName] = useState('Walk-in Customer');
  const [custPhone, setCustPhone] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custGstin, setCustGstin] = useState('');
  const [deductStock, setDeductStock] = useState(true);

  const [tagInput, setTagInput] = useState('');
  const [cart, setCart] = useState([]);
  const [discount, setDiscount] = useState('0');

  const [useOldGold, setUseOldGold] = useState(false);
  const [oldGoldMetal, setOldGoldMetal] = useState('GOLD');
  const [oldGoldDesc, setOldGoldDesc] = useState('Old Gold Exchange');
  const [oldGoldWt, setOldGoldWt] = useState('0');
  const [oldGoldPurity, setOldGoldPurity] = useState('75');
  const [oldGoldDeduction, setOldGoldDeduction] = useState('0');
  const [oldGoldRate, setOldGoldRate] = useState('78500');
  const [oldGoldAgreed, setOldGoldAgreed] = useState('');

  const [paidCash, setPaidCash] = useState('0');
  const [paidUpi, setPaidUpi] = useState('0');
  const [paidCard, setPaidCard] = useState('0');
  const [paidBank, setPaidBank] = useState('0');
  const [paidAdvance, setPaidAdvance] = useState('0');
  const [bankAccounts, setBankAccounts] = useState([]);
  const [bankAccountId, setBankAccountId] = useState('');
  const [rateLockDays, setRateLockDays] = useState('7');
  const [bookingNotes, setBookingNotes] = useState('');
  const [bookingNotesCustom, setBookingNotesCustom] = useState(false);
  const [orderPhotoPath, setOrderPhotoPath] = useState('');
  const [sourceBooking, setSourceBooking] = useState(null);
  const [targetAmount, setTargetAmount] = useState('');
  const [targetApplied, setTargetApplied] = useState(null);
  const [editingBill, setEditingBill] = useState(null);
  const [paymentsModalBooking, setPaymentsModalBooking] = useState(null);
  const [saving, setSaving] = useState(false);

  async function loadData() {
    const [inv, cust, invList, banks] = await Promise.all([
      api('/api/inventory?status=IN_STOCK'),
      api('/api/customers'),
      api(`/api/invoices?type=${billFilter}&q=${encodeURIComponent(billSearch)}&include_voided=${showVoided}`),
      api('/api/bank-accounts'),
    ]);
    setInventory(inv);
    setCustomers(cust);
    setBills(invList);
    setBankAccounts(banks || []);
    if (!bankAccountId && banks?.length > 0) setBankAccountId(String(banks[0].id));
  }

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (transferBookingId) {
      startDeliverBooking({ id: transferBookingId }).finally(() => {
        onTransferConsumed?.();
      });
    }
  }, [transferBookingId]);

  useEffect(() => {
    loadData();
  }, [billFilter, billSearch, showVoided]);

  useEffect(() => {
    if (!editingBill && !sourceBooking) {
      setDeductStock(billType === 'TAX_INVOICE');
    }
  }, [billType, editingBill, sourceBooking]);

  function ratePerGramFor(metalCode, metalGroup = 'GOLD', purity = 91.6) {
    const r = rates.find((x) => x.metal_code === metalCode);
    if (r) return Number(r.rate_per_10g) / 10;
    const baseCode = metalGroup === 'SILVER' ? 'SILVER_999' : 'GOLD_24K';
    const base = rates.find((x) => x.metal_code === baseCode) || rates[0];
    return base ? Math.round(((Number(base.rate_per_10g) / 10) * (Number(purity) / 100)) * 100) / 100 : 0;
  }

  function addStockItem(item) {
    if (cart.some((c) => c.inventory_id === item.id)) {
      notify(`${item.tag_code} is already in the bill.`);
      return;
    }
    const availQty = Math.max(1, Number(item.quantity) || 1);
    const sellQty = 1;
    const perPcGross = availQty > 1 ? Math.round((Number(item.gross_weight) / availQty) * 1000) / 1000 : Number(item.gross_weight);
    const perPcStone = availQty > 1 ? Math.round((Number(item.stone_weight) / availQty) * 1000) / 1000 : Number(item.stone_weight);
    const perPcNet = availQty > 1 ? Math.round((Number(item.net_weight) / availQty) * 1000) / 1000 : Number(item.net_weight);
    const ratePerGram = ratePerGramFor(item.metal_code, item.metal_group, item.purity_percent);
    const costRatePerGram = Number(item.purchase_rate_per_10g) > 0
      ? Math.round((Number(item.purchase_rate_per_10g) / 10) * 100) / 100
      : ratePerGram;

    setCart((prev) => [
      ...prev,
      {
        key: `${item.id}-${Date.now()}`,
        inventory_id: item.id,
        avail_qty: availQty,
        avail_net: Number(item.net_weight),
        tag_code: item.tag_code,
        item_name: item.name,
        metal_group: item.metal_group,
        metal_code: item.metal_code,
        purity_percent: item.purity_percent,
        huid: item.huid || '',
        hsn: '7113',
        quantity: sellQty,
        gross_weight: perPcGross,
        stone_weight: perPcStone,
        net_weight: perPcNet,
        rate_per_gram: ratePerGram,
        cost_rate_per_gram: costRatePerGram,
        making_type: item.making_type,
        making_value: item.making_value,
        stone_charge: item.stone_charge || 0,
      },
    ]);
    setTagInput('');
  }

  function addCustomLine(metalGroup) {
    const isSilver = metalGroup === 'SILVER';
    const metalCode = isSilver ? 'SILVER_925' : 'GOLD_22K';
    const r = rates.find((x) => x.metal_code === metalCode);
    const ratePerG = ratePerGramFor(metalCode, metalGroup, r?.purity_percent || (isSilver ? 92.5 : 91.6));
    setCart((prev) => [
      ...prev,
      {
        key: `custom-${Date.now()}-${Math.random()}`,
        inventory_id: null,
        tag_code: '',
        item_name: isSilver ? 'Silver Item' : '22K Gold Item',
        metal_group: metalGroup,
        metal_code: metalCode,
        purity_percent: r?.purity_percent || (isSilver ? 92.5 : 91.6),
        huid: '',
        hsn: '7113',
        quantity: 1,
        gross_weight: 10,
        stone_weight: 0,
        net_weight: 10,
        rate_per_gram: ratePerG,
        cost_rate_per_gram: ratePerG,
        making_type: isSilver ? 'PER_GRAM' : 'PERCENT',
        making_value: isSilver
          ? Number(settings?.defaultSilverMakingPerGram || 25)
          : Number(settings?.defaultGoldMakingPct || 12),
        stone_charge: 0,
      },
    ]);
  }

  function updateLine(key, field, value) {
    setTargetApplied(null);
    setCart((prev) =>
      prev.map((line) => {
        if (line.key !== key) return line;
        const updated = { ...line, [field]: value, exact_making_amount: null };
        if (field === 'gross_weight' || field === 'stone_weight') {
          const g = Number(updated.gross_weight) || 0;
          const s = Number(updated.stone_weight) || 0;
          updated.net_weight = Math.max(0, Math.round((g - s) * 1000) / 1000);
        }
        if (field === 'net_weight') {
          const n = Number(value) || 0;
          const s = Number(updated.stone_weight) || 0;
          updated.gross_weight = Math.round((n + s) * 1000) / 1000;
        }
        if (field === 'purity_percent' && (updated.metal_code === 'CUSTOM_GOLD' || updated.metal_code === 'CUSTOM_SILVER')) {
          updated.rate_per_gram = ratePerGramFor(updated.metal_code, updated.metal_group, Number(value) || 0);
        }
        if (field === 'metal_code') {
          if (value === 'CUSTOM_GOLD' || value === 'CUSTOM_SILVER') {
            const isSilver = value === 'CUSTOM_SILVER';
            updated.metal_group = isSilver ? 'SILVER' : 'GOLD';
            updated.making_type = isSilver ? 'PER_GRAM' : 'PERCENT';
            updated.making_value = isSilver
              ? Number(settings?.defaultSilverMakingPerGram || 25)
              : Number(settings?.defaultGoldMakingPct || 12);
            updated.rate_per_gram = ratePerGramFor(value, updated.metal_group, updated.purity_percent);
          } else {
            const r = rates.find((x) => x.metal_code === value);
            if (r) {
              updated.metal_group = r.metal_group;
              updated.purity_percent = r.purity_percent;
              updated.rate_per_gram = Number(r.rate_per_10g) / 10;
              updated.making_type = r.metal_group === 'SILVER' ? 'PER_GRAM' : 'PERCENT';
              updated.making_value = r.metal_group === 'SILVER'
                ? Number(settings?.defaultSilverMakingPerGram || 25)
                : Number(settings?.defaultGoldMakingPct || 12);
            }
          }
        }
        return updated;
      })
    );
  }

  function selectCustomer(id) {
    setSelectedCustomerId(id);
    const c = customers.find((x) => String(x.id) === String(id));
    if (c) {
      setCustName(c.name);
      setCustPhone(c.phone || '');
      setCustAddress(c.address || '');
      setCustGstin(c.gstin || '');
    } else {
      setCustName('Walk-in Customer');
      setCustPhone('');
      setCustAddress('');
      setCustGstin('');
    }
  }

  // Live totals
  let metalSubtotal = 0;
  let makingTotal = 0;
  let stoneTotal = 0;

  const computedCart = cart.map((line) => {
    const netWt = Number(line.net_weight) || 0;
    const rate = Number(line.rate_per_gram) || 0;
    const metalAmt = Math.round(netWt * rate * 100) / 100;
    const mVal = Number(line.making_value) || 0;
    const makingAmt = line.exact_making_amount !== undefined && line.exact_making_amount !== null
      ? Math.round(Number(line.exact_making_amount) * 100) / 100
      : line.making_type === 'PER_GRAM'
        ? Math.round(netWt * mVal * 100) / 100
        : line.making_type === 'FIXED'
          ? Math.round(mVal * 100) / 100
          : Math.round(metalAmt * (mVal / 100) * 100) / 100;
    const stoneCharge = Number(line.stone_charge) || 0;
    const lineTotal = Math.round((metalAmt + makingAmt + stoneCharge) * 100) / 100;

    metalSubtotal += metalAmt;
    makingTotal += makingAmt;
    stoneTotal += stoneCharge;

    return { ...line, metal_amount: metalAmt, making_amount: makingAmt, line_total: lineTotal };
  });

  const discAmt = Number(discount) || 0;
  const taxable = Math.max(0, Math.round((metalSubtotal + makingTotal + stoneTotal - discAmt) * 100) / 100);
  const gstPct = billType === 'TAX_INVOICE' ? Number(settings?.gstRate || 3) : 0;
  const oldGoldAutoAmount = Math.round(
    (Number(oldGoldWt) || 0)
    * ((Number(oldGoldPurity) || 0) / 100)
    * (1 - (Number(oldGoldDeduction) || 0) / 100)
    * ((Number(oldGoldRate) || 0) / 10)
    * 100
  ) / 100;
  const oldGoldAmount = useOldGold
    ? (oldGoldAgreed !== '' ? Math.max(0, Math.round((Number(oldGoldAgreed) || 0) * 100) / 100) : oldGoldAutoAmount)
    : 0;
  const oldGoldEffectiveRate10g = oldGoldAgreed !== '' && Number(oldGoldWt) > 0
    ? Math.round((oldGoldAmount / Number(oldGoldWt)) * 10 * 100) / 100
    : (Number(oldGoldRate) || 0);
  const oldMetalLabel = oldGoldMetal === 'SILVER' ? 'Old Silver Deduction' : 'Old Gold Deduction';

  const bookedTotalWeight = Math.round(computedCart.reduce((s, l) => s + (Number(l.net_weight) || 0), 0) * 1000) / 1000;
  const bookedRateEntries = Array.from(
    new Map(
      computedCart.map((l) => {
        const label = l.metal_code || l.metal_group || 'METAL';
        const r = Number(l.rate_per_gram) || 0;
        const key = `${label}|${l.purity_percent}|${r}`;
        return [key, { label, purity: l.purity_percent, ratePerGram: r }];
      })
    ).values()
  );

  const gstTotal = targetApplied !== null && billType === 'TAX_INVOICE'
    ? Math.max(0, Math.round((targetApplied - taxable) * 100) / 100)
    : Math.round(taxable * (gstPct / 100) * 100) / 100;

  const isBooking = billType === 'ADVANCE_BOOKING';
  const bookedUntilDate = computeBookedUntilDate(billDate, rateLockDays);
  const effectiveBookingPolicy = bookingNotesCustom
    ? bookingNotes
    : buildRateLockPolicyText(rateLockDays, bookedUntilDate);

  const billTotal = Math.max(0, Math.round((taxable + gstTotal) * 100) / 100);
  const paidAdvNum = Number(paidAdvance) || 0;
  const paidNow =
    (Number(paidCash) || 0) +
    (Number(paidUpi) || 0) +
    (Number(paidCard) || 0) +
    (Number(paidBank) || 0);
  const grandTotal = Math.max(0, Math.round((billTotal - oldGoldAmount) * 100) / 100);
  const yetToBeTaken = Math.max(0, Math.round((billTotal - paidAdvNum - oldGoldAmount) * 100) / 100);
  const totalPaid = paidNow + paidAdvNum;
  const bookingAdvanceTotal = Math.round((totalPaid + oldGoldAmount) * 100) / 100;
  const balanceDue = Math.max(0, Math.round((yetToBeTaken - paidNow) * 100) / 100);

  function applyBargainedAmount() {
    if (cart.length === 0) return;
    const target = Math.round((Number(targetAmount) || 0) * 100) / 100;
    if (target <= 0) {
      notify('Enter a valid final agreed bill amount.');
      return;
    }
    const postGstNeeded = target;
    const taxableNeeded = Math.round((postGstNeeded / (1 + gstPct / 100)) * 100) / 100;
    const rawMakingNeeded = Math.round((taxableNeeded - metalSubtotal - stoneTotal + discAmt) * 100) / 100;

    if (rawMakingNeeded >= 0) {
      const totalBase = computedCart.reduce((s, l) => s + (l.metal_amount || 0), 0);
      let allocated = 0;
      const updated = computedCart.map((l, idx) => {
        const isLast = idx === computedCart.length - 1;
        let lineMc = 0;
        if (isLast) {
          lineMc = Math.round((rawMakingNeeded - allocated) * 100) / 100;
        } else {
          const share = totalBase > 0 ? l.metal_amount / totalBase : 1 / computedCart.length;
          lineMc = Math.round(rawMakingNeeded * share * 100) / 100;
          allocated += lineMc;
        }
        let nextVal = l.making_value;
        if (l.making_type === 'PER_GRAM' && Number(l.net_weight) > 0) {
          nextVal = Math.round((lineMc / Number(l.net_weight)) * 100) / 100;
        } else if (l.making_type === 'FIXED') {
          nextVal = lineMc;
        } else if (l.metal_amount > 0) {
          nextVal = Math.round(((lineMc / l.metal_amount) * 100) * 100) / 100;
        }
        return { ...l, making_value: nextVal, exact_making_amount: lineMc };
      });
      setCart(updated);
    } else {
      // Bargained below metal value: zero out making charges and put remainder in discount
      const extraDisc = Math.round((discAmt + Math.abs(rawMakingNeeded)) * 100) / 100;
      setDiscount(String(extraDisc));
      setCart((prev) => prev.map((l) => ({ ...l, making_value: 0, exact_making_amount: 0 })));
    }
    setTargetApplied(target);
    notify(`Auto-adjusted Making Charges & GST to match ${formatINR(target)}!`);
  }

  function resetEditor() {
    setEditingBill(null);
    setSourceBooking(null);
    setCart([]);
    setDiscount('0');
    setPaidCash('0');
    setPaidUpi('0');
    setPaidCard('0');
    setPaidBank('0');
    setPaidAdvance('0');
    setRateLockDays('7');
    setBookingNotes('');
    setBookingNotesCustom(false);
    setOrderPhotoPath('');
    setTargetAmount('');
    setTargetApplied(null);
    setUseOldGold(false);
    setOldGoldMetal('GOLD');
    setOldGoldDesc('Old Gold Exchange');
    setOldGoldWt('0');
    setOldGoldPurity('75');
    setOldGoldDeduction('0');
    setOldGoldAgreed('');
    setSelectedCustomerId('');
    setCustName('Walk-in Customer');
    setCustPhone('');
    setCustAddress('');
    setCustGstin('');
    setBillDate(todayLocalDate());
  }

  async function startEditBill(b) {
    const full = await api(`/api/invoices/${b.id}`);
    setEditingBill({ id: full.id, bill_no: full.bill_no, source_booking_no: full.source_booking_no || '' });
    setSourceBooking(null);
    setBillType(full.bill_type);
    setGstMode(full.gst_mode || 'CGST_SGST');
    setBillDate(full.bill_date);
    setSelectedCustomerId(full.customer_id ? String(full.customer_id) : '');
    setCustName(full.customer_name || 'Walk-in Customer');
    setCustPhone(full.customer_phone || '');
    setCustAddress(full.customer_address || '');
    setCustGstin(full.customer_gstin || '');
    setDeductStock(Boolean(full.stock_deducted));
    setDiscount(String(full.discount || 0));
    setPaidCash(String(full.paid_cash || 0));
    setPaidUpi(String(full.paid_upi || 0));
    setPaidCard(String(full.paid_card || 0));
    setPaidBank(String(full.paid_bank || 0));
    setPaidAdvance(String(full.paid_advance || 0));
    setRateLockDays(String(full.rate_lock_days || 7));
    setBookingNotes(full.notes || '');
    setBookingNotesCustom(Boolean(full.notes));
    setOrderPhotoPath(full.photo_path || '');
    setTargetAmount('');
    setTargetApplied(null);

    if (Number(full.old_gold_amount) > 0 || Number(full.old_gold_weight) > 0) {
      setUseOldGold(true);
      setOldGoldWt(String(full.old_gold_weight || 0));
      setOldGoldPurity(String(full.old_gold_purity || 75));
      setOldGoldAgreed(full.old_gold_amount ? String(full.old_gold_amount) : '');
      const og = full.oldGold?.[0];
      if (og) {
        const m = String(og.metal_group || '').toUpperCase() === 'SILVER' || /silver/i.test(String(og.item_desc || '')) ? 'SILVER' : 'GOLD';
        setOldGoldMetal(m);
        setOldGoldDesc(og.item_desc || (m === 'SILVER' ? 'Old Silver Exchange' : 'Old Gold Exchange'));
        setOldGoldDeduction(String(og.deduction_percent || 0));
        setOldGoldRate(String(og.rate_per_10g || (m === 'SILVER' ? 1000 : 78500)));
      }
    } else {
      setUseOldGold(false);
      setOldGoldAgreed('');
    }

    setCart(
      (full.items || []).map((it, idx) => ({
        key: `edit-${it.id}-${idx}`,
        inventory_id: it.inventory_id || null,
        tag_code: it.tag_code || '',
        item_name: it.item_name,
        metal_group: it.metal_group,
        metal_code: it.metal_code,
        purity_percent: it.purity_percent,
        huid: it.huid || '',
        hsn: it.hsn || '7113',
        quantity: it.quantity ?? 1,
        gross_weight: it.gross_weight,
        stone_weight: it.stone_weight,
        net_weight: it.net_weight,
        rate_per_gram: it.rate_per_gram,
        cost_rate_per_gram: it.cost_rate_per_gram || it.rate_per_gram,
        making_type: it.making_type,
        making_value: it.making_value,
        exact_making_amount: Number(it.making_amount),
        stone_charge: it.stone_charge || 0,
      }))
    );
    setTab('NEW');
    notify(`Loaded ${full.bill_no} for editing.`);
  }

  async function startDeliverBooking(b) {
    const full = await api(`/api/invoices/${b.id}`);
    const today = todayLocalDate();
    const expired = Boolean(full.booked_until_date && today > full.booked_until_date);
    const bookingOldMetal = Number(full.old_gold_amount) || 0;
    const bookingCashPaid =
      (Number(full.paid_cash) || 0) +
      (Number(full.paid_upi) || 0) +
      (Number(full.paid_card) || 0) +
      (Number(full.paid_bank) || 0);
    const advanceAmt = Math.round((bookingCashPaid + bookingOldMetal) * 100) / 100;

    setEditingBill(null);
    setBillType('TAX_INVOICE');
    setGstMode('CGST_SGST');
    setBillDate(today);
    setSelectedCustomerId(full.customer_id ? String(full.customer_id) : '');
    setCustName(full.customer_name || 'Walk-in Customer');
    setCustPhone(full.customer_phone || '');
    setCustAddress(full.customer_address || '');
    setCustGstin(full.customer_gstin || '');
    setDeductStock(true);
    setDiscount(String(full.discount || 0));
    setPaidCash('0');
    setPaidUpi('0');
    setPaidCard('0');
    setPaidBank('0');
    setPaidAdvance(String(advanceAmt));
    setTargetAmount('');
    setTargetApplied(null);
    setUseOldGold(false);

    setSourceBooking({
      id: full.id,
      bill_no: full.bill_no,
      bill_date: full.bill_date,
      booked_until_date: full.booked_until_date,
      rate_lock_days: full.rate_lock_days,
      expired,
      booking_advance: advanceAmt,
    });

    setCart(
      (full.items || []).map((it, idx) => {
        const currentRate = ratePerGramFor(it.metal_code, it.metal_group, it.purity_percent);
        const appliedRate = expired ? currentRate : Number(it.rate_per_gram);
        return {
          key: `deliver-${it.id}-${idx}-${Date.now()}`,
          inventory_id: it.inventory_id || null,
          tag_code: it.tag_code || '',
          item_name: it.item_name,
          metal_group: it.metal_group,
          metal_code: it.metal_code,
          purity_percent: it.purity_percent,
          huid: it.huid || '',
          hsn: it.hsn || '7113',
          quantity: it.quantity ?? 1,
          gross_weight: it.gross_weight,
          stone_weight: it.stone_weight,
          net_weight: it.net_weight,
          rate_per_gram: appliedRate,
          cost_rate_per_gram: it.cost_rate_per_gram || appliedRate,
          making_type: it.making_type,
          making_value: it.making_value,
          exact_making_amount: null,
          stone_charge: it.stone_charge || 0,
        };
      })
    );
    setTab('NEW');
    if (expired) {
      notify(`Booking ${full.bill_no} expired on ${formatDate(full.booked_until_date)} — today's delivery-date metal rates applied.`);
    } else {
      notify(`Booking ${full.bill_no} is within lock period (valid till ${formatDate(full.booked_until_date)}) — booked metal rates kept.`);
    }
  }

  async function voidTaxInvoice(b) {
    const reason = window.prompt(`Void Tax Invoice ${b.bill_no} (${b.customer_name})?\nThis reverses stock, Udhaar & cashbook and hides it from the main list (audit trail kept).\n\nReason:`, 'Test entry / Mistake');
    if (reason === null) return;
    try {
      await api(`/api/invoices/${b.id}/void`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      notify(`${b.bill_no} voided & reversed cleanly.`);
      loadData();
    } catch (err) {
      notify(err.message);
    }
  }

  async function startConvertEstimate(b) {
    const full = await api(`/api/invoices/${b.id}`);
    setEditingBill(null);
    setSourceBooking(null);
    setBillType('TAX_INVOICE');
    setGstMode(full.gst_mode || 'CGST_SGST');
    setBillDate(todayLocalDate());
    setSelectedCustomerId(full.customer_id ? String(full.customer_id) : '');
    setCustName(full.customer_name || 'Walk-in Customer');
    setCustPhone(full.customer_phone || '');
    setCustAddress(full.customer_address || '');
    setCustGstin(full.customer_gstin || '');
    setDeductStock(true);
    setDiscount(String(full.discount || 0));
    setPaidCash('0');
    setPaidUpi('0');
    setPaidCard('0');
    setPaidBank('0');
    setPaidAdvance('0');
    setTargetAmount('');
    setTargetApplied(null);
    setCart(
      (full.items || []).map((it) => ({
        inventory_id: it.inventory_id || null,
        tag_code: it.tag_code || '',
        item_name: it.item_name,
        metal_group: it.metal_group,
        metal_code: it.metal_code,
        purity_percent: it.purity_percent,
        huid: it.huid || '',
        hsn: it.hsn || '7113',
        quantity: it.quantity ?? 1,
        gross_weight: it.gross_weight,
        stone_weight: it.stone_weight,
        net_weight: it.net_weight,
        rate_per_gram: it.rate_per_gram,
        cost_rate_per_gram: it.cost_rate_per_gram || it.rate_per_gram,
        making_type: it.making_type,
        making_value: it.making_value,
        exact_making_amount: Number(it.making_amount),
        stone_charge: it.stone_charge || 0,
      }))
    );
    if (Number(full.old_gold_amount) > 0) {
      setUseOldGold(true);
      setOldGoldAgreed(String(full.old_gold_amount));
      setOldGoldWt(String(full.old_gold_weight || 0));
      setOldGoldPurity(String(full.old_gold_purity || 75));
    } else {
      setUseOldGold(false);
    }
    setTab('NEW');
    notify(`Loaded estimate ${full.bill_no} as a new Tax Invoice — review & click Save.`);
  }

  async function deleteEstimateOrBooking(b) {
    if (b.bill_type === 'TAX_INVOICE') return;
    if (b.bill_type === 'ADVANCE_BOOKING' && b.booking_status === 'DELIVERED') return;
    const label = b.bill_type === 'ADVANCE_BOOKING' ? 'Advance Booking' : 'Rough Estimate';
    if (!window.confirm(`Delete ${label} ${b.bill_no} (${b.customer_name})?`)) return;
    await api(`/api/invoices/${b.id}`, { method: 'DELETE' });
    notify(`${label} ${b.bill_no} deleted.`);
    loadData();
  }

  async function handleSaveBill(e) {
    e.preventDefault();
    if (cart.length === 0) {
      notify('Add at least one jewellery item to the bill.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        bill_type: billType,
        bill_date: billDate,
        gst_mode: gstMode,
        customer_id: selectedCustomerId ? Number(selectedCustomerId) : null,
        customer_name: custName,
        customer_phone: custPhone,
        customer_address: custAddress,
        customer_gstin: custGstin,
        deduct_stock: deductStock,
        items: cart,
        discount: discAmt,
        target_grand_total: targetApplied,
        old_gold_metal: oldGoldMetal,
        old_gold_desc: oldGoldDesc || (oldGoldMetal === 'SILVER' ? 'Old Silver Exchange' : 'Old Gold Exchange'),
        old_gold_weight: useOldGold ? Number(oldGoldWt) || 0 : 0,
        old_gold_purity: useOldGold ? Number(oldGoldPurity) || 0 : 0,
        old_gold_deduction: useOldGold ? Number(oldGoldDeduction) || 0 : 0,
        old_gold_rate: useOldGold ? oldGoldEffectiveRate10g : 0,
        old_gold_amount: oldGoldAmount,
        paid_cash: Number(paidCash) || 0,
        paid_upi: Number(paidUpi) || 0,
        paid_card: Number(paidCard) || 0,
        paid_bank: Number(paidBank) || 0,
        paid_advance: Number(paidAdvance) || 0,
        bank_account_id: (Number(paidUpi) > 0 || Number(paidCard) > 0 || Number(paidBank) > 0) && bankAccountId ? Number(bankAccountId) : null,
        rate_lock_days: isBooking ? Math.max(1, parseInt(rateLockDays, 10) || 7) : null,
        booked_until_date: isBooking ? bookedUntilDate : null,
        notes: isBooking
          ? effectiveBookingPolicy
          : sourceBooking
            ? `Final delivery invoice for booking ${sourceBooking.bill_no} (${sourceBooking.expired ? 'delivery-date rate applied' : 'booked rate honored'})`
            : '',
        source_booking_id: sourceBooking ? sourceBooking.id : null,
        photo_path: orderPhotoPath || '',
      };

      const saved = editingBill
        ? await api(`/api/invoices/${editingBill.id}`, { method: 'PUT', body: JSON.stringify(payload) })
        : await api('/api/invoices', { method: 'POST', body: JSON.stringify(payload) });

      const docName = billType === 'ADVANCE_BOOKING'
        ? 'Advance Booking Slip'
        : billType === 'ESTIMATE'
          ? 'Rough Estimate'
          : 'Tax Invoice';
      notify(`${editingBill ? 'Updated' : 'Saved'} ${docName} ${saved.bill_no}!`);
      resetEditor();
      await loadData();
      onPrintBill(saved);
    } catch (err) {
      notify(err.message || 'Could not save bill. Please check your entries.');
    } finally {
      setSaving(false);
    }
  }

  const matchingStock = inventory.filter((it) => {
    const q = tagInput.trim().toLowerCase();
    if (!q) return false;
    return (
      it.tag_code.toLowerCase().includes(q) ||
      it.name.toLowerCase().includes(q) ||
      (it.huid || '').toLowerCase().includes(q)
    );
  }).slice(0, 6);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
      <div className="page-header">
        <div>
          <h1>POS Billing & Rough Estimate Slips</h1>
          <p className="page-subtitle">
            Gold making by <strong>%</strong> · Silver making by <strong>₹/g</strong> · A4, A5 & 80mm Thermal printing.
          </p>
        </div>
        <div className="tabs" role="tablist">
          <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'NEW'} onClick={() => setTab('NEW')}>
            {editingBill ? `Editing ${editingBill.bill_no}` : 'New Bill / Estimate'}
          </button>
          <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'HISTORY'} onClick={() => setTab('HISTORY')}>
            Saved Bills & Slips ({bills.length})
          </button>
        </div>
      </div>

      {tab === 'NEW' ? (
        <form onSubmit={handleSaveBill} className="billing-layout">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {editingBill && (
              <div className="callout-info" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <span>
                  Editing <strong>{editingBill.bill_no}</strong>
                  {editingBill.source_booking_no ? ` (transferred from ${editingBill.source_booking_no})` : ''}
                  {' '}— saving will update this bill and automatically adjust stock, Udhaar & cashbook.
                </span>
                <button type="button" className="btn btn-sm" onClick={resetEditor}>
                  <X size={14} /> Cancel Edit
                </button>
              </div>
            )}
            {sourceBooking && (
              <div
                className="callout-info"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem',
                  borderColor: sourceBooking.expired ? '#f59e0b' : 'var(--emerald)',
                  background: sourceBooking.expired ? '#fffbeb' : '#ecfdf5',
                }}
              >
                <div>
                  <strong>Delivering Order Booking {sourceBooking.bill_no}</strong> (Booked {formatDate(sourceBooking.bill_date)} · Advance Paid {formatINR(sourceBooking.booking_advance)}):{' '}
                  {sourceBooking.expired ? (
                    <span style={{ color: '#92400e', fontWeight: 600 }}>
                      Rate lock expired on {formatDate(sourceBooking.booked_until_date)} — today's delivery-date metal rates have been applied.
                    </span>
                  ) : (
                    <span style={{ color: '#065f46', fontWeight: 600 }}>
                      Within {sourceBooking.rate_lock_days || 7}-day lock period (valid till {formatDate(sourceBooking.booked_until_date)}) — original booked rates applied!
                    </span>
                  )}
                </div>
                <button type="button" className="btn btn-sm" onClick={resetEditor}>
                  <X size={14} /> Cancel Conversion
                </button>
              </div>
            )}
            {/* Bill Type & Customer */}
            <section className="card">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.9rem' }}>
                <div className="tabs" role="tablist" aria-label="Bill type">
                  <button
                    type="button"
                    role="tab"
                    className="tab-btn"
                    disabled={Boolean(editingBill || sourceBooking)}
                    aria-selected={billType === 'TAX_INVOICE'}
                    onClick={() => setBillType('TAX_INVOICE')}
                  >
                    Tax Invoice (GST 3%)
                  </button>
                  <button
                    type="button"
                    role="tab"
                    className="tab-btn"
                    disabled={Boolean(editingBill || sourceBooking)}
                    aria-selected={billType === 'ESTIMATE'}
                    onClick={() => setBillType('ESTIMATE')}
                  >
                    Rough Estimate Slip (No GST)
                  </button>
                  <button
                    type="button"
                    role="tab"
                    className="tab-btn"
                    disabled={Boolean(editingBill || sourceBooking)}
                    aria-selected={billType === 'ADVANCE_BOOKING'}
                    onClick={() => setBillType('ADVANCE_BOOKING')}
                  >
                    Advance Order Booking
                  </button>
                </div>

                {!isBooking && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.88rem', fontWeight: 600 }}>
                    <input type="checkbox" checked={deductStock} onChange={(e) => setDeductStock(e.target.checked)} />
                    Mark tagged items as Sold
                  </label>
                )}
              </div>

              <div className="form-grid">
                <div className="field">
                  <label htmlFor="bill-cust-pick">Existing Customer</label>
                  <select id="bill-cust-pick" value={selectedCustomerId} onChange={(e) => selectCustomer(e.target.value)}>
                    <option value="">Walk-in / New Customer</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.phone ? `(${c.phone})` : ''} {c.udhaar_balance > 0 ? `— Due ₹${c.udhaar_balance}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="bill-cname">Customer Name *</label>
                  <input id="bill-cname" required value={custName} onChange={(e) => setCustName(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="bill-cphone">Phone</label>
                  <input id="bill-cphone" value={custPhone} onChange={(e) => setCustPhone(e.target.value)} placeholder="Auto-saves to Contacts" />
                </div>
                <div className="field">
                  <label htmlFor="bill-caddr">Address</label>
                  <input id="bill-caddr" value={custAddress} onChange={(e) => setCustAddress(e.target.value)} placeholder="Optional address" />
                </div>
                <div className="field">
                  <label htmlFor="bill-date">{isBooking ? 'Booking Date' : 'Bill Date'}</label>
                  <input id="bill-date" type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} />
                </div>
              </div>

              {isBooking && (
                <div
                  style={{
                    marginTop: '0.85rem',
                    padding: '0.85rem',
                    background: 'var(--gold-soft)',
                    border: '1px solid #ecd49a',
                    borderRadius: 'var(--radius-sm)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.65rem',
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                    <div className="field" style={{ flex: '0 0 175px' }}>
                      <label htmlFor="lock-days">Rate Booked For (Days)</label>
                      <input
                        id="lock-days"
                        type="number"
                        min="1"
                        max="365"
                        value={rateLockDays}
                        onChange={(e) => setRateLockDays(e.target.value)}
                      />
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
                      <span className="field-hint" style={{ marginInlineEnd: 4 }}>Quick days:</span>
                      {[3, 5, 7, 15, 30].map((d) => (
                        <button
                          key={d}
                          type="button"
                          className={`btn btn-sm ${Number(rateLockDays) === d ? 'btn-primary' : ''}`}
                          onClick={() => setRateLockDays(String(d))}
                        >
                          {d}d
                        </button>
                      ))}
                    </div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#6b4503' }}>
                      <Clock size={14} style={{ verticalAlign: '-2px', marginInlineEnd: 4 }} />
                      Rate Valid Until: <span>{formatDate(bookedUntilDate)}</span>
                    </div>
                  </div>
                  <div className="field">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label htmlFor="booking-policy">Rate-Lock Policy Printed on Slip</label>
                      {bookingNotesCustom && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            setBookingNotesCustom(false);
                            setBookingNotes('');
                          }}
                        >
                          Reset Default Wording
                        </button>
                      )}
                    </div>
                    <textarea
                      id="booking-policy"
                      rows={2}
                      value={effectiveBookingPolicy}
                      onChange={(e) => {
                        setBookingNotesCustom(true);
                        setBookingNotes(e.target.value);
                      }}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="booking-photo">
                      Custom Order Reference Photo (Optional)
                      <InfoTip text="Attach a design photo shared by the customer so there is zero confusion when crafting and delivering the order." />
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                      {orderPhotoPath && <img src={orderPhotoPath} alt="Custom order reference" className="photo-thumb-lg" />}
                      <input
                        id="booking-photo"
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const dataUrl = await resizeImageToDataUrl(file);
                            const up = await api('/api/uploads/photo', { method: 'POST', body: JSON.stringify({ dataUrl, label: 'order' }) });
                            setOrderPhotoPath(up.path);
                            notify('Custom order photo attached!');
                          } catch (err) {
                            notify(err.message);
                          }
                        }}
                      />
                      {orderPhotoPath && (
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => setOrderPhotoPath('')}>Remove</button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Add Items */}
            <section className="card">
              <div className="card-header">
                <h2 className="card-title">Add Jewellery Items</h2>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-sm" onClick={() => addCustomLine('GOLD')}>
                    <Plus size={14} /> Gold Custom Line (%)
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => addCustomLine('SILVER')}>
                    <Plus size={14} /> Silver Custom Line (₹/g)
                  </button>
                </div>
              </div>

              <div className="field" style={{ position: 'relative' }}>
                <label htmlFor="bill-scan">Scan Tag Code or Search Stock Item</label>
                <input
                  id="bill-scan"
                  type="search"
                  placeholder="Type e.g. GLD-1001, Chain, Payal, or HUID..."
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                />
                {matchingStock.length > 0 && (
                  <div style={{
                    border: '1px solid var(--border-strong)',
                    borderRadius: 'var(--radius-sm)',
                    background: '#fff',
                    marginTop: 4,
                    display: 'flex',
                    flexDirection: 'column',
                  }}>
                    {matchingStock.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => addStockItem(m)}
                        style={{
                          textAlign: 'start',
                          padding: '0.55rem 0.75rem',
                          border: 0,
                          borderBottom: '1px solid var(--border)',
                          background: 'transparent',
                          display: 'flex',
                          justifyContent: 'space-between',
                        }}
                      >
                        <span><strong>{m.tag_code}</strong> — {m.name} ({m.purity_percent}%)</span>
                        <span>{m.quantity ?? 1} pcs · Net {Number(m.net_weight).toFixed(3)} g · {m.making_type === 'PER_GRAM' ? `₹${m.making_value}/g` : `${m.making_value}%`}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {cart.length === 0 ? (
                <div className="callout-info" style={{ marginTop: '0.85rem' }}>
                  Search a tagged item above (like <strong>GLD-1001</strong> or <strong>SLV-2001</strong>) or click <strong>Gold/Silver Custom Line</strong> to start billing.
                </div>
              ) : (
                <div tabIndex={0} role="region" aria-label="Bill line items" className="table-wrapper" style={{ marginTop: '0.9rem' }}>
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>Item & Purity</th>
                        <th className="num">Qty</th>
                        <th className="num">Net Wt (g)</th>
                        <th className="num">Rate (₹/g)</th>
                        <th className="num">Making</th>
                        <th className="num">Stone (₹)</th>
                        <th className="num">Total</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {computedCart.map((line) => (
                        <tr key={line.key}>
                          <td>
                            <input
                              aria-label="Item name"
                              value={line.item_name}
                              onChange={(e) => updateLine(line.key, 'item_name', e.target.value)}
                              style={{ inlineSize: '165px', padding: '0.3rem 0.45rem', border: '1px solid var(--border-strong)', borderRadius: 6 }}
                            />
                            <div style={{ display: 'flex', gap: 4, marginTop: 4, alignItems: 'center' }}>
                              <select
                                aria-label="Metal purity"
                                value={line.metal_code}
                                onChange={(e) => updateLine(line.key, 'metal_code', e.target.value)}
                                style={{ fontSize: '0.78rem', padding: '0.2rem', border: '1px solid var(--border)', borderRadius: 6 }}
                              >
                                {rates.map((r) => <option key={r.metal_code} value={r.metal_code}>{r.metal_label}</option>)}
                                <option value="CUSTOM_GOLD">Custom Gold %</option>
                                <option value="CUSTOM_SILVER">Custom Silver %</option>
                              </select>
                              <input
                                type="number"
                                step="0.1"
                                aria-label="Manual purity percent"
                                value={line.purity_percent}
                                onChange={(e) => updateLine(line.key, 'purity_percent', e.target.value)}
                                style={{ inlineSize: '52px', fontSize: '0.78rem', textAlign: 'end', padding: '0.2rem', border: '1px solid var(--border)', borderRadius: 6 }}
                                title="Manual Purity %"
                              />
                              <span style={{ fontSize: '0.75rem' }}>%</span>
                            </div>
                            {line.avail_qty > 1 && (
                              <div className="field-hint">Stock lot: {line.avail_qty} pcs · {line.avail_net?.toFixed(3)} g</div>
                            )}
                          </td>
                          <td className="num">
                            <input
                              type="number"
                              min="1"
                              step="1"
                              aria-label="Sold quantity pcs"
                              value={line.quantity ?? 1}
                              onChange={(e) => updateLine(line.key, 'quantity', e.target.value)}
                              style={{ inlineSize: '46px', textAlign: 'end', padding: '0.26rem', border: '1px solid var(--border-strong)', borderRadius: 6 }}
                            />
                          </td>
                          <td className="num">
                            <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                              <input
                                type="number"
                                step="0.001"
                                aria-label="Net weight"
                                value={line.net_weight}
                                onChange={(e) => updateLine(line.key, 'net_weight', e.target.value)}
                                style={{ inlineSize: '70px', textAlign: 'end', padding: '0.26rem', border: '1px solid var(--border-strong)', borderRadius: 6 }}
                              />
                              <ScaleReadButton
                                baudRate={settings?.scaleBaudRate || 9600}
                                notify={notify}
                                onWeight={(g) => updateLine(line.key, 'net_weight', String(g))}
                              />
                            </div>
                          </td>
                          <td className="num">
                            <input
                              type="number"
                              step="1"
                              aria-label="Rate per gram"
                              value={line.rate_per_gram}
                              onChange={(e) => updateLine(line.key, 'rate_per_gram', e.target.value)}
                              style={{ inlineSize: '74px', textAlign: 'end', padding: '0.26rem', border: '1px solid var(--border-strong)', borderRadius: 6 }}
                            />
                          </td>
                          <td className="num">
                            <div style={{ display: 'flex', gap: 3, justifyContent: 'flex-end', alignItems: 'center' }}>
                              <input
                                type="number"
                                step="0.1"
                                aria-label="Making charge value"
                                value={line.making_value}
                                onChange={(e) => updateLine(line.key, 'making_value', e.target.value)}
                                style={{ inlineSize: '52px', textAlign: 'end', padding: '0.26rem', border: '1px solid var(--border-strong)', borderRadius: 6 }}
                              />
                              <select
                                aria-label="Making charge mode"
                                value={line.making_type}
                                onChange={(e) => updateLine(line.key, 'making_type', e.target.value)}
                                style={{ fontSize: '0.74rem', padding: '0.22rem', border: '1px solid var(--border)', borderRadius: 6 }}
                              >
                                <option value="PERCENT">%</option>
                                <option value="PER_GRAM">₹/g</option>
                              </select>
                            </div>
                            <div className="field-hint">{formatINR(line.making_amount)}</div>
                          </td>
                          <td className="num">
                            <input
                              type="number"
                              step="1"
                              aria-label="Stone charge"
                              value={line.stone_charge}
                              onChange={(e) => updateLine(line.key, 'stone_charge', e.target.value)}
                              style={{ inlineSize: '60px', textAlign: 'end', padding: '0.26rem', border: '1px solid var(--border-strong)', borderRadius: 6 }}
                            />
                          </td>
                          <td className="num"><strong>{formatINR(line.line_total)}</strong></td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              aria-label="Remove item"
                              onClick={() => setCart((prev) => prev.filter((x) => x.key !== line.key))}
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Old Gold / Old Silver Deduction */}
            <section className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
                  <input type="checkbox" checked={useOldGold} onChange={(e) => setUseOldGold(e.target.checked)} />
                  <Calculator size={16} /> Old Gold / Silver Deduction
                  <InfoTip text="Customer bill shows ONLY 'Old Gold Deduction: -₹Amount' or 'Old Silver Deduction: -₹Amount' — weight, purity, and your internal rate are NEVER printed on the bill. They are saved privately in Old Gold & Melting." />
                </label>
                {useOldGold && <span className="badge badge-gold">{oldMetalLabel}: -{formatINR(oldGoldAmount)}</span>}
              </div>
              {useOldGold && (
                <>
                  <div className="form-grid" style={{ marginTop: '0.85rem' }}>
                    <div className="field">
                      <label htmlFor="og-metal">Metal</label>
                      <select
                        id="og-metal"
                        value={oldGoldMetal}
                        onChange={(e) => {
                          const next = e.target.value;
                          setOldGoldMetal(next);
                          if (oldGoldDesc === 'Old Gold Exchange' || oldGoldDesc === 'Old Silver Exchange') {
                            setOldGoldDesc(next === 'SILVER' ? 'Old Silver Exchange' : 'Old Gold Exchange');
                          }
                          if (next === 'SILVER') {
                            setOldGoldPurity('92.5');
                            const sRate = rates?.find((r) => r.metal_code === 'SILVER_999')?.rate_per_10g;
                            if (sRate) setOldGoldRate(String(sRate));
                          } else {
                            setOldGoldPurity('75');
                            const gRate = rates?.find((r) => r.metal_code === 'GOLD_24K')?.rate_per_10g;
                            if (gRate) setOldGoldRate(String(gRate));
                          }
                        }}
                      >
                        <option value="GOLD">Old Gold</option>
                        <option value="SILVER">Old Silver</option>
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="og-desc">Internal Item Note</label>
                      <input id="og-desc" value={oldGoldDesc} onChange={(e) => setOldGoldDesc(e.target.value)} placeholder="e.g. Old 18kt ring" />
                    </div>
                    <div className="field">
                      <label htmlFor="og-wt">Weight (g) (private)</label>
                      <input id="og-wt" type="number" step="0.001" value={oldGoldWt} onChange={(e) => setOldGoldWt(e.target.value)} />
                    </div>
                    <div className="field">
                      <label htmlFor="og-pur">Purity % (private)</label>
                      <input id="og-pur" type="number" step="0.1" value={oldGoldPurity} onChange={(e) => setOldGoldPurity(e.target.value)} />
                    </div>
                    <div className="field">
                      <label htmlFor="og-ded">Deduction % (private)</label>
                      <input id="og-ded" type="number" step="0.1" value={oldGoldDeduction} onChange={(e) => setOldGoldDeduction(e.target.value)} />
                    </div>
                    <div className="field">
                      <label htmlFor="og-rate">Your Rate ₹/10g (private)</label>
                      <input id="og-rate" type="number" step="1" value={oldGoldRate} onChange={(e) => setOldGoldRate(e.target.value)} />
                    </div>
                    <div className="field">
                      <label htmlFor="og-agreed">Agreed Deduction Value (₹) *</label>
                      <input
                        id="og-agreed"
                        type="number"
                        step="1"
                        placeholder={String(oldGoldAutoAmount || 0)}
                        value={oldGoldAgreed}
                        onChange={(e) => setOldGoldAgreed(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="field-hint" style={{ marginTop: '0.5rem' }}>
                    Customer bill prints only <strong>{oldMetalLabel}: -{formatINR(oldGoldAmount)}</strong> (no purity or weight shown).
                    {oldGoldAgreed !== '' && Number(oldGoldWt) > 0 && (
                      <> Saved privately with effective rate <strong>{formatINR(oldGoldEffectiveRate10g)}/10g</strong> ({oldGoldWt}g @ {oldGoldPurity}%).</>
                    )}
                    {oldGoldAgreed === '' && (
                      <> Leave Agreed Value blank to auto-calculate ({formatINR(oldGoldAutoAmount)}).</>
                    )}
                  </div>
                </>
              )}
            </section>
          </div>

          {/* Summary & Payment Sidebar */}
          <aside className="card" style={{ position: 'sticky', insetBlockStart: '74px', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <h2 className="card-title">
              {isBooking
                ? 'Advance Booking Summary'
                : billType === 'ESTIMATE'
                  ? 'Rough Estimate Summary'
                  : 'Tax Invoice Summary'}
            </h2>

            {isBooking ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.92rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Total Booked Weight:</span>
                  <strong>{bookedTotalWeight.toFixed(3)} g</strong>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', borderTop: '1px solid var(--border)', paddingTop: '0.45rem' }}>
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem', fontWeight: 600 }}>Booked Metal Rate(s):</span>
                  {bookedRateEntries.length === 0 ? (
                    <span className="field-hint">Add an item to lock today’s rate.</span>
                  ) : (
                    bookedRateEntries.map((r) => (
                      <div key={`${r.label}-${r.purity}-${r.ratePerGram}`} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem' }}>
                        <span>{r.label.replace(/_/g, ' ')} ({r.purity}%)</span>
                        <strong>{formatINR(r.ratePerGram)}/g <span className="field-hint">({formatINR(r.ratePerGram * 10)}/10g)</span></strong>
                      </div>
                    ))
                  )}
                </div>
                {useOldGold && oldGoldAmount > 0 && (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--emerald)', borderTop: '1px solid var(--border)', paddingTop: '0.4rem' }}>
                      <span>{oldMetalLabel} (as advance):</span><strong>+{formatINR(oldGoldAmount)}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem' }}>
                      <span>Cash / UPI / Bank Paid:</span><strong>{formatINR(totalPaid)}</strong>
                    </div>
                  </>
                )}
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  borderTop: '2px solid var(--border-strong)',
                  paddingTop: '0.6rem',
                  marginTop: '0.2rem',
                  fontSize: '1.15rem',
                  fontWeight: 800,
                }}>
                  <span>Advance Paid:</span>
                  <span style={{ color: 'var(--gold-strong)' }}>{formatINR(bookingAdvanceTotal)}</span>
                </div>
                <div className="field-hint">
                  Only booked weight, rate & advance appear on the booking slip. Final weight, making & 3% GST are calculated when transferred to a Tax Invoice.
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.92rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Metal Value:</span><strong>{formatINR(metalSubtotal)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Making Charges:</span><strong>{formatINR(makingTotal)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Stone / Extra:</span><strong>{formatINR(stoneTotal)}</strong>
                </div>

                <div className="field" style={{ marginTop: 4 }}>
                  <label htmlFor="bill-disc">Discount (₹)</label>
                  <input id="bill-disc" type="number" step="1" value={discount} onChange={(e) => setDiscount(e.target.value)} />
                </div>

                {billType === 'TAX_INVOICE' && (
                  <>
                    <div className="field">
                      <label htmlFor="bill-gstmode">GST Mode ({settings?.gstRate || 3}%)</label>
                      <select id="bill-gstmode" value={gstMode} onChange={(e) => setGstMode(e.target.value)}>
                        <option value="CGST_SGST">CGST 1.5% + SGST 1.5%</option>
                        <option value="IGST">IGST 3% (Outstation)</option>
                      </select>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>GST ({settings?.gstRate || 3}%):</span><strong>{formatINR(gstTotal)}</strong>
                    </div>
                  </>
                )}

                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  borderTop: '1px solid var(--border-strong)',
                  paddingTop: '0.45rem',
                  marginTop: '0.2rem',
                  fontSize: '1.05rem',
                  fontWeight: 700,
                }}>
                  <span>Final Bill Amount:</span>
                  <span>{formatINR(billTotal)}</span>
                </div>

                {paidAdvNum > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--emerald)' }}>
                    <span>Advance Already Paid:</span><strong>-{formatINR(paidAdvNum)}</strong>
                  </div>
                )}

                {useOldGold && oldGoldAmount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--emerald)' }}>
                    <span>{oldMetalLabel}:</span><strong>-{formatINR(oldGoldAmount)}</strong>
                  </div>
                )}

                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  borderTop: '2px solid var(--border-strong)',
                  paddingTop: '0.6rem',
                  marginTop: '0.2rem',
                  fontSize: '1.2rem',
                  fontWeight: 800,
                }}>
                  <span>{(paidAdvNum > 0 || (useOldGold && oldGoldAmount > 0)) ? 'Yet to be Taken:' : 'Net Payable:'}</span>
                  <span style={{ color: 'var(--gold-strong)' }}>{formatINR(yetToBeTaken)}</span>
                </div>

                <div style={{
                  background: 'var(--gold-soft)',
                  border: '1px solid #f2dca4',
                  borderRadius: 'var(--radius-sm)',
                  padding: '0.65rem',
                  marginTop: '0.35rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.4rem',
                }}>
                  <label htmlFor="target-bargain" style={{ fontSize: '0.82rem', fontWeight: 700, color: '#5d4004' }}>
                    Bargained / Final Bill Amount (₹)
                    <InfoTip text="Enter the agreed Final Bill Amount (incl. GST, BEFORE subtracting Advance & Old Gold). JewelFlow auto-calculates making charges & GST to match that bill total, then subtracts Advance & Old Gold to show Yet to be Taken." />
                  </label>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <input
                      id="target-bargain"
                      type="number"
                      step="1"
                      placeholder="e.g. 132000"
                      value={targetAmount}
                      onChange={(e) => setTargetAmount(e.target.value)}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        padding: '0.4rem 0.55rem',
                        borderRadius: 6,
                        border: '1px solid var(--border-strong)',
                        background: '#fff',
                      }}
                    />
                    <button type="button" className="btn btn-sm btn-primary" onClick={applyBargainedAmount}>
                      Auto-Adjust
                    </button>
                  </div>
                  <span className="field-hint">
                    Final bill amount (incl. GST) before subtracting Advance & Old Gold.
                  </span>
                </div>
              </div>
            )}

            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '0.88rem' }}>{isBooking ? 'Booking Advance Received' : 'Payment Received'}</strong>
                {!isBooking && (
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        const rem = Math.max(0, Math.round((grandTotal - (Number(paidAdvance) || 0)) * 100) / 100);
                        setPaidCash(String(rem));
                        setPaidUpi('0');
                        setPaidCard('0');
                        setPaidBank('0');
                      }}
                    >
                      Full Cash
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        const rem = Math.max(0, Math.round((grandTotal - (Number(paidAdvance) || 0)) * 100) / 100);
                        setPaidUpi(String(rem));
                        setPaidCash('0');
                        setPaidCard('0');
                        setPaidBank('0');
                      }}
                    >
                      Full UPI
                    </button>
                  </div>
                )}
              </div>
              {(Number(paidAdvance) > 0 || sourceBooking) && (
                <div className="field" style={{ background: '#ecfdf5', padding: '0.45rem 0.55rem', borderRadius: 6, border: '1px solid #a7f3d0' }}>
                  <label htmlFor="pay-advance">Advance Already Paid (Credited)</label>
                  <input
                    id="pay-advance"
                    type="number"
                    step="1"
                    value={paidAdvance}
                    onChange={(e) => setPaidAdvance(e.target.value)}
                  />
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                <div className="field">
                  <label htmlFor="pay-cash">Cash (₹)</label>
                  <input id="pay-cash" type="number" step="1" value={paidCash} onChange={(e) => setPaidCash(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="pay-upi">UPI (₹)</label>
                  <input id="pay-upi" type="number" step="1" value={paidUpi} onChange={(e) => setPaidUpi(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="pay-card">Card (₹)</label>
                  <input id="pay-card" type="number" step="1" value={paidCard} onChange={(e) => setPaidCard(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="pay-bank">Bank / RTGS (₹)</label>
                  <input id="pay-bank" type="number" step="1" value={paidBank} onChange={(e) => setPaidBank(e.target.value)} />
                </div>
              </div>
              {(Number(paidUpi) > 0 || Number(paidCard) > 0 || Number(paidBank) > 0) && bankAccounts.length > 0 && (
                <div className="field">
                  <label htmlFor="pay-bk-acc">Received Into Bank Account</label>
                  <select id="pay-bk-acc" value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)}>
                    <option value="">General / Unassigned Bank</option>
                    {bankAccounts.map((bk) => <option key={bk.id} value={bk.id}>{bk.bank_name}</option>)}
                  </select>
                </div>
              )}

              {!isBooking && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', fontWeight: 700 }}>
                  <span>Balance Due (Udhaar):</span>
                  <span style={{ color: balanceDue > 0 ? 'var(--rose)' : 'var(--emerald)' }}>
                    {formatINR(balanceDue)}
                  </span>
                </div>
              )}
            </div>

            <button type="submit" className="btn btn-primary" disabled={saving || cart.length === 0}>
              <Receipt size={17} />
              {saving
                ? 'Saving...'
                : editingBill
                  ? `Update & Print ${editingBill.bill_no}`
                  : isBooking
                    ? 'Save & Print Booking Slip'
                    : billType === 'ESTIMATE'
                      ? 'Save & Print Estimate Slip'
                      : sourceBooking
                        ? 'Generate Final Delivery Invoice'
                        : 'Save & Print Tax Invoice'}
            </button>
          </aside>
        </form>
      ) : (
        <section className="card">
          <search>
            <div className="search-bar">
              <div style={{ position: 'relative', flex: '1 1 250px' }}>
                <Search size={16} style={{ position: 'absolute', insetInlineStart: 12, insetBlockStart: 12, color: 'var(--text-muted)' }} />
                <input
                  type="search"
                  placeholder="Search bill number, customer name, or phone..."
                  value={billSearch}
                  onChange={(e) => setBillSearch(e.target.value)}
                  style={{ inlineSize: '100%', paddingInlineStart: 36 }}
                />
              </div>
              <select value={billFilter} onChange={(e) => setBillFilter(e.target.value)}>
                <option value="ALL">All Bills, Bookings & Estimates</option>
                <option value="TAX_INVOICE">Tax Invoices Only</option>
                <option value="ADVANCE_BOOKING">Advance Order Bookings Only</option>
                <option value="ESTIMATE">Rough Estimate Slips Only</option>
              </select>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
                <input type="checkbox" checked={showVoided} onChange={(e) => setShowVoided(e.target.checked)} />
                Show Voided
              </label>
            </div>
          </search>

          <div tabIndex={0} role="region" aria-label="Saved bills list" className="table-wrapper" style={{ marginTop: '0.9rem' }}>
            <table className="erp-table responsive-stack">
              <thead>
                <tr>
                  <th>Bill No</th>
                  <th>Type</th>
                  <th>Date</th>
                  <th>Customer</th>
                  <th className="num">Net Payable</th>
                  <th className="num">Paid</th>
                  <th className="num">Due</th>
                  <th>Print</th>
                </tr>
              </thead>
              <tbody>
                {bills.length === 0 ? (
                  <tr><td colSpan={8}>No bills recorded yet.</td></tr>
                ) : bills.map((b) => (
                  <tr key={b.id}>
                    <th>{b.bill_no}</th>
                    <td data-label="Type">
                      {b.bill_type === 'ADVANCE_BOOKING' ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                          <span className="badge badge-indigo">Advance Booking</span>
                          {b.booking_status === 'DELIVERED' ? (
                            <span className="badge badge-green">
                              Invoiced{b.converted_invoice_no ? ` → ${b.converted_invoice_no}` : ''}
                            </span>
                          ) : b.booked_until_date && todayLocalDate() > b.booked_until_date ? (
                            <span className="badge badge-red">Lock Expired ({formatDate(b.booked_until_date)})</span>
                          ) : (
                            <span className="badge badge-gold">Valid till {formatDate(b.booked_until_date)}</span>
                          )}
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                          <span className={`badge ${b.bill_type === 'ESTIMATE' ? 'badge-indigo' : 'badge-gold'}`}>
                            {b.bill_type === 'ESTIMATE' ? 'Estimate Slip' : 'Tax Invoice'}
                          </span>
                          {b.source_booking_no && (
                            <span className="badge badge-green">From {b.source_booking_no}</span>
                          )}
                        </div>
                      )}
                    </td>
                    <td data-label="Date">{formatDate(b.bill_date)}</td>
                    <td data-label="Customer">
                      {b.customer_name}
                      {b.customer_phone && <div className="field-hint">{b.customer_phone}</div>}
                    </td>
                    <td data-label="Net Payable" className="num"><strong>{formatINR(b.grand_total)}</strong></td>
                    <td data-label="Paid" className="num">
                      {formatINR(b.total_paid)}
                      {b.bill_type === 'ADVANCE_BOOKING' && Number(b.payment_count) > 0 && (
                        <div className="field-hint">{b.payment_count} {Number(b.payment_count) === 1 ? 'entry' : 'entries'}</div>
                      )}
                      {b.bill_type === 'TAX_INVOICE' && Number(b.paid_advance) > 0 && (
                        <div className="field-hint">Adv {formatINR(b.paid_advance, 0)}</div>
                      )}
                    </td>
                    <td data-label="Due" className="num">
                      {b.status === 'VOIDED'
                        ? <span className="badge badge-red">VOIDED</span>
                        : b.balance_due > 0 ? <span className="badge badge-red">{formatINR(b.balance_due)}</span> : <span className="badge badge-green">Paid</span>}
                    </td>
                    <td data-label="Print">
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={async () => {
                            const full = await api(`/api/invoices/${b.id}`);
                            onPrintBill(full);
                          }}
                        >
                          <Printer size={14} /> A4 / A5 / 80mm
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-emerald"
                          onClick={async () => {
                            const full = await api(`/api/invoices/${b.id}`);
                            onWhatsApp({
                              name: full.customer_name,
                              phone: full.customer_phone || '',
                              message: buildBillWhatsAppText(full, settings),
                            });
                          }}
                        >
                          <MessageCircle size={14} /> WhatsApp
                        </button>
                        {b.bill_type === 'ADVANCE_BOOKING' && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setPaymentsModalBooking(b)}
                            title="Add, edit, or delete dated partial advance payments"
                          >
                            <Wallet size={14} /> Payments{Number(b.payment_count) > 0 ? ` (${b.payment_count})` : ''}
                          </button>
                        )}
                        {b.bill_type === 'ADVANCE_BOOKING' && b.booking_status !== 'DELIVERED' && (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => startDeliverBooking(b)}
                            title="Transfer this advance order into a final Tax Invoice (keeps advance credited)"
                          >
                            <CheckCircle2 size={14} /> Transfer to Invoice
                          </button>
                        )}
                        {b.bill_type === 'ADVANCE_BOOKING' && b.booking_status === 'DELIVERED' && b.converted_invoice_id && (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={async () => {
                                const inv = await api(`/api/invoices/${b.converted_invoice_id}`);
                                onPrintBill(inv);
                              }}
                              title={`Open final Tax Invoice ${b.converted_invoice_no || ''}`}
                            >
                              <Receipt size={14} /> View {b.converted_invoice_no || 'Invoice'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => startEditBill({ id: b.converted_invoice_id })}
                              title={`Record payment or keep balance in Udhaar on ${b.converted_invoice_no || 'Invoice'}`}
                            >
                              <Edit3 size={14} /> Settle Invoice
                            </button>
                          </>
                        )}
                        {b.bill_type === 'ESTIMATE' && b.status !== 'VOIDED' && (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => startConvertEstimate(b)}
                            title="Load this rough estimate directly into a GST Tax Invoice"
                          >
                            <Receipt size={14} /> Make Tax Bill
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => startEditBill(b)}
                          title="Edit bill"
                        >
                          <Edit3 size={14} /> Edit
                        </button>
                        {b.bill_type === 'TAX_INVOICE' && b.status !== 'VOIDED' && (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => voidTaxInvoice(b)}
                            title="Void / cancel Tax Invoice (reverses stock & Udhaar, hides from main list, keeps audit record)"
                          >
                            <X size={14} /> Void
                          </button>
                        )}
                        {(b.bill_type === 'ESTIMATE' || (b.bill_type === 'ADVANCE_BOOKING' && b.booking_status !== 'DELIVERED')) && (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => deleteEstimateOrBooking(b)}
                            title={b.bill_type === 'ADVANCE_BOOKING' ? 'Delete Advance Booking' : 'Delete Rough Estimate Slip'}
                          >
                            <Trash2 size={14} /> Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <AdvancePaymentsModal
        booking={paymentsModalBooking}
        onUpdated={() => loadData()}
        onPrintSlip={(updated) => onPrintBill(updated)}
        onClose={() => setPaymentsModalBooking(null)}
        notify={notify}
      />
    </div>
  );
}
