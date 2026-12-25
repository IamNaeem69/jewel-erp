import { useRef, useState } from 'react';
import { Scale, X } from 'lucide-react';
import { isWebSerialSupported, parseScaleWeight, readSingleScaleWeight } from '../utils/weighingScale.js';
import InfoTip from './InfoTip.jsx';

export default function ScaleReadButton({ baudRate = 9600, onWeight, notify, compact = true }) {
  const [busy, setBusy] = useState(false);
  const simDialog = useRef(null);
  const [rawTest, setRawTest] = useState('ST,GS,+ 12.345 g');

  async function handleRead() {
    if (!isWebSerialSupported()) {
      simDialog.current?.showModal();
      return;
    }
    setBusy(true);
    try {
      const res = await readSingleScaleWeight(baudRate);
      onWeight(res.weight);
      notify?.(`Scale read ${res.weight.toFixed(3)} g (${res.raw})`);
    } catch (err) {
      if (err?.name !== 'NotFoundError') {
        notify?.(err.message || 'Scale read cancelled.');
      }
    } finally {
      setBusy(false);
    }
  }

  function applySim(e) {
    e.preventDefault();
    const g = parseScaleWeight(rawTest);
    if (g === null) {
      notify?.('Could not read a valid gram number from that sample.');
      return;
    }
    onWeight(g);
    simDialog.current?.close();
    notify?.(`Simulated scale weight: ${g.toFixed(3)} g`);
  }

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
      <button
        type="button"
        className="btn btn-sm"
        disabled={busy}
        onClick={handleRead}
        onContextMenu={(e) => {
          e.preventDefault();
          simDialog.current?.showModal();
        }}
        title="Read weight from USB/Serial weighing scale (right-click for test simulator)"
        style={compact ? { padding: '2px 6px', minBlockSize: 26, fontSize: '0.72rem' } : undefined}
      >
        <Scale size={13} /> {busy ? 'Reading...' : 'Scale'}
      </button>
      <InfoTip text="One-click gram reading from your USB/RS-232 weighing scale (Chrome/Edge). Right-click this button to test with a sample reading before connecting your real scale." />

      <dialog ref={simDialog} aria-labelledby="scale-sim-title" style={{ textAlign: 'start' }}>
        <div className="dialog-header">
          <h1 id="scale-sim-title">Weighing Scale Test Simulator</h1>
          <button type="button" className="btn btn-sm" onClick={() => simDialog.current?.close()}><X size={15} /> Close</button>
        </div>
        <form onSubmit={applySim}>
          <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            <p className="page-subtitle">
              Test how JewelFlow parses readings from common Indian jewellery scales before plugging in your real USB/RS-232 scale.
            </p>
            <div className="field">
              <label htmlFor="sim-raw">Sample Scale Output</label>
              <input id="sim-raw" value={rawTest} onChange={(e) => setRawTest(e.target.value)} placeholder="e.g. ST,GS,+ 12.345 g" />
              <span className="field-hint">Parsed weight: <strong>{parseScaleWeight(rawTest) ?? 'Invalid'} g</strong></span>
            </div>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {['ST,GS,+ 10.250 g', 'WT: 3.480g', '0024.500 g', 'ST,NT,+ 1.25 ct'].map((ex) => (
                <button key={ex} type="button" className="btn btn-sm" onClick={() => setRawTest(ex)}>{ex}</button>
              ))}
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => simDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Apply Weight</button>
          </div>
        </form>
      </dialog>
    </span>
  );
}
