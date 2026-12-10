import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Crown,
  RefreshCw,
  Share,
  ShieldCheck,
  Smartphone,
  Volume2,
  X,
} from 'lucide-react';
import { activateCitizenNotificationsComplete } from '../lib/pushNotifications';
import type { CitizenProfile } from '../types/portal';

interface Props {
  citizen: CitizenProfile;
  vapidPublicKey?: string;
  onActivated: (optInAt: string) => void;
  onDismiss: () => void;
  onNotice: (msg: string) => void;
}

function explainPushFailureReason(code?: string): string {
  if (!code || code === 'VAPID_KEY_MISSING') {
    return 'مفتاح الإشعارات المركزي (VAPID) غير متاح بعد في الخادم — تواصل مع الإدارة لفتح لوحة الإدارة وتحديث تهيئة الخادم، أو أعد المحاولة بعد قليل.';
  }
  if (code === 'SW_UNAVAILABLE') {
    return 'تعذر تشغيل خدمة الخلفية (Service Worker) في هذا المتصفح. جرّب فتح الموقع عبر متصفح Chrome أو تثبيت التطبيق.';
  }
  if (code === 'FIRESTORE_SUBSCRIPTION_SAVE_FAILED') {
    return 'تعذر حفظ ربط الهاتف في قاعدة البيانات. تحقق من الاتصال ثم أعد المحاولة.';
  }
  return 'تم منح الإذن ولكن تعذر إكمال تسجيل الهاتف لدى مزوّد التنبيهات (تحقق من الاتصال أو جرّب متصفح Chrome).';
}

