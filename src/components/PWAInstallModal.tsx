import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../lib/usePWAInstall';

interface Props {
  onClose: () => void;
  onNotice: (msg: string) => void;
}

export function PWAInstallModal({ onClose, onNotice }: Props) {
  const pwa = usePWAInstall();
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (pwa.isInstalled) {
      onClose();
    }
  }, [pwa.isInstalled, onClose]);

  const handleAutoInstall = async () => {
    if (installing) return;
    setInstalling(true);
    try {
      const accepted = await pwa.promptInstall();
      if (accepted) {
        onNotice('تم بدء تثبيت تطبيق حركة الصادقون - مجموعة المركز على جهازك تلقائياً.');
        onClose();
      }
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div
      className="modal-backdrop notif-gate-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-modal-title"
      onClick={onClose}
    >
      <div
        className="modal pwa-install-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="modal-close"
          onClick={onClose}
          aria-label="إغلاق نافذة تثبيت التطبيق"
        >
          <X size={20} />
        </button>

        <div className="pwa-install-modal-head">
          <div className="pwa-install-app-icon" aria-hidden="true">
            <img src="/pwa-192x192.png" alt="" />
          </div>
          <div>
            <span className="kicker">التطبيق الرسمي للموبايل وسطح المكتب</span>
            <h2 id="pwa-install-modal-title">تحميل تطبيق حركة الصادقون</h2>
            <p>
              ثبّت البوابة على شاشة هاتفك الرئيسية لتعمل كتطبيق مستقل مع وصول سريع وإشعارات صوتية فورية.
            </p>
          </div>
        </div>

        <div className="pwa-install-benefits">
          <div>
            <CheckCircle2 size={16} />
            <span>أيقونة رسمية مباشرة على الشاشة الرئيسية للموبايل</span>
          </div>
          <div>
            <CheckCircle2 size={16} />
            <span>وصول فوري لملف المواطن، الخدمات، والاستعلامات</span>
          </div>
          <div>
            <CheckCircle2 size={16} />
            <span>يدعم وصول الإشعارات بالصوت حتى عند إغلاق المتصفح</span>
          </div>
        </div>

        {pwa.canAutoInstall ? (
          <div className="pwa-install-direct-box">
            <p>جهازك جاهز للتثبيت المباشر التلقائي بضغطة واحدة:</p>
            <button
              type="button"
              className="btn btn-gold pwa-install-cta-btn"
              onClick={() => void handleAutoInstall()}
              disabled={installing}
            >
              <Download size={18} />
              <span>{installing ? 'جارٍ فتح نافذة التثبيت…' : 'تثبيت التطبيق على الجهاز تلقائياً'}</span>
            </button>
          </div>
        ) : pwa.isIos ? (
          <div className="pwa-install-steps-card">
            <strong>
              <Smartphone size={17} /> طريقة التثبيت على هواتف آيفون وآيباد (Safari)
            </strong>
            <ol>
              <li>
                اضغط على زر <b>المشاركة</b>{' '}
                <Share size={15} className="inline-step-icon" /> في شريط متصفح Safari.
              </li>
              <li>
                اسحب القائمة للأعلى واختر{' '}
                <b>«إضافة إلى الشاشة الرئيسية»</b>{' '}
                <PlusSquare size={15} className="inline-step-icon" />.
              </li>
              <li>
                اضغط <b>«إضافة»</b> في الزاوية ليظهر التطبيق فوراً على شاشة هاتفك.
              </li>
            </ol>
          </div>
        ) : (
          <div className="pwa-install-steps-card">
            <strong>
              <Smartphone size={17} /> طريقة التثبيت على أجهزة أندرويد والمتصفح
            </strong>
            <ol>
              <li>
                افتح الموقع باستخدام متصفح <b>Chrome</b> أو <b>Edge</b> أو متصفح سامسونج.
              </li>
              <li>
                اضغط على أيقونة القائمة{' '}
                <MoreVertical size={15} className="inline-step-icon" /> في أعلى المتصفح.
              </li>
              <li>
                اختر <b>«تثبيت التطبيق»</b> أو <b>«الإضافة إلى الشاشة الرئيسية»</b> وسيتم تثبيته تلقائياً.
              </li>
            </ol>
          </div>
        )}

        <div className="pwa-install-modal-foot">
          <button
            type="button"
            className="btn btn-outline-dark"
            onClick={onClose}
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
