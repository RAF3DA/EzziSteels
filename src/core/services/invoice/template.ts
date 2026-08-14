// src/core/services/invoice/template.ts
//
// THE invoice template. There used to be four copies of this HTML — `generatePDF`
// and `sharePDF` in home.tsx, and both again in the archived rajhome.tsx — and
// they had already drifted apart: A4 at 11px for printing, A5 at 13px for
// sharing. Every fix had to be made four times, and in practice wasn't.
//
// The two surviving copies differed ONLY in page size and font sizes. The rows,
// the column order, the summary lines and the Hindi notice were identical. So the
// content is written once here and the page geometry is a variant:
//
//   'print' — A4 with a 25mm left margin, 100mm × 119mm content box, 11px.
//             Tuned for the shop's small-format printer. Unchanged.
//   'share' — A5, 13px, wider type for reading on a phone in WhatsApp. Unchanged.
//
// Money is printed as plain `0.00` with NO thousands separators, because that is
// what `.toFixed(2)` produced on every invoice this shop has ever issued. Do not
// use formatMoney() here — its Indian grouping is for the screen, not the paper.

import { type Paise } from '../../models/money';

export type InvoiceVariant = 'print' | 'share';

export type InvoiceLine = {
  type: string;
  /** Count of bharis/bags/pieces. Null prints an empty cell, as before. */
  bharis: number | null;
  weightGrams: number | null;
  rate: Paise | null;
  amount: Paise;
};

export type InvoiceData = {
  /** Letterhead: 'Moira TMT', 'Z&H Steels' or 'Quotations'. */
  header: string;
  customerName: string;
  /** Already formatted for display, DD-MM-YYYY, as getDisplayDate() produced. */
  displayDate: string;
  lines: InvoiceLine[];
  itemsTotal: Paise;
  labourLoading: Paise;
  labourUnloading: Paise;
  /** Total bharis. The labour rows are omitted entirely when this is zero. */
  totalBharis: number;
  freight: Paise;
  oldBalance: Paise;
  grandTotal: Paise;
  totalWeightGrams: number;
};

/** `.toFixed(2)`, no grouping — byte-identical to what the old invoices printed. */
function amount(value: Paise): string {
  return (value / 100).toFixed(2);
}

/** A quantity as the user would have typed it: 1250.5 not 1250.50, 1250 not 1250.0. */
function plain(value: number | null): string {
  if (value === null) return '';
  return String(Number(value.toFixed(3)));
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const PAGE_CSS: Record<InvoiceVariant, string> = {
  print: `
    @page { size: A4 portrait; margin: 0mm 0mm 0mm 25mm; }
    html, body { height: 119mm; width: 100mm; font-size: 11px; }
    .content { height: 119mm; width: 100mm; }
    h2 { font-size: 14px; }
    .header { font-size: 12px; }
    th, td { font-size: 11px; padding: 1px; }
    .summary-table { width: 100%; table-layout: fixed; }
    .summary-table td { padding: 2px 0; text-align: right; }
    .grand-total { font-size: 12px; }
  `,
  share: `
    @page { size: A5 portrait; margin: 0; }
    html, body { width: 100mm; font-size: 13px; }
    .content { width: 100mm; }
    h2 { font-size: 16px; }
    .header { font-size: 13px; }
    th, td { font-size: 13px; padding: 1px; }
    .summary-table { width: auto; margin-left: auto; }
    .summary-table td { font-size: 13px; padding: 2px 0; text-align: right; }
    .summary-table td:first-child { text-align: left; padding-right: 12px; }
    .grand-total { font-size: 15px; }
  `,
};

/**
 * The invoice as HTML, ready for RNHTMLtoPDF.
 *
 * The Hindi notice at the foot is part of the bill the shop issues — it tells the
 * customer that leftover material is not taken back. It stays at 20px in both
 * variants, exactly as it was.
 */
export function renderInvoiceHtml(data: InvoiceData, variant: InvoiceVariant = 'print'): string {
  const rows = data.lines
    .map(
      line => `
             <tr>
               <td>${escapeHtml(line.type)}</td>
               <td>${plain(line.bharis)}</td>
               <td>${plain(line.weightGrams === null ? null : line.weightGrams / 1000)}</td>
               <td>${line.rate === null ? '' : amount(line.rate)}</td>
               <td>${amount(line.amount)}</td>
             </tr>`,
    )
    .join('');

  // Labour rows appear only when the bill has bharis to charge for — the old
  // template guarded these with `totalBharis > 0`.
  const labourRows =
    data.totalBharis > 0
      ? `
           <tr><td>Labour Loading</td><td>₹${amount(data.labourLoading)}</td></tr>
           <tr><td>Labour Unloading</td><td>₹${amount(data.labourUnloading)}</td></tr>`
      : '';

  return `
   <html>
     <head>
       <meta name="viewport" content="width=100mm, initial-scale=1.0">
       <style>
         html, body {
           margin: 0;
           padding: 0;
           font-family: Arial, sans-serif;
           color: #000;
         }
         .content { box-sizing: border-box; padding: 1mm; position: relative; }
         h2 { text-align: center; margin: 0 0 4px 0; }
         .header { display: flex; justify-content: space-between; margin-bottom: 4px; }
         table { width: 100%; border-collapse: collapse; margin-top: 2px; }
         th, td { text-align: left; border: none; }
         .summary-table { margin-top: 2px; }
         .grand-total { margin-top: 8px; text-align: right; font-weight: bold; }
         .notice { margin-top: 18px; text-align: center; font-size: 20px; line-height: 1.4; }
         .notice .heading { font-weight: bold; display: block; margin-bottom: 2px; }
         ${PAGE_CSS[variant]}
       </style>
     </head>
     <body>
       <div class="content">
         <h2>${escapeHtml(data.header)}</h2>
         <div class="header">
           <span>Customer: ${escapeHtml(data.customerName)}</span>
           <span>Date: ${escapeHtml(data.displayDate)}</span>
         </div>
         <table>
           <tr><th>Type</th><th>No.</th><th>Weight</th><th>Rate</th><th>Amount</th></tr>${rows}
           <tr style="font-weight: bold;">
             <td colspan="2"></td>
             <td>Total ${(data.totalWeightGrams / 1000).toFixed(1)} kg</td>
             <td colspan="2"></td>
           </tr>
         </table>

         <table class="summary-table">
           <tr><td>Sub-total</td><td>₹${amount(data.itemsTotal)}</td></tr>${labourRows}
           <tr><td>Freight</td><td>₹${amount(data.freight)}</td></tr>
           <tr><td>Old Balance</td><td>₹${amount(data.oldBalance)}</td></tr>
         </table>

         <div class="grand-total">
           Grand Total: ₹${amount(data.grandTotal)}
         </div>
         <div class="notice">
           <span class="heading">स्पष्ट किया जाता है</span>
           बचा हुआ माल वापस नहीं लिया जाता<br>
           जितना आवश्यक हो उतना ही खरीदे🙏🏻
         </div>
       </div>
     </body>
   </html>
   `;
}

/**
 * The filename the shop's PDFs have always used, WITHOUT the extension.
 *
 * react-native-html-to-pdf appends `.pdf` itself and unconditionally
 * (`new File(path, fileName + PDF_EXTENSION)`), so passing a name that already
 * ends in `.pdf` produced files called `Bill_Raju_Kumar_1785423897575.pdf.pdf`.
 */
export function invoiceFileName(customerName: string, at: number = Date.now()): string {
  return `Bill_${customerName.replace(/\s+/g, '_')}_${at}`;
}
