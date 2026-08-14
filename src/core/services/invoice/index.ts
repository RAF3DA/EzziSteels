// src/core/services/invoice/index.ts
//
// Generate, print and share the invoice.
//
// NO STORAGE PERMISSION IS NEEDED, AND NONE IS REQUESTED
// ------------------------------------------------------
// The old app declared MANAGE_EXTERNAL_STORAGE, READ_ and WRITE_EXTERNAL_STORAGE
// and asked for them at runtime before every PDF. Google restricts
// MANAGE_EXTERNAL_STORAGE to file managers, so that alone would have got a billing
// app rejected from the Play Store — and `requestLegacyExternalStorage` has been a
// no-op since Android 11 anyway, so on a modern tablet the whole dance achieved
// nothing.
//
// It turns out none of it was ever required for the PDF itself:
// react-native-html-to-pdf resolves its `directory` option against
// `getExternalFilesDir(null)` — i.e. Android/data/<pkg>/files — which is the app's
// OWN external storage and needs no permission. The permission was only reaching
// past that, to copy a second copy into the PUBLIC Downloads folder.
//
// So the PDF now simply stays where it is generated. Printing reads the app's own
// file, and sharing goes through react-native-share's FileProvider, which turns it
// into a content:// URI the receiving app can read.
//
// TRADE-OFF, stated plainly: the shop can no longer browse Downloads/Bills with a
// file manager. Bills are reached through History → Print / Share instead, and
// History regenerates the PDF from the stored data rather than reopening a file.

import RNFS from 'react-native-fs';
import RNHTMLtoPDF from 'react-native-html-to-pdf';
import RNPrint from 'react-native-print';
import Share from 'react-native-share';

import { invoiceFileName, renderInvoiceHtml, type InvoiceData, type InvoiceVariant } from './template';

export { renderInvoiceHtml, invoiceFileName } from './template';
export type { InvoiceData, InvoiceLine, InvoiceVariant } from './template';

/** Where generated PDFs live, inside the app's own external storage. */
export const INVOICE_DIRECTORY = 'Bills';

/** Render any HTML to a PDF inside the app's own storage. Returns the file path. */
export async function generatePdfFromHtml(html: string, fileName: string): Promise<string> {
  const file = await RNHTMLtoPDF.convert({
    html,
    fileName,
    // Resolved against getExternalFilesDir(null) by the library — app-private.
    directory: INVOICE_DIRECTORY,
    base64: false,
  });

  if (!file.filePath) {
    throw new Error('PDF generation returned no file path');
  }
  return file.filePath;
}

/** Render the invoice to a PDF. Returns the generated file path. */
export async function generateInvoicePdf(
  data: InvoiceData,
  variant: InvoiceVariant = 'print',
): Promise<string> {
  return generatePdfFromHtml(renderInvoiceHtml(data, variant), invoiceFileName(data.customerName));
}

export async function printInvoice(filePath: string): Promise<void> {
  await RNPrint.print({ filePath });
}

/**
 * `failOnCancel: false` matters: without it react-native-share REJECTS with
 * "User did not share" when the sheet is simply dismissed, and the caller then
 * reports a failure for something the shop did deliberately. Backing out of the
 * share sheet is a choice, not an error.
 */
export async function shareInvoice(filePath: string): Promise<void> {
  await Share.open({ url: `file://${filePath}`, type: 'application/pdf', failOnCancel: false });
}

/** Share plain text — the payment reminder the shop pastes into WhatsApp. */
export async function shareText(message: string): Promise<void> {
  await Share.open({ message, failOnCancel: false });
}

/**
 * Share any file from the app's own storage — used for the data backup.
 * Goes through react-native-share's FileProvider, so the receiving app gets a
 * readable content:// URI without the app holding a storage permission.
 */
export async function shareFile(filePath: string, mimeType: string, title?: string): Promise<void> {
  await Share.open({ url: `file://${filePath}`, type: mimeType, title, failOnCancel: false });
}

/**
 * Delete a saved invoice PDF. Used when archiving paid bills to reclaim space.
 * A missing file is not an error — the shop may have cleared Downloads already.
 */
export async function deleteInvoicePdf(filePath: string): Promise<void> {
  try {
    if (await RNFS.exists(filePath)) await RNFS.unlink(filePath);
  } catch (err) {
    console.warn('[invoice] could not delete PDF:', err);
  }
}

/**
 * Delete every generated PDF. Offered in Settings, because these accumulate one
 * file per print and the shop has no file manager view of them any more.
 */
export async function clearGeneratedPdfs(): Promise<number> {
  const dir = `${RNFS.ExternalDirectoryPath}/${INVOICE_DIRECTORY}`;
  try {
    if (!(await RNFS.exists(dir))) return 0;
    const files = await RNFS.readDir(dir);
    await Promise.all(files.filter(file => file.isFile()).map(file => RNFS.unlink(file.path)));
    return files.length;
  } catch (err) {
    console.warn('[invoice] could not clear PDFs:', err);
    return 0;
  }
}
