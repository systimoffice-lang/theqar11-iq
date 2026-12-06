import {
  canonicalPhone,
  formatDisplayPhone,
  normalizeDigits,
  normalizePhone,
} from './firebase';
import {
  DEFAULT_SPREADSHEET_ID,
  LEGACY_TEST_SPREADSHEET_ID,
} from '../data/defaultPortalData';
import {
  lookupPinnedNewInclusionByPhone,
  PINNED_NEW_INCLUSION_ROWS,
  PINNED_NEW_INCLUSION_SHEET_KEY,
} from '../data/pinnedNewInclusionSheet';
import type {
  CitizenSheetLookupResult,
  PortalInquiry,
  RequestTrackerResult,
  StatWidget,
} from '../types/portal';

const SPREADSHEET_ID_REGEX = /^[a-zA-Z0-9_-]{20,80}$/;

export function extractSpreadsheetId(raw: string): string {
  const trimmed = String(raw || '').trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,80})/);
  return match ? match[1] : trimmed;
}

export function isPinnedNewInclusionInquiry(inquiry: PortalInquiry): boolean {
  const id = (inquiry.spreadsheetId || '').trim();
  if (id === PINNED_NEW_INCLUSION_SHEET_KEY) return true;
  if (
    inquiry.id === 'unemployed-new-inclusion' &&
    (!id || id === LEGACY_TEST_SPREADSHEET_ID)
  ) {
    return true;
  }
  return false;
}

