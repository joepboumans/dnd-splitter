// Reads the form fields of a PDF someone else made. The file is untrusted, so the field tree is walked here rather than
// with pdf-lib's form API, which follows loops in the tree and refuses some field types.
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFString } from 'pdf-lib'

export interface PdfField {
  /** The value as text: a checkbox holds "Off" or the name of its on state. */
  value: string
  /** The tooltip (`TU`). */
  tooltip: string
}

export interface PdfForm {
  /** By full name, such as `Attack.1.To Hit`. */
  fields: Map<string, PdfField>
  /** One entry of the document info, such as `Title`. */
  info(key: string): string | null
}

/** Throws whatever pdf-lib throws on a file that is no PDF, is damaged or is encrypted. */
export async function readPdfForm(bytes: Uint8Array): Promise<PdfForm> {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false })
  const info = pdf.context.lookup(pdf.context.trailerInfo.Info)
  return {
    fields: collectFields(pdf.catalog.lookup(PDFName.of('AcroForm'))),
    info: (key) => (info instanceof PDFDict && textOf(info.lookup(PDFName.of(key)))) || null,
  }
}

function collectFields(acroForm: unknown): Map<string, PdfField> {
  const fields = new Map<string, PdfField>()
  if (!(acroForm instanceof PDFDict)) return fields
  // Every dictionary is visited once, so a loop in the tree ends.
  const seen = new Set<PDFDict>()
  const pending: { dict: PDFDict; parent: string; inherited: string }[] = []
  const addAll = (kids: unknown, parent: string, inherited: string) => {
    if (!(kids instanceof PDFArray)) return
    for (let i = 0; i < kids.size(); i++) {
      const dict = kids.lookup(i)
      if (!(dict instanceof PDFDict) || seen.has(dict)) continue
      seen.add(dict)
      pending.push({ dict, parent, inherited })
    }
  }
  addAll(acroForm.lookup(PDFName.of('Fields')), '', '')
  for (let next = pending.pop(); next; next = pending.pop()) {
    const { dict, parent, inherited } = next
    const ownName = textOf(dict.lookup(PDFName.of('T')))
    if (!ownName) continue // Where the field is drawn, not a field of its own.
    const name = parent ? `${parent}.${ownName}` : ownName
    const value = textOf(dict.lookup(PDFName.of('V'))) || inherited
    fields.set(name, { value, tooltip: textOf(dict.lookup(PDFName.of('TU'))) })
    addAll(dict.lookup(PDFName.of('Kids')), name, value)
  }
  return fields
}

function textOf(object: unknown): string {
  if (object instanceof PDFString || object instanceof PDFHexString || object instanceof PDFName) return object.decodeText()
  return object instanceof PDFNumber ? String(object.asNumber()) : ''
}
