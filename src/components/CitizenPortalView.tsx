import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Clock3,
  Eye,
  EyeOff,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import {
  citizenSignIn,
  loadMyCitizenRequests,
  lookupCitizenRegistrationStatus,
  signOutPortal,
  submitCitizenRegistrationRequest,
  syncMyCitizenRequestsViaFunction,
} from '../lib/portal-firestore';
import type {
  CitizenProfile,
  CitizenRegistrationTrackerResult,
  PortalRequest,
  SupportersFormSubmission,
} from '../types/portal';
import { RoyalSupportersForm } from './RoyalSupportersForm';

type CitizenAuthMode = 'login' | 'register' | 'check';

const LAST_REG_STORAGE_KEY = 'alsadiqoon_last_citizen_reg';

interface Props {
  citizen: CitizenProfile | null;
  requests: PortalRequest[];
  onCitizenSignedIn: (profile: CitizenProfile, reqs: PortalRequest[]) => void;
  onCitizenSignedOut: () => void;
  onRequestsRefreshed: (reqs: PortalRequest[]) => void;
  onSupportersFormSaved: (form: SupportersFormSubmission) => void;
  onOpenServices: () => void;
  onNotice: (msg: string) => void;
}

export function CitizenPortalView({
  citizen,
  requests,
  onCitizenSignedIn,
  onCitizenSignedOut,
  onRequestsRefreshed,
  onSupportersFormSaved,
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
      onNotice('تم تحديث قائمة طلباتك.');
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
          <button
            type="button"
            role="tab"
            aria-selected={authMode === 'login'}
            className={`citizen-auth-tab ${authMode === 'login' ? 'active' : ''}`}
            onClick={() => setAuthMode('login')}
          >
            <LogIn size={16} />
            <span>تسجيل الدخول</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={authMode === 'register'}
            className={`citizen-auth-tab ${authMode === 'register' ? 'active' : ''}`}
            onClick={() => setAuthMode('register')}
          >
            <UserPlus size={16} />
            <span>طلب تسجيل جديد</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={authMode === 'check'}
            className={`citizen-auth-tab ${authMode === 'check' ? 'active' : ''}`}
            onClick={() => setAuthMode('check')}
          >
            <Search size={16} />
            <span>حالة طلب التسجيل</span>
          </button>
        </div>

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
      </main>
    );
  }

  return (
    <main className="page container">
      <div className="page-title">
        <span className="kicker">الملف الشخصي للمواطن</span>
        <h1>مرحباً، {citizen.fullName}</h1>
        <p>
          هذه الصفحة خاصة بحسابك وتعرض معلوماتك وطلباتك المسجلة برقم هاتفك
          فقط.
        </p>
      </div>

      <div className="admin-content">
        <div className="editor-card">
          <div className="admin-title" style={{ marginBottom: 8 }}>
            <h3>معلوماتي الشخصية</h3>
            <span className="status status-ok">{citizen.status}</span>
          </div>
          <div className="profile-details">
            <p>
              <b>الاسم الكامل:</b> {citizen.fullName || '—'}
            </p>
            <p>
              <b>اسم الأم:</b> {citizen.motherName || '—'}
            </p>
            <p>
              <b>رقم الهاتف:</b>{' '}
              <span className="tabular-nums">{citizen.phone || '—'}</span>
            </p>
            <p>
              <b>العنوان:</b> {citizen.address || '—'}
            </p>
            <p>
              <b>المهنة:</b> {citizen.occupation || '—'}
            </p>
            <p>
              <b>التحصيل الدراسي:</b> {citizen.education || '—'}
            </p>
            <p>
              <b>ملاحظات:</b> {citizen.notes || '—'}
            </p>
            <p>
              <b>استمارة المحبين:</b>{' '}
              <span
                className={`status ${citizen.supportersForm ? 'status-ok' : 'status-pending'}`}
              >
                {citizen.supportersForm ? 'مكتملة ومحفوظة' : 'بانتظار التعبئة'}
              </span>
            </p>
          </div>
        </div>

        <RoyalSupportersForm
          citizen={citizen}
          onUpdated={onSupportersFormSaved}
          onNotice={onNotice}
        />

        <div className="admin-title" style={{ marginTop: 8 }}>
          <h2>طلباتي ومعاملاتي ({requests.length.toLocaleString('ar-IQ')})</h2>
          <div className="editor-actions">
            <button
              type="button"
              className="btn btn-light"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
            >
              <RefreshCw size={15} />
              {refreshing ? 'جارٍ التحديث…' : 'تحديث'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onOpenServices}
            >
              <Plus size={15} />
              تقديم طلب جديد
            </button>
            <button
              type="button"
              className="btn btn-light"
              onClick={() => void handleLogout()}
            >
              <LogOut size={15} />
              تسجيل الخروج
            </button>
          </div>
        </div>

        {requests.length === 0 ? (
          <div className="empty-state">
            <ClipboardList size={32} />
            <p>لا توجد طلبات مرتبطة برقم هاتفك حالياً.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>رقم الطلب</th>
                  <th>الخدمة</th>
                  <th>تاريخ التقديم</th>
                  <th>الحالة</th>
                  <th>ملاحظات الإدارة</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td className="tabular-nums font-bold">{r.requestCode}</td>
                    <td>{r.serviceTitle}</td>
                    <td className="tabular-nums">
                      {new Date(r.createdAt).toLocaleDateString('ar-IQ')}
                    </td>
                    <td>
                      <span className={`status status-${statusSlug(r.status)}`}>
                        {r.status}
                      </span>
                    </td>
                    <td>{r.adminNotes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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
