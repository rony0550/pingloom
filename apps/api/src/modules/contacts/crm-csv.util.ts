import { ValidationError } from '../../utils/errors.ts';

export interface ParsedCsvResult {
  headers: string[];
  rows: Array<{
    rowNumber: number;
    values: Record<string, string>;
  }>;
  truncated: boolean;
}

/**
 * RFC-4180 compliant zero-dependency CSV parser supporting quoted commas,
 * escaped quotes (""), embedded newlines, and UTF-8 BOM stripping.
 */
export function parseCsvText(csvContent: string, maxRows = 5000): ParsedCsvResult {
  const cleanText = csvContent.replace(/^\uFEFF/, '');
  if (!cleanText.trim()) {
    throw new ValidationError('CSV content is empty.');
  }

  const records: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i];

    if (inQuotes) {
      if (ch === '"') {
        const next = cleanText[i + 1];
        if (next === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell);
      currentCell = '';
    } else if (ch === '\r') {
      if (cleanText[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentCell);
      if (currentRow.some((cell) => cell.trim() !== '')) {
        records.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else if (ch === '\n') {
      currentRow.push(currentCell);
      if (currentRow.some((cell) => cell.trim() !== '')) {
        records.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (inQuotes) {
    throw new ValidationError('Malformed CSV: unterminated quoted value.');
  }

  currentRow.push(currentCell);
  if (currentRow.some((cell) => cell.trim() !== '')) {
    records.push(currentRow);
  }

  if (records.length < 2) {
    throw new ValidationError('CSV must include a header row and at least one contact row.');
  }

  const rawHeaders = records[0].map((h, idx) => h.trim() || `column_${idx + 1}`);
  const seenHeaders = new Map<string, number>();
  const headers = rawHeaders.map((h) => {
    const count = seenHeaders.get(h) ?? 0;
    seenHeaders.set(h, count + 1);
    return count === 0 ? h : `${h}_${count + 1}`;
  });

  const dataRecords = records.slice(1);
  if (dataRecords.length > maxRows) {
    throw new ValidationError(`CSV exceeds maximum allowed ${maxRows} rows per import.`);
  }

  const rows = dataRecords.map((cells, index) => {
    const values: Record<string, string> = {};
    for (let col = 0; col < headers.length; col += 1) {
      values[headers[col]] = (cells[col] ?? '').trim();
    }
    return {
      rowNumber: index + 1,
      values,
    };
  });

  return {
    headers,
    rows,
    truncated: false,
  };
}

export function autoSuggestColumnMapping(
  headers: string[],
  customFieldKeys: string[] = [],
): Record<string, string> {
  const mapping: Record<string, string> = {};
  const customKeySet = new Set(customFieldKeys.map((k) => k.toLowerCase()));

  for (const header of headers) {
    const norm = header
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_');

    if (
      ['phone', 'phone_number', 'phonenumber', 'mobile', 'whatsapp', 'tel', 'wa_id'].includes(norm)
    ) {
      mapping[header] = 'phoneNumber';
    } else if (['name', 'display_name', 'displayname', 'full_name', 'fullname', 'contact_name'].includes(norm)) {
      mapping[header] = 'displayName';
    } else if (['email', 'email_address', 'e_mail'].includes(norm)) {
      mapping[header] = 'email';
    } else if (['company', 'company_name', 'companyname', 'organization', 'business'].includes(norm)) {
      mapping[header] = 'companyName';
    } else if (['lead_status', 'leadstatus', 'status', 'stage', 'pipeline_stage'].includes(norm)) {
      mapping[header] = 'leadStatus';
    } else if (['source', 'lead_source', 'origin'].includes(norm)) {
      mapping[header] = 'source';
    } else if (['location', 'city', 'country', 'region'].includes(norm)) {
      mapping[header] = 'location';
    } else if (['tags', 'tag', 'labels'].includes(norm)) {
      mapping[header] = 'tags';
    } else if (['notes', 'note', 'comments'].includes(norm)) {
      mapping[header] = 'notes';
    } else if (['opt_in', 'opt_in_status', 'optinstatus', 'consent'].includes(norm)) {
      mapping[header] = 'optInStatus';
    } else if (customKeySet.has(norm)) {
      mapping[header] = `custom.${norm}`;
    } else if (norm.startsWith('custom.') && customKeySet.has(norm.slice(7))) {
      mapping[header] = norm;
    }
  }

  return mapping;
}

const FORMULA_TRIGGER_REGEX = /^[=+\-@\t\r]/;

/**
 * Sanitizes CSV cell values against spreadsheet formula injection (OWASP CSV Injection)
 * by prefixing dangerous leading tokens (=, +, -, @, tab, CR) with a single quote ('),
 * and applies RFC-4180 quoting.
 */
export function escapeCsvCell(value: unknown): string {
  let str: string;
  if (value === null || value === undefined) {
    str = '';
  } else if (Array.isArray(value)) {
    str = value.map((v) => String(v)).join(', ');
  } else if (typeof value === 'object') {
    str = JSON.stringify(value);
  } else {
    str = String(value);
  }

  // Strip embedded NUL bytes
  str = str.replace(/\0/g, '');

  // Neutralize formula injection even if preceded by ASCII spaces
  const trimmedStart = str.replace(/^ +/, '');
  if (str.length > 0 && (FORMULA_TRIGGER_REGEX.test(str) || FORMULA_TRIGGER_REGEX.test(trimmedStart))) {
    str = `'${str}`;
  }

  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(',');
  const bodyLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(','));
  return [headerLine, ...bodyLines].join('\r\n');
}
