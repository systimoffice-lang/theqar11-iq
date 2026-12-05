import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Copy, Send, X } from 'lucide-react';
import { isValidPhone, normalizePhone } from '../lib/firebase';
import { submitServiceRequest } from '../lib/portal-firestore';
import type { CitizenProfile, PortalService } from '../types/portal';

interface Props {
  service: PortalService | null;
  citizenProfile: CitizenProfile | null;
  requestPrefix: string;
  onClose: () => void;
  onSubmitted: (requestCode: string) => void;
  onNotice: (msg: string) => void;
}

export function DynamicServiceModal({
  service,
  citizenProfile,
  requestPrefix,
  onClose,
  onSubmitted,
  onNotice,
}: Props) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedCode, setSubmittedCode] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!service) return;
    const initial: Record<string, string> = {};
    service.fields.forEach((f) => {
      if (citizenProfile) {
        if (f.key === 'full_name' || f.name.includes('الاسم')) {
          initial[f.key] = citizenProfile.fullName;
          return;
        }
        if (f.type === 'tel' || f.key === 'phone' || f.name.includes('الهاتف')) {
          initial[f.key] = citizenProfile.phone;
          return;
        }
        if (f.key === 'address' || f.name.includes('السكن')) {
          initial[f.key] = citizenProfile.address;
          return;
        }
      }
      initial[f.key] = '';
    });
    setValues(initial);
    setConsent(false);
    setSubmittedCode('');
    setCopied(false);
  }, [service, citizenProfile]);

  if (!service) return null;

  const findPrimaryNameAndPhone = () => {
    const nameField = service.fields.find(
      (f) => f.key === 'full_name' || f.name.includes('الاسم'),
    );
    const phoneField = service.fields.find(
      (f) => f.type === 'tel' || f.key === 'phone' || f.name.includes('الهاتف'),
    );

    const fallbackName =
      nameField ? values[nameField.key] : Object.values(values)[0] || '';
    const fallbackPhone =
      phoneField ? values[phoneField.key] : citizenProfile?.phone || '';

    return {
      applicantName: (fallbackName || citizenProfile?.fullName || '').trim(),
      phone: normalizePhone(fallbackPhone || ''),
    };
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const { applicantName, phone } = findPrimaryNameAndPhone();
    if (applicantName.length < 2) {
      onNotice('يرجى إدخال الاسم الكامل بشكل صحيح.');
      return;
    }
    if (!isValidPhone(phone)) {
      onNotice('يرجى إدخال رقم هاتف صحيح مكون من 7 إلى 15 رقماً.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitServiceRequest({
        service,
        fieldsValues: values,
        applicantName,
        phone,
        citizenUid: citizenProfile?.uid || null,
        requestPrefix,
      });
      setSubmittedCode(result.requestCode);
      onSubmitted(result.requestCode);
      onNotice(`تم استلام طلبك بنجاح. رقم الطلب: ${result.requestCode}`);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'UNKNOWN';
      if (reason === 'INVALID_PHONE') {
        onNotice('رقم الهاتف غير صالح. يرجى التأكد من الرقم.');
      } else {
        onNotice('تعذر إرسال الطلب إلى قاعدة البيانات. يرجى المحاولة مجدداً.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async () => {
    if (!submittedCode) return;
    try {
      await navigator.clipboard.writeText(submittedCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="modal-close"
          onClick={onClose}
          aria-label="إغلاق"
        >
          <X size={18} />
        </button>

        {submittedCode ? (
          <div className="receipt-box">
            <div className="receipt-icon">
              <CheckCircle2 size={32} />
            </div>
            <span className="kicker">تم تسجيل الطلب بنجاح</span>
            <h2>احتفظ برقم المتابعة</h2>
            <p className="muted">
              تم حفظ طلبك في المنظومة المركزية بنجاح. يمكنك متابعة حالته في أي
              وقت عبر صفحة الاستعلامات باستخدام رقم الطلب ورقم الهاتف.
            </p>
            <div className="receipt-code">
              <strong className="tabular-nums">{submittedCode}</strong>
              <button
                type="button"
                className="btn btn-light"
                onClick={() => void handleCopy()}
              >
                <Copy size={15} />
                {copied ? 'تم النسخ' : 'نسخ الرمز'}
              </button>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={onClose}
            >
              إغلاق النافذة
            </button>
          </div>
        ) : (
          <>
            <span className="kicker">استمارة إلكترونية</span>
            <h2>{service.title}</h2>
            <p className="muted">
              {service.desc || 'يرجى ملء الحقول بدقة. الحقول المشار إليها مطلوبة.'}
            </p>

            <form onSubmit={handleSubmit} className="request-form">
              {service.fields.map((field) => (
                <label key={field.key}>
                  <span>
                    {field.name}
                    {field.required ? ' *' : ''}
                  </span>
                  {field.type === 'textarea' ? (
                    <textarea
                      rows={3}
                      required={field.required}
                      value={values[field.key] || ''}
                      onChange={(e) =>
                        setValues((prev) => ({
                          ...prev,
                          [field.key]: e.target.value,
                        }))
                      }
                      placeholder={field.placeholder || `أدخل ${field.name}`}
                    />
                  ) : field.type === 'select' && field.options?.length ? (
                    <select
                      required={field.required}
                      value={values[field.key] || ''}
                      onChange={(e) =>
                        setValues((prev) => ({
                          ...prev,
                          [field.key]: e.target.value,
                        }))
                      }
                    >
                      <option value="">اختر {field.name}</option>
                      {field.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={
                        field.type === 'tel'
                          ? 'tel'
                          : field.type === 'number'
                            ? 'number'
                            : field.type === 'date'
                              ? 'date'
                              : 'text'
                      }
                      inputMode={field.type === 'tel' ? 'tel' : undefined}
                      required={field.required}
                      value={values[field.key] || ''}
                      onChange={(e) =>
                        setValues((prev) => ({
                          ...prev,
                          [field.key]: e.target.value,
                        }))
                      }
                      placeholder={field.placeholder || `أدخل ${field.name}`}
                    />
                  )}
                </label>
              ))}

              <label className="checkline">
                <input
                  type="checkbox"
                  required
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                <span>
                  أوافق على استخدام بيانات الاتصال والطلب بالقدر اللازم لمراجعته
                  والتواصل معي بشأنه.
                </span>
              </label>

              <button
                className="btn btn-primary"
                type="submit"
                disabled={submitting}
              >
                <Send size={17} />
                {submitting ? 'جارٍ الإرسال…' : 'إرسال الطلب'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
