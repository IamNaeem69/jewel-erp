import { useEffect, useRef, useState } from 'react';
import { UserPlus, X } from 'lucide-react';
import { api, formatINR, resizeImageToDataUrl, todayLocalDate } from '../utils/format.js';
import InfoTip from './InfoTip.jsx';
import ScaleReadButton from './ScaleReadButton.jsx';

function parseHuidList(raw) {
  return String(raw || '')
    .split(/[\s,;]+/)
    .map((x) => x.trim().toUpperCase())
    .filter(Boolean);
}

export default function AddReceiveStockModal({
  open,
  defaultSource = 'OPENING', // 'OPENING' | 'SUPPLIER' | 'KARIGAR'
  defaultFolderId = '',
  rates = [],
  settings = {},
  folders = [],
  suppliers = [],
  karigars = [],
  onSuppliersChange,
  onKarigarsChange,
  onSaved,
  onClose,
  notify,
}) {
  const dlgRef = useRef(null);
  const addPartyRef = useRef(null);

  const [source, setSource] = useState(defaultSource);
  const [addPartyType, setAddPartyType] = useState('SUPPLIER');
  const [newParty, setNewParty] = useState({ name: '', phone: '', extra: '' });
  const [saving, setSaving] = useState(false);

  const gold24Rate = String(rates.find((r) => r.metal_code === 'GOLD_24K')?.rate_per_10g || '78500');
  const silver999Rate = String(rates.find((r) => r.metal_code === 'SILVER_999')?.rate_per_10g || '1000');

  const [form, setForm] = useState({
    name: '',
    tag_code: '',
    folder_id: defaultFolderId ? String(defaultFolderId) : '',
    metal_group: 'GOLD',
    metal_code: 'GOLD_22K',
    purity_percent: '91.6',
    unit: 'PCS',
    quantity: '1',
    gross_weight: '',
    stone_weight: '0',
    huid: '',
    fine_rate_per_10g: gold24Rate,
    purchase_date: todayLocalDate(),
    making_type: 'PERCENT',
    making_value: String(settings?.defaultGoldMakingPct || '12'),
    stone_charge: '0',
    photo_path: '',
    supplier_id: '',
    karigar_id: '',
    wastage_percent: String(settings?.defaultWastagePct || '3.0'),
    labour_type: 'PER_GRAM',
    labour_rate: '0',
    huid_charge_type: 'PER_PIECE',
    huid_rate: '0',
    settlement_mode: 'FINE_LEDGER',
    supplier_bill_no: '',
    book_type: 'INTERNAL',
    gst_mode: 'CGST_SGST',
    gst_rate: String(settings?.gstRate || '3'),
    add_to_inventory: true,
    notes: '',
  });

  useEffect(() => {
    const dlg = dlgRef.current;
    if (!open) {
      if (dlg?.open) dlg.close();
      return;
    }
    setSource(defaultSource);
    const g24 = String(rates.find((r) => r.metal_code === 'GOLD_24K')?.rate_per_10g || '78500');
    setForm((prev) => ({
      ...prev,
      name: '',
      tag_code: '',
      folder_id: defaultFolderId ? String(defaultFolderId) : '',
      metal_group: 'GOLD',
      metal_code: 'GOLD_22K',
      purity_percent: '91.6',
      unit: 'PCS',
      quantity: '1',
      gross_weight: '',
      stone_weight: '0',
      huid: '',
      fine_rate_per_10g: g24,
      purchase_date: todayLocalDate(),
      making_type: 'PERCENT',
      making_value: String(settings?.defaultGoldMakingPct || '12'),
      stone_charge: '0',
      photo_path: '',
      wastage_percent: String(settings?.defaultWastagePct || '3.0'),
      labour_type: 'PER_GRAM',
      labour_rate: '0',
      huid_charge_type: 'PER_PIECE',
      huid_rate: '0',
      settlement_mode: 'FINE_LEDGER',
      supplier_bill_no: '',
      book_type: 'INTERNAL',
      gst_mode: 'CGST_SGST',
      gst_rate: String(settings?.gstRate || '3'),
      add_to_inventory: true,
      supplier_id: prev.supplier_id || (suppliers[0]?.id ? String(suppliers[0].id) : ''),
      karigar_id: prev.karigar_id || (karigars[0]?.id ? String(karigars[0].id) : ''),
      notes: '',
    }));
    if (dlg && !dlg.open) dlg.showModal();
  }, [open, defaultSource, defaultFolderId]);

  const folderMap = new Map(folders.map((f) => [f.id, f]));
  function folderPathLabel(f) {
    const parts = [f.name];
    let curr = f;
    let guard = 0;
    while (curr?.parent_id && folderMap.has(curr.parent_id) && guard < 6) {
      curr = folderMap.get(curr.parent_id);
      parts.unshift(curr.name);
      guard++;
    }
    return parts.join(' › ');
  }

  function handleMetalSelect(code) {
    if (code === 'CUSTOM_GOLD' || code === 'CUSTOM_SILVER') {
      const isSil = code === 'CUSTOM_SILVER';
      setForm((prev) => ({
        ...prev,
        metal_code: code,
        metal_group: isSil ? 'SILVER' : 'GOLD',
        fine_rate_per_10g: isSil ? silver999Rate : gold24Rate,
        making_type: isSil ? 'PER_GRAM' : 'PERCENT',
        making_value: isSil ? String(settings?.defaultSilverMakingPerGram || '25') : String(settings?.defaultGoldMakingPct || '12'),
        labour_type: isSil ? 'PER_KG' : 'PER_GRAM',
      }));
      return;
    }
    const r = rates.find((x) => x.metal_code === code);
    if (!r) return;
    const isSil = r.metal_group === 'SILVER';
    setForm((prev) => ({
      ...prev,
      metal_code: r.metal_code,
      metal_group: r.metal_group,
      purity_percent: String(r.purity_percent),
      fine_rate_per_10g: isSil ? silver999Rate : gold24Rate,
      making_type: isSil ? 'PER_GRAM' : 'PERCENT',
      making_value: isSil ? String(settings?.defaultSilverMakingPerGram || '25') : String(settings?.defaultGoldMakingPct || '12'),
      labour_type: isSil ? 'PER_KG' : 'PER_GRAM',
    }));
  }

  async function handlePhotoUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      const res = await api('/api/uploads/photo', { method: 'POST', body: JSON.stringify({ dataUrl }) });
      setForm((prev) => ({ ...prev, photo_path: res.path || res.photo_path || '' }));
      notify('Photo uploaded!');
    } catch (err) {
      notify(err.message);
    }
  }

  async function submitNewParty(e) {
    e.preventDefault();
    const nm = newParty.name.trim();
    if (!nm) return;
    try {
      if (addPartyType === 'KARIGAR') {
        const created = await api('/api/karigars', {
          method: 'POST',
          body: JSON.stringify({ name: nm, phone: newParty.phone.trim(), specialty: newParty.extra.trim() }),
        });
        onKarigarsChange?.([created, ...karigars]);
        setForm((prev) => ({ ...prev, karigar_id: String(created.id) }));
        notify(`Karigar "${created.name}" added & selected!`);
      } else {
        const created = await api('/api/suppliers', {
          method: 'POST',
          body: JSON.stringify({ name: nm, phone: newParty.phone.trim(), city: newParty.extra.trim() }),
        });
        onSuppliersChange?.([created, ...suppliers]);
        setForm((prev) => ({ ...prev, supplier_id: String(created.id) }));
        notify(`Supplier "${created.name}" added & selected!`);
      }
      addPartyRef.current?.close();
    } catch (err) {
      notify(err.message);
    }
  }

  const unitQty = Math.max(1, Number(form.quantity) || 1);
  const actualPieces = form.unit === 'PAIR' ? unitQty * 2 : unitQty;
  const gross = Number(form.gross_weight) || 0;
  const stone = Number(form.stone_weight) || 0;
  const netWt = Math.max(0, gross - stone);
  const purity = Number(form.purity_percent) || 0;
  const wastagePct = Number(form.wastage_percent) || 0;
  const fineRate = Number(form.fine_rate_per_10g) || 0;
  const purityRate10g = Math.round(fineRate * (purity / 100) * 100) / 100;
  const pureFine = netWt * (purity / 100);
  const wastageWt = netWt * (wastagePct / 100);
  const totalFinePayable = pureFine + wastageWt;
  const huidList = parseHuidList(form.huid);
  const normalizedHuid = huidList.join(', ');

  const labourRateNum = Number(form.labour_rate) || 0;
  const labourAmount = source === 'KARIGAR'
    ? (form.labour_type === 'PER_KG' ? (netWt / 1000) * labourRateNum : form.labour_type === 'PER_GRAM' ? netWt * labourRateNum : labourRateNum)
    : (form.labour_type === 'PER_KG' ? (netWt / 1000) * labourRateNum : form.labour_type === 'PER_GRAM' ? netWt * labourRateNum : labourRateNum);

  const huidRateNum = Number(form.huid_rate) || 0;
  const huidAmount = form.huid_charge_type === 'PER_PIECE'
    ? actualPieces * huidRateNum
    : form.huid_charge_type === 'PER_UNIT'
      ? unitQty * huidRateNum
      : huidRateNum;
  const totalCashCharges = labourAmount + huidAmount;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.name.trim()) {
      notify('Enter an item name / description.');
      return;
    }
    if (gross <= 0) {
      notify('Enter gross weight greater than 0.');
      return;
    }
    setSaving(true);
    try {
      if (source === 'OPENING') {
        await api('/api/inventory', {
          method: 'POST',
          body: JSON.stringify({
            name: form.name.trim(),
            tag_code: form.tag_code.trim(),
            folder_id: form.folder_id ? Number(form.folder_id) : null,
            metal_group: form.metal_group,
            metal_code: form.metal_code,
            purity_percent: purity,
            unit: form.unit,
            quantity: unitQty,
            gross_weight: gross,
            stone_weight: stone,
            huid: normalizedHuid,
            fine_rate_per_10g: fineRate,
            purchase_rate_per_10g: purityRate10g,
            purchase_date: form.purchase_date,
            making_type: form.making_type,
            making_value: Number(form.making_value || 0),
            stone_charge: Number(form.stone_charge || 0),
            photo_path: form.photo_path,
            notes: form.notes,
          }),
        });
        notify(`Added ${unitQty} ${form.unit === 'PAIR' ? `PAIR (${actualPieces} pcs)` : 'pcs'} to Stock!`);
      } else {
        await api('/api/purchases', {
          method: 'POST',
          body: JSON.stringify({
            source,
            supplier_id: source === 'SUPPLIER' && form.supplier_id ? Number(form.supplier_id) : null,
            karigar_id: source === 'KARIGAR' && form.karigar_id ? Number(form.karigar_id) : null,
            receipt_date: form.purchase_date,
            item_desc: form.name.trim(),
            tag_code: form.tag_code.trim(),
            metal_group: form.metal_group,
            metal_code: form.metal_code,
            unit: form.unit,
            pieces: unitQty,
            gross_weight: gross,
            stone_weight: stone,
            purity_percent: purity,
            wastage_percent: wastagePct,
            fine_rate_per_10g: fineRate,
            rate_per_10g: purityRate10g,
            labour_type: form.labour_type,
            labour_rate: labourRateNum,
            huid_charge_type: form.huid_charge_type,
            huid_rate: huidRateNum,
            huid_codes: normalizedHuid,
            settlement_mode: source === 'KARIGAR' ? 'FINE_LEDGER' : form.settlement_mode,
            supplier_bill_no: source === 'SUPPLIER' ? form.supplier_bill_no.trim() : '',
            book_type: source === 'SUPPLIER' ? form.book_type : 'INTERNAL',
            gst_mode: source === 'SUPPLIER' && form.book_type === 'GST' ? form.gst_mode : 'CGST_SGST',
            gst_rate: source === 'SUPPLIER' && form.book_type === 'GST' ? Number(form.gst_rate || 3) : 0,
            add_to_inventory: form.add_to_inventory,
            folder_id: form.folder_id ? Number(form.folder_id) : null,
            making_type: form.making_type,
            making_value: Number(form.making_value || 0),
            photo_path: form.photo_path,
            notes: form.notes,
          }),
        });
        notify(
          source === 'KARIGAR'
            ? `Received from Karigar (${totalFinePayable.toFixed(3)}g fine + ${formatINR(totalCashCharges)})!`
            : `Supplier receipt saved (${totalFinePayable.toFixed(3)}g fine + ${formatINR(totalCashCharges)})!`
        );
      }
      dlgRef.current?.close();
      onSaved?.();
      onClose?.();
    } catch (err) {
      notify(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <dialog
        ref={dlgRef}
        aria-labelledby="unified-stock-title"
        style={{ maxInlineSize: 820, inlineSize: '96vw' }}
        onCancel={(e) => {
          e.preventDefault();
          dlgRef.current?.close();
          onClose?.();
        }}
      >
        <div className="dialog-header">
          <h1 id="unified-stock-title">
            Add / Receive Jewellery Stock
            <InfoTip text="One unified screen for adding Old/Opening Stock, receiving from a Wholesaler/Supplier (with wastage, labour & HUID), or receiving finished work from a Karigar. Always uses the 24K Fine Gold / 999 Fine Silver rate." />
          </h1>
          <button type="button" className="btn btn-sm" onClick={() => { dlgRef.current?.close(); onClose?.(); }}>
            <X size={16} /> Close
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div className="tabs" role="tablist">
              <button type="button" role="tab" aria-selected={source === 'OPENING'} className="tab-btn" onClick={() => setSource('OPENING')}>
                Old / Opening Stock
              </button>
              <button type="button" role="tab" aria-selected={source === 'SUPPLIER'} className="tab-btn" onClick={() => setSource('SUPPLIER')}>
                From Wholesaler / Supplier
              </button>
              <button type="button" role="tab" aria-selected={source === 'KARIGAR'} className="tab-btn" onClick={() => setSource('KARIGAR')}>
                From Karigar
              </button>
            </div>

            <div className="form-grid">
              {source === 'SUPPLIER' && (
                <div className="field">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <label htmlFor="us-sup">Supplier / Wholesaler</label>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: '0.12rem 0.45rem', fontSize: '0.74rem' }}
                      onClick={() => { setAddPartyType('SUPPLIER'); setNewParty({ name: '', phone: '', extra: '' }); addPartyRef.current?.showModal(); }}
                    >
                      <UserPlus size={12} /> Add
                    </button>
                  </div>
                  <select id="us-sup" value={form.supplier_id} onChange={(e) => setForm({ ...form, supplier_id: e.target.value })}>
                    <option value="">Direct / Walk-in Supplier</option>
                    {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
              )}

              {source === 'KARIGAR' && (
                <div className="field">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <label htmlFor="us-kar">Karigar (Goldsmith)</label>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: '0.12rem 0.45rem', fontSize: '0.74rem' }}
                      onClick={() => { setAddPartyType('KARIGAR'); setNewParty({ name: '', phone: '', extra: '' }); addPartyRef.current?.showModal(); }}
                    >
                      <UserPlus size={12} /> Add
                    </button>
                  </div>
                  <select id="us-kar" value={form.karigar_id} onChange={(e) => setForm({ ...form, karigar_id: e.target.value })}>
                    <option value="">Select Karigar</option>
                    {karigars.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                  </select>
                </div>
              )}

              <div className="field">
                <label htmlFor="us-name">Item / Lot Name *</label>
                <input id="us-name" required autoFocus placeholder="e.g. Rajkot Bali / Ladies Ring" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>

              <div className="field">
                <label htmlFor="us-folder">Folder / Category</label>
                <select id="us-folder" value={form.folder_id} onChange={(e) => setForm({ ...form, folder_id: e.target.value })}>
                  <option value="">Auto / Unfiled</option>
                  {folders.map((f) => <option key={f.id} value={f.id}>{folderPathLabel(f)}</option>)}
                </select>
              </div>

              <div className="field">
                <label htmlFor="us-tag">Tag / Barcode (auto if blank)</label>
                <input id="us-tag" placeholder="Auto e.g. GLD-1007" value={form.tag_code} onChange={(e) => setForm({ ...form, tag_code: e.target.value })} />
              </div>

              <div className="field">
                <label htmlFor="us-metal">Metal & Purity Preset *</label>
                <select id="us-metal" value={form.metal_code} onChange={(e) => handleMetalSelect(e.target.value)}>
                  {rates.map((r) => (
                    <option key={r.metal_code} value={r.metal_code}>{r.metal_label}</option>
                  ))}
                  <option value="CUSTOM_GOLD">Custom Gold Touch (%)</option>
                  <option value="CUSTOM_SILVER">Custom Silver Touch (%)</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="us-pur">Actual Purity (%) *</label>
                <input id="us-pur" type="number" step="0.01" required value={form.purity_percent} onChange={(e) => setForm({ ...form, purity_percent: e.target.value })} />
              </div>

              <div className="field">
                <label htmlFor="us-unit">Unit</label>
                <select id="us-unit" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
                  <option value="PCS">Pieces (PCS)</option>
                  <option value="PAIR">Pairs (PAIR — 2 pcs each)</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="us-qty">Quantity ({form.unit === 'PAIR' ? 'Pairs' : 'Pieces'}) *</label>
                <input id="us-qty" type="number" min="1" step="1" required value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
                {form.unit === 'PAIR' && (
                  <span className="field-hint"><strong>{unitQty} PAIR = {actualPieces} pcs</strong> total</span>
                )}
              </div>

              <div className="field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <label htmlFor="us-gross">Total Gross Weight (g) *</label>
                  <ScaleReadButton
                    baudRate={Number(settings?.scaleBaudRate || 9600)}
                    onWeight={(w) => setForm((prev) => ({ ...prev, gross_weight: String(w) }))}
                    notify={notify}
                  />
                </div>
                <input id="us-gross" type="number" step="0.001" required value={form.gross_weight} onChange={(e) => setForm({ ...form, gross_weight: e.target.value })} />
              </div>

              <div className="field">
                <label htmlFor="us-stone">Stone Weight (g)</label>
                <input id="us-stone" type="number" step="0.001" value={form.stone_weight} onChange={(e) => setForm({ ...form, stone_weight: e.target.value })} />
                <span className="field-hint">Net Wt: <strong>{netWt.toFixed(3)} g</strong> · Fine: <strong>{pureFine.toFixed(3)} g</strong></span>
              </div>

              <div className="field">
                <label htmlFor="us-rate">
                  {form.metal_group === 'SILVER' ? 'Fine Silver 999 Rate (₹/10g)' : '24K Fine Gold Rate (₹/10g)'} *
                  <InfoTip text="Always enter the 24K Fine Gold (or 999 Fine Silver) rate. JewelFlow automatically calculates the purity cost rate for P&L and price history." />
                </label>
                <input id="us-rate" type="number" step="1" required value={form.fine_rate_per_10g} onChange={(e) => setForm({ ...form, fine_rate_per_10g: e.target.value })} />
                <span className="field-hint">
                  At {purity}% purity → <strong>{formatINR(purityRate10g)}/10g</strong> ({formatINR(purityRate10g / 10)}/g)
                </span>
              </div>

              <div className="field">
                <label htmlFor="us-date">Date</label>
                <input id="us-date" type="date" value={form.purchase_date} onChange={(e) => setForm({ ...form, purchase_date: e.target.value })} />
              </div>

              {source !== 'OPENING' && (
                <>
                  <div className="field">
                    <label htmlFor="us-wst">{source === 'KARIGAR' ? 'Karigar Wastage (%)' : 'Supplier Wastage (%)'} *</label>
                    <input id="us-wst" type="number" step="0.1" value={form.wastage_percent} onChange={(e) => setForm({ ...form, wastage_percent: e.target.value })} />
                    <span className="field-hint">Billed Touch: <strong>{(purity + wastagePct).toFixed(2)}%</strong></span>
                  </div>
                  <div className="field">
                    <label htmlFor="us-lt">Labour Charge Mode</label>
                    <select id="us-lt" value={form.labour_type} onChange={(e) => setForm({ ...form, labour_type: e.target.value })}>
                      <option value="PER_GRAM">Per Gram (₹/g)</option>
                      <option value="PER_KG">Per Kg (₹/kg)</option>
                      <option value="FIXED">Fixed Total (₹)</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="us-lr">Labour Rate</label>
                    <input id="us-lr" type="number" step="1" value={form.labour_rate} onChange={(e) => setForm({ ...form, labour_rate: e.target.value })} />
                    <span className="field-hint">Labour Total: <strong>{formatINR(labourAmount)}</strong></span>
                  </div>
                  <div className="field">
                    <label htmlFor="us-ht">HUID Charge Mode</label>
                    <select id="us-ht" value={form.huid_charge_type} onChange={(e) => setForm({ ...form, huid_charge_type: e.target.value })}>
                      <option value="PER_PIECE">Per Piece (× {actualPieces} pcs)</option>
                      <option value="PER_UNIT">Per {form.unit} (× {unitQty})</option>
                      <option value="FIXED">Fixed Total (₹)</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="us-hr">HUID Charge (₹)</label>
                    <input id="us-hr" type="number" step="1" value={form.huid_rate} onChange={(e) => setForm({ ...form, huid_rate: e.target.value })} />
                    <span className="field-hint">HUID Total: <strong>{formatINR(huidAmount)}</strong></span>
                  </div>
                  {source === 'SUPPLIER' && (
                    <>
                      <div className="field">
                        <label htmlFor="us-sm">Settlement Mode</label>
                        <select id="us-sm" value={form.settlement_mode} onChange={(e) => setForm({ ...form, settlement_mode: e.target.value })}>
                          <option value="FINE_LEDGER">Fine Metal Ledger (Touch + Wastage)</option>
                          <option value="CASH">Full Cash / Bank Settlement</option>
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="us-sbn">Supplier Bill / Invoice No</label>
                        <input id="us-sbn" value={form.supplier_bill_no} onChange={(e) => setForm({ ...form, supplier_bill_no: e.target.value })} placeholder="Optional paper bill no" />
                      </div>
                      <div className="field">
                        <label htmlFor="us-bk">Bill Book Type</label>
                        <select id="us-bk" value={form.book_type} onChange={(e) => setForm({ ...form, book_type: e.target.value })}>
                          <option value="INTERNAL">Non-GST / Cash / Kachcha</option>
                          <option value="GST">GST Tax Purchase Bill</option>
                        </select>
                      </div>
                      {form.book_type === 'GST' && (
                        <>
                          <div className="field">
                            <label htmlFor="us-gm">GST Type</label>
                            <select id="us-gm" value={form.gst_mode} onChange={(e) => setForm({ ...form, gst_mode: e.target.value })}>
                              <option value="CGST_SGST">Same State (CGST + SGST)</option>
                              <option value="IGST">Other State (IGST)</option>
                            </select>
                          </div>
                          <div className="field">
                            <label htmlFor="us-gr">GST Rate (%)</label>
                            <input id="us-gr" type="number" step="any" min="0" value={form.gst_rate} onChange={(e) => setForm({ ...form, gst_rate: e.target.value })} />
                            <span className="field-hint">
                              Auto-adds {form.gst_mode === 'IGST' ? `IGST ${form.gst_rate}%` : `CGST ${(Number(form.gst_rate) || 0) / 2}% + SGST ${(Number(form.gst_rate) || 0) / 2}%`} to bill &amp; ITC
                            </span>
                          </div>
                        </>
                      )}
                    </>
                  )}
                </>
              )}

              <div className="field">
                <label htmlFor="us-mc-mode">Selling Making Mode</label>
                <select id="us-mc-mode" value={form.making_type} onChange={(e) => setForm({ ...form, making_type: e.target.value })}>
                  <option value="PERCENT">Percentage (% on Gold Value)</option>
                  <option value="PER_GRAM">Per Gram (₹/g)</option>
                  <option value="FIXED">Fixed (₹)</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="us-mc-val">Making ({form.making_type === 'PERCENT' ? '%' : '₹'})</label>
                <input id="us-mc-val" type="number" step="0.1" value={form.making_value} onChange={(e) => setForm({ ...form, making_value: e.target.value })} />
              </div>

              <div className="field">
                <label htmlFor="us-photo">Item Photo (Optional)</label>
                <input id="us-photo" type="file" accept="image/*" onChange={handlePhotoUpload} />
                {form.photo_path && <span className="field-hint" style={{ color: 'var(--emerald)' }}>Photo attached ✓</span>}
              </div>
            </div>

            <div className="field">
              <label htmlFor="us-huid">
                HUID Code(s) — supports multiple for bulk stock
                <InfoTip text="Paste or type one or many 6-character HUID codes separated by commas, spaces, or new lines. Helpful when adding 10 rings or 10 pairs (20 pcs) of earrings in one lot." />
              </label>
              <textarea
                id="us-huid"
                rows={2}
                placeholder="e.g. AB12CD, EF34GH, IJ56KL (one per line or comma-separated)"
                value={form.huid}
                onChange={(e) => setForm({ ...form, huid: e.target.value })}
              />
              {huidList.length > 0 && (
                <span className="field-hint">
                  <strong>{huidList.length}</strong> HUID code{huidList.length === 1 ? '' : 's'} entered (for {actualPieces} pc{actualPieces === 1 ? '' : 's'} total)
                </span>
              )}
            </div>

            {source !== 'OPENING' && (
              <>
                <div className="callout-info">
                  <strong>Live Breakdown:</strong> Net Wt = <strong>{netWt.toFixed(3)} g</strong> ({unitQty} {form.unit}{form.unit === 'PAIR' ? ` = ${actualPieces} pcs` : ''}) ·
                  Touch {(purity + wastagePct).toFixed(2)}% → <strong>{totalFinePayable.toFixed(3)} g Fine Payable</strong> (Pure {pureFine.toFixed(3)}g + Wastage {wastageWt.toFixed(3)}g) ·
                  Cash Charges (Labour + HUID): <strong>{formatINR(totalCashCharges)}</strong>
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontWeight: 600, fontSize: '0.88rem' }}>
                  <input type="checkbox" checked={form.add_to_inventory} onChange={(e) => setForm({ ...form, add_to_inventory: e.target.checked })} />
                  Also add to Showroom Stock ({unitQty} {form.unit}{form.unit === 'PAIR' ? ` / ${actualPieces} pcs` : ''})
                </label>
              </>
            )}
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => { dlgRef.current?.close(); onClose?.(); }}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : source === 'OPENING' ? 'Add to Stock' : 'Save Receipt & Stock'}
            </button>
          </div>
        </form>
      </dialog>

      {/* Inline Add Supplier / Karigar Dialog */}
      <dialog ref={addPartyRef} onCancel={(e) => { e.preventDefault(); addPartyRef.current?.close(); }}>
        <div className="dialog-header">
          <h1>Add New {addPartyType === 'KARIGAR' ? 'Karigar' : 'Supplier'}</h1>
          <button type="button" className="btn btn-sm" onClick={() => addPartyRef.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={submitNewParty}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="usp-name">{addPartyType === 'KARIGAR' ? 'Karigar' : 'Supplier'} Name *</label>
                <input id="usp-name" required autoFocus value={newParty.name} onChange={(e) => setNewParty({ ...newParty, name: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="usp-phone">Phone</label>
                <input id="usp-phone" value={newParty.phone} onChange={(e) => setNewParty({ ...newParty, phone: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="usp-extra">{addPartyType === 'KARIGAR' ? 'Specialty' : 'City'}</label>
                <input id="usp-extra" value={newParty.extra} onChange={(e) => setNewParty({ ...newParty, extra: e.target.value })} />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => addPartyRef.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
