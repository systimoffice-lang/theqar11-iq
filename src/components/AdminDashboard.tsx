import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Archive,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Bell,
  BellRing,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Copy,
  Crown,
  Database,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  FolderCheck,
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  Link2,
  LogIn,
  LogOut,
  MapPin,
  Mic,
  Music,
  Newspaper,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  ADMIN_PERMISSION_META,
  AREA_SCOPE_SUGGESTIONS,
  SUB_ADMIN_ROLE_PRESETS,
  adminHasPermission,
  adminSignInWithEmail,
  adminSignInWithGoogle,
  approveCitizenRegistrationAdmin,
  clearChantAudioAdmin,
  createAdminAccountOwner,
  createCitizenAdmin,
  deleteCitizenAdmin,
  deleteCitizenRegistrationAdmin,
  deleteInquiryAdmin,
  deleteInquiryRecordAdmin,
  deleteNewsAdmin,
  deleteSectionAdmin,
  deleteServiceAdmin,
  deleteStatWidgetAdmin,
  ensureServerVapidPublicKeyAdmin,
  getCurrentAdminHasPasswordProvider,
  isSuperAdminProfile,
  linkAllUnlinkedRequestsAdmin,
  listAdminsAdmin,
  listAllInquiriesAdmin,
  listAllNewsAdmin,
  listAllSectionsAdmin,
  listAllServicesAdmin,
  listAuditLogsAdmin,
  listCitizenRegistrationsAdmin,
  listCitizensAdmin,
  listInquiryRecordsAdmin,
  listRequestsAdmin,
  listStatWidgetsAdmin,
  loadIntegrationSettingsAdmin,
  recordAdminAuditLog,
  resetCitizenPasswordAdmin,
  sanitizeId,
  saveChantAudioFileAdmin,
  saveInquiryAdmin,
  saveInquiryRecordAdmin,
  saveNewsAdmin,
  savePortalSettingsAdmin,
  saveSectionAdmin,
  saveServiceAdmin,
  saveStatWidgetAdmin,
  seedInitialPortalDataIfEmpty,
  sendAdminPasswordReset,
  signOutPortal,
  toggleAdminStatusOwner,
  updateAdminAccessOwner,
  updateCitizenAdmin,
  updateCitizenRegistrationStatusAdmin,
  updateOwnAdminCredentials,
  updateRequestStatusAdmin,
} from '../lib/portal-firestore';
import { usePopChantPlayer } from '../lib/popAudioEngine';
import { canonicalPhone, firebaseConfig } from '../lib/firebase';
import {
  countStatWidgetRows,
  extractSpreadsheetId,
  type SheetWidgetCountResult,
} from '../lib/sheets-inquiry';
import {
  DEFAULT_INQUIRIES,
  DEFAULT_PUBLIC_SETTINGS,
  DEFAULT_SPREADSHEET_ID,
  DEFAULT_STAT_WIDGETS,
  DEFAULT_STATS_CONFIG,
  LEGACY_TEST_SPREADSHEET_ID,
} from '../data/defaultPortalData';
import {
  NEWS_IMAGE_PRESETS,
  optimizeLogoImageFile,
  resolveNewsImage,
  sanitizeChantAudioUrl,
  sanitizeLogoUrl,
} from '../data/portalAssets';
import {
  PINNED_NEW_INCLUSION_ROWS,
  PINNED_NEW_INCLUSION_SHEET_KEY,
} from '../data/pinnedNewInclusionSheet';
import {
  ALL_ADMIN_PERMISSIONS,
  REQUEST_STATUSES,
  type AdminAuditLog,
  type AdminPermission,
  type AdminProfile,
  type AdminRole,
  type AuditActionType,
  type CitizenProfile,
  type CitizenRegistrationRequest,
  type CitizenRegistrationStatus,
  type DashboardStatsConfig,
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
  type StatWidget,
  type StatWidgetAccent,
  type StatWidgetCountMode,
  type StatWidgetSourceType,
} from '../types/portal';
import { AVAILABLE_ICON_NAMES, ServiceIcon } from './IconResolver';
import { statusSlug } from './CitizenPortalView';
import { RoyalSupportersForm } from './RoyalSupportersForm';
import { AdminNotificationsTab } from './AdminNotificationsTab';

type AdminTab =
  | 'stats'
  | 'requests'
  | 'citizens'
  | 'notifications'
  | 'services'
  | 'inquiries'
  | 'news'
  | 'sections'
  | 'audit_logs'
  | 'settings';

type SettingsSubTab = 'general' | 'logo' | 'chant' | 'admin-account';

const AUDIT_ACTION_LABELS: Record<AuditActionType, { label: string; group: string }> = {
  request_status: { label: 'تغيير حالة طلب', group: 'requests' },
  request_notes: { label: 'تحديث ملاحظات طلب', group: 'requests' },
  citizen_create: { label: 'إنشاء حساب مواطن', group: 'citizens' },
  citizen_edit: { label: 'تعديل بيانات مواطن', group: 'citizens' },
  citizen_delete: { label: 'حذف ملف مواطن', group: 'citizens' },
  citizen_reset_code: { label: 'تعيين رمز دخول مواطن', group: 'citizens' },
  registration_approve: { label: 'اعتماد طلب تسجيل جديد', group: 'citizens' },
  registration_reject: { label: 'رفض طلب تسجيل', group: 'citizens' },
  registration_delete: { label: 'حذف طلب تسجيل', group: 'citizens' },
  notification_send: { label: 'إرسال إشعار رسمي', group: 'notifications' },
  notification_delete: { label: 'حذف إشعار من السجل', group: 'notifications' },
  service_save: { label: 'حفظ / تعديل خدمة', group: 'content' },
  service_delete: { label: 'حذف خدمة', group: 'content' },
  news_save: { label: 'نشر / تعديل خبر', group: 'content' },
  news_delete: { label: 'حذف خبر', group: 'content' },
  section_save: { label: 'حفظ / تعديل قسم تعريفي', group: 'content' },
  section_delete: { label: 'حذف قسم تعريفي', group: 'content' },
  inquiry_save: { label: 'حفظ إعدادات استعلام', group: 'content' },
  inquiry_delete: { label: 'حذف استعلام', group: 'content' },
  inquiry_record_save: { label: 'إضافة سجل استعلام', group: 'content' },
  inquiry_record_delete: { label: 'حذف سجل استعلام', group: 'content' },
  stat_widget_save: { label: 'حفظ مربع إحصائي', group: 'settings' },
  stat_widget_delete: { label: 'حذف مربع إحصائي', group: 'settings' },
  admin_create: { label: 'إضافة مشرف / مدير', group: 'settings' },
  admin_update: { label: 'تعديل صلاحيات مشرف', group: 'settings' },
  settings_update: { label: 'تحديث إعدادات البوابة', group: 'settings' },
};

function normalizeAreaText(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^(قضاء|ناحية|محافظة|منطقة|حي)\s+/g, '')
    .replace(/\s+/g, ' ');
}

function matchesAdminAreaScope(
  sources: Array<string | undefined | null>,
  assignedAreas?: string[],
): boolean {
  if (!assignedAreas || assignedAreas.length === 0) return true;
  const hay = sources
    .map((s) => String(s || '').trim().toLowerCase())
    .filter(Boolean)
    .join(' · ');
  if (!hay) return false;
  return assignedAreas.some((area) => {
    const rawArea = area.trim().toLowerCase();
    const normArea = normalizeAreaText(area);
    return (
      (rawArea.length >= 2 && hay.includes(rawArea)) ||
      (normArea.length >= 2 && hay.includes(normArea))
    );
  });
}

function formatAdminRoleBadge(a: Pick<AdminProfile, 'role' | 'roleLabel'>): string {
  if (a.role === 'super_admin') return 'مشرف عام';
  if (a.roleLabel && a.roleLabel.trim()) return a.roleLabel.trim();
  return a.role === 'sub_admin' ? 'مشرف فرعي' : 'مدير';
}

