/** OBSERVER: tiny publish/subscribe helper used for auth changes and toasts. */
export class Emitter {
  #handlers = new Map()
  on(event, fn) {
    if (!this.#handlers.has(event)) this.#handlers.set(event, new Set())
    this.#handlers.get(event).add(fn)
    return () => this.#handlers.get(event).delete(fn)
  }
  emit(event, payload) {
    this.#handlers.get(event)?.forEach((fn) => fn(payload))
  }
}

export const toasts = new Emitter()
export const toast = (message, type = 'ok') => toasts.emit('toast', { message, type, id: Math.random() })

/** In-page replacement for window.confirm (blocked in sandboxed viewers). */
export const dialogs = new Emitter()
export const ask = (message, { okText = 'Delete', danger = true } = {}) =>
  new Promise((resolve) => dialogs.emit('ask', { message, okText, danger, resolve }))
