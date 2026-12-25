import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, MessageCircle, Send, X } from 'lucide-react';
import { formatWhatsAppPhone } from '../utils/format.js';

export default function WhatsAppModal({ target, onClose, notify }) {
  const dialogRef = useRef(null);
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (target) {
      setPhone(target.phone || '');
      setMessage(target.message || '');
      setCopied(false);
      if (dialogRef.current && !dialogRef.current.open) {
        dialogRef.current.showModal();
      }
    } else if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
  }, [target]);

  if (!target) return null;

  const cleanPhone = formatWhatsAppPhone(phone);
  const encodedText = encodeURIComponent(message);
  const desktopAppUrl = cleanPhone
    ? `whatsapp://send?phone=${cleanPhone}&text=${encodedText}`
    : `whatsapp://send?text=${encodedText}`;
  const webUrl = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodedText}`
    : `https://wa.me/?text=${encodedText}`;

  function handleClose() {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
      dialogRef.current.close();
    }
    onClose();
  }

  function openUrl(url) {
    if (window.electronAPI?.openExternal) {
      window.electronAPI.openExternal(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      notify?.('Message copied to clipboard!');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify?.('Select and copy the message text above.');
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="wa-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
    >
      <div className="dialog-header">
        <h1 id="wa-modal-title">
          <MessageCircle size={18} style={{ verticalAlign: 'text-bottom', color: '#15803d' }} /> Message Customer on WhatsApp
        </h1>
        <button type="button" className="btn btn-sm" onClick={handleClose}>
          <X size={16} /> Close
        </button>
      </div>

      <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="wa-cname">Customer</label>
            <input id="wa-cname" value={target.name || 'Customer'} readOnly style={{ background: 'var(--bg-subtle)' }} />
          </div>
          <div className="field">
            <label htmlFor="wa-phone">WhatsApp Mobile Number *</label>
            <input
              id="wa-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="10-digit mobile e.g. 9829111222"
            />
            <span className="field-hint">
              {cleanPhone ? `Sending to +${cleanPhone}` : 'Enter 10-digit number (auto-adds +91)'}
            </span>
          </div>
        </div>

        {Array.isArray(target.templates) && target.templates.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-muted)' }}>Quick Templates:</span>
            {target.templates.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                className="btn btn-sm"
                onClick={() => setMessage(tpl.text)}
              >
                {tpl.label}
              </button>
            ))}
          </div>
        )}

        <div className="field">
          <label htmlFor="wa-msg">Message Text</label>
          <textarea
            id="wa-msg"
            rows={7}
            autofocus
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>
      </div>

      <div className="dialog-footer" style={{ flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <button type="button" className="btn" onClick={copyMessage}>
          {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copied' : 'Copy Text'}
        </button>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={() => openUrl(webUrl)}>
            <ExternalLink size={16} /> Open WhatsApp Web
          </button>
          <button type="button" className="btn btn-emerald" onClick={() => openUrl(desktopAppUrl)}>
            <Send size={16} /> Send via WhatsApp Desktop
          </button>
        </div>
      </div>
    </dialog>
  );
}
