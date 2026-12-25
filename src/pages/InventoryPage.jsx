import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Barcode,
  ChevronRight,
  Edit3,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  LayoutGrid,
  List,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { api, formatINR, formatWeight, resizeImageToDataUrl, todayLocalDate } from '../utils/format.js';
import BarcodeTagModal from '../components/BarcodeTagModal.jsx';
import AddReceiveStockModal from '../components/AddReceiveStockModal.jsx';
import ScaleReadButton from '../components/ScaleReadButton.jsx';
import InfoTip from '../components/InfoTip.jsx';

export default function InventoryPage({ rates, settings, initialView, notify }) {
  const [folders, setFolders] = useState([]);
  const [items, setItems] = useState([]);
  const [currentFolderId, setCurrentFolderId] = useState(null); // null = All Stock root
  const [viewMode, setViewMode] = useState(initialView || 'CARDS'); // CARDS | LIST
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('IN_STOCK');
  const [selectedIds, setSelectedIds] = useState([]);
  const [printTags, setPrintTags] = useState(null);
  const [unifiedOpen, setUnifiedOpen] = useState(false);
  const [suppliersList, setSuppliersList] = useState([]);
  const [karigarsList, setKarigarsList] = useState([]);

  const itemDialogRef = useRef(null);
  const folderDialogRef = useRef(null);
  const moveDialogRef = useRef(null);

  const [editingItem, setEditingItem] = useState(null);
  const [itemForm, setItemForm] = useState(defaultItemForm('GOLD', null, settings));

  const [editingFolder, setEditingFolder] = useState(null);
  const [folderForm, setFolderForm] = useState({ name: '', parent_id: '', metal_group: 'ALL' });

  const [movingItem, setMovingItem] = useState(null);
  const [moveTargetFolderId, setMoveTargetFolderId] = useState('');

  function defaultItemForm(metalGroup, folderId, cfg) {
    const isSilver = metalGroup === 'SILVER';
    const defaultCode = isSilver ? 'SILVER_925' : 'GOLD_22K';
    const r = rates.find((x) => x.metal_code === defaultCode);
    return {
      tag_code: '',
      name: '',
      folder_id: folderId ? String(folderId) : '',
      metal_group: metalGroup,
      metal_code: defaultCode,
      purity_percent: isSilver ? '92.5' : '91.6',
      huid: '',
      quantity: '1',
      gross_weight: '',
      stone_weight: '0',
      making_type: isSilver ? 'PER_GRAM' : 'PERCENT',
      making_value: isSilver
        ? String(cfg?.defaultSilverMakingPerGram || '25')
        : String(cfg?.defaultGoldMakingPct || '12'),
      stone_charge: '0',
      wastage_received_pct: String(cfg?.defaultWastagePct || '3.0'),
      purchase_rate_per_10g: r ? String(r.rate_per_10g) : '0',
      purchase_date: todayLocalDate(),
      photo_path: '',
      notes: '',
    };
  }

  const [totalInStockCount, setTotalInStockCount] = useState(0);
  const [stockFine, setStockFine] = useState(null);

  async function loadFolders() {
    const [f, allInStock, summary] = await Promise.all([
      api('/api/inventory/folders'),
      api('/api/inventory?status=IN_STOCK'),
      api('/api/inventory/summary'),
    ]);
    setFolders(f);
    setTotalInStockCount(allInStock.length);
    setStockFine(summary);
  }

  async function loadItems() {
    const params = new URLSearchParams({
      q: query,
      status: statusFilter,
      folder_id: query.trim() ? 'ALL' : (currentFolderId ? String(currentFolderId) : 'ALL'),
      recursive: 'false',
    });
    // At root with no search, show unfiled items + let user click folders; or if inside a folder show direct items
    if (!query.trim() && !currentFolderId) {
      params.set('folder_id', 'ALL');
      params.set('recursive', 'true');
    }
    const list = await api(`/api/inventory?${params}`);
    setItems(list);
  }

  useEffect(() => {
    if (initialView) setViewMode(initialView);
  }, [initialView]);

  useEffect(() => {
    loadFolders();
  }, []);

  useEffect(() => {
    loadItems();
  }, [currentFolderId, query, statusFilter]);

  const folderMap = useMemo(() => {
    const m = new Map();
    for (const f of folders) m.set(f.id, f);
    return m;
  }, [folders]);

  const currentFolder = currentFolderId ? folderMap.get(currentFolderId) : null;

  const breadcrumbs = useMemo(() => {
    const trail = [];
    let curr = currentFolder;
    while (curr) {
      trail.unshift(curr);
      curr = curr.parent_id ? folderMap.get(curr.parent_id) : null;
    }
    return trail;
  }, [currentFolder, folderMap]);

  const childFolders = useMemo(
    () => folders.filter((f) => (f.parent_id ?? null) === (currentFolderId ?? null)),
    [folders, currentFolderId]
  );

  function folderFullPath(folder) {
    const parts = [];
    let c = folder;
    while (c) {
      parts.unshift(c.name);
      c = c.parent_id ? folderMap.get(c.parent_id) : null;
    }
    return parts.join(' › ');
  }

  function openNewItem() {
    Promise.all([api('/api/suppliers'), api('/api/karigars')]).then(([s, k]) => {
      setSuppliersList(s);
      setKarigarsList(k);
    });
    setUnifiedOpen(true);
  }

  function openEditItem(it) {
    setEditingItem(it);
    setItemForm({
      tag_code: it.tag_code,
      name: it.name,
      folder_id: it.folder_id ? String(it.folder_id) : '',
      metal_group: it.metal_group,
      metal_code: it.metal_code,
      purity_percent: String(it.purity_percent),
      huid: it.huid || '',
      quantity: String(it.quantity ?? 1),
      gross_weight: String(it.gross_weight),
      stone_weight: String(it.stone_weight),
      making_type: it.making_type,
      making_value: String(it.making_value),
      stone_charge: String(it.stone_charge),
      wastage_received_pct: String(it.wastage_received_pct || 0),
      purchase_rate_per_10g: String(it.purchase_rate_per_10g || 0),
      purchase_date: it.purchase_date || '',
      photo_path: it.photo_path || '',
      notes: it.notes || '',
    });
    itemDialogRef.current?.showModal();
  }

  function handleMetalChange(newMetalCode) {
    if (newMetalCode === 'CUSTOM_GOLD' || newMetalCode === 'CUSTOM_SILVER') {
      const isSilver = newMetalCode === 'CUSTOM_SILVER';
      setItemForm((prev) => ({
        ...prev,
        metal_group: isSilver ? 'SILVER' : 'GOLD',
        metal_code: newMetalCode,
        making_type: isSilver ? 'PER_GRAM' : 'PERCENT',
        making_value: isSilver
          ? String(settings?.defaultSilverMakingPerGram || '25')
          : String(settings?.defaultGoldMakingPct || '12'),
      }));
      return;
    }
    const rate = rates.find((r) => r.metal_code === newMetalCode);
    if (!rate) return;
    const isSilver = rate.metal_group === 'SILVER';
    setItemForm((prev) => ({
      ...prev,
      metal_group: rate.metal_group,
      metal_code: rate.metal_code,
      purity_percent: String(rate.purity_percent),
      purchase_rate_per_10g: String(rate.rate_per_10g),
      making_type: isSilver ? 'PER_GRAM' : 'PERCENT',
      making_value: isSilver
        ? String(settings?.defaultSilverMakingPerGram || '25')
        : String(settings?.defaultGoldMakingPct || '12'),
    }));
  }

  async function saveItem(e) {
    e.preventDefault();
    const payload = {
      ...itemForm,
      folder_id: itemForm.folder_id ? Number(itemForm.folder_id) : null,
      quantity: Math.max(1, Number(itemForm.quantity || 1)),
      purity_percent: Number(itemForm.purity_percent),
      gross_weight: Number(itemForm.gross_weight),
      stone_weight: Number(itemForm.stone_weight || 0),
      making_value: Number(itemForm.making_value || 0),
      stone_charge: Number(itemForm.stone_charge || 0),
      wastage_received_pct: Number(itemForm.wastage_received_pct || 0),
      purchase_rate_per_10g: Number(itemForm.purchase_rate_per_10g || 0),
    };
    if (editingItem) {
      await api(`/api/inventory/${editingItem.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      notify('Stock item updated.');
    } else {
      await api('/api/inventory', { method: 'POST', body: JSON.stringify(payload) });
      notify('Jewellery item added.');
    }
    itemDialogRef.current?.close();
    await Promise.all([loadFolders(), loadItems()]);
  }

  async function deleteItem(it) {
    if (!window.confirm(`Delete ${it.tag_code} (${it.name})?`)) return;
    await api(`/api/inventory/${it.id}`, { method: 'DELETE' });
    notify('Item deleted.');
    await Promise.all([loadFolders(), loadItems()]);
  }

  function openNewFolder(parentId = currentFolderId) {
    setEditingFolder(null);
    const parent = parentId ? folderMap.get(parentId) : null;
    setFolderForm({
      name: '',
      parent_id: parentId ? String(parentId) : '',
      metal_group: parent?.metal_group && parent.metal_group !== 'ALL' ? parent.metal_group : 'ALL',
    });
    folderDialogRef.current?.showModal();
  }

  function openRenameFolder(folder) {
    setEditingFolder(folder);
    setFolderForm({
      name: folder.name,
      parent_id: folder.parent_id ? String(folder.parent_id) : '',
      metal_group: folder.metal_group || 'ALL',
    });
    folderDialogRef.current?.showModal();
  }

  async function saveFolder(e) {
    e.preventDefault();
    if (editingFolder) {
      await api(`/api/inventory/folders/${editingFolder.id}`, {
        method: 'PUT',
        body: JSON.stringify({ name: folderForm.name, metal_group: folderForm.metal_group }),
      });
      notify(`Folder renamed to "${folderForm.name}".`);
    } else {
      await api('/api/inventory/folders', {
        method: 'POST',
        body: JSON.stringify({
          name: folderForm.name,
          parent_id: folderForm.parent_id ? Number(folderForm.parent_id) : null,
          metal_group: folderForm.metal_group,
        }),
      });
      notify(`Folder "${folderForm.name}" created.`);
    }
    folderDialogRef.current?.close();
    await loadFolders();
  }

  async function deleteFolder(folder) {
    if (!window.confirm(`Delete folder "${folder.name}"? Items inside will NOT be deleted—they move up one level.`)) return;
    await api(`/api/inventory/folders/${folder.id}`, { method: 'DELETE' });
    if (currentFolderId === folder.id) {
      setCurrentFolderId(folder.parent_id ?? null);
    }
    notify(`Folder "${folder.name}" removed.`);
    await Promise.all([loadFolders(), loadItems()]);
  }

  function openMoveItem(it) {
    setMovingItem(it);
    setMoveTargetFolderId(it.folder_id ? String(it.folder_id) : '');
    moveDialogRef.current?.showModal();
  }

  async function saveMoveItem(e) {
    e.preventDefault();
    await api(`/api/inventory/${movingItem.id}`, {
      method: 'PUT',
      body: JSON.stringify({ folder_id: moveTargetFolderId ? Number(moveTargetFolderId) : null }),
    });
    moveDialogRef.current?.close();
    notify('Item moved to folder.');
    await Promise.all([loadFolders(), loadItems()]);
  }

  function toggleSelect(id) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function renderTreeBranch(parentId = null, depth = 0) {
    const children = folders.filter((f) => (f.parent_id ?? null) === parentId);
    return children.map((f) => {
      const isSelected = currentFolderId === f.id;
      const Icon = isSelected ? FolderOpen : Folder;
      return (
        <div key={f.id}>
          <button
            type="button"
            className="tree-row"
            aria-current={isSelected ? 'true' : undefined}
            style={{ paddingInlineStart: `${0.6 + depth * 0.95}rem` }}
            onClick={() => {
              setQuery('');
              setCurrentFolderId(f.id);
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
              <Icon
                size={16}
                style={{
                  color: f.metal_group === 'SILVER' ? '#64748b' : '#c58b16',
                  flexShrink: 0,
                }}
              />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
            </span>
            <span className="tree-count">{f.total_count}</span>
          </button>
          {renderTreeBranch(f.id, depth + 1)}
        </div>
      );
    });
  }

  const totalRootCount = totalInStockCount;

  const netPreview = Math.max(0, (Number(itemForm.gross_weight) || 0) - (Number(itemForm.stone_weight) || 0));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <div className="page-header">
        <div>
          <h1>Inventory & Category Folders</h1>
          <p className="page-subtitle">
            Organize stock into folders & subfolders just like Windows Explorer. Gold defaults to <strong>% making</strong>; Silver to <strong>₹/g</strong>.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={() => openNewFolder(currentFolderId)}>
            <FolderPlus size={16} /> New Folder
          </button>
          <button
            type="button"
            className="btn"
            disabled={items.length === 0}
            onClick={() => {
              const target = selectedIds.length > 0 ? items.filter((i) => selectedIds.includes(i.id)) : items.slice(0, 12);
              setPrintTags(target);
            }}
          >
            <Barcode size={16} /> Print Tags {selectedIds.length > 0 ? `(${selectedIds.length})` : ''}
          </button>
          <button type="button" className="btn btn-primary" onClick={openNewItem}>
            <Plus size={16} /> Add / Receive Stock
          </button>
        </div>
      </div>

      {stockFine && (
        <div
          className="card"
          style={{
            padding: '0.55rem 0.85rem',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.6rem',
            fontSize: '0.8rem',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
            <span>
              <span className="badge badge-gold">Gold</span>{' '}
              Net <strong>{formatWeight(stockFine.gold.netWeight)}</strong> →{' '}
              <strong>{formatWeight(stockFine.gold.fineWeight)} Fine (24K)</strong> · {formatINR(stockFine.gold.currentValue, 0)}
            </span>
            <span style={{ color: 'var(--border-strong)' }}>|</span>
            <span>
              <span className="badge badge-silver">Silver</span>{' '}
              Net <strong>{formatWeight(stockFine.silver.netWeight)}</strong> →{' '}
              <strong>{formatWeight(stockFine.silver.fineWeight)} Fine (999)</strong> · {formatINR(stockFine.silver.currentValue, 0)}
            </span>
          </div>
          <span>
            Total Fine Stock Value: <strong style={{ color: 'var(--gold-strong)' }}>{formatINR(stockFine.totalValue)}</strong>
          </span>
        </div>
      )}

      <div className="explorer-layout">
        {/* Left Folder Tree */}
        <aside className="folder-tree-panel" aria-label="Category folders tree">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', paddingInline: '0.4rem' }}>
            <strong style={{ fontSize: '0.84rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Folders
            </strong>
            <button type="button" className="btn btn-sm" onClick={() => openNewFolder(null)} title="Create top-level folder">
              <FolderPlus size={14} />
            </button>
          </div>
          <button
            type="button"
            className="tree-row"
            aria-current={currentFolderId === null ? 'true' : undefined}
            onClick={() => {
              setQuery('');
              setCurrentFolderId(null);
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
              <FolderOpen size={16} style={{ color: 'var(--gold)' }} />
              <span>All Stock</span>
            </span>
            <span className="tree-count">{totalRootCount}</span>
          </button>
          {renderTreeBranch(null, 0)}
        </aside>

        {/* Right Explorer Workspace */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', minWidth: 0 }}>
          {/* Breadcrumb + Search + View Switch */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', padding: '0.9rem' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center', justifyContent: 'space-between' }}>
              <div className="breadcrumb-bar" aria-label="Folder path">
                {currentFolderId !== null && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setCurrentFolderId(currentFolder?.parent_id ?? null)}
                    title="Go up one folder"
                  >
                    <ArrowLeft size={14} /> Up
                  </button>
                )}
                <button type="button" className="crumb-btn" onClick={() => setCurrentFolderId(null)}>
                  All Stock
                </button>
                {breadcrumbs.map((b) => (
                  <span key={b.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                    <ChevronRight size={14} style={{ color: 'var(--text-muted)' }} />
                    <button type="button" className="crumb-btn" onClick={() => setCurrentFolderId(b.id)}>
                      {b.name}
                    </button>
                  </span>
                ))}
              </div>

              <div className="tabs" role="tablist" aria-label="View layout">
                <button
                  type="button"
                  role="tab"
                  className="tab-btn"
                  aria-selected={viewMode === 'CARDS'}
                  onClick={() => setViewMode('CARDS')}
                >
                  <LayoutGrid size={14} style={{ verticalAlign: 'text-bottom' }} /> Cards
                </button>
                <button
                  type="button"
                  role="tab"
                  className="tab-btn"
                  aria-selected={viewMode === 'LIST'}
                  onClick={() => setViewMode('LIST')}
                >
                  <List size={14} style={{ verticalAlign: 'text-bottom' }} /> List
                </button>
              </div>
            </div>

            <search>
              <div className="search-bar">
                <div style={{ position: 'relative', flex: '1 1 240px' }}>
                  <Search size={16} style={{ position: 'absolute', insetInlineStart: 12, insetBlockStart: 12, color: 'var(--text-muted)' }} />
                  <input
                    type="search"
                    aria-label="Search across all folders"
                    placeholder="Search across all folders (Tag, Name, HUID)..."
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    style={{ inlineSize: '100%', paddingInlineStart: 36 }}
                  />
                </div>
                <select aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="IN_STOCK">In Stock</option>
                  <option value="SOLD">Sold</option>
                  <option value="ALL">All Statuses</option>
                </select>
              </div>
            </search>
          </div>

          {/* Subfolders inside current folder */}
          {!query.trim() && childFolders.length > 0 && (
            <section aria-label="Subfolders">
              <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
                Folders ({childFolders.length})
              </div>
              <div className="folder-grid">
                {childFolders.map((f) => (
                  <div key={f.id} className="folder-tile">
                    <button
                      type="button"
                      className="folder-open-btn"
                      onClick={() => setCurrentFolderId(f.id)}
                    >
                      <Folder
                        size={30}
                        fill={f.metal_group === 'SILVER' ? '#e2e8f0' : '#fde68a'}
                        color={f.metal_group === 'SILVER' ? '#64748b' : '#b47b09'}
                        style={{ flexShrink: 0 }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {f.name}
                        </div>
                        <div className="field-hint">
                          {f.total_count} item(s) · {formatWeight(f.total_net_weight)}
                        </div>
                      </div>
                    </button>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.3rem', borderTop: '1px solid var(--border)', paddingTop: '0.4rem' }}>
                      <button type="button" className="btn btn-sm" onClick={() => openRenameFolder(f)} title="Rename folder">
                        <Edit3 size={12} /> Rename
                      </button>
                      <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteFolder(f)} title="Delete folder">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Items inside current folder */}
          <section aria-label="Jewellery items">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                {query.trim()
                  ? `Search Results (${items.length})`
                  : currentFolder
                    ? `Items in "${currentFolder.name}" (${items.length})`
                    : `All Jewellery Items (${items.length})`}
              </span>
            </div>

            {items.length === 0 ? (
              <div className="card">
                <p className="page-subtitle" style={{ margin: 0 }}>
                  {childFolders.length > 0 && !currentFolderId
                    ? 'Select any folder above to browse items.'
                    : 'This folder is empty. Click "Add Item Here" or "New Folder" above.'}
                </p>
              </div>
            ) : viewMode === 'CARDS' ? (
              <div className="item-cards-grid">
                {items.map((it) => {
                  const folderObj = it.folder_id ? folderMap.get(it.folder_id) : null;
                  return (
                    <article key={it.id} className="item-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(it.id)}
                            onChange={() => toggleSelect(it.id)}
                          />
                          {it.tag_code}
                        </label>
                        <span className={`badge ${it.metal_group === 'SILVER' ? 'badge-silver' : 'badge-gold'}`}>
                          {it.metal_group} · {it.purity_percent}%
                        </span>
                      </div>

                      <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
                        {it.photo_path && <img src={it.photo_path} alt={it.name} className="photo-thumb" />}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: '1rem' }}>{it.name}</div>
                          <div className="field-hint">
                            {folderObj ? folderFullPath(folderObj) : it.category}
                            {it.huid ? ` · HUID: ${it.huid}` : ''}
                          </div>
                        </div>
                      </div>

                      <div style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: '0.35rem',
                        background: 'var(--bg-canvas)',
                        padding: '0.55rem 0.7rem',
                        borderRadius: 'var(--radius-sm)',
                        fontSize: '0.84rem',
                      }}>
                        <span>Qty: <strong>{it.quantity ?? 1} {it.unit === 'PAIR' ? `PAIR (${(it.quantity ?? 1) * 2} pcs)` : 'pcs'}</strong></span>
                        <span>Net: <strong>{formatWeight(it.net_weight)}</strong></span>
                        <span>MC: <strong>{it.making_type === 'PER_GRAM' ? `₹${it.making_value}/g` : `${it.making_value}%`}</strong></span>
                        <span className="field-hint">Gross: {formatWeight(it.gross_weight)}</span>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: 4 }}>
                        <span className={`badge ${it.status === 'IN_STOCK' ? 'badge-green' : 'badge-indigo'}`}>
                          {it.status}
                        </span>
                        <div style={{ display: 'flex', gap: '0.3rem' }}>
                          <button type="button" className="btn btn-sm" onClick={() => openMoveItem(it)} title="Move to folder">
                            <FolderInput size={14} />
                          </button>
                          <button type="button" className="btn btn-sm" onClick={() => setPrintTags([it])} title="Print tag">
                            <Barcode size={14} />
                          </button>
                          <button type="button" className="btn btn-sm" onClick={() => openEditItem(it)} title="Edit item">
                            <Edit3 size={14} />
                          </button>
                          <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteItem(it)} title="Delete item">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="card" style={{ padding: 0 }}>
                <div tabIndex={0} role="region" aria-label="Inventory items list" className="table-wrapper" style={{ border: 0 }}>
                  <table className="erp-table responsive-stack">
                    <thead>
                      <tr>
                        <th>Pick</th>
                        <th>Tag</th>
                        <th>Item & Folder</th>
                        <th className="num">Qty</th>
                        <th className="num">Net Wt</th>
                        <th className="num">Making</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((it) => {
                        const folderObj = it.folder_id ? folderMap.get(it.folder_id) : null;
                        return (
                          <tr key={it.id}>
                            <td data-label="Pick">
                              <input type="checkbox" checked={selectedIds.includes(it.id)} onChange={() => toggleSelect(it.id)} />
                            </td>
                            <th style={{ whiteSpace: 'nowrap' }}>{it.tag_code}</th>
                            <td data-label="Item">
                              <strong>{it.name}</strong>{' '}
                              <span className={`badge ${it.metal_group === 'SILVER' ? 'badge-silver' : 'badge-gold'}`}>
                                {it.metal_group} {it.purity_percent}%
                              </span>
                              <div className="field-hint">{folderObj ? folderFullPath(folderObj) : it.category} {it.huid ? `· ${it.huid}` : ''}</div>
                            </td>
                            <td data-label="Qty" className="num" style={{ whiteSpace: 'nowrap' }}><strong>{it.quantity ?? 1} {it.unit === 'PAIR' ? `PAIR (${(it.quantity ?? 1) * 2} pcs)` : 'pcs'}</strong></td>
                            <td data-label="Net Wt" className="num" style={{ whiteSpace: 'nowrap' }}><strong>{formatWeight(it.net_weight)}</strong></td>
                            <td data-label="Making" className="num" style={{ whiteSpace: 'nowrap' }}>
                              {it.making_type === 'PER_GRAM' ? `₹${it.making_value}/g` : `${it.making_value}%`}
                            </td>
                            <td data-label="Status">
                              <span className={`badge ${it.status === 'IN_STOCK' ? 'badge-green' : 'badge-indigo'}`}>{it.status}</span>
                            </td>
                            <td data-label="Actions">
                              <div style={{ display: 'flex', gap: '0.25rem', whiteSpace: 'nowrap' }}>
                                <button type="button" className="btn btn-sm" onClick={() => openMoveItem(it)} title="Move to folder"><FolderInput size={14} /></button>
                                <button type="button" className="btn btn-sm" onClick={() => setPrintTags([it])} title="Print tag"><Barcode size={14} /></button>
                                <button type="button" className="btn btn-sm" onClick={() => openEditItem(it)} title="Edit"><Edit3 size={14} /></button>
                                <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteItem(it)} title="Delete"><Trash2 size={14} /></button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Add / Edit Item Dialog */}
      <dialog ref={itemDialogRef} aria-labelledby="inv-modal-title">
        <div className="dialog-header">
          <h1 id="inv-modal-title">{editingItem ? `Edit Item (${editingItem.tag_code})` : 'Add New Jewellery Item'}</h1>
          <button type="button" className="btn btn-sm" onClick={() => itemDialogRef.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={saveItem}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="inv-name">Item Name *</label>
                <input
                  id="inv-name"
                  required
                  autofocus
                  value={itemForm.name}
                  onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                  placeholder="e.g. 22K Lotus Necklace"
                />
              </div>
              <div className="field">
                <label htmlFor="inv-folder">Folder / Category</label>
                <select
                  id="inv-folder"
                  value={itemForm.folder_id}
                  onChange={(e) => setItemForm({ ...itemForm, folder_id: e.target.value })}
                >
                  <option value="">Unfiled (Root)</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>{folderFullPath(f)}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="inv-tag">Tag / Barcode (auto if blank)</label>
                <input
                  id="inv-tag"
                  value={itemForm.tag_code}
                  onChange={(e) => setItemForm({ ...itemForm, tag_code: e.target.value })}
                  placeholder="Auto e.g. GLD-1007"
                />
              </div>
              <div className="field">
                <label htmlFor="inv-metal">Metal & Purity Preset *</label>
                <select id="inv-metal" value={itemForm.metal_code} onChange={(e) => handleMetalChange(e.target.value)}>
                  {rates.map((r) => (
                    <option key={r.metal_code} value={r.metal_code}>{r.metal_label}</option>
                  ))}
                  <option value="CUSTOM_GOLD">Custom Gold Purity (Manual %)</option>
                  <option value="CUSTOM_SILVER">Custom Silver Purity (Manual %)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="inv-purity">Manual Purity (%) *</label>
                <input
                  id="inv-purity"
                  type="number"
                  step="0.01"
                  required
                  value={itemForm.purity_percent}
                  onChange={(e) => setItemForm({ ...itemForm, purity_percent: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="inv-qty">Quantity (pcs) *</label>
                <input
                  id="inv-qty"
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={itemForm.quantity}
                  onChange={(e) => setItemForm({ ...itemForm, quantity: e.target.value })}
                />
                <span className="field-hint">For bulk lots e.g. 8 pcs · 30g</span>
              </div>
              <div className="field">
                <label htmlFor="inv-huid">HUID Code</label>
                <input
                  id="inv-huid"
                  value={itemForm.huid}
                  onChange={(e) => setItemForm({ ...itemForm, huid: e.target.value.toUpperCase() })}
                />
              </div>
              <div className="field">
                <label htmlFor="inv-gross" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                  <span>Total Gross Weight (g) *</span>
                  <ScaleReadButton
                    baudRate={settings?.scaleBaudRate || 9600}
                    notify={notify}
                    onWeight={(g) => setItemForm((prev) => ({ ...prev, gross_weight: String(g) }))}
                  />
                </label>
                <input
                  id="inv-gross"
                  type="number"
                  step="0.001"
                  required
                  value={itemForm.gross_weight}
                  onChange={(e) => setItemForm({ ...itemForm, gross_weight: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="inv-stone">Stone Weight (g)</label>
                <input
                  id="inv-stone"
                  type="number"
                  step="0.001"
                  value={itemForm.stone_weight}
                  onChange={(e) => setItemForm({ ...itemForm, stone_weight: e.target.value })}
                />
                <span className="field-hint">Net Wt: <strong>{netPreview.toFixed(3)} g</strong></span>
              </div>
              <div className="field">
                <label htmlFor="inv-photo">
                  Item Photo (Optional)
                  <InfoTip text="Attach a clear photo from your phone or PC. Stored locally and mirrored inside your backup folder." />
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                  {itemForm.photo_path && (
                    <img src={itemForm.photo_path} alt="Jewellery item preview" className="photo-thumb-lg" />
                  )}
                  <input
                    id="inv-photo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        const dataUrl = await resizeImageToDataUrl(file);
                        const up = await api('/api/uploads/photo', { method: 'POST', body: JSON.stringify({ dataUrl, label: itemForm.name || 'stock' }) });
                        setItemForm((prev) => ({ ...prev, photo_path: up.path }));
                        notify('Item photo uploaded!');
                      } catch (err) {
                        notify(err.message);
                      }
                    }}
                  />
                  {itemForm.photo_path && (
                    <button type="button" className="btn btn-sm btn-danger" onClick={() => setItemForm((prev) => ({ ...prev, photo_path: '' }))}>Remove</button>
                  )}
                </div>
              </div>
              <div className="field">
                <label htmlFor="inv-mtype">Making Charge Mode</label>
                <select id="inv-mtype" value={itemForm.making_type} onChange={(e) => setItemForm({ ...itemForm, making_type: e.target.value })}>
                  <option value="PERCENT">Percentage (% on Gold Value)</option>
                  <option value="PER_GRAM">Per Gram (₹/g on Silver/Net Wt)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="inv-mval">Making ({itemForm.making_type === 'PER_GRAM' ? '₹/g' : '%'})</label>
                <input
                  id="inv-mval"
                  type="number"
                  step="0.01"
                  required
                  value={itemForm.making_value}
                  onChange={(e) => setItemForm({ ...itemForm, making_value: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="inv-buyrate">Bought @ Rate (₹/10g)</label>
                <input
                  id="inv-buyrate"
                  type="number"
                  step="1"
                  value={itemForm.purchase_rate_per_10g}
                  onChange={(e) => setItemForm({ ...itemForm, purchase_rate_per_10g: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="inv-buydate">Purchase Date</label>
                <input
                  id="inv-buydate"
                  type="date"
                  value={itemForm.purchase_date}
                  onChange={(e) => setItemForm({ ...itemForm, purchase_date: e.target.value })}
                />
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => itemDialogRef.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">{editingItem ? 'Save Changes' : 'Add to Stock'}</button>
          </div>
        </form>
      </dialog>

      {/* New / Rename Folder Dialog */}
      <dialog ref={folderDialogRef} aria-labelledby="fld-modal-title">
        <div className="dialog-header">
          <h1 id="fld-modal-title">{editingFolder ? `Rename Folder "${editingFolder.name}"` : 'Create New Category Folder'}</h1>
          <button type="button" className="btn btn-sm" onClick={() => folderDialogRef.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={saveFolder}>
          <div className="dialog-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="fld-name">Folder Name *</label>
                <input
                  id="fld-name"
                  required
                  autofocus
                  value={folderForm.name}
                  onChange={(e) => setFolderForm({ ...folderForm, name: e.target.value })}
                  placeholder="e.g. Bridal Sets, Mangalsutra, Anklets"
                />
              </div>
              {!editingFolder && (
                <div className="field">
                  <label htmlFor="fld-parent">Create Inside (Parent Folder)</label>
                  <select
                    id="fld-parent"
                    value={folderForm.parent_id}
                    onChange={(e) => setFolderForm({ ...folderForm, parent_id: e.target.value })}
                  >
                    <option value="">Top-Level (All Stock)</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>{folderFullPath(f)}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="field">
                <label htmlFor="fld-metal">Metal Tag Color</label>
                <select
                  id="fld-metal"
                  value={folderForm.metal_group}
                  onChange={(e) => setFolderForm({ ...folderForm, metal_group: e.target.value })}
                >
                  <option value="ALL">General / Mixed</option>
                  <option value="GOLD">Gold Folder</option>
                  <option value="SILVER">Silver Folder</option>
                </select>
              </div>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => folderDialogRef.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">{editingFolder ? 'Save Folder' : 'Create Folder'}</button>
          </div>
        </form>
      </dialog>

      {/* Move Item Dialog */}
      <dialog ref={moveDialogRef} aria-labelledby="mv-modal-title">
        <div className="dialog-header">
          <h1 id="mv-modal-title">Move "{movingItem?.name}" to Folder</h1>
          <button type="button" className="btn btn-sm" onClick={() => moveDialogRef.current?.close()}><X size={16} /> Close</button>
        </div>
        <form onSubmit={saveMoveItem}>
          <div className="dialog-body">
            <div className="field">
              <label htmlFor="mv-target">Destination Folder</label>
              <select
                id="mv-target"
                autofocus
                value={moveTargetFolderId}
                onChange={(e) => setMoveTargetFolderId(e.target.value)}
              >
                <option value="">Unfiled (Root)</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>{folderFullPath(f)}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={() => moveDialogRef.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary">Move Item</button>
          </div>
        </form>
      </dialog>

      <BarcodeTagModal items={printTags} shopName={settings?.shopName} onClose={() => setPrintTags(null)} />
      <AddReceiveStockModal
        open={unifiedOpen}
        defaultSource="OPENING"
        defaultFolderId={currentFolderId || ''}
        rates={rates}
        settings={settings}
        folders={folders}
        suppliers={suppliersList}
        karigars={karigarsList}
        onSuppliersChange={setSuppliersList}
        onKarigarsChange={setKarigarsList}
        onSaved={() => { loadFolders(); loadItems(); }}
        onClose={() => setUnifiedOpen(false)}
        notify={notify}
      />
    </div>
  );
}
