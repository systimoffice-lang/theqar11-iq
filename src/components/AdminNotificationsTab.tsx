import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  CheckCircle2,
  Image as ImageIcon,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  NEWS_IMAGE_PRESETS,
  optimizeNotificationImageFile,
  sanitizeNotificationImageUrl,
} from '../data/portalAssets';
import { playRoyalNotificationSound, unlockNotificationAudio } from '../lib/notificationSound';
import {
  checkPushDispatchServerStatusAdmin,
  deleteNotificationAdmin,
  listCitizenPushSubscriptionsAdmin,
  listNotificationsAdmin,
  NOTIFICATION_CATEGORIES,
  recordAdminAuditLog,
  sendPortalNotificationAdmin,
} from '../lib/portal-firestore';
import type {
  AdminAuditLog,
  AdminProfile,
  CitizenProfile,
  CitizenPushSubscription,
  NotificationCategory,
  PortalNotification,
} from '../types/portal';

interface Props {
  admin: AdminProfile;
  citizens: CitizenProfile[];
  onAuditLogged?: (entry: AdminAuditLog) => void;
  onNotice: (msg: string) => void;
}

interface NotificationTemplate {
  id: string;
  label: string;
  category: NotificationCategory;
  title: string;
  body: string;
}

const NOTIFICATION_TEMPLATES: NotificationTemplate[] = [
  {
    id: 'tpl-appointments',
    label: 'قوائم التعيينات',
    category: 'appointments',
    title: 'إعلان وجبة التعيينات والدرجات الوظيفية الجديدة',
    body: 'نود إعلامكم بإطلاق التقديم على وجبة التعيينات الجديدة عبر بوابة حركة الصادقون - مجموعة المركز. يرجى الدخول إلى ملفك الشخصي ومراجعة التفاصيل والمستمسكات المطلوبة قبل انتهاء المدة المحددة.',
  },
  {
    id: 'tpl-registration',
    label: 'فتح تسجيل جديد',
    category: 'new_registration',
    title: 'فتح استمارة التسجيل الجديد للمواطنين',
    body: 'تم فتح باب التسجيل الجديد ضمن برامج الدعم والشمول المركزية. بإمكان المواطنين مراجعة حالة الطلبات عبر ملفهم الشخصي أو التقديم المباشر من البوابة.',
  },
  {
    id: 'tpl-land',
    label: 'توزيع قطع أراضي',
    category: 'land_plots',
    title: 'تنويه هام بخصوص التقديم على قطع الأراضي السكنية',
    body: 'تعلن إدارة مجموعة المركز عن بدء استقبال استمارات التحديث والتقديم الخاصة بقطع الأراضي السكنية للفئات المشمولة. يرجى التأكد من اكتمال استمارة المحبين وبيانات السكن.',
  },
  {
    id: 'tpl-services',
    label: 'تحديث معاملة / خدمة',
    category: 'general_services',
    title: 'تحديث رسمي حول الخدمات والتقديمات الجارية',
    body: 'يرجى متابعة حسابك الشخصي في البوابة للاطلاع على آخر التحديثات والملاحظات الإدارية الخاصة بطلباتكم المقدمة.',
  },
];