function normalizeHeader(h: string): string {
  return String(h || '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isMeaningfulShortage(raw: string): boolean {
  const val = normalizeHeader(raw);
  if (!val) return false;
  const emptyTokens = new Set([
    '-',
    '—',
    '–',
    '/',
    'لا يوجد',
    'لايوجد',
    'لا توجد',
    'لا توجد نقوصات',
    'لايوجد نقوصات',
    'لا يوجد نقوصات',
    'كامله',
    'مكتمله',
    'مكتمل',
    'ناجح',
    'تم الرفع',
    'كامل',
  ]);
  return !emptyTokens.has(val);
}

interface GvizCell {
  v?: unknown;
  f?: string;
}

interface GvizTable {
  cols?: Array<{ id?: string; label?: string; type?: string }>;
  rows?: Array<{ c?: Array<GvizCell | null> }>;
}

function extractCellString(cell: GvizCell | null | undefined): string {
  if (!cell) return '';
  if (typeof cell.v === 'number' && Number.isFinite(cell.v)) {
    if (cell.f && !/[eE][+-]/.test(cell.f) && !cell.f.includes('.0')) {
      return cell.f.trim();
    }
    return String(Math.trunc(cell.v));
  }
  if (cell.f !== undefined && cell.f !== null && String(cell.f).trim() !== '') {
    return String(cell.f).trim();
  }
  if (cell.v !== undefined && cell.v !== null) {
    return String(cell.v).trim();
  }
  return '';
}

function findColumnIndex(
  headers: string[],
  preferred: string,
  kind:
    | 'name'
    | 'phone'
    | 'mother'
    | 'address'
    | 'shortage'
    | 'education'
    | 'marital'
    | 'serial',
): number {
  const norm = headers.map(normalizeHeader);
  if (preferred) {
    const target = normalizeHeader(preferred);
    const exact = norm.findIndex((h) => h === target);
    if (exact >= 0) return exact;
  }

  if (kind === 'phone') {
    const exacts = [
      'رقم الهاتف',
      'الهاتف',
      'رقم الموبايل',
      'الموبايل',
      'رقم التواصل',
      'رقم الهاتف المحمول',
    ];
    const idx = norm.findIndex((h) => exacts.includes(h));
    if (idx >= 0) return idx;
    return norm.findIndex(
      (h) => h.includes('هاتف') || h.includes('موبايل') || h.includes('جوال'),
    );
  }

  if (kind === 'mother') {
    return norm.findIndex((h) => h.includes('اسم الام') || h === 'الام');
  }

  if (kind === 'name') {
    const exacts = [
      'الاسم الثلاثي واللقب',
      'الاسم الرباعي واللقب',
      'الاسم الكامل',
      'اسم المواطن',
      'الاسم الثلاثي',
      'الاسم الرباعي',
      'الاسم',
    ];
    const idx = norm.findIndex((h) => exacts.includes(h));
    if (idx >= 0) return idx;
    return norm.findIndex((h) => h.includes('الاسم') && !h.includes('الام'));
  }

  if (kind === 'address') {
    return norm.findIndex((h) => h.includes('عنوان') || h.includes('السكن'));
  }

  if (kind === 'shortage') {
    const priorityIdx = norm.findIndex(
      (h) => h.includes('نقوص') || h.includes('نواقص') || h.includes('نقص'),
    );
    if (priorityIdx >= 0) return priorityIdx;
    return norm.findIndex((h) => h.includes('ملاحض') || h.includes('ملاحظ'));
  }

  if (kind === 'education') {
    return norm.findIndex(
      (h) => h.includes('تحصيل') || h.includes('دراسي') || h.includes('شهاد'),
    );
  }

  if (kind === 'marital') {
    return norm.findIndex((h) => h.includes('زوجي') || h.includes('اجتماعي'));
  }

  return norm.findIndex((h) => h === 'ت' || h === 'التسلسل');
}

export interface SheetWidgetCountResult {
  matchedCount: number;
  total: number;
  complete: number;
  shortage: number;
}

export async function countStatWidgetRows(
  widget: StatWidget,
): Promise<SheetWidgetCountResult> {
  const cleanId = extractSpreadsheetId(widget.spreadsheetId);
  if (
    widget.sourceType === 'pinned_sheet_count' ||
    cleanId === PINNED_NEW_INCLUSION_SHEET_KEY
  ) {
    const total = PINNED_NEW_INCLUSION_ROWS.length;
    const shortage = PINNED_NEW_INCLUSION_ROWS.filter((r) =>
      isMeaningfulShortage(r.shortage),
    ).length;
    const complete = total - shortage;
    const matchedCount =
      widget.countMode === 'with_shortage'
        ? shortage
        : widget.countMode === 'without_shortage'
          ? complete
          : total;
    return { matchedCount, total, complete, shortage };
  }

  if (!SPREADSHEET_ID_REGEX.test(cleanId)) {
    throw new Error('INVALID_SHEET_ID');
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);

  try {
    try {
      const apiRes = await fetch('/api/sheets-inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          action: 'countSheetRows',
          spreadsheetId: cleanId,
          sheetName: widget.sheetName || '',
          shortageColumn: widget.shortageColumn || 'النقوصات',
        }),
      });
      const ct = apiRes.headers.get('content-type') || '';
      if (apiRes.ok && ct.includes('application/json')) {
        const data = (await apiRes.json().catch(() => null)) as {
          ok?: boolean;
          total?: number;
          complete?: number;
          shortage?: number;
        } | null;
        if (data?.ok && typeof data.total === 'number') {
          const total = data.total;
          const shortage = Number(data.shortage ?? 0);
          const complete = Number(data.complete ?? Math.max(0, total - shortage));
          const matchedCount =
            widget.countMode === 'with_shortage'
              ? shortage
              : widget.countMode === 'without_shortage'
                ? complete
                : total;
          return { matchedCount, total, complete, shortage };
        }
      }
    } catch {
      // Fallback to direct Google Sheets gviz/tq
    }

    const url = new URL(
      `https://docs.google.com/spreadsheets/d/${cleanId}/gviz/tq`,
    );
    url.searchParams.set('tqx', 'out:json');
    if (widget.sheetName?.trim()) {
      url.searchParams.set('sheet', widget.sheetName.trim());
    }

    const res = await fetch(url.toString(), { signal: controller.signal });
    if (!res.ok) {
      throw new Error('SHEET_UNAVAILABLE');
    }
    const rawText = await res.text();
    const match = rawText.match(/setResponse\(([\s\S]+)\);?/);
    if (!match) {
      throw new Error('SHEET_PARSE_ERROR');
    }

    const parsed = JSON.parse(match[1]) as { table?: GvizTable };
    const cols = parsed.table?.cols || [];
    let rows = parsed.table?.rows || [];
    let headerLabels = cols.map((c) => String(c.label || '').trim());

    if (headerLabels.every((h) => !h) && rows.length > 0) {
      headerLabels = (rows[0]?.c || []).map((cell) => extractCellString(cell));
      rows = rows.slice(1);
    }

    const shortageCol = findColumnIndex(
      headerLabels,
      widget.shortageColumn || 'النقوصات',
      'shortage',
    );

    const nonEmptyRows = rows.filter((r) =>
      (r.c || []).some((cell) => extractCellString(cell).length > 0),
    );

    const total = nonEmptyRows.length;
    let shortage = 0;
    if (shortageCol >= 0) {
      shortage = nonEmptyRows.filter((r) =>
        isMeaningfulShortage(extractCellString((r.c || [])[shortageCol])),
      ).length;
    }
    const complete = Math.max(0, total - shortage);
    const matchedCount =
      widget.countMode === 'with_shortage'
        ? shortage
        : widget.countMode === 'without_shortage'
          ? complete
          : total;

    return { matchedCount, total, complete, shortage };
  } finally {
    window.clearTimeout(timer);
  }
}

