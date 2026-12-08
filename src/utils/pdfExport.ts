import jsPDF from 'jspdf'
import html2canvas from 'html2canvas'
import type { Invoice } from '../lib/supabase'
import { docNo } from './docNo'

// Renders the hidden full-size invoice (#invoice-pdf-source) into an A4 PDF blob.
export async function generateInvoicePDF(): Promise<Blob> {
  const el = document.getElementById('invoice-pdf-source')
  if (!el) throw new Error('Invoice element not found')

  const canvas = await html2canvas(el, { scale: 2, useCORS: true, backgroundColor: '#ffffff' })
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
  const pageW = 210
  const pageH = 297
  const imgH = (canvas.height * pageW) / canvas.width
  const img = canvas.toDataURL('image/jpeg', 0.95)
  let y = 0
  pdf.addImage(img, 'JPEG', 0, y, pageW, imgH)
  let left = imgH - pageH
  while (left > 1) {
    y -= pageH
    pdf.addPage()
    pdf.addImage(img, 'JPEG', 0, y, pageW, imgH)
    left -= pageH
  }
  return pdf.output('blob')
}

function fileNameFor(invoice: Invoice) {
  const client = (invoice.clients?.name || 'client').replace(/[^\w]+/g, '_').replace(/^_|_$/g, '')
  return `${invoice.is_estimate ? 'Estimate' : 'Invoice'}_${docNo(invoice)}_${client}.pdf`
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export async function downloadInvoicePDF(invoice: Invoice) {
  saveBlob(await generateInvoicePDF(), fileNameFor(invoice))
}

export async function shareInvoicePDF(invoice: Invoice) {
  const blob = await generateInvoicePDF()
  const name = fileNameFor(invoice)
  const file = new File([blob], name, { type: 'application/pdf' })
  const gst = invoice.invoice_type !== 'nongst'
  const co = gst ? 'Pankti Engineering' : (invoice.company_name || 'Invoice')
  const text = `${invoice.is_estimate ? 'Estimate' : 'Invoice'} No: ${docNo(invoice)}\nDate: ${new Date(invoice.date).toLocaleDateString('en-IN')}\nTotal: ₹${invoice.total.toLocaleString('en-IN')}\n\n${co}`

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name, text })
      return
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }
  // Fallback (desktop): download and open WhatsApp with text
  saveBlob(blob, name)
  setTimeout(() => window.open(`https://wa.me/?text=${encodeURIComponent(text + '\n\n(PDF downloaded — attach it here)')}`, '_blank'), 600)
}

async function fetchUploaded(invoice: Invoice) {
  const res = await fetch(invoice.file_url!)
  const blob = await res.blob()
  const ext = invoice.file_type?.includes('pdf') ? 'pdf' : (invoice.file_type?.split('/')[1] || 'jpg')
  const client = (invoice.clients?.name || 'client').replace(/[^\w]+/g, '_').replace(/^_|_$/g, '')
  const name = `Invoice_${String(invoice.invoice_no).padStart(2, '0')}_${client}.${ext}`
  return { blob, name, type: invoice.file_type || blob.type }
}

export async function downloadUploaded(invoice: Invoice) {
  const { blob, name } = await fetchUploaded(invoice)
  saveBlob(blob, name)
}

export async function shareUploaded(invoice: Invoice) {
  const { blob, name, type } = await fetchUploaded(invoice)
  const file = new File([blob], name, { type })
  const text = `Invoice No: ${String(invoice.invoice_no).padStart(2, '0')}\nTotal: ₹${invoice.total.toLocaleString('en-IN')}`
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name, text }); return } catch (e) { if ((e as Error).name === 'AbortError') return }
  }
  saveBlob(blob, name)
  setTimeout(() => window.open(`https://wa.me/?text=${encodeURIComponent(text + '\n\n(File downloaded — attach it here)')}`, '_blank'), 600)
}

// ---- Pre-prepared sharing -------------------------------------------------
// Phones only allow the share sheet within a few seconds of a tap. Building the PDF takes
// longer than that, so the file is prepared in the background when an invoice is opened and
// sharePrepared() is then called straight from the tap.
export type Prepared = { file: File; blob: Blob; name: string; text: string }

export async function prepareShare(invoice: Invoice): Promise<Prepared> {
  if (invoice.invoice_type === 'upload') {
    const { blob, name, type } = await fetchUploaded(invoice)
    const text = `Invoice No: ${String(invoice.invoice_no).padStart(2, '0')}\nTotal: ₹${invoice.total.toLocaleString('en-IN')}`
    return { file: new File([blob], name, { type }), blob, name, text }
  }
  const blob = await generateInvoicePDF()
  const name = fileNameFor(invoice)
  const gst = invoice.invoice_type !== 'nongst'
  const co = gst ? 'Pankti Engineering' : (invoice.company_name || 'Invoice')
  const text = `${invoice.is_estimate ? 'Estimate' : 'Invoice'} No: ${docNo(invoice)}\nDate: ${new Date(invoice.date).toLocaleDateString('en-IN')}\nTotal: ₹${invoice.total.toLocaleString('en-IN')}\n\n${co}`
  return { file: new File([blob], name, { type: 'application/pdf' }), blob, name, text }
}

// Call this directly from the click handler, with no await before it.
export async function sharePrepared(p: Prepared) {
  if (navigator.canShare && navigator.canShare({ files: [p.file] })) {
    try {
      await navigator.share({ files: [p.file], title: p.name, text: p.text })
      return
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }
  saveBlob(p.blob, p.name)
  setTimeout(() => window.open(`https://wa.me/?text=${encodeURIComponent(p.text + '\n\n(PDF downloaded — attach it here)')}`, '_blank'), 600)
}
