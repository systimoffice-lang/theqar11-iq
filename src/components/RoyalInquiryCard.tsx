import {
  AlertTriangle,
  Award,
  CheckCircle2,
  MapPin,
  Phone,
  Printer,
  RotateCcw,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import type { CitizenSheetLookupResult } from '../types/portal';

interface Props {
  result: CitizenSheetLookupResult;
  onReset: () => void;
}

export function RoyalInquiryCard({ result, onReset }: Props) {
  return (
    <section
      className="royal-card"
      aria-label="البطاقة الملكية لنتيجة الاستعلام"
    >
      <div className="royal-card-frame" aria-hidden="true" />

      {/* Royal Top Crest Header */}
      <header className="royal-card-head">
        <div className="royal-crest">
          <Award size={26} />
        </div>
        <div className="royal-head-text">
          <span className="royal-org">حركة الصادقون · مجموعة المركز</span>
          <h3>{result.inquiryTitle}</h3>
        </div>
        {result.serialNumber && (
          <div className="royal-serial tabular-nums">
            <span>التسلسل</span>
            <strong>{result.serialNumber}</strong>
          </div>
        )}
      </header>

      {/* Citizen Prominent Name & Registry Details */}
      <div className="royal-card-body">
        <div className="royal-identity-banner">
          <span className="royal-identity-kicker">وثيقة الاستعلام الرسمية</span>
          <h2 className="royal-citizen-name">{result.fullName}</h2>
          {(result.education || result.maritalStatus) && (
            <p className="royal-secondary-meta">
              {result.education && <span>التحصيل: {result.education}</span>}
              {result.education && result.maritalStatus && (
                <span aria-hidden="true"> · </span>
              )}
              {result.maritalStatus && (
                <span>الحالة الزوجية: {result.maritalStatus}</span>
              )}
            </p>
          )}
        </div>

        <div className="royal-details-grid">
          <div className="royal-field-cell">
            <span className="royal-field-label">
              <User size={15} /> اسم المواطن
            </span>
            <strong className="royal-field-value">{result.fullName}</strong>
          </div>

          <div className="royal-field-cell">
            <span className="royal-field-label">
              <Phone size={15} /> رقم الهاتف
            </span>
            <strong className="royal-field-value tabular-nums" dir="ltr">
              {result.phone}
            </strong>
          </div>

          <div className="royal-field-cell">
            <span className="royal-field-label">
              <Users size={15} /> اسم الأم
            </span>
            <strong className="royal-field-value">
              {result.motherName || 'غير مسجل'}
            </strong>
          </div>

          <div className="royal-field-cell">
            <span className="royal-field-label">
              <MapPin size={15} /> العنوان
            </span>
            <strong className="royal-field-value">
              {result.address || 'غير مسجل'}
            </strong>
          </div>
        </div>

        {/* Shortage Condition Panel */}
        {result.hasShortage ? (
          <div className="royal-status royal-status-shortage" role="alert">
            <div className="royal-status-head">
              <AlertTriangle size={22} />
              <div>
                <strong>تنبيه: يوجد نقص في معاملتك</strong>
                <span>حالة التدقيق · يتطلب استكمالاً</span>
              </div>
            </div>
            <p className="royal-status-message">
              الأخ/الأخت الكريم <b>{result.fullName}</b>، نود إعلامك بأن
              معاملتك تحتوي على نقص مسجّل في البيانات أو المستمسكات. يرجى
              الاطلاع على التفاصيل أدناه ومراجعة المركز لاستكمالها:
            </p>
            <div className="royal-shortage-note">
              <span>تفاصيل عمود النقوصات:</span>
              <strong>{result.shortage}</strong>
            </div>
          </div>
        ) : (
          <div className="royal-status royal-status-complete" role="status">
            <div className="royal-status-head">
              <CheckCircle2 size={22} />
              <div>
                <strong>تم رفع معاملتك كاملة بنجاح</strong>
                <span>حالة التدقيق · ملف مكتمل وخالٍ من النقوصات</span>
              </div>
            </div>
            <p className="royal-status-message">
              جزيل الشكر والتقدير للأخ/الأخت الكريم <b>{result.fullName}</b> على
              دقة معلوماتك والتزامك الكامل. يسعدنا إعلامك بأن معاملتك خالية من
              أي نقوصات وقد <b>تم رفع معاملتك كاملة</b> أصولياً، مع خالص
              تمنياتنا لك بالتوفيق والسداد.
            </p>
          </div>
        )}
      </div>

      {/* Footer Seal & Actions */}
      <footer className="royal-card-foot">
        <span className="royal-verified-sign">
          <ShieldCheck size={15} /> صادرة إلكترونياً عن بوابة حركة الصادقون -
          مجموعة المركز
        </span>
        <div className="royal-foot-actions no-print">
          <button
            type="button"
            className="btn btn-outline-dark"
            onClick={() => window.print()}
          >
            <Printer size={15} /> طباعة البطاقة
          </button>
          <button type="button" className="btn btn-gold" onClick={onReset}>
            <RotateCcw size={15} /> استعلام برقم آخر
          </button>
        </div>
      </footer>
    </section>
  );
}
