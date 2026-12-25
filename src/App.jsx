import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Coins,
  Flame,
  FolderSync,
  Gem,
  LayoutDashboard,
  Landmark,
  Lock,
  LogOut,
  Menu,
  MessageCircle,
  Package,
  PackagePlus,
  Receipt,
  Settings,
  ShoppingCart,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { api, formatINR, setOwnerToken } from './utils/format.js';
import PrintBillModal from './components/PrintBillModal.jsx';
import WhatsAppModal from './components/WhatsAppModal.jsx';
import CompanySelectScreen from './components/CompanySelectScreen.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import BillingPage from './pages/BillingPage.jsx';
import ActiveOrdersPage from './pages/ActiveOrdersPage.jsx';
import InventoryPage from './pages/InventoryPage.jsx';
import PurchasesPage from './pages/PurchasesPage.jsx';
import RepairsPage from './pages/RepairsPage.jsx';
import CustomersPage from './pages/CustomersPage.jsx';
import ActiveUdhaarPage from './pages/ActiveUdhaarPage.jsx';
import SchemesPage from './pages/SchemesPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import AccountsPage from './pages/AccountsPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import OldGoldPage from './pages/OldGoldPage.jsx';
import ReturnsPage from './pages/ReturnsPage.jsx';
import StockTakePage from './pages/StockTakePage.jsx';
import GuidePage from './pages/GuidePage.jsx';

const NAV_GROUPS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, page: 'dashboard' },
  {
    id: 'retail',
    label: 'Retail / POS',
    icon: ShoppingCart,
    children: [
      { id: 'pos-new', label: 'New Bill / Estimate', page: 'billing', sub: 'NEW' },
      { id: 'pos-active-orders', label: 'Active Orders', page: 'active-orders' },
      { id: 'pos-history', label: 'Saved Bills & Slips', page: 'billing', sub: 'HISTORY' },
      { id: 'pos-returns', label: 'Returns & Credit Notes', page: 'returns' },
      { id: 'pos-repairs', label: 'Repairs & Karigar', page: 'repairs' },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventory',
    icon: Package,
    children: [
      { id: 'inv-cards', label: 'Folder Explorer', page: 'inventory', sub: 'CARDS' },
      { id: 'inv-list', label: 'All Stock List', page: 'inventory', sub: 'LIST' },
      { id: 'inv-audit', label: 'Stock Take & Dead Stock', page: 'stock-take' },
    ],
  },
  {
    id: 'purchases-group',
    label: 'Purchase Bills',
    icon: PackagePlus,
    children: [
      { id: 'pur-receipts', label: 'Receipts & Wastage', page: 'purchases', sub: 'RECEIPTS' },
      { id: 'pur-bills', label: 'Saved Purchase Bills', page: 'purchases', sub: 'BILLS' },
    ],
  },
  { id: 'old-gold', label: 'Old Gold & Melting', icon: Flame, page: 'old-gold' },
  { id: 'accounts', label: 'Cash, Bank & Metal', icon: Landmark, page: 'accounts' },
  {
    id: 'crm',
    label: 'Customers & Schemes',
    icon: Users,
    children: [
      { id: 'crm-contacts', label: 'Contact Details & CRM', page: 'customers', sub: 'CONTACTS' },
      { id: 'crm-active-udhaar', label: 'Active Udhaar', page: 'active-udhaar' },
      { id: 'crm-ledger', label: 'Udhaar & Ledger', page: 'customers', sub: 'LEDGER' },
      { id: 'crm-schemes', label: 'Gold Schemes / Kitty', page: 'schemes' },
    ],
  },
  {
    id: 'reports',
    label: 'P&L & Reports',
    icon: BarChart3,
    children: [
      { id: 'rep-pnl', label: 'Profit & Loss (P&L)', page: 'reports', sub: 'PNL' },
      { id: 'rep-hist', label: 'Gold / Silver Price History', page: 'reports', sub: 'HISTORY' },
      { id: 'rep-gst', label: 'GST, Wastage & Cashbook', page: 'reports', sub: 'GST_CASH' },
    ],
  },
  { id: 'settings', label: 'Backup & Settings', icon: Settings, page: 'settings' },
  { id: 'guide', label: 'How to Use Guide', icon: BookOpen, page: 'guide' },
];

