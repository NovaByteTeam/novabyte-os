function isLikelyBase64(value) {
  return value.length > 0
    && value.length % 4 === 0
    && /^[A-Za-z0-9+/]+={0,2}$/.test(value);
}

export function normalizeMediaBytes(raw) {
  if (!raw) return null;
  if (raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) return raw;

  if (typeof raw === 'string') {
    if (isLikelyBase64(raw)) {
      try {
        if (typeof Uint8Array.fromBase64 === 'function') {
          return Uint8Array.fromBase64(raw);
        }
        const binary = atob(raw);
        return Uint8Array.from(binary, character => character.charCodeAt(0));
      } catch {
        return new TextEncoder().encode(raw);
      }
    }
    return new TextEncoder().encode(raw);
  }

  if (typeof raw === 'object') {
    const keys = Object.keys(raw).filter(key => /^(0|[1-9]\d*)$/.test(key));
    if (keys.length === 0) return null;
    keys.sort((left, right) => Number(left) - Number(right));
    return Uint8Array.from(keys.map(key => raw[key] ?? 0));
  }

  return null;
}