export function CitizenNotificationGateModal({
  citizen,
  vapidPublicKey,
  onActivated,
  onDismiss,
  onNotice,
}: Props) {
  const [submitting, setSubmitting] = useState(false);
  const [pushDiagnosticError, setPushDiagnosticError] = useState('');
  const [phase, setPhase] = useState<
    'prompt' | 'denied' | 'ios_home_screen_required' | 'push_incomplete'
  >('prompt');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDismiss]);

  const handleActivate = async () => {
    if (submitting) return;
    setSubmitting(true);
    setPushDiagnosticError('');
    try {
      const result = await activateCitizenNotificationsComplete(
        citizen,
        vapidPublicKey,
      );

      if (result.status === 'denied') {
        setPhase('denied');
        onNotice('المتصفح يحظر الإشعارات حالياً. يمكنك تفعيلها من الإعدادات أو إغلاق النافذة مؤقتاً.');
        return;
      }

      if (result.status === 'ios_home_screen_required') {
        setPhase('ios_home_screen_required');
        return;
      }

      const nowIso = result.optInAt || new Date().toISOString();
      if (!result.pushSubscribed && result.status === 'activated') {
        setPushDiagnosticError(explainPushFailureReason(result.pushError));
        setPhase('push_incomplete');
        onNotice('تم تفعيل الإشعارات داخل البوابة، لكن ربط قفل الشاشة لهذا الهاتف لم يكتمل بعد.');
        return;
      }

      onNotice(
        result.pushSubscribed
          ? 'تم تفعيل الإشعارات الصوتية والفورية بشكل دائم لحسابك وهاتفك حتى عند قفل الشاشة.'
          : 'تم تفعيل إشعارات البوابة داخل حسابك بنجاح.',
      );
      onActivated(nowIso);
    } catch {
      onNotice('حدث خطأ أثناء تفعيل الإشعارات. يمكنك إعادة المحاولة أو المتابعة.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop notif-gate-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="citizen-notif-gate-title"
      onClick={onDismiss}
    >
      <div className="modal notif-gate-modal" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="modal-close"
          onClick={onDismiss}
          aria-label="إغلاق نافذة الإشعارات"
          title="إغلاق"
        >
          <X size={20} />
        </button>

        <div className="notif-gate-seal" aria-hidden="true">
          <div className="notif-gate-pulse" />
          <BellRing size={30} />
        </div>

        <span className="notif-gate-kicker">
          <Crown size={14} /> تنبيهات البوابة الرسمية (اختياري)
        </span>

        <h2 id="citizen-notif-gate-title">
          أهلاً بك {citizen.fullName.split(' ')[0]} · فعّل الإشعارات الرسمية الآن
        </h2>

        <div className="notif-gate-klische">
          <p>
            <strong>
              فعّل الإشعارات حتى تصلك كل الخدمات والتقديمات المهمة مثل:
            </strong>{' '}
            <span>التعيينات، التسجيل الجديد، قطع الأراضي</span>، وكافة الإعلانات
            والتحديثات الرسمية من{' '}
            <b>حركة الصادقون - مجموعة المركز</b> مباشرةً بالصوت والتفاصيل
            الدقيقة حتى لو كان الهاتف مغلقاً أو الموقع غير مفتوح.
          </p>
        </div>

        <div className="notif-gate-pillars">
          <div className="notif-gate-pillar">
            <CheckCircle2 size={17} />
            <div>
              <strong>تنبيهات التعيينات وقطع الأراضي</strong>
              <small>إشعار فوري لحظة فتح أي تقديم أو وجبة جديدة</small>
            </div>
          </div>
          <div className="notif-gate-pillar">
            <Volume2 size={17} />
            <div>
              <strong>وصول الإشعار مع نغمة صوتية</strong>
              <small>يصلك التنبيه بالصوت والصورة حتى عند قفل الهاتف</small>
            </div>
          </div>
          <div className="notif-gate-pillar">
            <ShieldCheck size={17} />
            <div>
              <strong>يُفعّل لمرة واحدة ويبقى محفوظاً لحسابك</strong>
              <small>يمكنك التخطي الآن وتفعيله في أي وقت من ملفك الشخصي</small>
            </div>
          </div>
        </div>

        {phase === 'denied' && (
          <div className="notif-gate-help-box" role="alert">
            <AlertTriangle size={18} />
            <div>
              <strong>تم حظر الإشعارات في المتصفح مسبقاً</strong>
              <p>
                اضغط على أيقونة القفل أو الإعدادات بجانب عنوان الموقع في الأعلى ← اختر
                <b> «الإشعارات (Notifications)» ← «السماح (Allow)»</b>، أو اضغط إغلاق
                للمتابعة وتصفح ملفك الشخصي.
              </p>
            </div>
          </div>
        )}

        {phase === 'ios_home_screen_required' && (
          <div className="notif-gate-help-box ios-guide" role="status">
            <Smartphone size={18} />
            <div>
              <strong>تفعيل الإشعارات على أجهزة الآيفون (iOS)</strong>
              <p>
                لكي تصلك الإشعارات والهاتف مغلق على iPhone، اضغط على زر{' '}
                <Share size={13} style={{ display: 'inline', verticalAlign: 'middle' }} />{' '}
                <b>المشاركة</b> في أسفل Safari ثم اختر{' '}
                <b>«إضافة إلى الشاشة الرئيسية» (Add to Home Screen)</b>، ثم افتح التطبيق
                من الأيقونة الجديدة واضغط تفعيل.
              </p>
            </div>
          </div>
        )}

        {phase === 'push_incomplete' && (
          <div className="notif-gate-help-box" role="alert">
            <AlertTriangle size={18} />
            <div>
              <strong>تنبيهات البوابة مفعّلة، لكن ربط قفل الشاشة لم يكتمل</strong>
              <p>{pushDiagnosticError}</p>
            </div>
          </div>
        )}

        <div className="notif-gate-actions">
          <button
            type="button"
            className="btn btn-gold notif-gate-cta"
            onClick={() => void handleActivate()}
            disabled={submitting}
          >
            {phase === 'denied' || phase === 'push_incomplete' ? (
              <RefreshCw size={18} />
            ) : (
              <BellRing size={18} />
            )}
            <span>
              {submitting
                ? 'جارٍ تفعيل الإشعارات الدائمة…'
                : phase === 'denied'
                  ? 'لقد سمحت بالإشعارات — تحقق واستمر'
                  : phase === 'push_incomplete'
                    ? 'إعادة محاولة ربط هذا الهاتف بقفل الشاشة'
                    : 'تفعيل الإشعارات الدائمة الآن'}
            </span>
          </button>

          {phase === 'ios_home_screen_required' && (
            <button
              type="button"
              className="btn btn-outline-dark"
              onClick={async () => {
                setSubmitting(true);
                try {
                  const res = await activateCitizenNotificationsComplete(
                    citizen,
                    vapidPublicKey,
                    { allowInAppOnlyOnIos: true },
                  );
                  onActivated(res.optInAt || new Date().toISOString());
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              تفعيل تنبيهات الحساب داخل البوابة والمتابعة
            </button>
          )}

          {phase === 'push_incomplete' && (
            <button
              type="button"
              className="btn btn-outline-dark"
              onClick={() => onActivated(new Date().toISOString())}
            >
              المتابعة داخل البوابة حالياً
            </button>
          )}

          <button
            type="button"
            className="btn btn-light"
            onClick={onDismiss}
          >
            لاحقاً (تخطي وإغلاق النافذة)
          </button>
        </div>
      </div>
    </div>
  );
}
