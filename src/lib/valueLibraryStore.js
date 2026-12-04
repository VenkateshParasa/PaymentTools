// Shared, persisted copy of the value library (browser localStorage) for every page.
import { useSyncExternalStore } from 'react'
import { STARTER_LIBRARY, normalizeLibrary } from './valueLibrary.js'

const KEY = 'pt-value-library'
const clone = (x) => JSON.parse(JSON.stringify(x))
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) return normalizeLibrary(JSON.parse(raw)) } catch { /* fall through to the starter set */ }
  return clone(STARTER_LIBRARY)
}
let lib = load()
const listeners = new Set()
export const getLibrary = () => lib
export function setLibrary(next) {
  lib = normalizeLibrary(next)
  try { localStorage.setItem(KEY, JSON.stringify(lib)) } catch { /* private mode: keep in memory only */ }
  listeners.forEach((l) => l())
}
export const resetLibrary = () => setLibrary(clone(STARTER_LIBRARY))
export const useValueLibrary = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, getLibrary)
