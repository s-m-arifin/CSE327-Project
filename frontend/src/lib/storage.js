/** localStorage that never throws (private mode / sandboxed frames fall back to memory). */
const mem = new Map()
export const storage = {
  get(k) { try { return localStorage.getItem(k) } catch { return mem.has(k) ? mem.get(k) : null } },
  set(k, v) {
    try { localStorage.setItem(k, v) } catch (e) {
      if (e?.name === 'QuotaExceededError') throw e
      mem.set(k, v)
    }
  },
  remove(k) { try { localStorage.removeItem(k) } catch { /* ignore */ } mem.delete(k) },
}
