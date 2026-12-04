import { useMemo, useRef, useState } from 'react'
import { BookMarked, Download, FileUp, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useValueLibrary, setLibrary, resetLibrary } from '../lib/valueLibraryStore.js'
import { stripCopy } from '../lib/valueLibrary.js'
import { parseXsdModel } from '../lib/vmf/hybrid.js'
import { parseVmfText } from '../lib/vmf/vmfParser.js'
import { allElements } from '../lib/vmf/vmfSample.js'
import { defaultValue } from '../lib/xsd/sampleGenerator.js'
import { makeRng } from '../lib/xsd/patternGen.js'
import { downloadBlob } from '../lib/download.js'

const inputCls = 'rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-900'
const btn = 'inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-600'

// one editable row: edits are kept locally and saved when the field loses focus
function Row({ k, e, onSave, onDelete }) {
  const [key, setKey] = useState(k)
  const [vals, setVals] = useState(e.values.join('\n'))
  const [note, setNote] = useState(e.note || '')
  const commit = () => onSave(k, key.trim() || k, vals.split('\n').filter((x) => x !== ''), note)
  return (
    <tr className="border-t border-slate-200 align-top dark:border-slate-700">
      <td className="p-2"><input className={`${inputCls} w-56 font-mono text-xs`} value={key} onChange={(x) => setKey(x.target.value)} onBlur={commit} aria-label="Name" /></td>
      <td className="p-2"><textarea className={`${inputCls} w-72 font-mono text-xs`} rows={Math.max(2, Math.min(6, vals.split('\n').length))} value={vals} onChange={(x) => setVals(x.target.value)} onBlur={commit} aria-label="Values, one per line" /></td>
      <td className="p-2"><input className={`${inputCls} w-64 text-xs`} value={note} onChange={(x) => setNote(x.target.value)} onBlur={commit} placeholder="note (optional)" aria-label="Note" /></td>
      <td className="p-2"><button onClick={() => onDelete(k)} className="rounded p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30" aria-label={`Delete ${k}`}><Trash2 size={15} /></button></td>
    </tr>
  )
}

