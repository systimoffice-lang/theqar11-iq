/**
 * Read-only Cloudflare Pages Function for Google Sheets inquiry.
 * - Strictly READ-ONLY: only permits `lookupSheetByPhone`, `lookupRequest`, `check`, and `shortages`.
 * - Rejects all login, citizen management, service management, or write actions.
 * - For `lookupSheetByPhone`, queries Google Sheets gviz/tq server-side, matches strictly
 *   on canonical phone (ignoring leading zero / +964), and returns ONLY the matched citizen row.
 */

type Env = {
  GOOGLE_SHEETS_READONLY_URL?: string;
  GOOGLE_SHEETS_SPREADSHEET_ID?: string;
};

const LEGACY_TEST_SPREADSHEET_ID = '1HIxoBKiAd85XDhxe6wPF8BMVZuJXVwb8CWCNB_UrnoU';
const ALLOWED_READONLY_ACTIONS = new Set([
  'lookupSheetByPhone',
  'countSheetRows',
  'lookupRequest',
  'check',
  'shortages',
]);
const APPS_SCRIPT_URL_REGEX =
  /^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]+\/exec$/;
const SPREADSHEET_ID_REGEX = /^[a-zA-Z0-9_-]{20,80}$/;

function normalizeDigits(input: string): string {
  return String(input || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function canonicalPhone(raw: string): string {
  let digits = normalizeDigits(raw).replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00964') && digits.length >= 12) {
    digits = digits.slice(5);
  } else if (digits.startsWith('964') && digits.length >= 12) {
    digits = digits.slice(3);
  }
  return digits.replace(/^0+/, '');
}

function formatDisplayPhone(raw: string): string {
  const canon = canonicalPhone(raw);
  if (!canon) return '';
  if (canon.length === 10 && canon.startsWith('7')) {
    return `0${canon}`;
  }
  return canon;
}

function normalizeHeader(h: string): string {
  return String(h || '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

function isMeaningfulShortage(raw: string): boolean {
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

function findColumnIndex(headers: string[], preferred: string, kind: 'name' | 'phone' | 'mother' | 'address' | 'shortage' | 'education' | 'marital' | 'serial'): number {
  const norm = headers.map(normalizeHeader);
  if (preferred) {
    const target = normalizeHeader(preferred);
    const exact = norm.findIndex((h) => h === target);
    if (exact >= 0) return exact;
  }

  if (kind === 'phone') {
    const exacts = ['رقم الهاتف', 'الهاتف', 'رقم الموبايل', 'الموبايل', 'رقم التواصل', 'رقم الهاتف المحمول'];
    const idx = norm.findIndex((h) => exacts.includes(h));
    if (idx >= 0) return idx;
    return norm.findIndex((h) => h.includes('هاتف') || h.includes('موبايل') || h.includes('جوال'));
  }

  if (kind === 'mother') {
    return norm.findIndex((h) => h.includes('اسم الام') || h === 'الام');
  }

  if (kind === 'name') {
    const exacts = ['الاسم الثلاثي واللقب', 'الاسم الرباعي واللقب', 'الاسم الكامل', 'اسم المواطن', 'الاسم الثلاثي', 'الاسم الرباعي', 'الاسم'];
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
    return norm.findIndex((h) => h.includes('تحصيل') || h.includes('دراسي') || h.includes('شهاد'));
  }

  if (kind === 'marital') {
    return norm.findIndex((h) => h.includes('زوجي') || h.includes('اجتماعي'));
  }

  return norm.findIndex((h) => h === 'ت' || h === 'التسلسل');
}

export const onRequest = async (context: {
  request: Request;
  env: Env;
}): Promise<Response> => {
  const { request, env } = context;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...headers,
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
    });
  }

  if (request.method !== 'POST') {
    return new Response(
      JSON.stringify({ ok: false, error: 'METHOD_NOT_ALLOWED' }),
      { status: 405, headers },
    );
  }

  const body = (await request.json().catch(() => null)) as {
    action?: string;
    requestCode?: string;
    phone?: string;
    spreadsheetId?: string;
    sheetName?: string;
    shortageColumn?: string;
    services?: string[];
    endpointOverride?: string;
  } | null;

  if (!body || !body.action || !ALLOWED_READONLY_ACTIONS.has(body.action)) {
    return new Response(
      JSON.stringify({ ok: false, error: 'READ_ONLY_INQUIRY_ENDPOINT' }),
      { status: 403, headers },
    );
  }

  try {
    if (body.action === 'lookupSheetByPhone') {
      const targetCanon = canonicalPhone(String(body.phone || ''));
      if (targetCanon.length < 7) {
        return new Response(
          JSON.stringify({ ok: false, error: 'INVALID_PHONE' }),
          { status: 400, headers },
        );
      }

      const rawSheetId = String(body.spreadsheetId || '').trim();
      const envSheetId = String(env.GOOGLE_SHEETS_SPREADSHEET_ID || '').trim();
      const spreadsheetId =
        SPREADSHEET_ID_REGEX.test(rawSheetId) &&
        rawSheetId !== LEGACY_TEST_SPREADSHEET_ID
          ? rawSheetId
          : SPREADSHEET_ID_REGEX.test(envSheetId)
            ? envSheetId
            : '';

      if (!spreadsheetId) {
        return new Response(JSON.stringify({ ok: true, record: null }), {
          status: 200,
          headers,
        });
      }

      const sheetName = String(body.sheetName || '').trim().slice(0, 120);
      const url = new URL(
        `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq`,
      );
      url.searchParams.set('tqx', 'out:json');
      if (sheetName) {
        url.searchParams.set('sheet', sheetName);
      }

      const gvizRes = await fetch(url.toString(), { redirect: 'follow' });
      if (!gvizRes.ok) {
        return new Response(
          JSON.stringify({ ok: false, error: 'SHEET_UNAVAILABLE' }),
          { status: 502, headers },
        );
      }

      const rawText = await gvizRes.text();
      const match = rawText.match(/setResponse\(([\s\S]+)\);?/);
      if (!match) {
        return new Response(
          JSON.stringify({ ok: false, error: 'SHEET_PARSE_ERROR' }),
          { status: 502, headers },
        );
      }

      const parsed = JSON.parse(match[1]) as {
        status?: string;
        table?: GvizTable;
      };
      const table = parsed.table;
      const cols = table?.cols || [];
      let rows = table?.rows || [];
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
        String(body.shortageColumn || ''),
        'shortage',
      );
      const eduCol = findColumnIndex(headerLabels, '', 'education');
      const maritalCol = findColumnIndex(headerLabels, '', 'marital');
      const serialCol = findColumnIndex(headerLabels, '', 'serial');

      if (phoneCol < 0) {
        return new Response(
          JSON.stringify({ ok: false, error: 'PHONE_COLUMN_NOT_FOUND' }),
          { status: 422, headers },
        );
      }

      for (const row of rows) {
        const cells = row.c || [];
        const rawPhone = extractCellString(cells[phoneCol]);
        if (canonicalPhone(rawPhone) === targetCanon) {
          const shortageText =
            shortageCol >= 0 ? extractCellString(cells[shortageCol]) : '';
          return new Response(
            JSON.stringify({
              ok: true,
              record: {
                fullName:
                  nameCol >= 0 ? extractCellString(cells[nameCol]) : 'مواطن كريم',
                phone: formatDisplayPhone(rawPhone),
                motherName:
                  motherCol >= 0 ? extractCellString(cells[motherCol]) : '',
                address:
                  addressCol >= 0 ? extractCellString(cells[addressCol]) : '',
                shortage: shortageText,
                hasShortage: isMeaningfulShortage(shortageText),
                education: eduCol >= 0 ? extractCellString(cells[eduCol]) : '',
                maritalStatus:
                  maritalCol >= 0 ? extractCellString(cells[maritalCol]) : '',
                serialNumber:
                  serialCol >= 0 ? extractCellString(cells[serialCol]) : '',
              },
            }),
            { status: 200, headers },
          );
        }
      }

      return new Response(JSON.stringify({ ok: true, record: null }), {
        status: 200,
        headers,
      });
    }

    if (body.action === 'countSheetRows') {
      const rawSheetId = String(body.spreadsheetId || '').trim();
      const envSheetId = String(env.GOOGLE_SHEETS_SPREADSHEET_ID || '').trim();
      const spreadsheetId =
        SPREADSHEET_ID_REGEX.test(rawSheetId) &&
        rawSheetId !== LEGACY_TEST_SPREADSHEET_ID
          ? rawSheetId
          : SPREADSHEET_ID_REGEX.test(envSheetId)
            ? envSheetId
            : '';

      if (!spreadsheetId) {
        return new Response(
          JSON.stringify({ ok: false, error: 'INVALID_SPREADSHEET_ID' }),
          { status: 400, headers },
        );
      }

      const sheetName = String(body.sheetName || '').trim().slice(0, 120);
      const url = new URL(
        `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq`,
      );
      url.searchParams.set('tqx', 'out:json');
      if (sheetName) {
        url.searchParams.set('sheet', sheetName);
      }

      const gvizRes = await fetch(url.toString(), { redirect: 'follow' });
      if (!gvizRes.ok) {
        return new Response(
          JSON.stringify({ ok: false, error: 'SHEET_UNAVAILABLE' }),
          { status: 502, headers },
        );
      }

      const rawText = await gvizRes.text();
      const match = rawText.match(/setResponse\(([\s\S]+)\);?/);
      if (!match) {
        return new Response(
          JSON.stringify({ ok: false, error: 'SHEET_PARSE_ERROR' }),
          { status: 502, headers },
        );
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
        String(body.shortageColumn || ''),
        'shortage',
      );
      const nonEmptyRows = rows.filter((r) =>
        (r.c || []).some((cell) => extractCellString(cell).length > 0),
      );
      const total = nonEmptyRows.length;
      const shortage =
        shortageCol >= 0
          ? nonEmptyRows.filter((r) =>
              isMeaningfulShortage(extractCellString((r.c || [])[shortageCol])),
            ).length
          : 0;
      const complete = Math.max(0, total - shortage);

      return new Response(
        JSON.stringify({ ok: true, total, complete, shortage }),
        { status: 200, headers },
      );
    }

    const candidateEndpoint =
      (typeof body.endpointOverride === 'string' &&
      APPS_SCRIPT_URL_REGEX.test(body.endpointOverride.trim())
        ? body.endpointOverride.trim()
        : '') || (env.GOOGLE_SHEETS_READONLY_URL || '').trim();

    if (!candidateEndpoint || !APPS_SCRIPT_URL_REGEX.test(candidateEndpoint)) {
      return new Response(
        JSON.stringify({ ok: false, error: 'SHEETS_READONLY_NOT_CONFIGURED' }),
        { status: 503, headers },
      );
    }

    if (body.action === 'lookupRequest') {
      const requestCode = String(body.requestCode || '').trim();
      const phone = String(body.phone || '').trim();
      const services =
        Array.isArray(body.services) && body.services.length > 0
          ? body.services.slice(0, 12)
          : [
              'medical-assistance',
              'humanitarian-assistance',
              'livelihood-support',
              'citizen-profile',
              'review',
            ];

      for (const service of services) {
        const upstream = await fetch(candidateEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'lookupRequest',
            service,
            requestCode,
            phone,
          }),
          redirect: 'follow',
        });
        if (!upstream.ok) continue;
        const result = (await upstream.json().catch(() => null)) as {
          ok?: boolean;
          request?: {
            requestCode?: string;
            status?: string;
            createdAt?: string;
          } | null;
        } | null;
        if (result?.ok && result.request) {
          return new Response(
            JSON.stringify({
              ok: true,
              request: {
                requestCode: result.request.requestCode || requestCode,
                serviceId: service,
                serviceTitle: service,
                status: result.request.status || 'قيد المراجعة',
                createdAt: result.request.createdAt || '',
              },
            }),
            { status: 200, headers },
          );
        }
      }

      return new Response(JSON.stringify({ ok: true, request: null }), {
        status: 200,
        headers,
      });
    }

    const upstream = await fetch(candidateEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: body.action }),
      redirect: 'follow',
    });
    const text = await upstream.text();
    return new Response(text, {
      status: upstream.ok ? 200 : upstream.status,
      headers,
    });
  } catch {
    return new Response(
      JSON.stringify({ ok: false, error: 'SHEETS_UPSTREAM_UNAVAILABLE' }),
      { status: 502, headers },
    );
  }
};
