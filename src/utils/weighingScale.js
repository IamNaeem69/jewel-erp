// Web Serial API reader & parser for jewellery USB / RS-232 weighing scales

export function parseScaleWeight(rawLine) {
  const text = String(rawLine || '').trim();
  if (!text) return null;
  // Matches formats like: "ST,GS,+ 12.345 g", "WT: 10.500g", "0012.34", "12.345 ct"
  const match = text.match(/([+-]?\s*\d+(?:\.\d+)?)\s*(kg|g|gm|gms|mg|ct)?/i);
  if (!match) return null;
  const num = Number(match[1].replace(/\s+/g, ''));
  if (!Number.isFinite(num) || num < 0) return null;
  const unit = (match[2] || 'g').toLowerCase();
  if (unit === 'kg') return Math.round(num * 1000 * 1000) / 1000;
  if (unit === 'mg') return Math.round((num / 1000) * 1000) / 1000;
  if (unit === 'ct') return Math.round((num * 0.2) * 1000) / 1000;
  return Math.round(num * 1000) / 1000;
}

export function isWebSerialSupported() {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export async function readSingleScaleWeight(baudRate = 9600, timeoutMs = 4500) {
  if (!isWebSerialSupported()) {
    throw new Error('Live USB/Serial reading requires Google Chrome or Microsoft Edge on desktop. Use Simulator to test right now.');
  }
  const port = await navigator.serial.requestPort();
  await port.open({ baudRate: Number(baudRate) || 9600 });
  const decoder = new TextDecoderStream();
  const closedPromise = port.readable.pipeTo(decoder.writable).catch(() => {});
  const reader = decoder.readable.getReader();
  let buffer = '';
  const timer = setTimeout(() => {
    reader.cancel().catch(() => {});
  }, timeoutMs);

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value || '';
      const lines = buffer.split(/[\r\n]+/);
      for (const line of lines) {
        if (line.trim().length < 2) continue;
        const parsed = parseScaleWeight(line);
        if (parsed !== null) {
          clearTimeout(timer);
          await reader.cancel().catch(() => {});
          await closedPromise;
          await port.close().catch(() => {});
          return { weight: parsed, raw: line.trim() };
        }
      }
      if (buffer.length > 256) buffer = buffer.slice(-128);
    }
    throw new Error('No stable weight reading received from the scale.');
  } finally {
    clearTimeout(timer);
    try { reader.releaseLock(); } catch { /* ignore */ }
    try { await port.close(); } catch { /* ignore */ }
  }
}
