// Value library: editable sample values per data type and per field, so samples use formats that really fit
// (e.g. dateTime and ISODateTime can have different value formats) instead of values made up from a pattern.
//
//   { version: 1,
//     types:  { "ISODateTime": { values: ["2026-11-14T10:00:00Z"], note: "" }, "*Max35Text": {...}, "decimal": {...} },
//     fields: { "Nm": { values: [...] }, "Dbtr/Nm": { values: [...] } } }
//
// A key may use * as a wildcard ("*Max35Text"). A fields key with / matches the end of the element path.
// Lookup order for one field: fields (longest key first) -> types (exact type name, wildcard, then the built-in type such as dateTime).
// The first entry that has a value fitting the schema's facets is used; with several values they rotate per sample number.
import { tagPathOf } from './xsd/baseProfile.js'

export const stripCopy = (t) => String(t || '').replace(/---copy\d*$/i, '').trim()
const entry = (values, note = '') => ({ values, note })

export const STARTER_LIBRARY = {
  version: 1,
  types: {
    dateTime: entry(['2026-11-14T10:00:00Z'], 'xs:dateTime'),
    ISODateTime: entry(['2026-11-14T10:00:00Z'], 'ISO 20022 date-time; add variants such as 2026-11-14T10:00:00+01:00 if your scheme needs them'),
    date: entry(['2026-11-14'], 'xs:date'),
    ISODate: entry(['2026-11-14']),
    time: entry(['10:00:00'], 'xs:time'),
    decimal: entry(['15250.00']),
    boolean: entry(['true']),
    ActiveCurrencyCode: entry(['EUR', 'USD', 'GBP']),
    ActiveOrHistoricCurrencyCode: entry(['EUR', 'USD', 'GBP']),
    CountryCode: entry(['DE', 'US', 'GB', 'FR']),
    BICFIDec2014Identifier: entry(['DEUTDEFFXXX', 'DEUTDEFF']),
    AnyBICDec2014Identifier: entry(['DEUTDEFFXXX']),
    IBAN2007Identifier: entry(['DE89370400440532013000', 'GB82WEST12345698765432']),
    UUIDv4Identifier: entry(['97ed4827-7b6f-4491-a06f-b548d5a7512d']),
  },
  fields: {},
}

// accepts the full format, or shorthand: { types: { X: ["a", "b"] } } / { X: "a" }; drops anything unusable
export function normalizeLibrary(raw) {
  const out = { version: 1, types: {}, fields: {} }
  const take = (src, dst) => {
    for (const [k, v] of Object.entries(src || {})) {
      const key = String(k).trim()
      if (!key) continue
      const vals = Array.isArray(v) ? v : typeof v === 'string' || typeof v === 'number' ? [v] : Array.isArray(v?.values) ? v.values : typeof v?.values === 'string' ? [v.values] : []
      const values = vals.map((x) => String(x)).filter((x) => x !== '')
      dst[key] = { values, note: typeof v?.note === 'string' ? v.note : '' }
    }
  }
  if (raw && typeof raw === 'object') { take(raw.types, out.types); take(raw.fields, out.fields) }
  return out
}

const globRe = (k) => new RegExp(`^${k.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`)

// -> [{ source, values }] most specific first. q = { typeName, name, where (element id), builtin }
export function libraryGroups(lib, q) {
  if (!lib) return []
  const groups = []
  const push = (source, e) => { if (e?.values?.length) groups.push({ source, values: e.values }) }
  const path = q.where ? tagPathOf(q.where) : ''
  const fk = Object.keys(lib.fields || {}).sort((a, b) => b.length - a.length)
  for (const k of fk) {
    const hit = k === q.name || (k.includes('/') && !k.includes('*') && (path === `/${k}` || path.endsWith(`/${k}`))) || (k.includes('*') && globRe(k).test(k.includes('/') ? path : q.name || ''))
    if (hit) push(`field ${k}`, lib.fields[k])
  }
  const t = stripCopy(q.typeName)
  const tk = Object.keys(lib.types || {})
  if (t) {
    if (lib.types[t]) push(`type ${t}`, lib.types[t])
    else if (lib.types[q.typeName]) push(`type ${q.typeName}`, lib.types[q.typeName])
    for (const k of tk.filter((x) => x.includes('*')).sort((a, b) => b.length - a.length)) if (globRe(k).test(t)) push(`type ${k}`, lib.types[k])
  }
  if (q.builtin && q.builtin !== t && lib.types[q.builtin]) push(`type ${q.builtin}`, lib.types[q.builtin])
  return groups
}
