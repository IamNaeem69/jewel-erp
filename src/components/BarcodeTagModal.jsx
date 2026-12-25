import { useEffect, useRef, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { buildBarcodeBars } from '../utils/format.js';
import InfoTip from './InfoTip.jsx';

const LABEL_PRESETS = {
  DUMBBELL: { label: 'Dumb-bell Ring Tag (75×12mm)', widthMm: 75, cols: 1 },
  BUTTERFLY: { label: 'Butterfly Chain Tag (55×14mm)', widthMm: 55, cols: 2 },
  BOX: { label: 'Box / Counter Label (50×25mm)', widthMm: 50, cols: 3 },
  SHEET: { label: 'A4 Multi-Tag Sheet', widthMm: 0, cols: 3 },
};

export default function BarcodeTagModal({ items, shopName, onClose }) {
  const dialogRef = useRef(null);
  const [preset, setPreset] = useState('SHEET');
  const [showShop, setShowShop] = useState(true);
  const [showGross, setShowGross] = useState(true);
  const [showHuid, setShowHuid] = useState(true);
  const [showMaking, setShowMaking] = useState(true);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (items?.length && dlg && !dlg.open) {
      dlg.showModal();
    }
    return () => {
      if (dlg?.open) dlg.close();
    };
  }, [items]);

  if (!items || items.length === 0) return null;

  function handleClose() {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
      dialogRef.current.close();
    }
    onClose();
  }

  const p = LABEL_PRESETS[preset];

  return (
    <dialog
      ref={dialogRef}
      className="dialog-wide"
      aria-labelledby="tag-print-title"
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
    >
      <style>{`
        @media print {
          @page {
            size: ${p.widthMm > 0 ? `${p.widthMm}mm auto` : 'A4'};
            margin: ${p.widthMm > 0 ? '1mm' : '6mm'};
          }
        }
      `}</style>
      <div className="dialog-header">
        <h1 id="tag-print-title">
          Print Jewellery Barcode Tags ({items.length})
          <InfoTip text="Choose Dumb-bell (rings), Butterfly (chains/earrings), Box Label (thermal sticker), or A4 Sheet Grid. Toggle any info you want hidden before printing." />
        </h1>
        <button type="button" className="btn btn-sm" onClick={handleClose}>
          <X size={16} /> Close
        </button>
      </div>

      <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.7rem', alignItems: 'center', justifyContent: 'space-between', padding: '0.55rem 0.7rem', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)' }}>
          <div className="tabs" role="tablist" aria-label="Tag format" style={{ flexWrap: 'wrap' }}>
            {Object.entries(LABEL_PRESETS).map(([k, v]) => (
              <button key={k} type="button" role="tab" className="tab-btn" aria-selected={preset === k} onClick={() => setPreset(k)}>
                {v.label}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '0.65rem', fontSize: '0.8rem', flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <input type="checkbox" checked={showShop} onChange={(e) => setShowShop(e.target.checked)} /> Shop
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <input type="checkbox" checked={showGross} onChange={(e) => setShowGross(e.target.checked)} /> Gross Wt
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <input type="checkbox" checked={showHuid} onChange={(e) => setShowHuid(e.target.checked)} /> HUID
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <input type="checkbox" checked={showMaking} onChange={(e) => setShowMaking(e.target.checked)} /> Making
            </label>
          </div>
        </div>

        <div
          className="printable-area"
          style={{
            display: 'grid',
            gridTemplateColumns: preset === 'DUMBBELL' ? 'repeat(auto-fill, minmax(280px, 1fr))' : preset === 'BUTTERFLY' ? 'repeat(auto-fill, minmax(220px, 1fr))' : 'repeat(auto-fill, minmax(195px, 1fr))',
            gap: '0.65rem',
          }}
        >
          {items.map((it) => {
            const { bars, width } = buildBarcodeBars(it.tag_code);
            if (preset === 'DUMBBELL') {
              return (
                <div key={it.id} className="tag-dumbbell">
                  <div>
                    <div style={{ fontWeight: 700 }}>{showShop ? (shopName || 'Jewellers') : it.tag_code}</div>
                    <div><strong>{Number(it.purity_percent)}%</strong> · Net {Number(it.net_weight).toFixed(3)}g</div>
                    {showGross && <div>Gr {Number(it.gross_weight).toFixed(3)}g</div>}
                  </div>
                  <div className="tag-dumbbell-tail" />
                  <div style={{ textAlign: 'center' }}>
                    <svg width="100%" height="16" viewBox={`0 0 ${width} 16`} aria-label={`Barcode ${it.tag_code}`}>
                      {bars.map((b, i) => <rect key={i} x={b.x} y={0} width={b.w} height={16} fill="#111" />)}
                    </svg>
                    <div style={{ fontWeight: 700, letterSpacing: '0.06em' }}>{it.tag_code}</div>
                    {showHuid && it.huid && <div>HUID: {it.huid}</div>}
                  </div>
                </div>
              );
            }
            if (preset === 'BUTTERFLY') {
              return (
                <div key={it.id} className="tag-butterfly">
                  <div>
                    {showShop && <div style={{ fontWeight: 700 }}>{shopName || 'Jewellers'}</div>}
                    <div style={{ fontWeight: 600 }}>{it.name}</div>
                    <div>{Number(it.purity_percent)}% · <strong>N:{Number(it.net_weight).toFixed(3)}g</strong></div>
                    {showGross && <div>G:{Number(it.gross_weight).toFixed(3)}g</div>}
                  </div>
                  <div style={{ textAlign: 'center' }}>
                    <svg width="100%" height="18" viewBox={`0 0 ${width} 18`} aria-label={`Barcode ${it.tag_code}`}>
                      {bars.map((b, i) => <rect key={i} x={b.x} y={0} width={b.w} height={18} fill="#111" />)}
                    </svg>
                    <div style={{ fontWeight: 700 }}>{it.tag_code}</div>
                    {showHuid && it.huid && <div>{it.huid}</div>}
                  </div>
                </div>
              );
            }
            return (
              <div key={it.id} className="tag-boxlabel">
                {showShop && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, borderBottom: '1px solid #ddd', paddingBottom: 2, marginBottom: 3 }}>
                    <span>{shopName || 'Jewellers'}</span>
                    <span>{Number(it.purity_percent)}% {(it.quantity ?? 1) > 1 ? `· ${it.quantity}pc` : ''}</span>
                  </div>
                )}
                <div style={{ fontWeight: 700, marginBottom: 2 }}>{it.name}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, marginBottom: 4 }}>
                  {showGross && <span>Gr: {Number(it.gross_weight).toFixed(3)}g</span>}
                  <span><strong>Net: {Number(it.net_weight).toFixed(3)}g</strong></span>
                  {showMaking && <span>MC: {it.making_type === 'PER_GRAM' ? `₹${it.making_value}/g` : `${it.making_value}%`}</span>}
                  {showHuid && it.huid && <span>HUID: {it.huid}</span>}
                </div>
                <div style={{ textAlign: 'center' }}>
                  <svg width="100%" height="24" viewBox={`0 0 ${width} 24`} aria-label={`Barcode ${it.tag_code}`}>
                    {bars.map((b, i) => <rect key={i} x={b.x} y={0} width={b.w} height={22} fill="#111" />)}
                  </svg>
                  <div style={{ fontWeight: 700, letterSpacing: '0.08em' }}>{it.tag_code}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="dialog-footer">
        <button type="button" className="btn" onClick={handleClose}>Close</button>
        <button type="button" className="btn btn-primary" autofocus onClick={() => window.print()}>
          <Printer size={16} /> Print Tags
        </button>
      </div>
    </dialog>
  );
}
