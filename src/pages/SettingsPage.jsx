import { useEffect, useState } from 'react';
import { Cloud, Download, FolderSync, HardDrive, Lock, RotateCcw, Save, Unlock, Upload, Wifi } from 'lucide-react';
import { api, formatDate, setOwnerToken } from '../utils/format.js';
import InfoTip from '../components/InfoTip.jsx';

export default function SettingsPage({ settings, onSaved, notify }) {
  const [form, setForm] = useState(settings || {});
  const [backups, setBackups] = useState({ syncDir: '', files: [] });
  const [sysInfo, setSysInfo] = useState(null);
  const [pinDraft, setPinDraft] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const hasPin = settings?.hasOwnerPin === 'true';

  async function handleSetPin(e) {
    e.preventDefault();
    try {
      const res = await api('/api/auth/set-pin', {
        method: 'POST',
        body: JSON.stringify({ pin: pinDraft, current_pin: currentPin }),
      });
      if (res.token) setOwnerToken(res.token);
      setPinDraft('');
      setCurrentPin('');
      const refreshed = await api('/api/settings');
      onSaved(refreshed);
      notify('Owner PIN saved! You can now switch safely to Staff Mode from the top bar.');
    } catch (err) {
      notify(err.message);
    }
  }

  async function handleClearPin() {
    if (!window.confirm('Remove Owner PIN lock? Anyone on LAN will have Owner access again.')) return;
    try {
      await api('/api/auth/clear-pin', { method: 'POST' });
      setOwnerToken('');
      const refreshed = await api('/api/settings');
      onSaved(refreshed);
      notify('Owner PIN removed.');
    } catch (err) {
      notify(err.message);
    }
  }

  useEffect(() => {
    setForm(settings || {});
  }, [settings]);

  async function loadBackups() {
    const [b, info] = await Promise.all([api('/api/backups'), api('/api/system/info')]);
    setBackups(b);
    setSysInfo(info);
  }

  useEffect(() => {
    loadBackups();
  }, []);

  async function saveSettings(e) {
    e.preventDefault();
    const updated = await api('/api/settings', { method: 'PUT', body: JSON.stringify(form) });
    onSaved(updated);
    notify('Shop settings & sync folder saved.');
    loadBackups();
  }

  async function backupNow() {
    const res = await api('/api/backups/now', { method: 'POST' });
    notify(`Backup saved to ${res.syncDir}`);
    loadBackups();
  }

  async function restoreFromFileInput(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!window.confirm(`Restore database from "${file.name}"? A safety backup of your current data will be taken first.`)) {
      return;
    }
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      await api('/api/backups/restore-json', { method: 'POST', body: JSON.stringify(json) });
      notify('Backup restored! Reloading...');
      window.location.reload();
    } catch (err) {
      notify(err.message || 'Invalid backup file — restore cancelled.');
    }
  }

  async function restoreSnapshot(filename) {
    if (!window.confirm(`Restore from "${filename}"? Current data will be backed up automatically first.`)) return;
    try {
      await api('/api/backups/restore-file', { method: 'POST', body: JSON.stringify({ filename }) });
      notify('Backup restored! Reloading...');
      window.location.reload();
    } catch (err) {
      notify(err.message || 'Could not restore backup file.');
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="page-header">
        <div>
          <h1>Backup, Cloud Sync & Shop Settings</h1>
          <p className="page-subtitle">Easy 1-click backups, OneDrive/Google Drive folder sync, and showroom print defaults.</p>
        </div>
      </div>

      {/* Owner PIN / Role Lock */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 className="card-title">
            {hasPin ? <Lock size={17} style={{ verticalAlign: 'text-bottom' }} /> : <Unlock size={17} style={{ verticalAlign: 'text-bottom' }} />}{' '}
            Staff PIN / Role Lock (Owner vs Counter Staff)
            <InfoTip text="Optional 4–12 digit PIN. When enabled, Counter Staff can still bill and check stock, while only Owner PIN unlocks P&L, Tax Invoice edits, Customer CSV export, Backup Restore, and Settings." />
          </h2>
          <span className={`badge ${hasPin ? 'badge-green' : 'badge-gold'}`}>
            {hasPin ? 'PIN Protection ON' : 'Not Configured (Unlocked)'}
          </span>
        </div>
        <form onSubmit={handleSetPin} style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          {hasPin && (
            <div className="field" style={{ flex: '0 0 180px' }}>
              <label htmlFor="pin-curr">Current PIN (if locked)</label>
              <input id="pin-curr" type="password" value={currentPin} onChange={(e) => setCurrentPin(e.target.value)} placeholder="Current PIN" />
            </div>
          )}
          <div className="field" style={{ flex: '0 0 200px' }}>
            <label htmlFor="pin-new">{hasPin ? 'New Owner PIN' : 'Set Owner PIN (4–12 chars)'}</label>
            <input id="pin-new" type="password" required minLength={4} maxLength={12} value={pinDraft} onChange={(e) => setPinDraft(e.target.value)} placeholder="e.g. 1234" />
          </div>
          <button type="submit" className="btn btn-primary">{hasPin ? 'Update PIN' : 'Enable Owner PIN'}</button>
          {hasPin && (
            <button type="button" className="btn btn-danger" onClick={handleClearPin}>Remove PIN</button>
          )}
        </form>
      </section>

      {/* Backup & Sync */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div className="card-header">
          <h2 className="card-title"><Cloud size={18} style={{ verticalAlign: 'text-bottom' }} /> Easy Backup & Cloud Folder Sync</h2>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" onClick={backupNow}>
              <FolderSync size={16} /> Backup Now to Sync Folder
            </button>
            <a className="btn" href="/api/backups/export-db">
              <HardDrive size={16} /> Download .db
            </a>
            <a className="btn" href="/api/backups/export-json">
              <Download size={16} /> Download .json
            </a>
            <label className="btn" style={{ cursor: 'pointer' }}>
              <Upload size={16} /> Restore .json File
              <input type="file" accept=".json" onChange={restoreFromFileInput} style={{ display: 'none' }} />
            </label>
          </div>
        </div>

        <div className="callout-info">
          <strong>Pro Tip for Free Automatic Cloud Sync:</strong> Set your <em>Sync Folder Path</em> below to a folder inside your <strong>Google Drive</strong> or <strong>OneDrive</strong> (for example <code>C:\Users\Sheikh Naeem\OneDrive\JewelERP-Backups</code>) or a USB drive. Every time you save a bill or click <strong>Backup Now</strong>, both a <code>.db</code> and <code>.json</code> snapshot are saved there and synced automatically!
        </div>

        <div tabIndex={0} role="region" aria-label="Saved backups list" className="table-wrapper">
          <table className="erp-table responsive-stack">
            <thead>
              <tr>
                <th>{backups.syncDir ? `Backup File (${backups.syncDir})` : 'Backup File'}</th>
                <th>Format</th>
                <th>Saved On</th>
                <th className="num">Size</th>
                <th>Restore</th>
              </tr>
            </thead>
            <tbody>
              {backups.files.length === 0 ? (
                <tr><td colSpan={5}>No backups yet—click "Backup Now to Sync Folder" above.</td></tr>
              ) : backups.files.slice(0, 12).map((f) => (
                <tr key={f.name}>
                  <th>{f.name}</th>
                  <td data-label="Format">{f.type}</td>
                  <td data-label="Saved On">{formatDate(f.modifiedAt)}</td>
                  <td data-label="Size" className="num">{Math.round(f.size / 1024)} KB</td>
                  <td data-label="Restore">
                    <button type="button" className="btn btn-sm" onClick={() => restoreSnapshot(f.name)}>
                      <RotateCcw size={14} /> Restore
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Wi-Fi Mobile Readiness */}
      {sysInfo && (
        <section className="card">
          <div className="card-header">
            <h2 className="card-title"><Wifi size={18} style={{ verticalAlign: 'text-bottom' }} /> Local Wi-Fi Address (For Future Mobile Sync)</h2>
          </div>
          <p style={{ margin: 0, fontSize: '0.92rem' }}>
            Your database lives at <code>{sysInfo.dbPath}</code>. When you are ready for the mobile app companion, any phone on the same shop Wi-Fi can connect to:{' '}
            <strong>{sysInfo.lanAddresses.length > 0 ? `http://${sysInfo.lanAddresses[0]}:${sysInfo.port}` : `http://localhost:${sysInfo.port}`}</strong>
          </p>
        </section>
      )}

      {/* Shop Profile & Billing Rules */}
      <form onSubmit={saveSettings} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div className="card-header">
          <h2 className="card-title">Showroom Details, Making Defaults & Sync Folder</h2>
          <button type="submit" className="btn btn-primary"><Save size={16} /> Save Settings</button>
        </div>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="st-name">Showroom Name</label>
            <input id="st-name" value={form.shopName || ''} onChange={(e) => setForm({ ...form, shopName: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="st-tag">Tagline</label>
            <input id="st-tag" value={form.tagline || ''} onChange={(e) => setForm({ ...form, tagline: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="st-phone">Phone</label>
            <input id="st-phone" value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="st-gst">GSTIN</label>
            <input id="st-gst" value={form.gstin || ''} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} placeholder="e.g. 07ABCDE1234F1Z5" />
          </div>
          <div className="field">
            <label htmlFor="st-pan">Firm PAN</label>
            <input id="st-pan" value={form.firmPan || ''} onChange={(e) => setForm({ ...form, firmPan: e.target.value.toUpperCase() })} placeholder="e.g. ABCDE1234F" />
          </div>
          <div className="field">
            <label htmlFor="st-state">State &amp; Code</label>
            <input id="st-state" value={form.firmState || ''} onChange={(e) => setForm({ ...form, firmState: e.target.value })} placeholder="e.g. Delhi (07)" />
          </div>
          <div className="field">
            <label htmlFor="st-bis">BIS Hallmark License No</label>
            <input id="st-bis" value={form.bisLicense || ''} onChange={(e) => setForm({ ...form, bisLicense: e.target.value })} placeholder="Optional BIS reg no" />
          </div>
          <div className="field">
            <label htmlFor="st-addr">Address</label>
            <input id="st-addr" value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="st-upi">UPI ID (Printed on Bills)</label>
            <input id="st-upi" value={form.upiId || ''} onChange={(e) => setForm({ ...form, upiId: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="st-bank">Bank Details</label>
            <input id="st-bank" value={form.bankDetails || ''} onChange={(e) => setForm({ ...form, bankDetails: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="st-goldmc">Default Gold Making (%)</label>
            <input id="st-goldmc" type="number" step="0.1" value={form.defaultGoldMakingPct || '12'} onChange={(e) => setForm({ ...form, defaultGoldMakingPct: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="st-silvmc">Default Silver Making (₹/g)</label>
            <input id="st-silvmc" type="number" step="1" value={form.defaultSilverMakingPerGram || '25'} onChange={(e) => setForm({ ...form, defaultSilverMakingPerGram: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="st-wastage">Default Received Wastage (%)</label>
            <input id="st-wastage" type="number" step="0.1" value={form.defaultWastagePct || '3.0'} onChange={(e) => setForm({ ...form, defaultWastagePct: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="st-gstrate">GST Rate on Tax Invoices (%)</label>
            <input id="st-gstrate" type="number" step="0.1" value={form.gstRate || '3'} onChange={(e) => setForm({ ...form, gstRate: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="st-dead">Dead Stock Alert (Days) <InfoTip text="Flag inventory items unsold for more than this many days on Dashboard and Stock Take." /></label>
            <input id="st-dead" type="number" min="7" step="1" value={form.deadStockDays || '90'} onChange={(e) => setForm({ ...form, deadStockDays: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="st-baud">Weighing Scale Baud Rate <InfoTip text="Speed setting for USB/RS-232 scales (most Indian jewellery scales use 9600)." /></label>
            <select id="st-baud" value={form.scaleBaudRate || '9600'} onChange={(e) => setForm({ ...form, scaleBaudRate: e.target.value })}>
              <option value="2400">2400</option>
              <option value="4800">4800</option>
              <option value="9600">9600 (Standard)</option>
              <option value="19200">19200</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="st-mcprint">Default Making Print Mode</label>
            <select id="st-mcprint" value={form.printMakingDisplay || 'ADD_MC'} onChange={(e) => setForm({ ...form, printMakingDisplay: e.target.value })}>
              <option value="ADD_MC">+Add. M.C. (No %)</option>
              <option value="HIDDEN">Hidden (Combined Only)</option>
              <option value="FULL">Full Breakdown (% / ₹/g)</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="st-sync">Backup Sync Folder Path (Windows)</label>
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <input id="st-sync" value={form.syncFolder || ''} onChange={(e) => setForm({ ...form, syncFolder: e.target.value })} />
              {window.electronAPI?.pickFolder && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    const picked = await window.electronAPI.pickFolder();
                    if (picked) setForm((prev) => ({ ...prev, syncFolder: picked }));
                  }}
                >
                  Browse...
                </button>
              )}
            </div>
          </div>
        </div>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={form.autoBackup === 'true'}
            onChange={(e) => setForm({ ...form, autoBackup: e.target.checked ? 'true' : 'false' })}
          />
          Automatically create a backup snapshot in the Sync Folder after every Bill, Receipt, or Payment
        </label>
      </form>
    </div>
  );
}