export default function ValueLibraryPage() {
  const lib = useValueLibrary()
  const [filter, setFilter] = useState('')
  const [found, setFound] = useState(null)
  const [msg, setMsg] = useState('')
  const importRef = useRef(null)

  const update = (group, oldKey, newKey, values, note) => {
    const next = { ...lib, [group]: { ...lib[group] } }
    if (newKey !== oldKey) delete next[group][oldKey]
    next[group][newKey] = { values, note }
    setLibrary(next)
  }
  const remove = (group, key) => { const g = { ...lib[group] }; delete g[key]; setLibrary({ ...lib, [group]: g }) }
  const add = (group, key = 'NewEntry', values = []) => {
    let k = key, i = 2
    while (lib[group][k]) k = `${key}${i++}`
    setLibrary({ ...lib, [group]: { ...lib[group], [k]: { values, note: '' } } })
  }
  const exportJson = () => downloadBlob('value-library.json', JSON.stringify(lib, null, 2), 'application/json')
  const importJson = async (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try { setLibrary(JSON.parse(await f.text())); setMsg(`Imported ${f.name}.`) } catch (err) { setMsg(`Could not import: ${err.message}`) }
  }

  // list the data types of an XSD or VMF so they can be added with a suggested value
  const discover = async (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      const text = await f.text()
      const root = text.includes('<externalmessage') ? parseVmfText(text).model.root : parseXsdModel(text).root
      const types = new Map()
      const note = (typeName, simple) => {
        if (!simple) return
        const key = stripCopy(typeName) || simple.builtin
        const t = types.get(key) || { key, builtin: simple.builtin, count: 0, simple }
        t.count++
        types.set(key, t)
      }
      const walkEls = (n) => { for (const x of allElements({ root: n })) { if (!(x.children || []).length) note(x.typeName, x.simple); for (const a of x.attrs || []) note(a.typeName, a.simple) } }
      walkEls(root)
      setFound({ file: f.name, list: [...types.values()].sort((a, b) => b.count - a.count) })
    } catch (err) { setMsg(`Could not read ${f.name}: ${err.message}`) }
  }
  const addFound = (t) => add('types', t.key, [String(defaultValue(t.simple, t.key, makeRng(1), [], t.key))])

  const match = (k) => !filter || k.toLowerCase().includes(filter.toLowerCase())
  const missing = useMemo(() => (found ? found.list.filter((t) => !lib.types[t.key]) : []), [found, lib])

  const table = (group, title, hint) => (
    <section className="mt-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-100">{title}</h2>
        <button onClick={() => add(group)} className={btn}><Plus size={14} /> Add</button>
        <span className="text-xs text-slate-500">{hint}</span>
      </div>
      <div className="mt-2 overflow-auto rounded-xl border border-slate-200 dark:border-slate-700">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-100 dark:bg-slate-800"><tr><th className="p-2">{group === 'types' ? 'Type name' : 'Field name or path'}</th><th className="p-2">Sample values (one per line)</th><th className="p-2">Note</th><th className="p-2" /></tr></thead>
          <tbody>
            {Object.entries(lib[group]).filter(([k]) => match(k)).map(([k, e]) => (
              <Row key={`${group}:${k}:${e.values.join('|')}:${e.note}`} k={k} e={e} onSave={(ok, nk, v, n) => update(group, ok, nk, v, n)} onDelete={(kk) => remove(group, kk)} />
            ))}
            {!Object.keys(lib[group]).length && <tr><td colSpan="4" className="p-3 text-slate-500">Nothing here yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  )

  return (
    <div className="px-6 py-8">
      <div className="mx-auto max-w-6xl">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-800 dark:text-slate-100"><BookMarked className="text-brand-600" /> Value Library</h1>
        <p className="mt-1 text-sm text-slate-500">
          Sample values per data type and per field. Every generator (Schema to Sample, Scenario Pack, VMF to Sample) uses them instead of values made up from a pattern, so
          dateTime and ISODateTime, for example, can each have their own correct format. The most specific entry wins: field name or path, then type name (wildcards like
          <code> *Max35Text</code> work), then built-in type. A value that does not fit the schema's pattern, length or enumeration is skipped. With several values, they rotate per sample number.
          A client base sample, when loaded, still takes priority. Changes save automatically in this browser.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input className={`${inputCls} w-56`} placeholder="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <button onClick={exportJson} className={btn}><Download size={14} /> Export JSON</button>
          <button onClick={() => importRef.current?.click()} className={btn}><FileUp size={14} /> Import JSON</button>
          <input ref={importRef} type="file" accept=".json" className="hidden" onChange={importJson} />
          <label className={`${btn} cursor-pointer`}><FileUp size={14} /> Find types in an XSD / VMF<input type="file" accept=".xsd,.xml,.vmf" className="hidden" onChange={discover} /></label>
          <button onClick={() => { if (window.confirm('Replace the library with the starter set? Your entries will be lost.')) { resetLibrary(); setMsg('Reset to the starter set.') } }} className={btn}><RotateCcw size={14} /> Reset to starter set</button>
        </div>
        {msg && <p className="mt-2 text-xs text-slate-500">{msg}</p>}

        {found && (
          <div className="mt-4 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-700">
            <b>{found.file}</b>: {found.list.length} data types, {missing.length} not in the library yet. Click one to add it with a suggested value.
            <div className="mt-2 flex flex-wrap gap-1.5">
              {missing.map((t) => (
                <button key={t.key} onClick={() => addFound(t)} className="rounded-full border border-slate-300 px-2 py-0.5 hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800" title={`${t.builtin} · used by ${t.count} field(s)`}>+ {t.key} <span className="text-slate-500">({t.count})</span></button>
              ))}
              {!missing.length && <span className="text-slate-500">All types are already in the library.</span>}
            </div>
          </div>
        )}

        {table('types', 'Data types', 'Type name as it appears in the XSD or VMF (e.g. ISODateTime), a wildcard (*Max35Text), or a built-in type (dateTime, decimal).')}
        {table('fields', 'Specific fields', 'Element or attribute name (Nm) or path ending (Dbtr/Nm). Overrides the type entry.')}
      </div>
    </div>
  )
}
