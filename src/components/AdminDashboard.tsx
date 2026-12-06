import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Copy,
  Crown,
  Database,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  KeyRound,
  LayoutDashboard,
  Link2,
  LogIn,
  LogOut,
  Newspaper,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  adminSignInWithEmail,
  adminSignInWithGoogle,
  createAdminAccountOwner,
  createCitizenAdmin,
  deleteInquiryAdmin,
  deleteInquiryRecordAdmin,
  deleteNewsAdmin,
  deleteSectionAdmin,
  deleteServiceAdmin,
  linkAllUnlinkedRequestsAdmin,
  listAdminsAdmin,
  listAllInquiriesAdmin,
  listAllNewsAdmin,
  listAllSectionsAdmin,
  listAllServicesAdmin,
  listCitizensAdmin,
  listInquiryRecordsAdmin,
  listRequestsAdmin,
  loadIntegrationSettingsAdmin,
  resetCitizenPasswordAdmin,
  sanitizeId,
  saveInquiryAdmin,
  saveInquiryRecordAdmin,
  saveNewsAdmin,
  savePortalSettingsAdmin,
  saveSectionAdmin,
  saveServiceAdmin,
  seedInitialPortalDataIfEmpty,
  sendAdminPasswordReset,
  signOutPortal,
  toggleAdminStatusOwner,
  updateCitizenAdmin,
  updateRequestStatusAdmin,
} from '../lib/portal-firestore';
import { firebaseConfig } from '../lib/firebase';
import {
  DEFAULT_INQUIRIES,
  DEFAULT_SPREADSHEET_ID,
  LEGACY_TEST_SPREADSHEET_ID,
} from '../data/defaultPortalData';
import {
  PINNED_NEW_INCLUSION_ROWS,
  PINNED_NEW_INCLUSION_SHEET_KEY,
} from '../data/pinnedNewInclusionSheet';
import {
  REQUEST_STATUSES,
  type AdminProfile,
  type CitizenProfile,
  type FieldType,
  type InquiryRecord,
  type InquiryType,
  type NewsItem,
  type PortalInquiry,
  type PortalRequest,
  type PortalSection,
  type PortalService,
  type PortalSettingsIntegration,
  type RequestStatus,
  type ServiceField,
} from '../types/portal';
import { AVAILABLE_ICON_NAMES, ServiceIcon } from './IconResolver';
import { statusSlug } from './CitizenPortalView';
import { RoyalSupportersForm } from './RoyalSupportersForm';

type AdminTab =
  | 'stats'
  | 'requests'
  | 'citizens'
  | 'services'
  | 'inquiries'
  | 'news'
  | 'sections'
  | 'settings';

interface Props {
  admin: AdminProfile | null;
  onAdminSignedIn: (admin: AdminProfile) => void;
  onAdminSignedOut: () => void;
  onPortalDataChanged: () => Promise<void>;
  onNotice: (msg: string) => void;
}

const EMPTY_FIELD: ServiceField = {
  key: '',
  name: '',
  type: 'text',
  required: false,
  placeholder: '',
  options: [],
};

