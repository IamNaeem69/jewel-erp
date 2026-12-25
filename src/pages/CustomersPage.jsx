import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  IndianRupee,
  MessageCircle,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { api, formatDate, formatINR, todayLocalDate } from '../utils/format.js';
import InfoTip from '../components/InfoTip.jsx';

const OCCASION_PRESETS = [
  'Wedding',
  "Daughter's Wedding",
  "Son's Wedding",
  'Anniversary',
  'Birthday',
  'Engagement / Ring Ceremony',
  'Griha Pravesh / Housewarming',
  'Baby Shower / Naming Ceremony',
  'Dhanteras / Diwali',
  'Akshaya Tritiya',
  'Custom Jewellery Order Follow-up',
];

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  return Math.round((target - today) / 86400000);
}

function renderReminderBadge(dateStr, occasion) {
  if (!dateStr) return <span className="field-hint">—</span>;
  const diff = daysUntil(dateStr);
  let cls = 'badge-indigo';
  let statusTxt = formatDate(dateStr);
  if (diff !== null) {
    if (diff < 0) {
      cls = 'badge-red';
      statusTxt = `${Math.abs(diff)}d overdue`;
    } else if (diff === 0) {
      cls = 'badge-gold';
      statusTxt = 'Today!';
    } else if (diff === 1) {
      cls = 'badge-gold';
      statusTxt = 'Tomorrow';
    } else if (diff <= 30) {
      cls = 'badge-green';
      statusTxt = `In ${diff} days`;
    }
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span className={`badge ${cls}`}>{statusTxt}</span>
      <span style={{ fontSize: '0.78rem', fontWeight: 600 }}>{occasion || 'Upcoming Function'}</span>
      <span className="field-hint">{formatDate(dateStr)}</span>
    </div>
  );
}

function buildWarmTemplates(name, shop, occasion, udhaar = 0) {
  const occText = occasion ? ` your upcoming ${occasion}` : ' your upcoming celebration';
  const templates = [];
  if (occasion) {
    templates.push({
      label: `Warm Wish (${occasion})`,
      text: `Namaste ${name} ji! Warm wishes from all of us at ${shop} for${occText}. May this special occasion bring joy & prosperity to your family! If you need any custom jewellery, matching sets, or styling help, we are always just a message away.`,
    });
  }
  templates.push(
    {
      label: 'Function / Celebration Wish',
      text: `Namaste ${name} ji! Wishing you and your family a wonderful time on${occText}. We would love to welcome you at ${shop} whenever you're planning jewellery shopping. Warm regards!`,
    },
    {
      label: 'Birthday / Anniversary',
      text: `Namaste ${name} ji! Heartfelt wishes from ${shop} on your special day! May your year ahead shine brightly with happiness and good health.`,
    },
    {
      label: 'Festival / Dhanteras',
      text: `Namaste ${name} ji! Festive greetings from ${shop}! Explore our fresh 22K Hallmarked Gold & Silver collection for this auspicious season. Reply here for photos & today's rate!`,
    },
    {
      label: 'New Collection',
      text: `Namaste ${name} ji! Fresh 22K Hallmarked Gold & Silver designs have arrived at ${shop}. Visit us or reply here for photos & estimates!`,
    },
    {
      label: 'Thank You',
      text: `Namaste ${name} ji! Thank you for being a valued family member of ${shop}. We look forward to serving you again!`,
    }
  );
  if (Number(udhaar) > 0) {
    templates.push({
      label: 'Udhaar Reminder',
      text: `Namaste ${name} ji, gentle reminder from ${shop}: your pending balance is ${formatINR(udhaar)}. Please let us know when convenient. Thank you!`,
    });
  }
  return templates;
}

