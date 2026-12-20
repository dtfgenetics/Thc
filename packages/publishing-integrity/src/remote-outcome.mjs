// Transport adapters must explicitly attest that a failed write did not land.
export function classifyPutResult(result) {
  if (!result || typeof result !== 'object') return 'uncertain';
  if (result.ok === true) return 'transport-confirmed';
  if (result.ok !== false || result.uncertain !== false) return 'uncertain';
  if (!Object.hasOwn(result, 'error')) return 'uncertain';
  return result.retryable === true ? 'definitive-retryable' : 'definitive-failure';
}

// An exception alone cannot establish whether transmission occurred.
export function classifyPutException() {
  return 'uncertain';
}

export function isVerified(result, expectedHash, expectedSize) {
  return typeof expectedHash === 'string' &&
    /^[a-f0-9]{64}$/.test(expectedHash) &&
    Number.isSafeInteger(expectedSize) && expectedSize >= 0 &&
    result?.ok === true &&
    result.actualHash === expectedHash &&
    result.actualSize === expectedSize;
}
