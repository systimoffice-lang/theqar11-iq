import {
  CalendarDays,
  CheckCircle2,
  Clock3,
  FileSpreadsheet,
  Lock,
  MessageSquareText,
  Phone,
  Printer,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { PortalRequest, PortalService } from '../types/portal';
import { ServiceIcon } from './IconResolver';

interface Props {
  request: PortalRequest;
  service?: PortalService;
  compact?: boolean;
}

function resolveStatusSummary(status: string): {
  tone: 'complete' | 'rejected' | 'pending';
  headline: string;
  description: string;
} {
  if (status === 'مقبول' || status === 'مكتمل') {
    return {
      tone: 'complete',
      headline:
        status === 'مكتمل'
          ? 'تم إنجاز واعتماد الاستمارة رسمياً'
          : 'تمت الموافقة المبدئية على الاستمارة',
      description:
        'استمارتك محفوظة وموثقة لدى إدارة مجموعة المركز وفق البيانات المدونة أعلاه.',
    };
  }
  if (status === 'مرفوض') {
    return {
      tone: 'rejected',
      headline: 'تعذر اعتماد الاستمارة بصورتها الحالية',
      description:
        'يرجى مراجعة ملاحظة الإدارة المرفقة أو التواصل مع المكتب المختص لاستكمال المتطلبات.',
    };
  }
  if (status === 'قيد التدقيق') {
    return {
      tone: 'pending',
      headline: 'الاستمارة قيد التدقيق والمطابقة',
      description:
        'تخضع البيانات المرفقة حالياً للمراجعة التفصيلية من قبل اللجنة المختصة.',
    };
  }
  return {
    tone: 'pending',
    headline: 'تم استلام الاستمارة وهي قيد المراجعة',
    description:
      'وصلت استمارتك بنجاح إلى منظومة الإدارة وسيتم إشعارك بأي تحديث فور مراجعتها.',
  };
}

export function RoyalSubmittedFormDossier({
  request,
  service,
  compact = false,
}: Props) {
  const fieldEntries = Object.entries(request.fields || {}).filter(
    ([key]) => key.trim().length > 0,
  );

  // Build ordered list respecting service.fields definition first, then any legacy/extra keys
  const orderedFields: Array<{
    key: string;
    label: string;
    value: string;
    type?: string;
  }> = [];
  const seenKeys = new Set<string>();

  if (service?.fields?.length) {
    for (const def of service.fields) {
      const val =
        request.fields?.[def.name] ??
        request.fields?.[def.key] ??
        '';
      if (val !== undefined && val !== '') {
        orderedFields.push({
          key: def.key || def.name,
          label: def.name,
          value: String(val),
          type: def.type,
        });
        seenKeys.add(def.name);
        seenKeys.add(def.key);
      }
    }
  }

  for (const [key, val] of fieldEntries) {
    if (!seenKeys.has(key)) {
      orderedFields.push({
        key,
        label: key,
        value: String(val ?? ''),
      });
    }
  }

  const statusMeta = resolveStatusSummary(request.status);
  const createdFormatted = new Date(request.createdAt).toLocaleDateString('ar-IQ', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const updatedFormatted = request.updatedAt
    ? new Date(request.updatedAt).toLocaleDateString('ar-IQ', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : createdFormatted;

  return (
    <article
      className={`royal-card royal-dossier-card ${compact ? 'royal-dossier-compact' : ''}`}
      aria-label={`استمارة ${request.serviceTitle}`}
    >
      <div className="royal-card-frame" />

      <div className="royal-card-head">
        <div className="royal-crest">
          {service?.iconName ? (
            <ServiceIcon name={service.iconName} size={25} />
          ) : (
            <FileSpreadsheet size={25} />
          )}
        </div>
        <div className="royal-head-text">
          <span className="royal-org">
            حركة الصادقون - مجموعة المركز · استمارة خدمة إلكترونية معتمدة
          </span>
          <h3>{request.serviceTitle}</h3>
        </div>
        <div className="royal-serial">
          <span>رقم المرجع</span>
          <strong dir="ltr" className="tabular-nums">
            {request.requestCode}
          </strong>
        </div>
      </div>

      <div className="royal-card-body">
        <div className="royal-identity-banner">
          <span className="royal-identity-kicker">
            وثيقة استمارة مقدّمة إلكترونياً
          </span>
          <h2 className="royal-citizen-name">{request.applicantName}</h2>
          <p className="royal-secondary-meta">
            رقم الهاتف:{' '}
            <span dir="ltr" className="tabular-nums">
              {request.phone}
            </span>{' '}
            · تاريخ التقديم:{' '}
            <span className="tabular-nums">{createdFormatted}</span> · حالة الطلب:{' '}
            <strong>{request.status}</strong>
          </p>
        </div>

        {/* Section 1: Applicant & Document Metadata */}
        <div className="royal-ledger-section">
          <div className="royal-ledger-head">
            <span>١</span>
            <h4>البيانات المرجعية للمعاملة</h4>
          </div>
          <div className="royal-ledger-grid">
            <div className="royal-ledger-item">
              <div className="royal-ledger-label">
                <UserCheck size={14} />
                <span>اسم مقدم الطلب</span>
              </div>
              <div className="royal-ledger-val">{request.applicantName || '—'}</div>
            </div>
            <div className="royal-ledger-item">
              <div className="royal-ledger-label">
                <Phone size={14} />
                <span>رقم الهاتف المرتبط</span>
              </div>
              <div
                className="royal-ledger-val tabular-nums"
                dir="ltr"
                style={{ textAlign: 'right' }}
              >
                {request.phone || '—'}
              </div>
            </div>
            <div className="royal-ledger-item">
              <div className="royal-ledger-label">
                <CalendarDays size={14} />
                <span>تاريخ تقديم الاستمارة</span>
              </div>
              <div className="royal-ledger-val tabular-nums">{createdFormatted}</div>
            </div>
            <div className="royal-ledger-item">
              <div className="royal-ledger-label">
                <Clock3 size={14} />
                <span>آخر تحديث إداري</span>
              </div>
              <div className="royal-ledger-val tabular-nums">{updatedFormatted}</div>
            </div>
          </div>
        </div>

        {/* Section 2: Submitted Form Fields */}
        <div className="royal-ledger-section">
          <div className="royal-ledger-head">
            <span>٢</span>
            <h4>حقول الاستمارة المعبّأة</h4>
            <small className="royal-ledger-count tabular-nums">
              {orderedFields.length.toLocaleString('ar-IQ')} حقول
            </small>
          </div>

          {orderedFields.length === 0 ? (
            <div className="royal-dossier-empty-fields">
              <ShieldCheck size={18} />
              <span>تم تسجيل هذه المعاملة بالبيانات الأساسية للمواطن دون حقول إضافية.</span>
            </div>
          ) : (
            <div className="royal-ledger-grid">
              {orderedFields.map((item) => {
                const isNumericLike =
                  item.type === 'tel' ||
                  item.type === 'number' ||
                  item.type === 'date';
                const isWide =
                  item.type === 'textarea' || item.value.length > 52;
                return (
                  <div
                    key={item.key}
                    className={`royal-ledger-item ${isWide ? 'royal-ledger-item-wide' : ''}`}
                  >
                    <div className="royal-ledger-label">
                      <span>{item.label}</span>
                    </div>
                    <div
                      className={`royal-ledger-val ${isNumericLike ? 'tabular-nums' : ''}`}
                      dir={item.type === 'tel' ? 'ltr' : undefined}
                      style={item.type === 'tel' ? { textAlign: 'right' } : undefined}
                    >
                      {item.value || '—'}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Section 3: Official Status & Admin Notes */}
        <div
          className={`royal-status ${
            statusMeta.tone === 'complete'
              ? 'royal-status-complete'
              : statusMeta.tone === 'rejected'
                ? 'royal-status-shortage'
                : 'royal-status-pending'
          }`}
        >
          <div className="royal-status-head">
            {statusMeta.tone === 'complete' ? (
              <CheckCircle2 size={22} />
            ) : statusMeta.tone === 'rejected' ? (
              <XCircle size={22} />
            ) : (
              <Clock3 size={22} />
            )}
            <div>
              <strong>{statusMeta.headline}</strong>
              <span>الحالة الحالية: {request.status}</span>
            </div>
          </div>
          <p className="royal-status-message">{statusMeta.description}</p>

          {request.adminNotes && (
            <div className="royal-dossier-admin-note">
              <div className="royal-dossier-note-head">
                <MessageSquareText size={15} />
                <span>ملاحظة الإدارة والرد الرسمي</span>
              </div>
              <p>{request.adminNotes}</p>
            </div>
          )}
        </div>
      </div>

      <div className="royal-card-foot">
        <span className="royal-verified-sign">
          <Lock size={15} />
          استمارة إلكترونية رسمية · محفوظة حصرياً في سجل المواطن والإدارة
        </span>
        <div className="royal-foot-actions no-print">
          <button
            type="button"
            className="btn btn-outline-dark"
            onClick={() => window.print()}
          >
            <Printer size={15} />
            طباعة الاستمارة
          </button>
        </div>
      </div>
    </article>
  );
}
