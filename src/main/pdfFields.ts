// Reads the form fields of a PDF someone else made. The file is untrusted, so the field tree is walked here rather than
// with pdf-lib's form API, which follows loops in the tree and refuses some field types.
import { decodePDFRawStream, hasUtf16BOM, PDFArray, PDFDict, PDFDocument, pdfDocEncodingDecode, PDFHexString, PDFName, PDFNull, PDFNumber, PDFRawStream, PDFString, utf16Decode } from 'pdf-lib'

export interface PdfField {
  /** The value as text: a checkbox holds "Off" or the name of its on state. Null when there is one that is no text. */
  value: string | null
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
  const pending: { dict: PDFDict; parent: string; inherited: string | null }[] = []
  const addAll = (kids: unknown, parent: string, inherited: string | null) => {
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
    const ownValue = textOf(dict.lookup(PDFName.of('V')))
    const value = ownValue === '' ? inherited : ownValue
    fields.set(name, { value, tooltip: textOf(dict.lookup(PDFName.of('TU'))) ?? '' })
    addAll(dict.lookup(PDFName.of('Kids')), name, value)
  }
  return fields
}

/** Empty when there is nothing there; null for something that is no text. A PDF may keep a long text as a stream. */
function textOf(object: unknown): string | null {
  if (object === undefined || object === PDFNull) return ''
  if (object instanceof PDFString || object instanceof PDFHexString || object instanceof PDFName) return object.decodeText()
  if (object instanceof PDFNumber) return String(object.asNumber())
  if (!(object instanceof PDFRawStream)) return null
  try {
    const bytes = decodePDFRawStream(object).decode()
    return hasUtf16BOM(bytes) ? utf16Decode(bytes) : pdfDocEncodingDecode(bytes)
  } catch {
    return null
  }
}

/** Reads fields by name and remembers which could not be read. A blank field is read: the player left it empty. */
export class FieldReader {
  readonly unread = new Set<string>()

  constructor(private readonly form: PdfForm) {}

  text(name: string): string | null {
    const field = this.form.fields.get(name)
    if (field && field.value !== null) return clean(field.value)
    this.unread.add(name)
    return null
  }

  number(name: string): number | null {
    const text = this.text(name)
    if (text === null) return null
    const number = toNumber(text)
    if (number === null) this.unread.add(name)
    return number
  }

  checked(name: string): boolean {
    const text = this.text(name)
    return text !== null && text !== 'Off'
  }

  tooltip(name: string): string {
    return this.form.fields.get(name)?.tooltip ?? ''
  }

  has(name: string): boolean {
    return this.form.fields.has(name)
  }

  names(): string[] {
    return [...this.form.fields.keys()]
  }

  /**
   * The filled-in rows of a numbered list, in order. `before` and `after` are what stands around the number in the field
   * with the row's name; a sheet without any such field has the whole list unread.
   */
  rows<T>(before: string, after: string, readRow: (name: string, n: number) => T): T[] {
    const numbers = this.names()
      .filter((field) => field.startsWith(before) && field.endsWith(after))
      .map((field) => field.slice(before.length, field.length - after.length))
      .filter((n) => /^\d+$/.test(n))
      .map(Number)
      .sort((a, b) => a - b)
    if (numbers.length === 0) this.unread.add(`${before}N${after}`)
    return numbers.flatMap((n) => {
      const name = this.text(`${before}${n}${after}`)
      return name === null ? [] : [readRow(name, n)]
    })
  }
}

function clean(value: string): string | null {
  return value.replace(/\r\n?/g, '\n').trim() || null
}

function toNumber(text: string): number | null {
  const plain = text.replace('\u2212', '-')
  return /^[+-]?\d+(\.\d+)?$/.test(plain) ? Number(plain) : null
}
