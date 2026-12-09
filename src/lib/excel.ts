export type ExcelRow = Record<string, string | number | boolean | Date | null | undefined>;

const safeName = (value: string) => value.replace(/[\\/:*?"<>|]/g, '-').slice(0, 80);

export async function downloadExcel(filename: string, sheetName: string, rows: ExcelRow[]) {
  const XLSX = await import('xlsx');
  const worksheet = XLSX.utils.json_to_sheet(rows, { cellDates: true });
  const headers = rows.length ? Object.keys(rows[0]) : ['No data'];
  worksheet['!cols'] = headers.map((header) => ({
    wch: Math.min(60, Math.max(header.length + 2, ...rows.map((row) => String(row[header] ?? '').length + 2))),
  }));
  worksheet['!autofilter'] = rows.length ? { ref: worksheet['!ref'] || 'A1:A1' } : undefined;
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, safeName(sheetName).slice(0, 31));
  XLSX.writeFile(workbook, `${safeName(filename)}.xlsx`, { compression: true });
}

export const dateValue = (value?: string | null) => value ? new Date(value) : null;
