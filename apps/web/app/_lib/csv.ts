/**
 * CSV a clinic opens in Excel: Arabic reads because of the byte-order mark, and a cell cannot run as a formula.
 *
 * A patient name that starts with `=`, `+`, `-` or `@` is a name, not a formula, so it is neutralised before it is
 * quoted. This is the one copy of that rule: the day report and the patient report both write their file through it.
 */

/** One CSV cell, quoted, with a leading formula character defused. */
export function csvCell(value: unknown) {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

/** Write the file and hand it to the browser, named as the clinic would name it. */
export function downloadCsv(filename: string, head: string[], rows: unknown[][]) {
  const csv = '\ufeff' + [head, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