interface Props {
  admin: AdminProfile | null;
  onAdminSignedIn: (admin: AdminProfile) => void;
  onAdminSignedOut: () => void;
  onAdminProfileUpdated?: (admin: AdminProfile) => void;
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
  onAdminProfileUpdated,
  onPortalDataChanged,
  onNotice,
}: Props) {
  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);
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
  const [statWidgets, setStatWidgets] = useState<StatWidget[]>(DEFAULT_STAT_WIDGETS);
  const [widgetCounts, setWidgetCounts] = useState<
    Record<string, { loading: boolean; error?: string } & SheetWidgetCountResult>
  >({});
  const [settings, setSettings] = useState<PortalSettingsIntegration | null>(
    null,
  );

  // Configurable Statistics Panel state
  const [showStatsSettings, setShowStatsSettings] = useState(false);
  const [editingWidgetId, setEditingWidgetId] = useState<string | null>(null);
  const [widgetTitle, setWidgetTitle] = useState('');
  const [widgetSubtitle, setWidgetSubtitle] = useState('');
  const [widgetSourceType, setWidgetSourceType] =
    useState<StatWidgetSourceType>('google_sheet_count');
  const [widgetSpreadsheetId, setWidgetSpreadsheetId] = useState('');
  const [widgetSheetName, setWidgetSheetName] = useState('');
  const [widgetCountMode, setWidgetCountMode] =
    useState<StatWidgetCountMode>('all_rows');
  const [widgetShortageColumn, setWidgetShortageColumn] = useState('النقوصات');
  const [widgetAccent, setWidgetAccent] = useState<StatWidgetAccent>('gold');
  const [widgetOrder, setWidgetOrder] = useState(1);
  const [widgetActive, setWidgetActive] = useState(true);
  const [savingWidget, setSavingWidget] = useState(false);
  const [confirmDeleteWidgetId, setConfirmDeleteWidgetId] = useState<string | null>(
    null,
  );

  // Requests filter, smart archiving & detail modal
  const [reqSearch, setReqSearch] = useState('');
  const [reqArchiveView, setReqArchiveView] = useState<'all' | 'active' | 'archived'>('all');
  const [reqStatusFilter, setReqStatusFilter] = useState('ALL');
  const [reqServiceFilter, setReqServiceFilter] = useState('ALL');
  const [activeRequest, setActiveRequest] = useState<PortalRequest | null>(null);
  const [activeRequestNotes, setActiveRequestNotes] = useState('');
  const [notifyOnSave, setNotifyOnSave] = useState(true);
  const [savingReqNotes, setSavingReqNotes] = useState(false);
  const [linkingReqs, setLinkingReqs] = useState(false);

  // Audit logs state
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [loadingAuditLogs, setLoadingAuditLogs] = useState(false);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActorFilter, setAuditActorFilter] = useState('ALL');
  const [auditGroupFilter, setAuditGroupFilter] = useState('ALL');

  // Citizens creation, edit, delete, registration requests & password reset
  const [citizenRegistrations, setCitizenRegistrations] = useState<
    CitizenRegistrationRequest[]
  >([]);
  const [citizensSubTab, setCitizensSubTab] = useState<'accounts' | 'registrations'>(
    'accounts',
  );
  const [regSearch, setRegSearch] = useState('');
  const [regStatusFilter, setRegStatusFilter] = useState<
    'ALL' | CitizenRegistrationStatus
  >('ALL');
  const [approvingReg, setApprovingReg] =
    useState<CitizenRegistrationRequest | null>(null);
  const [approvePassword, setApprovePassword] = useState('');
  const [approveAdminNotes, setApproveAdminNotes] = useState('');
  const [approvingSubmitting, setApprovingSubmitting] = useState(false);
  const [approveError, setApproveError] = useState('');
  const [confirmDeleteRegId, setConfirmDeleteRegId] = useState<string | null>(
    null,
  );
  const [confirmDeleteCitizenUid, setConfirmDeleteCitizenUid] = useState<
    string | null
  >(null);
  const [savingEditCitizen, setSavingEditCitizen] = useState(false);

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
  const [sessionCitizenPasscodes, setSessionCitizenPasscodes] = useState<
    Record<string, string>
  >({});
  const [revealedCitizenCodeIds, setRevealedCitizenCodeIds] = useState<
    Record<string, boolean>
  >({});
  const [showApprovePassword, setShowApprovePassword] = useState(true);
  const [showResetPassword, setShowResetPassword] = useState(true);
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

  // Settings saving, Logo customization, Chant audio & Admin credentials management
  const [settingsSubTab, setSettingsSubTab] =
    useState<SettingsSubTab>('general');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [savingLogo, setSavingLogo] = useState(false);

  const [pendingChantAudio, setPendingChantAudio] = useState<{
    blob: Blob;
    mimeType: string;
    name: string;
    previewUrl: string;
  } | null>(null);
  const [savingChantSettings, setSavingChantSettings] = useState(false);
  const [isRecordingChant, setIsRecordingChant] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [mediaRecorderRef, setMediaRecorderRef] =
    useState<MediaRecorder | null>(null);

  const [ownAdminName, setOwnAdminName] = useState(admin?.fullName || '');
  const [ownCurrentPass, setOwnCurrentPass] = useState('');
  const [ownNewPass, setOwnNewPass] = useState('');
  const [ownConfirmPass, setOwnConfirmPass] = useState('');
  const [showOwnPass, setShowOwnPass] = useState(false);
  const [savingOwnAdmin, setSavingOwnAdmin] = useState(false);
  const [ownAdminError, setOwnAdminError] = useState('');
  const [ownAdminCodeReceipt, setOwnAdminCodeReceipt] = useState<{
    fullName: string;
    email: string;
    role: AdminRole;
    passcode: string;
  } | null>(null);
  const [showOwnReceiptPass, setShowOwnReceiptPass] = useState(true);

  const [savingSettings, setSavingSettings] = useState(false);
  const [seedingDefaults, setSeedingDefaults] = useState(false);

  const adminChantPreview = usePopChantPlayer({
    chantHasStoredAudio: Boolean(settings?.chantHasStoredAudio),
    chantAudioUrl: settings?.chantAudioUrl || '',
    chantAudioMime: settings?.chantAudioMime || '',
    chantAudioVersion: settings?.chantAudioVersion || 1,
    chantPopMastering:
      typeof settings?.chantPopMastering === 'boolean'
        ? settings.chantPopMastering
        : true,
    overrideSourceUrl: pendingChantAudio?.previewUrl,
  });

  useEffect(() => {
    if (!isRecordingChant) return;
    const timer = window.setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecordingChant]);

  useEffect(() => {
    return () => {
      if (pendingChantAudio?.previewUrl) {
        URL.revokeObjectURL(pendingChantAudio.previewUrl);
      }
    };
  }, [pendingChantAudio]);
  const [newAdmin, setNewAdmin] = useState<{
    fullName: string;
    email: string;
    password: string;
    role: AdminRole;
    roleLabel: string;
    permissions: AdminPermission[];
    assignedAreas: string[];
    customAreaInput: string;
  }>({
    fullName: '',
    email: '',
    password: '',
    role: 'sub_admin',
    roleLabel: 'مشرف خدمات وطلبات',
    permissions: ['stats', 'requests', 'services', 'inquiries'],
    assignedAreas: [],
    customAreaInput: '',
  });
  const [editingAdminAccess, setEditingAdminAccess] = useState<{
    target: AdminProfile;
    fullName: string;
    role: AdminRole;
    roleLabel: string;
    permissions: AdminPermission[];
    assignedAreas: string[];
    customAreaInput: string;
    active: boolean;
  } | null>(null);
  const [savingAdminAccess, setSavingAdminAccess] = useState(false);
  const [showNewAdminPass, setShowNewAdminPass] = useState(true);
  const [creatingAdmin, setCreatingAdmin] = useState(false);
  const [adminFormError, setAdminFormError] = useState('');
  const [adminNeedsEmailProvider, setAdminNeedsEmailProvider] = useState(false);
  const [createdAdminReceipt, setCreatedAdminReceipt] = useState<{
    fullName: string;
    email: string;
    role: AdminRole;
    roleLabel?: string;
    passcode: string;
  } | null>(null);
  const [showCreatedAdminReceiptPass, setShowCreatedAdminReceiptPass] =
    useState(true);
  const [sessionAdminPasscodes, setSessionAdminPasscodes] = useState<
    Record<string, string>
  >({});
  const [revealedAdminCodeIds, setRevealedAdminCodeIds] = useState<
    Record<string, boolean>
  >({});
  const [inspectingAdminCode, setInspectingAdminCode] =
    useState<AdminProfile | null>(null);
  const [quickAdminCode, setQuickAdminCode] = useState('');
  const [quickAdminCurrentPass, setQuickAdminCurrentPass] = useState('');
  const [showQuickAdminCode, setShowQuickAdminCode] = useState(true);
  const [savingQuickAdminCode, setSavingQuickAdminCode] = useState(false);
  const [quickAdminCodeError, setQuickAdminCodeError] = useState('');

  const firebaseProvidersUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

  const refreshStatWidgetCounts = async (widgets: StatWidget[]) => {
    const activeOnes = widgets.filter((w) => w.active);
    if (activeOnes.length === 0) return;

    setWidgetCounts((prev) => {
      const next = { ...prev };
      activeOnes.forEach((w) => {
        next[w.id] = {
          loading: true,
          matchedCount: prev[w.id]?.matchedCount ?? 0,
          total: prev[w.id]?.total ?? 0,
          complete: prev[w.id]?.complete ?? 0,
          shortage: prev[w.id]?.shortage ?? 0,
        };
      });
      return next;
    });

    await Promise.all(
      activeOnes.map(async (w) => {
        try {
          const res = await countStatWidgetRows(w);
          setWidgetCounts((prev) => ({
            ...prev,
            [w.id]: { loading: false, ...res },
          }));
        } catch (err) {
          const code = err instanceof Error ? err.message : '';
          const errorMsg =
            code === 'INVALID_SHEET_ID'
              ? 'معرّف Google Sheet غير صالح'
              : 'تعذر قراءة الشيت (تأكد من جعله متاحاً للقراءة)';
          setWidgetCounts((prev) => ({
            ...prev,
            [w.id]: {
              loading: false,
              matchedCount: 0,
              total: 0,
              complete: 0,
              shortage: 0,
              error: errorMsg,
            },
          }));
        }
      }),
    );
  };

  const refreshAuditLogs = async () => {
    if (!admin || (!isSuperAdminProfile(admin) && !adminHasPermission(admin, 'audit_logs'))) {
      return;
    }
    setLoadingAuditLogs(true);
    try {
      const logs = await listAuditLogsAdmin(250);
      setAuditLogs(logs);
    } catch {
      // Ignore silent failure
    } finally {
      setLoadingAuditLogs(false);
    }
  };

  const logAdminAction = async (
    actionType: AuditActionType,
    targetCollection: string,
    targetId: string,
    targetLabel: string,
    details: string,
    areaTag?: string,
  ) => {
    if (!admin) return;
    const saved = await recordAdminAuditLog({
      actor: admin,
      actionType,
      targetCollection,
      targetId,
      targetLabel,
      details,
      areaTag,
    });
    if (saved) {
      setAuditLogs((prev) => [saved, ...prev]);
    }
  };

  const loadAllAdminData = async () => {
    if (!admin) return;
    setLoadingAll(true);
    try {
      const canReadAudit =
        isSuperAdminProfile(admin) || adminHasPermission(admin, 'audit_logs');
      const [reqs, cits, regs, svcs, inqs, nws, secs, admns, stgs, wdgs, logs] =
        await Promise.all([
          listRequestsAdmin(),
          listCitizensAdmin(),
          listCitizenRegistrationsAdmin(),
          listAllServicesAdmin(),
          listAllInquiriesAdmin(),
          listAllNewsAdmin(),
          listAllSectionsAdmin(),
          listAdminsAdmin(),
          loadIntegrationSettingsAdmin(),
          listStatWidgetsAdmin(),
          canReadAudit ? listAuditLogsAdmin(250).catch(() => []) : Promise.resolve([]),
        ]);
      setRequests(reqs);
      setCitizens(cits);
      setCitizenRegistrations(regs);
      setServices(svcs);
      setInquiries(inqs.length ? inqs : DEFAULT_INQUIRIES);
      setNews(nws);
      setSections(secs);
      setAdminsList(admns);
      setSettings(stgs);
      setStatWidgets(wdgs);
      setAuditLogs(logs);
      void refreshStatWidgetCounts(wdgs);
      if (
        isSuperAdminProfile(admin) ||
        adminHasPermission(admin, 'notifications') ||
        adminHasPermission(admin, 'settings')
      ) {
        void ensureServerVapidPublicKeyAdmin().then((pubKey) => {
          if (pubKey && pubKey !== stgs?.vapidPublicKey) {
            void onPortalDataChanged();
          }
        });
      }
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
      setOwnAdminName(admin.fullName);
      if (!adminHasPermission(admin, tab as AdminPermission)) {
        const orderedTabs: AdminTab[] = [
          'stats',
          'requests',
          'citizens',
          'notifications',
          'services',
          'inquiries',
          'news',
          'sections',
          'audit_logs',
          'settings',
        ];
        const firstAllowed = orderedTabs.find((t) =>
          adminHasPermission(admin, t as AdminPermission),
        );
        if (firstAllowed) {
          setTab(firstAllowed);
        }
      }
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
    const submittedPass = loginPass;
    try {
      const profile = await adminSignInWithEmail(loginEmail, submittedPass);
      setSessionAdminPasscodes((prev) => ({
        ...prev,
        [profile.uid]: submittedPass,
      }));
      setLoginPass('');
      setShowLoginPass(false);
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
    setSessionAdminPasscodes({});
    setSessionCitizenPasscodes({});
    setRevealedAdminCodeIds({});
    setRevealedCitizenCodeIds({});
    setCreatedAdminReceipt(null);
    setOwnAdminCodeReceipt(null);
    setCreatedCitizenReceipt(null);
    setInspectingAdminCode(null);
    await signOutPortal();
    onAdminSignedOut();
  };

  const assignedAreas = useMemo(
    () => (admin?.assignedAreas && admin.assignedAreas.length > 0 ? admin.assignedAreas : []),
    [admin?.assignedAreas],
  );

  const citizenLookupByUid = useMemo(() => {
    const map = new Map<string, CitizenProfile>();
    citizens.forEach((c) => map.set(c.uid, c));
    return map;
  }, [citizens]);

  const scopedCitizens = useMemo(() => {
    if (assignedAreas.length === 0) return citizens;
    return citizens.filter((c) =>
      matchesAdminAreaScope(
        [
          c.address,
          c.notes,
          c.supportersForm?.governorate,
          c.supportersForm?.district,
          c.supportersForm?.address,
          c.supportersForm?.nearestPoint,
        ],
        assignedAreas,
      ),
    );
  }, [citizens, assignedAreas]);

  const scopedRequests = useMemo(() => {
    if (assignedAreas.length === 0) return requests;
    return requests.filter((r) => {
      const matchedCit = r.citizenUid ? citizenLookupByUid.get(r.citizenUid) : undefined;
      return matchesAdminAreaScope(
        [
          ...Object.values(r.fields || {}),
          r.adminNotes,
          matchedCit?.address,
          matchedCit?.supportersForm?.governorate,
          matchedCit?.supportersForm?.district,
          matchedCit?.supportersForm?.address,
        ],
        assignedAreas,
      );
    });
  }, [requests, assignedAreas, citizenLookupByUid]);

  const scopedRegistrations = useMemo(() => {
    if (assignedAreas.length === 0) return citizenRegistrations;
    return citizenRegistrations.filter((r) =>
      matchesAdminAreaScope([r.address, r.notes], assignedAreas),
    );
  }, [citizenRegistrations, assignedAreas]);

  // Statistics computed from real Firestore data (respecting area scope if assigned)
  const stats = useMemo(() => {
    const totalRequests = scopedRequests.length;
    const pending = scopedRequests.filter(
      (r) => r.status === 'قيد المراجعة' || r.status === 'قيد التدقيق',
    ).length;
    const approved = scopedRequests.filter(
      (r) => r.status === 'مقبول' || r.status === 'مكتمل',
    ).length;
    const rejected = scopedRequests.filter((r) => r.status === 'مرفوض').length;
    const activeCitizens = scopedCitizens.filter((c) => c.status === 'فعال').length;
    const suspendedCitizens = scopedCitizens.filter((c) => c.status === 'موقوف').length;
    const supportersForms = scopedCitizens.filter((c) => Boolean(c.supportersForm)).length;
    const activeServices = services.filter((s) => s.active).length;

    const byService = services.map((svc) => ({
      id: svc.id,
      title: svc.title,
      count: scopedRequests.filter((r) => r.serviceId === svc.id).length,
    }));

    return {
      totalRequests,
      pending,
      approved,
      rejected,
      activeCitizens,
      suspendedCitizens,
      supportersForms,
      activeServices,
      totalNews: news.length,
      totalSections: sections.length,
      byService,
    };
  }, [scopedRequests, scopedCitizens, services, news, sections]);

  const archiveCounts = useMemo(() => {
    let activeCount = 0;
    let archivedCount = 0;
    scopedRequests.forEach((r) => {
      if (r.status === 'قيد المراجعة' || r.status === 'قيد التدقيق') {
        activeCount += 1;
      } else {
        archivedCount += 1;
      }
    });
    return {
      all: scopedRequests.length,
      active: activeCount,
      archived: archivedCount,
    };
  }, [scopedRequests]);

  const filteredRequests = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    return scopedRequests.filter((r) => {
      if (
        reqArchiveView === 'active' &&
        r.status !== 'قيد المراجعة' &&
        r.status !== 'قيد التدقيق'
      ) {
        return false;
      }
      if (
        reqArchiveView === 'archived' &&
        (r.status === 'قيد المراجعة' || r.status === 'قيد التدقيق')
      ) {
        return false;
      }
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
  }, [scopedRequests, reqSearch, reqArchiveView, reqStatusFilter, reqServiceFilter]);

  const filteredCitizens = useMemo(() => {
    const q = citizenSearch.trim().toLowerCase();
    if (!q) return scopedCitizens;
    return scopedCitizens.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        c.address.toLowerCase().includes(q),
    );
  }, [scopedCitizens, citizenSearch]);

  const pendingRegistrationsCount = useMemo(
    () => scopedRegistrations.filter((r) => r.status === 'قيد المراجعة').length,
    [scopedRegistrations],
  );

  const filteredRegistrations = useMemo(() => {
    const q = regSearch.trim().toLowerCase();
    return scopedRegistrations.filter((r) => {
      if (regStatusFilter !== 'ALL' && r.status !== regStatusFilter) return false;
      if (!q) return true;
      return (
        r.fullName.toLowerCase().includes(q) ||
        r.phone.includes(q) ||
        r.regCode.toLowerCase().includes(q) ||
        r.address.toLowerCase().includes(q)
      );
    });
  }, [scopedRegistrations, regSearch, regStatusFilter]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditActorFilter !== 'ALL' && log.actorUid !== auditActorFilter) {
        return false;
      }
      if (auditGroupFilter !== 'ALL') {
        const grp = AUDIT_ACTION_LABELS[log.actionType]?.group || 'other';
        if (grp !== auditGroupFilter) return false;
      }
      if (!q) return true;
      return (
        log.actorName.toLowerCase().includes(q) ||
        log.targetLabel.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q) ||
        (log.areaTag || '').toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditSearch, auditActorFilter, auditGroupFilter]);

  // Handlers
  const handleStatusChange = async (
    req: PortalRequest,
    status: RequestStatus,
    notesOverride?: string,
  ) => {
    const prevStatus = req.status;
    const effectiveNotes =
      typeof notesOverride === 'string' ? notesOverride : req.adminNotes;
    try {
      const outcome = await updateRequestStatusAdmin({
        requestId: req.id,
        trackerId: req.trackerId,
        status,
        adminNotes: effectiveNotes,
        notifyCitizen: notifyOnSave,
        actorName: admin?.fullName || 'إدارة البوابة',
        requestMeta: {
          requestCode: req.requestCode,
          serviceTitle: req.serviceTitle,
          applicantName: req.applicantName,
          phone: req.phone,
          citizenUid: req.citizenUid,
        },
      });
      const resolvedUid = outcome.linkedCitizenUid ?? req.citizenUid;
      setRequests((prev) =>
        prev.map((item) =>
          item.id === req.id
            ? {
                ...item,
                status,
                citizenUid: resolvedUid,
                ...(typeof effectiveNotes === 'string'
                  ? { adminNotes: effectiveNotes }
                  : {}),
              }
            : item,
        ),
      );
      if (activeRequest?.id === req.id) {
        setActiveRequest({
          ...activeRequest,
          status,
          citizenUid: resolvedUid,
          ...(typeof effectiveNotes === 'string'
            ? { adminNotes: effectiveNotes }
            : {}),
        });
      }
      void logAdminAction(
        'request_status',
        'requests',
        req.id,
        `${req.applicantName} · ${req.requestCode}`,
        `تغيير حالة طلب «${req.serviceTitle}» من (${prevStatus}) إلى (${status})${
          outcome.notified ? ' + إرسال إشعار صوتي تلقائي للمواطن' : ''
        }`,
      );

      if (outcome.notified) {
        onNotice(
          outcome.pushDelivered > 0
            ? `تم تحديث الحالة إلى «${status}» وإرسال إشعار صوتي فوري للمواطن (${outcome.pushDelivered} جهاز).`
            : outcome.pushWarning
              ? `تم تحديث الحالة إلى «${status}» وإشعار حساب المواطن (تعذر دفع قفل الشاشة: ${outcome.pushWarning}).`
              : `تم تحديث الحالة إلى «${status}» وإرسال الإشعار الصوتي لملف المواطن (الهاتف غير مربوط بقفل الشاشة بعد).`,
        );
      } else {
        onNotice(
          `تم تحديث حالة الطلب إلى «${status}» (الطلب غير مرتبط بحساب مواطن مسجل لإشعاره).`,
        );
      }
    } catch {
      onNotice('تعذر تحديث حالة الطلب.');
    }
  };

  const handleSaveRequestNotes = async () => {
    if (!activeRequest || savingReqNotes) return;
    setSavingReqNotes(true);
    try {
      const outcome = await updateRequestStatusAdmin({
        requestId: activeRequest.id,
        trackerId: activeRequest.trackerId,
        status: activeRequest.status,
        adminNotes: activeRequestNotes,
        notifyCitizen: notifyOnSave,
        actorName: admin?.fullName || 'إدارة البوابة',
        requestMeta: {
          requestCode: activeRequest.requestCode,
          serviceTitle: activeRequest.serviceTitle,
          applicantName: activeRequest.applicantName,
          phone: activeRequest.phone,
          citizenUid: activeRequest.citizenUid,
        },
      });
      const resolvedUid = outcome.linkedCitizenUid ?? activeRequest.citizenUid;
      setRequests((prev) =>
        prev.map((r) =>
          r.id === activeRequest.id
            ? { ...r, adminNotes: activeRequestNotes, citizenUid: resolvedUid }
            : r,
        ),
      );
      setActiveRequest({
        ...activeRequest,
        adminNotes: activeRequestNotes,
        citizenUid: resolvedUid,
      });
      void logAdminAction(
        'request_notes',
        'requests',
        activeRequest.id,
        `${activeRequest.applicantName} · ${activeRequest.requestCode}`,
        `حفظ ملاحظات الإدارة على الطلب (${activeRequest.status}): ${activeRequestNotes.slice(0, 120) || 'تم مسح الملاحظة'}`,
      );
      onNotice(
        outcome.notified
          ? 'تم حفظ الملاحظات وإرسال تنبيه صوتي تلقائي بتفاصيلها للمواطن.'
          : 'تم حفظ الملاحظات الإدارية للطلب بنجاح.',
      );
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
      setSessionCitizenPasscodes((prev) => ({
        ...prev,
        [res.citizen.uid]: assignedPasscode,
      }));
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
      void logAdminAction(
        'citizen_create',
        'citizens',
        res.citizen.uid,
        `${res.citizen.fullName} · ${res.citizen.phone}`,
        `إنشاء حساب مواطن جديد (${res.citizen.address || 'بدون عنوان'})`,
        res.citizen.address,
      );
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
      void logAdminAction(
        'citizen_edit',
        'citizens',
        c.uid,
        `${c.fullName} · ${c.phone}`,
        `تغيير حالة حساب المواطن إلى (${nextStatus})`,
        c.address,
      );
      onNotice(`تم تحديث حالة حساب ${c.fullName} إلى (${nextStatus}).`);
    } catch {
      onNotice('تعذر تحديث حالة حساب المواطن.');
    }
  };

  const handleSaveEditCitizen = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingCitizen || savingEditCitizen) return;
    setSavingEditCitizen(true);
    try {
      await updateCitizenAdmin(editingCitizen.uid, {
        fullName: editingCitizen.fullName,
        motherName: editingCitizen.motherName,
        phone: editingCitizen.phone,
        address: editingCitizen.address,
        occupation: editingCitizen.occupation,
        education: editingCitizen.education,
        notes: editingCitizen.notes,
        status: editingCitizen.status,
      });
      setCitizens((prev) =>
        prev.map((c) => (c.uid === editingCitizen.uid ? editingCitizen : c)),
      );
      void logAdminAction(
        'citizen_edit',
        'citizens',
        editingCitizen.uid,
        `${editingCitizen.fullName} · ${editingCitizen.phone}`,
        `تحديث بيانات المواطن الأساسية (${editingCitizen.status})`,
        editingCitizen.address,
      );
      setEditingCitizen(null);
      onNotice('تم تحديث بيانات المواطن بنجاح.');
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'INVALID_PHONE') {
        onNotice('رقم الهاتف المدخل غير صالح. يرجى التأكد من الأرقام.');
      } else {
        onNotice('تعذر تحديث بيانات المواطن.');
      }
    } finally {
      setSavingEditCitizen(false);
    }
  };

  const handleDeleteCitizen = async (person: CitizenProfile) => {
    try {
      await deleteCitizenAdmin(person.uid);
      setCitizens((prev) => prev.filter((c) => c.uid !== person.uid));
      setConfirmDeleteCitizenUid(null);
      void logAdminAction(
        'citizen_delete',
        'citizens',
        person.uid,
        `${person.fullName} · ${person.phone}`,
        `حذف ملف المواطن نهائياً من السجلات`,
        person.address,
      );
      onNotice(`تم حذف ملف المواطن «${person.fullName}» من السجلات بنجاح.`);
    } catch {
      onNotice('تعذر حذف حساب المواطن.');
    }
  };

  const handleOpenApproveRegistration = (reg: CitizenRegistrationRequest) => {
    setApprovingReg(reg);
    setApprovePassword(generateNumericPasscode());
    setApproveAdminNotes(
      'تم التسجيل بنجاح. يمكنك الآن تسجيل الدخول برقم الهاتف والرمز المرسل لك.',
    );
    setApproveError('');
  };

  const handleConfirmApproveRegistration = async (e: FormEvent) => {
    e.preventDefault();
    if (!approvingReg || approvingSubmitting) return;
    setApproveError('');

    if (approvePassword.length < 6 || approvePassword.length > 64) {
      setApproveError('الرمز السري يجب أن يتكون من 6 أحرف أو أرقام على الأقل.');
      return;
    }

    setApprovingSubmitting(true);
    try {
      const res = await approveCitizenRegistrationAdmin(
        approvingReg,
        approvePassword,
        approveAdminNotes,
      );
      setCitizens((prev) => [res.citizen, ...prev]);
      setCitizenRegistrations((prev) =>
        prev.map((item) =>
          item.id === approvingReg.id
            ? {
                ...item,
                status: 'تم التسجيل',
                adminNotes: approveAdminNotes,
                citizenUid: res.citizen.uid,
              }
            : item,
        ),
      );
      setSessionCitizenPasscodes((prev) => ({
        ...prev,
        [res.citizen.uid]: approvePassword,
      }));
      setCreatedCitizenReceipt({
        fullName: res.citizen.fullName,
        phone: res.citizen.phone,
        passcode: approvePassword,
      });
      void logAdminAction(
        'registration_approve',
        'citizen_registrations',
        approvingReg.id,
        `${res.citizen.fullName} · ${approvingReg.regCode}`,
        `الموافقة على طلب التسجيل وتثبيت حالة «تم التسجيل» وإصدار الحساب`,
        approvingReg.address,
      );
      setApprovingReg(null);
      onNotice(
        `تمت الموافقة وتثبيت حالة «تم التسجيل» للمواطن ${res.citizen.fullName}. انسخ اليوزر والرمز وأرسلهما له.`,
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error || '');
      let friendly = 'تعذر إنشاء الحساب واعتماد طلب التسجيل.';
      if (msg === 'CITIZEN_PHONE_EXISTS') {
        friendly = 'رقم الهاتف هذا مسجل مسبقاً في حسابات المواطنين.';
      } else if (msg === 'INVALID_PHONE') {
        friendly = 'رقم الهاتف في طلب التسجيل غير صالح.';
      } else if (
        msg === 'EMAIL_PASSWORD_DISABLED' ||
        msg.includes('operation-not-allowed')
      ) {
        friendly =
          'يتطلب تفعيل Email/Password في Firebase Console لإنشاء حساب المواطن.';
      } else if (msg === 'ADMIN_UNAUTHORIZED') {
        friendly = 'لا تملك صلاحية إنشاء حسابات المواطنين.';
      }
      setApproveError(friendly);
      onNotice(friendly);
    } finally {
      setApprovingSubmitting(false);
    }
  };

  const handleRejectRegistration = async (reg: CitizenRegistrationRequest) => {
    try {
      const reason = 'لم تتم الموافقة على طلب التسجيل. يرجى مراجعة الإدارة.';
      await updateCitizenRegistrationStatusAdmin(reg, 'مرفوض', reason);
      setCitizenRegistrations((prev) =>
        prev.map((item) =>
          item.id === reg.id
            ? { ...item, status: 'مرفوض', adminNotes: reason }
            : item,
        ),
      );
      void logAdminAction(
        'registration_reject',
        'citizen_registrations',
        reg.id,
        `${reg.fullName} · ${reg.regCode}`,
        `رفض طلب تسجيل المواطن (${reg.phone})`,
        reg.address,
      );
      onNotice(`تم تحديث حالة طلب ${reg.fullName} إلى «مرفوض».`);
    } catch {
      onNotice('تعذر تحديث حالة طلب التسجيل.');
    }
  };

  const handleDeleteRegistration = async (reg: CitizenRegistrationRequest) => {
    try {
      await deleteCitizenRegistrationAdmin(reg);
      setCitizenRegistrations((prev) => prev.filter((r) => r.id !== reg.id));
      setConfirmDeleteRegId(null);
      void logAdminAction(
        'registration_delete',
        'citizen_registrations',
        reg.id,
        `${reg.fullName} · ${reg.regCode}`,
        `حذف طلب التسجيل من القائمة`,
        reg.address,
      );
      onNotice(`تم حذف طلب تسجيل «${reg.fullName}».`);
    } catch {
      onNotice('تعذر حذف طلب التسجيل.');
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget || resettingPass) return;
    setResettingPass(true);
    const assignedPass = resetNewPass;
    const targetPerson = resetTarget;
    try {
      const res = await resetCitizenPasswordAdmin(targetPerson.uid, assignedPass);
      const effectiveUid = res.newUid || targetPerson.uid;
      if (res.citizen) {
        setCitizens((prev) =>
          prev.map((c) => (c.uid === targetPerson.uid ? res.citizen! : c)),
        );
      }
      setSessionCitizenPasscodes((prev) => {
        const next = { ...prev };
        if (effectiveUid !== targetPerson.uid) {
          delete next[targetPerson.uid];
        }
        next[effectiveUid] = assignedPass;
        return next;
      });
      setCreatedCitizenReceipt({
        fullName: targetPerson.fullName,
        phone: targetPerson.phone,
        passcode: assignedPass,
      });
      void logAdminAction(
        'citizen_reset_code',
        'citizens',
        effectiveUid,
        `${targetPerson.fullName} · ${targetPerson.phone}`,
        `إعادة تعيين رمز دخول جديد لحساب المواطن`,
        targetPerson.address,
      );
      setResetTarget(null);
      setResetNewPass('');
      onNotice('تم تعيين رمز الدخول الجديد للمواطن بنجاح ويمكنك عرضه أو نسخه الآن.');
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'PASSWORD_TOO_SHORT') {
        onNotice('الرمز السري يجب أن يتكون من 6 أحرف أو أرقام على الأقل.');
      } else if (code === 'ADMIN_UNAUTHORIZED') {
        onNotice('لا تملك صلاحية تعديل رمز المواطن.');
      } else if (code === 'EMAIL_PASSWORD_DISABLED') {
        onNotice('يرجى تفعيل مزود Email/Password في Firebase Console.');
      } else {
        onNotice('تعذر تحديث رمز المواطن. تأكد من الاتصال وحاول مجدداً.');
      }
    } finally {
      setResettingPass(false);
    }
  };

  const autoSizeSheet = (
    rows: Array<Record<string, string | number>>,
    fallbackCols: number[] = [30, 24],
  ) => {
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!views'] = [{ rightToLeft: true }];
    if (rows.length > 0) {
      const headers = Object.keys(rows[0]);
      ws['!cols'] = headers.map((header) => {
        const maxLen = Math.max(
          header.length,
          ...rows.map((r) => String(r[header] ?? '').length),
        );
        return { wch: Math.min(Math.max(maxLen + 4, 14), 46) };
      });
    } else {
      ws['!cols'] = fallbackCols.map((wch) => ({ wch }));
    }
    return ws;
  };

  const resolveCitizenIdentifierForRequest = (req: PortalRequest): string => {
    if (req.citizenUid) {
      const byUid = citizens.find((c) => c.uid === req.citizenUid);
      if (byUid) return byUid.fullName;
    }
    const reqCanon = canonicalPhone(req.phone);
    if (reqCanon) {
      const byPhone = citizens.find(
        (c) => canonicalPhone(c.phone) === reqCanon,
      );
      if (byPhone) return `${byPhone.fullName} (مواطن مسجل)`;
    }
    return req.applicantName || 'زائر البوابة';
  };

  const handleExportComprehensiveExcel = () => {
    if (citizens.length === 0 && requests.length === 0) {
      onNotice('لا توجد بيانات مسجلة أو طلبات لتصديرها حتى الآن.');
      return;
    }

    const unifiedRows: Array<Record<string, string | number>> = [];

    citizens.forEach((c) => {
      const sf = c.supportersForm;
      unifiedRows.push({
        ت: unifiedRows.length + 1,
        'المُعرّف (اسم المواطن)': c.fullName || '',
        'صفة السجل': sf ? 'حساب مواطن + استمارة المحبين' : 'حساب مواطن',
        'رقم الهاتف': c.phone || '',
        'اسم الأم': sf?.motherName || c.motherName || '',
        'المحافظة / السكن': sf
          ? [sf.governorate, sf.district, sf.address].filter(Boolean).join(' - ')
          : c.address || '',
        'الخدمة / الاستمارة': sf
          ? 'استمارة المحبين الملكية'
          : 'حساب مواطن إلكتروني',
        'التفاصيل والحقول': sf
          ? `المؤيدون: ${sf.familySupportersCount || '—'} · بطاقة الناخب: ${sf.voterCardStatus} · مركز الاقتراع: ${sf.voterCenterName || '—'} · أقرب نقطة: ${sf.nearestPoint || '—'}`
          : `المهنة: ${c.occupation || '—'} · التحصيل: ${c.education || '—'}`,
        الحالة: c.status || 'فعال',
        'ملاحظات الإدارة / المواطن': sf?.notes || c.notes || '',
        'تاريخ التسجيل': sf?.submittedAt
          ? new Date(sf.submittedAt).toLocaleString('ar-IQ')
          : c.createdAt
            ? new Date(c.createdAt).toLocaleString('ar-IQ')
            : '',
      });
    });

    requests.forEach((r) => {
      const fieldsSummary = Object.entries(r.fields || {})
        .map(([k, v]) => `${k}: ${v}`)
        .join(' | ');
      unifiedRows.push({
        ت: unifiedRows.length + 1,
        'المُعرّف (اسم المواطن)': resolveCitizenIdentifierForRequest(r),
        'صفة السجل': 'طلب خدمة إلكترونية',
        'رقم الهاتف': r.phone || '',
        'اسم الأم': r.fields?.['اسم الأم'] || r.fields?.mother_name || '',
        'المحافظة / السكن':
          r.fields?.['عنوان السكن'] || r.fields?.address || '',
        'الخدمة / الاستمارة': `${r.serviceTitle} (${r.requestCode})`,
        'التفاصيل والحقول': fieldsSummary || '—',
        الحالة: r.status || 'قيد المراجعة',
        'ملاحظات الإدارة / المواطن': r.adminNotes || '',
        'تاريخ التسجيل': r.createdAt
          ? new Date(r.createdAt).toLocaleString('ar-IQ')
          : '',
      });
    });

    const citizensRows = citizens.map((c, index) => {
      const sf = c.supportersForm;
      return {
        ت: index + 1,
        'المُعرّف (اسم المواطن)': c.fullName || '',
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

    const requestRows = requests.map((r, index) => ({
      ت: index + 1,
      'المُعرّف (اسم المواطن)': resolveCitizenIdentifierForRequest(r),
      'رقم الطلب': r.requestCode,
      الخدمة: r.serviceTitle,
      'اسم مقدم الطلب': r.applicantName,
      'رقم الهاتف': r.phone,
      الحالة: r.status,
      'حقول الطلب': Object.entries(r.fields || {})
        .map(([k, v]) => `${k}: ${v}`)
        .join(' | '),
      'ملاحظات الإدارة': r.adminNotes || '',
      'تاريخ التقديم': r.createdAt
        ? new Date(r.createdAt).toLocaleString('ar-IQ')
        : '',
    }));

    const statsSummaryRows: Array<Record<string, string | number>> = [
      { البيان: 'إجمالي حسابات المواطنين', القيمة: citizens.length, المصدر: 'Firebase Firestore' },
      { البيان: 'الحسابات الفعالة', القيمة: stats.activeCitizens, المصدر: 'Firebase Firestore' },
      { البيان: 'استمارات المحبين المكتملة', القيمة: stats.supportersForms, المصدر: 'Firebase Firestore' },
      { البيان: 'إجمالي طلبات الخدمات', القيمة: stats.totalRequests, المصدر: 'Firebase Firestore' },
      { البيان: 'طلبات قيد المراجعة والتدقيق', القيمة: stats.pending, المصدر: 'Firebase Firestore' },
      { البيان: 'طلبات مقبولة ومكتملة', القيمة: stats.approved, المصدر: 'Firebase Firestore' },
      ...statWidgets
        .filter((w) => w.active)
        .map((w) => ({
          البيان: w.title,
          القيمة: widgetCounts[w.id]?.matchedCount ?? 0,
          المصدر:
            w.sourceType === 'pinned_sheet_count'
              ? 'الشيت المثبّت'
              : `Google Sheet (${w.sheetName || 'الافتراضية'})`,
        })),
      { البيان: 'تاريخ التصدير', القيمة: new Date().toLocaleString('ar-IQ'), المصدر: 'النظام' },
    ];

    const workbook = XLSX.utils.book_new();
    workbook.Workbook = { Views: [{ RTL: true }] };
    XLSX.utils.book_append_sheet(
      workbook,
      autoSizeSheet(unifiedRows),
      'السجل الشامل للمسجلين',
    );
    if (citizensRows.length > 0) {
      XLSX.utils.book_append_sheet(
        workbook,
        autoSizeSheet(citizensRows),
        'المحبين والمواطنين',
      );
    }
    if (requestRows.length > 0) {
      XLSX.utils.book_append_sheet(
        workbook,
        autoSizeSheet(requestRows),
        'طلبات الخدمات',
      );
    }
    XLSX.utils.book_append_sheet(
      workbook,
      autoSizeSheet(statsSummaryRows),
      'الإحصائيات وشيتات كوكل',
    );

    const dateTag = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(
      workbook,
      `السجل-الشامل-للمسجلين-والمحبين-${dateTag}.xlsx`,
    );
    onNotice(
      `تم تحميل ملف الإكسل الشامل (${unifiedRows.length.toLocaleString('ar-IQ')} سجل) مع عمود المُعرّف لكل مواطن.`,
    );
  };

  const handleExportSingleCitizenExcel = (person: CitizenProfile) => {
    const sf = person.supportersForm;
    const personCanon = canonicalPhone(person.phone);
    const matchingRequests = requests.filter(
      (r) =>
        r.citizenUid === person.uid ||
        (personCanon.length >= 7 && canonicalPhone(r.phone) === personCanon),
    );

    const profileSheetRows: Array<Record<string, string | number>> = [
      { البند: 'المُعرّف (اسم المواطن)', القيمة: person.fullName || '' },
      { البند: 'رقم الهاتف', القيمة: person.phone || '' },
      { البند: 'حالة الحساب', القيمة: person.status || 'فعال' },
      { البند: 'اسم الأم', القيمة: person.motherName || sf?.motherName || '—' },
      { البند: 'العنوان (الملف)', القيمة: person.address || '—' },
      { البند: 'المهنة (الملف)', القيمة: person.occupation || '—' },
      { البند: 'التحصيل الدراسي', القيمة: person.education || '—' },
      { البند: 'ملاحظات الإدارة', القيمة: person.notes || '—' },
      { البند: 'تاريخ إنشاء الحساب', القيمة: person.createdAt ? new Date(person.createdAt).toLocaleString('ar-IQ') : '—' },
      { البند: 'حالة استمارة المحبين', القيمة: sf ? 'مكتملة ومعتمدة' : 'غير مملوءة بعد' },
      ...(sf
        ? [
            { البند: 'الاسم الرباعي (الاستمارة)', القيمة: sf.fullName || '' },
            { البند: 'اسم الأم (الاستمارة)', القيمة: sf.motherName || '—' },
            { البند: 'سنة التولد', القيمة: sf.birthYear || '—' },
            { البند: 'رقم الهاتف البديل', القيمة: sf.altPhone || '—' },
            { البند: 'المحافظة', القيمة: sf.governorate || '—' },
            { البند: 'القضاء والناحية', القيمة: sf.district || '—' },
            { البند: 'عنوان السكن التفصيلي', القيمة: sf.address || '—' },
            { البند: 'أقرب نقطة دالة', القيمة: sf.nearestPoint || '—' },
            { البند: 'المهنة (الاستمارة)', القيمة: sf.occupation || '—' },
            { البند: 'التحصيل الدراسي (الاستمارة)', القيمة: sf.education || '—' },
            { البند: 'حالة بطاقة الناخب', القيمة: sf.voterCardStatus || '—' },
            { البند: 'اسم مركز الاقتراع', القيمة: sf.voterCenterName || '—' },
            { البند: 'عدد أفراد العائلة المؤيدين', القيمة: sf.familySupportersCount || '—' },
            { البند: 'ملاحظات المواطن', القيمة: sf.notes || '—' },
            {
              البند: 'تاريخ اعتماد استمارة المحبين',
              القيمة: sf.submittedAt
                ? new Date(sf.submittedAt).toLocaleString('ar-IQ')
                : '—',
            },
          ]
        : []),
    ];

    const citizenReqRows = matchingRequests.map((r, idx) => ({
      ت: idx + 1,
      'المُعرّف (اسم المواطن)': person.fullName,
      'رقم الطلب': r.requestCode,
      الخدمة: r.serviceTitle,
      الحالة: r.status,
      'الحقول المعبأة': Object.entries(r.fields || {})
        .map(([k, v]) => `${k}: ${v}`)
        .join(' | '),
      'ملاحظات الإدارة': r.adminNotes || '',
      'تاريخ التقديم': r.createdAt
        ? new Date(r.createdAt).toLocaleString('ar-IQ')
        : '',
    }));

    const workbook = XLSX.utils.book_new();
    workbook.Workbook = { Views: [{ RTL: true }] };
    XLSX.utils.book_append_sheet(
      workbook,
      autoSizeSheet(profileSheetRows),
      'ملف المواطن والمحبين',
    );
    XLSX.utils.book_append_sheet(
      workbook,
      autoSizeSheet(
        citizenReqRows.length > 0
          ? citizenReqRows
          : [{ ملاحظة: 'لا توجد طلبات خدمات مرتبطة بهذا المواطن حتى الآن' }],
      ),
      'طلبات المواطن',
    );

    const dateTag = new Date().toISOString().slice(0, 10);
    const safeName = (person.fullName || person.phone || 'مواطن')
      .replace(/[\\/:*?"<>|]/g, '-')
      .trim();
    XLSX.writeFile(workbook, `ملف-المواطن-${safeName}-${dateTag}.xlsx`);
    onNotice(`تم تحميل ملف الإكسل الخاص بالمواطن (${person.fullName}).`);
  };

  const handleExportCitizensExcel = () => {
    handleExportComprehensiveExcel();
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
      void logAdminAction(
        'service_save',
        'services',
        id,
        svcTitle,
        isNew ? `إنشاء خدمة إلكترونية جديدة (${validFields.length} حقل)` : `تحديث حقول وإعدادات الخدمة`,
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
    const targetSvc = services.find((s) => s.id === id);
    try {
      await deleteServiceAdmin(id);
      setConfirmDeleteSvcId(null);
      void logAdminAction(
        'service_delete',
        'services',
        id,
        targetSvc?.title || id,
        `حذف الخدمة من البوابة`,
      );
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
          image: resolveNewsImage(newsImage, news.length),
          ticker: newsTicker,
          published: newsPublished,
        },
        isNew,
      );
      void logAdminAction(
        'news_save',
        'news',
        id,
        newsTitle,
        isNew ? 'نشر خبر وتعميم إعلامي جديد' : 'تحديث محتوى الخبر',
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
    const item = news.find((n) => n.id === id);
    try {
      await deleteNewsAdmin(id);
      setConfirmDeleteNewsId(null);
      void logAdminAction(
        'news_delete',
        'news',
        id,
        item?.title || id,
        'حذف خبر من البوابة',
      );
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
      void logAdminAction(
        'section_save',
        'sections',
        id,
        secTitle,
        isNew ? 'إضافة قسم تعريفي جديد' : 'تحديث القسم التعريفي',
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
    const sec = sections.find((s) => s.id === id);
    try {
      await deleteSectionAdmin(id);
      setConfirmDeleteSecId(null);
      void logAdminAction(
        'section_delete',
        'sections',
        id,
        sec?.title || id,
        'حذف قسم تعريفي',
      );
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
      void logAdminAction(
        'inquiry_save',
        'inquiries',
        targetId,
        inqTitle,
        isNew ? 'إضافة قناة استعلام جديدة' : 'تعديل إعدادات قناة الاستعلام',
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
      void logAdminAction(
        'inquiry_save',
        'inquiries',
        inq.id,
        inq.title,
        !inq.active ? 'تفعيل قناة الاستعلام للمواطنين' : 'إيقاف قناة الاستعلام مؤقتاً',
      );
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
    const inq = inquiries.find((x) => x.id === id);
    try {
      await deleteInquiryAdmin(id);
      setConfirmDeleteInqId(null);
      void logAdminAction(
        'inquiry_delete',
        'inquiries',
        id,
        inq?.title || id,
        'حذف قناة استعلام',
      );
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
      void logAdminAction(
        'inquiry_save',
        'inquiry_records',
        recordsInquiryId,
        `${newInqRecord.fullName} · ${newInqRecord.phone}`,
        'إضافة أو تحديث سجل مواطن ضمن الاستعلام المباشر',
        newInqRecord.address,
      );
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
    const rec = inquiryRecords.find((r) => r.id === id);
    try {
      await deleteInquiryRecordAdmin(id);
      setInquiryRecords((prev) => prev.filter((r) => r.id !== id));
      void logAdminAction(
        'inquiry_delete',
        'inquiry_records',
        id,
        rec ? `${rec.fullName} · ${rec.phone}` : id,
        'حذف سجل مواطن من الاستعلام',
        rec?.address,
      );
      onNotice('تم حذف السجل.');
    } catch {
      onNotice('تعذر حذف السجل.');
    }
  };

  // Settings & Stat Widgets handlers
  const handleSaveSettings = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!settings || savingSettings) return;
    setSavingSettings(true);
    try {
      await savePortalSettingsAdmin(settings);
      void logAdminAction(
        'settings_update',
        'portal_settings',
        'public',
        settings.title,
        'حفظ وتحديث إعدادات البوابة العامة والهوية',
      );
      await onPortalDataChanged();
      onNotice('تم حفظ الإعدادات وتحديث الواجهة بنجاح.');
    } catch {
      onNotice('تعذر حفظ الإعدادات.');
    } finally {
      setSavingSettings(false);
    }
  };

  const resetStatWidgetForm = () => {
    setEditingWidgetId(null);
    setWidgetTitle('');
    setWidgetSubtitle('');
    setWidgetSourceType('google_sheet_count');
    setWidgetSpreadsheetId('');
    setWidgetSheetName('');
    setWidgetCountMode('all_rows');
    setWidgetShortageColumn('النقوصات');
    setWidgetAccent('gold');
    setWidgetOrder(statWidgets.length + 1);
    setWidgetActive(true);
  };

  const handleSaveStatWidget = async (e: FormEvent) => {
    e.preventDefault();
    if (!widgetTitle.trim() || savingWidget) return;
    if (
      widgetSourceType === 'google_sheet_count' &&
      !extractSpreadsheetId(widgetSpreadsheetId)
    ) {
      onNotice('يرجى لصق رابط أو معرّف Google Sheet الصحيح.');
      return;
    }

    setSavingWidget(true);
    try {
      const isNew = !editingWidgetId;
      const id =
        editingWidgetId ||
        sanitizeId(`stat-${Date.now().toString(36)}`, 'stat');

      await saveStatWidgetAdmin(
        {
          id,
          title: widgetTitle,
          subtitle: widgetSubtitle,
          sourceType: widgetSourceType,
          spreadsheetId:
            widgetSourceType === 'pinned_sheet_count'
              ? PINNED_NEW_INCLUSION_SHEET_KEY
              : extractSpreadsheetId(widgetSpreadsheetId),
          sheetName: widgetSheetName,
          countMode: widgetCountMode,
          shortageColumn: widgetShortageColumn || 'النقوصات',
          accent: widgetAccent,
          active: widgetActive,
          order: widgetOrder,
        },
        isNew,
      );
      void logAdminAction(
        'stat_widget_save',
        'stat_widgets',
        id,
        widgetTitle,
        isNew ? 'إضافة مربع إحصائي جديد' : 'تحديث المربع الإحصائي',
      );
      resetStatWidgetForm();
      await loadAllAdminData();
      onNotice(
        isNew
          ? 'تمت إضافة المربع الإحصائي المرتبط بالشيت بنجاح.'
          : 'تم تحديث إعدادات المربع الإحصائي.',
      );
    } catch {
      onNotice('تعذر حفظ المربع الإحصائي.');
    } finally {
      setSavingWidget(false);
    }
  };

  const handleDeleteStatWidget = async (id: string) => {
    const w = statWidgets.find((x) => x.id === id);
    try {
      await deleteStatWidgetAdmin(id);
      setConfirmDeleteWidgetId(null);
      void logAdminAction(
        'stat_widget_delete',
        'stat_widgets',
        id,
        w?.title || id,
        'حذف مربع إحصائي',
      );
      await loadAllAdminData();
      onNotice('تم حذف المربع الإحصائي.');
    } catch {
      onNotice('تعذر حذف المربع الإحصائي.');
    }
  };

  const toggleStatsFlag = (key: keyof DashboardStatsConfig) => {
    if (!settings) return;
    setSettings({
      ...settings,
      statsConfig: {
        ...DEFAULT_STATS_CONFIG,
        ...settings.statsConfig,
        [key]: !(settings.statsConfig?.[key] ?? true),
      },
    });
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
    const assignedPass = newAdmin.password;
    try {
      const created = await createAdminAccountOwner({
        fullName: newAdmin.fullName,
        email: newAdmin.email,
        password: assignedPass,
        role: newAdmin.role,
        roleLabel: newAdmin.roleLabel,
        permissions:
          newAdmin.role === 'super_admin'
            ? [...ALL_ADMIN_PERMISSIONS]
            : newAdmin.permissions,
        assignedAreas: newAdmin.assignedAreas,
      });
      setAdminsList((prev) => [...prev, created]);
      setSessionAdminPasscodes((prev) => ({
        ...prev,
        [created.uid]: assignedPass,
      }));
      setCreatedAdminReceipt({
        fullName: created.fullName,
        email: created.email,
        role: created.role,
        roleLabel: created.roleLabel,
        passcode: assignedPass,
      });
      setShowCreatedAdminReceiptPass(true);
      void logAdminAction(
        'admin_create',
        'admins',
        created.uid,
        `${created.fullName} · ${created.email}`,
        `إنشاء حساب ${formatAdminRoleBadge(created)} (${
          created.assignedAreas?.length
            ? `المناطق: ${created.assignedAreas.join('، ')}`
            : 'كل المناطق'
        })`,
      );
      setNewAdmin({
        fullName: '',
        email: '',
        password: '',
        role: 'sub_admin',
        roleLabel: 'مشرف خدمات وطلبات',
        permissions: ['stats', 'requests', 'services', 'inquiries'],
        assignedAreas: [],
        customAreaInput: '',
      });
      onNotice(
        `تم إنشاء حساب ${formatAdminRoleBadge(created)} (${created.email}) بصلاحياته المحددة بنجاح.`,
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error || '');
      let friendly = 'تعذر إضافة المشرف. تأكد من صلاحيات المشرف العام.';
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
          'يرجى تفعيل مزود «Email/Password» في Firebase Console لإضافة مشرفين بالبريد وكلمة المرور.';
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
      void logAdminAction(
        'admin_update',
        'admins',
        target.uid,
        `${target.fullName} · ${target.email}`,
        !target.active ? 'تفعيل حساب المشرف' : 'إيقاف صلاحيات المشرف مؤقتاً',
      );
      onNotice(
        !target.active
          ? `تم تفعيل صلاحيات ${target.fullName}.`
          : `تم إيقاف صلاحيات ${target.fullName}.`,
      );
    } catch {
      onNotice('تعذر تحديث حالة المشرف (يتطلب صلاحيات المشرف العام).');
    }
  };

  const handleSaveEditAdminAccess = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingAdminAccess || savingAdminAccess) return;
    setSavingAdminAccess(true);
    try {
      const updated = await updateAdminAccessOwner(editingAdminAccess.target, {
        fullName: editingAdminAccess.fullName,
        role: editingAdminAccess.role,
        roleLabel: editingAdminAccess.roleLabel,
        permissions:
          editingAdminAccess.role === 'super_admin'
            ? [...ALL_ADMIN_PERMISSIONS]
            : editingAdminAccess.permissions,
        assignedAreas: editingAdminAccess.assignedAreas,
        active: editingAdminAccess.active,
      });
      setAdminsList((prev) =>
        prev.map((a) => (a.uid === updated.uid ? updated : a)),
      );
      void logAdminAction(
        'admin_update',
        'admins',
        updated.uid,
        `${updated.fullName} · ${updated.email}`,
        `تعديل الدور إلى «${formatAdminRoleBadge(updated)}» (${
          updated.assignedAreas?.length
            ? `المناطق: ${updated.assignedAreas.join('، ')}`
            : 'كل المناطق'
        })`,
      );
      setEditingAdminAccess(null);
      onNotice(`تم تحديث صلاحيات ونطاق المشرف «${updated.fullName}» بنجاح.`);
    } catch {
      onNotice('تعذر حفظ تعديلات الصلاحيات. تأكد من صلاحيات المشرف العام.');
    } finally {
      setSavingAdminAccess(false);
    }
  };

  const handleUploadLogoFile = async (file: File | null | undefined) => {
    if (!file || !settings) return;
    setUploadingLogo(true);
    try {
      const optimized = await optimizeLogoImageFile(file);
      setSettings({ ...settings, logoUrl: optimized });
      onNotice('تم تحميل ومعالجة صورة الشعار. اضغط «حفظ صورة الموقع» لتطبيقها.');
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'INVALID_IMAGE_FILE') {
        onNotice('يرجى اختيار ملف صورة صالح (PNG, JPG, WEBP).');
      } else if (code === 'IMAGE_TOO_LARGE') {
        onNotice('حجم الصورة كبير جداً. يرجى اختيار صورة أصغر أو استخدام رابط مباشر.');
      } else {
        onNotice('تعذر قراءة ملف الصورة. جرّب صورة أخرى.');
      }
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSaveLogoSettings = async (logoOverride?: string) => {
    if (!settings || savingLogo) return;
    setSavingLogo(true);
    try {
      const nextLogo =
        typeof logoOverride === 'string'
          ? sanitizeLogoUrl(logoOverride)
          : sanitizeLogoUrl(settings.logoUrl);
      const nextSettings: PortalSettingsIntegration = {
        ...settings,
        logoUrl: nextLogo,
      };
      await savePortalSettingsAdmin(nextSettings);
      setSettings(nextSettings);
      void logAdminAction(
        'settings_update',
        'portal_settings',
        'logo',
        settings.title,
        nextLogo ? 'تحديث شعار البوابة الرسمي' : 'استعادة الشعار الافتراضي للبوابة',
      );
      await onPortalDataChanged();
      onNotice(
        nextLogo
          ? 'تم حفظ وتفعيل صورة الموقع (اللوغو) في البوابة بنجاح.'
          : 'تمت استعادة الشعار الافتراضي للبوابة بنجاح.',
      );
    } catch {
      onNotice('تعذر حفظ صورة الموقع. تأكد من صحة رابط أو حجم الصورة.');
    } finally {
      setSavingLogo(false);
    }
  };

  const handleSelectChantAudioFile = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('audio/')) {
      onNotice('يرجى اختيار ملف صوتي صالح (MP3, WAV, M4A, OGG, WEBM).');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      onNotice('حجم الملف الصوتي يجب أن لا يتجاوز 8 ميغابايت.');
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    setPendingChantAudio((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return {
        blob: file,
        mimeType: file.type || 'audio/mpeg',
        name: file.name,
        previewUrl,
      };
    });
    if (settings) {
      setSettings({ ...settings, chantAudioUrl: '' });
    }
    onNotice(`تم تجهيز المقطع الصوتي (${file.name}). يمكنك معاينته أو حفظه لتفعيله للزوار.`);
  };

  const handleToggleMicRecording = async () => {
    if (isRecordingChant && mediaRecorderRef) {
      mediaRecorderRef.stop();
      setIsRecordingChant(false);
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onNotice('المتصفح الحالي لا يدعم التسجيل المباشر من المايكروفون.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size > 8 * 1024 * 1024) {
          onNotice('مدة التسجيل كبيرة جداً (تجاوزت 8 ميغابايت). يرجى تسجيل مقطع أقصر.');
          return;
        }
        const previewUrl = URL.createObjectURL(blob);
        setPendingChantAudio((prev) => {
          if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
          return {
            blob,
            mimeType,
            name: 'تسجيل صوتي مباشر للشعار',
            previewUrl,
          };
        });
        if (settings) {
          setSettings({ ...settings, chantAudioUrl: '' });
        }
        onNotice('تم إيقاف التسجيل وتجهيز صوت الشعار للمعاينة والحفظ.');
      };

      setRecordingSeconds(0);
      setMediaRecorderRef(recorder);
      recorder.start();
      setIsRecordingChant(true);
    } catch {
      onNotice('يرجى السماح بالوصول للمايكروفون لتسجيل صوت الشعار.');
    }
  };

  const handleSaveChantSettings = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!settings || savingChantSettings) return;
    setSavingChantSettings(true);
    try {
      let nextSettings: PortalSettingsIntegration = {
        ...settings,
        chantButtonLabel:
          settings.chantButtonLabel.trim() ||
          DEFAULT_PUBLIC_SETTINGS.chantButtonLabel,
        chantTitle:
          settings.chantTitle.trim() || DEFAULT_PUBLIC_SETTINGS.chantTitle,
        chantSubtitle:
          settings.chantSubtitle.trim() || DEFAULT_PUBLIC_SETTINGS.chantSubtitle,
        chantAudioUrl: sanitizeChantAudioUrl(settings.chantAudioUrl),
      };

      if (pendingChantAudio) {
        const uploaded = await saveChantAudioFileAdmin(
          pendingChantAudio.blob,
          pendingChantAudio.mimeType,
          nextSettings.chantAudioVersion || 1,
        );
        nextSettings = {
          ...nextSettings,
          chantHasStoredAudio: true,
          chantAudioMime: uploaded.mimeType,
          chantChunkCount: uploaded.chunkCount,
          chantAudioVersion: uploaded.version,
          chantAudioUrl: '',
        };
      } else if (nextSettings.chantAudioUrl && nextSettings.chantHasStoredAudio) {
        await clearChantAudioAdmin();
        nextSettings = {
          ...nextSettings,
          chantHasStoredAudio: false,
          chantAudioMime: '',
          chantChunkCount: 0,
          chantAudioVersion: (nextSettings.chantAudioVersion || 1) + 1,
        };
      }

      await savePortalSettingsAdmin(nextSettings);
      setSettings(nextSettings);
      void logAdminAction(
        'settings_update',
        'portal_settings',
        'chant',
        nextSettings.chantTitle || 'الشعار الصوتي',
        'حفظ وتحديث إعدادات ومقطع الشعار الصوتي الرسمي',
      );
      if (pendingChantAudio?.previewUrl) {
        URL.revokeObjectURL(pendingChantAudio.previewUrl);
      }
      setPendingChantAudio(null);
      adminChantPreview.stop();
      await onPortalDataChanged();
      onNotice('تم حفظ وتفعيل خاصية عرض الشعار والصوت للزوار بنجاح.');
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'AUDIO_TOO_LARGE') {
        onNotice('حجم المقطع الصوتي يتجاوز الحد المسموح (8 ميغابايت).');
      } else {
        onNotice('تعذر حفظ المقطع الصوتي أو إعدادات الشعار. يرجى المحاولة مرة أخرى.');
      }
    } finally {
      setSavingChantSettings(false);
    }
  };

  const handleClearChantAudio = async () => {
    if (!settings || savingChantSettings) return;
    setSavingChantSettings(true);
    try {
      adminChantPreview.stop();
      if (pendingChantAudio?.previewUrl) {
        URL.revokeObjectURL(pendingChantAudio.previewUrl);
      }
      setPendingChantAudio(null);
      if (settings.chantHasStoredAudio) {
        await clearChantAudioAdmin();
      }
      const nextSettings: PortalSettingsIntegration = {
        ...settings,
        chantAudioUrl: '',
        chantHasStoredAudio: false,
        chantAudioMime: '',
        chantChunkCount: 0,
        chantAudioVersion: (settings.chantAudioVersion || 1) + 1,
      };
      await savePortalSettingsAdmin(nextSettings);
      setSettings(nextSettings);
      void logAdminAction(
        'settings_update',
        'portal_settings',
        'chant',
        'الشعار الصوتي',
        'حذف المقطع الصوتي المخصص واستعادة الإيقاع الرسمي',
      );
      await onPortalDataChanged();
      onNotice('تم حذف المقطع المخصص واستعادة الإيقاع الرسمي الجاهز (Pop).');
    } catch {
      onNotice('تعذر حذف المقطع الصوتي حالياً.');
    } finally {
      setSavingChantSettings(false);
    }
  };

  const handleUpdateOwnAdminCredentials = async (e: FormEvent) => {
    e.preventDefault();
    if (!admin || savingOwnAdmin) return;
    setOwnAdminError('');

    const cleanName = ownAdminName.trim();
    if (cleanName.length < 2) {
      setOwnAdminError('يرجى إدخال اسم المدير الكامل (حرفان على الأقل).');
      return;
    }
    if (ownNewPass && ownNewPass.length < 6) {
      setOwnAdminError('رمز الدخول الجديد يجب أن يتكون من 6 أحرف أو أرقام على الأقل.');
      return;
    }
    if (ownNewPass && ownNewPass !== ownConfirmPass) {
      setOwnAdminError('رمز الدخول الجديد وتأكيده غير متطابقين.');
      return;
    }

    setSavingOwnAdmin(true);
    const submittedNewPass = ownNewPass;
    try {
      const result = await updateOwnAdminCredentials({
        fullName: cleanName,
        currentPassword: ownCurrentPass,
        newPassword: submittedNewPass,
      });
      const updatedAdmin: AdminProfile = {
        ...admin,
        fullName: result.fullName,
      };
      onAdminProfileUpdated?.(updatedAdmin);
      setAdminsList((prev) =>
        prev.map((a) =>
          a.uid === admin.uid ? { ...a, fullName: result.fullName } : a,
        ),
      );
      if (submittedNewPass && (result.passwordLinked || result.passwordUpdated)) {
        setSessionAdminPasscodes((prev) => ({
          ...prev,
          [admin.uid]: submittedNewPass,
        }));
        setOwnAdminCodeReceipt({
          fullName: result.fullName,
          email: admin.email,
          role: admin.role,
          passcode: submittedNewPass,
        });
        setShowOwnReceiptPass(true);
      }
      setOwnCurrentPass('');
      setOwnNewPass('');
      setOwnConfirmPass('');

      if (result.passwordLinked) {
        onNotice(
          'تم تحديث اسم المدير وتعيين رمز الدخول الجديد بنجاح! يمكنك الآن عرضه ونسخه أو الدخول بالبريد والرمز.',
        );
      } else if (result.passwordUpdated) {
        onNotice('تم تعديل اسم المدير ورمز الدخول بنجاح ويمكنك عرضه ونسخه الآن.');
      } else {
        onNotice('تم تحديث اسم المدير بنجاح.');
      }
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      let friendly = 'تعذر تحديث بيانات المدير. يرجى المحاولة مرة أخرى.';
      if (code === 'INVALID_ADMIN_NAME') {
        friendly = 'يرجى إدخال اسم المدير الكامل (حرفان على الأقل).';
      } else if (code === 'PASSWORD_TOO_SHORT') {
        friendly = 'رمز الدخول الجديد يجب أن يكون بين 6 و64 حرفاً أو رقماً.';
      } else if (code === 'WRONG_CURRENT_PASSWORD') {
        friendly = 'الرمز / كلمة المرور الحالية غير صحيحة.';
      } else if (code === 'RECENT_LOGIN_REQUIRED') {
        friendly =
          'لحماية الحساب، يرجى إدخال الرمز / كلمة المرور الحالية في الحقل المخصص أعلاه ثم إعادة الحفظ.';
      } else if (code === 'EMAIL_PASSWORD_DISABLED') {
        friendly =
          'يجب تفعيل خيار Email/Password في Firebase Console لربط رمز دخول بالبريد الإلكتروني.';
      } else if (code === 'NETWORK_ERROR') {
        friendly = 'تعذر الاتصال بخدمة Firebase Authentication. تحقق من الإنترنت.';
      } else if (code.includes('Missing or insufficient permissions')) {
        friendly = 'لا تملك صلاحية تعديل هذا السجل في Cloud Firestore.';
      }
      setOwnAdminError(friendly);
      onNotice(friendly);
    } finally {
      setSavingOwnAdmin(false);
    }
  };

  const handleOpenInspectAdminCode = (target: AdminProfile) => {
    setInspectingAdminCode(target);
    setQuickAdminCode(generateNumericPasscode());
    setQuickAdminCurrentPass('');
    setShowQuickAdminCode(true);
    setQuickAdminCodeError('');
  };

  const handleQuickSetOwnAdminCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!admin || !inspectingAdminCode || inspectingAdminCode.uid !== admin.uid || savingQuickAdminCode) {
      return;
    }
    setQuickAdminCodeError('');
    if (quickAdminCode.length < 6 || quickAdminCode.length > 64) {
      setQuickAdminCodeError('يجب أن يتكون الرمز من 6 أحرف أو أرقام على الأقل.');
      return;
    }
    setSavingQuickAdminCode(true);
    const assigned = quickAdminCode;
    try {
      await updateOwnAdminCredentials({
        fullName: admin.fullName,
        currentPassword: quickAdminCurrentPass,
        newPassword: assigned,
      });
      setSessionAdminPasscodes((prev) => ({
        ...prev,
        [admin.uid]: assigned,
      }));
      setRevealedAdminCodeIds((prev) => ({
        ...prev,
        [admin.uid]: true,
      }));
      setOwnAdminCodeReceipt({
        fullName: admin.fullName,
        email: admin.email,
        role: admin.role,
        passcode: assigned,
      });
      setShowOwnReceiptPass(true);
      setQuickAdminCurrentPass('');
      onNotice(
        `تم تثبيت رمز ${admin.role === 'super_admin' ? 'المشرف العام' : 'المدير'} بنجاح ويمكنك عرضه ونسخه الآن.`,
      );
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      let friendly = 'تعذر تعيين الرمز الجديد.';
      if (code === 'WRONG_CURRENT_PASSWORD') {
        friendly = 'الرمز الحالي المدخل غير صحيح.';
      } else if (code === 'RECENT_LOGIN_REQUIRED') {
        friendly =
          'يرجى إدخال الرمز الحالي أو إعادة تسجيل الدخول عبر Google ثم المحاولة فوراً.';
      } else if (code === 'EMAIL_PASSWORD_DISABLED') {
        friendly = 'يجب تفعيل Email/Password في Firebase Console أولاً.';
      }
      setQuickAdminCodeError(friendly);
    } finally {
      setSavingQuickAdminCode(false);
    }
  };

  const handleSendAdminResetEmail = async (target: AdminProfile) => {
    try {
      await sendAdminPasswordReset(target.email);
      onNotice(`تم إرسال رابط تعيين/تغيير الرمز إلى بريد ${target.email}.`);
    } catch {
      onNotice('تعذر إرسال رابط تعيين الرمز إلى هذا البريد.');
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
            <div className="password-input-wrap">
              <input
                type={showLoginPass ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                placeholder="كلمة المرور"
              />
              <button
                type="button"
                className="password-eye-btn"
                onClick={() => setShowLoginPass((v) => !v)}
                title={showLoginPass ? 'إخفاء الرمز' : 'إظهار الرمز'}
                aria-label={showLoginPass ? 'إخفاء الرمز' : 'إظهار الرمز'}
              >
                {showLoginPass ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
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

  const navItems = (
    [
      ['stats', 'الإحصائيات', BarChart3, 'stats'],
      ['requests', 'إدارة الطلبات والأرشفة', ClipboardList, 'requests'],
      ['citizens', 'حسابات المواطنين', Users, 'citizens'],
      ['notifications', 'الإشعارات والتنبيهات', Bell, 'notifications'],
      ['services', 'إدارة الخدمات', FileText, 'services'],
      ['inquiries', 'الاستعلامات', Search, 'inquiries'],
      ['news', 'الأخبار والإعلانات', Newspaper, 'news'],
      ['sections', 'الأقسام التعريفية', LayoutDashboard, 'sections'],
      ['audit_logs', 'سجل النشاط والرقابة', Activity, 'audit_logs'],
      ['settings', 'إعدادات البوابة', Settings, 'settings'],
    ] as Array<[AdminTab, string, typeof BarChart3, AdminPermission]>
  ).filter(([, , , perm]) =>
    perm === 'audit_logs'
      ? isSuperAdminProfile(admin) || adminHasPermission(admin, 'audit_logs')
      : adminHasPermission(admin, perm),
  );

  const exportAuditLogsExcel = () => {
    if (filteredAuditLogs.length === 0) {
      onNotice('لا توجد سجلات نشاط مطابقة للتصدير.');
      return;
    }
    const rows = filteredAuditLogs.map((l, idx) => ({
      ت: idx + 1,
      التاريخ: new Date(l.createdAt).toLocaleString('ar-IQ'),
      المشرف: l.actorName,
      البريد: l.actorEmail || '—',
      الصلاحية: formatAdminRoleBadge({ role: l.actorRole }),
      الإجراء: AUDIT_ACTION_LABELS[l.actionType]?.label || l.actionType,
      المستهدف: l.targetLabel,
      النطاق: l.areaTag || 'كل المناطق',
      التفاصيل: l.details,
    }));
    const wb = XLSX.utils.book_new();
    wb.Workbook = { Views: [{ RTL: true }] };
    XLSX.utils.book_append_sheet(wb, autoSizeSheet(rows), 'سجل النشاط');
    XLSX.writeFile(wb, `سجل-نشاط-المشرفين-${new Date().toISOString().slice(0, 10)}.xlsx`);
    onNotice('تم تحميل سجل نشاط المشرفين بصيغة إكسل بنجاح.');
  };

  return (
    <main className="page container">
      <div className="page-title">
        <span className="kicker">إدارة البوابة المركزية · Cloud Firestore</span>
        <h1>لوحة التحكم الإدارية</h1>
        <p>
          إدارة متكاملة للخدمات، الطلبات والأرشفة الذكية، صلاحيات المشرفين، سجل النشاط، والإشعارات الصوتية الفورية.
        </p>
      </div>

      <div className="admin-layout">
        <aside className="admin-side">
          <div className="admin-user">
            <ShieldCheck size={22} />
            <div>
              <b>{admin.fullName}</b>
              <small>{formatAdminRoleBadge(admin)} · {admin.email}</small>
            </div>
          </div>
          {navItems.map(([id, label, Icon]) => (
            <motion.button
              key={id}
              type="button"
              className={tab === id ? 'selected' : ''}
              onClick={() => setTab(id)}
              whileTap={{ scale: 0.975 }}
            >
              {tab === id && (
                <motion.span
                  layoutId="admin-side-active-pill"
                  className="admin-side-pill"
                  transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                />
              )}
              <Icon size={17} />
              <span>{label}</span>
              {id === 'citizens' && pendingRegistrationsCount > 0 && (
                <em className="side-count-badge tabular-nums">
                  {pendingRegistrationsCount}
                </em>
              )}
              {id === 'requests' && archiveCounts.active > 0 && (
                <em className="side-count-badge tabular-nums">
                  {archiveCounts.active}
                </em>
              )}
            </motion.button>
          ))}
          <motion.button
            type="button"
            onClick={() => void handleLogout()}
            whileTap={{ scale: 0.975 }}
          >
            <LogOut size={17} />
            <span>تسجيل الخروج</span>
          </motion.button>
        </aside>

        <div className="admin-content">
          {assignedAreas.length > 0 && (
            <div className="admin-area-scope-bar" role="note">
              <MapPin size={16} />
              <span>
                نطاق العرض المخصص لحسابك: <strong>{assignedAreas.join(' · ')}</strong>
              </span>
            </div>
          )}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
          {/* -------------------- STATS TAB -------------------- */}
          {tab === 'stats' && (() => {
            const cfg = settings?.statsConfig || DEFAULT_STATS_CONFIG;
            const builtinStatCards: Array<{
              key: keyof DashboardStatsConfig;
              label: string;
              value: number;
              sub: string;
              accent: StatWidgetAccent;
            }> = [
              {
                key: 'showTotalRequests',
                label: 'إجمالي الطلبات',
                value: stats.totalRequests,
                sub: 'جميع المعاملات المسجلة',
                accent: 'emerald',
              },
              {
                key: 'showPendingRequests',
                label: 'قيد المراجعة والتدقيق',
                value: stats.pending,
                sub: 'بانتظار الإجراء الإداري',
                accent: 'amber',
              },
              {
                key: 'showApprovedRequests',
                label: 'مقبول ومكتمل',
                value: stats.approved,
                sub: 'معاملات منجزة ومعتمدة',
                accent: 'emerald',
              },
              {
                key: 'showRejectedRequests',
                label: 'طلبات مرفوضة',
                value: stats.rejected,
                sub: 'المعاملات المرفوضة',
                accent: 'crimson',
              },
              {
                key: 'showActiveCitizens',
                label: 'المواطنون الفعالون',
                value: stats.activeCitizens,
                sub: 'الحسابات المفعّلة بالهاتف',
                accent: 'gold',
              },
              {
                key: 'showSuspendedCitizens',
                label: 'الحسابات الموقوفة',
                value: stats.suspendedCitizens,
                sub: 'حسابات موقوفة مؤقتاً',
                accent: 'crimson',
              },
              {
                key: 'showSupportersForms',
                label: 'استمارات المحبين المكتملة',
                value: stats.supportersForms,
                sub: 'استمارات محفوظة ومعتمدة',
                accent: 'gold',
              },
              {
                key: 'showActiveServices',
                label: 'الخدمات النشطة',
                value: stats.activeServices,
                sub: 'الخدمات الظاهرة للمواطنين',
                accent: 'emerald',
              },
              {
                key: 'showNewsAndSections',
                label: 'الأخبار والأقسام',
                value: stats.totalNews + stats.totalSections,
                sub: 'المنشورات والأقسام التعريفية',
                accent: 'amber',
              },
            ];

            return (
              <>
                <div className="admin-title">
                  <div>
                    <h2>مركز الإحصائيات والبيانات الملكي</h2>
                    <p className="muted" style={{ margin: '4px 0 0' }}>
                      تحكم كامل في مربعات الإحصائيات، ربط شيتات Google Sheets لعرض
                      أعداد المسجلين مباشرة، وتصدير إكسل شامل بعمود المُعرّف.
                    </p>
                  </div>
                  <div className="editor-actions">
                    <button
                      type="button"
                      className="btn btn-gold"
                      onClick={handleExportComprehensiveExcel}
                    >
                      <FileSpreadsheet size={15} />
                      تحميل إكسل شامل لكل المسجلين
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setShowStatsSettings((v) => !v)}
                    >
                      <SlidersHorizontal size={15} />
                      {showStatsSettings
                        ? 'إخفاء إعدادات الإحصائيات'
                        : 'إعدادات الإحصائيات وإضافة شيت كوكل'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-light"
                      onClick={() => void loadAllAdminData()}
                      disabled={loadingAll}
                    >
                      <RefreshCw size={15} />
                      {loadingAll ? 'جارٍ التحديث…' : 'تحديث'}
                    </button>
                  </div>
                </div>

                {showStatsSettings && (
                  <div className="editor-card stats-settings-panel">
                    <h3>
                      <SlidersHorizontal size={16} /> التحكم في مربعات الإحصائيات المعروضة
                    </h3>
                    <div className="stats-toggles-grid">
                      {builtinStatCards.map((item) => (
                        <label key={item.key} className="checkline stat-toggle-pill">
                          <input
                            type="checkbox"
                            checked={cfg[item.key]}
                            onChange={() => toggleStatsFlag(item.key)}
                          />
                          <span>{item.label}</span>
                        </label>
                      ))}
                    </div>
                    <div className="editor-actions">
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => void handleSaveSettings()}
                        disabled={savingSettings || !settings}
                      >
                        <CheckCircle2 size={15} />
                        {savingSettings
                          ? 'جارٍ الحفظ…'
                          : 'حفظ إعدادات عرض الإحصائيات'}
                      </button>
                    </div>

                    <div className="settings-divider" />

                    <form onSubmit={handleSaveStatWidget} style={{ display: 'grid', gap: 12 }}>
                      <h3>
                        <FileSpreadsheet size={16} />{' '}
                        {editingWidgetId
                          ? 'تعديل مربع شيت Google Sheets'
                          : 'إضافة مربع إحصائي جديد مرتبط بشيت Google Sheets'}
                      </h3>
                      <div className="form-grid-2">
                        <label className="field-label">
                          <span>عنوان المربع الإحصائي *</span>
                          <input
                            required
                            value={widgetTitle}
                            onChange={(e) => setWidgetTitle(e.target.value)}
                            placeholder="مثال: مسجلو شيت المشمولين الجديد — الوجبة الثانية"
                          />
                        </label>
                        <label className="field-label">
                          <span>وصف مختصر يظهر تحت الرقم</span>
                          <input
                            value={widgetSubtitle}
                            onChange={(e) => setWidgetSubtitle(e.target.value)}
                            placeholder="مثال: إجمالي الأسماء المسجلة في الورقة"
                          />
                        </label>
                        <label className="field-label">
                          <span>مصدر البيانات</span>
                          <select
                            value={widgetSourceType}
                            onChange={(e) =>
                              setWidgetSourceType(
                                e.target.value as StatWidgetSourceType,
                              )
                            }
                          >
                            <option value="google_sheet_count">
                              شيت Google Sheets مخصص (رابط أو ID)
                            </option>
                            <option value="pinned_sheet_count">
                              شيت الشمول الجديد المثبّت في النظام
                            </option>
                          </select>
                        </label>
                        <label className="field-label">
                          <span>طريقة حساب العدد</span>
                          <select
                            value={widgetCountMode}
                            onChange={(e) =>
                              setWidgetCountMode(
                                e.target.value as StatWidgetCountMode,
                              )
                            }
                          >
                            <option value="all_rows">كل الموجودين في الشيت</option>
                            <option value="without_shortage">
                              المكتملين بدون نقوصات فقط
                            </option>
                            <option value="with_shortage">
                              الأسماء التي فيها نقوصات فقط
                            </option>
                          </select>
                        </label>
                      </div>

                      {widgetSourceType === 'google_sheet_count' && (
                        <div className="form-grid-2">
                          <label className="field-label">
                            <span>رابط Google Sheet أو معرّف الملف (Spreadsheet ID) *</span>
                            <input
                              dir="ltr"
                              value={widgetSpreadsheetId}
                              onChange={(e) =>
                                setWidgetSpreadsheetId(e.target.value)
                              }
                              placeholder="https://docs.google.com/spreadsheets/d/..."
                            />
                          </label>
                          <label className="field-label">
                            <span>اسم الورقة / التبويب (Sheet Name)</span>
                            <input
                              value={widgetSheetName}
                              onChange={(e) =>
                                setWidgetSheetName(e.target.value)
                              }
                              placeholder="الورقة1 أو Sheet1 (اختياري)"
                            />
                          </label>
                        </div>
                      )}

                      <div className="form-grid-2">
                        <label className="field-label">
                          <span>عمود النقوصات (عند احتساب المكتملة/الناقصة)</span>
                          <input
                            value={widgetShortageColumn}
                            onChange={(e) =>
                              setWidgetShortageColumn(e.target.value)
                            }
                            placeholder="النقوصات"
                          />
                        </label>
                        <label className="field-label">
                          <span>اللون الملكي للمربع</span>
                          <select
                            value={widgetAccent}
                            onChange={(e) =>
                              setWidgetAccent(e.target.value as StatWidgetAccent)
                            }
                          >
                            <option value="gold">ذهبي ملكي</option>
                            <option value="emerald">زمردي</option>
                            <option value="amber">كهرماني</option>
                            <option value="crimson">ياقوتي</option>
                          </select>
                        </label>
                        <label className="field-label">
                          <span>ترتيب الظهور</span>
                          <input
                            type="number"
                            min={1}
                            max={99}
                            value={widgetOrder}
                            onChange={(e) =>
                              setWidgetOrder(Number(e.target.value) || 1)
                            }
                          />
                        </label>
                        <label className="checkline" style={{ alignSelf: 'end', paddingBottom: 10 }}>
                          <input
                            type="checkbox"
                            checked={widgetActive}
                            onChange={(e) => setWidgetActive(e.target.checked)}
                          />
                          <span>مفعّل ويظهر في لوحة الإحصائيات</span>
                        </label>
                      </div>

                      <div className="editor-actions">
                        <button
                          type="submit"
                          className="btn btn-gold"
                          disabled={savingWidget}
                        >
                          <Plus size={15} />
                          {savingWidget
                            ? 'جارٍ الحفظ…'
                            : editingWidgetId
                              ? 'حفظ تعديل المربع الإحصائي'
                              : 'إضافة المربع الإحصائي لشيت كوكل'}
                        </button>
                        {editingWidgetId && (
                          <button
                            type="button"
                            className="btn btn-light"
                            onClick={resetStatWidgetForm}
                          >
                            إلغاء التعديل
                          </button>
                        )}
                      </div>
                    </form>

                    {statWidgets.length > 0 && (
                      <div className="admin-list" style={{ marginTop: 8 }}>
                        {statWidgets.map((w) => (
                          <div key={w.id} className="admin-list-item">
                            <div>
                              <b>
                                {w.title} · {!w.active ? '(مخفي)' : '(ظاهر)'}
                              </b>
                              <small>
                                {w.sourceType === 'pinned_sheet_count'
                                  ? 'الشيت المثبّت للشمول الجديد'
                                  : `Google Sheet: ${w.sheetName || 'الورقة الافتراضية'}`}{' '}
                                ·{' '}
                                {w.countMode === 'all_rows'
                                  ? 'كل المسجلين'
                                  : w.countMode === 'without_shortage'
                                    ? 'المكتملين بدون نقوصات'
                                    : 'الذين لديهم نقوصات'}
                              </small>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingWidgetId(w.id);
                                setWidgetTitle(w.title);
                                setWidgetSubtitle(w.subtitle);
                                setWidgetSourceType(w.sourceType);
                                setWidgetSpreadsheetId(w.spreadsheetId);
                                setWidgetSheetName(w.sheetName);
                                setWidgetCountMode(w.countMode);
                                setWidgetShortageColumn(
                                  w.shortageColumn || 'النقوصات',
                                );
                                setWidgetAccent(w.accent);
                                setWidgetOrder(w.order);
                                setWidgetActive(w.active);
                              }}
                              aria-label="تعديل المربع"
                            >
                              <Edit3 size={15} />
                            </button>
                            {confirmDeleteWidgetId === w.id ? (
                              <button
                                type="button"
                                className="btn-danger-mini"
                                onClick={() => void handleDeleteStatWidget(w.id)}
                              >
                                تأكيد الحذف
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteWidgetId(w.id)}
                                aria-label="حذف المربع"
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="stats-grid">
                  {builtinStatCards
                    .filter((item) => cfg[item.key])
                    .map((item) => (
                      <div
                        key={item.key}
                        className={`stat-box stat-accent-${item.accent}`}
                      >
                        <span>{item.label}</span>
                        <strong className="tabular-nums">
                          {item.value.toLocaleString('ar-IQ')}
                        </strong>
                        <small>{item.sub}</small>
                      </div>
                    ))}

                  {statWidgets
                    .filter((w) => w.active)
                    .map((w) => {
                      const info = widgetCounts[w.id];
                      return (
                        <div
                          key={w.id}
                          className={`stat-box stat-box-sheet stat-accent-${w.accent}`}
                        >
                          <span>
                            {w.title}
                          </span>
                          <strong className="tabular-nums">
                            {info?.loading
                              ? '…'
                              : info?.error
                                ? '—'
                                : (info?.matchedCount ?? 0).toLocaleString('ar-IQ')}
                          </strong>
                          <small>
                            {info?.error
                              ? info.error
                              : w.subtitle ||
                                (info
                                  ? `إجمالي صفوف الشيت: ${info.total.toLocaleString('ar-IQ')}`
                                  : 'شيت Google Sheets مرتبط')}
                          </small>
                        </div>
                      );
                    })}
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
            );
          })()}

          {/* -------------------- REQUESTS & SMART ARCHIVE TAB -------------------- */}
          {tab === 'requests' && (
            <>
              <div className="admin-title">
                <div>
                  <h2>إدارة الطلبات والأرشفة الذكية ({filteredRequests.length.toLocaleString('ar-IQ')})</h2>
                  <p className="muted" style={{ margin: '4px 0 0', fontSize: 12.5 }}>
                    عند تغيير حالة أي طلب يتم إرسال إشعار صوتي تلقائي لهاتف المواطن (حتى عند قفل الشاشة) وأرشفة المعاملات المنجزة تلقائياً.
                  </p>
                </div>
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

              <div className="settings-subtabs" role="tablist" aria-label="تبويبات أرشفة الطلبات">
                <motion.button
                  type="button"
                  role="tab"
                  aria-selected={reqArchiveView === 'all'}
                  className={`settings-subtab-btn ${reqArchiveView === 'all' ? 'active' : ''}`}
                  onClick={() => setReqArchiveView('all')}
                  whileTap={{ scale: 0.97 }}
                >
                  {reqArchiveView === 'all' && (
                    <motion.span
                      layoutId="admin-req-archive-pill"
                      className="tab-sliding-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    />
                  )}
                  <ClipboardList size={15} />
                  <span>كل الطلبات ({archiveCounts.all.toLocaleString('ar-IQ')})</span>
                </motion.button>
                <motion.button
                  type="button"
                  role="tab"
                  aria-selected={reqArchiveView === 'active'}
                  className={`settings-subtab-btn ${reqArchiveView === 'active' ? 'active' : ''}`}
                  onClick={() => setReqArchiveView('active')}
                  whileTap={{ scale: 0.97 }}
                >
                  {reqArchiveView === 'active' && (
                    <motion.span
                      layoutId="admin-req-archive-pill"
                      className="tab-sliding-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    />
                  )}
                  <Clock3 size={15} />
                  <span>الطلبات النشطة قيد المعالجة ({archiveCounts.active.toLocaleString('ar-IQ')})</span>
                </motion.button>
                <motion.button
                  type="button"
                  role="tab"
                  aria-selected={reqArchiveView === 'archived'}
                  className={`settings-subtab-btn ${reqArchiveView === 'archived' ? 'active' : ''}`}
                  onClick={() => setReqArchiveView('archived')}
                  whileTap={{ scale: 0.97 }}
                >
                  {reqArchiveView === 'archived' && (
                    <motion.span
                      layoutId="admin-req-archive-pill"
                      className="tab-sliding-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    />
                  )}
                  <Archive size={15} />
                  <span>الأرشيف المنجز ({archiveCounts.archived.toLocaleString('ar-IQ')})</span>
                </motion.button>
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
                  <FolderCheck size={32} />
                  <p>
                    {reqArchiveView === 'active'
                      ? 'لا توجد طلبات نشطة بانتظار المراجعة حالياً.'
                      : reqArchiveView === 'archived'
                        ? 'لا توجد معاملات مؤرشفة مطابقة حتى الآن.'
                        : 'لا توجد طلبات مطابقة حالياً.'}
                  </p>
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
                        <th>تغيير الحالة + تنبيه صوتي</th>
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
                                setNotifyOnSave(true);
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
                <h2>
                  إدارة المواطنين وطلبات التسجيل ({scopedCitizens.length.toLocaleString('ar-IQ')})
                </h2>
                <div className="editor-actions">
                  <button
                    type="button"
                    className="btn btn-gold"
                    onClick={handleExportCitizensExcel}
                  >
                    <FileSpreadsheet size={15} />
                    تحميل إكسل شامل لكل المسجلين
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

              <div className="settings-subtabs" role="tablist" aria-label="تبويبات المواطنين">
                <motion.button
                  type="button"
                  role="tab"
                  aria-selected={citizensSubTab === 'accounts'}
                  className={`settings-subtab-btn ${
                    citizensSubTab === 'accounts' ? 'active' : ''
                  }`}
                  onClick={() => setCitizensSubTab('accounts')}
                  whileTap={{ scale: 0.97 }}
                >
                  {citizensSubTab === 'accounts' && (
                    <motion.span
                      layoutId="admin-citizens-subtab-pill"
                      className="tab-sliding-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    />
                  )}
                  <Users size={16} />
                  <span>
                    حسابات المواطنين ({scopedCitizens.length.toLocaleString('ar-IQ')})
                  </span>
                </motion.button>
                <motion.button
                  type="button"
                  role="tab"
                  aria-selected={citizensSubTab === 'registrations'}
                  className={`settings-subtab-btn ${
                    citizensSubTab === 'registrations' ? 'active' : ''
                  }`}
                  onClick={() => setCitizensSubTab('registrations')}
                  whileTap={{ scale: 0.97 }}
                >
                  {citizensSubTab === 'registrations' && (
                    <motion.span
                      layoutId="admin-citizens-subtab-pill"
                      className="tab-sliding-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    />
                  )}
                  <UserPlus size={16} />
                  <span>
                    طلبات التسجيل الجديدة (
                    {pendingRegistrationsCount > 0
                      ? `${pendingRegistrationsCount} قيد المراجعة`
                      : citizenRegistrations.length.toLocaleString('ar-IQ')}
                    )
                  </span>
                </motion.button>
              </div>

              {createdCitizenReceipt && (
                <div className="result-card" style={{ marginBottom: 14 }}>
                  <div className="result-head">
                    <strong>
                      تم إنشاء حساب {createdCitizenReceipt.fullName} (تم التسجيل)
                    </strong>
                    <button
                      type="button"
                      className="btn btn-gold"
                      style={{ padding: '7px 12px', fontSize: 12 }}
                      onClick={() => {
                        const text = `بوابة حركة الصادقون - مجموعة المركز\nتم التسجيل وتفعيل حسابك بنجاح.\nاليوزر (رقم الهاتف): ${createdCitizenReceipt.phone}\nالرمز السري: ${createdCitizenReceipt.passcode}`;
                        void navigator.clipboard
                          .writeText(text)
                          .then(() =>
                            onNotice('تم نسخ اليوزر والرمز السري لإرسالهما للمواطن.'),
                          )
                          .catch(() => undefined);
                      }}
                    >
                      <Copy size={14} />
                      نسخ اليوزر والرمز لإرساله للمواطن
                    </button>
                  </div>
                  <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>
                    اليوزر (رقم الهاتف):{' '}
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

              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={citizensSubTab}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                >
              {citizensSubTab === 'accounts' && pendingRegistrationsCount > 0 && (
                <div className="pending-reg-banner">
                  <div>
                    <strong>
                      <Clock3 size={16} /> يوجد{' '}
                      {pendingRegistrationsCount.toLocaleString('ar-IQ')} طلب تسجيل
                      مواطن جديد «قيد المراجعة»
                    </strong>
                    <small>
                      يمكنك مراجعة الطلبات والضغط على «تم التسجيل» لإنشاء الحساب
                      وإرسال اليوزر والرمز للمواطن مباشرة.
                    </small>
                  </div>
                  <button
                    type="button"
                    className="btn btn-gold"
                    onClick={() => setCitizensSubTab('registrations')}
                  >
                    <UserCheck size={16} />
                    مراجعة طلبات التسجيل ({pendingRegistrationsCount})
                  </button>
                </div>
              )}

              {citizensSubTab === 'registrations' && (
                <>
                  <div className="filter-bar">
                    <div className="filter-search">
                      <Search size={15} />
                      <input
                        value={regSearch}
                        onChange={(e) => setRegSearch(e.target.value)}
                        placeholder="ابحث بالاسم أو رقم الهاتف أو رمز التسجيل..."
                      />
                    </div>
                    <select
                      value={regStatusFilter}
                      onChange={(e) =>
                        setRegStatusFilter(
                          e.target.value as 'ALL' | CitizenRegistrationStatus,
                        )
                      }
                    >
                      <option value="ALL">جميع الحالات</option>
                      <option value="قيد المراجعة">قيد المراجعة</option>
                      <option value="تم التسجيل">تم التسجيل</option>
                      <option value="مرفوض">مرفوض</option>
                    </select>
                  </div>

                  {filteredRegistrations.length === 0 ? (
                    <div className="empty-state">
                      <UserPlus size={32} />
                      <p>لا توجد طلبات تسجيل مواطنين جديدة مطابقة.</p>
                    </div>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>الرمز</th>
                            <th>الاسم الكامل</th>
                            <th>اسم الأم</th>
                            <th>رقم الهاتف (اليوزر)</th>
                            <th>السكن والمهنة</th>
                            <th>الحالة</th>
                            <th>التاريخ</th>
                            <th>إجراءات المدير</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredRegistrations.map((reg) => (
                            <tr key={reg.id}>
                              <td className="tabular-nums font-bold">{reg.regCode}</td>
                              <td className="font-bold">{reg.fullName}</td>
                              <td>{reg.motherName || '—'}</td>
                              <td dir="ltr" className="tabular-nums">
                                {reg.phone}
                              </td>
                              <td>
                                {reg.address || '—'}
                                {reg.occupation ? ` · ${reg.occupation}` : ''}
                              </td>
                              <td>
                                <span
                                  className={`status ${
                                    reg.status === 'تم التسجيل'
                                      ? 'status-ok'
                                      : reg.status === 'مرفوض'
                                        ? 'status-bad'
                                        : 'status-pending'
                                  }`}
                                >
                                  {reg.status}
                                </span>
                              </td>
                              <td className="tabular-nums">
                                {new Date(reg.createdAt).toLocaleDateString('ar-IQ')}
                              </td>
                              <td>
                                <div className="editor-actions">
                                  {reg.status !== 'تم التسجيل' && (
                                    <button
                                      type="button"
                                      className="btn btn-gold"
                                      style={{ padding: '6px 10px', fontSize: 11 }}
                                      onClick={() => handleOpenApproveRegistration(reg)}
                                    >
                                      <UserCheck size={13} />
                                      تم التسجيل وإنشاء حساب
                                    </button>
                                  )}
                                  {reg.status === 'قيد المراجعة' && (
                                    <button
                                      type="button"
                                      className="btn btn-light"
                                      style={{ padding: '6px 9px', fontSize: 11 }}
                                      onClick={() => void handleRejectRegistration(reg)}
                                    >
                                      <XCircle size={13} />
                                      رفض
                                    </button>
                                  )}
                                  {confirmDeleteRegId === reg.id ? (
                                    <button
                                      type="button"
                                      className="btn-danger-mini"
                                      onClick={() => void handleDeleteRegistration(reg)}
                                    >
                                      تأكيد الحذف
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      className="btn btn-light"
                                      style={{ padding: '6px 9px', fontSize: 11 }}
                                      onClick={() => setConfirmDeleteRegId(reg.id)}
                                      title="حذف طلب التسجيل"
                                    >
                                      <Trash2 size={13} />
                                      حذف
                                    </button>
                                  )}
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

              {citizensSubTab === 'accounts' && (
                <>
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
                            <th>الرمز السري</th>
                            <th>العنوان</th>
                            <th>المهنة</th>
                            <th>الحالة</th>
                            <th>استمارة المحبين</th>
                            <th>إجراءات</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredCitizens.map((person) => {
                            const sessionCode = sessionCitizenPasscodes[person.uid];
                            const isCodeShown = Boolean(revealedCitizenCodeIds[person.uid]);
                            return (
                              <tr key={person.uid}>
                                <td className="font-bold">
                                  <div className="admin-citizen-name-cell">
                                    {person.photoUrl && (
                                      <img
                                        src={person.photoUrl}
                                        alt={person.fullName}
                                        className="admin-citizen-thumb"
                                      />
                                    )}
                                    <span>{person.fullName}</span>
                                  </div>
                                </td>
                                <td>{person.motherName || '—'}</td>
                                <td className="tabular-nums">{person.phone}</td>
                                <td>
                                  {sessionCode ? (
                                    <div className="code-chip-wrap">
                                      <span dir="ltr" className="code-chip tabular-nums">
                                        {isCodeShown ? sessionCode : '••••••'}
                                      </span>
                                      <button
                                        type="button"
                                        className="btn btn-light"
                                        style={{ padding: '4px 7px', fontSize: 11 }}
                                        onClick={() =>
                                          setRevealedCitizenCodeIds((prev) => ({
                                            ...prev,
                                            [person.uid]: !prev[person.uid],
                                          }))
                                        }
                                        title={isCodeShown ? 'إخفاء الرمز' : 'عرض الرمز'}
                                      >
                                        {isCodeShown ? <EyeOff size={12} /> : <Eye size={12} />}
                                      </button>
                                      <button
                                        type="button"
                                        className="btn btn-gold"
                                        style={{ padding: '4px 7px', fontSize: 11 }}
                                        onClick={() => {
                                          void navigator.clipboard
                                            .writeText(sessionCode)
                                            .then(() =>
                                              onNotice(`تم نسخ رمز المواطن ${person.fullName}.`),
                                            )
                                            .catch(() => undefined);
                                        }}
                                        title="نسخ الرمز"
                                      >
                                        <Copy size={12} />
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      className="btn btn-light"
                                      style={{ padding: '5px 9px', fontSize: 11 }}
                                      onClick={() => {
                                        setResetTarget(person);
                                        setResetNewPass(generateNumericPasscode());
                                        setShowResetPassword(true);
                                      }}
                                      title="تعيين وعرض رمز دخول جديد للمواطن"
                                    >
                                      <Eye size={12} />
                                      تعيين وعرض الرمز
                                    </button>
                                  )}
                                </td>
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
                                      className="btn btn-gold"
                                      style={{ padding: '6px 9px', fontSize: 11 }}
                                      onClick={() => handleExportSingleCitizenExcel(person)}
                                      title="تحميل ملف إكسل خاص بهذا المواطن فقط"
                                    >
                                      <Download size={13} />
                                      إكسل خاص
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-light"
                                      style={{ padding: '6px 9px', fontSize: 11 }}
                                      onClick={() => setEditingCitizen({ ...person })}
                                      title="تعديل بيانات المواطن"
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
                                        setShowResetPassword(true);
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
                                    {confirmDeleteCitizenUid === person.uid ? (
                                      <button
                                        type="button"
                                        className="btn-danger-mini"
                                        onClick={() => void handleDeleteCitizen(person)}
                                      >
                                        تأكيد الحذف
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        className="btn btn-light"
                                        style={{ padding: '6px 9px', fontSize: 11, color: '#991b1b' }}
                                        onClick={() => setConfirmDeleteCitizenUid(person.uid)}
                                        title="حذف حساب المواطن"
                                      >
                                        <Trash2 size={13} />
                                        حذف
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
                </motion.div>
              </AnimatePresence>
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

              {settings && (
                <div className="editor-card">
                  <h3>تعديل تبويب الصفحة الرئيسية: «{settings.servicesHeading || DEFAULT_PUBLIC_SETTINGS.servicesHeading}»</h3>
                  <div className="form-grid-2">
                    <label className="field-label">
                      <span>الشريط التعريفي الصغير أعلى العنوان</span>
                      <input
                        value={settings.servicesKicker}
                        onChange={(e) =>
                          setSettings({ ...settings, servicesKicker: e.target.value })
                        }
                        placeholder="خدماتنا الإلكترونية"
                      />
                    </label>
                    <label className="field-label">
                      <span>العنوان الرئيسي للقسم (كيف يمكننا مساعدتك؟)</span>
                      <input
                        value={settings.servicesHeading}
                        onChange={(e) =>
                          setSettings({ ...settings, servicesHeading: e.target.value })
                        }
                        placeholder="كيف يمكننا مساعدتك؟"
                      />
                    </label>
                    <label className="field-label">
                      <span>النص التوضيحي تحت العنوان</span>
                      <input
                        value={settings.servicesDescription}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            servicesDescription: e.target.value,
                          })
                        }
                        placeholder="اختر الخدمة المناسبة وابدأ بتقديم طلبك إلكترونياً."
                      />
                    </label>
                    <label className="field-label">
                      <span>عدد الخدمات الظاهرة في الصفحة الرئيسية</span>
                      <input
                        type="number"
                        min={1}
                        max={24}
                        value={settings.servicesHomeCount}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            servicesHomeCount: Number(e.target.value) || 3,
                          })
                        }
                      />
                    </label>
                  </div>
                  <div className="editor-actions">
                    <button
                      type="button"
                      className="btn btn-gold"
                      onClick={() => void handleSaveSettings()}
                      disabled={savingSettings}
                    >
                      <CheckCircle2 size={15} />
                      {savingSettings
                        ? 'جارٍ الحفظ…'
                        : 'حفظ تعديل قسم كيف يمكننا مساعدتك؟'}
                    </button>
                  </div>
                </div>
              )}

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
                          {s.desc} · {s.fields.length} حقول · الترتيب {s.order}
                        </small>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-light"
                      style={{ padding: '7px 11px', fontSize: 11 }}
                      onClick={() => startEditService(s)}
                      aria-label="تعديل الخدمة"
                    >
                      <Edit3 size={14} />
                      تعديل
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
                    placeholder="رابط صورة الخبر (أو اختر من الصور الجاهزة أدناه)"
                  />
                </div>
                <div className="field-label">
                  <span>
                    <ImageIcon size={14} style={{ display: 'inline', verticalAlign: 'middle', marginLeft: 5 }} />
                    اختيار سريع من الصور الرسمية المعتمدة:
                  </span>
                  <div className="news-presets-row">
                    {NEWS_IMAGE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className={`news-preset-btn ${
                          newsImage === preset.url ? 'news-preset-active' : ''
                        }`}
                        onClick={() => setNewsImage(preset.url)}
                      >
                        <img src={preset.url} alt={preset.label} />
                        <span>{preset.label}</span>
                      </button>
                    ))}
                  </div>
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
                {news.map((n, idx) => (
                  <div key={n.id} className="admin-list-item">
                    <img
                      src={resolveNewsImage(n.image, idx)}
                      alt={n.title}
                      className="admin-news-thumb"
                      referrerPolicy="no-referrer"
                    />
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
                <div>
                  <h2>إعدادات البوابة والمنظومة</h2>
                  <p className="muted" style={{ margin: '4px 0 0' }}>
                    تعديل هوية البوابة، تغيير صورة الموقع (اللوغو)، وتعديل اسم ورمز
                    المدير.
                  </p>
                </div>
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

              <div
                className="settings-subtabs"
                role="tablist"
                aria-label="تبويبات إعدادات البوابة والمدير"
              >
                <motion.button
                  type="button"
                  role="tab"
                  aria-selected={settingsSubTab === 'general'}
                  className={`settings-subtab-btn ${
                    settingsSubTab === 'general' ? 'active' : ''
                  }`}
                  onClick={() => setSettingsSubTab('general')}
                  whileTap={{ scale: 0.97 }}
                >
                  {settingsSubTab === 'general' && (
                    <motion.span
                      layoutId="admin-settings-subtab-pill"
                      className="tab-sliding-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    />
                  )}
                  <Settings size={16} />
                  <span>الهوية وإعدادات البوابة</span>
                </motion.button>
                <motion.button
                  type="button"
                  role="tab"
                  aria-selected={settingsSubTab === 'logo'}
                  className={`settings-subtab-btn ${
                    settingsSubTab === 'logo' ? 'active' : ''
                  }`}
                  onClick={() => setSettingsSubTab('logo')}
                  whileTap={{ scale: 0.97 }}
                >
                  {settingsSubTab === 'logo' && (
                    <motion.span
                      layoutId="admin-settings-subtab-pill"
                      className="tab-sliding-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    />
                  )}
                  <ImageIcon size={16} />
                  <span>صورة الموقع (اللوغو)</span>
                </motion.button>
                <motion.button
                  type="button"
                  role="tab"
                  aria-selected={settingsSubTab === 'chant'}
                  className={`settings-subtab-btn ${
                    settingsSubTab === 'chant' ? 'active' : ''
                  }`}
                  onClick={() => setSettingsSubTab('chant')}
                  whileTap={{ scale: 0.97 }}
                >
                  {settingsSubTab === 'chant' && (
                    <motion.span
                      layoutId="admin-settings-subtab-pill"
                      className="tab-sliding-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    />
                  )}
                  <Volume2 size={16} />
                  <span>عرض الشعار والصوت</span>
                </motion.button>
                <motion.button
                  type="button"
                  role="tab"
                  aria-selected={settingsSubTab === 'admin-account'}
                  className={`settings-subtab-btn ${
                    settingsSubTab === 'admin-account' ? 'active' : ''
                  }`}
                  onClick={() => setSettingsSubTab('admin-account')}
                  whileTap={{ scale: 0.97 }}
                >
                  {settingsSubTab === 'admin-account' && (
                    <motion.span
                      layoutId="admin-settings-subtab-pill"
                      className="tab-sliding-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    />
                  )}
                  <UserCog size={16} />
                  <span>تعديل اسم ورمز المدير</span>
                </motion.button>
              </div>

              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={settingsSubTab}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                >
              {settingsSubTab === 'general' && settings && (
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

                  <h3>إعدادات قسم «كيف يمكننا مساعدتك؟» في الصفحة الرئيسية</h3>
                  <div className="form-grid-2">
                    <label className="field-label">
                      <span>العنوان الصغير أعلى القسم</span>
                      <input
                        value={settings.servicesKicker}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            servicesKicker: e.target.value,
                          })
                        }
                      />
                    </label>
                    <label className="field-label">
                      <span>العنوان الرئيسي (كيف يمكننا مساعدتك؟)</span>
                      <input
                        value={settings.servicesHeading}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            servicesHeading: e.target.value,
                          })
                        }
                      />
                    </label>
                    <label className="field-label">
                      <span>النص التوضيحي للقسم</span>
                      <input
                        value={settings.servicesDescription}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            servicesDescription: e.target.value,
                          })
                        }
                      />
                    </label>
                    <label className="field-label">
                      <span>عدد الخدمات الظاهرة بالرئيسية</span>
                      <input
                        type="number"
                        min={1}
                        max={24}
                        value={settings.servicesHomeCount}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            servicesHomeCount: Number(e.target.value) || 3,
                          })
                        }
                      />
                    </label>
                  </div>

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

              {settingsSubTab === 'logo' && settings && (
                <div className="editor-card">
                  <h3>
                    <ImageIcon size={17} /> تغيير صورة الموقع (اللوغو الرسمي)
                  </h3>
                  <p className="muted" style={{ margin: 0 }}>
                    يظهر اللوغو المعتمد في أعلى الموقع، والختم الملكي في الواجهة
                    الرئيسية، وتذييل البوابة، وأيقونة المتصفح تلقائياً بعد الحفظ.
                  </p>

                  <div className="logo-preview-stage">
                    <div className="logo-preview-card">
                      <span className="logo-preview-label">معاينة في الشريط العلوي</span>
                      <div className="brand" style={{ pointerEvents: 'none' }}>
                        <div
                          className={`brand-mark ${
                            sanitizeLogoUrl(settings.logoUrl)
                              ? 'brand-mark-has-logo'
                              : ''
                          }`}
                        >
                          {sanitizeLogoUrl(settings.logoUrl) ? (
                            <img
                              src={sanitizeLogoUrl(settings.logoUrl)}
                              alt={settings.title}
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <Building2 size={24} />
                          )}
                        </div>
                        <div>
                          <strong>{settings.title}</strong>
                          <small>{settings.subtitle}</small>
                        </div>
                      </div>
                    </div>

                    <div className="logo-preview-card logo-preview-dark">
                      <span className="logo-preview-label">معاينة الختم الملكي</span>
                      <div
                        className={`seal-ring ${
                          sanitizeLogoUrl(settings.logoUrl)
                            ? 'seal-ring-has-logo'
                            : ''
                        }`}
                        style={{ width: 132, height: 132, margin: '0 auto' }}
                      >
                        {sanitizeLogoUrl(settings.logoUrl) ? (
                          <img
                            src={sanitizeLogoUrl(settings.logoUrl)}
                            alt={settings.title}
                            className="seal-logo-img"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <>
                            <Building2 size={40} />
                            <span style={{ fontSize: 10 }}>خدمة · تواصل</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="form-grid-2">
                    <label className="field-label">
                      <span>رفع صورة اللوغو من الجهاز أو الهاتف</span>
                      <label className="logo-upload-dropzone">
                        <Upload size={18} />
                        <span>
                          {uploadingLogo
                            ? 'جارٍ معالجة الصورة وتحسينها…'
                            : 'اضغط لاختيار صورة (PNG / JPG / WEBP)'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingLogo}
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            void handleUploadLogoFile(file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </label>

                    <label className="field-label">
                      <span>أو أدخل رابط صورة اللوغو المباشر (اختياري)</span>
                      <input
                        dir="ltr"
                        value={
                          settings.logoUrl?.startsWith('data:')
                            ? ''
                            : settings.logoUrl || ''
                        }
                        onChange={(e) =>
                          setSettings({ ...settings, logoUrl: e.target.value })
                        }
                        placeholder="https://example.com/logo.png"
                      />
                      {settings.logoUrl?.startsWith('data:') && (
                        <small className="muted">
                          تم تحميل صورة مرفوعة من جهازك وجاهزة للحفظ.
                        </small>
                      )}
                    </label>
                  </div>

                  <div className="editor-actions">
                    <button
                      type="button"
                      className="btn btn-gold"
                      disabled={savingLogo || uploadingLogo}
                      onClick={() => void handleSaveLogoSettings()}
                    >
                      <CheckCircle2 size={16} />
                      {savingLogo ? 'جارٍ الحفظ…' : 'حفظ وتطبيق صورة الموقع (اللوغو)'}
                    </button>
                    {settings.logoUrl && (
                      <button
                        type="button"
                        className="btn btn-light"
                        disabled={savingLogo}
                        onClick={() => void handleSaveLogoSettings('')}
                      >
                        <Trash2 size={15} />
                        استعادة الشعار الافتراضي
                      </button>
                    )}
                  </div>
                </div>
              )}

              {settingsSubTab === 'chant' && settings && (
                <form className="editor-card" onSubmit={handleSaveChantSettings}>
                  <h3>
                    <Music size={17} /> إدارة عرض الشعار والمقطع الصوتي (إيقاع Pop نقي)
                  </h3>
                  <p className="muted" style={{ margin: 0 }}>
                    عند تفعيل هذه الخاصية يظهر للزوار زر <b>«{settings.chantButtonLabel || 'ردّد الشعار'}»</b> في واجهة الموقع، وبمجرد الضغط عليه يعمل الصوت بدقة عالية ونقاوة عبر معالج التحسين الإيقاعي (Pop Mastering).
                  </p>

                  <label className="checkline" style={{ marginTop: 4 }}>
                    <input
                      type="checkbox"
                      checked={settings.chantEnabled}
                      onChange={(e) =>
                        setSettings({ ...settings, chantEnabled: e.target.checked })
                      }
                    />
                    <span>إظهار زر «ردّد الشعار» للزوار في الواجهة الرئيسية للبوابة</span>
                  </label>

                  <label className="checkline">
                    <input
                      type="checkbox"
                      checked={settings.chantPopMastering}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          chantPopMastering: e.target.checked,
                        })
                      }
                    />
                    <span>
                      تفعيل معالج الصوت الاحترافي بنمط Pop الإيقاعي (نقاوة ووضوح عالي وتوازن ديناميكي)
                    </span>
                  </label>

                  <div className="form-grid-2">
                    <label className="field-label">
                      <span>اسم الزر الظاهر للزائر</span>
                      <input
                        required
                        maxLength={80}
                        value={settings.chantButtonLabel}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            chantButtonLabel: e.target.value,
                          })
                        }
                        placeholder="ردّد الشعار"
                      />
                    </label>
                    <label className="field-label">
                      <span>عنوان الشعار في مشغّل الصوت</span>
                      <input
                        required
                        maxLength={160}
                        value={settings.chantTitle}
                        onChange={(e) =>
                          setSettings({ ...settings, chantTitle: e.target.value })
                        }
                        placeholder="شعار حركة الصادقون - مجموعة المركز"
                      />
                    </label>
                  </div>

                  <label className="field-label">
                    <span>وصف مختصر أسفل مشغّل الصوت</span>
                    <input
                      maxLength={300}
                      value={settings.chantSubtitle}
                      onChange={(e) =>
                        setSettings({ ...settings, chantSubtitle: e.target.value })
                      }
                      placeholder="استمع إلى الشعار الرسمي بدقة عالية وإيقاع Pop واضح ونقي"
                    />
                  </label>

                  <div className="chant-admin-sources">
                    <div className="chant-source-card">
                      <strong>1. رفع ملف صوتي من الجهاز</strong>
                      <small className="muted">
                        يدعم MP3, WAV, M4A, OGG, WEBM بحد أقصى 8 ميغابايت.
                      </small>
                      <label className="logo-upload-dropzone" style={{ marginTop: 8 }}>
                        <Upload size={17} />
                        <span>
                          {pendingChantAudio
                            ? `تم تجهيز: ${pendingChantAudio.name}`
                            : settings.chantHasStoredAudio
                              ? 'استبدال المقطع المحفوظ بملف جديد'
                              : 'اضغط لاختيار ملف صوتي للشعار'}
                        </span>
                        <input
                          type="file"
                          accept="audio/*"
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            handleSelectChantAudioFile(f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>

                    <div className="chant-source-card">
                      <strong>2. تسجيل صوت الشعار بالمايكروفون</strong>
                      <small className="muted">
                        سجّل الصوت مباشرة بجودة نقية مع تقليل الضوضاء.
                      </small>
                      <button
                        type="button"
                        className={`btn ${
                          isRecordingChant ? 'btn-primary' : 'btn-outline-dark'
                        }`}
                        style={{ marginTop: 8, width: '100%' }}
                        onClick={() => void handleToggleMicRecording()}
                      >
                        {isRecordingChant ? (
                          <>
                            <Square size={15} />
                            إيقاف التسجيل ({recordingSeconds} ث)
                          </>
                        ) : (
                          <>
                            <Mic size={16} />
                            بدء التسجيل الصوتي المباشر
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <label className="field-label">
                    <span>3. أو رابط ملف صوتي مباشر HTTPS (اختياري)</span>
                    <input
                      dir="ltr"
                      value={settings.chantAudioUrl}
                      onChange={(e) => {
                        if (pendingChantAudio?.previewUrl) {
                          URL.revokeObjectURL(pendingChantAudio.previewUrl);
                          setPendingChantAudio(null);
                        }
                        setSettings({ ...settings, chantAudioUrl: e.target.value });
                      }}
                      placeholder="https://example.com/chant.mp3"
                    />
                    <small className="muted">
                      عند ترك جميع المصادر فارغة، يعمل الإيقاع الرسمي المدمج بنمط Pop الصافي تلقائياً.
                    </small>
                  </label>

                  <div className="chant-preview-box">
                    <div className="chant-preview-info">
                      <strong>
                        المصدر النشط حالياً:{' '}
                        {pendingChantAudio
                          ? `مقطع جاهز للحفظ (${pendingChantAudio.name})`
                          : settings.chantAudioUrl
                            ? 'رابط صوتي خارجي مباشر'
                            : settings.chantHasStoredAudio
                              ? 'مقطع صوتي محفوظ داخل النظام'
                              : 'الإيقاع الرسمي المدمج (Pop Rhythm 116 BPM)'}
                      </strong>
                      <div className="chant-eq-bars chant-eq-bars-sm" aria-hidden="true">
                        {adminChantPreview.bars.map((val, idx) => (
                          <span
                            key={idx}
                            style={{
                              height: `${Math.round(val * 100)}%`,
                            }}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="editor-actions" style={{ marginTop: 0 }}>
                      <button
                        type="button"
                        className="btn btn-outline-dark"
                        onClick={() => void adminChantPreview.toggle()}
                      >
                        {adminChantPreview.isPlaying ? (
                          <>
                            <Pause size={15} />
                            إيقاف المعاينة
                          </>
                        ) : (
                          <>
                            <Play size={15} />
                            تجربة الصوت الآن
                          </>
                        )}
                      </button>
                      {(pendingChantAudio ||
                        settings.chantHasStoredAudio ||
                        settings.chantAudioUrl) && (
                        <button
                          type="button"
                          className="btn btn-light"
                          disabled={savingChantSettings}
                          onClick={() => void handleClearChantAudio()}
                        >
                          <RotateCcw size={15} />
                          استعادة الإيقاع الرسمي الجاهز
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="editor-actions">
                    <button
                      type="submit"
                      className="btn btn-gold"
                      disabled={savingChantSettings || isRecordingChant}
                    >
                      <CheckCircle2 size={16} />
                      {savingChantSettings
                        ? 'جارٍ رفع وحفظ إعدادات الشعار…'
                        : 'حفظ وتفعيل عرض الشعار والصوت'}
                    </button>
                  </div>
                </form>
              )}

              {settingsSubTab === 'admin-account' && (
                <>
                  <form
                    className="editor-card"
                    onSubmit={handleUpdateOwnAdminCredentials}
                  >
                    <h3>
                      <KeyRound size={17} /> تعديل اسم ورمز المدير الحالي
                    </h3>
                    <p className="muted" style={{ margin: 0 }}>
                      البريد الإلكتروني المرتبط بالحساب:{' '}
                      <b dir="ltr">{admin.email}</b> · الصلاحية:{' '}
                      <b>{admin.role === 'super_admin' ? 'مشرف عام' : 'مدير'}</b>
                    </p>

                    <div className="form-grid-2">
                      <label className="field-label">
                        <span>اسم المدير الظاهر في اللوحة *</span>
                        <input
                          required
                          minLength={2}
                          maxLength={120}
                          value={ownAdminName}
                          onChange={(e) => setOwnAdminName(e.target.value)}
                          placeholder="أدخل اسم المدير"
                        />
                      </label>

                      {getCurrentAdminHasPasswordProvider() && (
                        <label className="field-label">
                          <span>الرمز / كلمة المرور الحالية (عند تغيير الرمز)</span>
                          <div className="password-input-wrap">
                            <input
                              type={showOwnPass ? 'text' : 'password'}
                              autoComplete="current-password"
                              value={ownCurrentPass}
                              onChange={(e) => setOwnCurrentPass(e.target.value)}
                              placeholder="أدخل الرمز الحالي لتأكيد التغيير"
                            />
                            <button
                              type="button"
                              className="password-eye-btn"
                              onClick={() => setShowOwnPass((v) => !v)}
                              title={showOwnPass ? 'إخفاء الرمز' : 'إظهار الرمز'}
                              aria-label={showOwnPass ? 'إخفاء الرمز' : 'إظهار الرمز'}
                            >
                              {showOwnPass ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                          </div>
                        </label>
                      )}

                      <label className="field-label">
                        <span>
                          {getCurrentAdminHasPasswordProvider()
                            ? 'رمز المدير الجديد (اختياري — اتركه فارغاً لتعديل الاسم فقط)'
                            : 'تعيين رمز دخول جديد للحساب (اختياري للدخول بالبريد والرمز)'}
                        </span>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <div className="password-input-wrap">
                            <input
                              type={showOwnPass ? 'text' : 'password'}
                              autoComplete="new-password"
                              minLength={6}
                              maxLength={64}
                              value={ownNewPass}
                              onChange={(e) => setOwnNewPass(e.target.value)}
                              placeholder="6 أحرف أو أرقام على الأقل"
                            />
                            <button
                              type="button"
                              className="password-eye-btn"
                              onClick={() => setShowOwnPass((v) => !v)}
                              title={showOwnPass ? 'إخفاء الرمز' : 'إظهار الرمز'}
                              aria-label={showOwnPass ? 'إخفاء الرمز' : 'إظهار الرمز'}
                            >
                              {showOwnPass ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                          </div>
                          <button
                            type="button"
                            className="btn btn-gold"
                            style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}
                            onClick={() => {
                              const generated = generateNumericPasscode();
                              setOwnNewPass(generated);
                              setOwnConfirmPass(generated);
                              setShowOwnPass(true);
                            }}
                          >
                            <Sparkles size={14} />
                            توليد رمز
                          </button>
                        </div>
                      </label>

                      <label className="field-label">
                        <span>تأكيد رمز المدير الجديد</span>
                        <div className="password-input-wrap">
                          <input
                            type={showOwnPass ? 'text' : 'password'}
                            autoComplete="new-password"
                            minLength={6}
                            maxLength={64}
                            value={ownConfirmPass}
                            onChange={(e) => setOwnConfirmPass(e.target.value)}
                            placeholder="أعد كتابة الرمز الجديد"
                          />
                          <button
                            type="button"
                            className="password-eye-btn"
                            onClick={() => setShowOwnPass((v) => !v)}
                            title={showOwnPass ? 'إخفاء الرمز' : 'إظهار الرمز'}
                            aria-label={showOwnPass ? 'إخفاء الرمز' : 'إظهار الرمز'}
                          >
                            {showOwnPass ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                      </label>
                    </div>

                    {ownAdminError && (
                      <div className="login-error-box" role="alert">
                        {ownAdminError}
                      </div>
                    )}

                    <div className="editor-actions">
                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={savingOwnAdmin}
                      >
                        <CheckCircle2 size={16} />
                        {savingOwnAdmin
                          ? 'جارٍ الحفظ…'
                          : 'حفظ تعديلات اسم ورمز المدير'}
                      </button>
                    </div>

                    {ownAdminCodeReceipt && (
                      <div className="result-card" style={{ marginTop: 12 }}>
                        <div className="result-head">
                          <strong>
                            بيانات الدخول المعتمدة ({ownAdminCodeReceipt.role === 'super_admin' ? 'المشرف العام' : 'المدير'})
                          </strong>
                          <div className="editor-actions">
                            <button
                              type="button"
                              className="btn btn-light"
                              style={{ padding: '6px 10px', fontSize: 12 }}
                              onClick={() => setShowOwnReceiptPass((v) => !v)}
                            >
                              {showOwnReceiptPass ? <EyeOff size={14} /> : <Eye size={14} />}
                              {showOwnReceiptPass ? 'إخفاء الرمز' : 'عرض الرمز'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-gold"
                              style={{ padding: '6px 10px', fontSize: 12 }}
                              onClick={() => {
                                const text = `بوابة حركة الصادقون - مجموعة المركز\nالصلاحية: ${ownAdminCodeReceipt.role === 'super_admin' ? 'مشرف عام' : 'مدير'}\nالبريد (اليوزر): ${ownAdminCodeReceipt.email}\nالرمز السري: ${ownAdminCodeReceipt.passcode}`;
                                void navigator.clipboard
                                  .writeText(text)
                                  .then(() =>
                                    onNotice('تم نسخ يوزر ورمز الدخول بنجاح.'),
                                  )
                                  .catch(() => undefined);
                              }}
                            >
                              <Copy size={14} />
                              نسخ اليوزر والرمز
                            </button>
                          </div>
                        </div>
                        <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>
                          اليوزر (البريد): <b dir="ltr">{ownAdminCodeReceipt.email}</b> · الرمز السري:{' '}
                          <b dir="ltr" className="tabular-nums">
                            {showOwnReceiptPass ? ownAdminCodeReceipt.passcode : '••••••••'}
                          </b>
                        </p>
                      </div>
                    )}
                  </form>

                  {isSuperAdminProfile(admin) && (
                    <form className="editor-card" onSubmit={handleCreateAdmin}>
                      <h3>
                        <UserCog size={17} /> إنشاء حساب مشرف فرعي أو مدير بصلاحيات مخصصة حسب الملفات والمناطق
                      </h3>
                      <p className="muted" style={{ margin: '0 0 8px', fontSize: 12.5 }}>
                        اختر قالب الصلاحيات الجاهز (مشرف خدمات، مشرف إعلام، مشرف قضاء/منطقة) أو حدد الصلاحيات ونطاق المناطق يدوياً.
                      </p>

                      <div className="subadmin-presets-row">
                        {SUB_ADMIN_ROLE_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            className={`subadmin-preset-btn ${
                              newAdmin.role === 'sub_admin' && newAdmin.roleLabel === preset.label
                                ? 'active'
                                : ''
                            }`}
                            onClick={() =>
                              setNewAdmin((p) => ({
                                ...p,
                                role: 'sub_admin',
                                roleLabel: preset.label,
                                permissions: [...preset.permissions],
                              }))
                            }
                          >
                            <strong>{preset.label}</strong>
                            <small>{preset.desc}</small>
                          </button>
                        ))}
                      </div>

                      <div className="form-grid-2">
                        <input
                          required
                          value={newAdmin.fullName}
                          onChange={(e) =>
                            setNewAdmin((p) => ({ ...p, fullName: e.target.value }))
                          }
                          placeholder="اسم المشرف / المدير الكامل *"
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
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <div className="password-input-wrap">
                            <input
                              required
                              type={showNewAdminPass ? 'text' : 'password'}
                              minLength={6}
                              value={newAdmin.password}
                              onChange={(e) =>
                                setNewAdmin((p) => ({ ...p, password: e.target.value }))
                              }
                              placeholder="كلمة المرور (6 أحرف على الأقل) *"
                            />
                            <button
                              type="button"
                              className="password-eye-btn"
                              onClick={() => setShowNewAdminPass((v) => !v)}
                              title={showNewAdminPass ? 'إخفاء الرمز' : 'إظهار الرمز'}
                              aria-label={showNewAdminPass ? 'إخفاء الرمز' : 'إظهار الرمز'}
                            >
                              {showNewAdminPass ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                          </div>
                          <button
                            type="button"
                            className="btn btn-gold"
                            style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}
                            onClick={() => {
                              setShowNewAdminPass(true);
                              setNewAdmin((p) => ({
                                ...p,
                                password: generateNumericPasscode(),
                              }));
                            }}
                          >
                            <Sparkles size={14} />
                            توليد رمز
                          </button>
                        </div>
                        <select
                          value={newAdmin.role}
                          onChange={(e) => {
                            const nextRole = e.target.value as AdminRole;
                            setNewAdmin((p) => ({
                              ...p,
                              role: nextRole,
                              roleLabel:
                                nextRole === 'super_admin'
                                  ? 'مشرف عام'
                                  : nextRole === 'admin'
                                    ? 'مدير نظام'
                                    : p.roleLabel || 'مشرف فرعي',
                              permissions:
                                nextRole === 'super_admin'
                                  ? [...ALL_ADMIN_PERMISSIONS]
                                  : p.permissions,
                            }));
                          }}
                        >
                          <option value="sub_admin">مشرف فرعي (صلاحيات ومناطق محددة)</option>
                          <option value="admin">مدير (صلاحيات مخصصة / كاملة)</option>
                          <option value="super_admin">مشرف عام (كامل الصلاحيات والرقابة)</option>
                        </select>
                      </div>

                      {newAdmin.role !== 'super_admin' && (
                        <>
                          <label className="field-label">
                            <span>المسمى التخصصي الظاهر للمشرف (مثلاً: مشرف قضاء الشطرة، مشرف إعلام)</span>
                            <input
                              value={newAdmin.roleLabel}
                              maxLength={80}
                              onChange={(e) =>
                                setNewAdmin((p) => ({ ...p, roleLabel: e.target.value }))
                              }
                              placeholder="مثال: مشرف خدمات · قضاء الشطرة"
                            />
                          </label>

                          <div className="subadmin-perms-box">
                            <div className="subadmin-box-head">
                              <strong>صلاحيات الملفات والأقسام المسموح بها:</strong>
                              <button
                                type="button"
                                className="btn btn-light"
                                style={{ padding: '4px 10px', fontSize: 11 }}
                                onClick={() =>
                                  setNewAdmin((p) => ({
                                    ...p,
                                    permissions:
                                      p.permissions.length === ALL_ADMIN_PERMISSIONS.length - 1
                                        ? ['stats', 'requests']
                                        : ALL_ADMIN_PERMISSIONS.filter((k) => k !== 'audit_logs'),
                                  }))
                                }
                              >
                                تحديد الكل / الأساسي
                              </button>
                            </div>
                            <div className="subadmin-perms-grid">
                              {ALL_ADMIN_PERMISSIONS.map((perm) => {
                                const checked = newAdmin.permissions.includes(perm);
                                return (
                                  <label key={perm} className={`subadmin-perm-item ${checked ? 'checked' : ''}`}>
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() =>
                                        setNewAdmin((p) => ({
                                          ...p,
                                          permissions: checked
                                            ? p.permissions.filter((x) => x !== perm)
                                            : [...p.permissions, perm],
                                        }))
                                      }
                                    />
                                    <div>
                                      <b>{ADMIN_PERMISSION_META[perm].label}</b>
                                      <small>{ADMIN_PERMISSION_META[perm].desc}</small>
                                    </div>
                                  </label>
                                );
                              })}
                            </div>
                          </div>

                          <div className="subadmin-perms-box">
                            <div className="subadmin-box-head">
                              <strong>
                                <MapPin size={14} /> نطاق الأقضية والمناطق الجغرافية (اختياري — اتركه فارغاً لعرض كل المناطق):
                              </strong>
                              {newAdmin.assignedAreas.length > 0 && (
                                <button
                                  type="button"
                                  className="btn btn-light"
                                  style={{ padding: '4px 10px', fontSize: 11 }}
                                  onClick={() =>
                                    setNewAdmin((p) => ({ ...p, assignedAreas: [] }))
                                  }
                                >
                                  إتاحة كل المناطق
                                </button>
                              )}
                            </div>
                            <div className="subadmin-areas-chips">
                              {AREA_SCOPE_SUGGESTIONS.map((area) => {
                                const active = newAdmin.assignedAreas.includes(area);
                                return (
                                  <button
                                    key={area}
                                    type="button"
                                    className={`area-chip-btn ${active ? 'active' : ''}`}
                                    onClick={() =>
                                      setNewAdmin((p) => ({
                                        ...p,
                                        assignedAreas: active
                                          ? p.assignedAreas.filter((x) => x !== area)
                                          : [...p.assignedAreas, area],
                                      }))
                                    }
                                  >
                                    {area}
                                  </button>
                                );
                              })}
                            </div>
                            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                              <input
                                value={newAdmin.customAreaInput}
                                onChange={(e) =>
                                  setNewAdmin((p) => ({ ...p, customAreaInput: e.target.value }))
                                }
                                placeholder="أضف منطقة أو ناحية مخصصة (مثال: حي الحسين، قضاء الفهود)..."
                              />
                              <button
                                type="button"
                                className="btn btn-outline-dark"
                                style={{ whiteSpace: 'nowrap' }}
                                onClick={() => {
                                  const val = newAdmin.customAreaInput.trim();
                                  if (!val) return;
                                  setNewAdmin((p) => ({
                                    ...p,
                                    assignedAreas: p.assignedAreas.includes(val)
                                      ? p.assignedAreas
                                      : [...p.assignedAreas, val],
                                    customAreaInput: '',
                                  }));
                                }}
                              >
                                <Plus size={14} /> إضافة منطقة
                              </button>
                            </div>
                            {newAdmin.assignedAreas.length > 0 && (
                              <p className="muted" style={{ margin: '6px 0 0', fontSize: 12 }}>
                                المناطق المحددة: <b>{newAdmin.assignedAreas.join(' · ')}</b>
                              </p>
                            )}
                          </div>
                        </>
                      )}

                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={creatingAdmin}
                      >
                        <Plus size={16} />
                        {creatingAdmin ? 'جارٍ الإنشاء…' : 'إضافة المشرف واعتماد صلاحياته'}
                      </button>

                      {createdAdminReceipt && (
                        <div className="result-card" style={{ marginTop: 12 }}>
                          <div className="result-head">
                            <strong>
                              تم اعتماد {formatAdminRoleBadge(createdAdminReceipt)}:{' '}
                              {createdAdminReceipt.fullName}
                            </strong>
                            <div className="editor-actions">
                              <button
                                type="button"
                                className="btn btn-light"
                                style={{ padding: '6px 10px', fontSize: 12 }}
                                onClick={() => setShowCreatedAdminReceiptPass((v) => !v)}
                              >
                                {showCreatedAdminReceiptPass ? <EyeOff size={14} /> : <Eye size={14} />}
                                {showCreatedAdminReceiptPass ? 'إخفاء الرمز' : 'عرض الرمز'}
                              </button>
                              <button
                                type="button"
                                className="btn btn-gold"
                                style={{ padding: '6px 10px', fontSize: 12 }}
                                onClick={() => {
                                  const text = `بوابة حركة الصادقون - دخول الإدارة\nالصلاحية: ${formatAdminRoleBadge(createdAdminReceipt)}\nالاسم: ${createdAdminReceipt.fullName}\nالبريد (اليوزر): ${createdAdminReceipt.email}\nالرمز السري: ${createdAdminReceipt.passcode}`;
                                  void navigator.clipboard
                                    .writeText(text)
                                    .then(() =>
                                      onNotice('تم نسخ بيانات دخول المشرف والرمز بنجاح.'),
                                    )
                                    .catch(() => undefined);
                                }}
                              >
                                <Copy size={14} />
                                نسخ البيانات والرمز
                              </button>
                            </div>
                          </div>
                          <p className="muted" style={{ marginTop: 6, marginBottom: 0 }}>
                            اليوزر (البريد): <b dir="ltr">{createdAdminReceipt.email}</b> · الرمز السري:{' '}
                            <b dir="ltr" className="tabular-nums">
                              {showCreatedAdminReceiptPass
                                ? createdAdminReceipt.passcode
                                : '••••••••'}
                            </b>
                          </p>
                        </div>
                      )}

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
                    <h3>المدراء والمشرفون الفرعيون ({adminsList.length.toLocaleString('ar-IQ')})</h3>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>الاسم</th>
                            <th>البريد الإلكتروني (اليوزر)</th>
                            <th>الدور والتخصص</th>
                            <th>الصلاحيات والنطاق</th>
                            <th>الرمز السري</th>
                            <th>الحالة</th>
                            {isSuperAdminProfile(admin) && <th>إجراء</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {adminsList.map((a) => {
                            const sessionPass = sessionAdminPasscodes[a.uid];
                            const isRevealed = Boolean(revealedAdminCodeIds[a.uid]);
                            return (
                              <tr key={a.uid}>
                                <td className="font-bold">{a.fullName}</td>
                                <td dir="ltr">{a.email}</td>
                                <td>
                                  <span
                                    className={`status ${a.role === 'super_admin' ? 'status-audit' : 'status-pending'}`}
                                  >
                                    {formatAdminRoleBadge(a)}
                                  </span>
                                </td>
                                <td style={{ fontSize: 12, maxWidth: 260 }}>
                                  {a.role === 'super_admin' ? (
                                    <span>كافة الملفات والمناطق</span>
                                  ) : (
                                    <div style={{ display: 'grid', gap: 3 }}>
                                      <span>
                                        {a.permissions && a.permissions.length > 0
                                          ? a.permissions
                                              .map((p) => ADMIN_PERMISSION_META[p]?.label || p)
                                              .join(' · ')
                                          : 'صلاحيات إدارة كاملة'}
                                      </span>
                                      <small className="muted">
                                        النطاق:{' '}
                                        {a.assignedAreas && a.assignedAreas.length > 0
                                          ? a.assignedAreas.join('، ')
                                          : 'كل المناطق'}
                                      </small>
                                    </div>
                                  )}
                                </td>
                                <td>
                                  {sessionPass ? (
                                    <div className="code-chip-wrap">
                                      <span dir="ltr" className="code-chip tabular-nums">
                                        {isRevealed ? sessionPass : '••••••'}
                                      </span>
                                      <button
                                        type="button"
                                        className="btn btn-light"
                                        style={{ padding: '4px 7px', fontSize: 11 }}
                                        onClick={() =>
                                          setRevealedAdminCodeIds((prev) => ({
                                            ...prev,
                                            [a.uid]: !prev[a.uid],
                                          }))
                                        }
                                        title={isRevealed ? 'إخفاء الرمز' : 'عرض الرمز'}
                                      >
                                        {isRevealed ? <EyeOff size={12} /> : <Eye size={12} />}
                                      </button>
                                      <button
                                        type="button"
                                        className="btn btn-gold"
                                        style={{ padding: '4px 7px', fontSize: 11 }}
                                        onClick={() => {
                                          void navigator.clipboard
                                            .writeText(sessionPass)
                                            .then(() =>
                                              onNotice(`تم نسخ رمز ${formatAdminRoleBadge(a)} (${a.fullName}).`),
                                            )
                                            .catch(() => undefined);
                                        }}
                                        title="نسخ الرمز"
                                      >
                                        <Copy size={12} />
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      className="btn btn-light"
                                      style={{ padding: '5px 9px', fontSize: 11 }}
                                      onClick={() => handleOpenInspectAdminCode(a)}
                                    >
                                      <Eye size={12} />
                                      عرض / تعيين الرمز
                                    </button>
                                  )}
                                </td>
                                <td>
                                  <span
                                    className={`status ${a.active ? 'status-ok' : 'status-bad'}`}
                                  >
                                    {a.active ? 'فعال' : 'موقوف'}
                                  </span>
                                </td>
                                {isSuperAdminProfile(admin) && (
                                  <td>
                                    {a.uid !== admin.uid ? (
                                      <div className="editor-actions" style={{ marginTop: 0 }}>
                                        <button
                                          type="button"
                                          className="btn btn-light"
                                          style={{ padding: '6px 9px', fontSize: 11 }}
                                          onClick={() =>
                                            setEditingAdminAccess({
                                              target: a,
                                              fullName: a.fullName,
                                              role: a.role,
                                              roleLabel: a.roleLabel || '',
                                              permissions:
                                                a.permissions ??
                                                ALL_ADMIN_PERMISSIONS.filter((k) => k !== 'audit_logs'),
                                              assignedAreas: a.assignedAreas ?? [],
                                              customAreaInput: '',
                                              active: a.active,
                                            })
                                          }
                                        >
                                          <UserCog size={13} />
                                          الصلاحيات
                                        </button>
                                        <button
                                          type="button"
                                          className="btn btn-light"
                                          style={{ padding: '6px 9px', fontSize: 11 }}
                                          onClick={() => void handleToggleAdminActive(a)}
                                        >
                                          {a.active ? 'إيقاف' : 'تفعيل'}
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="muted">الحساب الحالي</span>
                                    )}
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
                </motion.div>
              </AnimatePresence>
            </>
          )}

          {/* -------------------- AUDIT LOGS TAB -------------------- */}
          {tab === 'audit_logs' && (
            <>
              <div className="admin-title">
                <div>
                  <h2>سجل النشاط والرقابة الإدارية ({filteredAuditLogs.length.toLocaleString('ar-IQ')})</h2>
                  <p className="muted" style={{ margin: '4px 0 0', fontSize: 12.5 }}>
                    سجل غير قابل للتعديل يوثق بدقة كل حركة أو تعديل قام به أي مدير أو مشرف فرعي مع الوقت والمستهدف والنطاق.
                  </p>
                </div>
                <div className="editor-actions">
                  <button
                    type="button"
                    className="btn btn-gold"
                    onClick={exportAuditLogsExcel}
                  >
                    <FileSpreadsheet size={15} />
                    تصدير السجل إكسل
                  </button>
                  <button
                    type="button"
                    className="btn btn-light"
                    onClick={() => void refreshAuditLogs()}
                    disabled={loadingAuditLogs}
                  >
                    <RefreshCw size={15} />
                    {loadingAuditLogs ? 'جارٍ التحديث…' : 'تحديث السجل'}
                  </button>
                </div>
              </div>

              <div className="filter-bar">
                <div className="filter-search">
                  <Search size={15} />
                  <input
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    placeholder="ابحث باسم المشرف، المستهدف، أو تفاصيل التعديل..."
                  />
                </div>
                <select
                  value={auditActorFilter}
                  onChange={(e) => setAuditActorFilter(e.target.value)}
                >
                  <option value="ALL">جميع المشرفين</option>
                  {adminsList.map((a) => (
                    <option key={a.uid} value={a.uid}>
                      {a.fullName} ({formatAdminRoleBadge(a)})
                    </option>
                  ))}
                </select>
                <select
                  value={auditGroupFilter}
                  onChange={(e) => setAuditGroupFilter(e.target.value)}
                >
                  <option value="ALL">كل أنواع النشاط</option>
                  <option value="requests">الطلبات والأرشفة</option>
                  <option value="citizens">المواطنون والتسجيل</option>
                  <option value="notifications">الإشعارات الرسمية</option>
                  <option value="content">الخدمات والأخبار والاستعلامات</option>
                  <option value="settings">الصلاحيات والإعدادات</option>
                </select>
              </div>

              {filteredAuditLogs.length === 0 ? (
                <div className="empty-state">
                  <Activity size={32} />
                  <p>لا توجد حركات مسجلة في سجل النشاط مطابقة لخيارات البحث الحالية.</p>
                </div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>التاريخ والوقت</th>
                        <th>المشرف / المنفّذ</th>
                        <th>نوع الإجراء</th>
                        <th>السجل المستهدف</th>
                        <th>النطاق</th>
                        <th>التفاصيل الكاملة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredAuditLogs.map((log) => {
                        const meta = AUDIT_ACTION_LABELS[log.actionType];
                        return (
                          <tr key={log.id}>
                            <td className="tabular-nums" style={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                              {new Date(log.createdAt).toLocaleString('ar-IQ')}
                            </td>
                            <td>
                              <div style={{ display: 'grid', gap: 2 }}>
                                <b>{log.actorName}</b>
                                <small className="muted">
                                  {formatAdminRoleBadge({ role: log.actorRole })}
                                </small>
                              </div>
                            </td>
                            <td>
                              <span className="status status-audit">
                                {meta?.label || log.actionType}
                              </span>
                            </td>
                            <td className="font-bold">{log.targetLabel}</td>
                            <td style={{ fontSize: 12 }}>
                              {log.areaTag || 'كل المناطق'}
                            </td>
                            <td style={{ fontSize: 12.5, lineHeight: 1.65 }}>
                              {log.details}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {/* -------------------- NOTIFICATIONS TAB -------------------- */}
          {tab === 'notifications' && (
            <AdminNotificationsTab
              admin={admin}
              citizens={scopedCitizens}
              onAuditLogged={(entry) =>
                setAuditLogs((prev) => [entry, ...prev])
              }
              onNotice={onNotice}
            />
          )}
            </motion.div>
          </AnimatePresence>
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
                <span>ملاحظات الإدارة (تظهر للمواطن في ملفه وتُرسل معه في الإشعار)</span>
                <textarea
                  rows={3}
                  value={activeRequestNotes}
                  onChange={(e) => setActiveRequestNotes(e.target.value)}
                  placeholder="أضف ملاحظة حول حالة الطلب..."
                />
              </label>

              <label className="checkline">
                <input
                  type="checkbox"
                  checked={notifyOnSave}
                  onChange={(e) => setNotifyOnSave(e.target.checked)}
                />
                <BellRing size={15} />
                <span>
                  إرسال إشعار صوتي تلقائي لهاتف المواطن عند تغيير الحالة أو حفظ الملاحظات (يصل حتى عند قفل الشاشة)
                </span>
              </label>

              <div className="editor-actions" style={{ justifyContent: 'space-between' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleSaveRequestNotes()}
                  disabled={savingReqNotes}
                >
                  <Send size={15} />
                  {savingReqNotes
                    ? 'جارٍ الحفظ والإرسال…'
                    : notifyOnSave
                      ? 'حفظ الملاحظات وإرسال إشعار صوتي للمواطن'
                      : 'حفظ الملاحظات'}
                </button>

                {activeRequest.status !== 'مكتمل' && (
                  <button
                    type="button"
                    className="btn btn-gold"
                    onClick={() =>
                      void handleStatusChange(activeRequest, 'مكتمل', activeRequestNotes)
                    }
                  >
                    <CheckCircle2 size={15} />
                    إكمال الطلب وأرشفته + إشعار المواطن
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Sub-Admin Permissions & Area Scope Modal */}
      {editingAdminAccess && (
        <div className="modal-backdrop" onClick={() => setEditingAdminAccess(null)}>
          <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close"
              onClick={() => setEditingAdminAccess(null)}
            >
              <X size={18} />
            </button>
            <span className="kicker">تخصيص الصلاحيات ونطاق المناطق</span>
            <h2>{editingAdminAccess.target.fullName}</h2>
            <p className="muted" dir="ltr" style={{ textAlign: 'right' }}>
              {editingAdminAccess.target.email}
            </p>

            <form onSubmit={handleSaveEditAdminAccess} className="request-form">
              <div className="form-grid-2">
                <label>
                  <span>الاسم الظاهر *</span>
                  <input
                    required
                    value={editingAdminAccess.fullName}
                    onChange={(e) =>
                      setEditingAdminAccess((p) =>
                        p ? { ...p, fullName: e.target.value } : p,
                      )
                    }
                  />
                </label>
                <label>
                  <span>الدور الإداري</span>
                  <select
                    value={editingAdminAccess.role}
                    onChange={(e) =>
                      setEditingAdminAccess((p) =>
                        p
                          ? {
                              ...p,
                              role: e.target.value as AdminRole,
                              permissions:
                                e.target.value === 'super_admin'
                                  ? [...ALL_ADMIN_PERMISSIONS]
                                  : p.permissions,
                            }
                          : p,
                      )
                    }
                  >
                    <option value="sub_admin">مشرف فرعي</option>
                    <option value="admin">مدير</option>
                    <option value="super_admin">مشرف عام</option>
                  </select>
                </label>
              </div>

              {editingAdminAccess.role !== 'super_admin' && (
                <>
                  <label>
                    <span>المسمى التخصصي</span>
                    <input
                      value={editingAdminAccess.roleLabel}
                      onChange={(e) =>
                        setEditingAdminAccess((p) =>
                          p ? { ...p, roleLabel: e.target.value } : p,
                        )
                      }
                      placeholder="مثال: مشرف خدمات · قضاء الشطرة"
                    />
                  </label>

                  <div className="subadmin-perms-box">
                    <div className="subadmin-box-head">
                      <strong>الصلاحيات الممنوحة:</strong>
                    </div>
                    <div className="subadmin-perms-grid">
                      {ALL_ADMIN_PERMISSIONS.map((perm) => {
                        const checked = editingAdminAccess.permissions.includes(perm);
                        return (
                          <label
                            key={perm}
                            className={`subadmin-perm-item ${checked ? 'checked' : ''}`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setEditingAdminAccess((p) =>
                                  p
                                    ? {
                                        ...p,
                                        permissions: checked
                                          ? p.permissions.filter((x) => x !== perm)
                                          : [...p.permissions, perm],
                                      }
                                    : p,
                                )
                              }
                            />
                            <div>
                              <b>{ADMIN_PERMISSION_META[perm].label}</b>
                              <small>{ADMIN_PERMISSION_META[perm].desc}</small>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="subadmin-perms-box">
                    <div className="subadmin-box-head">
                      <strong>
                        <MapPin size={14} /> نطاق المناطق الجغرافية:
                      </strong>
                      {editingAdminAccess.assignedAreas.length > 0 && (
                        <button
                          type="button"
                          className="btn btn-light"
                          style={{ padding: '4px 10px', fontSize: 11 }}
                          onClick={() =>
                            setEditingAdminAccess((p) =>
                              p ? { ...p, assignedAreas: [] } : p,
                            )
                          }
                        >
                          إتاحة كل المناطق
                        </button>
                      )}
                    </div>
                    <div className="subadmin-areas-chips">
                      {AREA_SCOPE_SUGGESTIONS.map((area) => {
                        const active = editingAdminAccess.assignedAreas.includes(area);
                        return (
                          <button
                            key={area}
                            type="button"
                            className={`area-chip-btn ${active ? 'active' : ''}`}
                            onClick={() =>
                              setEditingAdminAccess((p) =>
                                p
                                  ? {
                                      ...p,
                                      assignedAreas: active
                                        ? p.assignedAreas.filter((x) => x !== area)
                                        : [...p.assignedAreas, area],
                                    }
                                  : p,
                              )
                            }
                          >
                            {area}
                          </button>
                        );
                      })}
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                      <input
                        value={editingAdminAccess.customAreaInput}
                        onChange={(e) =>
                          setEditingAdminAccess((p) =>
                            p ? { ...p, customAreaInput: e.target.value } : p,
                          )
                        }
                        placeholder="أضف منطقة أو ناحية مخصصة..."
                      />
                      <button
                        type="button"
                        className="btn btn-outline-dark"
                        style={{ whiteSpace: 'nowrap' }}
                        onClick={() => {
                          const val = editingAdminAccess.customAreaInput.trim();
                          if (!val) return;
                          setEditingAdminAccess((p) =>
                            p
                              ? {
                                  ...p,
                                  assignedAreas: p.assignedAreas.includes(val)
                                    ? p.assignedAreas
                                    : [...p.assignedAreas, val],
                                  customAreaInput: '',
                                }
                              : p,
                          );
                        }}
                      >
                        <Plus size={14} /> إضافة
                      </button>
                    </div>
                  </div>
                </>
              )}

              <button
                type="submit"
                className="btn btn-primary"
                disabled={savingAdminAccess}
              >
                <CheckCircle2 size={16} />
                {savingAdminAccess ? 'جارٍ الحفظ…' : 'حفظ الصلاحيات والنطاق'}
              </button>
            </form>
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
                <span>حالة الحساب</span>
                <select
                  value={editingCitizen.status}
                  onChange={(e) =>
                    setEditingCitizen({
                      ...editingCitizen,
                      status: e.target.value === 'موقوف' ? 'موقوف' : 'فعال',
                    })
                  }
                >
                  <option value="فعال">فعال</option>
                  <option value="موقوف">موقوف</option>
                </select>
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
              <button
                type="submit"
                className="btn btn-primary"
                disabled={savingEditCitizen}
              >
                {savingEditCitizen ? 'جارٍ الحفظ…' : 'حفظ التعديلات'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Approve Citizen Registration & Issue Credentials Modal */}
      {approvingReg && (
        <div className="modal-backdrop" onClick={() => setApprovingReg(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close"
              onClick={() => setApprovingReg(null)}
            >
              <X size={18} />
            </button>
            <span className="kicker">اعتماد طلب تسجيل مواطن جديد</span>
            <h2>تثبيت «تم التسجيل» وإنشاء البروفايل</h2>
            <p className="muted">
              سيتم إنشاء ملف شخصي جديد للمواطن <b>{approvingReg.fullName}</b> وتغيير
              حالة طلبه إلى <b>«تم التسجيل»</b> لتسليمه اليوزر والرمز.
            </p>
            <form onSubmit={handleConfirmApproveRegistration} className="request-form">
              <div className="editor-card" style={{ padding: 12 }}>
                <p style={{ margin: '0 0 4px' }}>
                  <b>اليوزر (رقم الهاتف):</b>{' '}
                  <span dir="ltr" className="tabular-nums">
                    {approvingReg.phone}
                  </span>
                </p>
                <p style={{ margin: 0 }}>
                  <b>رمز الطلب:</b>{' '}
                  <span dir="ltr" className="tabular-nums">
                    {approvingReg.regCode}
                  </span>
                </p>
              </div>

              <label>
                <span>الرمز السري لحساب المواطن *</span>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <div className="password-input-wrap">
                    <input
                      required
                      type={showApprovePassword ? 'text' : 'password'}
                      minLength={6}
                      maxLength={64}
                      value={approvePassword}
                      onChange={(e) => setApprovePassword(e.target.value)}
                      placeholder="أدخل الرمز السري المخصص للمواطن"
                    />
                    <button
                      type="button"
                      className="password-eye-btn"
                      onClick={() => setShowApprovePassword((v) => !v)}
                      title={showApprovePassword ? 'إخفاء الرمز' : 'إظهار الرمز'}
                      aria-label={showApprovePassword ? 'إخفاء الرمز' : 'إظهار الرمز'}
                    >
                      {showApprovePassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  <button
                    type="button"
                    className="btn btn-gold"
                    style={{ whiteSpace: 'nowrap' }}
                    onClick={() => {
                      setShowApprovePassword(true);
                      setApprovePassword(generateNumericPasscode());
                    }}
                  >
                    <Sparkles size={14} />
                    توليد رمز
                  </button>
                </div>
              </label>

              <label>
                <span>ملاحظة تظهر للمواطن مع حالة «تم التسجيل»</span>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={approveAdminNotes}
                  onChange={(e) => setApproveAdminNotes(e.target.value)}
                  placeholder="مثال: تم التسجيل بنجاح. يمكنك الدخول برقم الهاتف والرمز المرسل لك."
                />
              </label>

              {approveError && (
                <div className="login-error-box" role="alert">
                  {approveError}
                </div>
              )}

              <button
                type="submit"
                className="btn btn-gold"
                disabled={approvingSubmitting}
              >
                <UserCheck size={16} />
                {approvingSubmitting
                  ? 'جارٍ إنشاء الحساب…'
                  : 'اعتماد وكتب «تم التسجيل» وتجهيز البيانات'}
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
            <h2>تعيين وعرض رمز دخول المواطن</h2>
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
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <div className="password-input-wrap">
                    <input
                      required
                      type={showResetPassword ? 'text' : 'password'}
                      minLength={6}
                      value={resetNewPass}
                      onChange={(e) => setResetNewPass(e.target.value)}
                      placeholder="أدخل الرمز الجديد للمواطن"
                    />
                    <button
                      type="button"
                      className="password-eye-btn"
                      onClick={() => setShowResetPassword((v) => !v)}
                      title={showResetPassword ? 'إخفاء الرمز' : 'إظهار الرمز'}
                      aria-label={showResetPassword ? 'إخفاء الرمز' : 'إظهار الرمز'}
                    >
                      {showResetPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  <button
                    type="button"
                    className="btn btn-gold"
                    style={{ whiteSpace: 'nowrap' }}
                    onClick={() => {
                      setShowResetPassword(true);
                      setResetNewPass(generateNumericPasscode());
                    }}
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
                {resettingPass ? 'جارٍ التحديث…' : 'حفظ وعرض الرمز الجديد للمواطن'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Inspect / Set Admin or Super Admin Passcode Modal */}
      {inspectingAdminCode && (
        <div
          className="modal-backdrop"
          onClick={() => setInspectingAdminCode(null)}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close"
              onClick={() => setInspectingAdminCode(null)}
            >
              <X size={18} />
            </button>
            <span className="kicker">
              {inspectingAdminCode.role === 'super_admin'
                ? 'بيانات دخول المشرف العام'
                : 'بيانات دخول المدير'}
            </span>
            <h2>{inspectingAdminCode.fullName}</h2>
            <p className="muted">
              اليوزر (البريد الإلكتروني):{' '}
              <b dir="ltr">{inspectingAdminCode.email}</b>
            </p>

            {sessionAdminPasscodes[inspectingAdminCode.uid] ? (
              <div className="result-card" style={{ marginTop: 12 }}>
                <div className="result-head">
                  <strong>الرمز السري المعتمد</strong>
                  <button
                    type="button"
                    className="btn btn-gold"
                    style={{ padding: '6px 10px', fontSize: 12 }}
                    onClick={() => {
                      const code = sessionAdminPasscodes[inspectingAdminCode.uid];
                      const text = `بوابة حركة الصادقون - دخول الإدارة\nالصلاحية: ${inspectingAdminCode.role === 'super_admin' ? 'مشرف عام' : 'مدير'}\nالبريد (اليوزر): ${inspectingAdminCode.email}\nالرمز السري: ${code}`;
                      void navigator.clipboard
                        .writeText(text)
                        .then(() =>
                          onNotice('تم نسخ اليوزر والرمز السري بنجاح.'),
                        )
                        .catch(() => undefined);
                    }}
                  >
                    <Copy size={14} />
                    نسخ اليوزر والرمز
                  </button>
                </div>
                <p className="muted" style={{ marginTop: 8, marginBottom: 0 }}>
                  الرمز السري:{' '}
                  <b dir="ltr" className="code-chip tabular-nums">
                    {sessionAdminPasscodes[inspectingAdminCode.uid]}
                  </b>
                </p>
              </div>
            ) : (
              <div className="editor-card" style={{ marginTop: 12 }}>
                <p className="muted" style={{ margin: 0 }}>
                  نظام المصادقة يشفر الرموز القديمة ولا يخزنها كنص صريح (كما أن
                  حساب Google يعمل بدون كلمة مرور حتى تعيينها).
                </p>

                {inspectingAdminCode.uid === admin?.uid ? (
                  <form
                    onSubmit={handleQuickSetOwnAdminCode}
                    className="request-form"
                    style={{ marginTop: 10 }}
                  >
                    {getCurrentAdminHasPasswordProvider() && (
                      <label>
                        <span>الرمز الحالي (إن وُجد)</span>
                        <input
                          type={showQuickAdminCode ? 'text' : 'password'}
                          value={quickAdminCurrentPass}
                          onChange={(e) => setQuickAdminCurrentPass(e.target.value)}
                          placeholder="أدخل الرمز الحالي لتأكيد التغيير"
                        />
                      </label>
                    )}
                    <label>
                      <span>
                        تعيين وعرض رمز{' '}
                        {inspectingAdminCode.role === 'super_admin'
                          ? 'المشرف العام'
                          : 'المدير'}{' '}
                        الجديد
                      </span>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <div className="password-input-wrap">
                          <input
                            required
                            type={showQuickAdminCode ? 'text' : 'password'}
                            minLength={6}
                            maxLength={64}
                            value={quickAdminCode}
                            onChange={(e) => setQuickAdminCode(e.target.value)}
                            placeholder="6 أحرف أو أرقام على الأقل"
                          />
                          <button
                            type="button"
                            className="password-eye-btn"
                            onClick={() => setShowQuickAdminCode((v) => !v)}
                            title={showQuickAdminCode ? 'إخفاء الرمز' : 'إظهار الرمز'}
                            aria-label={showQuickAdminCode ? 'إخفاء الرمز' : 'إظهار الرمز'}
                          >
                            {showQuickAdminCode ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                        <button
                          type="button"
                          className="btn btn-gold"
                          style={{ whiteSpace: 'nowrap' }}
                          onClick={() => {
                            setShowQuickAdminCode(true);
                            setQuickAdminCode(generateNumericPasscode());
                          }}
                        >
                          <Sparkles size={14} />
                          توليد
                        </button>
                      </div>
                    </label>
                    {quickAdminCodeError && (
                      <div className="login-error-box" role="alert">
                        {quickAdminCodeError}
                      </div>
                    )}
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={savingQuickAdminCode}
                    >
                      <KeyRound size={15} />
                      {savingQuickAdminCode
                        ? 'جارٍ التثبيت…'
                        : 'تثبيت وعرض الرمز الآن'}
                    </button>
                  </form>
                ) : (
                  <div className="editor-actions" style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-gold"
                      onClick={() => void handleSendAdminResetEmail(inspectingAdminCode)}
                    >
                      <KeyRound size={15} />
                      إرسال رابط تعيين رمز إلى البريد الإلكتروني
                    </button>
                  </div>
                )}
              </div>
            )}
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
            <div className="editor-actions no-print" style={{ marginBottom: 12 }}>
              <button
                type="button"
                className="btn btn-gold"
                onClick={() =>
                  handleExportSingleCitizenExcel(viewingSupportersCitizen)
                }
              >
                <Download size={15} />
                تحميل إكسل خاص بهذا المواطن
              </button>
            </div>
            <RoyalSupportersForm citizen={viewingSupportersCitizen} readOnly />
          </div>
        </div>
      )}
    </main>
  );
}
