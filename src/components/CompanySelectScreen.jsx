import { useRef, useState } from 'react';
import { Building2, Edit3, Gem, LogIn, Plus, Trash2, X } from 'lucide-react';
import { api, formatDate } from '../utils/format.js';

export default function CompanySelectScreen({
  companies = [],
  activeCompanyId,
  onSelect,
  onCompaniesUpdated,
  notify,
}) {
  const dlgRef = useRef(null);
  const [busyId, setBusyId] = useState('');
  const [form, setForm] = useState({
    id: null,
    name: '',
    city: '',
    tagline: '',
    copyRates: true,
  });

  function openCreate() {
    setForm({ id: null, name: '', city: '', tagline: '', copyRates: true });
    dlgRef.current?.showModal();
  }

  function openEdit(c) {
    setForm({
      id: c.id,
      name: c.name,
      city: c.city || '',
      tagline: c.tagline || '',
      copyRates: true,
    });
    dlgRef.current?.showModal();
  }

  async function handleSave(e) {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) return;
    try {
      if (form.id) {
        const res = await api(`/api/companies/${form.id}`, {
          method: 'PUT',
          body: JSON.stringify({ name, city: form.city, tagline: form.tagline }),
        });
        onCompaniesUpdated?.(res.companies, activeCompanyId);
        dlgRef.current?.close();
        notify?.(`Updated "${name}".`);
      } else {
        const res = await api('/api/companies', {
          method: 'POST',
          body: JSON.stringify({
            name,
            city: form.city,
            tagline: form.tagline,
            copyRates: form.copyRates,
          }),
        });
        dlgRef.current?.close();
        onCompaniesUpdated?.(res.companies, res.activeCompanyId);
        onSelect?.(res.company);
      }
    } catch (err) {
      notify?.(err.message);
    }
  }

  async function handleOpen(c) {
    setBusyId(c.id);
    try {
      const res = await api('/api/companies/select', {
        method: 'POST',
        body: JSON.stringify({ companyId: c.id }),
      });
      onCompaniesUpdated?.(res.companies, res.activeCompanyId);
      onSelect?.(res.company);
    } catch (err) {
      notify?.(err.message);
    } finally {
      setBusyId('');
    }
  }

  async function handleDelete(c) {
    if (companies.length <= 1) {
      notify?.('At least one business account must remain.');
      return;
    }
    if (c.id === activeCompanyId) {
      notify?.('Open a different business first before deleting this one.');
      return;
    }
    if (!window.confirm(`Delete business "${c.name}"?\nA safety backup copy will be saved in the backups folder.`)) return;
    try {
      const res = await api(`/api/companies/${c.id}`, { method: 'DELETE' });
      onCompaniesUpdated?.(res.companies, activeCompanyId);
      notify?.(`Deleted "${c.name}" (backup saved).`);
    } catch (err) {
      notify?.(err.message);
    }
  }

  return (
    <div
      style={{
        minBlockSize: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem 1rem',
        background: 'linear-gradient(145deg, #fbfaf6 0%, #f4ede0 100%)',
      }}
    >
      <div style={{ inlineSize: '100%', maxInlineSize: 760, display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
          <div
            style={{
              inlineSize: 54,
              blockSize: 54,
              borderRadius: 14,
              background: 'var(--gold-strong)',
              color: '#fff',
              display: 'grid',
              placeItems: 'center',
              boxShadow: '0 8px 20px rgba(180, 128, 12, 0.25)',
            }}
          >
            <Gem size={28} />
          </div>
          <h1 style={{ margin: 0, fontSize: '1.65rem', letterSpacing: '-0.02em' }}>JewelFlow ERP</h1>
          <p className="page-subtitle" style={{ margin: 0 }}>
            Select a business account to open, or create a new completely separate company database.
          </p>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))',
            gap: '0.9rem',
          }}
        >
          {companies.map((c) => {
            const isActive = c.id === activeCompanyId;
            return (
              <div
                key={c.id}
                className="card"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '0.9rem',
                  borderColor: isActive ? 'var(--gold-strong)' : undefined,
                  borderWidth: isActive ? 2 : 1,
                }}
              >
                <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                  <div
                    style={{
                      inlineSize: 40,
                      blockSize: 40,
                      borderRadius: 10,
                      background: 'var(--gold-soft)',
                      color: 'var(--gold-strong)',
                      display: 'grid',
                      placeItems: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Building2 size={20} />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '1.02rem' }}>{c.name}</strong>
                      {isActive && <span className="badge badge-gold">Last Opened</span>}
                    </div>
                    <div className="field-hint">{c.city || c.tagline || 'Independent Database'}</div>
                    {c.createdAt && (
                      <div className="field-hint" style={{ fontSize: '0.72rem' }}>
                        Created {formatDate(c.createdAt.slice(0, 10))}
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: 1, justifyContent: 'center' }}
                    disabled={busyId === c.id}
                    onClick={() => handleOpen(c)}
                  >
                    <LogIn size={15} /> {busyId === c.id ? 'Opening...' : 'Open Business'}
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => openEdit(c)} title="Rename / Edit Business">
                    <Edit3 size={14} />
                  </button>
                  {companies.length > 1 && c.id !== activeCompanyId && (
                    <button type="button" className="btn btn-sm btn-danger" onClick={() => handleDelete(c)} title="Delete Business">
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          <button
            type="button"
            className="card"
            onClick={openCreate}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              minBlockSize: 138,
              border: '2px dashed var(--border-strong)',
              background: 'rgba(255,255,255,0.65)',
              cursor: 'pointer',
              color: 'var(--gold-strong)',
              fontWeight: 700,
              fontSize: '0.96rem',
            }}
          >
            <Plus size={24} />
            Create New Business
            <span className="field-hint" style={{ fontWeight: 400 }}>Separate stock, bills, vaults & ledgers</span>
          </button>
        </div>

        <div className="field-hint" style={{ textAlign: 'center' }}>
          Each business account uses its own separate database file inside <code>data/companies/</code>.
        </div>
      </div>

      <dialog ref={dlgRef} onCancel={(e) => { e.preventDefault(); dlgRef.current?.close(); }}>
        <div className="dialog-header">
          <h1>{form.id ? 'Edit Business Account' : 'Create New Business Account'}</h1>
          <button type="button" className="btn btn-sm" onClick={() => dlgRef.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={handleSave}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="co-name">Business / Showroom Name *</label>
                <input
                  id="co-name"
                  required
                  autoFocus
                  placeholder="e.g. Sharma Silver House"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="co-city">City / Address (Optional)</label>
                <input
                  id="co-city"
                  placeholder="e.g. Jaipur"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="co-tag">Tagline (Optional)</label>
                <input
                  id="co-tag"
                  placeholder="e.g. 925 Sterling Silver & Coins"
                  value={form.tagline}
                  onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                />
              </div>
            </div>
            {!form.id && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: '0.75rem', fontSize: '0.88rem' }}>
                <input type="checkbox" checked={form.copyRates} onChange={(e) => setForm({ ...form, copyRates: e.target.checked })} />
                Copy today’s metal rates into the new business
              </label>
            )}
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => dlgRef.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">{form.id ? 'Save Changes' : 'Create & Open Business'}</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
