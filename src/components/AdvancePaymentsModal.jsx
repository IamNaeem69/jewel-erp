import { useEffect, useRef, useState } from 'react';
import { Check, Edit3, Plus, Printer, Trash2, X } from 'lucide-react';
import { api, formatDate, formatINR, todayLocalDate } from '../utils/format.js';

const MODES = ['CASH', 'UPI', 'CARD', 'BANK'];

export default function AdvancePaymentsModal({ booking, onUpdated, onPrintSlip, onClose, notify }) {
  const dialogRef = useRef(null);
  const [data, setData] = useState(booking);
  const [loading, setLoading] = useState(false);

  // Add new installment form (supports single or split Cash + UPI / etc.)
  const [payDate, setPayDate] = useState(todayLocalDate);
  const [cashAmt, setCashAmt] = useState('');
  const [upiAmt, setUpiAmt] = useState('');
  const [cardAmt, setCardAmt] = useState('');
  const [bankAmt, setBankAmt] = useState('');
  const [note, setNote] = useState('');
  const [savingAdd, setSavingAdd] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState(null);
  const [editDate, setEditDate] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editMode, setEditMode] = useState('CASH');
  const [editNote, setEditNote] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!booking) {
      if (dlg?.open) dlg.close();
      return;
    }
    setData(booking);
    if (dlg && !dlg.open) {
      dlg.showModal();
    }
    let cancelled = false;
    setLoading(true);
    api(`/api/invoices/${booking.id}`)
      .then((full) => {
        if (!cancelled) setData(full);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [booking]);

  if (!booking) return null;
  const active = data && data.id === booking.id ? data : booking;

  const payments = Array.isArray(active.payments) ? active.payments : [];
  const oldGoldAmt = Number(active.old_gold_amount) || 0;
  const oldMetalLabel = (active.oldGold?.[0]?.metal_group === 'SILVER' || /silver/i.test(active.oldGold?.[0]?.item_desc || ''))
    ? 'Old Silver Deduction'
    : 'Old Gold Deduction';
  const totalPaid = Number(active.total_paid) || 0;
  const isDelivered = active.booking_status === 'DELIVERED';

  function handleClose() {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
      dialogRef.current.close();
    }
    onClose();
  }

  async function handleAddPayment(e) {
    e.preventDefault();
    const entries = [
      { payment_mode: 'CASH', amount: Number(cashAmt) || 0 },
      { payment_mode: 'UPI', amount: Number(upiAmt) || 0 },
      { payment_mode: 'CARD', amount: Number(cardAmt) || 0 },
      { payment_mode: 'BANK', amount: Number(bankAmt) || 0 },
    ]
      .filter((x) => x.amount > 0)
      .map((x) => ({
        payment_date: payDate,
        payment_mode: x.payment_mode,
        amount: x.amount,
        notes: note.trim(),
      }));

    if (entries.length === 0) {
      notify('Enter an amount in Cash, UPI, Card, or Bank.');
      return;
    }

    setSavingAdd(true);
    try {
      const updated = await api(`/api/invoices/${active.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({ payments: entries }),
      });
      setData(updated);
      setCashAmt('');
      setUpiAmt('');
      setCardAmt('');
      setBankAmt('');
      setNote('');
      onUpdated?.(updated);
      notify(entries.length > 1 ? `Added ${entries.length} split payment entries!` : 'Advance payment added!');
    } catch (err) {
      notify(err.message || 'Could not add payment.');
    } finally {
      setSavingAdd(false);
    }
  }

  function startEdit(p) {
    setEditingId(p.id);
    setEditDate(p.payment_date || '');
    setEditAmount(String(p.amount || ''));
    setEditMode(p.payment_mode || 'CASH');
    setEditNote(p.notes || '');
  }

  async function saveEdit(paymentId) {
    const amt = Number(editAmount) || 0;
    if (amt <= 0) {
      notify('Payment amount must be greater than 0.');
      return;
    }
    setSavingEdit(true);
    try {
      const updated = await api(`/api/invoices/${active.id}/payments/${paymentId}`, {
        method: 'PUT',
        body: JSON.stringify({
          payment_date: editDate,
          amount: amt,
          payment_mode: editMode,
          notes: editNote,
        }),
      });
      setData(updated);
      setEditingId(null);
      onUpdated?.(updated);
      notify('Payment record updated!');
    } catch (err) {
      notify(err.message || 'Could not update payment.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function deletePayment(p) {
    if (!window.confirm(`Delete ${formatINR(p.amount)} (${p.payment_mode}) on ${formatDate(p.payment_date)}?`)) return;
    try {
      const updated = await api(`/api/invoices/${active.id}/payments/${p.id}`, {
        method: 'DELETE',
      });
      setData(updated);
      onUpdated?.(updated);
      notify('Payment record deleted.');
    } catch (err) {
      notify(err.message || 'Could not delete payment.');
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="dialog-wide"
      style={{ maxInlineSize: 'min(820px, 95dvw)' }}
      aria-labelledby="adv-pay-title"
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
    >
      <div className="dialog-header">
        <div>
          <h1 id="adv-pay-title">Advance Payments — {active.bill_no}</h1>
          <div className="field-hint">
            Customer: <strong>{active.customer_name}</strong>
            {active.booked_until_date ? ` · Rate Valid Until: ${formatDate(active.booked_until_date)}` : ''}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
          <span className="badge badge-green" style={{ fontSize: '0.9rem', padding: '0.35rem 0.65rem' }}>
            Total Advance: {formatINR(totalPaid)}
          </span>
          <button type="button" className="btn btn-sm" onClick={handleClose} aria-label="Close payments dialog">
            <X size={16} /> Close
          </button>
        </div>
      </div>

      <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {/* Recorded Installments */}
        <section>
          <h2 className="card-title" style={{ marginBottom: '0.5rem' }}>
            Payment History ({payments.length})
          </h2>
          <div className="table-wrapper" role="region" aria-label="Advance payment history">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Mode</th>
                  <th className="num">Amount (₹)</th>
                  <th>Note</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {oldGoldAmt > 0 && (
                  <tr style={{ background: '#ecfdf5' }}>
                    <td>{formatDate(active.bill_date)}</td>
                    <td><strong>{oldMetalLabel}</strong></td>
                    <td className="num"><strong>{formatINR(oldGoldAmt)}</strong></td>
                    <td>Added as advance</td>
                    <td><span className="badge badge-green">Included</span></td>
                  </tr>
                )}
                {loading ? (
                  <tr><td colSpan={5}>Loading payment records...</td></tr>
                ) : payments.length === 0 && oldGoldAmt <= 0 ? (
                  <tr><td colSpan={5}>No advance payments recorded yet.</td></tr>
                ) : payments.map((p) => (
                  <tr key={p.id}>
                    {editingId === p.id ? (
                      <>
                        <td>
                          <input
                            type="date"
                            value={editDate}
                            onChange={(e) => setEditDate(e.target.value)}
                            aria-label="Edit payment date"
                            style={{ maxInlineSize: 145 }}
                          />
                        </td>
                        <td>
                          <select
                            value={editMode}
                            onChange={(e) => setEditMode(e.target.value)}
                            aria-label="Edit payment mode"
                          >
                            {MODES.map((m) => <option key={m} value={m}>{m}</option>)}
                          </select>
                        </td>
                        <td className="num">
                          <input
                            type="number"
                            step="1"
                            min="1"
                            value={editAmount}
                            onChange={(e) => setEditAmount(e.target.value)}
                            aria-label="Edit payment amount"
                            style={{ maxInlineSize: 115, textAlign: 'end' }}
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            value={editNote}
                            onChange={(e) => setEditNote(e.target.value)}
                            aria-label="Edit payment note"
                            placeholder="Optional note"
                            style={{ maxInlineSize: 165 }}
                          />
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '0.3rem' }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={savingEdit}
                              onClick={() => saveEdit(p.id)}
                            >
                              <Check size={14} /> Save
                            </button>
                            <button type="button" className="btn btn-sm" onClick={() => setEditingId(null)}>
                              <X size={14} />
                            </button>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td>{formatDate(p.payment_date)}</td>
                        <td><span className="badge badge-indigo">{p.payment_mode}</span></td>
                        <td className="num"><strong>{formatINR(p.amount)}</strong></td>
                        <td>{p.notes || '—'}</td>
                        <td>
                          {isDelivered ? (
                            <span className="field-hint">Locked</span>
                          ) : (
                            <div style={{ display: 'flex', gap: '0.3rem' }}>
                              <button type="button" className="btn btn-sm" onClick={() => startEdit(p)}>
                                <Edit3 size={14} /> Edit
                              </button>
                              <button type="button" className="btn btn-sm btn-danger" onClick={() => deletePayment(p)}>
                                <Trash2 size={14} /> Delete
                              </button>
                            </div>
                          )}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
              {payments.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={2}><strong>Total Advance Paid</strong></td>
                    <td className="num"><strong>{formatINR(totalPaid)}</strong></td>
                    <td colSpan={2} className="field-hint">
                      Cash {formatINR(active.paid_cash, 0)} · UPI {formatINR(active.paid_upi, 0)}
                      {Number(active.paid_card) > 0 ? ` · Card ${formatINR(active.paid_card, 0)}` : ''}
                      {Number(active.paid_bank) > 0 ? ` · Bank ${formatINR(active.paid_bank, 0)}` : ''}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>

        {/* Add Partial / Split Advance Payment */}
        {isDelivered ? (
          <div className="callout-info">
            This booking has already been delivered and converted into a final Tax Invoice, so advance payment records are locked.
          </div>
        ) : (
        <form
          onSubmit={handleAddPayment}
          style={{
            border: '1px solid #ecd49a',
            background: 'var(--gold-soft)',
            borderRadius: 'var(--radius-sm)',
            padding: '0.85rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.7rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
            <strong style={{ fontSize: '0.92rem', color: '#5d4004' }}>Add New Advance Payment (Single or Split Cash + UPI)</strong>
            <span className="field-hint">Fill one mode or multiple modes together for split payments.</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '0.55rem' }}>
            <div className="field">
              <label htmlFor="adv-new-date">Payment Date</label>
              <input id="adv-new-date" type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="adv-new-cash">Cash (₹)</label>
              <input id="adv-new-cash" type="number" min="0" step="1" placeholder="0" value={cashAmt} onChange={(e) => setCashAmt(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="adv-new-upi">UPI (₹)</label>
              <input id="adv-new-upi" type="number" min="0" step="1" placeholder="0" value={upiAmt} onChange={(e) => setUpiAmt(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="adv-new-card">Card (₹)</label>
              <input id="adv-new-card" type="number" min="0" step="1" placeholder="0" value={cardAmt} onChange={(e) => setCardAmt(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="adv-new-bank">Bank (₹)</label>
              <input id="adv-new-bank" type="number" min="0" step="1" placeholder="0" value={bankAmt} onChange={(e) => setBankAmt(e.target.value)} />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div className="field" style={{ flex: '1 1 240px' }}>
              <label htmlFor="adv-new-note">Note (Optional)</label>
              <input
                id="adv-new-note"
                type="text"
                placeholder="e.g. 2nd installment / PhonePe / paid by family"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={savingAdd}>
              <Plus size={15} /> {savingAdd ? 'Adding...' : 'Add Payment Record'}
            </button>
          </div>
        </form>
        )}
      </div>

      <div className="dialog-footer">
        <button type="button" className="btn" onClick={handleClose}>Close</button>
        {onPrintSlip && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              const latest = active;
              handleClose();
              onPrintSlip(latest);
            }}
          >
            <Printer size={16} /> Print Updated Booking Slip
          </button>
        )}
      </div>
    </dialog>
  );
}
