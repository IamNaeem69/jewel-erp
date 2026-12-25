import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Printer, RotateCcw, Save, SlidersHorizontal, X } from 'lucide-react';
import { api, buildBillWhatsAppText, buildRateLockPolicyText, formatDate, formatINR, numberToWordsINR } from '../utils/format.js';

const PRESETS = {
  A4: { format: 'A4', widthMm: 210, minHeightMm: 0, padTopMm: 10, padSideMm: 10, padBottomMm: 10, fontSizePx: 13, rowPadPx: 6, thermal: false },
  A5: { format: 'A5', widthMm: 148, minHeightMm: 0, padTopMm: 8, padSideMm: 8, padBottomMm: 8, fontSizePx: 11, rowPadPx: 4, thermal: false },
  THERMAL_80: { format: 'THERMAL_80', widthMm: 80, minHeightMm: 0, padTopMm: 4, padSideMm: 4, padBottomMm: 4, fontSizePx: 11, rowPadPx: 3, thermal: true },
  THERMAL_58: { format: 'THERMAL_58', widthMm: 58, minHeightMm: 0, padTopMm: 3, padSideMm: 3, padBottomMm: 3, fontSizePx: 10, rowPadPx: 2, thermal: true },
};

function buildDefaultConfig(settings) {
  let saved = {};
  try {
    if (settings?.printCustomConfig) saved = JSON.parse(settings.printCustomConfig);
  } catch {
    saved = {};
  }
  return {
    ...PRESETS.A4,
    makingDisplay: settings?.printMakingDisplay || 'ADD_MC',
    showHeader: true,
    showTagline: true,
    showQty: true,
    showHsn: true,
    showHuid: settings?.printShowHuid !== 'false',
    showGross: true,
    showStone: true,
    showRate: true,
    showWords: true,
    showBank: settings?.printShowBank !== 'false',
    showTerms: true,
    showSignatures: true,
    accentColor: '#222222',
    borderStyle: 'GRID', // GRID | MINIMAL
    customTitle: '',
    customFooter: '',
    ...saved,
  };
}