export function AdminNotificationsTab({
  admin,
  citizens,
  onAuditLogged,
  onNotice,
}: Props) {
  const [notifications, setNotifications] = useState<PortalNotification[]>([]);
  const [subscriptions, setSubscriptions] = useState<CitizenPushSubscription[]>([]);
  const [loading, setLoading] = useState(true);

  const [category, setCategory] = useState<NotificationCategory>('appointments');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [targetMode, setTargetMode] = useState<'all' | 'citizen'>('all');
  const [targetCitizenUid, setTargetCitizenUid] = useState('');
  const [citizenFilter, setCitizenFilter] = useState('');
  const [playSound, setPlaySound] = useState(true);

  const [sending, setSending] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [serverStatus, setServerStatus] = useState<{
    checking: boolean;
    ok: boolean;
    error?: string;
  }>({ checking: true, ok: false });
  const [lastReport, setLastReport] = useState<{
    title: string;
    deliveredCount: number;
    targetDevices: number;
    failedCount: number;
    pushWarning?: string;
    sampleErrors?: string[];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const verifyPushServer = async () => {
    setServerStatus((prev) => ({ ...prev, checking: true }));
    const res = await checkPushDispatchServerStatusAdmin();
    setServerStatus({
      checking: false,
      ok: res.ok,
      error: res.error,
    });
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [notifs, subs] = await Promise.all([
        listNotificationsAdmin(),
        listCitizenPushSubscriptionsAdmin(),
      ]);
      setNotifications(notifs);
      setSubscriptions(subs);
    } catch {
      onNotice('تعذر تحميل سجل الإشعارات والأجهزة المشتركة.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    void verifyPushServer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const optedInCitizensCount = useMemo(
    () => citizens.filter((c) => c.notificationsEnabled).length,
    [citizens],
  );

  const deviceCountByCitizenUid = useMemo(() => {
    const map = new Map<string, number>();
    for (const sub of subscriptions) {
      if (sub.citizenUid) {
        map.set(sub.citizenUid, (map.get(sub.citizenUid) || 0) + 1);
      }
    }
    return map;
  }, [subscriptions]);

  const activeCitizens = useMemo(
    () => citizens.filter((c) => c.status === 'فعال'),
    [citizens],
  );

  const filteredTargetCitizens = useMemo(() => {
    const q = citizenFilter.trim().toLowerCase();
    if (!q) return activeCitizens.slice(0, 80);
    return activeCitizens
      .filter(
        (c) =>
          c.fullName.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q),
      )
      .slice(0, 80);
  }, [activeCitizens, citizenFilter]);

  const selectedTargetCitizen = useMemo(
    () => activeCitizens.find((c) => c.uid === targetCitizenUid) || null,
    [activeCitizens, targetCitizenUid],
  );

  const previewSafeImage = useMemo(
    () => sanitizeNotificationImageUrl(imageUrl),
    [imageUrl],
  );

  const handleImageFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImg(true);
    try {
      const optimized = await optimizeNotificationImageFile(file);
      setImageUrl(optimized);
      onNotice('تم تجهيز الصورة وضغطها بدقة عالية للإرسال مع الإشعار.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      onNotice(
        msg === 'INVALID_IMAGE_FILE'
          ? 'يرجى اختيار ملف صورة صالح (JPG / PNG / WebP).'
          : 'حجم الصورة كبير جداً. يرجى اختيار صورة أصغر حجماً.',
      );
    } finally {
      setUploadingImg(false);
    }
  };

  const handleTestSound = async () => {
    await unlockNotificationAudio();
    const ok = await playRoyalNotificationSound();
    if (!ok) {
      onNotice('تعذر تشغيل النغمة الصوتية في هذا المتصفح.');
    }
  };

  const handleSendNotification = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (title.trim().length < 2 || body.trim().length < 2) {
      onNotice('يرجى كتابة عنوان الإشعار وتفاصيل الرسالة بشكل واضح.');
      return;
    }
    if (targetMode === 'citizen' && !targetCitizenUid) {
      onNotice('يرجى اختيار المواطن المستهدف من القائمة.');
      return;
    }

    setSending(true);
    setLastReport(null);
    try {
      const res = await sendPortalNotificationAdmin({
        title,
        body,
        category,
        imageUrl: previewSafeImage,
        targetMode,
        targetCitizenUid: targetMode === 'citizen' ? targetCitizenUid : '',
        targetCitizenName: selectedTargetCitizen?.fullName || '',
        playSound,
        createdByName: admin.fullName,
      });

      setNotifications((prev) => [res.notification, ...prev]);
      setLastReport({
        title: res.notification.title,
        deliveredCount: res.deliveredCount,
        targetDevices: res.targetDevices,
        failedCount: res.failedCount,
        pushWarning: res.pushWarning,
        sampleErrors: res.sampleErrors,
      });

      void recordAdminAuditLog({
        actor: admin,
        actionType: 'notification_send',
        targetCollection: 'portal_notifications',
        targetId: res.notification.id,
        targetLabel: res.notification.title,
        details: `${
          targetMode === 'citizen'
            ? `إشعار خاص إلى ${selectedTargetCitizen?.fullName || targetCitizenUid}`
            : 'تعميم لجميع المواطنين الفعالين'
        } · تم الدفع إلى ${res.deliveredCount} جهاز`,
        areaTag: selectedTargetCitizen?.address || undefined,
      }).then((saved) => {
        if (saved && onAuditLogged) onAuditLogged(saved);
      });

      if (playSound) {
        void playRoyalNotificationSound();
      }

      if (res.deliveredCount > 0) {
        onNotice(
          `تم نشر الإشعار وإرساله إلى ${res.deliveredCount} من أصل ${res.targetDevices} جهاز مشترك بالصوت والتفاصيل.`,
        );
      } else if (res.targetDevices > 0) {
        onNotice(
          `حُفظ الإشعار في البوابة، لكن تعذر الدفع الخلفي للأجهزة (${res.pushWarning || 'تحقق من حالة خادم الدفع'}).`,
        );
      } else {
        onNotice(
          'تم نشر الإشعار داخل البوابة (لا توجد هواتف مربوطة بقفل الشاشة للمستهدفين حتى الآن).',
        );
      }

      setTitle('');
      setBody('');
      setImageUrl('');
      await loadData();
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      onNotice(
        code === 'MISSING_TARGET_CITIZEN'
          ? 'يرجى تحديد المواطن المستهدف أولاً.'
          : 'تعذر إرسال الإشعار حالياً. يرجى المحاولة مرة أخرى.',
      );
    } finally {
      setSending(false);
    }
  };

  const handleDeleteNotification = async (id: string) => {
    const existing = notifications.find((n) => n.id === id);
    try {
      await deleteNotificationAdmin(id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      setConfirmDeleteId(null);
      void recordAdminAuditLog({
        actor: admin,
        actionType: 'notification_delete',
        targetCollection: 'portal_notifications',
        targetId: id,
        targetLabel: existing?.title || id,
        details: 'حذف إشعار من أرشيف التنبيهات',
      }).then((saved) => {
        if (saved && onAuditLogged) onAuditLogged(saved);
      });
      onNotice('تم حذف الإشعار من السجل.');
    } catch {
      onNotice('تعذر حذف الإشعار.');
    }
  };

  return (
    <section className="admin-panel notif-admin-panel">
      <div className="panel-head">
        <div>
          <span className="kicker">البث المباشر والتنبيهات الصوتية</span>
          <h2>إرسال إشعارات رسمية للمواطنين</h2>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            تصل الإشعارات مع صورة وتفاصيل دقيقة ونغمة تنبيه مسموعة إلى هواتف المواطنين حتى عند قفل الشاشة أو إغلاق الموقع.
          </p>
        </div>
        <div className="panel-head-actions">
          <button
            type="button"
            className="btn btn-light"
            onClick={() => void handleTestSound()}
          >
            <Volume2 size={15} />
            تجربة نغمة التنبيه
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="notif-kpi-strip">
        <div className="notif-kpi-card">
          <div className="notif-kpi-icon">
            <BellRing size={19} />
          </div>
          <div>
            <span>إجمالي الإشعارات المرسلة</span>
            <strong className="tabular-nums">
              {notifications.length.toLocaleString('ar-IQ')}
            </strong>
          </div>
        </div>
        <div className="notif-kpi-card">
          <div className="notif-kpi-icon">
            <Smartphone size={19} />
          </div>
          <div>
            <span>الأجهزة المشتركة بالخلفية</span>
            <strong className="tabular-nums">
              {subscriptions.length.toLocaleString('ar-IQ')}
            </strong>
          </div>
        </div>
        <div className="notif-kpi-card">
          <div className="notif-kpi-icon">
            <Users size={19} />
          </div>
          <div>
            <span>مواطنون فعّلوا الإشعارات</span>
            <strong className="tabular-nums">
              {optedInCitizensCount.toLocaleString('ar-IQ')} /{' '}
              {activeCitizens.length.toLocaleString('ar-IQ')}
            </strong>
          </div>
        </div>
      </div>

      {/* Push Server Status Diagnostic Strip */}
      <div
        className={`notif-server-status ${
          serverStatus.checking
            ? 'checking'
            : serverStatus.ok
              ? 'ready'
              : 'warning'
        }`}
        role="status"
      >
        <div className="notif-server-status-info">
          {serverStatus.checking ? (
            <RefreshCw size={17} className="spin" />
          ) : serverStatus.ok ? (
            <ShieldCheck size={17} />
          ) : (
            <AlertTriangle size={17} />
          )}
          <div>
            <strong>
              {serverStatus.checking
                ? 'جارٍ التحقق من جاهزية خادم الإشعارات الفورية ومفاتيح VAPID…'
                : serverStatus.ok
                  ? 'خادم الدفع الخلفي (Web Push & VAPID) متصل وجاهز للإرسال إلى الهواتف'
                  : serverStatus.error === 'PUSH_ENDPOINT_UNREACHABLE'
                    ? 'تنبيه: تعذر الوصول إلى خدمة الدفع الخلفي (/api/push-dispatch)'
                    : 'تنبيه: تعذر إكمال تهيئة خدمة الدفع الخلفي (/api/push-dispatch)'}
            </strong>
            {!serverStatus.checking && !serverStatus.ok && (
              <small>
                تصل الإشعارات داخل حساب المواطن بالصوت فورياً، أما التنبيه خارج التطبيق فيتطلب عمل الدالة على Cloudflare Pages
                {serverStatus.error ? ` (${serverStatus.error})` : ''}.
              </small>
            )}
          </div>
        </div>
        <button
          type="button"
          className="btn btn-light"
          onClick={() => void verifyPushServer()}
          disabled={serverStatus.checking}
          style={{ padding: '6px 12px', fontSize: 12 }}
        >
          <RefreshCw size={13} />
          <span>إعادة الفحص</span>
        </button>
      </div>

      {lastReport && (
        <div className="notif-dispatch-banner" role="status">
          <CheckCircle2 size={20} />
          <div>
            <strong>تم إرسال «{lastReport.title}» بنجاح</strong>
            <p>
              حُفظ الإشعار في حسابات المواطنين المستهدفين
              {lastReport.targetDevices > 0
                ? ` · تم دفع الإشعار فورياً إلى ${lastReport.deliveredCount.toLocaleString('ar-IQ')} من أصل ${lastReport.targetDevices.toLocaleString('ar-IQ')} جهاز مشترك بالخلفية.`
                : ' · لا توجد هواتف مربوطة بقفل الشاشة بعد (يحتاج المواطن لفتح البوابة والضغط على تفعيل الإشعارات على هاتفه، وعلى الآيفون إضافتها للشاشة الرئيسية).'}
            </p>
            {(lastReport.pushWarning || (lastReport.sampleErrors && lastReport.sampleErrors.length > 0)) && (
              <p className="notif-dispatch-warning">
                ملاحظة الدفع الخلفي ({lastReport.failedCount} فشل):{' '}
                {lastReport.sampleErrors?.join(' | ') || lastReport.pushWarning}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Composer + Live Lock-Screen Phone Mockup */}
      <div className="notif-composer-grid">
        <form onSubmit={handleSendNotification} className="editor-card notif-composer-form">
          <div className="notif-templates-row">
            <span className="notif-templates-label">
              <Sparkles size={14} /> قوالب سريعة:
            </span>
            <div className="notif-templates-list">
              {NOTIFICATION_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className="btn btn-light notif-template-btn"
                  onClick={() => {
                    setCategory(tpl.category);
                    setTitle(tpl.title);
                    setBody(tpl.body);
                  }}
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          <div className="form-grid-2">
            <label>
              <span>تصنيف الإشعار *</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as NotificationCategory)}
              >
                {(Object.keys(NOTIFICATION_CATEGORIES) as NotificationCategory[]).map(
                  (catKey) => (
                    <option key={catKey} value={catKey}>
                      {NOTIFICATION_CATEGORIES[catKey].label}
                    </option>
                  ),
                )}
              </select>
            </label>

            <label>
              <span>الجمهور المستهدف *</span>
              <select
                value={targetMode}
                onChange={(e) =>
                  setTargetMode(e.target.value === 'citizen' ? 'citizen' : 'all')
                }
              >
                <option value="all">
                  جميع المواطنين الفعّالين ({activeCitizens.length} · {subscriptions.length} جهاز مربوط)
                </option>
                <option value="citizen">مواطن محدد بالاسم أو الهاتف</option>
              </select>
            </label>
          </div>

          {targetMode === 'citizen' && (
            <div className="notif-target-picker">
              <label>
                <span>ابحث واختر المواطن المستهدف *</span>
                <input
                  type="search"
                  value={citizenFilter}
                  onChange={(e) => setCitizenFilter(e.target.value)}
                  placeholder="ابحث بالاسم الثلاثي أو رقم الهاتف..."
                />
              </label>
              <select
                required
                value={targetCitizenUid}
                onChange={(e) => setTargetCitizenUid(e.target.value)}
              >
                <option value="">-- اختر المواطن --</option>
                {filteredTargetCitizens.map((c) => {
                  const devCount = deviceCountByCitizenUid.get(c.uid) || 0;
                  return (
                    <option key={c.uid} value={c.uid}>
                      {c.fullName} — {c.phone} ({devCount > 0 ? `${devCount} هاتف مربوط` : 'بدون هاتف مربوط'})
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <label>
            <span>عنوان الإشعار (يظهر بارزاً على شاشة القفل) *</span>
            <input
              required
              minLength={2}
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: إعلان وجبة التعيينات الجديدة — يرجى المراجعة"
            />
          </label>

          <label>
            <span>التفاصيل الكاملة للإشعار *</span>
            <textarea
              required
              minLength={2}
              maxLength={2000}
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="اكتب التفاصيل الدقيقة للمواطنين (الموعد، المستمسكات المطلوبة، مكان المراجعة، أو التعليمات)..."
            />
          </label>

          {/* Image attachment controls */}
          <div className="notif-image-box">
            <div className="notif-image-box-head">
              <span>
                <ImageIcon size={15} /> صورة مرفقة مع الإشعار (اختياري)
              </span>
              {previewSafeImage && (
                <button
                  type="button"
                  className="btn btn-light"
                  style={{ padding: '4px 10px', fontSize: 12 }}
                  onClick={() => setImageUrl('')}
                >
                  <X size={13} /> إزالة الصورة
                </button>
              )}
            </div>

            <div className="notif-image-actions">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden-file-input"
                onChange={(e) => void handleImageFileChange(e)}
              />
              <button
                type="button"
                className="btn btn-outline-dark"
                disabled={uploadingImg}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} />
                {uploadingImg ? 'جارٍ تجهيز الصورة…' : 'رفع صورة من الجهاز'}
              </button>
              <input
                type="url"
                dir="ltr"
                value={imageUrl.startsWith('data:') ? '' : imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="أو الصق رابط صورة مباشر (https://...)"
              />
            </div>

            <div className="notif-preset-thumbs">
              {NEWS_IMAGE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`notif-preset-btn ${imageUrl === preset.url ? 'active' : ''}`}
                  onClick={() => setImageUrl(preset.url)}
                >
                  <img src={preset.url} alt={preset.label} />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>

            {previewSafeImage.startsWith('data:') && (
              <p className="notif-image-data-hint">
                تظهر الصورة المرفوعة بجودتها الكاملة داخل تبويب إشعارات المواطن، ولضمان سرعة وصول تنبيه شاشة القفل يُنصح باستخدام رابط https أو أحد القوالب الجاهزة لعرض الصورة المصغّرة خارج المتصفح.
              </p>
            )}
          </div>

          <label className="notif-sound-check">
            <input
              type="checkbox"
              checked={playSound}
              onChange={(e) => setPlaySound(e.target.checked)}
            />
            {playSound ? <Volume2 size={17} /> : <VolumeX size={17} />}
            <div>
              <strong>تفعيل نغمة الرنين الصوتية عند وصول الإشعار</strong>
              <small>
                يُصدر الإشعار تنبيهاً صوتياً واضحاً في الهاتف والمتصفح حتى عند قفل الشاشة
              </small>
            </div>
          </label>

          <button
            type="submit"
            className="btn btn-gold notif-submit-btn"
            disabled={sending}
          >
            <Send size={17} />
            {sending
              ? 'جارٍ الإرسال إلى الأجهزة والبوابة…'
              : 'إرسال الإشعار الآن لجميع الهواتف المستهدفة'}
          </button>
        </form>

        {/* Live Phone Lock-Screen Preview */}
        <aside className="notif-preview-column" aria-label="معاينة شاشة القفل">
          <div className="notif-phone-frame">
            <div className="notif-phone-speaker" />
            <div className="notif-phone-clock">
              <strong className="tabular-nums">09:41</strong>
              <span>شاشة القفل · معاينة الإشعار الفوري</span>
            </div>

            <div className="notif-lock-card">
              <div className="notif-lock-head">
                <div className="notif-lock-app">
                  <img src="/pwa-192x192.png" alt="شعار البوابة" />
                  <span>حركة الصادقون - مجموعة المركز</span>
                </div>
                <span className="notif-lock-time">الآن · {NOTIFICATION_CATEGORIES[category].badgeText}</span>
              </div>

              <h4 className="notif-lock-title">
                {title.trim() || 'عنوان الإشعار الرسمي سيظهر هنا'}
              </h4>
              <p className="notif-lock-body">
                {body.trim() ||
                  'تفاصيل الإشعار الكاملة للمواطنين حول التعيينات أو التسجيل الجديد أو قطع الأراضي والخدمات...'}
              </p>

              {previewSafeImage && (
                <div className="notif-lock-image-wrap">
                  <img src={previewSafeImage} alt="صورة الإشعار المرفقة" />
                </div>
              )}

              <div className="notif-lock-footer">
                <span>
                  {targetMode === 'citizen' && selectedTargetCitizen
                    ? `موجه إلى: ${selectedTargetCitizen.fullName}`
                    : 'موجه إلى: جميع المواطنين'}
                </span>
                <span>{playSound ? 'تنبيه صوتي مفعل' : 'صامت'}</span>
              </div>

              <div className="notif-lock-actions-preview" aria-hidden="true">
                <span>عرض التفاصيل</span>
                <span>إغلاق</span>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Sent Notifications Archive */}
      <div className="notif-archive-section">
        <div className="notif-archive-head">
          <h3>سجل الإشعارات المرسلة ({notifications.length.toLocaleString('ar-IQ')})</h3>
        </div>

        {loading ? (
          <p className="muted">جارٍ تحميل السجل…</p>
        ) : notifications.length === 0 ? (
          <div className="empty-box">
            <Bell size={28} />
            <p>لم يتم إرسال أي إشعارات بعد. استخدم النموذج أعلاه لإرسال أول إشعار رسمي.</p>
          </div>
        ) : (
          <div className="notif-archive-list">
            {notifications.map((n) => (
              <article key={n.id} className="notif-archive-card">
                {n.imageUrl && (
                  <img
                    className="notif-archive-thumb"
                    src={n.imageUrl}
                    alt={n.title}
                    referrerPolicy="no-referrer"
                  />
                )}
                <div className="notif-archive-content">
                  <div className="notif-archive-top">
                    <strong className="notif-archive-cat-text">
                      {NOTIFICATION_CATEGORIES[n.category]?.badgeText || 'إشعار رسمي'}
                    </strong>
                    <span aria-hidden="true">·</span>
                    <span>
                      {n.targetMode === 'citizen'
                        ? `خاص بـ ${n.targetCitizenName || 'مواطن محدد'}`
                        : 'تعميم لجميع المواطنين'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="muted tabular-nums">
                      {new Date(n.createdAt).toLocaleString('ar-IQ')}
                    </span>
                  </div>

                  <h4>{n.title}</h4>
                  <p>{n.body}</p>

                  <div className="notif-archive-meta">
                    <span>بواسطة: {n.createdByName}</span>
                    <span className="tabular-nums">
                      الدفع الخلفي: {n.sentCount.toLocaleString('ar-IQ')} جهاز
                    </span>
                    <span>{n.playSound ? 'نغمة رنين مفعّلة' : 'صامت'}</span>
                  </div>
                </div>

                <div className="notif-archive-actions">
                  {confirmDeleteId === n.id ? (
                    <div className="confirm-delete-row">
                      <button
                        type="button"
                        className="btn btn-danger"
                        style={{ padding: '6px 10px', fontSize: 12 }}
                        onClick={() => void handleDeleteNotification(n.id)}
                      >
                        تأكيد الحذف
                      </button>
                      <button
                        type="button"
                        className="btn btn-light"
                        style={{ padding: '6px 10px', fontSize: 12 }}
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        إلغاء
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-light"
                      onClick={() => setConfirmDeleteId(n.id)}
                      title="حذف الإشعار"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
