import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/client.js'

/** Subscribes (OBSERVER) to auth changes from the singleton client. */
export function useAuth() {
  const [user, setUser] = useState(api.user)
  useEffect(() => api.authEvents.on('change', setUser), [])
  return user
}

let metaPromise = null
export function useMeta() {
  const [meta, setMeta] = useState(null)
  useEffect(() => {
    let live = true
    metaPromise ||= api.get('/meta').catch((e) => { metaPromise = null; throw e })
    metaPromise.then((m) => live && setMeta(m)).catch(() => {})
    return () => { live = false }
  }, [])
  return meta
}
export const reloadMeta = () => { metaPromise = null }

export function useFetch(path, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null })
  const load = useCallback(() => {
    if (!path) { setState({ data: null, loading: false, error: null }); return Promise.resolve() }
    setState((s) => ({ ...s, loading: true, error: null }))
    return api.get(path)
      .then((data) => setState({ data, loading: false, error: null }))
      .catch((error) => setState({ data: null, loading: false, error }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps])
  useEffect(() => { load() }, [load])
  return { ...state, reload: load }
}