export default function CustomersPage({
  initialTab = 'CONTACTS',
  initialLedgerCustomerId,
  onLedgerConsumed,
  settings,
  onWhatsApp,
  notify,
}) {
  const [section, setSection] = useState(initialTab === 'LEDGER' ? 'LEDGER' : 'CONTACTS');
  const [contactTab, setContactTab] = useState('DATABASE');
  const [customers, setCustomers] = useState([]);
  const [allCustomers, setAllCustomers] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [query, setQuery] = useState('');
  const [contactFilter, setContactFilter] = useState('ALL');
  const [ledgerFilter, setLedgerFilter] = useState('ALL');
  const [remScope, setRemScope] = useState('PENDING');

  useEffect(() => {
    setSection(initialTab === 'LEDGER' ? 'LEDGER' : 'CONTACTS');
  }, [initialTab]);

  useEffect(() => {
    if (initialLedgerCustomerId) {
      setSection('LEDGER');
      openLedger({ id: initialLedgerCustomerId }).finally(() => {
        onLedgerConsumed?.();
      });
    }
  }, [initialLedgerCustomerId]);

  const custDialog = useRef(null);
  const payDialog = useRef(null);
  const ledgerDialog = useRef(null);
  const remDialog = useRef(null);
  const custRemDialog = useRef(null);

  const emptyCustForm = {
    id: null,
    name: '',
    phone: '',
    address: '',
    gstin: '',
    tags: '',
    udhaar_balance: '0',
    reminder_date: '',
    occasion_label: '',
    notes: '',
  };
  const [custForm, setCustForm] = useState(emptyCustForm);
  const [activeCust, setActiveCust] = useState(null);
  const [payForm, setPayForm] = useState({ amount: '', tx_type: 'UDHAAR_PAYMENT', payment_mode: 'UPI', notes: '' });
  const [ledgerData, setLedgerData] = useState(null);

  const emptyRemForm = {
    id: null,
    customer_id: '',
    reminder_date: todayLocalDate(),
    occasion: '',
    notes: '',
    status: 'PENDING',
  };
  const [remForm, setRemForm] = useState(emptyRemForm);
  const [custRemList, setCustRemList] = useState([]);

  const activeFilter = section === 'LEDGER' ? ledgerFilter : contactFilter;

  async function load() {
    const [filtered, all, rems] = await Promise.all([
      api(`/api/customers?q=${encodeURIComponent(query)}&filter=${encodeURIComponent(activeFilter)}`),
      api('/api/customers?filter=ALL'),
      api(`/api/customer-reminders?scope=${encodeURIComponent(remScope)}`),
    ]);
    setCustomers(filtered);
    setAllCustomers(all);
    setReminders(rems);
  }

  useEffect(() => {
    load();
  }, [query, activeFilter, remScope]);

  function openAddCustomer() {
    setCustForm(emptyCustForm);
    custDialog.current?.showModal();
  }

  function openEditCustomer(c) {
    setCustForm({
      id: c.id,
      name: c.name || '',
      phone: c.phone || '',
      address: c.address || '',
      gstin: c.gstin || '',
      tags: c.tags || '',
      udhaar_balance: String(c.udhaar_balance || 0),
      reminder_date: c.reminder_date || '',
      occasion_label: c.occasion_label || '',
      notes: c.notes || '',
    });
    custDialog.current?.showModal();
  }

  async function handleSaveCustomer(e) {
    e.preventDefault();
    if (custForm.id) {
      await api(`/api/customers/${custForm.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: custForm.name,
          phone: custForm.phone,
          address: custForm.address,
          gstin: custForm.gstin,
          tags: custForm.tags,
          notes: custForm.notes,
        }),
      });
      notify('Customer details & notes updated.');
    } else {
      await api('/api/customers', {
        method: 'POST',
        body: JSON.stringify({
          ...custForm,
          udhaar_balance: Number(custForm.udhaar_balance || 0),
        }),
      });
      notify('Customer saved to database.');
    }
    setCustForm(emptyCustForm);
    custDialog.current?.close();
    load();
  }

  async function handleDeleteCustomer(c) {
    if (!window.confirm(`Delete customer "${c.name}"?`)) return;
    try {
      await api(`/api/customers/${c.id}`, { method: 'DELETE' });
      notify(`Deleted customer "${c.name}".`);
      load();
    } catch (err) {
      notify(err.message || 'Cannot delete this customer.');
    }
  }

  function openPayment(c) {
    setActiveCust(c);
    setPayForm({
      amount: c.udhaar_balance > 0 ? String(c.udhaar_balance) : '',
      tx_type: 'UDHAAR_PAYMENT',
      payment_mode: 'UPI',
      notes: '',
    });
    payDialog.current?.showModal();
  }

  async function handlePayment(e) {
    e.preventDefault();
    await api(`/api/customers/${activeCust.id}/payment`, {
      method: 'POST',
      body: JSON.stringify({ ...payForm, amount: Number(payForm.amount) }),
    });
    payDialog.current?.close();
    notify('Payment recorded in ledger & cashbook.');
    load();
  }

  async function openLedger(c) {
    const data = await api(`/api/customers/${c.id}/ledger`);
    setLedgerData(data);
    ledgerDialog.current?.showModal();
  }

  async function openCustomerReminders(c) {
    setActiveCust(c);
    const list = await api(`/api/customer-reminders?scope=ALL&customer_id=${c.id}`);
    setCustRemList(list);
    setRemForm({
      ...emptyRemForm,
      customer_id: String(c.id),
    });
    custRemDialog.current?.showModal();
  }

  function openAddReminderTab() {
    setRemForm({
      ...emptyRemForm,
      customer_id: allCustomers[0] ? String(allCustomers[0].id) : '',
    });
    remDialog.current?.showModal();
  }

  function openEditReminder(r) {
    setRemForm({
      id: r.id,
      customer_id: String(r.customer_id),
      reminder_date: r.reminder_date || '',
      occasion: r.occasion || '',
      notes: r.notes || '',
      status: r.status || 'PENDING',
    });
    remDialog.current?.showModal();
  }

  async function handleSaveReminder(e, inCustomerModal = false) {
    e.preventDefault();
    if (!remForm.customer_id || !remForm.reminder_date) {
      notify('Select a customer and reminder date.');
      return;
    }
    if (remForm.id) {
      await api(`/api/customer-reminders/${remForm.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          reminder_date: remForm.reminder_date,
          occasion: remForm.occasion || 'Upcoming Function',
          notes: remForm.notes,
          status: remForm.status,
        }),
      });
      notify('Reminder updated.');
    } else {
      await api(`/api/customers/${remForm.customer_id}/reminders`, {
        method: 'POST',
        body: JSON.stringify({
          reminder_date: remForm.reminder_date,
          occasion: remForm.occasion || 'Upcoming Function',
          notes: remForm.notes,
        }),
      });
      notify('Function reminder added!');
    }
    if (inCustomerModal && activeCust) {
      const list = await api(`/api/customer-reminders?scope=ALL&customer_id=${activeCust.id}`);
      setCustRemList(list);
      setRemForm({ ...emptyRemForm, customer_id: String(activeCust.id) });
    } else {
      remDialog.current?.close();
    }
    load();
  }

  async function toggleReminderStatus(r, inCustomerModal = false) {
    const nextStatus = r.status === 'DONE' ? 'PENDING' : 'DONE';
    await api(`/api/customer-reminders/${r.id}`, {
      method: 'PUT',
      body: JSON.stringify({ status: nextStatus }),
    });
    notify(nextStatus === 'DONE' ? 'Marked reminder as completed!' : 'Reminder reopened.');
    if (inCustomerModal && activeCust) {
      const list = await api(`/api/customer-reminders?scope=ALL&customer_id=${activeCust.id}`);
      setCustRemList(list);
    }
    load();
  }

  async function deleteReminder(r, inCustomerModal = false) {
    if (!window.confirm(`Delete reminder "${r.occasion}" on ${formatDate(r.reminder_date)}?`)) return;
    await api(`/api/customer-reminders/${r.id}`, { method: 'DELETE' });
    notify('Reminder deleted.');
    if (inCustomerModal && activeCust) {
      const list = await api(`/api/customer-reminders?scope=ALL&customer_id=${activeCust.id}`);
      setCustRemList(list);
    }
    load();
  }

  function openCustomerWhatsApp(c, explicitOccasion = '') {
    const shop = settings?.shopName || 'our showroom';
    const occ = explicitOccasion || c.next_reminder_occasion || c.occasion_label || '';
    const templates = buildWarmTemplates(c.name, shop, occ, c.udhaar_balance);
    onWhatsApp({
      name: c.name,
      phone: c.phone || '',
      message: templates[0].text,
      templates,
    });
  }

  async function copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      notify(successMsg);
    } catch {
      notify('Could not copy automatically — please allow clipboard access or use Export CSV.');
    }
  }

  function copySingleCustomer(c) {
    const line = [c.name, c.phone || '', c.address || ''].filter(Boolean).join(' | ');
    copyText(line, `Copied contact for ${c.name}!`);
  }

  function copyFilteredContacts() {
    if (customers.length === 0) {
      notify('No customers to copy.');
      return;
    }
    const header = 'Name | Phone | Address';
    const rows = customers.map((c) => `${c.name} | ${c.phone || ''} | ${c.address || ''}`);
    copyText([header, ...rows].join('\n'), `Copied ${customers.length} customer contact(s) (Name | Phone | Address)!`);
  }

  function exportCsv() {
    const url = `/api/customers/export?q=${encodeURIComponent(query)}&filter=${encodeURIComponent(contactFilter)}`;
    const link = document.createElement('a');
    link.href = url;
    link.download = `jewelflow-customers-${todayLocalDate()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    notify('Downloading WhatsApp Business API / Excel ready CSV!');
  }

  function openUdhaarWhatsApp(c) {
    const shop = settings?.shopName || 'our showroom';
    const msg = `Namaste ${c.name} ji, gentle reminder from ${shop}: your pending balance is ${formatINR(c.udhaar_balance)}. Please let us know when convenient. Thank you!`;
    onWhatsApp({
      name: c.name,
      phone: c.phone || '',
      message: msg,
      templates: [{ label: 'Udhaar Reminder', text: msg }],
    });
  }

  const totalUdhaar = allCustomers.reduce((sum, c) => sum + Number(c.udhaar_balance || 0), 0);
  const totalAdvance = allCustomers.reduce((sum, c) => sum + Number(c.advance_balance || 0), 0);
  const dueCount = allCustomers.filter((c) => Number(c.udhaar_balance || 0) > 0).length;
  const withPhoneCount = allCustomers.filter((c) => (c.phone || '').trim()).length;
  const upcoming30Count = allCustomers.filter((c) => {
    const d = daysUntil(c.next_reminder_date || c.reminder_date);
    return d !== null && d >= 0 && d <= 30;
  }).length;
  const pendingRemCount = allCustomers.reduce((s, c) => s + Number(c.reminder_count || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      {section === 'CONTACTS' ? (
        <>
          <div className="page-header">
            <div>
              <h1>
                Customer Contact Details
                <InfoTip text="Your clean customer CRM & WhatsApp outreach list. Every bill, estimate, booking, repair, or scheme auto-saves customers here (no duplicates). Copy or export API-ready CSV anytime." />
              </h1>
              <p className="page-subtitle">
                <strong>{allCustomers.length}</strong> contacts · <strong>{withPhoneCount}</strong> with phone (WhatsApp ready) ·{' '}
                <strong style={{ color: 'var(--emerald)' }}>{upcoming30Count}</strong> upcoming functions (30d)
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-sm" onClick={copyFilteredContacts} title="Copy Name | Phone | Address of all listed customers">
                <Copy size={15} /> Copy Contacts
              </button>
              <button type="button" className="btn btn-sm" onClick={exportCsv} title="Download CSV with E.164 phone format for WhatsApp Business API / Excel">
                <Download size={15} /> Export CSV (API Ready)
              </button>
              <button type="button" className="btn btn-primary" onClick={openAddCustomer}>
                <Plus size={16} /> Add Customer
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
            <div className="tabs" role="tablist" aria-label="Contact details views">
              <button type="button" role="tab" className="tab-btn" aria-selected={contactTab === 'DATABASE'} onClick={() => setContactTab('DATABASE')}>
                Contact List ({customers.length})
              </button>
              <button type="button" role="tab" className="tab-btn" aria-selected={contactTab === 'REMINDERS'} onClick={() => setContactTab('REMINDERS')}>
                <Bell size={14} style={{ verticalAlign: '-2px', marginInlineEnd: 4 }} />
                Functions & Reminders ({pendingRemCount})
              </button>
            </div>

            {contactTab === 'REMINDERS' && (
              <button type="button" className="btn btn-sm btn-primary" onClick={openAddReminderTab} disabled={allCustomers.length === 0}>
                <CalendarPlus size={15} /> Add Function Reminder
              </button>
            )}
          </div>

          {contactTab === 'DATABASE' ? (
            <section className="card">
              <search>
                <div className="search-bar">
                  <div style={{ position: 'relative', flex: '1 1 280px' }}>
                    <Search size={16} style={{ position: 'absolute', insetInlineStart: 12, insetBlockStart: 12, color: 'var(--text-muted)' }} />
                    <input
                      type="search"
                      placeholder="Search name, phone, address, tag, occasion, or notes..."
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      style={{ inlineSize: '100%', paddingInlineStart: 36 }}
                    />
                  </div>
                  <select value={contactFilter} onChange={(e) => setContactFilter(e.target.value)}>
                    <option value="ALL">All Contacts</option>
                    <option value="UPCOMING">Upcoming Functions (Next 30 Days)</option>
                    <option value="OVERDUE">Overdue Reminders</option>
                    <option value="HAS_PHONE">Has Phone (WhatsApp / API Ready)</option>
                  </select>
                </div>
              </search>

              <div tabIndex={0} role="region" aria-label="Customer contacts table" className="table-wrapper" style={{ marginTop: '0.9rem' }}>
                <table className="erp-table responsive-stack">
                  <thead>
                    <tr>
                      <th>Name & Notes</th>
                      <th>Phone</th>
                      <th>Address</th>
                      <th>Next Function</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customers.length === 0 ? (
                      <tr><td colSpan={5}>No customers match this search/filter.</td></tr>
                    ) : customers.map((c) => {
                      const tagList = (c.tags || '').split(',').map((t) => t.trim()).filter(Boolean);
                      return (
                        <tr key={c.id}>
                          <th>
                            <div>{c.name}</div>
                            {tagList.length > 0 && (
                              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 3 }}>
                                {tagList.map((t) => (
                                  <span key={t} className="badge badge-gold" style={{ fontSize: '0.7rem', fontWeight: 600 }}>{t}</span>
                                ))}
                              </div>
                            )}
                            {c.notes && (
                              <div className="field-hint" style={{ maxInlineSize: 260, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={c.notes}>
                                {c.notes}
                              </div>
                            )}
                          </th>
                          <td data-label="Phone">
                            {c.phone ? (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                <span>{c.phone}</span>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ padding: '2px 5px' }}
                                  title="Copy Name | Phone | Address"
                                  aria-label={`Copy contact for ${c.name}`}
                                  onClick={() => copySingleCustomer(c)}
                                >
                                  <Copy size={12} />
                                </button>
                              </div>
                            ) : (
                              <span className="field-hint">—</span>
                            )}
                          </td>
                          <td data-label="Address" style={{ maxInlineSize: 220 }}>{c.address || '—'}</td>
                          <td data-label="Next Function">
                            {renderReminderBadge(c.next_reminder_date || c.reminder_date, c.next_reminder_occasion || c.occasion_label)}
                          </td>
                          <td data-label="Actions">
                            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                              <button type="button" className="btn btn-sm btn-emerald" onClick={() => openCustomerWhatsApp(c)}>
                                <MessageCircle size={13} /> Warm Msg
                              </button>
                              <button type="button" className="btn btn-sm" onClick={() => openCustomerReminders(c)}>
                                <Bell size={13} /> Reminders{Number(c.reminder_count) > 0 ? ` (${c.reminder_count})` : ''}
                              </button>
                              <button type="button" className="btn btn-sm" onClick={() => openEditCustomer(c)}>
                                <Edit3 size={13} /> Edit
                              </button>
                              {Number(c.invoice_count) === 0 && (
                                <button type="button" className="btn btn-sm btn-danger" onClick={() => handleDeleteCustomer(c)} title="Delete customer">
                                  <Trash2 size={13} />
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
          ) : (
            <section className="card">
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.9rem' }}>
                {[
                  ['PENDING', 'All Pending'],
                  ['UPCOMING', 'Today & Upcoming'],
                  ['OVERDUE', 'Overdue'],
                  ['DONE', 'Completed'],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`btn btn-sm ${remScope === key ? 'btn-primary' : ''}`}
                    onClick={() => setRemScope(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div tabIndex={0} role="region" aria-label="Upcoming function reminders" className="table-wrapper">
                <table className="erp-table responsive-stack">
                  <thead>
                    <tr>
                      <th>Date & Status</th>
                      <th>Customer</th>
                      <th>Occasion / Function</th>
                      <th>Notes</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reminders.length === 0 ? (
                      <tr><td colSpan={5}>No reminders in this view. Click &ldquo;Add Function Reminder&rdquo; to schedule one!</td></tr>
                    ) : reminders.map((r) => (
                      <tr key={r.id}>
                        <td>
                          {r.status === 'DONE'
                            ? <span className="badge badge-green">Done · {formatDate(r.reminder_date)}</span>
                            : renderReminderBadge(r.reminder_date, '')}
                        </td>
                        <td data-label="Customer">
                          <strong>{r.customer_name}</strong>
                          {r.customer_phone && <div className="field-hint">{r.customer_phone}</div>}
                        </td>
                        <td data-label="Occasion"><strong>{r.occasion}</strong></td>
                        <td data-label="Notes">{r.notes || '—'}</td>
                        <td data-label="Actions">
                          <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-emerald"
                              onClick={() => openCustomerWhatsApp({ name: r.customer_name, phone: r.customer_phone, udhaar_balance: 0 }, r.occasion)}
                            >
                              <MessageCircle size={13} /> Send Wish
                            </button>
                            <button type="button" className="btn btn-sm" onClick={() => toggleReminderStatus(r)}>
                              {r.status === 'DONE' ? <><RotateCcw size={13} /> Reopen</> : <><CheckCircle2 size={13} /> Done</>}
                            </button>
                            <button type="button" className="btn btn-sm" onClick={() => openEditReminder(r)}>
                              <Edit3 size={13} /> Edit
                            </button>
                            <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteReminder(r)}>
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      ) : (
        <>
          <div className="page-header">
            <div>
              <h1>
                Customer Udhaar & Ledger
                <InfoTip text="Pure money-tracking view: see every customer’s pending Udhaar due, Advance held, receive payments, inspect ledger history, and send Udhaar reminders." />
              </h1>
              <p className="page-subtitle">
                Pending Udhaar: <strong style={{ color: 'var(--rose)' }}>{formatINR(totalUdhaar)}</strong> ({dueCount} account{dueCount === 1 ? '' : 's'}) ·{' '}
                Advance Held: <strong style={{ color: 'var(--emerald)' }}>{formatINR(totalAdvance)}</strong>
              </p>
            </div>
            <button type="button" className="btn btn-primary" onClick={openAddCustomer}>
              <Plus size={16} /> Add Account
            </button>
          </div>

          <section className="card">
            <search>
              <div className="search-bar">
                <div style={{ position: 'relative', flex: '1 1 280px' }}>
                  <Search size={16} style={{ position: 'absolute', insetInlineStart: 12, insetBlockStart: 12, color: 'var(--text-muted)' }} />
                  <input
                    type="search"
                    placeholder="Search customer name or phone..."
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    style={{ inlineSize: '100%', paddingInlineStart: 36 }}
                  />
                </div>
                <select value={ledgerFilter} onChange={(e) => setLedgerFilter(e.target.value)}>
                  <option value="ALL">All Accounts</option>
                  <option value="UDHAAR">Has Pending Udhaar</option>
                </select>
              </div>
            </search>

            <div tabIndex={0} role="region" aria-label="Customer ledger accounts" className="table-wrapper" style={{ marginTop: '0.9rem' }}>
              <table className="erp-table responsive-stack">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th className="num">Total Billed</th>
                    <th className="num">Udhaar (Due)</th>
                    <th className="num">Advance Held</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.length === 0 ? (
                    <tr><td colSpan={5}>No customer accounts match this search/filter.</td></tr>
                  ) : customers.map((c) => (
                    <tr key={c.id}>
                      <th>
                        <div>{c.name}</div>
                        {c.phone && <div className="field-hint">{c.phone}</div>}
                      </th>
                      <td data-label="Total Billed" className="num">
                        {Number(c.total_spent) > 0 ? (
                          <div>
                            <strong>{formatINR(c.total_spent, 0)}</strong>
                            <div className="field-hint">{c.invoice_count} bill{Number(c.invoice_count) === 1 ? '' : 's'}</div>
                          </div>
                        ) : (
                          <span className="field-hint">₹0</span>
                        )}
                      </td>
                      <td data-label="Udhaar (Due)" className="num">
                        {c.udhaar_balance > 0 ? <span className="badge badge-red">{formatINR(c.udhaar_balance)}</span> : '₹0.00'}
                      </td>
                      <td data-label="Advance Held" className="num">
                        {c.advance_balance > 0 ? <span className="badge badge-green">{formatINR(c.advance_balance)}</span> : '₹0.00'}
                      </td>
                      <td data-label="Actions">
                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                          <button type="button" className="btn btn-sm btn-emerald" onClick={() => openPayment(c)}>
                            <IndianRupee size={14} /> Receive Pay
                          </button>
                          <button type="button" className="btn btn-sm" onClick={() => openLedger(c)}>
                            <BookOpen size={14} /> Ledger
                          </button>
                          {c.udhaar_balance > 0 && (
                            <button type="button" className="btn btn-sm" onClick={() => openUdhaarWhatsApp(c)}>
                              <MessageCircle size={14} style={{ color: '#15803d' }} /> Remind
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
        </>
      )}

      {/* Add / Edit Customer Dialog */}
      <dialog ref={custDialog} aria-labelledby="add-cust-title">
        <div className="dialog-header">
          <h1 id="add-cust-title">{custForm.id ? `Edit Customer — ${custForm.name}` : 'Add Customer'}</h1>
          <button type="button" className="btn btn-sm" onClick={() => custDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={handleSaveCustomer}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="nc-name">Full Name *</label>
                <input id="nc-name" required value={custForm.name} onChange={(e) => setCustForm({ ...custForm, name: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="nc-phone">Phone / WhatsApp Number</label>
                <input id="nc-phone" placeholder="10-digit mobile number" value={custForm.phone} onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="nc-addr">Address</label>
                <input id="nc-addr" value={custForm.address} onChange={(e) => setCustForm({ ...custForm, address: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="nc-gstin">GSTIN (Optional)</label>
                <input id="nc-gstin" value={custForm.gstin} onChange={(e) => setCustForm({ ...custForm, gstin: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="nc-tags">Tags / Segments (comma-separated)</label>
                <input id="nc-tags" placeholder="e.g. VIP, Bridal, Gold Buyer" value={custForm.tags} onChange={(e) => setCustForm({ ...custForm, tags: e.target.value })} />
              </div>
              {!custForm.id && (
                <div className="field">
                  <label htmlFor="nc-udhaar">Opening Udhaar Balance (₹)</label>
                  <input id="nc-udhaar" type="number" step="1" value={custForm.udhaar_balance} onChange={(e) => setCustForm({ ...custForm, udhaar_balance: e.target.value })} />
                </div>
              )}
              {!custForm.id && (
                <>
                  <div className="field">
                    <label htmlFor="nc-remdate">First Function Reminder Date</label>
                    <input id="nc-remdate" type="date" value={custForm.reminder_date} onChange={(e) => setCustForm({ ...custForm, reminder_date: e.target.value })} />
                  </div>
                  <div className="field">
                    <label htmlFor="nc-occ">Occasion / Function</label>
                    <input id="nc-occ" list="occasion-list" placeholder="e.g. Daughter's Wedding" value={custForm.occasion_label} onChange={(e) => setCustForm({ ...custForm, occasion_label: e.target.value })} />
                  </div>
                </>
              )}
            </div>
            <div className="field" style={{ marginTop: '0.75rem' }}>
              <label htmlFor="nc-notes">Customer Notes / Preferences</label>
              <textarea
                id="nc-notes"
                rows={3}
                placeholder="e.g. Prefers antique 22K bangles, ring size 14, likes light-weight necklaces..."
                value={custForm.notes}
                onChange={(e) => setCustForm({ ...custForm, notes: e.target.value })}
              />
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => custDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">{custForm.id ? 'Update Customer' : 'Save Customer'}</button>
          </div>
        </form>
      </dialog>

      {/* Customer-specific Reminders Manager Dialog */}
      <dialog ref={custRemDialog} className="dialog-wide" style={{ maxInlineSize: 'min(760px, 95dvw)' }} aria-labelledby="crem-title">
        <div className="dialog-header">
          <div>
            <h1 id="crem-title">Notes & Function Reminders — {activeCust?.name}</h1>
            {activeCust?.phone && <div className="field-hint">Phone: {activeCust.phone}</div>}
          </div>
          <button type="button" className="btn btn-sm" onClick={() => custRemDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div className="table-wrapper">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Occasion</th>
                  <th>Note</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {custRemList.length === 0 ? (
                  <tr><td colSpan={5}>No reminders scheduled for this customer yet.</td></tr>
                ) : custRemList.map((r) => (
                  <tr key={r.id}>
                    <td>{formatDate(r.reminder_date)}</td>
                    <td><strong>{r.occasion}</strong></td>
                    <td>{r.notes || '—'}</td>
                    <td>{r.status === 'DONE' ? <span className="badge badge-green">Done</span> : <span className="badge badge-gold">Pending</span>}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-emerald"
                          onClick={() => openCustomerWhatsApp(activeCust, r.occasion)}
                        >
                          <MessageCircle size={13} /> Wish
                        </button>
                        <button type="button" className="btn btn-sm" onClick={() => toggleReminderStatus(r, true)}>
                          {r.status === 'DONE' ? <RotateCcw size={13} /> : <CheckCircle2 size={13} />}
                        </button>
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteReminder(r, true)}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <form
            onSubmit={(e) => handleSaveReminder(e, true)}
            style={{
              background: 'var(--gold-soft)',
              border: '1px solid #ecd49a',
              borderRadius: 'var(--radius-sm)',
              padding: '0.8rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem',
            }}
          >
            <strong style={{ fontSize: '0.9rem', color: '#5d4004' }}>Add Upcoming Function / Reminder</strong>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="cr-date">Function / Reminder Date *</label>
                <input id="cr-date" type="date" required value={remForm.reminder_date} onChange={(e) => setRemForm({ ...remForm, reminder_date: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="cr-occ">Occasion / Function *</label>
                <input id="cr-occ" list="occasion-list" required placeholder="e.g. Daughter's Wedding" value={remForm.occasion} onChange={(e) => setRemForm({ ...remForm, occasion: e.target.value })} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="cr-note">Note / Gift or Jewellery Idea</label>
              <input id="cr-note" placeholder="e.g. Call 1 week before for bridal set preview" value={remForm.notes} onChange={(e) => setRemForm({ ...remForm, notes: e.target.value })} />
            </div>
            <div>
              <button type="submit" className="btn btn-primary btn-sm">
                <CalendarPlus size={14} /> Save Reminder
              </button>
            </div>
          </form>
        </div>
      </dialog>

      {/* Global Add/Edit Reminder Dialog */}
      <dialog ref={remDialog} aria-labelledby="rem-dlg-title">
        <div className="dialog-header">
          <h1 id="rem-dlg-title">{remForm.id ? 'Edit Function Reminder' : 'Add Function Reminder'}</h1>
          <button type="button" className="btn btn-sm" onClick={() => remDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={(e) => handleSaveReminder(e, false)}>
          <div className="dialog-body">
            <div className="form-grid">
              {!remForm.id && (
                <div className="field">
                  <label htmlFor="gr-cust">Customer *</label>
                  <select id="gr-cust" required value={remForm.customer_id} onChange={(e) => setRemForm({ ...remForm, customer_id: e.target.value })}>
                    <option value="">Select customer...</option>
                    {allCustomers.map((c) => (
                      <option key={c.id} value={c.id}>{c.name} {c.phone ? `(${c.phone})` : ''}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="field">
                <label htmlFor="gr-date">Date *</label>
                <input id="gr-date" type="date" required value={remForm.reminder_date} onChange={(e) => setRemForm({ ...remForm, reminder_date: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="gr-occ">Occasion / Function *</label>
                <input id="gr-occ" list="occasion-list" required placeholder="e.g. Anniversary" value={remForm.occasion} onChange={(e) => setRemForm({ ...remForm, occasion: e.target.value })} />
              </div>
              {remForm.id && (
                <div className="field">
                  <label htmlFor="gr-status">Status</label>
                  <select id="gr-status" value={remForm.status} onChange={(e) => setRemForm({ ...remForm, status: e.target.value })}>
                    <option value="PENDING">Pending</option>
                    <option value="DONE">Done</option>
                  </select>
                </div>
              )}
            </div>
            <div className="field" style={{ marginTop: '0.65rem' }}>
              <label htmlFor="gr-notes">Note</label>
              <textarea id="gr-notes" rows={2} value={remForm.notes} onChange={(e) => setRemForm({ ...remForm, notes: e.target.value })} />
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => remDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">{remForm.id ? 'Update Reminder' : 'Save Reminder'}</button>
          </div>
        </form>
      </dialog>

      <datalist id="occasion-list">
        {OCCASION_PRESETS.map((o) => <option key={o} value={o} />)}
      </datalist>

      {/* Receive Payment Dialog */}
      <dialog ref={payDialog} aria-labelledby="pay-cust-title">
        <div className="dialog-header">
          <h1 id="pay-cust-title">Record Payment — {activeCust?.name}</h1>
          <button type="button" className="btn btn-sm" onClick={() => payDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={handlePayment}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="cp-type">Payment Type</label>
                <select id="cp-type" value={payForm.tx_type} onChange={(e) => setPayForm({ ...payForm, tx_type: e.target.value })}>
                  <option value="UDHAAR_PAYMENT">Udhaar / Balance Recovery</option>
                  <option value="ADVANCE_DEPOSIT">Customer Advance Deposit</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="cp-amt">Amount (₹) *</label>
                <input id="cp-amt" type="number" step="1" required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="cp-mode">Payment Mode</label>
                <select id="cp-mode" value={payForm.payment_mode} onChange={(e) => setPayForm({ ...payForm, payment_mode: e.target.value })}>
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                  <option value="CARD">Card</option>
                  <option value="BANK">Bank Transfer</option>
                  <option value="RTGS">RTGS / NEFT</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="cp-notes">Notes</label>
                <input id="cp-notes" value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => payDialog.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Payment</button>
          </div>
        </form>
      </dialog>

      {/* Customer Ledger Dialog */}
      <dialog ref={ledgerDialog} className="dialog-wide" aria-labelledby="ledger-title">
        <div className="dialog-header">
          <h1 id="ledger-title">Customer Ledger — {ledgerData?.customer?.name}</h1>
          <button type="button" className="btn btn-sm" onClick={() => ledgerDialog.current?.close()}><X size={16} /> Close</button>
        </div>
        <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {ledgerData && (
            <>
              <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                <span className="badge badge-red">Pending Udhaar: {formatINR(ledgerData.customer.udhaar_balance)}</span>
                <span className="badge badge-green">Advance Held: {formatINR(ledgerData.customer.advance_balance)}</span>
                {ledgerData.customer.notes && <span className="badge badge-indigo">Note: {ledgerData.customer.notes}</span>}
              </div>
              <div tabIndex={0} role="region" aria-label="Ledger transactions" className="table-wrapper">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type</th>
                      <th>Mode / Ref</th>
                      <th className="num">Amount</th>
                      <th>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledgerData.transactions.length === 0 ? (
                      <tr><td colSpan={5}>No ledger transactions yet.</td></tr>
                    ) : ledgerData.transactions.map((t) => (
                      <tr key={t.id}>
                        <td>{formatDate(t.tx_date)}</td>
                        <td>{t.tx_type}</td>
                        <td>{t.payment_mode} {t.reference_no ? `(${t.reference_no})` : ''}</td>
                        <td className="num"><strong>{formatINR(t.amount)}</strong></td>
                        <td>{t.notes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {ledgerData.invoices?.length > 0 && (
                <div>
                  <h3 style={{ margin: '0.25rem 0 0.4rem', fontSize: '0.92rem' }}>Bills &amp; Bookings ({ledgerData.invoices.length})</h3>
                  <div className="table-wrapper">
                    <table className="erp-table">
                      <thead>
                        <tr>
                          <th>Bill No</th>
                          <th>Type</th>
                          <th>Date</th>
                          <th className="num">Total</th>
                          <th className="num">Paid</th>
                          <th className="num">Balance Due</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ledgerData.invoices.map((inv) => (
                          <tr key={inv.id}>
                            <th>{inv.bill_no}</th>
                            <td>{inv.bill_type === 'ADVANCE_BOOKING' ? 'Booking' : inv.bill_type === 'ESTIMATE' ? 'Estimate' : 'Tax Invoice'}</td>
                            <td>{formatDate(inv.bill_date)}</td>
                            <td className="num">{formatINR(inv.grand_total)}</td>
                            <td className="num">{formatINR(inv.total_paid)}</td>
                            <td className="num" style={{ color: Number(inv.balance_due) > 0 ? 'var(--rose)' : 'inherit' }}>{formatINR(inv.balance_due)}</td>
                            <td><span className={`badge ${inv.status === 'VOIDED' ? 'badge-silver' : inv.status === 'PAID' ? 'badge-green' : 'badge-amber'}`}>{inv.status}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </dialog>
    </div>
  );
}
