import {
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Coins,
  Flame,
  FolderSync,
  Lock,
  Package,
  PackagePlus,
  RotateCcw,
  Scale,
  ShoppingCart,
  Users,
  Wrench,
} from 'lucide-react';

export default function GuidePage({ onNavigate }) {
  const sections = [
    {
      icon: Coins,
      title: '1. Daily Start — Metal Rates',
      actionLabel: 'Open Dashboard',
      go: () => onNavigate('dashboard'),
      steps: [
        'Every morning click "Rates" in the top bar and enter today’s Gold 24K, 22K, 18K & Silver 999 rates (per 10g).',
        'Every change is automatically saved into Price History so you can compare buying vs today’s rate anytime.',
        'Check the "Today’s Alerts" card on Dashboard for upcoming customer functions, expiring Advance Bookings, overdue repairs, and dead stock.',
      ],
    },
    {
      icon: ShoppingCart,
      title: '2. Retail / POS Billing (Invoices, Estimates, Bookings)',
      actionLabel: 'New Bill / Estimate',
      go: () => onNavigate('billing', 'NEW', 'pos-new'),
      steps: [
        'Tax Invoice (GST 3%): Final sale slip. Automatically deducts stock pcs + weight, updates Udhaar, logs cashbook, and saves the customer.',
        'Rough Estimate Slip (No GST): Temporary quote slip. Does not affect P&L or GST. Can be deleted anytime.',
        'Advance Order Booking: Locks today’s metal rate for X days. Slip stays simple (item, approx. weight, booked rate, advance paid & expiry policy).',
        'Partial / Split Payments: Open Saved Bills & Slips -> click "Payments" on any booking to add, edit, or delete dated Cash + UPI + Card installments.',
        'Deliver & Invoice: On delivery day, click "Transfer to Invoice". Within lock days = booked rate kept; after expiry = today’s live rate applied automatically.',
        'Active Orders: Open Retail / POS -> Active Orders to track custom orders separately (Booked -> Sent to Karigar/Supplier -> Ready -> Invoiced) and pay Karigars or Suppliers in Fine Metal, Cash, UPI, or RTGS.',
        'Bargained Final Amount: Enter the final agreed ₹ amount in the sidebar and click "Auto-Adjust" to back-calculate making charges & GST automatically.',
      ],
    },
    {
      icon: RotateCcw,
      title: '3. Returns & Exchange Credit Notes',
      actionLabel: 'Open Returns',
      go: () => onNavigate('returns', '', 'pos-returns'),
      steps: [
        'When a customer returns or exchanges an item from a finalized Tax Invoice, never delete the original invoice.',
        'Go to Retail / POS -> Returns & Credit Notes -> pick the Tax Invoice, select returned item(s), choose Refund Mode (Cash, UPI, Bank, Udhaar Adjust, or Store Advance Credit), and toggle "Restore to Stock".',
        'A numbered Credit Note (CN-YYYY-XXXX) is created, GST is reversed properly, and it automatically adjusts your P&L and CA GSTR-1/3B exports.',
      ],
    },
    {
      icon: Package,
      title: '4. Inventory, Photos, Tags & Stock Take',
      actionLabel: 'Open Inventory',
      go: () => onNavigate('inventory', 'CARDS', 'inv-cards'),
      steps: [
        'Add / Receive Stock (Unified): One button works for Old/Opening Stock, From Wholesaler/Supplier, or From Karigar — supports PCS vs PAIR (e.g. 10 PAIR = 20 pcs), multiple HUID codes for bulk lots, and always uses the 24K Fine Gold / 999 Fine Silver rate.',
        'Cash, Bank & Metal Vault: Open Cash, Bank & Metal in the sidebar to set Opening Balances, add/subtract Cash, Bank/UPI/RTGS, Fine Gold (24K), or Fine Silver (999), and transfer Cash ↔ Bank with live Closing Balances.',
        'Folder Explorer works like Windows folders — organize Rings, Chains, Payals, etc. into folders & sub-folders.',
        'Add Item Photos: Upload a phone photo while adding/editing stock items or Advance Order Bookings for instant visual reference.',
        'Weighing Scale: Click the "Scale" button next to weight fields to read grams directly from a USB/Serial scale (Chrome/Edge) or right-click for the Test Simulator.',
        'Barcode Tags: Select items and click Print Tags -> pick Dumb-bell (rings), Butterfly (chains), Box Label, or A4 Sheet.',
        'Stock Take & Dead Stock: Run a day-end audit checklist to catch missing grams immediately and view items sitting unsold past your Dead Stock days limit.',
      ],
    },
    {
      icon: PackagePlus,
      title: '5. Supplier Receipts, Wastage & Old Gold Melting',
      actionLabel: 'Open Old Gold',
      go: () => onNavigate('old-gold', '', 'old-gold'),
      steps: [
        'Receipts & Wastage: Enter supplier weight, actual purity, wastage %, labour (per kg / per gram / fixed), and HUID charges to calculate exact fine metal payable.',
        'Old Gold & Melting: Every old gold exchange from Billing lands here as HELD. Enter the lab tested purity ("Test Purity"), then select items to "Melt Batch" and record actual 24K fine gold recovered to see net purity gain or loss.',
      ],
    },
    {
      icon: Users,
      title: '6. Customers CRM, Active Udhaar & Ledger',
      actionLabel: 'Open Active Udhaar',
      go: () => onNavigate('active-udhaar', '', 'crm-active-udhaar'),
      steps: [
        'Active Udhaar: Shows ONLY customers who currently owe money (above ₹0). Receive payment (Cash, UPI, RTGS, Bank) or send a WhatsApp reminder — paid accounts automatically leave this list.',
        'Udhaar & Ledger: Keeps your complete history of all settled and pending accounts, advances, and past invoices.',
        'Auto-Save: Every Invoice, Estimate, Booking, Repair, and Scheme automatically saves the customer (with smart 10-digit phone deduplication).',
        'Contact Details & CRM: Add Tags (VIP, Bridal), Notes, and multiple Function Reminders (Weddings, Birthdays, Anniversaries). Send warm WhatsApp wishes in 1 click.',
        'One-Click Marketing Data: Click "Copy Contacts" (Name | Phone | Address) or "Export CSV (API Ready)" (includes E.164 phone format like 919876543210 for WhatsApp Business API).',
        'Udhaar & Ledger: Kept cleanly separate so you only see Pending Dues, Advance Held, Receive Pay, Ledger history, and payment reminders.',
      ],
    },
    {
      icon: Wrench,
      title: '7. Repairs, Karigar Hisab & Gold Schemes',
      actionLabel: 'Open Repairs',
      go: () => onNavigate('repairs', '', 'pos-repairs'),
      steps: [
        'Repairs & Karigar: Record metal issued to a karigar and finished weight received back — fine balance updates automatically.',
        'Gold Schemes / Kitty: Enroll monthly savings plans (e.g., 11+1), log installments into Cashbook, and mark Matured/Redeemed (redeemed plans are locked against accidental duplicate payments).',
      ],
    },
    {
      icon: BarChart3,
      title: '8. P&L Reports & 1-Click CA / Tally Export',
      actionLabel: 'Open Reports',
      go: () => onNavigate('reports', 'PNL', 'rep-pnl'),
      steps: [
        'Profit & Loss calculates real finalized Tax Invoices minus Credit Notes (Rough Estimates & Advance Bookings never inflate your P&L).',
        'Net Fine Stock Valuation shows total 24K Fine Gold & 999 Fine Silver weight and value at today’s rate.',
        'CA / Tally Exports: In GST, Wastage & Cashbook tab, download GSTR-1 CSV, GSTR-3B CSV, HSN 7113 Summary CSV, or Tally Prime Sales XML in one click.',
      ],
    },
    {
      icon: Lock,
      title: '9. Staff PIN Lock & Role Safety',
      actionLabel: 'Open Settings',
      go: () => onNavigate('settings', '', 'settings'),
      steps: [
        'Set an Owner PIN inside Backup & Settings so anyone opening the software on shop Wi-Fi starts in safe Counter Staff mode.',
        'Counter Staff can bill, create estimates/bookings, and view stock. Only Owner PIN unlocks P&L, Tax Invoice edits, Customer CSV export, Settings, and Backup Restore.',
        'Switch between Owner and Staff anytime using the Lock / Unlock button in the top bar.',
      ],
    },
    {
      icon: FolderSync,
      title: '10. Backups & Cloud Sync',
      actionLabel: 'Backup Settings',
      go: () => onNavigate('settings', '', 'settings'),
      steps: [
        'Point your Sync Folder Path to OneDrive or Google Drive for automatic free cloud backup.',
        'Every save creates both a .db and a .json snapshot (including partial advance payments, reminders, credit notes, stock takes, and photos).',
        'Hover over any small "i" icon anywhere in the software for a quick plain-English explanation of that option!',
      ],
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <div className="page-header">
        <div>
          <h1><BookOpen size={20} style={{ verticalAlign: '-3px', marginInlineEnd: 6 }} /> How to Use JewelFlow ERP</h1>
          <p className="page-subtitle">
            Complete beginner guide in plain English — hover over any small <strong>“i”</strong> icon anywhere in the app for instant help.
          </p>
        </div>
      </div>

      <div className="guide-grid">
        {sections.map((sec) => {
          const Icon = sec.icon;
          return (
            <section key={sec.title} className="guide-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <h3><Icon size={16} style={{ color: 'var(--gold-strong)' }} /> {sec.title}</h3>
                <button type="button" className="btn btn-sm" onClick={sec.go}>{sec.actionLabel}</button>
              </div>
              <ol className="guide-steps">
                {sec.steps.map((st, idx) => <li key={idx}>{st}</li>)}
              </ol>
            </section>
          );
        })}
      </div>

      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <ClipboardCheck size={18} style={{ color: 'var(--emerald)' }} />
        <div style={{ fontSize: '0.86rem' }}>
          <strong>Daily Closing Checklist:</strong> (1) Check <strong>Dashboard Alerts</strong> for expiring bookings & upcoming functions · (2) Run a quick <strong>Stock Take</strong> count · (3) Review today’s <strong>Cashbook</strong> · (4) Click <strong>Quick Menu → Backup Now</strong>.
        </div>
        <Scale size={16} style={{ color: 'var(--text-muted)', marginInlineStart: 'auto' }} />
      </div>
    </div>
  );
}
