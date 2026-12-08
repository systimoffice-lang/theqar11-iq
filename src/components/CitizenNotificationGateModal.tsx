import { useState } from 'react';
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
} from 'lucide-react';
import { activateCitizenNotificationsComplete } from '../lib/pushNotifications';
import type { CitizenProfile } from '../types/portal';

interface Props {
  citizen: CitizenProfile;
  vapidPublicKey?: string;
  onActivated: (optInAt: string) => void;
  onNotice: (msg: string) => void;
}

export function CitizenNotificationGateModal({
  citizen,
  vapidPublicKey,
  onActivated,
  onNotice,
}: Props) {
  const [submitting, setSubmitting] = useState(false);
  const [phase, setPhase] = useState<
    'prompt' | 'denied' | 'ios_home_screen_required'
  >('prompt');

  const handleActivate = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const result = await activateCitizenNotificationsComplete(
        citizen,
        vapidPublicKey,
      );

      if (result.status === 'denied') {
        setPhase('denied');
        onNotice('يرجى السماح بالإشعارات من إعدادات المتصفح ليتم فتح حسابك وتلقي التنبيهات.');
        return;
      }

      if (result.status === 'ios_home_screen_required') {
        setPhase('ios_home_screen_required');
        return;
      }

      const nowIso = result.optInAt || new Date().toISOString();
      onNotice(
        result.pushSubscribed
          ? 'تم تفعيل الإشعارات الصوتية والفورية بشكل دائم لحسابك وهاتفك.'
          : 'تم تفعيل الإشعارات الدائمة في حسابك بنجاح.',
      );
      onActivated(nowIso);
    } catch {
      onNotice('حدث خطأ أثناء تفعيل الإشعارات. يرجى إعادة المحاولة.');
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
    >
      <div className="modal notif-gate-modal">
        <div className="notif-gate-seal" aria-hidden="true">
          <div className="notif-gate-pulse" />
          <BellRing size={30} />
        </div>

        <span className="notif-gate-kicker">
          <Crown size={14} /> تفعيل إلزامي لمرة واحدة فقط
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
              <strong>يُطلب لمرة واحدة ويبقى مفعّلاً دائماً</strong>
              <small>لن يُطلب منك هذا التفعيل مرة أخرى بعد التأكيد</small>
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
                <b> «الإشعارات (Notifications)» ← «السماح (Allow)»</b>، ثم اضغط
                على زر التحقق أدناه.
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
                لكي تصلك الإشعارات بالصوت والهاتف مغلق على iPhone، اضغط على زر{' '}
                <Share size={13} style={{ display: 'inline', verticalAlign: 'middle' }} />{' '}
                <b>المشاركة</b> في أسفل المتصفح ثم اختر{' '}
                <b>«إضافة إلى الشاشة الرئيسية» (Add to Home Screen)</b> وافتح
                التطبيق منها لتفعيل التنبيهات دائماً.
              </p>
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
            {phase === 'denied' ? <RefreshCw size={18} /> : <BellRing size={18} />}
            <span>
              {submitting
                ? 'جارٍ تفعيل الإشعارات الدائمة…'
                : phase === 'denied'
                  ? 'لقد سمحت بالإشعارات — تحقق واستمر'
                  : 'تفعيل الإشعارات الدائمة الآن'}
            </span>
          </button>

          {phase === 'ios_home_screen_required' && (
            <button
              type="button"
              className="btn btn-light"
              onClick={async () => {
                setSubmitting(true);
                try {
                  const res = await activateCitizenNotificationsComplete(
                    citizen,
                    vapidPublicKey,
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
        </div>
      </div>
    </div>
  );
}