export function AdminDashboard({
  admin,
  onAdminSignedIn,
  onAdminSignedOut,
  onPortalDataChanged,
  onNotice,
}: Props) {
  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Dashboard tabs & data
  const [tab, setTab] = useState<AdminTab>('stats');
  const [loadingAll, setLoadingAll] = useState(false);

  const [requests, setRequests] = useState<PortalRequest[]>([]);
  const [citizens, setCitizens] = useState<CitizenProfile[]>([]);
  const [services, setServices] = useState<PortalService[]>([]);
  const [inquiries, setInquiries] = useState<PortalInquiry[]>([]);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [sections, setSections] = useState<PortalSection[]>([]);
  const [adminsList, setAdminsList] = useState<AdminProfile[]>([]);
  const [settings, setSettings] = useState<PortalSettingsIntegration | null>(
    null,
  );

  // Requests filter & detail modal
  const [reqSearch, setReqSearch] = useState('');
  const [reqStatusFilter, setReqStatusFilter] = useState('ALL');
  const [reqServiceFilter, setReqServiceFilter] = useState('ALL');
  const [activeRequest, setActiveRequest] = useState<PortalRequest | null>(null);
  const [activeRequestNotes, setActiveRequestNotes] = useState('');
  const [savingReqNotes, setSavingReqNotes] = useState(false);
  const [linkingReqs, setLinkingReqs] = useState(false);

  // Citizens creation, edit & password reset
  const [citizenSearch, setCitizenSearch] = useState('');
  const [newCitizen, setNewCitizen] = useState({
    fullName: '',
    motherName: '',
    phone: '',
    address: '',
    occupation: '',
    education: '',
    password: '',
    notes: '',
  });
  const [savingCitizen, setSavingCitizen] = useState(false);
  const [showCitizenCode, setShowCitizenCode] = useState(true);
  const [citizenFormError, setCitizenFormError] = useState('');
  const [citizenNeedsEmailProvider, setCitizenNeedsEmailProvider] = useState(false);
  const [createdCitizenReceipt, setCreatedCitizenReceipt] = useState<{
    fullName: string;
    phone: string;
    passcode: string;
  } | null>(null);
  const [editingCitizen, setEditingCitizen] = useState<CitizenProfile | null>(
    null,
  );
  const [resetTarget, setResetTarget] = useState<CitizenProfile | null>(null);
  const [resetNewPass, setResetNewPass] = useState('');
  const [resettingPass, setResettingPass] = useState(false);
  const [viewingSupportersCitizen, setViewingSupportersCitizen] =
    useState<CitizenProfile | null>(null);

  // Services builder
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [svcTitle, setSvcTitle] = useState('');
  const [svcDesc, setSvcDesc] = useState('');
  const [svcIcon, setSvcIcon] = useState('FileText');
  const [svcSheetName, setSvcSheetName] = useState('');
  const [svcOrder, setSvcOrder] = useState(1);
  const [svcActive, setSvcActive] = useState(true);
  const [svcFields, setSvcFields] = useState<ServiceField[]>([
    { key: 'full_name', name: 'الاسم الكامل', type: 'text', required: true, placeholder: 'الاسم الكامل' },
    { key: 'phone', name: 'رقم الهاتف', type: 'tel', required: true, placeholder: '077xxxxxxxx' },
  ]);
  const [savingService, setSavingService] = useState(false);
  const [confirmDeleteSvcId, setConfirmDeleteSvcId] = useState<string | null>(null);

  // Inquiries manager & Firebase inquiry records
  const [editingInquiryId, setEditingInquiryId] = useState<string | null>(null);
  const [inqTitle, setInqTitle] = useState('');
  const [inqDesc, setInqDesc] = useState('');
  const [inqType, setInqType] = useState<InquiryType>('sheets_phone');
  const [inqIcon, setInqIcon] = useState('Users');
  const [inqSpreadsheetId, setInqSpreadsheetId] = useState(DEFAULT_SPREADSHEET_ID);
  const [inqSheetName, setInqSheetName] = useState('الورقة1');
  const [inqShortageColumn, setInqShortageColumn] = useState('النقوصات');
  const [inqOrder, setInqOrder] = useState(1);
  const [inqActive, setInqActive] = useState(true);
  const [savingInquiry, setSavingInquiry] = useState(false);
  const [confirmDeleteInqId, setConfirmDeleteInqId] = useState<string | null>(null);
  const [recordsInquiryId, setRecordsInquiryId] = useState(
    DEFAULT_INQUIRIES[0]?.id || 'unemployed-new-inclusion',
  );
  const [inquiryRecords, setInquiryRecords] = useState<InquiryRecord[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [newInqRecord, setNewInqRecord] = useState({
    fullName: '',
    phone: '',
    motherName: '',
    address: '',
    shortage: '',
  });
  const [savingInqRecord, setSavingInqRecord] = useState(false);

  // News editor
  const [editingNewsId, setEditingNewsId] = useState<string | null>(null);
  const [newsTitle, setNewsTitle] = useState('');
  const [newsBody, setNewsBody] = useState('');
  const [newsDate, setNewsDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newsImage, setNewsImage] = useState('');
  const [newsTicker, setNewsTicker] = useState(true);
  const [newsPublished, setNewsPublished] = useState(true);
  const [savingNews, setSavingNews] = useState(false);
  const [confirmDeleteNewsId, setConfirmDeleteNewsId] = useState<string | null>(null);

  // Sections editor
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [secTitle, setSecTitle] = useState('');
  const [secDesc, setSecDesc] = useState('');
  const [secItemsText, setSecItemsText] = useState('');
  const [secOrder, setSecOrder] = useState(1);
  const [secPublished, setSecPublished] = useState(true);
  const [savingSection, setSavingSection] = useState(false);
  const [confirmDeleteSecId, setConfirmDeleteSecId] = useState<string | null>(null);

  // Settings saving & Admin management
  const [savingSettings, setSavingSettings] = useState(false);
  const [seedingDefaults, setSeedingDefaults] = useState(false);
  const [newAdmin, setNewAdmin] = useState({
    fullName: '',
    email: '',
    password: '',
    role: 'admin' as 'admin' | 'super_admin',
  });
  const [creatingAdmin, setCreatingAdmin] = useState(false);
  const [adminFormError, setAdminFormError] = useState('');
  const [adminNeedsEmailProvider, setAdminNeedsEmailProvider] = useState(false);

  const firebaseProvidersUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

  const loadAllAdminData = async () => {
    if (!admin) return;
    setLoadingAll(true);
    try {
      const [reqs, cits, svcs, inqs, nws, secs, admns, stgs] = await Promise.all([
        listRequestsAdmin(),
        listCitizensAdmin(),
        listAllServicesAdmin(),
        listAllInquiriesAdmin(),
        listAllNewsAdmin(),
        listAllSectionsAdmin(),
        listAdminsAdmin(),
        loadIntegrationSettingsAdmin(),
      ]);
      setRequests(reqs);
      setCitizens(cits);
      setServices(svcs);
      setInquiries(inqs.length ? inqs : DEFAULT_INQUIRIES);
      setNews(nws);
      setSections(secs);
      setAdminsList(admns);
      setSettings(stgs);
    } catch (error) {
      onNotice(
        'تعذر تحميل بعض بيانات الإدارة: ' +
          (error instanceof Error ? error.message : 'خطأ غير معروف'),
      );
    } finally {
      setLoadingAll(false);
    }
  };

  useEffect(() => {
    if (admin) {
      void loadAllAdminData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admin?.uid]);

  const explainAdminAuthError = (error: unknown): string => {
    const raw =
      error instanceof Error
        ? `${(error as { code?: string }).code || ''} ${error.message}`
        : String(error);
    if (raw.includes('OWNER_EMAIL_NOT_VERIFIED')) {
      return 'تم إرسال رسالة تأكيد إلى بريدك الإلكتروني. يرجى تأكيد البريد أو استخدام زر «الدخول بحساب Google الإداري المعتمد» مباشرة.';
    }
    if (raw.includes('ADMIN_NOT_AUTHORIZED')) {
      return 'هذا الحساب مسجل في Firebase Auth لكنه غير مضاف في قائمة المدراء المعتمدين (admins). سجّل الدخول أولاً بحساب Google المالك لإضافته.';
    }
    if (raw.includes('operation-not-allowed')) {
      return 'تسجيل الدخول بالبريد وكلمة المرور غير مفعّل بعد في Firebase Console (Authentication ← Sign-in method ← Email/Password). يمكنك الدخول حالياً عبر زر Google المعتمد.';
    }
    if (
      raw.includes('invalid-credential') ||
      raw.includes('user-not-found') ||
      raw.includes('wrong-password')
    ) {
      return 'البريد الإلكتروني أو كلمة المرور غير صحيحة، أو لم يتم إنشاء حساب بهذا البريد في Firebase Authentication بعد.';
    }
    if (raw.includes('unauthorized-domain')) {
      return 'هذا النطاق غير مضاف في قائمة النطاقات المصرح بها (Firebase Console ← Authentication ← Settings ← Authorized domains).';
    }
    if (raw.includes('popup-blocked')) {
      return 'المتصفح منع نافذة تسجيل دخول Google. يرجى السماح للنوافذ المنبثقة لهذا الموقع ثم المحاولة مجدداً.';
    }
    if (raw.includes('popup-closed-by-user') || raw.includes('cancelled-popup-request')) {
      return 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.';
    }
    if (raw.includes('too-many-requests')) {
      return 'تم حظر المحاولات مؤقتاً لكثرة الطلبات الفاشلة. انتظر قليلاً ثم أعد المحاولة.';
    }
    if (raw.includes('network-request-failed')) {
      return 'تعذر الاتصال بخدمة Firebase Authentication. تحقق من اتصال الإنترنت.';
    }
    if (raw.includes('Missing or insufficient permissions')) {
      return 'تعذر التحقق من صلاحيات الإدارة في Cloud Firestore.';
    }
    return 'تعذر تسجيل الدخول. يرجى التحقق من البيانات أو استخدام حساب Google الإداري المعتمد.';
  };

  const handleEmailLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (loginLoading) return;
    setLoginLoading(true);
    setLoginError('');
    try {
      const profile = await adminSignInWithEmail(loginEmail, loginPass);
      setLoginPass('');
      onAdminSignedIn(profile);
      onNotice('تم تسجيل دخول الإدارة بنجاح.');
    } catch (error) {
      const friendly = explainAdminAuthError(error);
      setLoginError(friendly);
      onNotice(friendly);
    } finally {
      setLoginLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (loginLoading) return;
    setLoginLoading(true);
    setLoginError('');
    try {
      const profile = await adminSignInWithGoogle();
      onAdminSignedIn(profile);
      onNotice('تم تسجيل دخول الإدارة بحساب Google بنجاح.');
    } catch (error) {
      const friendly = explainAdminAuthError(error);
      setLoginError(friendly);
      onNotice(friendly);
    } finally {
      setLoginLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!loginEmail.trim()) {
      setLoginError('أدخل بريدك الإلكتروني أولاً لإرسال رابط استعادة كلمة المرور.');
      return;
    }
    setLoginLoading(true);
    setLoginError('');
    try {
      await sendAdminPasswordReset(loginEmail);
      onNotice('تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني.');
    } catch (error) {
      const friendly = explainAdminAuthError(error);
      setLoginError(friendly);
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    await signOutPortal();
    onAdminSignedOut();
  };

  // Statistics computed from real Firestore data
  const stats = useMemo(() => {
    const totalRequests = requests.length;
    const pending = requests.filter(
      (r) => r.status === 'قيد المراجعة' || r.status === 'قيد التدقيق',
    ).length;
    const approved = requests.filter(
      (r) => r.status === 'مقبول' || r.status === 'مكتمل',
    ).length;
    const rejected = requests.filter((r) => r.status === 'مرفوض').length;
    const activeCitizens = citizens.filter((c) => c.status === 'فعال').length;
    const suspendedCitizens = citizens.filter((c) => c.status === 'موقوف').length;
    const activeServices = services.filter((s) => s.active).length;

    const byService = services.map((svc) => ({
      id: svc.id,
      title: svc.title,
      count: requests.filter((r) => r.serviceId === svc.id).length,
    }));

    return {
      totalRequests,
      pending,
      approved,
      rejected,
      activeCitizens,
      suspendedCitizens,
      activeServices,
      totalNews: news.length,
      totalSections: sections.length,
      byService,
    };
  }, [requests, citizens, services, news, sections]);

  const filteredRequests = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    return requests.filter((r) => {
      if (reqStatusFilter !== 'ALL' && r.status !== reqStatusFilter) return false;
      if (reqServiceFilter !== 'ALL' && r.serviceId !== reqServiceFilter)
        return false;
      if (!q) return true;
      return (
        r.requestCode.toLowerCase().includes(q) ||
        r.applicantName.toLowerCase().includes(q) ||
        r.phone.includes(q) ||
        r.serviceTitle.toLowerCase().includes(q)
      );
    });
  }, [requests, reqSearch, reqStatusFilter, reqServiceFilter]);

  const filteredCitizens = useMemo(() => {
    const q = citizenSearch.trim().toLowerCase();
    if (!q) return citizens;
    return citizens.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        c.address.toLowerCase().includes(q),
    );
  }, [citizens, citizenSearch]);

  // Handlers
  const handleStatusChange = async (req: PortalRequest, status: RequestStatus) => {
    try {
      await updateRequestStatusAdmin({
        requestId: req.id,
        trackerId: req.trackerId,
        status,
      });
      setRequests((prev) =>
        prev.map((item) => (item.id === req.id ? { ...item, status } : item)),
      );
      if (activeRequest?.id === req.id) {
        setActiveRequest({ ...activeRequest, status });
      }
      onNotice('تم تحديث حالة الطلب ومزامنتها في Cloud Firestore.');
    } catch {
      onNotice('تعذر تحديث حالة الطلب.');
    }
  };

  const handleSaveRequestNotes = async () => {
    if (!activeRequest || savingReqNotes) return;
    setSavingReqNotes(true);
    try {
      await updateRequestStatusAdmin({
        requestId: activeRequest.id,
        trackerId: activeRequest.trackerId,
        status: activeRequest.status,
        adminNotes: activeRequestNotes,
      });
      setRequests((prev) =>
        prev.map((r) =>
          r.id === activeRequest.id ? { ...r, adminNotes: activeRequestNotes } : r,
        ),
      );
      setActiveRequest({ ...activeRequest, adminNotes: activeRequestNotes });
      onNotice('تم حفظ الملاحظات الإدارية للطلب.');
    } catch {
      onNotice('تعذر حفظ الملاحظات.');
    } finally {
      setSavingReqNotes(false);
    }
  };

  const handleLinkRequests = async () => {
    if (linkingReqs) return;
    setLinkingReqs(true);
    try {
      const count = await linkAllUnlinkedRequestsAdmin();
      await loadAllAdminData();
      onNotice(
        count > 0
          ? `تم ربط ${count} طلبات بحسابات المواطنين المطابقة.`
          : 'جميع الطلبات ذات أرقام الهواتف المسجلة مرتبطة بالفعل.',
      );
    } catch {
      onNotice('تعذر ربط الطلبات تلقائياً.');
    } finally {
      setLinkingReqs(false);
    }
  };

  const generateNumericPasscode = (): string => {
    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    return String(100000 + (bytes[0] % 900000));
  };

  const handleCreateCitizen = async (e: FormEvent) => {
    e.preventDefault();
    if (savingCitizen) return;
    setSavingCitizen(true);
    setCitizenFormError('');
    setCitizenNeedsEmailProvider(false);
    setCreatedCitizenReceipt(null);
    const assignedPasscode = newCitizen.password;
    try {
      const res = await createCitizenAdmin({
        phone: newCitizen.phone,
        fullName: newCitizen.fullName,
        motherName: newCitizen.motherName,
        address: newCitizen.address,
        occupation: newCitizen.occupation,
        education: newCitizen.education,
        notes: newCitizen.notes,
        password: assignedPasscode,
      });
      setCreatedCitizenReceipt({
        fullName: res.citizen.fullName,
        phone: res.citizen.phone,
        passcode: assignedPasscode,
      });
      setNewCitizen({
        fullName: '',
        motherName: '',
        phone: '',
        address: '',
        occupation: '',
        education: '',
        password: '',
        notes: '',
      });
      await loadAllAdminData();
      onNotice(
        res.linkedRequests > 0
          ? `تم إنشاء حساب المواطن برقم الهاتف والرمز وربط ${res.linkedRequests} طلبات سابقة بحسابه.`
          : 'تم إنشاء حساب المواطن برقم الهاتف والرمز وحفظ ملفه بأمان.',
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error || '');
      let friendly = 'تعذر إنشاء حساب المواطن. يرجى التحقق من البيانات والمحاولة مجدداً.';
      if (msg === 'CITIZEN_PHONE_EXISTS') {
        friendly = 'رقم الهاتف مسجل مسبقاً لحساب مواطن آخر في المنظومة.';
      } else if (msg === 'INVALID_PHONE') {
        friendly = 'رقم الهاتف غير صالح. يرجى إدخال رقم صحيح (7 إلى 15 رقماً).';
      } else if (msg === 'INVALID_CITIZEN_DATA') {
        friendly = 'يرجى إدخال اسم المواطن الكامل (حرفان على الأقل).';
      } else if (msg === 'PASSWORD_TOO_SHORT') {
        friendly = 'الرمز السري يجب أن يتكون من 6 أرقام أو أحرف على الأقل.';
      } else if (
        msg === 'EMAIL_PASSWORD_DISABLED' ||
        msg.includes('operation-not-allowed')
      ) {
        setCitizenNeedsEmailProvider(true);
        friendly =
          'تسجيل دخول المواطن يعتمد على رقم الهاتف والرمز فقط دون بريد إلكتروني، لكن Firebase تتطلب تفعيل مفتاح «Email/Password» لمرة واحدة داخل Firebase Console للسماح بإنشاء رموز الدخول.';
      } else if (
        msg === 'ADMIN_UNAUTHORIZED' ||
        msg.includes('Missing or insufficient permissions') ||
        msg.includes('permission-denied')
      ) {
        friendly =
          'لا تملك صلاحية حفظ ملفات المواطنين في Cloud Firestore. سجّل الدخول بحساب إداري معتمد.';
      } else if (
        msg === 'NETWORK_ERROR' ||
        msg.includes('network-request-failed')
      ) {
        friendly = 'تعذر الاتصال بخدمة Firebase Authentication. تحقق من اتصال الإنترنت.';
      } else if (
        msg === 'TOO_MANY_REQUESTS' ||
        msg.includes('too-many-requests')
      ) {
        friendly = 'تم إرسال محاولات كثيرة متتالية. انتظر قليلاً ثم أعد المحاولة.';
      }
      setCitizenFormError(friendly);
      onNotice(friendly);
    } finally {
      setSavingCitizen(false);
    }
  };

  const handleToggleCitizenStatus = async (c: CitizenProfile) => {
    const nextStatus = c.status === 'موقوف' ? 'فعال' : 'موقوف';
    try {
      await updateCitizenAdmin(c.uid, { status: nextStatus });
      setCitizens((prev) =>
        prev.map((item) =>
          item.uid === c.uid ? { ...item, status: nextStatus } : item,
        ),
      );
      onNotice(`تم تحديث حالة حساب ${c.fullName} إلى (${nextStatus}).`);
    } catch {
      onNotice('تعذر تحديث حالة حساب المواطن.');
    }
  };

  const handleSaveEditCitizen = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingCitizen) return;
    try {
      await updateCitizenAdmin(editingCitizen.uid, {
        fullName: editingCitizen.fullName,
        motherName: editingCitizen.motherName,
        phone: editingCitizen.phone,
        address: editingCitizen.address,
        occupation: editingCitizen.occupation,
        education: editingCitizen.education,
        notes: editingCitizen.notes,
      });
      setCitizens((prev) =>
        prev.map((c) => (c.uid === editingCitizen.uid ? editingCitizen : c)),
      );
      setEditingCitizen(null);
      onNotice('تم تحديث بيانات المواطن بنجاح.');
    } catch {
      onNotice('تعذر تحديث بيانات المواطن.');
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget || resettingPass) return;
    setResettingPass(true);
    try {
      await resetCitizenPasswordAdmin(resetTarget.uid, resetNewPass);
      setResetTarget(null);
      setResetNewPass('');
      onNotice('تم إعادة تعيين كلمة مرور المواطن عبر Cloud Functions بنجاح.');
    } catch {
      onNotice(
        'تعذر تغيير كلمة المرور: يتطلب هذا الإجراء نشر Cloud Functions (resetCitizenPassword) على Firebase.',
      );
    } finally {
      setResettingPass(false);
    }
  };

  const handleExportCitizensExcel = () => {
    if (citizens.length === 0) {
      onNotice('لا توجد حسابات مواطنين لتصديرها إلى إكسل.');
      return;
    }

    const rows = citizens.map((c, index) => {
      const sf = c.supportersForm;
      return {
        ت: index + 1,
        'الاسم الكامل (الحساب)': c.fullName || '',
        'اسم الأم (الحساب)': c.motherName || '',
        'رقم الهاتف': c.phone || '',
        'حالة الحساب': c.status || 'فعال',
        'العنوان (الملف)': c.address || '',
        'المهنة (الملف)': c.occupation || '',
        'التحصيل الدراسي (الملف)': c.education || '',
        'ملاحظات الإدارة': c.notes || '',
        'حالة استمارة المحبين': sf ? 'مكتملة' : 'غير مملوءة',
        'الاسم الرباعي (استمارة المحبين)': sf?.fullName || '',
        'اسم الأم (استمارة المحبين)': sf?.motherName || '',
        'سنة التولد': sf?.birthYear || '',
        'رقم الهاتف البديل': sf?.altPhone || '',
        المحافظة: sf?.governorate || '',
        'القضاء / الناحية': sf?.district || '',
        'عنوان السكن التفصيلي': sf?.address || '',
        'أقرب نقطة دالة': sf?.nearestPoint || '',
        'المهنة (استمارة المحبين)': sf?.occupation || '',
        'التحصيل الدراسي (استمارة المحبين)': sf?.education || '',
        'حالة بطاقة الناخب': sf?.voterCardStatus || '',
        'اسم مركز الاقتراع': sf?.voterCenterName || '',
        'عدد أفراد العائلة المؤيدين': sf?.familySupportersCount || '',
        'ملاحظات المواطن (الاستمارة)': sf?.notes || '',
        'تاريخ اعتماد الاستمارة': sf?.submittedAt
          ? new Date(sf.submittedAt).toLocaleString('ar-IQ')
          : '',
        'تاريخ إنشاء الحساب': c.createdAt
          ? new Date(c.createdAt).toLocaleString('ar-IQ')
          : '',
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    worksheet['!views'] = [{ rightToLeft: true }];

    const headers = Object.keys(rows[0] || {});
    worksheet['!cols'] = headers.map((header) => {
      const maxLen = Math.max(
        header.length,
        ...rows.map((r) => String(r[header as keyof typeof r] ?? '').length),
      );
      return { wch: Math.min(Math.max(maxLen + 4, 12), 40) };
    });

    const completedFormsCount = citizens.filter((c) => Boolean(c.supportersForm)).length;
    const activeCount = citizens.filter((c) => c.status !== 'موقوف').length;
    const summaryRows = [
      { البيان: 'إجمالي حسابات المواطنين', القيمة: citizens.length },
      { البيان: 'الحسابات الفعالة', القيمة: activeCount },
      { البيان: 'الحسابات الموقوفة', القيمة: citizens.length - activeCount },
      { البيان: 'استمارات المحبين المكتملة', القيمة: completedFormsCount },
      { البيان: 'استمارات المحبين غير المملوءة', القيمة: citizens.length - completedFormsCount },
      { البيان: 'تاريخ التصدير', القيمة: new Date().toLocaleString('ar-IQ') },
    ];
    const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
    summarySheet['!views'] = [{ rightToLeft: true }];
    summarySheet['!cols'] = [{ wch: 32 }, { wch: 24 }];

    const workbook = XLSX.utils.book_new();
    workbook.Workbook = { Views: [{ RTL: true }] };
    XLSX.utils.book_append_sheet(workbook, worksheet, 'حسابات المواطنين والمحبين');
    XLSX.utils.book_append_sheet(workbook, summarySheet, 'ملخص إحصائي');

    const dateTag = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(
      workbook,
      `بيانات-المواطنين-واستمارة-المحبين-${dateTag}.xlsx`,
    );
    onNotice(
      `تم تحميل ملف إكسل (${citizens.length.toLocaleString('ar-IQ')} مواطن) متضمناً بيانات استمارة المحبين.`,
    );
  };

  // Service Form Builder helpers
  const resetServiceForm = () => {
    setEditingServiceId(null);
    setSvcTitle('');
    setSvcDesc('');
    setSvcIcon('FileText');
    setSvcSheetName('');
    setSvcOrder(services.length + 1);
    setSvcActive(true);
    setSvcFields([
      { key: 'full_name', name: 'الاسم الكامل', type: 'text', required: true, placeholder: 'الاسم الكامل' },
      { key: 'phone', name: 'رقم الهاتف', type: 'tel', required: true, placeholder: '077xxxxxxxx' },
    ]);
  };

  const startEditService = (svc: PortalService) => {
    setEditingServiceId(svc.id);
    setSvcTitle(svc.title);
    setSvcDesc(svc.desc);
    setSvcIcon(svc.iconName || 'FileText');
    setSvcSheetName(svc.sheetName || '');
    setSvcOrder(svc.order);
    setSvcActive(svc.active);
    setSvcFields(
      svc.fields.length
        ? svc.fields.map((f) => ({ ...f }))
        : [{ ...EMPTY_FIELD, key: 'full_name', name: 'الاسم الكامل', required: true }],
    );
  };

  const handleSaveService = async (e: FormEvent) => {
    e.preventDefault();
    if (savingService) return;
    const validFields = svcFields.filter((f) => f.name.trim().length > 0);
    if (!svcTitle.trim() || validFields.length === 0) {
      onNotice('يرجى إدخال اسم الخدمة وإضافة حقل واحد على الأقل.');
      return;
    }

    setSavingService(true);
    try {
      const isNew = !editingServiceId;
      const id =
        editingServiceId ||
        sanitizeId(`svc-${Date.now().toString(36)}`, 'service');

      await saveServiceAdmin(
        {
          id,
          title: svcTitle,
          desc: svcDesc || 'خدمة إلكترونية',
          iconName: svcIcon,
          sheetName: svcSheetName || svcTitle,
          fields: validFields.map((f, idx) => ({
            ...f,
            key: f.key.trim() || `field_${idx + 1}`,
          })),
          active: svcActive,
          order: svcOrder,
        },
        isNew,
      );
      resetServiceForm();
      await Promise.all([loadAllAdminData(), onPortalDataChanged()]);
      onNotice(isNew ? 'تم إنشاء الخدمة واستمارتها التلقائية.' : 'تم تحديث الخدمة بنجاح.');
    } catch {
      onNotice('تعذر حفظ الخدمة.');
    } finally {
      setSavingService(false);
    }
  };

  const handleDeleteService = async (id: string) => {
    try {
      await deleteServiceAdmin(id);
      setConfirmDeleteSvcId(null);
      await Promise.all([loadAllAdminData(), onPortalDataChanged()]);
      onNotice('تم حذف الخدمة.');
    } catch {
      onNotice('تعذر حذف الخدمة.');
    }
  };

  // News handlers
  const handleSaveNews = async (e: FormEvent) => {
    e.preventDefault();
    if (!newsTitle.trim() || savingNews) return;
    setSavingNews(true);
    try {
      const isNew = !editingNewsId;
      const id = editingNewsId || `n-${Date.now().toString(36)}`;
      await saveNewsAdmin(
        {
          id,
          title: newsTitle,
          body: newsBody,
          date: newsDate || new Date().toISOString().slice(0, 10),
          image: newsImage,
          ticker: newsTicker,
          published: newsPublished,
        },
        isNew,
      );
      setEditingNewsId(null);
      setNewsTitle('');
      setNewsBody('');
      setNewsImage('');
      setNewsTicker(true);
      setNewsPublished(true);
      await Promise.all([loadAllAdminData(), onPortalDataChanged()]);
      onNotice(isNew ? 'تم نشر الخبر في البوابة.' : 'تم تحديث الخبر بنجاح.');
    } catch {
      onNotice('تعذر حفظ الخبر.');
    } finally {
      setSavingNews(false);
    }
  };

  const handleDeleteNews = async (id: string) => {
    try {
      await deleteNewsAdmin(id);
      setConfirmDeleteNewsId(null);
      await Promise.all([loadAllAdminData(), onPortalDataChanged()]);
      onNotice('تم حذف الخبر.');
    } catch {
      onNotice('تعذر حذف الخبر.');
    }
  };

  // Sections handlers
  const handleSaveSection = async (e: FormEvent) => {
    e.preventDefault();
    if (!secTitle.trim() || savingSection) return;
    setSavingSection(true);
    try {
      const isNew = !editingSectionId;
      const id = editingSectionId || `sec-${Date.now().toString(36)}`;
      const items = secItemsText
        .split('\n')
        .map((x) => x.trim())
        .filter(Boolean);
      await saveSectionAdmin(
        {
          id,
          title: secTitle,
          description: secDesc,
          items,
          order: secOrder,
          published: secPublished,
        },
        isNew,
      );
      setEditingSectionId(null);
      setSecTitle('');
      setSecDesc('');
      setSecItemsText('');
      setSecOrder(sections.length + 1);
      setSecPublished(true);
      await Promise.all([loadAllAdminData(), onPortalDataChanged()]);
      onNotice(isNew ? 'تمت إضافة القسم بنجاح.' : 'تم تحديث القسم بنجاح.');
    } catch {
      onNotice('تعذر حفظ القسم.');
    } finally {
      setSavingSection(false);
    }
  };

  const handleDeleteSection = async (id: string) => {
    try {
      await deleteSectionAdmin(id);
      setConfirmDeleteSecId(null);
      await Promise.all([loadAllAdminData(), onPortalDataChanged()]);
      onNotice('تم حذف القسم.');
    } catch {
      onNotice('تعذر حذف القسم.');
    }
  };

  // Inquiries handlers
  const handleSaveInquiry = async (e: FormEvent) => {
    e.preventDefault();
    if (!inqTitle.trim() || savingInquiry) return;
    setSavingInquiry(true);
    try {
      const existingList = await listAllInquiriesAdmin();
      const targetId = editingInquiryId || `inq-${Date.now().toString(36)}`;
      const isNew = !existingList.some((x) => x.id === targetId);
      await saveInquiryAdmin(
        {
          id: targetId,
          title: inqTitle,
          description: inqDesc,
          type: inqType,
          iconName: inqIcon,
          spreadsheetId: inqType === 'sheets_phone' ? inqSpreadsheetId : '',
          sheetName: inqType === 'sheets_phone' ? inqSheetName : '',
          shortageColumn: inqType === 'sheets_phone' ? inqShortageColumn : '',
          appsScriptUrl: '',
          active: inqActive,
          order: inqOrder,
        },
        isNew,
      );
      setEditingInquiryId(null);
      setInqTitle('');
      setInqDesc('');
      setInqType('sheets_phone');
      setInqIcon('Users');
      setInqSpreadsheetId(DEFAULT_SPREADSHEET_ID);
      setInqSheetName('الورقة1');
      setInqShortageColumn('النقوصات');
      setInqOrder(inquiries.length + 1);
      setInqActive(true);
      await Promise.all([loadAllAdminData(), onPortalDataChanged()]);
      onNotice(isNew ? 'تمت إضافة الاستعلام بنجاح.' : 'تم تحديث بيانات الاستعلام.');
    } catch {
      onNotice('تعذر حفظ إعدادات الاستعلام.');
    } finally {
      setSavingInquiry(false);
    }
  };

  const handleToggleInquiryActive = async (inq: PortalInquiry) => {
    try {
      const existingList = await listAllInquiriesAdmin();
      const isNew = !existingList.some((x) => x.id === inq.id);
      await saveInquiryAdmin({ ...inq, active: !inq.active }, isNew);
      await Promise.all([loadAllAdminData(), onPortalDataChanged()]);
      onNotice(
        !inq.active
          ? `تم تفعيل «${inq.title}» للمواطنين.`
          : `تم إيقاف «${inq.title}» مؤقتاً.`,
      );
    } catch {
      onNotice('تعذر تغيير حالة الاستعلام.');
    }
  };

  const handleDeleteInquiry = async (id: string) => {
    try {
      await deleteInquiryAdmin(id);
      setConfirmDeleteInqId(null);
      await Promise.all([loadAllAdminData(), onPortalDataChanged()]);
      onNotice('تم حذف الاستعلام.');
    } catch {
      onNotice('تعذر حذف الاستعلام.');
    }
  };

  const handleLoadInquiryRecords = async (inqId: string) => {
    setRecordsInquiryId(inqId);
    setLoadingRecords(true);
    try {
      const rows = await listInquiryRecordsAdmin(inqId);
      setInquiryRecords(rows);
    } catch {
      onNotice('تعذر تحميل سجلات الاستعلام.');
    } finally {
      setLoadingRecords(false);
    }
  };

  const handleSaveInquiryRecord = async (e: FormEvent) => {
    e.preventDefault();
    if (!newInqRecord.fullName.trim() || !newInqRecord.phone.trim() || savingInqRecord) {
      return;
    }
    setSavingInqRecord(true);
    try {
      await saveInquiryRecordAdmin({
        inquiryId: recordsInquiryId,
        ...newInqRecord,
      });
      setNewInqRecord({
        fullName: '',
        phone: '',
        motherName: '',
        address: '',
        shortage: '',
      });
      await handleLoadInquiryRecords(recordsInquiryId);
      onNotice('تم حفظ سجل المواطن في الاستعلام بنجاح.');
    } catch {
      onNotice('تعذر حفظ السجل. تأكد من صحة رقم الهاتف والاسم.');
    } finally {
      setSavingInqRecord(false);
    }
  };

  const handleDeleteInquiryRecord = async (id: string) => {
    try {
      await deleteInquiryRecordAdmin(id);
      setInquiryRecords((prev) => prev.filter((r) => r.id !== id));
      onNotice('تم حذف السجل.');
    } catch {
      onNotice('تعذر حذف السجل.');
    }
  };

  // Settings handlers
  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings || savingSettings) return;
    setSavingSettings(true);
    try {
      await savePortalSettingsAdmin(settings);
      await onPortalDataChanged();
      onNotice('تم حفظ إعدادات البوابة بنجاح.');
    } catch {
      onNotice('تعذر حفظ إعدادات البوابة.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSeedDefaults = async () => {
    if (seedingDefaults) return;
    setSeedingDefaults(true);
    try {
      const res = await seedInitialPortalDataIfEmpty();
      await Promise.all([loadAllAdminData(), onPortalDataChanged()]);
      onNotice(
        res.seeded
          ? 'تمت مزامنة البيانات الأساسية (الخدمات والأخبار والأقسام) إلى Firestore بنجاح.'
          : 'البيانات الأساسية موجودة مسبقاً في Firestore ولم يتم استبدال أي تعديلات.',
      );
    } catch {
      onNotice('تعذر تهيئة البيانات الأساسية.');
    } finally {
      setSeedingDefaults(false);
    }
  };

  const handleCreateAdmin = async (e: FormEvent) => {
    e.preventDefault();
    if (creatingAdmin) return;
    setCreatingAdmin(true);
    setAdminFormError('');
    setAdminNeedsEmailProvider(false);
    try {
      const created = await createAdminAccountOwner(newAdmin);
      setAdminsList((prev) => [...prev, created]);
      setNewAdmin({ fullName: '', email: '', password: '', role: 'admin' });
      onNotice(`تم إنشاء حساب المدير (${created.email}) بنجاح.`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error || '');
      let friendly = 'تعذر إضافة المدير. تأكد من صلاحيات المشرف العام.';
      if (msg === 'ADMIN_EMAIL_EXISTS') {
        friendly = 'هذا البريد الإلكتروني مسجل مسبقاً في Firebase Authentication.';
      } else if (msg === 'INVALID_EMAIL' || msg === 'INVALID_PHONE') {
        friendly = 'يرجى إدخال بريد إلكتروني صحيح.';
      } else if (msg === 'PASSWORD_TOO_SHORT') {
        friendly = 'كلمة المرور يجب أن تتكون من 6 أحرف على الأقل.';
      } else if (
        msg === 'EMAIL_PASSWORD_DISABLED' ||
        msg.includes('operation-not-allowed')
      ) {
        setAdminNeedsEmailProvider(true);
        friendly =
          'يرجى تفعيل مزود «Email/Password» في Firebase Console لإضافة مدراء بالبريد وكلمة المرور.';
      } else if (msg === 'NETWORK_ERROR' || msg.includes('network-request-failed')) {
        friendly = 'تعذر الاتصال بخدمة Firebase Authentication. تحقق من اتصال الإنترنت.';
      }
      setAdminFormError(friendly);
      onNotice(friendly);
    } finally {
      setCreatingAdmin(false);
    }
  };

  const handleToggleAdminActive = async (target: AdminProfile) => {
    try {
      await toggleAdminStatusOwner(target, !target.active);
      setAdminsList((prev) =>
        prev.map((a) =>
          a.uid === target.uid ? { ...a, active: !target.active } : a,
        ),
      );
      onNotice(
        !target.active
          ? `تم تفعيل صلاحيات المدير ${target.fullName}.`
          : `تم إيقاف صلاحيات المدير ${target.fullName}.`,
      );
    } catch {
      onNotice('تعذر تحديث حالة المدير (يتطلب صلاحيات المشرف العام).');
    }
  };

  if (!admin) {
    return (
      <main className="page container">
        <div className="lookup-card login-card">
          <div className="lookup-icon">
            <ShieldCheck size={26} />
          </div>
          <h2>دخول الإدارة المعتمد</h2>
          <p className="muted">
            سجّل الدخول بالبريد الإلكتروني وكلمة المرور أو بحساب Google المعتمد
            عبر Firebase Authentication.
          </p>

          <button
            type="button"
            className="btn btn-gold"
            style={{ width: '100%', marginTop: 18 }}
            onClick={() => void handleGoogleLogin()}
            disabled={loginLoading}
          >
            <ShieldCheck size={17} />
            {loginLoading ? 'جارٍ التحقق…' : 'الدخول بحساب Google الإداري المعتمد'}
          </button>

          <div className="login-divider">
            <span>أو الدخول بالبريد وكلمة المرور</span>
          </div>

          <form onSubmit={handleEmailLogin} className="login-form" style={{ marginTop: 0 }}>
            <input
              type="email"
              required
              autoComplete="email"
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              placeholder="البريد الإلكتروني الإداري"
            />
            <input
              type="password"
              required
              autoComplete="current-password"
              value={loginPass}
              onChange={(e) => setLoginPass(e.target.value)}
              placeholder="كلمة المرور"
            />
            <button
              type="button"
              className="login-helper-btn"
              onClick={() => void handleForgotPassword()}
              disabled={loginLoading}
            >
              نسيت كلمة المرور؟
            </button>
            <button
              className="btn btn-primary"
              type="submit"
              disabled={loginLoading}
            >
              <LogIn size={17} />
              {loginLoading ? 'جارٍ التحقق…' : 'تسجيل الدخول بالبريد'}
            </button>
          </form>

          {loginError && (
            <div className="login-error-box" role="alert">
              {loginError}
            </div>
          )}
        </div>
      </main>
    );
  }

  const navItems: Array<[AdminTab, string, typeof BarChart3]> = [
    ['stats', 'الإحصائيات', BarChart3],
    ['requests', 'إدارة الطلبات', ClipboardList],
    ['citizens', 'حسابات المواطنين', Users],
    ['services', 'إدارة الخدمات', FileText],
    ['inquiries', 'الاستعلامات', Search],
    ['news', 'الأخبار والإعلانات', Newspaper],
    ['sections', 'الأقسام التعريفية', LayoutDashboard],
    ['settings', 'إعدادات البوابة', Settings],
  ];

  return (
    <main className="page container">
      <div className="page-title">
        <span className="kicker">إدارة البوابة المركزية · Cloud Firestore</span>
        <h1>لوحة التحكم الإدارية</h1>
        <p>
          إدارة متكاملة للخدمات الديناميكية، الطلبات، حسابات المواطنين، الأخبار،
          وإعدادات البوابة.
        </p>
      </div>

      <div className="admin-layout">
        <aside className="admin-side">
          <div className="admin-user">
            <ShieldCheck size={22} />
            <div>
              <b>{admin.fullName}</b>
              <small>{admin.email}</small>
            </div>
          </div>
          {navItems.map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              className={tab === id ? 'selected' : ''}
              onClick={() => setTab(id)}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
          <button type="button" onClick={() => void handleLogout()}>
            <LogOut size={17} />
            <span>تسجيل الخروج</span>
          </button>
        </aside>

        <div className="admin-content">
          {/* -------------------- STATS TAB -------------------- */}
          {tab === 'stats' && (
            <>
              <div className="admin-title">
                <h2>الإحصائيات العامة</h2>
                <button
                  type="button"
                  className="btn btn-light"
                  onClick={() => void loadAllAdminData()}
                  disabled={loadingAll}
                >
                  <RefreshCw size={15} />
                  {loadingAll ? 'جارٍ التحديث…' : 'تحديث البيانات'}
                </button>
              </div>

              <div className="stats-grid">
                <div className="stat-box">
                  <span>إجمالي الطلبات</span>
                  <strong className="tabular-nums">
                    {stats.totalRequests.toLocaleString('ar-IQ')}
                  </strong>
                </div>
                <div className="stat-box">
                  <span>قيد المراجعة والتدقيق</span>
                  <strong className="tabular-nums">
                    {stats.pending.toLocaleString('ar-IQ')}
                  </strong>
                </div>
                <div className="stat-box">
                  <span>مقبول ومكتمل</span>
                  <strong className="tabular-nums">
                    {stats.approved.toLocaleString('ar-IQ')}
                  </strong>
                </div>
                <div className="stat-box">
                  <span>مرفوض</span>
                  <strong className="tabular-nums">
                    {stats.rejected.toLocaleString('ar-IQ')}
                  </strong>
                </div>
                <div className="stat-box">
                  <span>المواطنون الفعالون</span>
                  <strong className="tabular-nums">
                    {stats.activeCitizens.toLocaleString('ar-IQ')}
                  </strong>
                </div>
                <div className="stat-box">
                  <span>الحسابات الموقوفة</span>
                  <strong className="tabular-nums">
                    {stats.suspendedCitizens.toLocaleString('ar-IQ')}
                  </strong>
                </div>
                <div className="stat-box">
                  <span>الخدمات النشطة</span>
                  <strong className="tabular-nums">
                    {stats.activeServices.toLocaleString('ar-IQ')}
                  </strong>
                </div>
                <div className="stat-box">
                  <span>الأخبار والأقسام</span>
                  <strong className="tabular-nums">
                    {(stats.totalNews + stats.totalSections).toLocaleString('ar-IQ')}
                  </strong>
                </div>
              </div>

              <div className="editor-card" style={{ marginTop: 18 }}>
                <h3>توزيع الطلبات حسب الخدمة</h3>
                {stats.byService.length === 0 ? (
                  <p className="muted">لا توجد خدمات مفعلة بعد.</p>
                ) : (
                  <div className="stats-bars">
                    {stats.byService.map((row) => {
                      const pct =
                        stats.totalRequests > 0
                          ? Math.round((row.count / stats.totalRequests) * 100)
                          : 0;
                      return (
                        <div key={row.id} className="stat-bar-row">
                          <div className="stat-bar-head">
                            <span>{row.title}</span>
                            <strong className="tabular-nums">
                              {row.count.toLocaleString('ar-IQ')} ({pct}%)
                            </strong>
                          </div>
                          <div className="stat-bar-track">
                            <div
                              className="stat-bar-fill"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {/* -------------------- REQUESTS TAB -------------------- */}
          {tab === 'requests' && (
            <>
              <div className="admin-title">
                <h2>إدارة الطلبات ({filteredRequests.length.toLocaleString('ar-IQ')})</h2>
                <div className="editor-actions">
                  <button
                    type="button"
                    className="btn btn-light"
                    onClick={() => void handleLinkRequests()}
                    disabled={linkingReqs}
                  >
                    <Link2 size={15} />
                    {linkingReqs ? 'جارٍ الربط…' : 'ربط الطلبات بالمواطنين'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-light"
                    onClick={() => void loadAllAdminData()}
                    disabled={loadingAll}
                  >
                    <RefreshCw size={15} />
                    تحديث
                  </button>
                </div>
              </div>

              <div className="filter-bar">
                <div className="filter-search">
                  <Search size={15} />
                  <input
                    value={reqSearch}
                    onChange={(e) => setReqSearch(e.target.value)}
                    placeholder="ابحث برقم الطلب، الاسم، أو الهاتف..."
                  />
                </div>
                <select
                  value={reqServiceFilter}
                  onChange={(e) => setReqServiceFilter(e.target.value)}
                >
                  <option value="ALL">كل الخدمات</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
                <select
                  value={reqStatusFilter}
                  onChange={(e) => setReqStatusFilter(e.target.value)}
                >
                  <option value="ALL">كل الحالات</option>
                  {REQUEST_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              {filteredRequests.length === 0 ? (
                <div className="empty-state">
                  <ClipboardList size={32} />
                  <p>لا توجد طلبات مطابقة حالياً.</p>
                </div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>رقم الطلب</th>
                        <th>مقدم الطلب</th>
                        <th>الخدمة</th>
                        <th>الهاتف</th>
                        <th>التاريخ</th>
                        <th>الحالة</th>
                        <th>تغيير الحالة</th>
                        <th>تفاصيل</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRequests.map((r) => (
                        <tr key={r.id}>
                          <td className="tabular-nums font-bold">{r.requestCode}</td>
                          <td>{r.applicantName}</td>
                          <td>{r.serviceTitle}</td>
                          <td className="tabular-nums">{r.phone}</td>
                          <td className="tabular-nums">
                            {new Date(r.createdAt).toLocaleDateString('ar-IQ')}
                          </td>
                          <td>
                            <span className={`status status-${statusSlug(r.status)}`}>
                              {r.status}
                            </span>
                          </td>
                          <td>
                            <select
                              aria-label="تحديث حالة الطلب"
                              value={r.status}
                              onChange={(e) =>
                                void handleStatusChange(
                                  r,
                                  e.target.value as RequestStatus,
                                )
                              }
                            >
                              {REQUEST_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-light"
                              style={{ padding: '6px 10px', fontSize: 11 }}
                              onClick={() => {
                                setActiveRequest(r);
                                setActiveRequestNotes(r.adminNotes || '');
                              }}
                            >
                              <Eye size={14} />
                              عرض
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {/* -------------------- CITIZENS TAB -------------------- */}
          {tab === 'citizens' && (
            <>
              <div className="admin-title">
                <h2>حسابات المواطنين ({citizens.length.toLocaleString('ar-IQ')})</h2>
                <div className="editor-actions">
                  <button
                    type="button"
                    className="btn btn-gold"
                    onClick={handleExportCitizensExcel}
                  >
                    <FileSpreadsheet size={15} />
                    تصدير إكسل (Excel)
                  </button>
                  <button
                    type="button"
                    className="btn btn-light"
                    onClick={() => void loadAllAdminData()}
                  >
                    <RefreshCw size={15} />
                    تحديث
                  </button>
                </div>
              </div>

              <form className="editor-card" onSubmit={handleCreateCitizen}>
                <h3>إنشاء حساب مواطن (الدخول برقم الهاتف والرمز المُعيّن من الإدارة)</h3>
                <div className="form-grid-2">
                  <input
                    required
                    value={newCitizen.fullName}
                    onChange={(e) =>
                      setNewCitizen((p) => ({ ...p, fullName: e.target.value }))
                    }
                    placeholder="الاسم الكامل *"
                  />
                  <input
                    value={newCitizen.motherName}
                    onChange={(e) =>
                      setNewCitizen((p) => ({ ...p, motherName: e.target.value }))
                    }
                    placeholder="اسم الأم"
                  />
                  <input
                    required
                    inputMode="tel"
                    dir="ltr"
                    style={{ textAlign: 'right' }}
                    value={newCitizen.phone}
                    onChange={(e) =>
                      setNewCitizen((p) => ({ ...p, phone: e.target.value }))
                    }
                    placeholder="رقم الهاتف (للدخول بدلاً عن البريد) *"
                  />
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      required
                      type={showCitizenCode ? 'text' : 'password'}
                      minLength={6}
                      value={newCitizen.password}
                      onChange={(e) =>
                        setNewCitizen((p) => ({ ...p, password: e.target.value }))
                      }
                      placeholder="الرمز السري للمواطن (6 أرقام/أحرف فأكثر) *"
                    />
                    <button
                      type="button"
                      className="btn btn-light"
                      style={{ padding: '10px 10px' }}
                      onClick={() => setShowCitizenCode((v) => !v)}
                      title={showCitizenCode ? 'إخفاء الرمز' : 'إظهار الرمز'}
                      aria-label={showCitizenCode ? 'إخفاء الرمز' : 'إظهار الرمز'}
                    >
                      {showCitizenCode ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                    <button
                      type="button"
                      className="btn btn-gold"
                      style={{ padding: '10px 12px' }}
                      onClick={() => {
                        setShowCitizenCode(true);
                        setNewCitizen((p) => ({
                          ...p,
                          password: generateNumericPasscode(),
                        }));
                      }}
                      title="توليد رمز سري تلقائي"
                    >
                      <Sparkles size={14} />
                      توليد رمز
                    </button>
                  </div>
                  <input
                    value={newCitizen.address}
                    onChange={(e) =>
                      setNewCitizen((p) => ({ ...p, address: e.target.value }))
                    }
                    placeholder="عنوان السكن"
                  />
                  <input
                    value={newCitizen.occupation}
                    onChange={(e) =>
                      setNewCitizen((p) => ({ ...p, occupation: e.target.value }))
                    }
                    placeholder="المهنة"
                  />
                  <input
                    value={newCitizen.education}
                    onChange={(e) =>
                      setNewCitizen((p) => ({ ...p, education: e.target.value }))
                    }
                    placeholder="التحصيل الدراسي"
                  />
                  <input
                    value={newCitizen.notes}
                    onChange={(e) =>
                      setNewCitizen((p) => ({ ...p, notes: e.target.value }))
                    }
                    placeholder="ملاحظات"
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={savingCitizen}
                >
                  <Plus size={16} />
                  {savingCitizen ? 'جارٍ الإنشاء…' : 'إنشاء حساب المواطن وتثبيت الرمز'}
                </button>
                {createdCitizenReceipt && (
                  <div className="result-card" style={{ marginTop: 6 }}>
                    <div className="result-head">
                      <strong>
                        تم إنشاء حساب {createdCitizenReceipt.fullName} بنجاح
                      </strong>
                      <button
                        type="button"
                        className="btn btn-light"
                        style={{ padding: '6px 10px', fontSize: 12 }}
                        onClick={() => {
                          const text = `بوابة حركة الصادقون - مجموعة المركز\nرقم الهاتف للدخول: ${createdCitizenReceipt.phone}\nالرمز السري: ${createdCitizenReceipt.passcode}`;
                          void navigator.clipboard
                            .writeText(text)
                            .then(() => onNotice('تم نسخ رقم الهاتف والرمز السري لتسليمه للمواطن.'))
                            .catch(() => undefined);
                        }}
                      >
                        <Copy size={14} />
                        نسخ بيانات الدخول للمواطن
                      </button>
                    </div>
                    <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>
                      رقم الهاتف:{' '}
                      <b dir="ltr" className="tabular-nums">
                        {createdCitizenReceipt.phone}
                      </b>{' '}
                      · الرمز السري:{' '}
                      <b dir="ltr" className="tabular-nums">
                        {createdCitizenReceipt.passcode}
                      </b>
                    </p>
                  </div>
                )}
                {citizenFormError && (
                  <div className="login-error-box" role="alert" style={{ marginTop: 6 }}>
                    <div>{citizenFormError}</div>
                    {citizenNeedsEmailProvider && (
                      <div style={{ marginTop: 8 }}>
                        <div>
                          <b>خطوة التفعيل (مرة واحدة فقط — تستغرق 10 ثوانٍ):</b>
                        </div>
                        <div>
                          1. افتح صفحة Sign-in method ← اختر <b>Email/Password</b> ← فعّل الخيار الأول <b>Enable</b> واضغط <b>Save</b>.
                        </div>
                        <a
                          href={firebaseProvidersUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-gold"
                          style={{ marginTop: 10, textDecoration: 'none' }}
                        >
                          فتح صفحة التفعيل في Firebase Console
                        </a>
                      </div>
                    )}
                  </div>
                )}
                <p className="muted">
                  يسجل المواطن دخوله برقم الهاتف والرمز السري فقط (بدون بريد
                  إلكتروني). لا يُخزن الرمز داخل Firestore وتُربط طلباته السابقة
                  المطابقة لرقم الهاتف تلقائياً.
                </p>
              </form>

              <div className="filter-bar">
                <div className="filter-search">
                  <Search size={15} />
                  <input
                    value={citizenSearch}
                    onChange={(e) => setCitizenSearch(e.target.value)}
                    placeholder="ابحث بالاسم أو رقم الهاتف..."
                  />
                </div>
              </div>

              {filteredCitizens.length === 0 ? (
                <div className="empty-state">
                  <Users size={32} />
                  <p>لا توجد حسابات مواطنين مطابقة.</p>
                </div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>الاسم</th>
                        <th>اسم الأم</th>
                        <th>رقم الهاتف</th>
                        <th>العنوان</th>
                        <th>المهنة</th>
                        <th>الحالة</th>
                        <th>استمارة المحبين</th>
                        <th>إجراءات</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCitizens.map((person) => (
                        <tr key={person.uid}>
                          <td className="font-bold">{person.fullName}</td>
                          <td>{person.motherName || '—'}</td>
                          <td className="tabular-nums">{person.phone}</td>
                          <td>{person.address || '—'}</td>
                          <td>{person.occupation || '—'}</td>
                          <td>
                            <span
                              className={`status ${person.status === 'موقوف' ? 'status-bad' : 'status-ok'}`}
                            >
                              {person.status}
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className={
                                person.supportersForm
                                  ? 'btn btn-gold'
                                  : 'btn btn-light'
                              }
                              style={{ padding: '5px 10px', fontSize: 11 }}
                              onClick={() => setViewingSupportersCitizen(person)}
                              title="عرض استمارة المحبين الخاصة بالمواطن"
                            >
                              <Crown size={13} />
                              {person.supportersForm
                                ? 'مكتملة · عرض'
                                : 'غير مملوءة'}
                            </button>
                          </td>
                          <td>
                            <div className="editor-actions">
                              <button
                                type="button"
                                className="btn btn-light"
                                style={{ padding: '6px 9px', fontSize: 11 }}
                                onClick={() => setEditingCitizen({ ...person })}
                                title="تعديل البيانات"
                              >
                                <Edit3 size={13} />
                                تعديل
                              </button>
                              <button
                                type="button"
                                className="btn btn-light"
                                style={{ padding: '6px 9px', fontSize: 11 }}
                                onClick={() => {
                                  setResetTarget(person);
                                  setResetNewPass('');
                                }}
                                title="تغيير رمز الدخول"
                              >
                                <KeyRound size={13} />
                                الرمز
                              </button>
                              <button
                                type="button"
                                className="btn btn-light"
                                style={{ padding: '6px 9px', fontSize: 11 }}
                                onClick={() =>
                                  void handleToggleCitizenStatus(person)
                                }
                              >
                                {person.status === 'موقوف' ? 'تفعيل' : 'إيقاف'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {/* -------------------- SERVICES TAB -------------------- */}
          {tab === 'services' && (
            <>
              <div className="admin-title">
                <h2>إدارة الخدمات والاستمارات ({services.length.toLocaleString('ar-IQ')})</h2>
                {editingServiceId && (
                  <button
                    type="button"
                    className="btn btn-light"
                    onClick={resetServiceForm}
                  >
                    إلغاء التعديل
                  </button>
                )}
              </div>

              <form className="editor-card" onSubmit={handleSaveService}>
                <h3>
                  {editingServiceId
                    ? 'تعديل الخدمة وبناء حقول الاستمارة'
                    : 'إضافة خدمة جديدة وتوليد استمارتها تلقائياً'}
                </h3>
                <div className="form-grid-2">
                  <input
                    required
                    value={svcTitle}
                    onChange={(e) => setSvcTitle(e.target.value)}
                    placeholder="اسم الخدمة *"
                  />
                  <select
                    value={svcIcon}
                    onChange={(e) => setSvcIcon(e.target.value)}
                    aria-label="أيقونة الخدمة"
                  >
                    {AVAILABLE_ICON_NAMES.map((icon) => (
                      <option key={icon} value={icon}>
                        أيقونة: {icon}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={svcOrder}
                    onChange={(e) => setSvcOrder(Number(e.target.value) || 1)}
                    placeholder="ترتيب الظهور"
                  />
                  <input
                    value={svcSheetName}
                    onChange={(e) => setSvcSheetName(e.target.value)}
                    placeholder="اسم الأرشيف القديم في Sheets (اختياري)"
                  />
                </div>
                <textarea
                  value={svcDesc}
                  onChange={(e) => setSvcDesc(e.target.value)}
                  placeholder="وصف الخدمة الظاهر للمواطنين"
                  rows={2}
                />
                <label className="checkline">
                  <input
                    type="checkbox"
                    checked={svcActive}
                    onChange={(e) => setSvcActive(e.target.checked)}
                  />
                  <span>الخدمة مفعلة وتظهر في البوابة العامة</span>
                </label>

                <div className="field-builder">
                  <div className="admin-title" style={{ marginBottom: 8 }}>
                    <b>حقول الاستمارة ({svcFields.length})</b>
                    <button
                      type="button"
                      className="btn btn-light"
                      onClick={() =>
                        setSvcFields((prev) => [
                          ...prev,
                          {
                            ...EMPTY_FIELD,
                            key: `field_${prev.length + 1}_${Date.now().toString(36)}`,
                          },
                        ])
                      }
                    >
                      <Plus size={14} />
                      إضافة حقل
                    </button>
                  </div>

                  {svcFields.map((field, index) => (
                    <div key={index} className="field-row">
                      <input
                        required
                        value={field.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSvcFields((prev) =>
                            prev.map((item, i) =>
                              i === index ? { ...item, name: val } : item,
                            ),
                          );
                        }}
                        placeholder="عنوان الحقل (مثال: الاسم الكامل)"
                      />
                      <select
                        value={field.type}
                        onChange={(e) => {
                          const val = e.target.value as FieldType;
                          setSvcFields((prev) =>
                            prev.map((item, i) =>
                              i === index ? { ...item, type: val } : item,
                            ),
                          );
                        }}
                      >
                        <option value="text">نص قصير</option>
                        <option value="tel">رقم هاتف</option>
                        <option value="number">رقم</option>
                        <option value="date">تاريخ</option>
                        <option value="textarea">نص طويل</option>
                        <option value="select">قائمة خيارات</option>
                      </select>
                      <input
                        value={field.placeholder || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSvcFields((prev) =>
                            prev.map((item, i) =>
                              i === index ? { ...item, placeholder: val } : item,
                            ),
                          );
                        }}
                        placeholder="نص تلميحي (اختياري)"
                      />
                      <label className="checkline" style={{ whiteSpace: 'nowrap' }}>
                        <input
                          type="checkbox"
                          checked={field.required}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setSvcFields((prev) =>
                              prev.map((item, i) =>
                                i === index ? { ...item, required: checked } : item,
                              ),
                            );
                          }}
                        />
                        <span>مطلوب</span>
                      </label>
                      <div className="field-row-actions">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() =>
                            setSvcFields((prev) => {
                              const next = [...prev];
                              [next[index - 1], next[index]] = [
                                next[index],
                                next[index - 1],
                              ];
                              return next;
                            })
                          }
                          aria-label="تحريك للأعلى"
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          disabled={index === svcFields.length - 1}
                          onClick={() =>
                            setSvcFields((prev) => {
                              const next = [...prev];
                              [next[index], next[index + 1]] = [
                                next[index + 1],
                                next[index],
                              ];
                              return next;
                            })
                          }
                          aria-label="تحريك للأسفل"
                        >
                          <ArrowDown size={14} />
                        </button>
                        <button
                          type="button"
                          disabled={svcFields.length <= 1}
                          onClick={() =>
                            setSvcFields((prev) =>
                              prev.filter((_, i) => i !== index),
                            )
                          }
                          aria-label="حذف الحقل"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      {field.type === 'select' && (
                        <input
                          style={{ gridColumn: '1 / -1' }}
                          value={(field.options || []).join('، ')}
                          onChange={(e) => {
                            const opts = e.target.value
                              .split(/[،,]/)
                              .map((x) => x.trim());
                            setSvcFields((prev) =>
                              prev.map((item, i) =>
                                i === index ? { ...item, options: opts } : item,
                              ),
                            );
                          }}
                          placeholder="خيارات القائمة مفصولة بفاصلة (مثال: بغداد، ذي قار، البصرة)"
                        />
                      )}
                    </div>
                  ))}
                </div>

                <div className="editor-actions">
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={savingService}
                  >
                    <Plus size={16} />
                    {savingService
                      ? 'جارٍ الحفظ…'
                      : editingServiceId
                        ? 'حفظ تعديلات الخدمة'
                        : 'حفظ الخدمة ونشر الاستمارة'}
                  </button>
                </div>
              </form>

              <div className="admin-list">
                {services.map((s) => (
                  <div key={s.id} className="admin-list-item">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div className="service-icon" style={{ width: 40, height: 40 }}>
                        <ServiceIcon name={s.iconName} size={18} />
                      </div>
                      <div>
                        <b>
                          {s.title} {!s.active && '· (مخفية)'}
                        </b>
                        <small>
                          {s.desc} · {s.fields.length} حقول
                        </small>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => startEditService(s)}
                      aria-label="تعديل الخدمة"
                    >
                      <Edit3 size={16} />
                    </button>
                    {confirmDeleteSvcId === s.id ? (
                      <button
                        type="button"
                        className="btn-danger-mini"
                        onClick={() => void handleDeleteService(s.id)}
                      >
                        تأكيد الحذف
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSvcId(s.id)}
                        aria-label="حذف الخدمة"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {/* -------------------- NEWS TAB -------------------- */}
          {tab === 'news' && (
            <>
              <div className="admin-title">
                <h2>الأخبار والإعلانات ({news.length.toLocaleString('ar-IQ')})</h2>
              </div>
              <form className="editor-card" onSubmit={handleSaveNews}>
                <h3>{editingNewsId ? 'تعديل خبر' : 'إضافة خبر جديد'}</h3>
                <input
                  required
                  value={newsTitle}
                  onChange={(e) => setNewsTitle(e.target.value)}
                  placeholder="عنوان الخبر *"
                />
                <textarea
                  required
                  value={newsBody}
                  onChange={(e) => setNewsBody(e.target.value)}
                  placeholder="تفاصيل الخبر..."
                  rows={4}
                />
                <div className="form-grid-2">
                  <input
                    type="date"
                    value={newsDate}
                    onChange={(e) => setNewsDate(e.target.value)}
                  />
                  <input
                    value={newsImage}
                    onChange={(e) => setNewsImage(e.target.value)}
                    placeholder="رابط صورة الخبر (اختياري)"
                  />
                </div>
                <div className="editor-actions">
                  <label className="checkline">
                    <input
                      type="checkbox"
                      checked={newsTicker}
                      onChange={(e) => setNewsTicker(e.target.checked)}
                    />
                    <span>إظهار في الشريط الإخباري</span>
                  </label>
                  <label className="checkline">
                    <input
                      type="checkbox"
                      checked={newsPublished}
                      onChange={(e) => setNewsPublished(e.target.checked)}
                    />
                    <span>منشور في البوابة</span>
                  </label>
                </div>
                <div className="editor-actions">
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={savingNews}
                  >
                    <Plus size={16} />
                    {savingNews ? 'جارٍ الحفظ…' : 'حفظ الخبر'}
                  </button>
                  {editingNewsId && (
                    <button
                      type="button"
                      className="btn btn-light"
                      onClick={() => {
                        setEditingNewsId(null);
                        setNewsTitle('');
                        setNewsBody('');
                        setNewsImage('');
                      }}
                    >
                      إلغاء
                    </button>
                  )}
                </div>
              </form>

              <div className="admin-list">
                {news.map((n) => (
                  <div key={n.id} className="admin-list-item">
                    <div>
                      <b>
                        {n.title} {!n.published && '· (مسودة)'}
                      </b>
                      <small>
                        {n.date} · {n.ticker ? 'في الشريط الإخباري' : 'بدون شريط'}
                      </small>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingNewsId(n.id);
                        setNewsTitle(n.title);
                        setNewsBody(n.body);
                        setNewsDate(n.date);
                        setNewsImage(n.image);
                        setNewsTicker(n.ticker);
                        setNewsPublished(n.published);
                      }}
                      aria-label="تعديل"
                    >
                      <Edit3 size={16} />
                    </button>
                    {confirmDeleteNewsId === n.id ? (
                      <button
                        type="button"
                        className="btn-danger-mini"
                        onClick={() => void handleDeleteNews(n.id)}
                      >
                        تأكيد الحذف
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteNewsId(n.id)}
                        aria-label="حذف"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {/* -------------------- SECTIONS TAB -------------------- */}
          {tab === 'sections' && (
            <>
              <div className="admin-title">
                <h2>الأقسام التعريفية ({sections.length.toLocaleString('ar-IQ')})</h2>
              </div>
              <form className="editor-card" onSubmit={handleSaveSection}>
                <h3>{editingSectionId ? 'تعديل قسم' : 'إضافة قسم جديد'}</h3>
                <div className="form-grid-2">
                  <input
                    required
                    value={secTitle}
                    onChange={(e) => setSecTitle(e.target.value)}
                    placeholder="عنوان القسم *"
                  />
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={secOrder}
                    onChange={(e) => setSecOrder(Number(e.target.value) || 1)}
                    placeholder="ترتيب القسم"
                  />
                </div>
                <textarea
                  value={secDesc}
                  onChange={(e) => setSecDesc(e.target.value)}
                  placeholder="وصف القسم"
                  rows={2}
                />
                <textarea
                  value={secItemsText}
                  onChange={(e) => setSecItemsText(e.target.value)}
                  placeholder="النقاط الفرعية — كل نقطة في سطر مستقل"
                  rows={4}
                />
                <label className="checkline">
                  <input
                    type="checkbox"
                    checked={secPublished}
                    onChange={(e) => setSecPublished(e.target.checked)}
                  />
                  <span>نشر القسم في الصفحة الرئيسية</span>
                </label>
                <div className="editor-actions">
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={savingSection}
                  >
                    <Plus size={16} />
                    {savingSection ? 'جارٍ الحفظ…' : 'حفظ القسم'}
                  </button>
                  {editingSectionId && (
                    <button
                      type="button"
                      className="btn btn-light"
                      onClick={() => {
                        setEditingSectionId(null);
                        setSecTitle('');
                        setSecDesc('');
                        setSecItemsText('');
                      }}
                    >
                      إلغاء
                    </button>
                  )}
                </div>
              </form>

              <div className="admin-list">
                {sections.map((s) => (
                  <div key={s.id} className="admin-list-item">
                    <div>
                      <b>
                        {s.title} {!s.published && '· (مخفي)'}
                      </b>
                      <small>
                        {s.description} · {s.items.length} بنود
                      </small>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSectionId(s.id);
                        setSecTitle(s.title);
                        setSecDesc(s.description);
                        setSecItemsText(s.items.join('\n'));
                        setSecOrder(s.order);
                        setSecPublished(s.published);
                      }}
                      aria-label="تعديل"
                    >
                      <Edit3 size={16} />
                    </button>
                    {confirmDeleteSecId === s.id ? (
                      <button
                        type="button"
                        className="btn-danger-mini"
                        onClick={() => void handleDeleteSection(s.id)}
                      >
                        تأكيد الحذف
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSecId(s.id)}
                        aria-label="حذف"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {/* -------------------- INQUIRIES TAB -------------------- */}
          {tab === 'inquiries' && (
            <>
              <div className="admin-title">
                <h2>إدارة الاستعلامات ({inquiries.length.toLocaleString('ar-IQ')})</h2>
              </div>

              <form className="editor-card" onSubmit={handleSaveInquiry}>
                <h3>
                  {editingInquiryId
                    ? 'تعديل خيار الاستعلام'
                    : 'إضافة استعلام جديد للمواطنين'}
                </h3>
                <div className="form-grid-2">
                  <label className="field-label">
                    <span>عنوان الاستعلام *</span>
                    <input
                      required
                      value={inqTitle}
                      onChange={(e) => setInqTitle(e.target.value)}
                      placeholder="مثال: استعلام عن أسماء العاطلين - الشمول الجديد"
                    />
                  </label>
                  <label className="field-label">
                    <span>نوع وآلية الاستعلام</span>
                    <select
                      value={inqType}
                      onChange={(e) => setInqType(e.target.value as InquiryType)}
                    >
                      <option value="sheets_phone">
                        جدول Google Sheets (بحث برقم الهاتف حصراً)
                      </option>
                      <option value="firebase_phone">
                        سجلات Firebase المركزية (بحث برقم الهاتف حصراً)
                      </option>
                      <option value="request_code">
                        تتبع الطلبات (برقم الطلب ورقم الهاتف)
                      </option>
                    </select>
                  </label>
                  <label className="field-label">
                    <span>الأيقونة</span>
                    <select
                      value={inqIcon}
                      onChange={(e) => setInqIcon(e.target.value)}
                    >
                      {AVAILABLE_ICON_NAMES.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field-label">
                    <span>ترتيب العرض</span>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={inqOrder}
                      onChange={(e) => setInqOrder(Number(e.target.value) || 1)}
                    />
                  </label>
                </div>

                {inqType === 'sheets_phone' && (
                  <div style={{ marginTop: 10, display: 'grid', gap: 10 }}>
                    <div className="form-grid-2">
                      <label className="field-label">
                        <span>معرّف ملف Google Sheets أو الشيت المثبّت</span>
                        <input
                          dir="ltr"
                          value={inqSpreadsheetId}
                          onChange={(e) => setInqSpreadsheetId(e.target.value)}
                          placeholder={PINNED_NEW_INCLUSION_SHEET_KEY}
                        />
                      </label>
                      <label className="field-label">
                        <span>اسم الورقة / التبويب (Sheet Name)</span>
                        <input
                          value={inqSheetName}
                          onChange={(e) => setInqSheetName(e.target.value)}
                          placeholder="الورقة1"
                        />
                      </label>
                      <label className="field-label">
                        <span>اسم عمود النقوصات</span>
                        <input
                          value={inqShortageColumn}
                          onChange={(e) => setInqShortageColumn(e.target.value)}
                          placeholder="النقوصات"
                        />
                      </label>
                      <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                        <button
                          type="button"
                          className="btn btn-gold"
                          onClick={() => {
                            setInqSpreadsheetId(PINNED_NEW_INCLUSION_SHEET_KEY);
                            setInqSheetName('الورقة1');
                            setInqShortageColumn('النقوصات');
                          }}
                        >
                          تثبيت شيت الشمول الجديد المعتمد ({PINNED_NEW_INCLUSION_ROWS.length} صف)
                        </button>
                      </div>
                    </div>
                    {(inqSpreadsheetId === PINNED_NEW_INCLUSION_SHEET_KEY ||
                      inqSpreadsheetId === LEGACY_TEST_SPREADSHEET_ID ||
                      !inqSpreadsheetId) && (
                      <p className="muted" style={{ margin: 0 }}>
                        الشيت المثبّت حالياً: بيانات «استعلام عن أسماء العاطلين - الشمول الجديد» ({PINNED_NEW_INCLUSION_ROWS.length} صفاً رسمياً مع عمود النقوصات والبحث برقم الهاتف مع الصفر أو بدونه).
                      </p>
                    )}
                  </div>
                )}

                <textarea
                  rows={2}
                  value={inqDesc}
                  onChange={(e) => setInqDesc(e.target.value)}
                  placeholder="وصف مختصر يظهر للمواطن داخل بطاقة اختيار الاستعلام"
                  style={{ marginTop: 10 }}
                />

                <label className="checkline">
                  <input
                    type="checkbox"
                    checked={inqActive}
                    onChange={(e) => setInqActive(e.target.checked)}
                  />
                  <span>مفعّل وظاهر للمواطنين في صفحة الاستعلامات</span>
                </label>

                <div className="editor-actions">
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={savingInquiry}
                  >
                    <Plus size={16} />
                    {savingInquiry ? 'جارٍ الحفظ…' : 'حفظ الاستعلام'}
                  </button>
                  {editingInquiryId && (
                    <button
                      type="button"
                      className="btn btn-light"
                      onClick={() => {
                        setEditingInquiryId(null);
                        setInqTitle('');
                        setInqDesc('');
                      }}
                    >
                      إلغاء التعديل
                    </button>
                  )}
                </div>
              </form>

              <div className="admin-list" style={{ marginTop: 16 }}>
                {inquiries.map((inq) => (
                  <div key={inq.id} className="admin-list-item">
                    <div>
                      <b>
                        {inq.title} · {!inq.active ? '(موقوف)' : '(مفعّل)'}
                      </b>
                      <small>
                        {inq.type === 'sheets_phone'
                          ? inq.spreadsheetId === PINNED_NEW_INCLUSION_SHEET_KEY ||
                            (inq.id === 'unemployed-new-inclusion' &&
                              (!inq.spreadsheetId ||
                                inq.spreadsheetId === LEGACY_TEST_SPREADSHEET_ID))
                            ? `شيت الشمول الجديد المثبّت (${PINNED_NEW_INCLUSION_ROWS.length} صف) · رقم الهاتف حصراً`
                            : `Google Sheets (${inq.sheetName || 'الورقة1'}) · رقم الهاتف حصراً`
                          : inq.type === 'firebase_phone'
                            ? 'Firebase · رقم الهاتف حصراً'
                            : 'متابعة برقم الطلب'}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="btn btn-light"
                      onClick={() => void handleToggleInquiryActive(inq)}
                    >
                      {inq.active ? 'إيقاف' : 'تفعيل'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingInquiryId(inq.id);
                        setInqTitle(inq.title);
                        setInqDesc(inq.description);
                        setInqType(inq.type);
                        setInqIcon(inq.iconName || 'Users');
                        setInqSpreadsheetId(
                          inq.id === 'unemployed-new-inclusion' &&
                            (!inq.spreadsheetId ||
                              inq.spreadsheetId === LEGACY_TEST_SPREADSHEET_ID)
                            ? PINNED_NEW_INCLUSION_SHEET_KEY
                            : inq.spreadsheetId || DEFAULT_SPREADSHEET_ID,
                        );
                        setInqSheetName(inq.sheetName || 'الورقة1');
                        setInqShortageColumn(inq.shortageColumn || 'النقوصات');
                        setInqOrder(inq.order || 1);
                        setInqActive(inq.active);
                      }}
                      aria-label="تعديل الاستعلام"
                    >
                      <Edit3 size={16} />
                    </button>
                    {confirmDeleteInqId === inq.id ? (
                      <button
                        type="button"
                        className="btn-danger-mini"
                        onClick={() => void handleDeleteInquiry(inq.id)}
                      >
                        تأكيد الحذف
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteInqId(inq.id)}
                        aria-label="حذف الاستعلام"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="editor-card" style={{ marginTop: 22 }}>
                <h3>إدارة السجلات المحفوظة في Firebase (إضافة أو تحديث مباشر)</h3>
                <p className="muted" style={{ marginBottom: 12 }}>
                  يمكنك إضافة مواطن مباشرة هنا ليظهر ضمن البطاقة الملكية عند البحث
                  برقم الهاتف، مع إمكانية كتابة النقص في حقل النقوصات أو تركه فارغاً
                  لتأكيد اكتمال المعاملة.
                </p>

                <div className="form-grid-2" style={{ marginBottom: 12 }}>
                  <label className="field-label">
                    <span>اختر الاستعلام</span>
                    <select
                      value={recordsInquiryId}
                      onChange={(e) =>
                        void handleLoadInquiryRecords(e.target.value)
                      }
                    >
                      {inquiries
                        .filter((i) => i.type !== 'request_code')
                        .map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.title}
                          </option>
                        ))}
                    </select>
                  </label>
                  <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-light"
                      onClick={() =>
                        void handleLoadInquiryRecords(recordsInquiryId)
                      }
                      disabled={loadingRecords}
                    >
                      <RefreshCw size={15} />
                      {loadingRecords ? 'جارٍ التحميل…' : 'عرض السجلات'}
                    </button>
                  </div>
                </div>

                <form onSubmit={handleSaveInquiryRecord}>
                  <div className="form-grid-2">
                    <input
                      required
                      value={newInqRecord.fullName}
                      onChange={(e) =>
                        setNewInqRecord({
                          ...newInqRecord,
                          fullName: e.target.value,
                        })
                      }
                      placeholder="اسم المواطن الكامل *"
                    />
                    <input
                      required
                      inputMode="tel"
                      value={newInqRecord.phone}
                      onChange={(e) =>
                        setNewInqRecord({
                          ...newInqRecord,
                          phone: e.target.value,
                        })
                      }
                      placeholder="رقم الهاتف *"
                    />
                    <input
                      value={newInqRecord.motherName}
                      onChange={(e) =>
                        setNewInqRecord({
                          ...newInqRecord,
                          motherName: e.target.value,
                        })
                      }
                      placeholder="اسم الأم"
                    />
                    <input
                      value={newInqRecord.address}
                      onChange={(e) =>
                        setNewInqRecord({
                          ...newInqRecord,
                          address: e.target.value,
                        })
                      }
                      placeholder="العنوان"
                    />
                  </div>
                  <input
                    value={newInqRecord.shortage}
                    onChange={(e) =>
                      setNewInqRecord({
                        ...newInqRecord,
                        shortage: e.target.value,
                      })
                    }
                    placeholder="النقوصات (اتركه فارغاً إذا كانت المعاملة كاملة)"
                    style={{ marginTop: 10 }}
                  />
                  <div className="editor-actions" style={{ marginTop: 12 }}>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={savingInqRecord}
                    >
                      <Plus size={16} />
                      {savingInqRecord ? 'جارٍ الحفظ…' : 'حفظ السجل'}
                    </button>
                  </div>
                </form>

                {inquiryRecords.length > 0 && (
                  <div className="admin-list" style={{ marginTop: 14 }}>
                    {inquiryRecords.map((rec) => (
                      <div key={rec.id} className="admin-list-item">
                        <div>
                          <b>
                            {rec.fullName} ·{' '}
                            <span dir="ltr" className="tabular-nums">
                              {rec.phone}
                            </span>
                          </b>
                          <small>
                            الأم: {rec.motherName || '—'} · العنوان:{' '}
                            {rec.address || '—'} · النقوصات:{' '}
                            {rec.shortage || 'مكتمل (لا توجد نقوصات)'}
                          </small>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteInquiryRecord(rec.id)}
                          aria-label="حذف السجل"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* -------------------- SETTINGS TAB -------------------- */}
          {tab === 'settings' && (
            <>
              <div className="admin-title">
                <h2>إعدادات البوابة والمنظومة</h2>
                <button
                  type="button"
                  className="btn btn-light"
                  onClick={() => void handleSeedDefaults()}
                  disabled={seedingDefaults}
                >
                  <Database size={15} />
                  {seedingDefaults
                    ? 'جارٍ المزامنة…'
                    : 'تهيئة المحتوى الأساسي في Firestore'}
                </button>
              </div>

              {settings && (
                <form className="editor-card" onSubmit={handleSaveSettings}>
                  <h3>إعدادات الهوية والربط</h3>
                  <div className="form-grid-2">
                    <label className="field-label">
                      <span>عنوان البوابة</span>
                      <input
                        required
                        value={settings.title}
                        onChange={(e) =>
                          setSettings({ ...settings, title: e.target.value })
                        }
                      />
                    </label>
                    <label className="field-label">
                      <span>العنوان الفرعي</span>
                      <input
                        value={settings.subtitle}
                        onChange={(e) =>
                          setSettings({ ...settings, subtitle: e.target.value })
                        }
                      />
                    </label>
                    <label className="field-label">
                      <span>شريط الموقع العلوي</span>
                      <input
                        value={settings.regionLabel}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            regionLabel: e.target.value,
                          })
                        }
                      />
                    </label>
                    <label className="field-label">
                      <span>بادئة أرقام الطلبات</span>
                      <input
                        required
                        maxLength={8}
                        value={settings.requestPrefix}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            requestPrefix: e.target.value.toUpperCase(),
                          })
                        }
                      />
                    </label>
                  </div>

                  <label className="field-label">
                    <span>وصف الواجهة الرئيسية</span>
                    <textarea
                      rows={2}
                      value={settings.heroDescription}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          heroDescription: e.target.value,
                        })
                      }
                    />
                  </label>

                  <div className="settings-divider" />

                  <h3>إعدادات استعلام Google Sheets (للقراءة فقط)</h3>
                  <p className="muted">
                    يعتمد النظام كلياً على Firebase Authentication وCloud Firestore.
                    يبقى Google Sheets مخصصاً للاستعلام عن الأرشيف السابق فقط دون
                    أي تأثير عند تعطله.
                  </p>
                  <label className="checkline">
                    <input
                      type="checkbox"
                      checked={settings.sheetsInquiryEnabled}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          sheetsInquiryEnabled: e.target.checked,
                        })
                      }
                    />
                    <span>تفعيل البحث الاحتياطي في أرشيف Google Sheets عند الاستعلام</span>
                  </label>
                  <label className="field-label">
                    <span>رابط Google Sheets Read-Only Endpoint (اختياري)</span>
                    <input
                      value={settings.sheetsEndpointUrl}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          sheetsEndpointUrl: e.target.value,
                        })
                      }
                      placeholder="https://script.google.com/macros/s/.../exec"
                    />
                  </label>

                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={savingSettings}
                  >
                    <CheckCircle2 size={16} />
                    {savingSettings ? 'جارٍ الحفظ…' : 'حفظ إعدادات البوابة'}
                  </button>
                </form>
              )}

              {admin.role === 'super_admin' && (
                <form className="editor-card" onSubmit={handleCreateAdmin}>
                  <h3>إضافة مدير جديد (بريد إلكتروني وكلمة مرور)</h3>
                  <div className="form-grid-2">
                    <input
                      required
                      value={newAdmin.fullName}
                      onChange={(e) =>
                        setNewAdmin((p) => ({ ...p, fullName: e.target.value }))
                      }
                      placeholder="اسم المدير الكامل *"
                    />
                    <input
                      required
                      type="email"
                      value={newAdmin.email}
                      onChange={(e) =>
                        setNewAdmin((p) => ({ ...p, email: e.target.value }))
                      }
                      placeholder="البريد الإلكتروني الإداري *"
                    />
                    <input
                      required
                      type="password"
                      minLength={6}
                      value={newAdmin.password}
                      onChange={(e) =>
                        setNewAdmin((p) => ({ ...p, password: e.target.value }))
                      }
                      placeholder="كلمة المرور (6 أحرف على الأقل) *"
                    />
                    <select
                      value={newAdmin.role}
                      onChange={(e) =>
                        setNewAdmin((p) => ({
                          ...p,
                          role: e.target.value as 'admin' | 'super_admin',
                        }))
                      }
                    >
                      <option value="admin">مدير</option>
                      <option value="super_admin">مشرف عام</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={creatingAdmin}
                  >
                    <Plus size={16} />
                    {creatingAdmin ? 'جارٍ الإنشاء…' : 'إضافة المدير واعتماد صلاحيته'}
                  </button>
                  {adminFormError && (
                    <div className="login-error-box" role="alert" style={{ marginTop: 6 }}>
                      <div>{adminFormError}</div>
                      {adminNeedsEmailProvider && (
                        <a
                          href={firebaseProvidersUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-gold"
                          style={{ marginTop: 10, textDecoration: 'none' }}
                        >
                          فتح صفحة تفعيل Email/Password في Firebase Console
                        </a>
                      )}
                    </div>
                  )}
                </form>
              )}

              <div className="settings-card">
                <h3>المدراء المعتمدون ({adminsList.length.toLocaleString('ar-IQ')})</h3>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>الاسم</th>
                        <th>البريد الإلكتروني</th>
                        <th>الدور</th>
                        <th>الحالة</th>
                        {admin.role === 'super_admin' && <th>إجراء</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {adminsList.map((a) => (
                        <tr key={a.uid}>
                          <td>{a.fullName}</td>
                          <td>{a.email}</td>
                          <td>{a.role === 'super_admin' ? 'مشرف عام' : 'مدير'}</td>
                          <td>
                            <span
                              className={`status ${a.active ? 'status-ok' : 'status-bad'}`}
                            >
                              {a.active ? 'فعال' : 'موقوف'}
                            </span>
                          </td>
                          {admin.role === 'super_admin' && (
                            <td>
                              {a.uid !== admin.uid ? (
                                <button
                                  type="button"
                                  className="btn btn-light"
                                  style={{ padding: '6px 10px', fontSize: 11 }}
                                  onClick={() => void handleToggleAdminActive(a)}
                                >
                                  {a.active ? 'إيقاف' : 'تفعيل'}
                                </button>
                              ) : (
                                <span className="muted">الحساب الحالي</span>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Request Detail Modal */}
      {activeRequest && (
        <div className="modal-backdrop" onClick={() => setActiveRequest(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close"
              onClick={() => setActiveRequest(null)}
            >
              <X size={18} />
            </button>
            <span className="kicker">تفاصيل الطلب</span>
            <h2 className="tabular-nums">{activeRequest.requestCode}</h2>
            <p className="muted">
              {activeRequest.serviceTitle} ·{' '}
              {new Date(activeRequest.createdAt).toLocaleString('ar-IQ')}
            </p>

            <div className="editor-card" style={{ marginTop: 14 }}>
              <p>
                <b>مقدم الطلب:</b> {activeRequest.applicantName}
              </p>
              <p>
                <b>رقم الهاتف:</b>{' '}
                <span className="tabular-nums">{activeRequest.phone}</span>
              </p>
              {Object.entries(activeRequest.fields).map(([k, v]) => (
                <p key={k}>
                  <b>{k}:</b> {v || '—'}
                </p>
              ))}
            </div>

            <div className="request-form">
              <label>
                <span>الحالة الحالية</span>
                <select
                  value={activeRequest.status}
                  onChange={(e) =>
                    void handleStatusChange(
                      activeRequest,
                      e.target.value as RequestStatus,
                    )
                  }
                >
                  {REQUEST_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span>ملاحظات الإدارة (تظهر للمواطن في ملفه)</span>
                <textarea
                  rows={3}
                  value={activeRequestNotes}
                  onChange={(e) => setActiveRequestNotes(e.target.value)}
                  placeholder="أضف ملاحظة حول حالة الطلب..."
                />
              </label>

              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleSaveRequestNotes()}
                disabled={savingReqNotes}
              >
                {savingReqNotes ? 'جارٍ الحفظ…' : 'حفظ الملاحظات'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Citizen Modal */}
      {editingCitizen && (
        <div className="modal-backdrop" onClick={() => setEditingCitizen(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close"
              onClick={() => setEditingCitizen(null)}
            >
              <X size={18} />
            </button>
            <span className="kicker">تعديل بيانات المواطن</span>
            <h2>{editingCitizen.fullName}</h2>
            <form onSubmit={handleSaveEditCitizen} className="request-form">
              <label>
                <span>الاسم الكامل *</span>
                <input
                  required
                  value={editingCitizen.fullName}
                  onChange={(e) =>
                    setEditingCitizen({
                      ...editingCitizen,
                      fullName: e.target.value,
                    })
                  }
                />
              </label>
              <label>
                <span>اسم الأم</span>
                <input
                  value={editingCitizen.motherName}
                  onChange={(e) =>
                    setEditingCitizen({
                      ...editingCitizen,
                      motherName: e.target.value,
                    })
                  }
                />
              </label>
              <label>
                <span>رقم الهاتف *</span>
                <input
                  required
                  inputMode="tel"
                  value={editingCitizen.phone}
                  onChange={(e) =>
                    setEditingCitizen({ ...editingCitizen, phone: e.target.value })
                  }
                />
              </label>
              <label>
                <span>العنوان</span>
                <input
                  value={editingCitizen.address}
                  onChange={(e) =>
                    setEditingCitizen({
                      ...editingCitizen,
                      address: e.target.value,
                    })
                  }
                />
              </label>
              <label>
                <span>المهنة</span>
                <input
                  value={editingCitizen.occupation}
                  onChange={(e) =>
                    setEditingCitizen({
                      ...editingCitizen,
                      occupation: e.target.value,
                    })
                  }
                />
              </label>
              <label>
                <span>التحصيل الدراسي</span>
                <input
                  value={editingCitizen.education}
                  onChange={(e) =>
                    setEditingCitizen({
                      ...editingCitizen,
                      education: e.target.value,
                    })
                  }
                />
              </label>
              <label>
                <span>ملاحظات</span>
                <textarea
                  rows={2}
                  value={editingCitizen.notes}
                  onChange={(e) =>
                    setEditingCitizen({ ...editingCitizen, notes: e.target.value })
                  }
                />
              </label>
              <button type="submit" className="btn btn-primary">
                حفظ التعديلات
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Reset Citizen Passcode Modal */}
      {resetTarget && (
        <div className="modal-backdrop" onClick={() => setResetTarget(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close"
              onClick={() => setResetTarget(null)}
            >
              <X size={18} />
            </button>
            <span className="kicker">أمان حسابات المواطنين</span>
            <h2>تعيين رمز دخول جديد للمواطن</h2>
            <p className="muted">
              المواطن: <b>{resetTarget.fullName}</b> (رقم الهاتف:{' '}
              <span dir="ltr" className="tabular-nums">
                {resetTarget.phone}
              </span>
              )
            </p>
            <form onSubmit={handleResetPassword} className="request-form">
              <label>
                <span>الرمز السري الجديد (6 أرقام/أحرف على الأقل)</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    required
                    type="text"
                    minLength={6}
                    value={resetNewPass}
                    onChange={(e) => setResetNewPass(e.target.value)}
                    placeholder="أدخل الرمز الجديد للمواطن"
                  />
                  <button
                    type="button"
                    className="btn btn-gold"
                    onClick={() => setResetNewPass(generateNumericPasscode())}
                  >
                    <Sparkles size={14} />
                    توليد
                  </button>
                </div>
              </label>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={resettingPass}
              >
                <KeyRound size={16} />
                {resettingPass ? 'جارٍ التحديث…' : 'حفظ الرمز الجديد للمواطن'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* View Citizen Supporters Form Modal */}
      {viewingSupportersCitizen && (
        <div
          className="modal-backdrop"
          onClick={() => setViewingSupportersCitizen(null)}
        >
          <div
            className="modal modal-wide"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="modal-close no-print"
              onClick={() => setViewingSupportersCitizen(null)}
            >
              <X size={18} />
            </button>
            <RoyalSupportersForm citizen={viewingSupportersCitizen} readOnly />
          </div>
        </div>
      )}
    </main>
  );
}
