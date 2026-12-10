import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpLeft,
  Bell,
  BellRing,
  Briefcase,
  CalendarDays,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Crown,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  HeartHandshake,
  Home,
  LogIn,
  LogOut,
  MapPin,
  MessageSquareText,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  XCircle,
} from 'lucide-react';
import {
  citizenSignIn,
  loadMyCitizenRequests,
  lookupCitizenRegistrationStatus,
  NOTIFICATION_CATEGORIES,
  signOutPortal,
  submitCitizenRegistrationRequest,
  syncMyCitizenRequestsViaFunction,
  updateMyCitizenPhoto,
} from '../lib/portal-firestore';
import { optimizeCitizenAvatarFile } from '../data/portalAssets';
import { playRoyalNotificationSound, unlockNotificationAudio } from '../lib/notificationSound';
import {
  activateCitizenNotificationsComplete,
  getBrowserNotificationPermission,
  sendSelfTestDeviceNotification,
} from '../lib/pushNotifications';
import { usePWAInstall } from '../lib/usePWAInstall';
import type {
  CitizenProfile,
  CitizenRegistrationTrackerResult,
  PortalNotification,
  PortalRequest,
  PortalService,
  SupportersFormSubmission,
} from '../types/portal';
import { ServiceIcon } from './IconResolver';
import { RoyalSubmittedFormDossier } from './RoyalSubmittedFormDossier';
import { RoyalSupportersForm } from './RoyalSupportersForm';

type CitizenAuthMode = 'login' | 'register' | 'check';
export type CitizenProfileTab = 'services' | 'forms' | 'notifications' | 'identity';
type CitizenFormsSubTab = 'supporters' | 'submitted';
type ServiceStatusFilter =
  | 'الكل'
  | 'قيد المراجعة'
  | 'قيد التدقيق'
  | 'مقبول / مكتمل'
  | 'مرفوض';

const LAST_REG_STORAGE_KEY = 'alsadiqoon_last_citizen_reg';

interface Props {
  citizen: CitizenProfile | null;
  requests: PortalRequest[];
  services?: PortalService[];
  notifications?: PortalNotification[];
  notifLastReadIso?: string;
  unreadNotificationsCount?: number;
  browserPushReady?: boolean;
  devicePushChecked?: boolean;
  vapidPublicKey?: string;
  onBrowserPushStatusChanged?: (ready: boolean, optInAt?: string) => void;
  requestedProfileTab?: CitizenProfileTab | null;
  onRequestedProfileTabHandled?: () => void;
  onMarkNotificationsRead?: () => void;
  onOpenNotificationGate?: () => void;
  onSelectService?: (service: PortalService) => void;
  onCitizenSignedIn: (profile: CitizenProfile, reqs: PortalRequest[]) => void;
  onCitizenSignedOut: () => void;
  onRequestsRefreshed: (reqs: PortalRequest[]) => void;
  onSupportersFormSaved: (form: SupportersFormSubmission) => void;
  onPhotoUpdated?: (photoUrl: string) => void;
  onRequestAppInstall?: () => void;
  onOpenServices: () => void;
  onNotice: (msg: string) => void;
}

function getCitizenInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'م';
  if (parts.length === 1) return parts[0].slice(0, 1);
  return `${parts[0].slice(0, 1)} ${parts[1].slice(0, 1)}`;
}