export default function App() {
  const [page, setPage] = useState('dashboard');
  const [subTab, setSubTab] = useState('');
  const [activeNavId, setActiveNavId] = useState('dashboard');
  const [expandedGroups, setExpandedGroups] = useState(() => new Set(['retail', 'inventory', 'purchases-group', 'crm', 'reports']));
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const showFullSidebar = mobileNavOpen || !sidebarCollapsed;

  const [rates, setRates] = useState([]);
  const [settings, setSettings] = useState({});
  const [rateDraft, setRateDraft] = useState([]);
  const [printBill, setPrintBill] = useState(null);
  const [waTarget, setWaTarget] = useState(null);
  const [transferBookingId, setTransferBookingId] = useState(null);
  const [openLedgerCustomerId, setOpenLedgerCustomerId] = useState(null);
  const [toast, setToast] = useState('');
  const [auth, setAuth] = useState({ hasPin: false, isOwner: true, role: 'OWNER' });
  const [pinInput, setPinInput] = useState('');
  const [companies, setCompanies] = useState([]);
  const [activeCompanyId, setActiveCompanyId] = useState('default');
  const [companyEntered, setCompanyEntered] = useState(() => Boolean(sessionStorage.getItem('jf_company_entered')));
  const [bootLoaded, setBootLoaded] = useState(false);

  const rateDialogRef = useRef(null);
  const pinDialogRef = useRef(null);
  const menuRef = useRef(null);

  function notify(msg) {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 3500);
  }

  async function loadCore() {
    const [r, s, a] = await Promise.all([api('/api/rates'), api('/api/settings'), api('/api/auth/status')]);
    setRates(r);
    setSettings(s);
    setAuth(a);
    setRateDraft(r.map((x) => ({ ...x })));
  }

  async function toggleRoleLock() {
    if (!auth.hasPin) {
      navigateTo('settings', '', 'settings');
      notify('Set an Owner PIN below to enable Staff / Owner role lock.');
      return;
    }
    if (auth.isOwner) {
      const next = await api('/api/auth/lock-staff', { method: 'POST' });
      setOwnerToken('');
      setAuth(next);
      notify('Locked to Counter Staff Mode.');
    } else {
      setPinInput('');
      pinDialogRef.current?.showModal();
    }
  }

  async function submitUnlockPin(e) {
    e.preventDefault();
    try {
      const res = await api('/api/auth/verify-pin', { method: 'POST', body: JSON.stringify({ pin: pinInput }) });
      if (res.token) setOwnerToken(res.token);
      setAuth({ hasPin: res.hasPin, isOwner: res.isOwner, role: res.role });
      pinDialogRef.current?.close();
      setPinInput('');
      notify('Unlocked Owner Mode!');
    } catch (err) {
      notify(err.message);
    }
  }

  async function loadCompanies() {
    const res = await api('/api/companies');
    setCompanies(res.companies || []);
    setActiveCompanyId(res.activeCompanyId || 'default');
  }

  async function handleSelectCompany(company) {
    setOwnerToken('');
    setActiveCompanyId(company.id);
    sessionStorage.setItem('jf_company_entered', company.id);
    setPage('dashboard');
    setSubTab('');
    setActiveNavId('dashboard');
    setCompanyEntered(true);
    await loadCore();
    notify(`Opened "${company.name}"!`);
  }

  function handleLogoutCompany() {
    setOwnerToken('');
    sessionStorage.removeItem('jf_company_entered');
    setCompanyEntered(false);
    setPrintBill(null);
    setWaTarget(null);
    loadCompanies();
  }

  useEffect(() => {
    Promise.all([loadCompanies(), loadCore()]).finally(() => setBootLoaded(true));
  }, []);

  useEffect(() => {
    function handleOutside(e) {
      if (quickMenuOpen && menuRef.current && !menuRef.current.contains(e.target)) {
        setQuickMenuOpen(false);
      }
    }
    function handleKey(e) {
      if (e.key === 'Escape') setQuickMenuOpen(false);
    }
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [quickMenuOpen]);

  function openRateModal() {
    setRateDraft(rates.map((x) => ({ ...x })));
    rateDialogRef.current?.showModal();
  }

  async function saveRates(e) {
    e.preventDefault();
    const updated = await api('/api/rates', {
      method: 'PUT',
      body: JSON.stringify({ rates: rateDraft }),
    });
    setRates(updated);
    rateDialogRef.current?.close();
    notify('Today’s metal rates updated!');
  }

  async function handlePrintById(id) {
    const full = await api(`/api/invoices/${id}`);
    setPrintBill(full);
  }

  function navigateTo(nextPage, nextSub = '', navId = '') {
    setPage(nextPage);
    setSubTab(nextSub);
    setActiveNavId(navId || nextPage);
    setMobileNavOpen(false);
    setQuickMenuOpen(false);
  }

  function toggleGroup(group) {
    if (sidebarCollapsed) {
      setSidebarCollapsed(false);
      setExpandedGroups((prev) => new Set(prev).add(group.id));
      const first = group.children?.[0];
      if (first) navigateTo(first.page, first.sub || '', first.id);
      return;
    }
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(group.id)) next.delete(group.id);
      else next.add(group.id);
      return next;
    });
  }

  async function quickBackupNow() {
    setQuickMenuOpen(false);
    const res = await api('/api/backups/now', { method: 'POST' });
    notify(`Backup saved to ${res.syncDir}`);
  }

  if (!bootLoaded) {
    return (
      <div style={{ minBlockSize: '100vh', display: 'grid', placeItems: 'center', color: 'var(--text-muted)' }}>
        Loading JewelFlow ERP...
      </div>
    );
  }

  if (!companyEntered) {
    return (
      <>
        <CompanySelectScreen
          companies={companies}
          activeCompanyId={activeCompanyId}
          onSelect={handleSelectCompany}
          onCompaniesUpdated={(list, nextId) => {
            setCompanies(list);
            if (nextId) setActiveCompanyId(nextId);
          }}
          notify={notify}
        />
        {toast && (
          <div className="toast-banner" role="status" aria-live="polite">
            {toast}
          </div>
        )}
      </>
    );
  }

  return (
    <div key={activeCompanyId} className={`app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      {mobileNavOpen && (
        <div
          className="mobile-backdrop"
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
        />
      )}
      <aside className={`sidebar ${mobileNavOpen ? 'open-mobile' : ''}`} aria-label="Main Navigation">
        <div className="brand" style={!showFullSidebar ? { justifyContent: 'center', paddingInline: 0 } : undefined}>
          <div className="brand-mark"><Gem size={16} /></div>
          {showFullSidebar && (
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="brand-title">JewelFlow</div>
              <div className="brand-sub">{settings.shopName || 'Retail Showroom'}</div>
            </div>
          )}
          {mobileNavOpen && (
            <button
              type="button"
              className="btn btn-sm mobile-close-btn"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <nav className="nav-list">
          {NAV_GROUPS.map((group) => {
            const Icon = group.icon;
            const hasChildren = Array.isArray(group.children) && group.children.length > 0;
            const isExpanded = expandedGroups.has(group.id);
            const groupActive = hasChildren
              ? group.children.some((c) => c.page === page && (!c.sub || c.sub === subTab || activeNavId === c.id))
              : page === group.page;

            return (
              <div key={group.id}>
                <button
                  type="button"
                  className={`nav-item ${groupActive ? 'nav-active' : ''}`}
                  aria-current={!hasChildren && groupActive ? 'page' : undefined}
                  aria-expanded={hasChildren ? isExpanded : undefined}
                  title={!showFullSidebar ? group.label : undefined}
                  style={!showFullSidebar ? { justifyContent: 'center', paddingInline: '0.4rem' } : undefined}
                  onClick={() => (hasChildren ? toggleGroup(group) : navigateTo(group.page, '', group.id))}
                >
                  <Icon size={16} style={{ flexShrink: 0 }} />
                  {showFullSidebar && (
                    <>
                      <span style={{ flex: 1 }}>{group.label}</span>
                      {hasChildren && (
                        <ChevronRight
                          size={14}
                          style={{
                            transition: 'transform 0.15s',
                            transform: isExpanded ? 'rotate(90deg)' : 'rotate(0deg)',
                          }}
                        />
                      )}
                    </>
                  )}
                </button>

                {hasChildren && isExpanded && showFullSidebar && (
                  <div className="nav-sublist">
                    {group.children.map((child) => {
                      const childActive =
                        activeNavId === child.id ||
                        (page === child.page && (!child.sub || subTab === child.sub));
                      return (
                        <button
                          key={child.id}
                          type="button"
                          className="nav-subitem"
                          aria-current={childActive ? 'page' : undefined}
                          onClick={() => navigateTo(child.page, child.sub || '', child.id)}
                        >
                          {child.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div style={{ padding: '0.4rem 0.5rem 0.25rem', borderBlockStart: '1px solid var(--border)' }}>
          <button
            type="button"
            className="nav-item"
            onClick={handleLogoutCompany}
            title="Log out / switch to another business account"
            style={!showFullSidebar ? { justifyContent: 'center', paddingInline: '0.4rem', color: 'var(--rose)' } : { color: 'var(--rose)', fontWeight: 600 }}
          >
            <LogOut size={16} style={{ flexShrink: 0 }} />
            {showFullSidebar && (
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                Log Out / Switch Business
              </span>
            )}
          </button>
        </div>

        <div className="sidebar-footer" style={!showFullSidebar ? { justifyContent: 'center' } : undefined}>
          {showFullSidebar && <span>INR ₹ · Auto-Backup {settings.autoBackup === 'true' ? 'ON' : 'OFF'}</span>}
          <button
            type="button"
            className="btn btn-sm sidebar-collapse-btn"
            onClick={() => setSidebarCollapsed((v) => !v)}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            style={{ inlineSize: sidebarCollapsed ? '100%' : 'auto', paddingInline: '0.4rem' }}
          >
            {sidebarCollapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: 1 }}>
            <button
              type="button"
              className="btn btn-sm mobile-menu-btn"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label="Toggle navigation menu"
            >
              <Menu size={16} />
            </button>
            <div className="rate-strip" aria-label="Today's metal rates">
              {rates
                .filter((r) => ['GOLD_24K', 'GOLD_22K', 'GOLD_18K', 'SILVER_999'].includes(r.metal_code))
                .map((r) => (
                  <span key={r.metal_code} className={`rate-chip ${r.metal_group === 'SILVER' ? 'silver' : ''}`}>
                    <span>{r.metal_label.replace(' (', ' ').replace(')', '')}:</span>
                    <strong>{formatINR(r.rate_per_10g, 0)}/10g</strong>
                  </span>
                ))}
            </div>
          </div>

          <div className="topbar-actions">
            <div className="dropdown-wrap" ref={menuRef}>
              <button
                type="button"
                className="btn btn-sm"
                aria-expanded={quickMenuOpen}
                onClick={() => setQuickMenuOpen((v) => !v)}
              >
                Quick Menu <ChevronDown size={14} />
              </button>
              {quickMenuOpen && (
                <div className="dropdown-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="dropdown-item"
                    onClick={() => navigateTo('billing', 'NEW', 'pos-new')}
                  >
                    <Receipt size={14} /> New Bill / Estimate
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="dropdown-item"
                    onClick={() => {
                      setQuickMenuOpen(false);
                      setWaTarget({
                        name: 'Customer',
                        phone: '',
                        message: `Namaste! Greetings from ${settings.shopName || 'our jewellery showroom'}. How can we help you today?`,
                      });
                    }}
                  >
                    <MessageCircle size={14} style={{ color: '#15803d' }} /> Message on WhatsApp
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="dropdown-item"
                    onClick={() => {
                      setQuickMenuOpen(false);
                      openRateModal();
                    }}
                  >
                    <Coins size={14} /> Update Metal Rates
                  </button>
                  <div className="dropdown-sep" />
                  <button type="button" role="menuitem" className="dropdown-item" onClick={quickBackupNow}>
                    <FolderSync size={14} /> Backup Now to Sync Folder
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="dropdown-item"
                    onClick={() => navigateTo('settings', '', 'settings')}
                  >
                    <Settings size={14} /> Showroom & Print Settings
                  </button>
                  <div className="dropdown-sep" />
                  <button
                    type="button"
                    role="menuitem"
                    className="dropdown-item"
                    style={{ color: 'var(--rose)' }}
                    onClick={() => {
                      setQuickMenuOpen(false);
                      handleLogoutCompany();
                    }}
                  >
                    <LogOut size={14} /> Log Out / Switch Business
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              className="btn btn-sm"
              onClick={toggleRoleLock}
              title={auth.hasPin ? (auth.isOwner ? 'Click to lock to Staff Mode' : 'Click to unlock Owner Mode with PIN') : 'Set Owner PIN in Settings'}
            >
              {auth.hasPin && !auth.isOwner ? <Lock size={14} style={{ color: 'var(--rose)' }} /> : <Unlock size={14} style={{ color: 'var(--emerald)' }} />}
              {auth.hasPin ? (auth.isOwner ? 'Owner' : 'Staff Mode') : 'Set PIN'}
            </button>
            <button type="button" className="btn btn-sm" onClick={openRateModal}>
              <Coins size={14} /> Rates
            </button>
            <button type="button" className="btn btn-sm" onClick={handleLogoutCompany} title="Log out / switch to another business account">
              <LogOut size={14} /> Log Out
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => navigateTo('billing', 'NEW', 'pos-new')}>
              <Receipt size={14} /> Quick Bill
            </button>
          </div>
        </header>

        <main className="page-content">
          {page === 'dashboard' && (
            <DashboardPage onNavigate={(p, sub = '', navId = '') => navigateTo(p, sub, navId)} onOpenRates={openRateModal} onPrintBillId={handlePrintById} />
          )}
          {page === 'billing' && (
            <BillingPage
              rates={rates}
              settings={settings}
              initialTab={subTab || 'NEW'}
              transferBookingId={transferBookingId}
              onTransferConsumed={() => setTransferBookingId(null)}
              onPrintBill={setPrintBill}
              onWhatsApp={setWaTarget}
              notify={notify}
            />
          )}
          {page === 'active-orders' && (
            <ActiveOrdersPage
              rates={rates}
              settings={settings}
              onPrintBill={handlePrintById}
              onTransferBooking={(id) => {
                setTransferBookingId(id);
                navigateTo('billing', 'NEW', 'pos-new');
              }}
              onWhatsApp={setWaTarget}
              notify={notify}
            />
          )}
          {page === 'inventory' && (
            <InventoryPage rates={rates} settings={settings} initialView={subTab || 'CARDS'} notify={notify} />
          )}
          {page === 'purchases' && (
            <PurchasesPage rates={rates} settings={settings} initialTab={subTab || 'RECEIPTS'} notify={notify} />
          )}
          {page === 'repairs' && (
            <RepairsPage settings={settings} onWhatsApp={setWaTarget} notify={notify} />
          )}
          {page === 'active-udhaar' && (
            <ActiveUdhaarPage
              settings={settings}
              onPrintBill={handlePrintById}
              onOpenLedger={(custId) => {
                setOpenLedgerCustomerId(custId);
                navigateTo('customers', 'LEDGER', 'crm-ledger');
              }}
              onWhatsApp={setWaTarget}
              notify={notify}
            />
          )}
          {page === 'customers' && (
            <CustomersPage
              initialTab={subTab || 'CONTACTS'}
              initialLedgerCustomerId={openLedgerCustomerId}
              onLedgerConsumed={() => setOpenLedgerCustomerId(null)}
              settings={settings}
              onWhatsApp={setWaTarget}
              notify={notify}
            />
          )}
          {page === 'schemes' && (
            <SchemesPage settings={settings} onWhatsApp={setWaTarget} notify={notify} />
          )}
          {page === 'reports' && (
            <ReportsPage rates={rates} initialTab={subTab || 'PNL'} notify={notify} />
          )}
          {page === 'accounts' && (
            <AccountsPage notify={notify} />
          )}
          {page === 'settings' && (
            <SettingsPage settings={settings} onSaved={(s) => { setSettings(s); api('/api/auth/status').then(setAuth); }} notify={notify} />
          )}
          {page === 'old-gold' && (
            <OldGoldPage rates={rates} notify={notify} />
          )}
          {page === 'returns' && (
            <ReturnsPage notify={notify} />
          )}
          {page === 'stock-take' && (
            <StockTakePage notify={notify} />
          )}
          {page === 'guide' && (
            <GuidePage onNavigate={(p, sub = '', navId = '') => navigateTo(p, sub, navId)} />
          )}
        </main>
      </div>

      {/* Owner PIN Unlock Dialog */}
      <dialog ref={pinDialogRef} aria-labelledby="unlock-pin-title" onCancel={(e) => { e.preventDefault(); pinDialogRef.current?.close(); }}>
        <div className="dialog-header">
          <h1 id="unlock-pin-title">Unlock Owner Mode</h1>
          <button type="button" className="btn btn-sm" onClick={() => pinDialogRef.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={submitUnlockPin}>
          <div className="dialog-body">
            <div className="field">
              <label htmlFor="owner-pin-input">Enter Owner PIN</label>
              <input id="owner-pin-input" type="password" required autoFocus value={pinInput} onChange={(e) => setPinInput(e.target.value)} />
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => pinDialogRef.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Unlock</button>
          </div>
        </form>
      </dialog>

      {/* Update Rates Dialog */}
      <dialog
        ref={rateDialogRef}
        aria-labelledby="rate-modal-title"
        onCancel={(e) => {
          e.preventDefault();
          rateDialogRef.current?.close();
        }}
      >
        <div className="dialog-header">
          <h1 id="rate-modal-title">Update Today’s Metal Rates (₹ per 10g)</h1>
          <button type="button" className="btn btn-sm" onClick={() => rateDialogRef.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={saveRates}>
          <div className="dialog-body">
            <div className="form-grid">
              {rateDraft.map((r, idx) => (
                <div key={r.metal_code} className="field">
                  <label htmlFor={`rate-${r.metal_code}`}>{r.metal_label} (₹ / 10g)</label>
                  <input
                    id={`rate-${r.metal_code}`}
                    type="number"
                    step="1"
                    required
                    autofocus={idx === 0}
                    value={r.rate_per_10g}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRateDraft((prev) => prev.map((x, i) => (i === idx ? { ...x, rate_per_10g: val } : x)));
                    }}
                  />
                  <span className="field-hint">Per gram: {formatINR((Number(r.rate_per_10g) || 0) / 10)}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => rateDialogRef.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Today’s Rates</button>
          </div>
        </form>
      </dialog>

      <PrintBillModal
        bill={printBill}
        settings={settings}
        onSettingsSaved={setSettings}
        onWhatsApp={setWaTarget}
        onClose={() => setPrintBill(null)}
        notify={notify}
      />

      <WhatsAppModal target={waTarget} onClose={() => setWaTarget(null)} notify={notify} />

      {toast && (
        <div className="toast-banner" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
