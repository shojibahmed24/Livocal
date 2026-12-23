import crypto from 'node:crypto';

// Cryptographic Tron TRC-20 Address Validation (Base58Check with 0x41 prefix and double SHA256 checksum)
export function validateTronAddress(addr) {
  if (!addr || typeof addr !== 'string' || addr.length !== 34 || !addr.startsWith('T')) return false;
  const bs58Alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let num = 0n;
  for (const char of addr) {
    const idx = bs58Alphabet.indexOf(char);
    if (idx === -1) return false;
    num = num * 58n + BigInt(idx);
  }
  let hex = num.toString(16);
  if (hex.length % 2 !== 0) hex = '0' + hex;
  const buf = Buffer.from(hex, 'hex');
  if (buf.length !== 25 || buf[0] !== 0x41) return false;
  const payload = buf.slice(0, 21);
  const check = buf.slice(21);
  const h1 = crypto.createHash('sha256').update(payload).digest();
  const h2 = crypto.createHash('sha256').update(h1).digest();
  return h2.slice(0, 4).equals(check);
}

// EVM / BSC BEP-20 Address Validation
export function validateBscAddress(addr) {
  return typeof addr === 'string' && /^0x[a-fA-F0-9]{40}$/.test(addr.trim());
}

// Binance Pay ID / Email Validation
export function validateBinancePayId(id) {
  if (!id || typeof id !== 'string') return false;
  const trimmed = id.trim();
  return /^\d{8,12}$/.test(trimmed) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}
