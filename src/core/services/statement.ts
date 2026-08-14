// src/core/services/statement.ts
//
// The customer statement — every bill and every payment, with the closing
// balance. The old Ledger screen "printed" by taking a react-native-view-shot
// screenshot of the scrolling view and sending that image to the printer, so
// whatever happened to be off-screen was simply not on the paper.
//
// This renders the real data to HTML instead, using the same print pipeline the
// invoice uses. The capability is unchanged — the shop prints a statement — but
// the output is complete and legible.

import type { Paise } from '../models/money';

export type StatementRow = {
  date: string;
  /** 'bill' adds to what is owed; 'payment' subtracts from it. */
  kind: 'bill' | 'payment';
  label: string;
  amount: Paise;
};

export type StatementData = {
  customerName: string;
  /** DD-MM-YYYY, as the rest of the app shows dates. */
  printedOn: string;
  rows: StatementRow[];
  billed: Paise;
  received: Paise;
  due: Paise;
};

/** `.toFixed(2)`, no grouping — matches the invoice, and what the shop's paper has always shown. */
function amount(value: Paise): string {
  return (value / 100).toFixed(2);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderStatementHtml(data: StatementData): string {
  const rows = data.rows
    .map(
      row => `
        <tr>
          <td>${escapeHtml(row.date)}</td>
          <td>${escapeHtml(row.label)}</td>
          <td class="num">${row.kind === 'bill' ? amount(row.amount) : ''}</td>
          <td class="num">${row.kind === 'payment' ? amount(row.amount) : ''}</td>
        </tr>`,
    )
    .join('');

  return `
  <html>
    <head>
      <meta name="viewport" content="width=100mm, initial-scale=1.0">
      <style>
        @page { size: A4 portrait; margin: 10mm; }
        html, body { margin: 0; padding: 0; font-family: Arial, sans-serif; font-size: 12px; color: #000; }
        h2 { text-align: center; font-size: 16px; margin: 0 0 2px 0; }
        .sub { text-align: center; font-size: 11px; margin-bottom: 10px; }
        table { width: 100%; border-collapse: collapse; }
        th, td { font-size: 12px; padding: 4px 2px; text-align: left; border-bottom: 1px solid #ddd; }
        th { border-bottom: 1px solid #000; }
        .num { text-align: right; }
        .totals { margin-top: 12px; width: 100%; }
        .totals td { border: none; padding: 3px 0; }
        .totals .num { text-align: right; }
        .due { font-weight: bold; font-size: 14px; border-top: 1px solid #000; padding-top: 6px; }
      </style>
    </head>
    <body>
      <h2>${escapeHtml(data.customerName)}</h2>
      <div class="sub">Statement of account · ${escapeHtml(data.printedOn)}</div>

      <table>
        <tr><th>Date</th><th>Detail</th><th class="num">Billed</th><th class="num">Paid</th></tr>
        ${rows}
      </table>

      <table class="totals">
        <tr><td>Total billed</td><td class="num">₹${amount(data.billed)}</td></tr>
        <tr><td>Total received</td><td class="num">₹${amount(data.received)}</td></tr>
        <tr class="due"><td>Balance due</td><td class="num">₹${amount(data.due)}</td></tr>
      </table>
    </body>
  </html>
  `;
}

/**
 * The payment-reminder message, built locally.
 *
 * The old screen asked GPT for this through `askClaude`, using an OpenAI key that
 * shipped inside the APK. The key is gone and the call now returns a fallback, so
 * the message is composed here instead — no network, no key, no backend needed,
 * and the shop gets the same thing to paste into WhatsApp.
 */
export function followUpMessage(customerName: string, due: Paise, lastBillDate: string | null): string {
  const amountText = `₹${amount(due)}`;
  const when = lastBillDate === null ? '' : ` (bill dated ${lastBillDate})`;

  return (
    `Namaste ${customerName} ji,\n\n` +
    `Aapka ${amountText} ka payment pending hai${when}. ` +
    `Jab time mile, please clear kar dijiye.\n\n` +
    `Dhanyavaad.`
  );
}
