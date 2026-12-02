import { strToU8, zipSync } from 'fflate'

/** A cell: numbers stay numbers in Excel so people can sum and chart them. */
export type ExcelCell = string | number | null | undefined

export type SimpleWorkbook = {
  title: string
  /** Second title line, e.g. the period or the machine. */
  subtitle?: string
  headers: string[]
  rows: ExcelCell[][]
  /** Optional bold last row (totals, averages). */
  footer?: ExcelCell[]
  /** Rows to highlight in red (0-based, in `rows`). */
  highlightedRows?: number[]
  sheetName?: string
}

const STYLE = { title: 1, header: 2, text: 3, number: 4, footerText: 5, footerNumber: 6, alertText: 7, alertNumber: 8, subtitle: 9 }

function text(value: ExcelCell): string {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '') // eslint-disable-line no-control-regex
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function column(index: number): string {
  let result = ''
  let current = index + 1
  while (current > 0) {
    const remainder = (current - 1) % 26
    result = String.fromCharCode(65 + remainder) + result
    current = Math.floor((current - 1) / 26)
  }
  return result
}

function cell(value: ExcelCell, reference: string, textStyle: number, numberStyle: number): string {
  if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${reference}" s="${numberStyle}"><v>${value}</v></c>`
  return `<c r="${reference}" s="${textStyle}" t="inlineStr"><is><t xml:space="preserve">${text(value)}</t></is></c>`
}

const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.##"/></numFmts>
  <fonts count="5"><font><sz val="11"/><name val="Aptos"/></font><font><b/><sz val="13"/><color rgb="FFFFFFFF"/><name val="Aptos"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Aptos"/></font><font><b/><sz val="11"/><name val="Aptos"/></font><font><sz val="11"/><color rgb="FFA40E35"/><name val="Aptos"/></font></fonts>
  <fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD31245"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF19243A"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F2F4"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFBE7EC"/><bgColor indexed="64"/></patternFill></fill></fills>
  <borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD9DDE5"/></left><right style="thin"><color rgb="FFD9DDE5"/></right><top style="thin"><color rgb="FFD9DDE5"/></top><bottom style="thin"><color rgb="FFD9DDE5"/></bottom><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="10">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="164" fontId="3" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="164" fontId="4" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

/** One-sheet .xlsx in the Hourie colours: red title, dark header, filters, frozen header. */
export function buildSimpleWorkbook(workbook: SimpleWorkbook): Uint8Array {
  const { headers, rows, footer } = workbook
  const highlighted = new Set(workbook.highlightedRows ?? [])
  const headerRow = workbook.subtitle ? 3 : 2
  const lastColumn = column(headers.length - 1)
  const widths = headers.map((header, index) => Math.min(Math.max(header.length, ...rows.map((row) => String(row[index] ?? '').length), String(footer?.[index] ?? '').length) + 3, 40))
  const sheetRows = [
    `<row r="1" ht="28" customHeight="1">${cell(workbook.title, 'A1', STYLE.title, STYLE.title)}</row>`,
    workbook.subtitle ? `<row r="2" ht="20" customHeight="1">${cell(workbook.subtitle, 'A2', STYLE.subtitle, STYLE.subtitle)}</row>` : '',
    `<row r="${headerRow}" ht="24" customHeight="1">${headers.map((header, index) => cell(header, `${column(index)}${headerRow}`, STYLE.header, STYLE.header)).join('')}</row>`,
    ...rows.map((row, rowIndex) => {
      const excelRow = headerRow + 1 + rowIndex
      const alert = highlighted.has(rowIndex)
      return `<row r="${excelRow}" ht="20" customHeight="1">${row.map((value, index) => cell(value, `${column(index)}${excelRow}`, alert ? STYLE.alertText : STYLE.text, alert ? STYLE.alertNumber : STYLE.number)).join('')}</row>`
    }),
    footer ? `<row r="${headerRow + rows.length + 1}" ht="22" customHeight="1">${footer.map((value, index) => cell(value, `${column(index)}${headerRow + rows.length + 1}`, STYLE.footerText, STYLE.footerNumber)).join('')}</row>` : '',
  ].join('')
  const lastDataRow = headerRow + Math.max(rows.length, 1)
  const sheetName = (workbook.sheetName ?? workbook.title).replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Feuille 1'
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('')}</cols><sheetData>${sheetRows}</sheetData><mergeCells count="${workbook.subtitle ? 2 : 1}"><mergeCell ref="A1:${lastColumn}1"/>${workbook.subtitle ? `<mergeCell ref="A2:${lastColumn}2"/>` : ''}</mergeCells><autoFilter ref="A${headerRow}:${lastColumn}${lastDataRow}"/><pageMargins left="0.25" right="0.25" top="0.35" bottom="0.35" header="0.15" footer="0.15"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`

  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${text(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'),
    'xl/styles.xml': strToU8(styles),
    'xl/worksheets/sheet1.xml': strToU8(sheet),
  }, { level: 6 })
}

export function downloadWorkbook(workbook: Uint8Array, filename: string): void {
  const blob = new Blob([workbook as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${filename}.xlsx`
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => window.URL.revokeObjectURL(url), 0)
}