export default function PrintBillModal({ bill, settings, onSettingsSaved, onWhatsApp, onClose, notify }) {
  const dialogRef = useRef(null);
  const sheetRef = useRef(null);
  const [showStudio, setShowStudio] = useState(true);
  const [cfg, setCfg] = useState(() => buildDefaultConfig(settings));

  useEffect(() => {
    setCfg(buildDefaultConfig(settings));
  }, [settings, bill?.id]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (bill && dlg && !dlg.open) {
      dlg.showModal();
    }
    return () => {
      if (dlg?.open) dlg.close();
    };
  }, [bill]);

  if (!bill) return null;

  const isEstimate = bill.bill_type === 'ESTIMATE';
  const isBooking = bill.bill_type === 'ADVANCE_BOOKING';
  const isNonGst = isEstimate || isBooking;
  const oldMetalLabel = (bill.oldGold?.[0]?.metal_group === 'SILVER' || /silver/i.test(bill.oldGold?.[0]?.item_desc || ''))
    ? 'Old Silver Deduction'
    : 'Old Gold Deduction';
  const items = bill.items || [];
  const bookingPolicyText = isBooking
    ? (bill.notes?.trim() || buildRateLockPolicyText(bill.rate_lock_days || 7, bill.booked_until_date))
    : '';

  function applyPreset(key) {
    const p = PRESETS[key];
    if (!p) return;
    setCfg((prev) => ({ ...prev, ...p }));
  }

  function startDragResize(e) {
    e.preventDefault();
    const startX = e.clientX;
    const startPx = sheetRef.current ? sheetRef.current.getBoundingClientRect().width : cfg.widthMm * 3.78;
    function onMove(ev) {
      const nextPx = Math.max(200, Math.min(820, startPx + (ev.clientX - startX) * 2));
      const nextMm = Math.round(nextPx / 3.7795);
      setCfg((prev) => ({
        ...prev,
        format: 'CUSTOM',
        widthMm: nextMm,
        thermal: nextMm <= 90,
      }));
    }
    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  async function saveAsDefault() {
    const updated = await api('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({
        printCustomConfig: JSON.stringify(cfg),
        printMakingDisplay: cfg.makingDisplay,
      }),
    });
    onSettingsSaved?.(updated);
    notify?.('Custom print layout saved as your default!');
  }

  function resetDefaults() {
    setCfg({
      ...PRESETS.A4,
      makingDisplay: 'ADD_MC',
      showHeader: true,
      showTagline: true,
      showQty: true,
      showHsn: true,
      showHuid: true,
      showGross: true,
      showStone: true,
      showRate: true,
      showWords: true,
      showBank: true,
      showTerms: true,
      showSignatures: true,
      accentColor: '#222222',
      borderStyle: 'GRID',
      customTitle: '',
      customFooter: '',
    });
  }

  function handleClose() {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
      dialogRef.current.close();
    }
    onClose();
  }

  const sheetWidthPx = Math.round(cfg.widthMm * 3.7795);
  const headingText = cfg.customTitle.trim() || (
    isBooking
      ? 'ADVANCE ORDER BOOKING SLIP'
      : isEstimate
        ? 'ROUGH ESTIMATE SLIP'
        : 'TAX INVOICE'
  );
  const cellBorder = cfg.borderStyle === 'GRID' ? '1px solid #cbd5e1' : 'none';
  const rowBottomBorder = cfg.borderStyle === 'MINIMAL' ? '1px solid #e2e8f0' : cellBorder;

  return (
    <dialog
      ref={dialogRef}
      className="dialog-wide"
      style={{ maxInlineSize: 'min(1220px, 97dvw)' }}
      aria-labelledby="print-bill-title"
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
    >
      <style>{`
        @media print {
          @page {
            size: ${cfg.widthMm <= 90 ? `${cfg.widthMm}mm auto` : cfg.format === 'A5' ? 'A5' : 'A4'};
            margin: 6mm;
          }
        }
      `}</style>

      <div className="dialog-header">
        <h1 id="print-bill-title">
          Print & Customizer — {bill.bill_no} ({isBooking ? 'Advance Order Booking' : isEstimate ? 'Rough Estimate Slip' : 'Tax Invoice'})
        </h1>
        <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
          <button type="button" className="btn btn-sm" onClick={() => setShowStudio((v) => !v)}>
            <SlidersHorizontal size={15} /> {showStudio ? 'Hide Customizer' : 'Customize & Resize'}
          </button>
          <button type="button" className="btn btn-sm" onClick={handleClose} aria-label="Close print dialog">
            <X size={16} /> Close
          </button>
        </div>
      </div>

      <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="tabs" role="tablist" aria-label="Paper size preset">
            <button type="button" role="tab" className="tab-btn" aria-selected={cfg.format === 'A4'} onClick={() => applyPreset('A4')}>
              A4 (210mm)
            </button>
            <button type="button" role="tab" className="tab-btn" aria-selected={cfg.format === 'A5'} onClick={() => applyPreset('A5')}>
              A5 (148mm)
            </button>
            <button type="button" role="tab" className="tab-btn" aria-selected={cfg.format === 'THERMAL_80'} onClick={() => applyPreset('THERMAL_80')}>
              80mm Thermal
            </button>
            <button type="button" role="tab" className="tab-btn" aria-selected={cfg.format === 'THERMAL_58'} onClick={() => applyPreset('THERMAL_58')}>
              58mm Mini
            </button>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', fontSize: '0.85rem' }}>
            <span className="badge badge-gold">Width: {cfg.widthMm} mm ({sheetWidthPx} px)</span>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <span>Making:</span>
              <select
                value={cfg.makingDisplay}
                onChange={(e) => setCfg((p) => ({ ...p, makingDisplay: e.target.value }))}
                style={{ fontSize: '0.82rem', padding: '0.25rem 0.45rem', borderRadius: 6, border: '1px solid var(--border-strong)' }}
              >
                <option value="ADD_MC">+Add. M.C. (No % / Combined)</option>
                <option value="HIDDEN">Hidden (Combined Only)</option>
                <option value="FULL">Full Breakdown (% / ₹/g)</option>
              </select>
            </label>
          </div>
        </div>

        <div className={`print-studio-grid ${showStudio ? '' : 'no-studio'}`}>
          {/* Left Customization Studio */}
          {showStudio && (
            <aside style={{
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
              padding: '0.85rem',
              background: 'var(--bg-canvas)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              fontSize: '0.84rem',
              maxBlockSize: '60dvh',
              overflowY: 'auto',
            }}>
              <strong style={{ fontSize: '0.9rem' }}>Manual Resize & Layout</strong>

              <div className="field">
                <label htmlFor="pr-w">Page Width: <strong>{cfg.widthMm} mm</strong></label>
                <input
                  id="pr-w"
                  type="range"
                  min="54"
                  max="220"
                  value={cfg.widthMm}
                  onChange={(e) => {
                    const w = Number(e.target.value);
                    setCfg((p) => ({ ...p, format: 'CUSTOM', widthMm: w, thermal: w <= 90 }));
                  }}
                />
              </div>

              <div className="field">
                <label htmlFor="pr-h">Min Height: <strong>{cfg.minHeightMm === 0 ? 'Auto' : `${cfg.minHeightMm} mm`}</strong></label>
                <input
                  id="pr-h"
                  type="range"
                  min="0"
                  max="297"
                  value={cfg.minHeightMm}
                  onChange={(e) => setCfg((p) => ({ ...p, minHeightMm: Number(e.target.value) }))}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                <div className="field">
                  <label htmlFor="pr-pt">Top Pad ({cfg.padTopMm}mm)</label>
                  <input id="pr-pt" type="range" min="2" max="50" value={cfg.padTopMm} onChange={(e) => setCfg((p) => ({ ...p, padTopMm: Number(e.target.value) }))} />
                </div>
                <div className="field">
                  <label htmlFor="pr-ps">Side Pad ({cfg.padSideMm}mm)</label>
                  <input id="pr-ps" type="range" min="2" max="25" value={cfg.padSideMm} onChange={(e) => setCfg((p) => ({ ...p, padSideMm: Number(e.target.value) }))} />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                <div className="field">
                  <label htmlFor="pr-fs">Font ({cfg.fontSizePx}px)</label>
                  <input id="pr-fs" type="range" min="9" max="16" value={cfg.fontSizePx} onChange={(e) => setCfg((p) => ({ ...p, fontSizePx: Number(e.target.value) }))} />
                </div>
                <div className="field">
                  <label htmlFor="pr-rp">Row Pad ({cfg.rowPadPx}px)</label>
                  <input id="pr-rp" type="range" min="2" max="10" value={cfg.rowPadPx} onChange={(e) => setCfg((p) => ({ ...p, rowPadPx: Number(e.target.value) }))} />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                <div className="field">
                  <label htmlFor="pr-acc">Accent</label>
                  <select id="pr-acc" value={cfg.accentColor} onChange={(e) => setCfg((p) => ({ ...p, accentColor: e.target.value }))}>
                    <option value="#222222">Classic Black</option>
                    <option value="#926104">Royal Gold</option>
                    <option value="#1e3a8a">Navy Blue</option>
                    <option value="#0f766e">Emerald</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="pr-brd">Table Borders</label>
                  <select id="pr-brd" value={cfg.borderStyle} onChange={(e) => setCfg((p) => ({ ...p, borderStyle: e.target.value }))}>
                    <option value="GRID">Boxed Grid</option>
                    <option value="MINIMAL">Clean Lines</option>
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="pr-title">Custom Bill Heading</label>
                <input
                  id="pr-title"
                  placeholder={isBooking ? 'ADVANCE ORDER BOOKING SLIP' : isEstimate ? 'ROUGH ESTIMATE SLIP' : 'TAX INVOICE'}
                  value={cfg.customTitle}
                  onChange={(e) => setCfg((p) => ({ ...p, customTitle: e.target.value }))}
                />
              </div>

              <div className="field">
                <label htmlFor="pr-foot">Custom Footer Note</label>
                <input
                  id="pr-foot"
                  placeholder="Optional note at bottom..."
                  value={cfg.customFooter}
                  onChange={(e) => setCfg((p) => ({ ...p, customFooter: e.target.value }))}
                />
              </div>

              <strong>Show / Hide Sections & Columns</strong>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem' }}>
                {[
                  ['showHeader', 'Shop Header'],
                  ['showQty', 'Qty (pcs)'],
                  ['showHsn', 'HSN Code'],
                  ['showHuid', 'HUID'],
                  ['showGross', 'Gross Wt'],
                  ['showStone', 'Stone Wt'],
                  ['showRate', 'Rate / g'],
                  ['showWords', 'Amt in Words'],
                  ['showBank', 'Bank & UPI'],
                  ['showTerms', 'Terms'],
                  ['showSignatures', 'Signatures'],
                ].map(([key, label]) => (
                  <label key={key} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(cfg[key])}
                      onChange={(e) => setCfg((p) => ({ ...p, [key]: e.target.checked }))}
                    />
                    {label}
                  </label>
                ))}
              </div>

              <div style={{ display: 'flex', gap: '0.4rem', paddingTop: 4 }}>
                <button type="button" className="btn btn-sm btn-primary" style={{ flex: 1 }} onClick={saveAsDefault}>
                  <Save size={14} /> Save Default
                </button>
                <button type="button" className="btn btn-sm" onClick={resetDefaults} title="Reset layout">
                  <RotateCcw size={14} />
                </button>
              </div>
            </aside>
          )}

          {/* Live Resizable Preview */}
          <div className="print-preview-wrap" style={{ position: 'relative' }}>
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'stretch' }}>
              <div
                ref={sheetRef}
                className="print-sheet printable-area"
                style={{
                  inlineSize: `${sheetWidthPx}px`,
                  maxInlineSize: '100%',
                  minBlockSize: cfg.minHeightMm > 0 ? `${Math.round(cfg.minHeightMm * 3.7795)}px` : 'auto',
                  padding: `${cfg.padTopMm}mm ${cfg.padSideMm}mm ${cfg.padBottomMm}mm`,
                  fontSize: `${cfg.fontSizePx}px`,
                  fontFamily: cfg.thermal ? "'Consolas', 'Courier New', monospace" : "'Segoe UI', Arial, sans-serif",
                  marginInline: 0,
                }}
              >
                {cfg.thermal ? (
                  <div>
                    {cfg.showHeader && (
                      <div style={{ textAlign: 'center', borderBottom: `1px dashed ${cfg.accentColor}`, paddingBottom: 8, marginBottom: 8 }}>
                        <div style={{ fontWeight: 700, fontSize: '1.08em', color: cfg.accentColor }}>
                          {isEstimate ? headingText : settings?.shopName || 'Jewellery Showroom'}
                        </div>
                        {isBooking && <div style={{ fontWeight: 700, fontSize: '0.9em', marginTop: 2 }}>{headingText}</div>}
                        {!isEstimate && <div style={{ fontSize: '0.85em' }}>{settings?.address}</div>}
                        {!isEstimate && settings?.phone && <div style={{ fontSize: '0.85em' }}>Ph: {settings.phone}</div>}
                        {!isNonGst && settings?.gstin && <div style={{ fontSize: '0.85em' }}>GSTIN: {settings.gstin}</div>}
                        {!isNonGst && settings?.firmPan && <div style={{ fontSize: '0.82em' }}>PAN: {settings.firmPan}{settings?.firmState ? ` · ${settings.firmState}` : ''}</div>}
                        {!isEstimate && settings?.bisLicense && <div style={{ fontSize: '0.8em' }}>BIS Lic: {settings.bisLicense}</div>}
                      </div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span>No: <strong>{bill.bill_no}</strong></span>
                      <span>{formatDate(bill.bill_date)}</span>
                    </div>
                    {isBooking && bill.booked_until_date && (
                      <div style={{ marginBottom: 4, fontWeight: 700, fontSize: '0.9em' }}>
                        Rate Booked Until: {formatDate(bill.booked_until_date)} ({bill.rate_lock_days || 7} days)
                      </div>
                    )}
                    <div style={{ marginBottom: 6 }}>
                      Cust: <strong>{bill.customer_name}</strong> {bill.customer_phone ? `(${bill.customer_phone})` : ''}
                    </div>

                    {isBooking ? (
                      <>
                        <div style={{ borderTop: '1px dashed #333', borderBottom: '1px dashed #333', paddingBlock: 6 }}>
                          {items.map((it, idx) => (
                            <div key={idx} style={{ marginBottom: cfg.rowPadPx + 2 }}>
                              <div style={{ fontWeight: 600 }}>
                                {idx + 1}. {it.item_name} ({it.metal_group} · {Number(it.purity_percent)}%)
                                {Number(it.quantity) > 1 ? ` × ${it.quantity} pcs` : ''}
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.92em' }}>
                                <span>Approx. {Number(it.net_weight).toFixed(3)} g</span>
                                <span>Rate: <strong>{formatINR(it.rate_per_gram, 0)}/g</strong></span>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 3 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>Total Approx. Wt:</span>
                            <strong>{items.reduce((s, it) => s + (Number(it.net_weight) || 0), 0).toFixed(3)} g</strong>
                          </div>
                          {bill.old_gold_amount > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span>{oldMetalLabel} (Advance):</span>
                              <span>+{formatINR(bill.old_gold_amount)}</span>
                            </div>
                          )}
                          {(() => {
                            const payList = Array.isArray(bill.payments) ? bill.payments : [];
                            if (payList.length > 0) {
                              return (
                                <div style={{ borderTop: '1px dashed #666', paddingTop: 4, marginTop: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
                                  <div style={{ fontSize: '0.84em', fontWeight: 700 }}>Advance Payments:</div>
                                  {payList.map((p, i) => (
                                    <div key={p.id ?? i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84em' }}>
                                      <span>{formatDate(p.payment_date)} · {p.payment_mode}</span>
                                      <span>{formatINR(p.amount, 0)}</span>
                                    </div>
                                  ))}
                                </div>
                              );
                            }
                            return null;
                          })()}
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '1.12em', borderTop: '1px solid #333', paddingTop: 5 }}>
                            <span>TOTAL ADVANCE PAID:</span>
                            <span>{formatINR(bill.total_paid)}</span>
                          </div>
                          {(!Array.isArray(bill.payments) || bill.payments.length === 0) && (() => {
                            const modes = [
                              ['Cash', Number(bill.paid_cash)],
                              ['UPI', Number(bill.paid_upi)],
                              ['Card', Number(bill.paid_card)],
                              ['Bank', Number(bill.paid_bank)],
                            ].filter(([, v]) => v > 0);
                            return modes.length > 0 ? (
                              <div style={{ fontSize: '0.84em', color: '#444' }}>
                                Via: {modes.map(([k, v]) => `${k} ${formatINR(v, 0)}`).join(' · ')}
                              </div>
                            ) : null;
                          })()}
                        </div>

                        <div style={{ marginTop: 8, padding: 6, border: '1px dashed #333', fontSize: '0.83em', fontWeight: 600 }}>
                          {bookingPolicyText}
                        </div>

                        <div style={{ textAlign: 'center', marginTop: 8, fontSize: '0.83em', borderTop: '1px dashed #333', paddingTop: 6 }}>
                          {cfg.customFooter || 'Final weight, making & GST will be adjusted at delivery.'}
                        </div>
                      </>
                    ) : (
                      <>
                        <div style={{ borderTop: '1px dashed #333', borderBottom: '1px dashed #333', paddingBlock: 6 }}>
                          {items.map((it, idx) => (
                            <div key={idx} style={{ marginBottom: cfg.rowPadPx + 2 }}>
                              <div style={{ fontWeight: 600 }}>
                                {idx + 1}. {it.item_name} ({Number(it.purity_percent)}%) {cfg.showQty ? `· ${it.quantity ?? 1} pc` : ''}
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span>
                                  Net {Number(it.net_weight).toFixed(3)}g{cfg.showRate ? ` × ${formatINR(it.rate_per_gram, 0)}` : ''}
                                  {cfg.makingDisplay === 'FULL'
                                    ? ` + MC ${formatINR(it.making_amount, 0)}`
                                    : cfg.makingDisplay === 'ADD_MC'
                                      ? ' (+Add. M.C.)'
                                      : ''}
                                </span>
                                <strong>{formatINR(it.line_total)}</strong>
                              </div>
                              {cfg.showHuid && it.huid && <div style={{ fontSize: '0.85em' }}>HUID: {it.huid}</div>}
                            </div>
                          ))}
                        </div>

                        <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>{cfg.makingDisplay === 'FULL' ? 'Metal + Making + Stone:' : `Jewellery Value${cfg.makingDisplay === 'ADD_MC' ? ' (+Add. M.C.)' : ''}:`}</span>
                            <span>{formatINR(bill.subtotal + bill.making_total + bill.stone_total)}</span>
                          </div>
                          {bill.discount > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span>Discount:</span>
                              <span>-{formatINR(bill.discount)}</span>
                            </div>
                          )}
                          {!isNonGst && (
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span>GST (3%):</span>
                              <span>{formatINR(bill.cgst_amount + bill.sgst_amount + bill.igst_amount)}</span>
                            </div>
                          )}
                          {(() => {
                            const finalBillAmt = Math.round((Number(bill.taxable_amount || 0) + Number(bill.cgst_amount || 0) + Number(bill.sgst_amount || 0) + Number(bill.igst_amount || 0)) * 100) / 100;
                            const advAmt = Number(bill.paid_advance || 0);
                            const ogAmt = Number(bill.old_gold_amount || 0);
                            const yetToTake = Math.max(0, Math.round((finalBillAmt - advAmt - ogAmt) * 100) / 100);
                            const paidNowAmt = Math.round((Number(bill.paid_cash || 0) + Number(bill.paid_upi || 0) + Number(bill.paid_card || 0) + Number(bill.paid_bank || 0)) * 100) / 100;
                            const hasDeductions = advAmt > 0 || ogAmt > 0;
                            return (
                              <>
                                {hasDeductions && (
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, borderTop: '1px dashed #333', paddingTop: 3 }}>
                                    <span>Final Bill Amount:</span>
                                    <span>{formatINR(finalBillAmt)}</span>
                                  </div>
                                )}
                                {advAmt > 0 && (
                                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                    <span>Advance Paid{bill.source_booking_no ? ` (${bill.source_booking_no})` : ''}:</span>
                                    <span>-{formatINR(advAmt)}</span>
                                  </div>
                                )}
                                {ogAmt > 0 && (
                                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                    <span>{oldMetalLabel}:</span>
                                    <span>-{formatINR(ogAmt)}</span>
                                  </div>
                                )}
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '1.1em', borderTop: '1px solid #333', paddingTop: 4 }}>
                                  <span>{hasDeductions ? 'YET TO BE TAKEN:' : 'NET PAYABLE:'}</span>
                                  <span>{formatINR(yetToTake)}</span>
                                </div>
                                {Array.isArray(bill.advance_payments) && bill.advance_payments.length > 0 && (
                                  <div style={{ borderTop: '1px dashed #666', paddingTop: 3, marginTop: 2 }}>
                                    <div style={{ fontSize: '0.82em', fontWeight: 700 }}>
                                      Advance Breakdown{bill.source_booking_no ? ` (${bill.source_booking_no})` : ''}:
                                    </div>
                                    {bill.advance_payments.map((p, i) => (
                                      <div key={p.id ?? i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8em' }}>
                                        <span>{formatDate(p.payment_date)} · {p.payment_mode}</span>
                                        <span>{formatINR(p.amount, 0)}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <span>{hasDeductions ? 'Paid Now:' : 'Total Paid:'}</span>
                                  <span>{formatINR(hasDeductions ? paidNowAmt : bill.total_paid)}</span>
                                </div>
                                {bill.balance_due > 0 && (
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                                    <span>Balance Due:</span>
                                    <span>{formatINR(bill.balance_due)}</span>
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </div>

                        <div style={{ textAlign: 'center', marginTop: 10, fontSize: '0.85em', borderTop: '1px dashed #333', paddingTop: 6 }}>
                          {cfg.customFooter || (isEstimate ? 'Rough Estimate Only — Not a Tax Invoice' : 'Thank you for your visit!')}
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <div>
                    {cfg.showHeader && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 14, borderBottom: `2px solid ${cfg.accentColor}`, paddingBottom: 10 }}>
                        <div>
                          <div style={{ fontSize: '1.35em', fontWeight: 800, letterSpacing: '0.02em', color: cfg.accentColor }}>
                            {isEstimate ? `${settings?.shopName || 'Jewellery Showroom'} — ESTIMATE` : settings?.shopName || 'Jewellery Showroom'}
                          </div>
                          {cfg.showTagline && settings?.tagline && <div style={{ fontSize: '0.85em', color: '#555' }}>{settings.tagline}</div>}
                          <div style={{ fontSize: '0.85em', marginTop: 4 }}>{settings?.address}</div>
                          <div style={{ fontSize: '0.85em' }}>
                            Phone: {settings?.phone} {!isNonGst && settings?.gstin ? ` | GSTIN: ${settings.gstin}` : ''}
                          </div>
                        </div>
                        <div style={{ textAlign: 'end' }}>
                          <div style={{ fontWeight: 700, fontSize: '1.05em', padding: '4px 10px', border: `1px solid ${cfg.accentColor}`, color: cfg.accentColor, display: 'inline-block' }}>
                            {headingText}
                          </div>
                          <div style={{ marginTop: 6, fontSize: '0.9em' }}>
                            <div><strong>No:</strong> {bill.bill_no}</div>
                            <div><strong>Date:</strong> {formatDate(bill.bill_date)}</div>
                            {isBooking && bill.booked_until_date && (
                              <div><strong>Rate Valid Until:</strong> {formatDate(bill.booked_until_date)} ({bill.rate_lock_days || 7} days)</div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBlock: 10, fontSize: '0.9em' }}>
                      <div>
                        <div><strong>{isBooking ? 'Customer:' : 'Bill To:'}</strong> {bill.customer_name}</div>
                        {bill.customer_phone && <div>Phone: {bill.customer_phone}</div>}
                        {!isBooking && bill.customer_address && <div>Address: {bill.customer_address}</div>}
                      </div>
                      <div style={{ textAlign: 'end' }}>
                        {!cfg.showHeader && (
                          <div><strong>{headingText}:</strong> {bill.bill_no} · {formatDate(bill.bill_date)}</div>
                        )}
                        {bill.customer_gstin && !isNonGst && (
                          <div><strong>Customer GSTIN:</strong> {bill.customer_gstin}</div>
                        )}
                      </div>
                    </div>

                    {isBooking ? (
                      <>
                        <table className="print-table" style={{ borderCollapse: 'collapse' }}>
                          <thead>
                            <tr>
                              <th style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px`, inlineSize: 36 }}>#</th>
                              <th style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>Order Item</th>
                              <th className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>Approx. Wt</th>
                              <th className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>Booked Metal Rate</th>
                            </tr>
                          </thead>
                          <tbody>
                            {items.map((it, idx) => (
                              <tr key={idx}>
                                <td style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>{idx + 1}</td>
                                <td style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>
                                  <strong>{it.item_name}</strong>
                                  <div style={{ fontSize: '0.84em', color: '#555' }}>
                                    {it.metal_group} · {Number(it.purity_percent)}%
                                    {Number(it.quantity) > 1 ? ` · ${it.quantity} pcs` : ''}
                                  </div>
                                </td>
                                <td className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px`, whiteSpace: 'nowrap' }}>
                                  <strong>{Number(it.net_weight).toFixed(3)} g</strong>
                                </td>
                                <td className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px`, whiteSpace: 'nowrap' }}>
                                  <strong>{formatINR(it.rate_per_gram, 0)} /g</strong>
                                  <div style={{ fontSize: '0.82em', color: '#555' }}>
                                    {formatINR(Math.round(Number(it.rate_per_gram) * 10), 0)} /10g
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>

                        <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 1fr', gap: 16, marginTop: 12 }}>
                          <div style={{ fontSize: '0.85em', display: 'flex', flexDirection: 'column', gap: 8 }}>
                            <div style={{
                              border: `1px solid ${cfg.accentColor}`,
                              background: '#fffbeb',
                              padding: '8px 10px',
                              borderRadius: 4,
                              color: '#1f2937',
                              fontWeight: 600,
                            }}>
                              {bookingPolicyText}
                            </div>
                            <div style={{ color: '#444', fontStyle: 'italic' }}>
                              Note: Final weight, making charges, stone/other charges & 3% GST will be adjusted on the final Tax Invoice at delivery.
                            </div>
                            {cfg.customFooter && <div style={{ fontWeight: 600 }}>{cfg.customFooter}</div>}
                          </div>

                          <div style={{ border: `1.5px solid ${cfg.accentColor}`, padding: 12, fontSize: '0.92em', display: 'flex', flexDirection: 'column', gap: 5 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                              <span style={{ whiteSpace: 'nowrap' }}>Total Approx. Wt:</span>
                              <strong style={{ whiteSpace: 'nowrap' }}>{items.reduce((s, it) => s + (Number(it.net_weight) || 0), 0).toFixed(3)} g</strong>
                            </div>
                            {bill.booked_until_date && (
                              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                                <span style={{ whiteSpace: 'nowrap' }}>Rate Valid Until:</span>
                                <strong style={{ whiteSpace: 'nowrap' }}>{formatDate(bill.booked_until_date)}</strong>
                              </div>
                            )}
                            {bill.old_gold_amount > 0 && (
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span>{oldMetalLabel} (Advance):</span>
                                <span>+{formatINR(bill.old_gold_amount)}</span>
                              </div>
                            )}
                            {Array.isArray(bill.payments) && bill.payments.length > 0 && (
                              <div style={{ borderTop: '1px solid #cbd5e1', marginTop: 4, paddingTop: 5 }}>
                                <div style={{ fontSize: '0.82em', fontWeight: 700, marginBottom: 3 }}>Advance Payment History:</div>
                                <table style={{ inlineSize: '100%', borderCollapse: 'collapse', fontSize: '0.82em' }}>
                                  <thead>
                                    <tr>
                                      <th style={{ textAlign: 'start', borderBottom: '1px solid #cbd5e1', paddingBlock: 2 }}>Date</th>
                                      <th style={{ textAlign: 'start', borderBottom: '1px solid #cbd5e1', paddingBlock: 2 }}>Mode</th>
                                      <th style={{ textAlign: 'end', borderBottom: '1px solid #cbd5e1', paddingBlock: 2 }}>Amount</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {bill.payments.map((p, i) => (
                                      <tr key={p.id ?? i}>
                                        <td style={{ paddingBlock: 2, borderBottom: '1px solid #f1f5f9' }}>
                                          {formatDate(p.payment_date)}
                                          {p.notes ? <span style={{ color: '#64748b' }}> ({p.notes})</span> : null}
                                        </td>
                                        <td style={{ paddingBlock: 2, borderBottom: '1px solid #f1f5f9' }}>{p.payment_mode}</td>
                                        <td style={{ textAlign: 'end', paddingBlock: 2, borderBottom: '1px solid #f1f5f9', fontWeight: 600 }}>
                                          {formatINR(p.amount, 0)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: `1.5px solid ${cfg.accentColor}`, paddingTop: 6, marginTop: 4, fontWeight: 800, fontSize: '1.15em', color: cfg.accentColor }}>
                              <span>Total Advance Paid:</span>
                              <span>{formatINR(bill.total_paid)}</span>
                            </div>
                            {(!Array.isArray(bill.payments) || bill.payments.length === 0) && (() => {
                              const modes = [
                                ['Cash', Number(bill.paid_cash)],
                                ['UPI', Number(bill.paid_upi)],
                                ['Card', Number(bill.paid_card)],
                                ['Bank', Number(bill.paid_bank)],
                              ].filter(([, v]) => v > 0);
                              return modes.length > 0 ? (
                                <div style={{ fontSize: '0.82em', color: '#555', textAlign: 'end' }}>
                                  Paid via: {modes.map(([k, v]) => `${k} ${formatINR(v, 0)}`).join(' · ')}
                                </div>
                              ) : null;
                            })()}
                            {cfg.showWords && bill.total_paid > 0 && (
                              <div style={{ fontSize: '0.8em', color: '#444', marginTop: 2 }}>
                                <strong>In Words:</strong> {numberToWordsINR(bill.total_paid)}
                              </div>
                            )}
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <table className="print-table" style={{ borderCollapse: 'collapse' }}>
                          <thead>
                            <tr>
                              <th style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>#</th>
                              <th style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>Description</th>
                              {cfg.showQty && <th className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>Qty</th>}
                              {!isNonGst && cfg.showHsn && <th style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>HSN</th>}
                              {cfg.showHuid && <th style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>HUID</th>}
                              {cfg.showGross && <th className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>Gross Wt</th>}
                              {cfg.showStone && <th className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>Stone Wt</th>}
                              <th className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>Net Wt</th>
                              {cfg.showRate && <th className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>Rate/g</th>}
                              {cfg.makingDisplay === 'FULL' && (
                                <>
                                  <th className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>Metal Value</th>
                                  <th className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>Making</th>
                                </>
                              )}
                              <th className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>Amount</th>
                            </tr>
                          </thead>
                          <tbody>
                            {items.map((it, idx) => (
                              <tr key={idx}>
                                <td style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>{idx + 1}</td>
                                <td style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>
                                  <strong>{it.item_name}</strong>
                                  <div style={{ fontSize: '0.82em', color: '#555' }}>
                                    {it.metal_group} · {Number(it.purity_percent)}%
                                    {cfg.makingDisplay === 'ADD_MC' ? ' · +Add. M.C.' : ''}
                                  </div>
                                </td>
                                {cfg.showQty && <td className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>{it.quantity ?? 1}</td>}
                                {!isNonGst && cfg.showHsn && <td style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>{it.hsn || '7113'}</td>}
                                {cfg.showHuid && <td style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>{it.huid || '—'}</td>}
                                {cfg.showGross && <td className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px`, whiteSpace: 'nowrap' }}>{Number(it.gross_weight).toFixed(3)} g</td>}
                                {cfg.showStone && <td className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px`, whiteSpace: 'nowrap' }}>{Number(it.stone_weight).toFixed(3)} g</td>}
                                <td className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px`, whiteSpace: 'nowrap' }}><strong>{Number(it.net_weight).toFixed(3)} g</strong></td>
                                {cfg.showRate && <td className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>{formatINR(it.rate_per_gram)}</td>}
                                {cfg.makingDisplay === 'FULL' && (
                                  <>
                                    <td className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>{formatINR(it.metal_amount)}</td>
                                    <td className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}>
                                      {formatINR(it.making_amount)}
                                      <div style={{ fontSize: '0.8em', color: '#555' }}>
                                        {it.making_type === 'PER_GRAM' ? `₹${it.making_value}/g` : `${it.making_value}%`}
                                      </div>
                                    </td>
                                  </>
                                )}
                                <td className="num" style={{ border: rowBottomBorder, padding: `${cfg.rowPadPx}px` }}><strong>{formatINR(it.line_total)}</strong></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>

                        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 16, marginTop: 10 }}>
                          <div style={{ fontSize: '0.84em', display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {Array.isArray(bill.advance_payments) && bill.advance_payments.length > 0 && (
                              <div style={{ border: '1px solid #a7f3d0', background: '#ecfdf5', padding: '6px 8px', borderRadius: 4 }}>
                                <div style={{ fontWeight: 700, marginBottom: 3, color: '#065f46' }}>
                                  Advance Payment History{bill.source_booking_no ? ` (${bill.source_booking_no})` : ''}:
                                </div>
                                <table style={{ inlineSize: '100%', borderCollapse: 'collapse', fontSize: '0.92em' }}>
                                  <tbody>
                                    {bill.advance_payments.map((p, i) => (
                                      <tr key={p.id ?? i}>
                                        <td style={{ paddingBlock: 1 }}>{formatDate(p.payment_date)}</td>
                                        <td style={{ paddingBlock: 1 }}>{p.payment_mode}</td>
                                        <td style={{ textAlign: 'end', paddingBlock: 1, fontWeight: 600 }}>{formatINR(p.amount, 0)}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                            {cfg.showWords && (
                              <div>
                                <strong>Amount in Words:</strong> {numberToWordsINR(Math.round((Number(bill.taxable_amount || 0) + Number(bill.cgst_amount || 0) + Number(bill.sgst_amount || 0) + Number(bill.igst_amount || 0)) * 100) / 100)}
                              </div>
                            )}
                            {cfg.showBank && (
                              <div>
                                <div><strong>UPI ID:</strong> {settings?.upiId || '—'}</div>
                                <div><strong>Bank:</strong> {settings?.bankDetails || '—'}</div>
                              </div>
                            )}
                            {cfg.showTerms && (
                              <div style={{ whiteSpace: 'pre-line', color: '#444' }}>
                                <strong>Terms:</strong>{'\n'}{isEstimate ? 'Rough estimate valid for today\'s metal rates only.' : settings?.terms}
                              </div>
                            )}
                            {cfg.customFooter && <div style={{ fontWeight: 600 }}>{cfg.customFooter}</div>}
                          </div>

                          <div style={{ border: `1px solid ${cfg.accentColor}`, padding: 10, fontSize: '0.9em', display: 'flex', flexDirection: 'column', gap: 4 }}>
                            {cfg.makingDisplay === 'FULL' ? (
                              <>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <span>Metal Total:</span><span>{formatINR(bill.subtotal)}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <span>Making Charges:</span><span>{formatINR(bill.making_total)}</span>
                                </div>
                                {bill.stone_total > 0 && (
                                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                    <span>Stone / Other Charges:</span><span>{formatINR(bill.stone_total)}</span>
                                  </div>
                                )}
                              </>
                            ) : (
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span>Jewellery Value{cfg.makingDisplay === 'ADD_MC' ? ' (+Add. M.C.)' : ''}:</span>
                                <span>{formatINR(bill.subtotal + bill.making_total + bill.stone_total)}</span>
                              </div>
                            )}
                            {bill.discount > 0 && (
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span>Discount:</span><span>-{formatINR(bill.discount)}</span>
                              </div>
                            )}
                            {!isNonGst && bill.cgst_amount > 0 && (
                              <>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <span>CGST (1.5%):</span><span>{formatINR(bill.cgst_amount)}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <span>SGST (1.5%):</span><span>{formatINR(bill.sgst_amount)}</span>
                                </div>
                              </>
                            )}
                            {!isNonGst && bill.igst_amount > 0 && (
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span>IGST (3%):</span><span>{formatINR(bill.igst_amount)}</span>
                              </div>
                            )}
                            {(() => {
                              const finalBillAmt = Math.round((Number(bill.taxable_amount || 0) + Number(bill.cgst_amount || 0) + Number(bill.sgst_amount || 0) + Number(bill.igst_amount || 0)) * 100) / 100;
                              const advAmt = Number(bill.paid_advance || 0);
                              const ogAmt = Number(bill.old_gold_amount || 0);
                              const yetToTake = Math.max(0, Math.round((finalBillAmt - advAmt - ogAmt) * 100) / 100);
                              const paidNowAmt = Math.round((Number(bill.paid_cash || 0) + Number(bill.paid_upi || 0) + Number(bill.paid_card || 0) + Number(bill.paid_bank || 0)) * 100) / 100;
                              const hasDeductions = advAmt > 0 || ogAmt > 0;
                              return (
                                <>
                                  {hasDeductions && (
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, borderTop: '1px solid #cbd5e1', paddingTop: 4, marginTop: 2 }}>
                                      <span>Final Bill Amount:</span>
                                      <span>{formatINR(finalBillAmt)}</span>
                                    </div>
                                  )}
                                  {advAmt > 0 && (
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.92em', color: '#065f46' }}>
                                      <span>Booking Advance Adjusted:</span><span>-{formatINR(advAmt)}</span>
                                    </div>
                                  )}
                                  {ogAmt > 0 && (
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.92em', color: '#065f46' }}>
                                      <span>{oldMetalLabel}:</span>
                                      <span>-{formatINR(ogAmt)}</span>
                                    </div>
                                  )}
                                  <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: `1.5px solid ${cfg.accentColor}`, paddingTop: 5, marginTop: 3, fontWeight: 800, fontSize: '1.08em', color: cfg.accentColor }}>
                                    <span>{hasDeductions ? 'Yet to be Taken:' : 'Net Payable:'}</span>
                                    <span>{formatINR(yetToTake)}</span>
                                  </div>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88em' }}>
                                    <span>{hasDeductions ? 'Paid Now:' : 'Received:'}</span><span>{formatINR(hasDeductions ? paidNowAmt : bill.total_paid)}</span>
                                  </div>
                                  {bill.balance_due > 0 && (
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, color: '#991b1b' }}>
                                      <span>Balance Due (Udhaar):</span><span>{formatINR(bill.balance_due)}</span>
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                        </div>
                      </>
                    )}

                    {cfg.showSignatures && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 28, fontSize: '0.85em' }}>
                        <div>Customer Signature</div>
                        <div>For {settings?.shopName || 'Showroom'} (Authorised Signatory)</div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Drag-to-resize handle on right edge */}
              <button
                type="button"
                aria-label="Drag horizontally to resize bill width"
                title="Drag left/right to resize bill width manually"
                onPointerDown={startDragResize}
                style={{
                  inlineSize: '14px',
                  border: 0,
                  background: '#cfc4b0',
                  cursor: 'ew-resize',
                  borderRadius: '0 6px 6px 0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#444',
                  fontWeight: 700,
                }}
              >
                ⋮
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="dialog-footer">
        <button type="button" className="btn" onClick={handleClose}>Close</button>
        {onWhatsApp && (
          <button
            type="button"
            className="btn btn-emerald"
            onClick={() => {
              const target = {
                name: bill.customer_name,
                phone: bill.customer_phone || '',
                message: buildBillWhatsAppText(bill, settings),
              };
              handleClose();
              onWhatsApp(target);
            }}
          >
            <MessageCircle size={16} /> Send Bill on WhatsApp
          </button>
        )}
        <button type="button" className="btn btn-primary" autofocus onClick={() => window.print()}>
          <Printer size={16} /> Print / Save as PDF
        </button>
      </div>
    </dialog>
  );
}
