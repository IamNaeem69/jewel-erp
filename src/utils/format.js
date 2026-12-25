export function formatINR(amount, decimals = 2) {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
}

export function formatWeight(grams) {
  const num = Number(grams) || 0;
  return `${num.toFixed(3)} g`;
}

export function todayLocalDate() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDate(iso) {
  if (!iso) return '—';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`) : new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function numberToWordsINR(amount) {
  const num = Math.round(Number(amount) || 0);
  if (num === 0) return 'Zero Rupees Only';

  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function twoDigits(n) {
    if (n < 20) return ones[n];
    return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
  }

  function threeDigits(n) {
    if (n === 0) return '';
    if (n < 100) return twoDigits(n);
    return ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + twoDigits(n % 100) : '');
  }

  let rem = num;
  const crore = Math.floor(rem / 10000000);
  rem %= 10000000;
  const lakh = Math.floor(rem / 100000);
  rem %= 100000;
  const thousand = Math.floor(rem / 1000);
  rem %= 1000;

  const parts = [];
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rem) parts.push(threeDigits(rem));

  return `Rupees ${parts.join(' ')} Only`;
}

export function getOwnerToken() {
  try {
    return sessionStorage.getItem('jewelflow_owner_token') || '';
  } catch {
    return '';
  }
}

export function setOwnerToken(token) {
  try {
    if (token) sessionStorage.setItem('jewelflow_owner_token', token);
    else sessionStorage.removeItem('jewelflow_owner_token');
  } catch {
    // ignore storage errors
  }
}

export async function api(url, options = {}) {
  const token = getOwnerToken();
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { 'X-Owner-Token': token } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export function resizeImageToDataUrl(file, maxDim = 960, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function buildBarcodeBars(code = '') {
  const str = String(code || 'TAG-0001');
  const bars = [];
  let x = 2;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    const w1 = (ch % 3) + 1;
    const g1 = ((ch >> 2) % 2) + 1;
    const w2 = ((ch >> 4) % 2) + 1;
    bars.push({ x, w: w1 });
    x += w1 + g1;
    bars.push({ x, w: w2 });
    x += w2 + 1.5;
  }
  return { bars, width: Math.max(x + 2, 80) };
}

export function downloadCSV(filename, headers, rows) {
  const escape = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const lines = [
    headers.map(escape).join(','),
    ...rows.map((r) => r.map(escape).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function formatWhatsAppPhone(phone, defaultCountry = '91') {
  const digits = String(phone || '').replace(/\D/g, '').replace(/^0+/, '');
  if (!digits) return '';
  if (digits.length === 10) return `${defaultCountry}${digits}`;
  return digits;
}

export function computeBookedUntilDate(billDate, lockDays) {
  const days = Math.max(1, Math.min(365, parseInt(lockDays, 10) || 7));
  const base = billDate ? new Date(`${billDate}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return '';
  base.setDate(base.getDate() + days);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildRateLockPolicyText(lockDays, bookedUntilDate) {
  const days = Math.max(1, Math.min(365, parseInt(lockDays, 10) || 7));
  const untilLabel = bookedUntilDate ? ` (until ${formatDate(bookedUntilDate)})` : '';
  return `Rate Lock Policy: The metal rate booked on this slip will remain valid for ${days} day${days === 1 ? '' : 's'} only${untilLabel}. The customer must collect the order within this period; after expiry, the prevailing gold/silver rate on the actual date of delivery will apply.`;
}

export function buildBillWhatsAppText(bill, settings) {
  const shop = settings?.shopName || 'Our Jewellery Showroom';
  const isEst = bill.bill_type === 'ESTIMATE';
  const isBooking = bill.bill_type === 'ADVANCE_BOOKING';

  if (isBooking) {
    const lines = [
      `*${shop}*`,
      `Order Booking Slip: *${bill.bill_no}*`,
      `Date: ${formatDate(bill.bill_date)}`,
    ];
    if (bill.booked_until_date) {
      lines.push(`Rate Valid Until: *${formatDate(bill.booked_until_date)}* (${bill.rate_lock_days || 7} days)`);
    }
    lines.push(`Customer: ${bill.customer_name}`);
    if (Array.isArray(bill.items) && bill.items.length > 0) {
      lines.push('');
      lines.push('*Order Booked:*');
      for (const it of bill.items) {
        const rate10g = Math.round(Number(it.rate_per_gram) * 10);
        const qtyTag = Number(it.quantity) > 1 ? ` × ${it.quantity} pcs` : '';
        lines.push(
          `• ${it.item_name} (${Number(it.purity_percent)}%)${qtyTag} — Approx. ${Number(it.net_weight).toFixed(3)}g @ ${formatINR(it.rate_per_gram, 0)}/g (${formatINR(rate10g, 0)}/10g)`
        );
      }
    }
    lines.push('');
    const payList = Array.isArray(bill.payments) ? bill.payments : [];
    if (payList.length > 0) {
      lines.push('*Advance Payments Received:*');
      for (const p of payList) {
        lines.push(`• ${formatDate(p.payment_date)} — ${formatINR(p.amount)} (${p.payment_mode})${p.notes ? ` · ${p.notes}` : ''}`);
      }
    }
    if (Number(bill.old_gold_amount) > 0) {
      const label = (bill.oldGold?.[0]?.metal_group === 'SILVER' || /silver/i.test(bill.oldGold?.[0]?.item_desc || ''))
        ? 'Old Silver Deduction'
        : 'Old Gold Deduction';
      lines.push(`• ${label} (Advance): +${formatINR(bill.old_gold_amount)}`);
    }
    lines.push(`*Total Advance Paid:* ${formatINR(bill.total_paid)}`);
    lines.push('_Final weight, making charges & 3% GST will be adjusted at delivery._');
    lines.push('');
    lines.push(bill.notes?.trim() || buildRateLockPolicyText(bill.rate_lock_days || 7, bill.booked_until_date));
    lines.push('');
    lines.push('Thank you for choosing us!');
    return lines.join('\n');
  }

  const lines = [
    `*${shop}*`,
    isEst ? `Rough Estimate Slip: *${bill.bill_no}*` : `Tax Invoice: *${bill.bill_no}*`,
    `Date: ${formatDate(bill.bill_date)}`,
    `Customer: ${bill.customer_name}`,
  ];
  if (Array.isArray(bill.items) && bill.items.length > 0) {
    lines.push('');
    lines.push('*Items:*');
    for (const it of bill.items) {
      lines.push(`• ${it.item_name} (${Number(it.net_weight).toFixed(3)}g) — ${formatINR(it.line_total)}`);
    }
  }
  lines.push('');
  const finalBillAmt = Math.round((Number(bill.taxable_amount || 0) + Number(bill.cgst_amount || 0) + Number(bill.sgst_amount || 0) + Number(bill.igst_amount || 0)) * 100) / 100;
  const advAmt = Number(bill.paid_advance) || 0;
  const ogAmt = Number(bill.old_gold_amount) || 0;
  const yetToTake = Math.max(0, Math.round((finalBillAmt - advAmt - ogAmt) * 100) / 100);
  const paidNow = Math.round((Number(bill.paid_cash || 0) + Number(bill.paid_upi || 0) + Number(bill.paid_card || 0) + Number(bill.paid_bank || 0)) * 100) / 100;
  const hasDeductions = advAmt > 0 || ogAmt > 0;
  lines.push(`*Final Bill Amount:* ${formatINR(finalBillAmt)}`);
  if (advAmt > 0) {
    lines.push(`Advance Paid${bill.source_booking_no ? ` (${bill.source_booking_no})` : ''}: -${formatINR(advAmt)}`);
  }
  if (ogAmt > 0) {
    const label = (bill.oldGold?.[0]?.metal_group === 'SILVER' || /silver/i.test(bill.oldGold?.[0]?.item_desc || ''))
      ? 'Old Silver Deduction'
      : 'Old Gold Deduction';
    lines.push(`${label}: -${formatINR(ogAmt)}`);
  }
  if (hasDeductions) {
    lines.push(`*Yet to be Taken:* ${formatINR(yetToTake)}`);
  }
  if (Array.isArray(bill.advance_payments) && bill.advance_payments.length > 0) {
    lines.push(`_Advance Breakdown${bill.source_booking_no ? ` (${bill.source_booking_no})` : ''}:_`);
    for (const p of bill.advance_payments) {
      lines.push(`• ${formatDate(p.payment_date)} — ${formatINR(p.amount)} (${p.payment_mode})`);
    }
  }
  lines.push(`${hasDeductions ? 'Paid Now' : 'Paid'}: ${formatINR(hasDeductions ? paidNow : bill.total_paid)}`);
  if (Number(bill.balance_due) > 0) {
    lines.push(`*Balance Due:* ${formatINR(bill.balance_due)}`);
  }
  lines.push('');
  lines.push('Thank you for choosing us!');
  return lines.join('\n');
}