export function CitizenPortalView({
  citizen,
  requests,
  services = [],
  notifications = [],
  notifLastReadIso = '',
  unreadNotificationsCount = 0,
  browserPushReady = false,
  devicePushChecked = false,
  vapidPublicKey,
  onBrowserPushStatusChanged,
  requestedProfileTab = null,
  onRequestedProfileTabHandled,
  onMarkNotificationsRead,
  onOpenNotificationGate,
  onSelectService,
  onCitizenSignedIn,
  onCitizenSignedOut,
  onRequestsRefreshed,
  onSupportersFormSaved,
  onPhotoUpdated,
  onRequestAppInstall,
  onOpenServices,
  onNotice,
}: Props) {
  const [authMode, setAuthMode] = useState<CitizenAuthMode>('login');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [linkingPush, setLinkingPush] = useState(false);
  const [testingDevicePush, setTestingDevicePush] = useState(false);
  const [deviceRecoveryNote, setDeviceRecoveryNote] = useState('');
  const [dismissedDeviceStrip, setDismissedDeviceStrip] = useState(false);

  // Signed-in workspace navigation state
  const [profileTab, setProfileTab] = useState<CitizenProfileTab>('services');
  const [formsSubTab, setFormsSubTab] = useState<CitizenFormsSubTab>('supporters');
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [serviceSearch, setServiceSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ServiceStatusFilter>('الكل');
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const pwaInstall = usePWAInstall();

  // Registration request form state
  const [regForm, setRegForm] = useState({
    fullName: '',
    motherName: '',
    phone: '',
    address: '',
    occupation: '',
    education: '',
    notes: '',
  });
  const [submittingReg, setSubmittingReg] = useState(false);
  const [regError, setRegError] = useState('');
  const [regResult, setRegResult] = useState<{
    phone: string;
    alreadyExists: boolean;
    tracker: CitizenRegistrationTrackerResult;
  } | null>(null);

  // Registration status check state
  const [checkPhone, setCheckPhone] = useState('');
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [checkError, setCheckError] = useState('');
  const [checkedTracker, setCheckedTracker] = useState<{
    phone: string;
    tracker: CitizenRegistrationTrackerResult;
  } | null>(null);
  const [checkNotFound, setCheckNotFound] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(LAST_REG_STORAGE_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved) as { phone?: string };
      if (parsed?.phone) {
        setCheckPhone(parsed.phone);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Keep selected submitted request valid when requests list updates
  useEffect(() => {
    if (requests.length === 0) {
      setSelectedRequestId(null);
      return;
    }
    if (!selectedRequestId || !requests.some((r) => r.id === selectedRequestId)) {
      setSelectedRequestId(requests[0].id);
    }
  }, [requests, selectedRequestId]);

  useEffect(() => {
    if (!requestedProfileTab) return;
    setProfileTab(requestedProfileTab);
    if (requestedProfileTab === 'notifications') {
      onMarkNotificationsRead?.();
    }
    onRequestedProfileTabHandled?.();
  }, [requestedProfileTab, onMarkNotificationsRead, onRequestedProfileTabHandled]);

  const serviceLookup = useMemo(() => {
    const map = new Map<string, PortalService>();
    for (const s of services) {
      map.set(s.id, s);
    }
    return map;
  }, [services]);

  const requestStats = useMemo(() => {
    let approved = 0;
    let pending = 0;
    let rejected = 0;
    for (const r of requests) {
      if (r.status === 'مقبول' || r.status === 'مكتمل') {
        approved += 1;
      } else if (r.status === 'مرفوض') {
        rejected += 1;
      } else {
        pending += 1;
      }
    }
    return {
      total: requests.length,
      approved,
      pending,
      rejected,
    };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const query = serviceSearch.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter === 'مقبول / مكتمل') {
        if (r.status !== 'مقبول' && r.status !== 'مكتمل') return false;
      } else if (statusFilter !== 'الكل' && r.status !== statusFilter) {
        return false;
      }
      if (!query) return true;
      const fieldText = Object.values(r.fields || {})
        .join(' ')
        .toLowerCase();
      return (
        r.requestCode.toLowerCase().includes(query) ||
        r.serviceTitle.toLowerCase().includes(query) ||
        (r.adminNotes || '').toLowerCase().includes(query) ||
        fieldText.includes(query)
      );
    });
  }, [requests, serviceSearch, statusFilter]);

  const handleInspectRequestForm = (req: PortalRequest) => {
    setSelectedRequestId(req.id);
    setFormsSubTab('submitted');
    setProfileTab('forms');
    requestAnimationFrame(() => {
      workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setLoginError('');
    try {
      const profile = await citizenSignIn(phone, password);
      await syncMyCitizenRequestsViaFunction();
      const myReqs = await loadMyCitizenRequests(profile.uid);
      setPassword('');
      onCitizenSignedIn(profile, myReqs);
      onNotice('تم تسجيل الدخول إلى ملفك الشخصي بنجاح.');
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error || '');
      let friendly = 'رقم الهاتف أو رمز الدخول غير صحيح.';
      if (msg === 'CITIZEN_SUSPENDED') {
        friendly = 'تم إيقاف هذا الحساب مؤقتاً. يرجى مراجعة الإدارة.';
      } else if (msg === 'INVALID_PHONE') {
        friendly = 'رقم الهاتف غير صالح. يرجى إدخال رقم هاتف صحيح.';
      } else if (msg === 'CITIZEN_PROFILE_MISSING') {
        friendly = 'لم يتم العثور على ملف المواطن. يرجى مراجعة الإدارة.';
      } else if (
        msg === 'EMAIL_PASSWORD_DISABLED' ||
        msg.includes('operation-not-allowed')
      ) {
        friendly =
          'تسجيل دخول المواطنين غير مفعّل حالياً (يتطلب تفعيل Email/Password من قبل الإدارة في Firebase Console).';
      } else if (msg === 'NETWORK_ERROR' || msg.includes('network-request-failed')) {
        friendly = 'تعذر الاتصال بالشبكة. تحقق من اتصال الإنترنت ثم أعد المحاولة.';
      } else if (msg === 'TOO_MANY_REQUESTS' || msg.includes('too-many-requests')) {
        friendly = 'تم إرسال محاولات كثيرة متتالية. انتظر قليلاً ثم أعد المحاولة.';
      }
      setLoginError(friendly);
      onNotice(friendly);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitRegistration = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingReg) return;
    setRegError('');
    setSubmittingReg(true);
    try {
      const res = await submitCitizenRegistrationRequest(regForm);
      const savedPhone = regForm.phone.trim();
      setRegResult({
        phone: savedPhone,
        alreadyExists: res.alreadyExists,
        tracker: res.tracker,
      });
      setCheckPhone(savedPhone);
      try {
        localStorage.setItem(
          LAST_REG_STORAGE_KEY,
          JSON.stringify({ phone: savedPhone, regCode: res.tracker.regCode }),
        );
      } catch {
        // ignore storage errors
      }
      if (res.alreadyExists) {
        onNotice(`هذا الرقم مسجل مسبقاً وحالة الطلب الحالية: ${res.tracker.status}.`);
      } else {
        onNotice('تم إرسال طلب التسجيل الجديد بنجاح وحالته الآن قيد المراجعة.');
        setRegForm({
          fullName: '',
          motherName: '',
          phone: '',
          address: '',
          occupation: '',
          education: '',
          notes: '',
        });
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error || '');
      let friendly = 'تعذر إرسال طلب التسجيل. يرجى المحاولة مرة أخرى.';
      if (msg === 'INVALID_PHONE') {
        friendly = 'يرجى إدخال رقم هاتف صحيح (7 أرقام على الأقل).';
      } else if (msg === 'INVALID_CITIZEN_DATA') {
        friendly = 'يرجى كتابة الاسم الكامل بشكل صحيح (حرفان على الأقل).';
      }
      setRegError(friendly);
      onNotice(friendly);
    } finally {
      setSubmittingReg(false);
    }
  };

  const handleCheckRegistrationStatus = async (e: FormEvent) => {
    e.preventDefault();
    if (checkingStatus) return;
    setCheckError('');
    setCheckedTracker(null);
    setCheckNotFound(false);
    setCheckingStatus(true);
    try {
      const tracker = await lookupCitizenRegistrationStatus(checkPhone);
      if (tracker) {
        setCheckedTracker({ phone: checkPhone.trim(), tracker });
      } else {
        setCheckNotFound(true);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      const friendly =
        msg === 'INVALID_PHONE'
          ? 'يرجى إدخال رقم هاتف صحيح للاستعلام.'
          : 'تعذر التحقق من حالة التسجيل حالياً.';
      setCheckError(friendly);
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleRefresh = async () => {
    if (!citizen || refreshing) return;
    setRefreshing(true);
    try {
      await syncMyCitizenRequestsViaFunction();
      const latest = await loadMyCitizenRequests(citizen.uid);
      onRequestsRefreshed(latest);
      onNotice('تم تحديث قائمة خدماتك واستماراتك.');
    } catch {
      onNotice('تعذر تحديث الطلبات حالياً.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    await signOutPortal();
    onCitizenSignedOut();
  };

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !citizen || uploadingPhoto) return;
    setUploadingPhoto(true);
    try {
      const optimized = await optimizeCitizenAvatarFile(file);
      const saved = await updateMyCitizenPhoto(citizen.uid, optimized);
      onPhotoUpdated?.(saved);
      onNotice('تم رفع وحفظ صورتك الشخصية في الملف المعتمد بنجاح.');
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg === 'INVALID_IMAGE_FILE') {
        onNotice('يرجى اختيار ملف صورة صالح (JPG أو PNG أو WebP).');
      } else if (msg === 'IMAGE_TOO_LARGE') {
        onNotice('حجم الصورة كبير جداً. يرجى اختيار صورة أخرى.');
      } else {
        onNotice('تعذر حفظ الصورة الشخصية حالياً. يرجى المحاولة مرة أخرى.');
      }
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (!citizen || uploadingPhoto || !citizen.photoUrl) return;
    setUploadingPhoto(true);
    try {
      await updateMyCitizenPhoto(citizen.uid, '');
      onPhotoUpdated?.('');
      onNotice('تمت إزالة الصورة الشخصية من ملفك.');
    } catch {
      onNotice('تعذر إزالة الصورة الشخصية حالياً.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleLinkThisPhonePush = async () => {
    if (!citizen || linkingPush) return;
    setLinkingPush(true);
    setDeviceRecoveryNote('');
    try {
      const res = await activateCitizenNotificationsComplete(
        citizen,
        vapidPublicKey,
      );
      if (res.status === 'ios_home_screen_required') {
        setDeviceRecoveryNote(
          'على أجهزة آيفون يجب إضافة البوابة إلى الشاشة الرئيسية عبر زر المشاركة في Safari أولاً، ثم فتحها من الأيقونة الجديدة والضغط على تفعيل.',
        );
        onRequestAppInstall?.();
        return;
      }
      if (res.status === 'denied') {
        setDeviceRecoveryNote(
          'المتصفح يحظر الإشعارات لهذا الموقع. افتح إعدادات الموقع (أيقونة القفل أعلى المتصفح) واجعل «الإشعارات» على خيار السماح.',
        );
        return;
      }
      if (res.pushSubscribed) {
        onBrowserPushStatusChanged?.(true, res.optInAt);
        setDeviceRecoveryNote('');
        onNotice('تم ربط هذا الهاتف بنجاح! ستصلك الإشعارات بالصوت حتى والهاتف مغلق.');
      } else {
        onBrowserPushStatusChanged?.(false, res.optInAt);
        setDeviceRecoveryNote(
          res.pushError === 'VAPID_KEY_MISSING'
            ? 'مفتاح الإشعارات المركزي (VAPID) غير مهيأ على الخادم بعد. تواصل مع الإدارة لتحديث لوحة التحكم ثم أعد الضغط.'
            : 'تعذر ربط هذا الهاتف بخدمة الإشعارات. تأكد من فتح الموقع في متصفح Chrome أو تثبيت التطبيق ثم أعد المحاولة.',
        );
      }
    } finally {
      setLinkingPush(false);
    }
  };

  const handleSendTestLockScreenPush = async () => {
    if (!citizen || testingDevicePush) return;
    setTestingDevicePush(true);
    try {
      const res = await sendSelfTestDeviceNotification(citizen, vapidPublicKey);
      if (res.ok) {
        onNotice(
          res.mode === 'webpush'
            ? 'تم إرسال إشعار اختبار عبر الخادم إلى شاشة قفل هذا الهاتف!'
            : 'تم إرسال تنبيه اختبار فوري إلى شريط إشعارات هذا الهاتف بنجاح.',
        );
      } else {
        onNotice('يرجى السماح بالإشعارات وربط هذا الهاتف أولاً قبل الاختبار.');
      }
    } catch {
      onNotice('تعذر إرسال تنبيه الاختبار على هذا المتصفح.');
    } finally {
      setTestingDevicePush(false);
    }
  };

  const renderTrackerStatusCard = (
    targetPhone: string,
    tracker: CitizenRegistrationTrackerResult,
    alreadyExistsNotice = false,
  ) => {
    const isRegistered = tracker.status === 'تم التسجيل';
    const isRejected = tracker.status === 'مرفوض';
    return (
      <div className="result-card reg-status-card" style={{ marginTop: 18 }}>
        <div className="result-head">
          <strong>
            {alreadyExistsNotice
              ? 'حالة طلب التسجيل المسجل مسبقاً'
              : 'تم استلام طلب التسجيل الجديد'}
          </strong>
          <span
            className={`status ${
              isRegistered
                ? 'status-ok'
                : isRejected
                  ? 'status-bad'
                  : 'status-pending'
            }`}
          >
            {tracker.status}
          </span>
        </div>

        <div className="reg-status-banner">
          {isRegistered ? (
            <CheckCircle2 size={22} className="reg-icon-ok" />
          ) : isRejected ? (
            <XCircle size={22} className="reg-icon-bad" />
          ) : (
            <Clock3 size={22} className="reg-icon-pending" />
          )}
          <div>
            <strong>
              {isRegistered
                ? 'تم التسجيل والموافقة على الحساب!'
                : isRejected
                  ? 'تعذر قبول طلب التسجيل'
                  : 'طلبك حالياً قيد المراجعة'}
            </strong>
            <p>
              {isRegistered
                ? 'تم إنشاء حسابك من قبل الإدارة بنجاح. عند استلام رقم الهاتف (اليوزر) والرمز السري من الإدارة اضغط على زر تسجيل الدخول لفتح ملفك الشخصي الجديد.'
                : isRejected
                  ? tracker.adminNotes ||
                    'لم تتم الموافقة على هذا الطلب حالياً. يرجى مراجعة الإدارة للاستفسار.'
                  : 'شكراً لتقديمك طلب التسجيل. تقوم الإدارة الآن بمراجعة بياناتك، وبعد اعتمادها ستظهر الحالة «تم التسجيل» وسيتم تزويدك باليوزر والرمز السري للدخول.'}
            </p>
          </div>
        </div>

        <div className="result-details">
          <span>
            رمز طلب التسجيل
            <strong dir="ltr" className="tabular-nums">
              {tracker.regCode}
            </strong>
          </span>
          <span>
            رقم الهاتف المسجل
            <strong dir="ltr" className="tabular-nums">
              {targetPhone}
            </strong>
          </span>
          <span>
            حالة الطلب
            <strong>{tracker.status}</strong>
          </span>
          <span>
            تاريخ التقديم
            <strong className="tabular-nums">
              {new Date(tracker.createdAt).toLocaleDateString('ar-IQ')}
            </strong>
          </span>
        </div>

        {tracker.adminNotes && !isRejected && (
          <p className="muted" style={{ marginTop: 10, marginBottom: 0 }}>
            <b>ملاحظة الإدارة:</b> {tracker.adminNotes}
          </p>
        )}

        {isRegistered && (
          <button
            type="button"
            className="btn btn-gold"
            style={{ width: '100%', marginTop: 14 }}
            onClick={() => {
              setPhone(targetPhone);
              setAuthMode('login');
            }}
          >
            <LogIn size={16} />
            تسجيل الدخول باليوزر والرمز وفتح البروفايل
          </button>
        )}
      </div>
    );
  };

  if (!citizen) {
    return (
      <main className="page container">
        <div className="page-title">
          <span className="kicker">بوابة المواطنين</span>
          <h1>
            {authMode === 'register'
              ? 'استمارة طلب تسجيل مواطن جديد'
              : authMode === 'check'
                ? 'متابعة حالة طلب التسجيل'
                : 'تسجيل دخول المواطن'}
          </h1>
          <p>
            {authMode === 'register'
              ? 'املأ بياناتك لإرسال طلب فتح ملف مواطن جديد؛ سيظهر طلبك قيد المراجعة لحين اعتماده من الإدارة وتزويدك ببيانات الدخول.'
              : authMode === 'check'
                ? 'أدخل رقم هاتفك للتحقق مما إذا كان طلبك ما زال قيد المراجعة أو تم التسجيل وتجهيز حسابك.'
                : 'أدخل رقم هاتفك والرمز السري المُعيّن من الإدارة للوصول إلى ملفك الشخصي ومتابعة طلباتك.'}
          </p>
        </div>

        <div className="citizen-auth-tabs" role="tablist" aria-label="خيارات بوابة المواطن">
          <motion.button
            type="button"
            role="tab"
            aria-selected={authMode === 'login'}
            className={`citizen-auth-tab ${authMode === 'login' ? 'active' : ''}`}
            onClick={() => setAuthMode('login')}
            whileTap={{ scale: 0.97 }}
          >
            {authMode === 'login' && (
              <motion.span
                layoutId="citizen-auth-pill"
                className="tab-sliding-pill"
                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
              />
            )}
            <LogIn size={16} />
            <span>تسجيل الدخول</span>
          </motion.button>
          <motion.button
            type="button"
            role="tab"
            aria-selected={authMode === 'register'}
            className={`citizen-auth-tab ${authMode === 'register' ? 'active' : ''}`}
            onClick={() => setAuthMode('register')}
            whileTap={{ scale: 0.97 }}
          >
            {authMode === 'register' && (
              <motion.span
                layoutId="citizen-auth-pill"
                className="tab-sliding-pill"
                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
              />
            )}
            <UserPlus size={16} />
            <span>طلب تسجيل جديد</span>
          </motion.button>
          <motion.button
            type="button"
            role="tab"
            aria-selected={authMode === 'check'}
            className={`citizen-auth-tab ${authMode === 'check' ? 'active' : ''}`}
            onClick={() => setAuthMode('check')}
            whileTap={{ scale: 0.97 }}
          >
            {authMode === 'check' && (
              <motion.span
                layoutId="citizen-auth-pill"
                className="tab-sliding-pill"
                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
              />
            )}
            <Search size={16} />
            <span>حالة طلب التسجيل</span>
          </motion.button>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={authMode}
            initial={{ opacity: 0, y: 10, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >

        {authMode === 'login' && (
          <div className="lookup-card login-card">
            <div className="lookup-icon">
              <Users size={26} />
            </div>
            <h2>دخول المواطنين برقم الهاتف</h2>
            <form onSubmit={handleLogin} className="login-form">
              <input
                required
                inputMode="tel"
                dir="ltr"
                style={{ textAlign: 'right' }}
                autoComplete="username"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (loginError) setLoginError('');
                }}
                placeholder="رقم الهاتف (اليوزر) - مثال: 07701234567"
              />
              <div className="password-input-wrap">
                <input
                  required
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (loginError) setLoginError('');
                  }}
                  placeholder="الرمز السري للدخول"
                />
                <button
                  type="button"
                  className="password-eye-btn"
                  onClick={() => setShowPassword((v) => !v)}
                  title={showPassword ? 'إخفاء الرمز' : 'إظهار الرمز'}
                  aria-label={showPassword ? 'إخفاء الرمز' : 'إظهار الرمز'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <button
                className="btn btn-primary"
                type="submit"
                disabled={loading}
              >
                <LogIn size={17} />
                {loading ? 'جارٍ التحقق…' : 'تسجيل الدخول وفتح البروفايل'}
              </button>
            </form>
            {loginError && (
              <div className="login-error-box" role="alert">
                {loginError}
              </div>
            )}
            <div className="citizen-auth-footer-cta">
              <p className="muted" style={{ margin: 0 }}>
                ليس لديك حساب مواطن حتى الآن؟ قدّم استمارة التسجيل الجديد ليتم تفعيل حسابك:
              </p>
              <button
                type="button"
                className="btn btn-gold"
                onClick={() => setAuthMode('register')}
              >
                <UserPlus size={16} />
                تقديم طلب تسجيل جديد
              </button>
            </div>
          </div>
        )}

        {authMode === 'register' && (
          <div className="lookup-card reg-request-card">
            <div className="lookup-icon">
              <UserPlus size={26} />
            </div>
            <h2>استمارة طلب تسجيل جديد للمواطنين</h2>
            <p className="muted">
              أدخل معلوماتك بدقة وسيصل طلبك فوراً إلى لوحة الإدارة. بعد الموافقة
              يُكتب لك «تم التسجيل» ويُرسل إليك اليوزر والرمز لفتح ملفك الشخصي.
            </p>

            <form onSubmit={handleSubmitRegistration} className="login-form reg-form-grid">
              <div className="form-grid-2">
                <label className="field-label">
                  <span>الاسم الكامل (الثلاثي أو الرباعي) *</span>
                  <input
                    required
                    minLength={2}
                    maxLength={150}
                    value={regForm.fullName}
                    onChange={(e) =>
                      setRegForm((p) => ({ ...p, fullName: e.target.value }))
                    }
                    placeholder="اكتب اسمك الكامل"
                  />
                </label>
                <label className="field-label">
                  <span>اسم الأم</span>
                  <input
                    maxLength={150}
                    value={regForm.motherName}
                    onChange={(e) =>
                      setRegForm((p) => ({ ...p, motherName: e.target.value }))
                    }
                    placeholder="اسم الأم الثلاثي (اختياري)"
                  />
                </label>
                <label className="field-label">
                  <span>رقم الهاتف (سيكون اليوزر الخاص بك) *</span>
                  <input
                    required
                    inputMode="tel"
                    dir="ltr"
                    style={{ textAlign: 'right' }}
                    value={regForm.phone}
                    onChange={(e) =>
                      setRegForm((p) => ({ ...p, phone: e.target.value }))
                    }
                    placeholder="0770xxxxxxx"
                  />
                </label>
                <label className="field-label">
                  <span>عنوان السكن</span>
                  <input
                    maxLength={300}
                    value={regForm.address}
                    onChange={(e) =>
                      setRegForm((p) => ({ ...p, address: e.target.value }))
                    }
                    placeholder="المحافظة - القضاء - المنطقة"
                  />
                </label>
                <label className="field-label">
                  <span>المهنة / العمل</span>
                  <input
                    maxLength={120}
                    value={regForm.occupation}
                    onChange={(e) =>
                      setRegForm((p) => ({ ...p, occupation: e.target.value }))
                    }
                    placeholder="كاسب / موظف / طالب / أخرى"
                  />
                </label>
                <label className="field-label">
                  <span>التحصيل الدراسي</span>
                  <input
                    maxLength={120}
                    value={regForm.education}
                    onChange={(e) =>
                      setRegForm((p) => ({ ...p, education: e.target.value }))
                    }
                    placeholder="ابتدائية / متوسطة / إعدادية / جامعي"
                  />
                </label>
              </div>

              <label className="field-label">
                <span>ملاحظات إضافية (اختياري)</span>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={regForm.notes}
                  onChange={(e) =>
                    setRegForm((p) => ({ ...p, notes: e.target.value }))
                  }
                  placeholder="أي تفاصيل أخرى تود إضافتها لطلب التسجيل..."
                />
              </label>

              {regError && (
                <div className="login-error-box" role="alert">
                  {regError}
                </div>
              )}

              <button
                type="submit"
                className="btn btn-gold"
                disabled={submittingReg}
              >
                <UserPlus size={17} />
                {submittingReg ? 'جارٍ إرسال الطلب…' : 'إرسال طلب التسجيل الجديد'}
              </button>
            </form>

            {regResult &&
              renderTrackerStatusCard(
                regResult.phone,
                regResult.tracker,
                regResult.alreadyExists,
              )}
          </div>
        )}

        {authMode === 'check' && (
          <div className="lookup-card reg-request-card">
            <div className="lookup-icon">
              <Search size={26} />
            </div>
            <h2>تحقق من حالة طلب التسجيل</h2>
            <p className="muted">
              أدخل رقم الهاتف الذي قدّمت به طلب التسجيل لمعرفة هل الطلب ما زال
              «قيد المراجعة» أم «تم التسجيل».
            </p>
            <form onSubmit={handleCheckRegistrationStatus} className="lookup-row">
              <input
                required
                inputMode="tel"
                dir="ltr"
                style={{ textAlign: 'right' }}
                value={checkPhone}
                onChange={(e) => {
                  setCheckPhone(e.target.value);
                  if (checkError) setCheckError('');
                }}
                placeholder="رقم الهاتف المسجل في الطلب (مثال: 07701234567)"
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={checkingStatus}
              >
                <Search size={17} />
                {checkingStatus ? 'جارٍ التحقق…' : 'فحص الحالة'}
              </button>
            </form>

            {checkError && (
              <div className="login-error-box" role="alert" style={{ marginTop: 12 }}>
                {checkError}
              </div>
            )}

            {checkedTracker &&
              renderTrackerStatusCard(checkedTracker.phone, checkedTracker.tracker, true)}

            {checkNotFound && !checkingStatus && (
              <div className="login-error-box" style={{ marginTop: 14 }}>
                لم يتم العثور على طلب تسجيل مسجل برقم الهاتف هذا. يمكنك تقديم طلب
                تسجيل جديد من تبويب «طلب تسجيل جديد».
              </div>
            )}
          </div>
        )}
          </motion.div>
        </AnimatePresence>
      </main>
    );
  }

  const joinedDate = citizen.createdAt
    ? new Date(citizen.createdAt).toLocaleDateString('ar-IQ', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : '—';

  const activeFormRequest =
    requests.find((r) => r.id === selectedRequestId) || requests[0] || null;
  const formsCount = (citizen.supportersForm ? 1 : 0) + requests.length;

  return (
    <main className="page container citizen-profile-page">
      <input
        ref={photoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden-file-input"
        onChange={(e) => void handlePhotoFileChange(e)}
        aria-label="رفع الصورة الشخصية للمواطن"
      />

      {/* Sovereign Citizen Profile Header Banner */}
      <section className="citizen-hero-banner" aria-label="ملخص الملف الشخصي للمواطن">
        <div className="citizen-hero-top">
          <div className="citizen-hero-identity">
            <div className="citizen-avatar-wrap">
              <div
                className={`citizen-monogram ${citizen.photoUrl ? 'citizen-monogram-has-photo' : ''}`}
              >
                {citizen.photoUrl ? (
                  <img
                    src={citizen.photoUrl}
                    alt={`الصورة الشخصية للمواطن ${citizen.fullName}`}
                  />
                ) : (
                  <span>{getCitizenInitials(citizen.fullName)}</span>
                )}
              </div>
              <button
                type="button"
                className="citizen-avatar-edit-btn no-print"
                onClick={() => photoInputRef.current?.click()}
                disabled={uploadingPhoto}
                title={citizen.photoUrl ? 'تغيير الصورة الشخصية' : 'رفع صورة شخصية'}
                aria-label={citizen.photoUrl ? 'تغيير الصورة الشخصية' : 'رفع صورة شخصية'}
              >
                <Camera size={14} />
              </button>
            </div>
            <div className="citizen-hero-copy">
              <span className="citizen-hero-kicker">
                الملف الشخصي المعتمد للمواطن · حركة الصادقون - مجموعة المركز
              </span>
              <h1>{citizen.fullName}</h1>
              <p className="citizen-hero-meta">
                <span>
                  رقم الهاتف:{' '}
                  <strong dir="ltr" className="tabular-nums">
                    {citizen.phone}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  حالة الحساب: <strong>{citizen.status}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  تاريخ التسجيل: <strong className="tabular-nums">{joinedDate}</strong>
                </span>
              </p>
            </div>
          </div>

          <div className="citizen-hero-actions no-print">
            <button
              type="button"
              className={`btn citizen-hero-notif-btn ${unreadNotificationsCount > 0 ? 'has-unread' : ''}`}
              onClick={() => {
                setProfileTab('notifications');
                onMarkNotificationsRead?.();
                requestAnimationFrame(() => {
                  workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                });
              }}
            >
              {unreadNotificationsCount > 0 ? <BellRing size={15} /> : <Bell size={15} />}
              <span>الإشعارات</span>
              {(unreadNotificationsCount > 0 || notifications.length > 0) && (
                <span className="citizen-hero-notif-count tabular-nums">
                  {(unreadNotificationsCount > 0
                    ? unreadNotificationsCount
                    : notifications.length
                  ).toLocaleString('ar-IQ')}
                </span>
              )}
            </button>
            {!pwaInstall.isInstalled && onRequestAppInstall && (
              <button
                type="button"
                className="btn citizen-btn-ghost"
                onClick={onRequestAppInstall}
              >
                <Download size={15} />
                <span>تحميل التطبيق</span>
              </button>
            )}
            <button
              type="button"
              className="btn citizen-btn-ghost"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
            >
              <RefreshCw size={15} />
              <span>{refreshing ? 'جارٍ التحديث…' : 'تحديث السجل'}</span>
            </button>
            <button
              type="button"
              className="btn btn-gold"
              onClick={onOpenServices}
            >
              <Plus size={15} />
              <span>تقديم خدمة جديدة</span>
            </button>
            <button
              type="button"
              className="btn citizen-btn-ghost"
              onClick={() => void handleLogout()}
            >
              <LogOut size={15} />
              <span>خروج</span>
            </button>
          </div>
        </div>

        {/* 4-column hairline summary bar */}
        <div className="citizen-kpi-strip">
          <div className="citizen-kpi-cell">
            <span>إجمالي الخدمات المقدمة</span>
            <strong className="tabular-nums">
              {requestStats.total.toLocaleString('ar-IQ')}
            </strong>
          </div>
          <div className="citizen-kpi-cell">
            <span>المقبولة والمكتملة</span>
            <strong className="tabular-nums">
              {requestStats.approved.toLocaleString('ar-IQ')}
            </strong>
          </div>
          <div className="citizen-kpi-cell">
            <span>قيد المراجعة والتدقيق</span>
            <strong className="tabular-nums">
              {requestStats.pending.toLocaleString('ar-IQ')}
            </strong>
          </div>
          <div className="citizen-kpi-cell">
            <span>استمارة المحبين الملكية</span>
            <strong>
              {citizen.supportersForm ? 'مكتملة وموثقة' : 'بانتظار التعبئة'}
            </strong>
          </div>
        </div>
      </section>

      {/* Per-device Lock-Screen Readiness Strip (non-blocking) */}
      {devicePushChecked && !browserPushReady && !dismissedDeviceStrip && (
        <aside className="citizen-push-recovery-strip no-print" role="status">
          <div className="citizen-push-recovery-copy">
            <div className="citizen-push-recovery-icon">
              <Smartphone size={19} />
            </div>
            <div>
              <strong>
                {pwaInstall.showIosGuide
                  ? 'لتلقي الإشعارات والهاتف مغلق على آيفون، أضف التطبيق للشاشة الرئيسية'
                  : getBrowserNotificationPermission() === 'denied'
                    ? 'إشعارات هذا الهاتف محظورة من إعدادات المتصفح'
                    : 'هذا الهاتف غير مربوط بإشعارات قفل الشاشة بعد'}
              </strong>
              <small>
                {deviceRecoveryNote ||
                  (pwaInstall.showIosGuide
                    ? 'اضغط زر المشاركة في Safari ثم «إضافة إلى الشاشة الرئيسية» وافتح البوابة من الأيقونة المثبتة.'
                    : getBrowserNotificationPermission() === 'denied'
                      ? 'اسمح بالإشعارات من أيقونة القفل/الإعدادات بجانب عنوان الموقع لتصلك التنبيهات خارج المتصفح.'
                      : 'اضغط على زر التفعيل لربط هذا الجهاز واستقبال التنبيهات بالصوت حتى عند قفل الشاشة.')}
              </small>
            </div>
          </div>
          <div className="citizen-push-recovery-actions">
            {pwaInstall.showIosGuide ? (
              <button
                type="button"
                className="btn btn-gold"
                onClick={() => onRequestAppInstall?.()}
              >
                <Download size={14} />
                <span>خطوات التثبيت</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-gold"
                onClick={() => void handleLinkThisPhonePush()}
                disabled={linkingPush}
              >
                <BellRing size={14} />
                <span>{linkingPush ? 'جارٍ ربط الهاتف…' : 'تفعيل على هذا الهاتف'}</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-light"
              onClick={() => setDismissedDeviceStrip(true)}
              aria-label="إخفاء التنبيه مؤقتاً"
            >
              إخفاء
            </button>
          </div>
        </aside>
      )}

      {/* Main Segmented Workspace Tabs */}
      <div ref={workspaceRef} className="citizen-workspace">
        <div
          className="citizen-workspace-tabs no-print"
          role="tablist"
          aria-label="أقسام الملف الشخصي للمواطن"
        >
          <motion.button
            type="button"
            role="tab"
            aria-selected={profileTab === 'services'}
            className={`citizen-workspace-tab ${profileTab === 'services' ? 'active' : ''}`}
            onClick={() => setProfileTab('services')}
            whileTap={{ scale: 0.97 }}
          >
            {profileTab === 'services' && (
              <motion.span
                layoutId="citizen-workspace-pill"
                className="tab-sliding-pill"
                transition={{ type: 'spring', stiffness: 440, damping: 33 }}
              />
            )}
            <ClipboardList size={17} />
            <span>الخدمات المقدمة</span>
            <span className="citizen-tab-count tabular-nums">
              {requests.length.toLocaleString('ar-IQ')}
            </span>
          </motion.button>

          <motion.button
            type="button"
            role="tab"
            aria-selected={profileTab === 'forms'}
            className={`citizen-workspace-tab ${profileTab === 'forms' ? 'active' : ''}`}
            onClick={() => setProfileTab('forms')}
            whileTap={{ scale: 0.97 }}
          >
            {profileTab === 'forms' && (
              <motion.span
                layoutId="citizen-workspace-pill"
                className="tab-sliding-pill"
                transition={{ type: 'spring', stiffness: 440, damping: 33 }}
              />
            )}
            <FileSpreadsheet size={17} />
            <span>الاستمارات الرسمية</span>
            <span className="citizen-tab-count tabular-nums">
              {formsCount.toLocaleString('ar-IQ')}
            </span>
          </motion.button>

          <motion.button
            type="button"
            role="tab"
            aria-selected={profileTab === 'notifications'}
            className={`citizen-workspace-tab ${profileTab === 'notifications' ? 'active' : ''}`}
            onClick={() => {
              setProfileTab('notifications');
              onMarkNotificationsRead?.();
            }}
            whileTap={{ scale: 0.97 }}
          >
            {profileTab === 'notifications' && (
              <motion.span
                layoutId="citizen-workspace-pill"
                className="tab-sliding-pill"
                transition={{ type: 'spring', stiffness: 440, damping: 33 }}
              />
            )}
            <Bell size={17} />
            <span>الإشعارات الرسمية</span>
            {(unreadNotificationsCount > 0 || notifications.length > 0) && (
              <span className="citizen-tab-count tabular-nums">
                {(unreadNotificationsCount > 0
                  ? unreadNotificationsCount
                  : notifications.length
                ).toLocaleString('ar-IQ')}
              </span>
            )}
          </motion.button>

          <motion.button
            type="button"
            role="tab"
            aria-selected={profileTab === 'identity'}
            className={`citizen-workspace-tab ${profileTab === 'identity' ? 'active' : ''}`}
            onClick={() => setProfileTab('identity')}
            whileTap={{ scale: 0.97 }}
          >
            {profileTab === 'identity' && (
              <motion.span
                layoutId="citizen-workspace-pill"
                className="tab-sliding-pill"
                transition={{ type: 'spring', stiffness: 440, damping: 33 }}
              />
            )}
            <UserCheck size={17} />
            <span>البيانات الشخصية</span>
          </motion.button>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={profileTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          >
        {/* ==================== TAB 1: SUBMITTED SERVICES ==================== */}
        {profileTab === 'services' && (
          <div className="citizen-tab-panel" role="tabpanel">
            <div className="citizen-section-header">
              <div>
                <h2>سجل الخدمات المقدّمة</h2>
                <p>
                  متابعة طلبات الخدمات الإلكترونية الخاصة بك وحالات المراجعة، مع إمكانية فتح الاستمارة الرسمية لكل خدمة.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-outline-dark"
                onClick={() => {
                  setFormsSubTab('submitted');
                  setProfileTab('forms');
                }}
              >
                <FileText size={15} />
                <span>استعراض جميع الاستمارات</span>
              </button>
            </div>

            {requests.length > 0 && (
              <div className="citizen-services-toolbar">
                <div className="citizen-search-box">
                  <Search size={16} />
                  <input
                    type="search"
                    value={serviceSearch}
                    onChange={(e) => setServiceSearch(e.target.value)}
                    placeholder="ابحث برقم الطلب أو اسم الخدمة أو التفاصيل..."
                  />
                </div>
                <div className="citizen-status-filters" role="group" aria-label="تصفية حسب الحالة">
                  {(
                    [
                      'الكل',
                      'قيد المراجعة',
                      'قيد التدقيق',
                      'مقبول / مكتمل',
                      'مرفوض',
                    ] as ServiceStatusFilter[]
                  ).map((statusOption) => (
                    <motion.button
                      key={statusOption}
                      type="button"
                      className={`citizen-filter-btn ${statusFilter === statusOption ? 'active' : ''}`}
                      onClick={() => setStatusFilter(statusOption)}
                      whileTap={{ scale: 0.96 }}
                    >
                      {statusFilter === statusOption && (
                        <motion.span
                          layoutId="citizen-status-filter-pill"
                          className="filter-sliding-pill"
                          transition={{ type: 'spring', stiffness: 480, damping: 35 }}
                        />
                      )}
                      <span>{statusOption}</span>
                    </motion.button>
                  ))}
                </div>
              </div>
            )}

            {requests.length === 0 ? (
              <div className="citizen-empty-card">
                <ClipboardList size={34} />
                <h3>لا توجد خدمات مقدمة برقم هاتفك حتى الآن</h3>
                <p>
                  يمكنك التقديم على أي خدمة إلكترونية متاحة أدناه وستظهر معاملتك واستمارتها هنا فوراً.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={onOpenServices}
                >
                  <Plus size={16} />
                  استعراض وتقديم خدمة الآن
                </button>
              </div>
            ) : filteredRequests.length === 0 ? (
              <div className="citizen-empty-card">
                <Search size={30} />
                <h3>لا توجد نتائج مطابقة للبحث الحالي</h3>
                <p>جرّب تغيير عبارة البحث أو إزالة فلتر الحالة.</p>
                <button
                  type="button"
                  className="btn btn-outline-dark"
                  onClick={() => {
                    setServiceSearch('');
                    setStatusFilter('الكل');
                  }}
                >
                  عرض جميع الخدمات ({requests.length.toLocaleString('ar-IQ')})
                </button>
              </div>
            ) : (
              <div className="citizen-service-list">
                {filteredRequests.map((req) => {
                  const matchedSvc = serviceLookup.get(req.serviceId);
                  const previewFields = Object.entries(req.fields || {})
                    .filter(([, val]) => String(val ?? '').trim().length > 0)
                    .slice(0, 3);
                  return (
                    <article key={req.id} className="citizen-service-row">
                      <div className="citizen-service-row-main">
                        <div className="citizen-service-icon">
                          {matchedSvc?.iconName ? (
                            <ServiceIcon name={matchedSvc.iconName} size={21} />
                          ) : (
                            <FileSpreadsheet size={21} />
                          )}
                        </div>

                        <div className="citizen-service-info">
                          <div className="citizen-service-title-line">
                            <h3>{req.serviceTitle}</h3>
                            <span className={`status status-${statusSlug(req.status)}`}>
                              {req.status}
                            </span>
                          </div>

                          <div className="citizen-service-meta">
                            <span>
                              رقم المرجع:{' '}
                              <strong dir="ltr" className="tabular-nums">
                                {req.requestCode}
                              </strong>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              التقديم: {new Date(req.createdAt).toLocaleDateString('ar-IQ')}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              الحقول المعبأة:{' '}
                              {Object.keys(req.fields || {}).length.toLocaleString('ar-IQ')}
                            </span>
                          </div>

                          {previewFields.length > 0 && (
                            <p className="citizen-service-preview">
                              {previewFields.map(([label, val], idx) => (
                                <span key={label}>
                                  {idx > 0 && <span aria-hidden="true"> · </span>}
                                  <b>{label}:</b> {val}
                                </span>
                              ))}
                            </p>
                          )}

                          {req.adminNotes && (
                            <div className="citizen-service-admin-note">
                              <MessageSquareText size={14} />
                              <span>
                                <b>رد الإدارة:</b> {req.adminNotes}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="citizen-service-row-action">
                        <button
                          type="button"
                          className="btn btn-gold"
                          onClick={() => handleInspectRequestForm(req)}
                        >
                          <FileText size={15} />
                          <span>عرض الاستمارة والوثيقة</span>
                          <ArrowUpLeft size={15} />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Quick launch available electronic services */}
            {services.length > 0 && (
              <section className="citizen-available-services">
                <div className="citizen-section-header">
                  <div>
                    <h3>التقديم المباشر على الخدمات المتاحة</h3>
                    <p>اختر الخدمة المطلوبة لتعبئة استمارتها وربطها مباشرة بملفك الشخصي.</p>
                  </div>
                </div>
                <div className="citizen-quick-services-grid">
                  {services.map((svc) => (
                    <div key={svc.id} className="citizen-quick-service-card">
                      <div className="citizen-quick-service-top">
                        <div className="citizen-service-icon">
                          <ServiceIcon name={svc.iconName} size={20} />
                        </div>
                        <div>
                          <strong>{svc.title}</strong>
                          <small className="tabular-nums">
                            {svc.fields.length.toLocaleString('ar-IQ')} حقول رسمية
                          </small>
                        </div>
                      </div>
                      <p>{svc.desc}</p>
                      <button
                        type="button"
                        className="btn btn-outline-dark"
                        onClick={() =>
                          onSelectService ? onSelectService(svc) : onOpenServices()
                        }
                      >
                        <Plus size={14} />
                        <span>تقديم هذه الخدمة</span>
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* ==================== TAB 2: OFFICIAL FORMS ==================== */}
        {profileTab === 'forms' && (
          <div className="citizen-tab-panel" role="tabpanel">
            <div className="citizen-forms-switcher no-print">
              <motion.button
                type="button"
                className={`citizen-forms-switch-btn ${formsSubTab === 'supporters' ? 'active' : ''}`}
                onClick={() => setFormsSubTab('supporters')}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.985 }}
              >
                <Crown size={17} />
                <div>
                  <strong>استمارة المحبين والمؤيدين الملكية</strong>
                  <small>
                    {citizen.supportersForm
                      ? 'الوثيقة معتمدة ومحفوظة في ملفك'
                      : 'بانتظار تعبئة البيانات والاعتماد'}
                  </small>
                </div>
              </motion.button>

              <motion.button
                type="button"
                className={`citizen-forms-switch-btn ${formsSubTab === 'submitted' ? 'active' : ''}`}
                onClick={() => setFormsSubTab('submitted')}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.985 }}
              >
                <FileSpreadsheet size={17} />
                <div>
                  <strong>
                    استمارات الخدمات المقدّمة ({requests.length.toLocaleString('ar-IQ')})
                  </strong>
                  <small>استعراض وطباعة كل استمارة خدمة بصيغتها الرسمية</small>
                </div>
              </motion.button>
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={formsSubTab}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              >
            {formsSubTab === 'supporters' ? (
              <RoyalSupportersForm
                citizen={citizen}
                onUpdated={onSupportersFormSaved}
                onNotice={onNotice}
              />
            ) : requests.length === 0 || !activeFormRequest ? (
              <div className="citizen-empty-card">
                <FileSpreadsheet size={36} />
                <h3>لا توجد استمارات خدمات مقدّمة بعد</h3>
                <p>
                  عند تقديم أي خدمة إلكترونية ستظهر استمارتها الرسمية كاملة هنا مع إمكانية المراجعة والطباعة.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setProfileTab('services')}
                >
                  <Plus size={16} />
                  الانتقال لتقديم خدمة جديدة
                </button>
              </div>
            ) : (
              <div className="citizen-forms-split">
                <aside
                  className="citizen-forms-index no-print"
                  aria-label="قائمة استمارات الخدمات المقدمة"
                >
                  <div className="citizen-forms-index-head">
                    <strong>فهرس الاستمارات المقدّمة</strong>
                    <span className="tabular-nums">
                      {requests.length.toLocaleString('ar-IQ')} وثيقة
                    </span>
                  </div>
                  <div className="citizen-forms-index-list">
                    {requests.map((req) => {
                      const isActive = req.id === activeFormRequest.id;
                      const matchedSvc = serviceLookup.get(req.serviceId);
                      return (
                        <button
                          key={req.id}
                          type="button"
                          className={`citizen-forms-index-item ${isActive ? 'active' : ''}`}
                          onClick={() => setSelectedRequestId(req.id)}
                        >
                          <div className="citizen-forms-index-icon">
                            {matchedSvc?.iconName ? (
                              <ServiceIcon name={matchedSvc.iconName} size={17} />
                            ) : (
                              <FileText size={17} />
                            )}
                          </div>
                          <div className="citizen-forms-index-copy">
                            <strong>{req.serviceTitle}</strong>
                            <div className="citizen-forms-index-meta">
                              <span dir="ltr" className="tabular-nums">
                                {req.requestCode}
                              </span>
                              <span>·</span>
                              <span className="tabular-nums">
                                {new Date(req.createdAt).toLocaleDateString('ar-IQ')}
                              </span>
                            </div>
                          </div>
                          <span className={`status status-${statusSlug(req.status)}`}>
                            {req.status}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </aside>

                <div className="citizen-forms-stage">
                  <RoyalSubmittedFormDossier
                    request={activeFormRequest}
                    service={serviceLookup.get(activeFormRequest.serviceId)}
                  />
                </div>
              </div>
            )}
              </motion.div>
            </AnimatePresence>
          </div>
        )}

        {/* ==================== TAB 3: OFFICIAL NOTIFICATIONS INBOX ==================== */}
        {profileTab === 'notifications' && (
          <div className="citizen-tab-panel" role="tabpanel">
            <div className="citizen-notif-status-bar">
              <div className="citizen-notif-status-copy">
                <div className="citizen-notif-status-icon">
                  <BellRing size={20} />
                </div>
                <div>
                  <strong>
                    {citizen.notificationsEnabled && browserPushReady
                      ? 'هذا الهاتف مربوط بالكامل لإشعارات قفل الشاشة والخلفية'
                      : citizen.notificationsEnabled
                        ? 'حسابك مفعّل، لكن هذا الهاتف يحتاج لربط قفل الشاشة'
                        : 'تنبيه: يرجى تفعيل الإشعارات لوصول التحديثات حتى والهاتف مغلق'}
                  </strong>
                  <small>
                    {deviceRecoveryNote ||
                      'تصلك إشعارات التعيينات، التسجيل الجديد، قطع الأراضي، وجميع التقديمات بالصوت والتفاصيل الكاملة.'}
                  </small>
                </div>
              </div>

              <div className="citizen-notif-status-actions">
                <button
                  type="button"
                  className="btn btn-outline-dark"
                  onClick={async () => {
                    await unlockNotificationAudio();
                    const played = await playRoyalNotificationSound();
                    if (played) {
                      onNotice('تم تشغيل نغمة التنبيه الرسمية بنجاح.');
                    }
                  }}
                >
                  <Volume2 size={15} />
                  <span>تجربة الصوت</span>
                </button>

                {browserPushReady ? (
                  <button
                    type="button"
                    className="btn btn-outline-dark"
                    onClick={() => void handleSendTestLockScreenPush()}
                    disabled={testingDevicePush}
                  >
                    <Smartphone size={15} />
                    <span>
                      {testingDevicePush ? 'جارٍ الإرسال…' : 'اختبار إشعار قفل الشاشة'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-gold"
                    onClick={() =>
                      citizen.notificationsEnabled || !onOpenNotificationGate
                        ? void handleLinkThisPhonePush()
                        : onOpenNotificationGate()
                    }
                    disabled={linkingPush}
                  >
                    <BellRing size={15} />
                    <span>
                      {linkingPush
                        ? 'جارٍ الربط…'
                        : citizen.notificationsEnabled
                          ? 'ربط هذا الهاتف بقفل الشاشة'
                          : 'تفعيل الإشعارات الدائمة'}
                    </span>
                  </button>
                )}

                {!pwaInstall.isInstalled && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      if (pwaInstall.canInstall) {
                        void pwaInstall.promptInstall();
                      } else if (onRequestAppInstall) {
                        onRequestAppInstall();
                      }
                    }}
                  >
                    <Download size={15} />
                    <span>تثبيت البوابة كتطبيق</span>
                  </button>
                )}
              </div>
            </div>

            {pwaInstall.showIosGuide && (
              <div className="citizen-ios-install-hint">
                <Smartphone size={18} />
                <span>
                  لضمان وصول الإشعارات والهاتف مغلق على آيفون (iPhone): اضغط
                  على زر <b>المشاركة</b> في أسفل Safari ثم اختر{' '}
                  <b>«إضافة إلى الشاشة الرئيسية»</b>.
                </span>
              </div>
            )}

            {notifications.length === 0 ? (
              <div className="citizen-empty-card">
                <Bell size={34} />
                <h3>لا توجد إشعارات رسمية مرسلة حتى الآن</h3>
                <p>
                  سيتم عرض جميع الإشعارات الخاصة بالتعيينات والتسجيل الجديد وقطع الأراضي والخدمات هنا فور إرسالها مع تنبيه صوتي على جهازك.
                </p>
              </div>
            ) : (
              <div className="citizen-notif-feed">
                {notifications.map((notif) => {
                  const isUnread =
                    !notifLastReadIso || notif.createdAt > notifLastReadIso;
                  const catInfo =
                    NOTIFICATION_CATEGORIES[notif.category] ||
                    NOTIFICATION_CATEGORIES.general_services;
                  const CatIcon =
                    notif.category === 'appointments'
                      ? Briefcase
                      : notif.category === 'new_registration'
                        ? UserPlus
                        : notif.category === 'land_plots'
                          ? MapPin
                          : notif.category === 'urgent'
                            ? BellRing
                            : Sparkles;
                  const isRequestAlert =
                    notif.category === 'general_services' ||
                    notif.title.includes('#') ||
                    notif.title.includes('طلب');

                  return (
                    <article
                      key={notif.id}
                      className={`citizen-notif-card ${
                        isUnread ? 'citizen-notif-unread' : ''
                      }`}
                    >
                      {notif.imageUrl && (
                        <div className="citizen-notif-media">
                          <img
                            src={notif.imageUrl}
                            alt={notif.title}
                            referrerPolicy="no-referrer"
                          />
                        </div>
                      )}
                      <div className="citizen-notif-body">
                        <div className="citizen-notif-head-row">
                          <div
                            className={`citizen-notif-emblem notif-emblem-${notif.category}`}
                          >
                            <CatIcon size={18} />
                          </div>
                          <div className="citizen-notif-meta">
                            <strong>{catInfo.badgeText}</strong>
                            <span aria-hidden="true">·</span>
                            <span>
                              {notif.targetMode === 'citizen'
                                ? 'إشعار خاص بحسابك'
                                : 'تعميم رسمي'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {new Date(notif.createdAt).toLocaleString('ar-IQ')}
                            </span>
                            {isUnread && (
                              <>
                                <span aria-hidden="true">·</span>
                                <em className="citizen-notif-new-dot">جديد</em>
                              </>
                            )}
                          </div>
                        </div>

                        <h3>{notif.title}</h3>
                        <p className="citizen-notif-text">{notif.body}</p>

                        <div className="citizen-notif-foot">
                          <div className="citizen-notif-foot-meta">
                            <span>
                              صادر عن: {notif.createdByName || 'إدارة مجموعة المركز'}
                            </span>
                            {notif.playSound && (
                              <span className="citizen-notif-sound-note">
                                <Volume2 size={13} /> تنبيه صوتي
                              </span>
                            )}
                          </div>
                          {isRequestAlert && requests.length > 0 && (
                            <button
                              type="button"
                              className="btn btn-light citizen-notif-jump-btn"
                              onClick={() => setProfileTab('services')}
                            >
                              <ClipboardList size={14} />
                              <span>مراجعة طلباتي</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 4: PERSONAL IDENTITY DOSSIER ==================== */}
        {profileTab === 'identity' && (
          <div className="citizen-tab-panel" role="tabpanel">
            <section className="royal-card citizen-identity-dossier">
              <div className="royal-card-frame" />
              <div className="royal-card-head">
                <div className="royal-crest">
                  <ShieldCheck size={26} />
                </div>
                <div className="royal-head-text">
                  <span className="royal-org">
                    حركة الصادقون - مجموعة المركز · السجل الشخصي المعتمد
                  </span>
                  <h3>البيانات الشخصية للمواطن</h3>
                </div>
                <div className="royal-serial">
                  <span>حالة الحساب</span>
                  <strong>{citizen.status}</strong>
                </div>
              </div>

              <div className="royal-card-body">
                <div className="citizen-identity-photo-row no-print">
                  <div className="citizen-identity-avatar">
                    {citizen.photoUrl ? (
                      <img
                        src={citizen.photoUrl}
                        alt={`صورة المواطن ${citizen.fullName}`}
                      />
                    ) : (
                      <span>{getCitizenInitials(citizen.fullName)}</span>
                    )}
                  </div>
                  <div className="citizen-identity-photo-copy">
                    <strong>الصورة الشخصية للمواطن</strong>
                    <small>
                      ارفع صورة واضحة وحديثة لحسابك لتظهر في رأس ملفك الشخصي وبطاقة الهوية المعتمدة.
                    </small>
                    <div className="citizen-identity-photo-actions">
                      <button
                        type="button"
                        className="btn btn-gold"
                        onClick={() => photoInputRef.current?.click()}
                        disabled={uploadingPhoto}
                      >
                        <Camera size={15} />
                        <span>
                          {uploadingPhoto
                            ? 'جارٍ المعالجة والحفظ…'
                            : citizen.photoUrl
                              ? 'تغيير الصورة الشخصية'
                              : 'رفع صورة شخصية'}
                        </span>
                      </button>
                      {citizen.photoUrl && (
                        <button
                          type="button"
                          className="btn btn-outline-dark"
                          onClick={() => void handleRemovePhoto()}
                          disabled={uploadingPhoto}
                        >
                          <Trash2 size={15} />
                          <span>حذف الصورة</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="royal-ledger-section">
                  <div className="royal-ledger-head">
                    <span>١</span>
                    <h4>معلومات الهوية والتواصل</h4>
                  </div>
                  <div className="royal-ledger-grid">
                    <div className="royal-ledger-item">
                      <div className="royal-ledger-label">
                        <UserCheck size={14} />
                        <span>الاسم الكامل</span>
                      </div>
                      <div className="royal-ledger-val">{citizen.fullName || '—'}</div>
                    </div>

                    <div className="royal-ledger-item">
                      <div className="royal-ledger-label">
                        <HeartHandshake size={14} />
                        <span>اسم الأم</span>
                      </div>
                      <div className="royal-ledger-val">{citizen.motherName || '—'}</div>
                    </div>

                    <div className="royal-ledger-item">
                      <div className="royal-ledger-label">
                        <Phone size={14} />
                        <span>رقم الهاتف (اليوزر)</span>
                      </div>
                      <div
                        className="royal-ledger-val tabular-nums"
                        dir="ltr"
                        style={{ textAlign: 'right' }}
                      >
                        {citizen.phone || '—'}
                      </div>
                    </div>

                    <div className="royal-ledger-item">
                      <div className="royal-ledger-label">
                        <CalendarDays size={14} />
                        <span>تاريخ إنشاء الملف</span>
                      </div>
                      <div className="royal-ledger-val tabular-nums">{joinedDate}</div>
                    </div>
                  </div>
                </div>

                <div className="royal-ledger-section">
                  <div className="royal-ledger-head">
                    <span>٢</span>
                    <h4>السكن والعمل والتحصيل الدراسي</h4>
                  </div>
                  <div className="royal-ledger-grid">
                    <div className="royal-ledger-item">
                      <div className="royal-ledger-label">
                        <Home size={14} />
                        <span>عنوان السكن</span>
                      </div>
                      <div className="royal-ledger-val">{citizen.address || '—'}</div>
                    </div>

                    <div className="royal-ledger-item">
                      <div className="royal-ledger-label">
                        <Briefcase size={14} />
                        <span>المهنة / العمل</span>
                      </div>
                      <div className="royal-ledger-val">{citizen.occupation || '—'}</div>
                    </div>

                    <div className="royal-ledger-item">
                      <div className="royal-ledger-label">
                        <GraduationCap size={14} />
                        <span>التحصيل الدراسي</span>
                      </div>
                      <div className="royal-ledger-val">{citizen.education || '—'}</div>
                    </div>

                    <div className="royal-ledger-item">
                      <div className="royal-ledger-label">
                        <Crown size={14} />
                        <span>حالة استمارة المحبين</span>
                      </div>
                      <div className="royal-ledger-val">
                        {citizen.supportersForm ? 'مكتملة وموثقة' : 'بانتظار التعبئة'}
                      </div>
                    </div>

                    {citizen.notes && (
                      <div className="royal-ledger-item royal-ledger-item-wide">
                        <div className="royal-ledger-label">
                          <MessageSquareText size={14} />
                          <span>ملاحظات الملف</span>
                        </div>
                        <div
                          className="royal-ledger-val"
                          style={{ fontSize: 13.5, lineHeight: 1.8 }}
                        >
                          {citizen.notes}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="royal-card-foot no-print">
                <span className="royal-verified-sign">
                  <ShieldCheck size={15} />
                  للتعديل على البيانات الأساسية يرجى تحديث استمارة المحبين أو مراجعة الإدارة
                </span>
                <div className="royal-foot-actions">
                  <button
                    type="button"
                    className="btn btn-outline-dark"
                    onClick={() => setProfileTab('services')}
                  >
                    <ClipboardList size={15} />
                    <span>مراجعة الخدمات المقدمة</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-gold"
                    onClick={() => {
                      setFormsSubTab('supporters');
                      setProfileTab('forms');
                    }}
                  >
                    <Crown size={15} />
                    <span>
                      {citizen.supportersForm
                        ? 'عرض استمارة المحبين الملكية'
                        : 'تعبئة استمارة المحبين'}
                    </span>
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}
          </motion.div>
        </AnimatePresence>
      </div>
    </main>
  );
}

export function statusSlug(status: string): string {
  if (status === 'مقبول' || status === 'مكتمل') return 'ok';
  if (status === 'مرفوض') return 'bad';
  if (status === 'قيد التدقيق') return 'audit';
  return 'pending';
}