async function directGoogleSheetLookupByPhone(
  inquiry: PortalInquiry,
  phone: string,
): Promise<CitizenSheetLookupResult | null> {
  const targetCanon = canonicalPhone(phone);
  if (targetCanon.length < 7) return null;

  const rawId = extractSpreadsheetId(inquiry.spreadsheetId || '');
  if (!SPREADSHEET_ID_REGEX.test(rawId) || rawId === LEGACY_TEST_SPREADSHEET_ID) {
    return null;
  }
  const spreadsheetId = rawId;

  const url = new URL(
    `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq`,
  );
  url.searchParams.set('tqx', 'out:json');
  if (inquiry.sheetName?.trim()) {
    url.searchParams.set('sheet', inquiry.sheetName.trim());
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url.toString(), { signal: controller.signal });
    if (!res.ok) return null;
    const rawText = await res.text();
    const match = rawText.match(/setResponse\(([\s\S]+)\);?/);
    if (!match) return null;

    const parsed = JSON.parse(match[1]) as { table?: GvizTable };
    const cols = parsed.table?.cols || [];
    let rows = parsed.table?.rows || [];
    let headerLabels = cols.map((c) => String(c.label || '').trim());

    if (headerLabels.every((h) => !h) && rows.length > 0) {
      headerLabels = (rows[0]?.c || []).map((cell) => extractCellString(cell));
      rows = rows.slice(1);
    }

    const phoneCol = findColumnIndex(headerLabels, '', 'phone');
    const nameCol = findColumnIndex(headerLabels, '', 'name');
    const motherCol = findColumnIndex(headerLabels, '', 'mother');
    const addressCol = findColumnIndex(headerLabels, '', 'address');
    const shortageCol = findColumnIndex(
      headerLabels,
      inquiry.shortageColumn || '',
      'shortage',
    );
    const eduCol = findColumnIndex(headerLabels, '', 'education');
    const maritalCol = findColumnIndex(headerLabels, '', 'marital');
    const serialCol = findColumnIndex(headerLabels, '', 'serial');

    if (phoneCol < 0) return null;

    for (const row of rows) {
      const cells = row.c || [];
      const rawPhone = extractCellString(cells[phoneCol]);
      if (canonicalPhone(rawPhone) === targetCanon) {
        const shortageText =
          shortageCol >= 0 ? extractCellString(cells[shortageCol]) : '';
        return {
          inquiryId: inquiry.id,
          inquiryTitle: inquiry.title,
          fullName:
            nameCol >= 0
              ? normalizeDigits(extractCellString(cells[nameCol]))
              : 'مواطن كريم',
          phone: formatDisplayPhone(rawPhone),
          motherName:
            motherCol >= 0 ? extractCellString(cells[motherCol]) : '',
          address: addressCol >= 0 ? extractCellString(cells[addressCol]) : '',
          shortage: shortageText,
          hasShortage: isMeaningfulShortage(shortageText),
          education: eduCol >= 0 ? extractCellString(cells[eduCol]) : '',
          maritalStatus:
            maritalCol >= 0 ? extractCellString(cells[maritalCol]) : '',
          serialNumber:
            serialCol >= 0 ? extractCellString(cells[serialCol]) : '',
          source: 'sheets',
        };
      }
    }
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Strictly READ-ONLY citizen inquiry in Google Sheets by phone number only
 * (matches both with and without leading zero, Arabic/English digits, +964 prefix).
 * Uses Cloudflare Pages Function /api/sheets-inquiry first, and falls back to
 * Google Sheets gviz/tq in local dev preview.
 */
export async function lookupCitizenInSheetByPhone(
  inquiry: PortalInquiry,
  phone: string,
): Promise<CitizenSheetLookupResult | null> {
  const canon = canonicalPhone(phone);
  if (canon.length < 7) {
    throw new Error('INVALID_PHONE');
  }

  // Use the pinned official New Inclusion sheet when configured or defaulted
  if (isPinnedNewInclusionInquiry(inquiry)) {
    return lookupPinnedNewInclusionByPhone(
      inquiry,
      phone,
      isMeaningfulShortage,
    );
  }

  const rawSheetId = extractSpreadsheetId(inquiry.spreadsheetId || '');
  if (!SPREADSHEET_ID_REGEX.test(rawSheetId)) {
    return null;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch('/api/sheets-inquiry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        action: 'lookupSheetByPhone',
        phone: canon,
        spreadsheetId: rawSheetId || DEFAULT_SPREADSHEET_ID,
        sheetName: inquiry.sheetName || '',
        shortageColumn: inquiry.shortageColumn || 'النقوصات',
      }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        record?: {
          fullName?: string;
          phone?: string;
          motherName?: string;
          address?: string;
          shortage?: string;
          hasShortage?: boolean;
          education?: string;
          maritalStatus?: string;
          serialNumber?: string;
        } | null;
      } | null;

      if (data?.ok) {
        if (!data.record) return null;
        return {
          inquiryId: inquiry.id,
          inquiryTitle: inquiry.title,
          fullName: data.record.fullName || 'مواطن كريم',
          phone: data.record.phone || formatDisplayPhone(phone),
          motherName: data.record.motherName || '',
          address: data.record.address || '',
          shortage: data.record.shortage || '',
          hasShortage: Boolean(data.record.hasShortage),
          education: data.record.education || '',
          maritalStatus: data.record.maritalStatus || '',
          serialNumber: data.record.serialNumber || '',
          source: 'sheets',
        };
      }
    }
  } catch {
    // Fallback to direct Google Sheets read-only gviz endpoint when /api/sheets-inquiry is absent
  } finally {
    window.clearTimeout(timer);
  }

  return directGoogleSheetLookupByPhone(inquiry, phone);
}

