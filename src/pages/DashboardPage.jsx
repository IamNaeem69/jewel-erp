import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowUpRight, Bell, CalendarCheck2, Clock, Gem, IndianRupee, Printer, Receipt, Wrench, X } from 'lucide-react';
import { api, formatDate, formatINR, formatWeight, todayLocalDate } from '../utils/format.js';
import InfoTip from '../components/InfoTip.jsx';

export default function DashboardPage({ onNavigate, onOpenRates, onPrintBillId }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dayEnd, setDayEnd] = useState(null);
  const [dayEndDate, setDayEndDate] = useState(todayLocalDate);
  const dayEndDialog = useRef(null);

  async function openDayEnd(dateStr = dayEndDate) {
    const d = dateStr || todayLocalDate();
    setDayEndDate(d);
    const res = await api(`/api/day-end?date=${encodeURIComponent(d)}`);
    setDayEnd(res);
    if (!dayEndDialog.current?.open) dayEndDialog.current?.showModal();
  }

  async function load() {
    setLoading(true);
    try {
      const res = await api('/api/dashboard');
      setData(res);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  if (loading || !data) {
    return <div className="card">Loading showroom overview...</div>;
  }

  const goldStock = data.stockSummary.find((s) => s.metal_group === 'GOLD') || { items: 0, gross: 0, net: 0 };
  const silverStock = data.stockSummary.find((s) => s.metal_group === 'SILVER') || { items: 0, gross: 0, net: 0 };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="page-header">
        <div>
          <h1>
            Showroom Overview
            <InfoTip text="Your daily control center: live gold/silver rates, today’s sales, fine stock value, Udhaar dues, and smart alerts for upcoming functions, expiring bookings, and overdue repairs." />
          </h1>
          <p className="page-subtitle">Live rates, today's billing, stock weights, and smart showroom alerts.</p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={() => openDayEnd(todayLocalDate())}>
            <CalendarCheck2 size={16} /> Today&apos;s Summary
          </button>
          <button type="button" className="btn" onClick={onOpenRates}>
            Update Metal Rates
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate('billing', 'NEW', 'pos-new')}>
            <Receipt size={16} /> New Bill / Estimate
          </button>
        </div>
      </div>

      {data.alerts && (
        <section className="card">
          <div className="card-header" style={{ marginBottom: '0.55rem' }}>
            <h2 className="card-title">
              <Bell size={16} style={{ verticalAlign: 'text-bottom', color: 'var(--gold-strong)' }} /> Today’s Alerts & Reminders
              <InfoTip text="Automatically flags customer functions in the next 7 days, Advance Bookings expiring within 3 days, overdue repair orders, and unsold dead stock." />
            </h2>
          </div>
          <div className="alerts-grid">
            <div className={`alert-tile ${data.alerts.upcomingReminders?.length ? 'warn' : ''}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '0.82rem' }}>Function Reminders (7d)</strong>
                <button type="button" className="btn btn-sm" onClick={() => onNavigate('customers', 'CONTACTS', 'crm-contacts')}>Open</button>
              </div>
              {data.alerts.upcomingReminders?.length ? (
                data.alerts.upcomingReminders.slice(0, 3).map((r) => (
                  <div key={r.id} style={{ fontSize: '0.78rem' }}>
                    <strong>{r.customer_name}</strong> — {r.occasion} ({formatDate(r.reminder_date)})
                  </div>
                ))
              ) : <span className="field-hint">No upcoming functions this week.</span>}
            </div>

            <div className={`alert-tile ${data.alerts.expiringBookings?.length ? 'danger' : ''}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '0.82rem' }}><Clock size={13} style={{ verticalAlign: '-2px' }} /> Expiring Rate Locks</strong>
                <button type="button" className="btn btn-sm" onClick={() => onNavigate('active-orders', '', 'pos-active-orders')}>View</button>
              </div>
              {data.alerts.expiringBookings?.length ? (
                data.alerts.expiringBookings.slice(0, 3).map((b) => (
                  <div key={b.id} style={{ fontSize: '0.78rem' }}>
                    <strong>{b.bill_no}</strong> · {b.customer_name} (till {formatDate(b.booked_until_date)})
                  </div>
                ))
              ) : <span className="field-hint">No bookings expiring soon.</span>}
            </div>

            <div className={`alert-tile ${data.alerts.overdueRepairs?.length ? 'danger' : ''}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '0.82rem' }}>Overdue Repairs</strong>
                <button type="button" className="btn btn-sm" onClick={() => onNavigate('repairs', '', 'pos-repairs')}>Manage</button>
              </div>
              {data.alerts.overdueRepairs?.length ? (
                data.alerts.overdueRepairs.slice(0, 3).map((r) => (
                  <div key={r.id} style={{ fontSize: '0.78rem' }}>
                    <strong>{r.order_no}</strong> · {r.item_desc} (due {formatDate(r.due_date)})
                  </div>
                ))
              ) : <span className="field-hint">All repairs are on schedule.</span>}
            </div>

            <div className={`alert-tile ${data.alerts.deadStockCount > 0 ? 'warn' : ''}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '0.82rem' }}>Dead Stock ({data.alerts.deadStockDays}d+)</strong>
                <button type="button" className="btn btn-sm" onClick={() => onNavigate('stock-take', '', 'inv-audit')}>Audit</button>
              </div>
              <div style={{ fontSize: '1.15rem', fontWeight: 700 }}>{data.alerts.deadStockCount} item(s)</div>
              <span className="field-hint">Unsold for {data.alerts.deadStockDays}+ days</span>
            </div>
          </div>
        </section>
      )}

      <div className="stats-grid">
        <div className="stat-card">
          <span className="stat-label">Today's Tax Sales</span>
          <span className="stat-value">{formatINR(data.todayTax.total)}</span>
          <span className="stat-meta">{data.todayTax.count} GST invoice(s) today</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Today's Rough Estimates</span>
          <span className="stat-value">{formatINR(data.todayEst.total)}</span>
          <span className="stat-meta">{data.todayEst.count} estimate slip(s) today</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">In-Stock Gold / Silver</span>
          <span className="stat-value">
            {formatWeight(data.stockFine?.gold?.fineWeight ?? goldStock.net)}{' '}
            <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>24K Fine</span>
          </span>
          <span className="stat-meta">
            Gold Net {formatWeight(goldStock.net)} · Silver {formatWeight(data.stockFine?.silver?.fineWeight ?? silverStock.net)} Fine (999) ·{' '}
            {formatINR(data.stockFine?.totalValue || 0, 0)}
          </span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Pending Udhaar (Receivable)</span>
          <span className="stat-value" style={{ color: data.udhaarTotal.total > 0 ? 'var(--rose)' : 'var(--emerald)' }}>
            {formatINR(data.udhaarTotal.total)}
          </span>
          <span className="stat-meta">
            {data.udhaarTotal.count} customer(s) · {data.activeSchemes.count} active scheme(s)
          </span>
        </div>
      </div>

      {data.assets && (
        <section className="card">
          <div className="card-header" style={{ marginBottom: '0.55rem' }}>
            <h2 className="card-title">
              My Assets — Cash, Bank & Fine Metal Vault
              <InfoTip text="Your live closing balances for Cash in Drawer, Bank/UPI/RTGS, Fine Gold (24K), and Fine Silver (999). Click Open Vault to set Opening Balances or Add/Subtract/Transfer." />
            </h2>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('accounts', '', 'accounts')}>
              Open Vault <ArrowUpRight size={14} />
            </button>
          </div>
          <div className="stats-grid">
            <div className="stat-card">
              <span className="stat-label">Cash in Drawer</span>
              <span className="stat-value" style={{ color: data.assets.cashClosing >= 0 ? 'var(--emerald)' : 'var(--rose)' }}>{formatINR(data.assets.cashClosing)}</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Bank / UPI / RTGS</span>
              <span className="stat-value" style={{ color: data.assets.bankClosing >= 0 ? 'var(--emerald)' : 'var(--rose)' }}>{formatINR(data.assets.bankClosing)}</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Gold Vault (999 + 995)</span>
              <span className="stat-value" style={{ color: 'var(--gold-strong)' }}>{formatWeight(data.assets.goldFineClosing)}</span>
              <span className="stat-meta">999: {(data.assets.gold999Closing || 0).toFixed(3)}g · 995: {(data.assets.gold995Closing || 0).toFixed(3)}g</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Fine Silver (999)</span>
              <span className="stat-value">{formatWeight(data.assets.silverFineClosing)}</span>
            </div>
          </div>
        </section>
      )}

      <div className="two-col">
        <section className="card">
          <div className="card-header">
            <h2 className="card-title"><AlertCircle size={16} style={{ verticalAlign: 'text-bottom' }} /> Payment / Udhaar Reminders</h2>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('active-udhaar', '', 'crm-active-udhaar')}>
              View All <ArrowUpRight size={14} />
            </button>
          </div>
          {data.udhaarList.length === 0 ? (
            <p className="page-subtitle">No pending customer balances right now.</p>
          ) : (
            <div tabIndex={0} role="region" aria-label="Customer payment reminders" className="table-wrapper">
              <table className="erp-table responsive-stack">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Phone</th>
                    <th className="num">Due Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {data.udhaarList.map((c) => (
                    <tr key={c.id}>
                      <th>{c.name}</th>
                      <td data-label="Phone">{c.phone || '—'}</td>
                      <td data-label="Due Balance" className="num">
                        <span className="badge badge-red">{formatINR(c.udhaar_balance)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title"><Wrench size={16} style={{ verticalAlign: 'text-bottom' }} /> Active Repairs & Karigar Orders</h2>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('repairs', '', 'pos-repairs')}>
              Manage <ArrowUpRight size={14} />
            </button>
          </div>
          {data.pendingRepairs.length === 0 ? (
            <p className="page-subtitle">All repair and custom orders are delivered.</p>
          ) : (
            <div tabIndex={0} role="region" aria-label="Active repairs and orders" className="table-wrapper">
              <table className="erp-table responsive-stack">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Item / Customer</th>
                    <th>Karigar</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.pendingRepairs.map((r) => (
                    <tr key={r.id}>
                      <th>{r.order_no}</th>
                      <td data-label="Item">
                        {r.item_desc}
                        <div className="field-hint">{r.customer_name}</div>
                      </td>
                      <td data-label="Karigar">{r.karigar_name || 'Unassigned'}</td>
                      <td data-label="Status">
                        <span className={`badge ${r.status === 'READY' ? 'badge-green' : 'badge-amber'}`}>
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="card">
        <div className="card-header">
          <h2 className="card-title"><IndianRupee size={16} style={{ verticalAlign: 'text-bottom' }} /> Recent Bills & Estimate Slips</h2>
          <button type="button" className="btn btn-sm" onClick={() => onNavigate('billing', 'HISTORY', 'pos-history')}>
            Open Billing <ArrowUpRight size={14} />
          </button>
        </div>
        <div tabIndex={0} role="region" aria-label="Recent bills" className="table-wrapper">
          <table className="erp-table responsive-stack">
            <thead>
              <tr>
                <th>Bill No</th>
                <th>Type</th>
                <th>Customer</th>
                <th>Date</th>
                <th className="num">Net Payable</th>
                <th className="num">Due</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {data.recentBills.map((b) => (
                <tr key={b.id}>
                  <th>{b.bill_no}</th>
                  <td data-label="Type">
                    <span className={`badge ${b.bill_type === 'ESTIMATE' ? 'badge-indigo' : b.bill_type === 'ADVANCE_BOOKING' ? 'badge-amber' : 'badge-gold'}`}>
                      {b.bill_type === 'ESTIMATE' ? 'Rough Estimate' : b.bill_type === 'ADVANCE_BOOKING' ? 'Advance Booking' : 'Tax Invoice'}
                    </span>
                  </td>
                  <td data-label="Customer">{b.customer_name}</td>
                  <td data-label="Date">{formatDate(b.bill_date)}</td>
                  <td data-label="Net Payable" className="num">{formatINR(b.grand_total)}</td>
                  <td data-label="Due" className="num">
                    {b.balance_due > 0 ? <span className="badge badge-red">{formatINR(b.balance_due)}</span> : <span className="badge badge-green">Paid</span>}
                  </td>
                  <td data-label="Action">
                    <button type="button" className="btn btn-sm" onClick={() => onPrintBillId(b.id)}>
                      <Gem size={14} /> Print
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <dialog ref={dayEndDialog} aria-labelledby="de-title" style={{ maxInlineSize: 780, inlineSize: '95%' }}>
        <div className="dialog-header">
          <h1 id="de-title">Today&apos;s Summary (Day-End Check)</h1>
          <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
            <input type="date" value={dayEndDate} onChange={(e) => openDayEnd(e.target.value)} aria-label="Summary date" />
            <button type="button" className="btn btn-sm" onClick={() => window.print()}><Printer size={14} /> Print</button>
            <button type="button" className="btn btn-sm" onClick={() => dayEndDialog.current?.close()}><X size={16} /> Close</button>
          </div>
        </div>
        {dayEnd && (
          <div className="dialog-body printable-area" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="stats-grid">
              <div className="stat-card">
                <span className="stat-label">Cash in Drawer</span>
                <span className="stat-value" style={{ color: 'var(--emerald)' }}>{formatINR(dayEnd.closingCash)}</span>
                <span className="stat-meta">Open {formatINR(dayEnd.openingCash, 0)} · +In {formatINR(dayEnd.inCash, 0)} · -Out {formatINR(dayEnd.outCash, 0)}</span>
              </div>
              <div className="stat-card">
                <span className="stat-label">Bank / UPI / Card</span>
                <span className="stat-value">{formatINR(dayEnd.closingBank)}</span>
                <span className="stat-meta">UPI {formatINR(dayEnd.inUpi, 0)} · Card {formatINR(dayEnd.inCard, 0)} · Bank {formatINR(dayEnd.inBank, 0)}</span>
              </div>
              <div className="stat-card">
                <span className="stat-label">Tax Sales &amp; Weight</span>
                <span className="stat-value">{formatINR(dayEnd.taxSales.total, 0)}</span>
                <span className="stat-meta">{dayEnd.taxSales.count} bill(s) · Gold {dayEnd.soldGoldWt.toFixed(3)}g · Sil {dayEnd.soldSilverWt.toFixed(3)}g</span>
              </div>
              <div className="stat-card">
                <span className="stat-label">Purchases &amp; Old Metal</span>
                <span className="stat-value">{formatINR(dayEnd.purchases.total, 0)}</span>
                <span className="stat-meta">{dayEnd.purchases.count} receipt(s) · {dayEnd.purchases.fineWt.toFixed(3)}g fine</span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', fontSize: '0.84rem' }}>
              <span className="badge badge-indigo">Estimates: {dayEnd.estSales.count} ({formatINR(dayEnd.estSales.total, 0)})</span>
              <span className="badge badge-amber">Advance Bookings: {dayEnd.bookings.count} ({formatINR(dayEnd.bookings.total, 0)})</span>
              <span className="badge badge-red">New Udhaar Today: {formatINR(dayEnd.taxSales.due)}</span>
              {dayEnd.oldMetal?.map((m) => (
                <span key={m.metal_group} className="badge badge-gold">
                  Old {m.metal_group === 'SILVER' ? 'Silver' : 'Gold'}: {Number(m.wt).toFixed(3)}g ({formatINR(m.amt, 0)})
                </span>
              ))}
            </div>
            <div className="table-wrapper">
              <table className="erp-table">
                <thead>
                  <tr><th>Category</th><th>Mode</th><th>Note</th><th className="num">Amount</th></tr>
                </thead>
                <tbody>
                  {(!dayEnd.transactions || dayEnd.transactions.length === 0) ? (
                    <tr><td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No money entries on {formatDate(dayEnd.date)}.</td></tr>
                  ) : dayEnd.transactions.map((t) => (
                    <tr key={t.id}>
                      <td>{t.category}</td>
                      <td>{t.payment_mode}</td>
                      <td>{t.notes || t.reference_no || '—'}</td>
                      <td className="num" style={{ color: t.entry_type === 'INCOME' ? 'var(--emerald)' : 'var(--rose)', fontWeight: 600 }}>
                        {t.entry_type === 'INCOME' ? '+' : '-'}{formatINR(t.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
