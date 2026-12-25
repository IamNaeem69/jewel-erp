import { useEffect, useRef, useState } from 'react';
import { Plus, RotateCcw, X } from 'lucide-react';
import { api, formatDate, formatINR, formatWeight, todayLocalDate } from '../utils/format.js';
import InfoTip from '../components/InfoTip.jsx';

export default function ReturnsPage({ notify }) {
  const [notes, setNotes] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const createDialog = useRef(null);

  const [selectedInvId, setSelectedInvId] = useState('');
  const [selectedInv, setSelectedInv] = useState(null);
  const [returnKeys, setReturnKeys] = useState(() => new Set());
  const [returnDate, setReturnDate] = useState(todayLocalDate);
  const [refundMode, setRefundMode] = useState('CASH');
  const [reason, setReason] = useState('Customer Return / Exchange');
  const [restoreStock, setRestoreStock] = useState(true);
  const [extraNote, setExtraNote] = useState('');

  async function load() {
    const [cn, inv] = await Promise.all([api('/api/credit-notes'), api('/api/invoices?type=TAX_INVOICE')]);
    setNotes(cn);
    setInvoices(inv);
  }

  useEffect(() => {
    load();
  }, []);

  async function pickInvoice(id) {
    setSelectedInvId(id);
    setReturnKeys(new Set());
    if (!id) {
      setSelectedInv(null);
      return;
    }
    const full = await api(`/api/invoices/${id}`);
    setSelectedInv(full);
    setReturnKeys(new Set((full.items || []).map((it) => it.id)));
  }

  function toggleItem(itemId) {
    setReturnKeys((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }

  const chosenItems = (selectedInv?.items || []).filter((it) => returnKeys.has(it.id));
  const estTaxable = chosenItems.reduce((s, it) => s + Number(it.line_total || 0), 0);
  const estGst = estTaxable * 0.03;

  async function handleCreate(e) {
    e.preventDefault();
    if (!selectedInv || chosenItems.length === 0) {
      notify('Pick a Tax Invoice and at least one item to return.');
      return;
    }
    try {
      const created = await api('/api/credit-notes', {
        method: 'POST',
        body: JSON.stringify({
          invoice_id: selectedInv.id,
          return_date: returnDate,
          refund_mode: refundMode,
          reason,
          restore_stock: restoreStock,
          notes: extraNote,
          items: chosenItems.map((it) => ({
            invoice_item_id: it.id,
            inventory_id: it.inventory_id,
            tag_code: it.tag_code,
            item_name: it.item_name,
            metal_group: it.metal_group,
            purity_percent: it.purity_percent,
            quantity: it.quantity || 1,
            gross_weight: it.gross_weight,
            stone_weight: it.stone_weight,
            net_weight: it.net_weight,
            metal_amount: it.metal_amount,
            making_amount: it.making_amount,
            stone_charge: it.stone_charge || 0,
          })),
        }),
      });
      createDialog.current?.close();
      setSelectedInvId('');
      setSelectedInv(null);
      setReturnKeys(new Set());
      setExtraNote('');
      notify(`Issued Credit Note ${created.credit_note_no} (${formatINR(created.grand_total)})!`);
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  const totalReturned = notes.reduce((s, n) => s + Number(n.grand_total || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <div className="page-header">
        <div>
          <h1>
            Returns & Exchange Credit Notes
            <InfoTip text="Issue official GST Credit Notes (CN-YYYY-XXXX) when a customer returns or exchanges jewellery from a finalized Tax Invoice. Keeps your original invoice clean for your CA and automatically restores stock & reverses GST." />
          </h1>
          <p className="page-subtitle">
            {notes.length} credit note(s) issued · Total returned: <strong>{formatINR(totalReturned)}</strong>
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => createDialog.current?.showModal()}>
          <Plus size={15} /> Issue Credit Note
        </button>
      </div>

      <section className="card">
        <div className="table-wrapper" role="region" aria-label="Credit notes history">
          <table className="erp-table responsive-stack">
            <thead>
              <tr>
                <th>Credit Note</th>
                <th>Ref Invoice</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Refund Mode</th>
                <th className="num">Taxable</th>
                <th className="num">GST Reversed</th>
                <th className="num">Total Credit</th>
              </tr>
            </thead>
            <tbody>
              {notes.length === 0 ? (
                <tr><td colSpan={8}>No sales returns or credit notes issued yet.</td></tr>
              ) : notes.map((n) => (
                <tr key={n.id}>
                  <th>{n.credit_note_no}</th>
                  <td data-label="Ref Invoice">{n.invoice_bill_no}</td>
                  <td data-label="Date">{formatDate(n.return_date)}</td>
                  <td data-label="Customer">
                    <strong>{n.customer_name}</strong>
                    <div className="field-hint">{n.reason}</div>
                  </td>
                  <td data-label="Refund Mode"><span className="badge badge-indigo">{n.refund_mode}</span></td>
                  <td data-label="Taxable" className="num">{formatINR(n.taxable_amount)}</td>
                  <td data-label="GST Reversed" className="num">{formatINR(n.cgst_amount + n.sgst_amount + n.igst_amount)}</td>
                  <td data-label="Total Credit" className="num"><strong>{formatINR(n.grand_total)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <dialog ref={createDialog} className="dialog-wide" style={{ maxInlineSize: 'min(760px, 95dvw)' }} aria-labelledby="cn-dlg-title">
        <div className="dialog-header">
          <h1 id="cn-dlg-title"><RotateCcw size={17} style={{ verticalAlign: '-3px', marginInlineEnd: 6 }} /> Issue Sales Return Credit Note</h1>
          <button type="button" className="btn btn-sm" onClick={() => createDialog.current?.close()}><X size={15} /> Close</button>
        </div>
        <form onSubmit={handleCreate}>
          <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="cn-inv">Select Tax Invoice *</label>
                <select id="cn-inv" required value={selectedInvId} onChange={(e) => pickInvoice(e.target.value)}>
                  <option value="">Choose invoice...</option>
                  {invoices.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.bill_no} — {i.customer_name} ({formatINR(i.grand_total)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="cn-date">Return Date</label>
                <input id="cn-date" type="date" value={returnDate} onChange={(e) => setReturnDate(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="cn-mode">Refund / Settlement Mode <InfoTip text="Cash/UPI/Bank logs a refund expense in Cashbook. Udhaar Adjust lowers the customer’s due balance. Advance Credit keeps store credit for their next exchange." /></label>
                <select id="cn-mode" value={refundMode} onChange={(e) => setRefundMode(e.target.value)}>
                  <option value="CASH">Cash Refund</option>
                  <option value="UPI">UPI Refund</option>
                  <option value="BANK">Bank Transfer</option>
                  <option value="UDHAAR_ADJUST">Adjust Against Udhaar</option>
                  <option value="ADVANCE_CREDIT">Keep as Store Advance Credit</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="cn-reason">Reason</label>
                <input id="cn-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
              </div>
            </div>

            {selectedInv && (
              <div className="table-wrapper">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Return?</th>
                      <th>Item</th>
                      <th className="num">Net Wt</th>
                      <th className="num">Line Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedInv.items || []).map((it) => (
                      <tr key={it.id}>
                        <td>
                          <input type="checkbox" checked={returnKeys.has(it.id)} onChange={() => toggleItem(it.id)} />
                        </td>
                        <td><strong>{it.item_name}</strong> {it.tag_code ? `(${it.tag_code})` : ''}</td>
                        <td className="num">{formatWeight(it.net_weight)}</td>
                        <td className="num">{formatINR(it.line_total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.86rem', fontWeight: 600 }}>
              <input type="checkbox" checked={restoreStock} onChange={(e) => setRestoreStock(e.target.checked)} />
              Restore tagged items back to IN_STOCK inventory
              <InfoTip text="Turn off if the returned jewellery is damaged/to be melted instead of put back in showcase." />
            </label>

            <div className="field">
              <label htmlFor="cn-note">Notes</label>
              <input id="cn-note" value={extraNote} onChange={(e) => setExtraNote(e.target.value)} placeholder="Optional exchange details..." />
            </div>

            {chosenItems.length > 0 && (
              <div className="callout-info">
                Estimated Credit Note: Taxable <strong>{formatINR(estTaxable)}</strong> + GST (3%) <strong>{formatINR(estGst)}</strong> = <strong>{formatINR(estTaxable + estGst)}</strong>
              </div>
            )}
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => createDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={chosenItems.length === 0}>
              Issue Credit Note
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