/**
 * Read-only Google Sheets inquiry helper (legacy request code lookup).
 */
export async function lookupRequestInGoogleSheets(
  requestCode: string,
  phone: string,
  serviceIds: string[],
  customEndpoint?: string,
): Promise<RequestTrackerResult | null> {
  const normalizedCode = requestCode.trim().toUpperCase();
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedCode || !normalizedPhone) return null;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);

  try {
    const response = await fetch('/api/sheets-inquiry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        action: 'lookupRequest',
        requestCode: normalizedCode,
        phone: normalizedPhone,
        services: serviceIds,
        endpointOverride: customEndpoint || undefined,
      }),
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json().catch(() => null)) as {
      ok?: boolean;
      request?: {
        requestCode?: string;
        serviceId?: string;
        serviceTitle?: string;
        status?: string;
        createdAt?: string;
      } | null;
    } | null;

    if (!data?.ok || !data.request) return null;

    return {
      requestId: `sheets_${normalizedCode}`,
      requestCode: data.request.requestCode || normalizedCode,
      serviceId: data.request.serviceId || 'sheets-archive',
      serviceTitle: data.request.serviceTitle || 'أرشيف Google Sheets',
      status:
        (data.request.status as RequestTrackerResult['status']) ||
        'قيد المراجعة',
      createdAt: data.request.createdAt || new Date().toISOString(),
      updatedAt: data.request.createdAt || new Date().toISOString(),
      source: 'sheets',
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
