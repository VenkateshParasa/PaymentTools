// XSD (+ MDR PDF or a rules JSON) -> { id, model, rulesFile, coverage }. Same steps as the Rules & Scenarios page.
import { parseXsdText, buildModel } from '../xsd/xsdParser.js'
import { generateSample } from '../xsd/sampleGenerator.js'
import { extractPdfPages, browserInflate } from '../mdrRules/pdfText.js'
import { extractAllMessages } from '../mdrRules/extractRules.js'
import { analyseCoverage } from '../mdrRules/coverage.js'
import { generateScenarios, scenarioCounts } from '../mdrRules/scenarios.js'
import { xmlToTree } from '../mdrRules/domXml.js'

export const messageIdOf = (ns) => (ns || '').match(/([a-z]+\.\d{3}\.\d{3}\.\d{2})$/)?.[1] || null

export async function loadInputs({ xsdFile, pdfFile, rulesJsonFile, onStatus = () => {} }) {
  if (!xsdFile) throw new Error('Choose the message XSD first.')
  onStatus('Reading the XSD…')
  const parsed = parseXsdText(await xsdFile.text())
  if (!parsed.ok) throw new Error(parsed.error)
  const model = buildModel(parsed.schema, parsed.roots[0])
  const id = messageIdOf(model.targetNamespace)
  if (!id) throw new Error('Could not read the message id (for example pacs.008.001.14) from the XSD namespace.')

  let rulesFile
  if (rulesJsonFile) {
    rulesFile = JSON.parse(await rulesJsonFile.text())
    if (rulesFile.message !== id) throw new Error(`The rules JSON is for ${rulesFile.message}, but the XSD is ${id}.`)
  } else {
    if (!pdfFile) throw new Error('Choose the MDR Part 2 PDF (or a rules JSON you downloaded earlier).')
    onStatus('Reading the PDF…')
    const pages = await extractPdfPages(await pdfFile.arrayBuffer(), browserInflate, (p) => onStatus(`Reading the PDF… ${Math.round(p * 100)}%`))
    rulesFile = extractAllMessages(pages, [id])[id]
    if (!rulesFile) throw new Error(`This PDF has no constraints section for ${id}. Use the MDR Part 2 PDF that matches the XSD version.`)
  }
  onStatus('Checking rules…')
  await new Promise((r) => setTimeout(r, 30))
  const plainXml = (mode) => generateSample(model, { mode }).xml
  let coverage = analyseCoverage(rulesFile, model, { plainXml, parseXml: xmlToTree })
  const sc = generateScenarios(rulesFile, model, coverage.rows)
  coverage = analyseCoverage(rulesFile, model, { plainXml, parseXml: xmlToTree, scenarioCounts: scenarioCounts(sc.rows) })
  return { id, model, rulesFile, coverage }
}

// ---- Scenario Pack inputs: structure from an XSD or a VMF; validations (rules) optional, from a VMF and/or the MDR PDF ----
import { parseXsdModel, attachVmfMeta, withDocumentRoot } from '../vmf/hybrid.js'
import { parseVmfText } from '../vmf/vmfParser.js'

// VMF paths start at the message element (/FICdtTrf/...), an XSD model starts at /Document/FICdtTrf/...
const normFor = (model, vmf) => {
  const prefix = `/${model.root.name}/${vmf.info.root}`
  return (p) => (p.startsWith(prefix) ? p.slice(model.root.name.length + 1) : p)
}

// o: { structure: 'xsd'|'vmf', structureFile, validations: bool, vmfRulesFile?, pdfFile?, rulesJsonFile?, onStatus? }
// -> { id, model (root <Document>), vmf|null, rulesFile|null, coverage|null, validations: 'none'|'VMF'|'MDR'|'VMF + MDR' }
export async function loadPackInputs(o) {
  const onStatus = o.onStatus || (() => {})
  if (!o.structureFile) throw new Error(`Choose the message ${o.structure === 'vmf' ? 'VMF' : 'XSD'} first.`)
  let model, vmf = null
  if (o.structure === 'vmf') {
    onStatus('Reading the VMF…')
    vmf = parseVmfText(await o.structureFile.text())
    model = withDocumentRoot(vmf.model) // samples start with <Document>, like the XSD-based ones
  } else {
    onStatus('Reading the XSD…')
    model = parseXsdModel(await o.structureFile.text())
    if (o.validations && o.vmfRulesFile) {
      onStatus('Reading the VMF rules…')
      vmf = parseVmfText(await o.vmfRulesFile.text())
      attachVmfMeta(model.root, vmf, normFor(model, vmf))
    }
  }
  const id = messageIdOf(model.targetNamespace) || (vmf?.info.standardName || '').match(/[a-z]+\.\d{3}\.\d{3}\.\d{2}/)?.[0] || null
  if (!o.validations) return { id, model, vmf: null, rulesFile: null, coverage: null, validations: 'none' }

  const wantMdr = !!(o.rulesJsonFile || o.pdfFile)
  if (!vmf && !wantMdr) throw new Error('Validations are on, so choose a VMF and/or the MDR Part 2 PDF (or a rules JSON), or turn validations off.')
  let rulesFile = null, coverage = null
  if (wantMdr) {
    if (!id) throw new Error('Could not read the message id (for example pacs.008.001.14) from the structure file, which the MDR rules need.')
    if (o.rulesJsonFile) {
      rulesFile = JSON.parse(await o.rulesJsonFile.text())
      if (rulesFile.message !== id) throw new Error(`The rules JSON is for ${rulesFile.message}, but the structure file is ${id}.`)
    } else {
      onStatus('Reading the PDF…')
      const pages = await extractPdfPages(await o.pdfFile.arrayBuffer(), browserInflate, (p) => onStatus(`Reading the PDF… ${Math.round(p * 100)}%`))
      rulesFile = extractAllMessages(pages, [id])[id]
      if (!rulesFile) throw new Error(`This PDF has no constraints section for ${id}${vmf ? ' (the VMF and the MDR can be different versions: use the matching MDR, or leave the PDF out to use the VMF rules only)' : ''}.`)
    }
    onStatus('Checking MDR rules…')
    await new Promise((r) => setTimeout(r, 30))
    const plainXml = (mode) => generateSample(model, { mode }).xml
    coverage = analyseCoverage(rulesFile, model, { plainXml, parseXml: xmlToTree })
    const sc = generateScenarios(rulesFile, model, coverage.rows)
    coverage = analyseCoverage(rulesFile, model, { plainXml, parseXml: xmlToTree, scenarioCounts: scenarioCounts(sc.rows) })
  }
  return { id, model, vmf, rulesFile, coverage, validations: vmf && rulesFile ? 'VMF + MDR' : vmf ? 'VMF' : 'MDR' }
}
