export type RequestStatus = 'قيد المراجعة' | 'قيد التدقيق' | 'مقبول' | 'مرفوض' | 'مكتمل';

export const REQUEST_STATUSES: RequestStatus[] = [
  'قيد المراجعة',
  'قيد التدقيق',
  'مقبول',
  'مرفوض',
  'مكتمل',
];

export type FieldType = 'text' | 'tel' | 'textarea' | 'number' | 'date' | 'select';

export interface ServiceField {
  key: string;
  name: string;
  type: FieldType;
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export interface PortalService {
  id: string;
  title: string;
  desc: string;
  iconName: string;
  sheetName?: string;
  fields: ServiceField[];
  active: boolean;
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

export type AdminRole = 'super_admin' | 'admin' | 'sub_admin';

export type AdminPermission =
  | 'stats'
  | 'requests'
  | 'citizens'
  | 'notifications'
  | 'services'
  | 'inquiries'
  | 'news'
  | 'sections'
  | 'settings'
  | 'audit_logs';

export const ALL_ADMIN_PERMISSIONS: AdminPermission[] = [
  'stats',
  'requests',
  'citizens',
  'notifications',
  'services',
  'inquiries',
  'news',
  'sections',
  'settings',
  'audit_logs',
];

export interface AdminProfile {
  uid: string;
  email: string;
  fullName: string;
  role: AdminRole;
  roleLabel?: string;
  permissions?: AdminPermission[];
  assignedAreas?: string[];
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type AuditActionType =
  | 'request_status'
  | 'request_notes'
  | 'citizen_create'
  | 'citizen_edit'
  | 'citizen_delete'
  | 'citizen_reset_code'
  | 'registration_approve'
  | 'registration_reject'
  | 'registration_delete'
  | 'notification_send'
  | 'notification_delete'
  | 'service_save'
  | 'service_delete'
  | 'news_save'
  | 'news_delete'
  | 'section_save'
  | 'section_delete'
  | 'inquiry_save'
  | 'inquiry_delete'
  | 'inquiry_record_save'
  | 'inquiry_record_delete'
  | 'stat_widget_save'
  | 'stat_widget_delete'
  | 'admin_create'
  | 'admin_update'
  | 'settings_update';

export interface AdminAuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  actorRole: AdminRole;
  actionType: AuditActionType;
  targetCollection: string;
  targetId: string;
  targetLabel: string;
  details: string;
  areaTag?: string;
  createdAt: string;
}

export type VoterCardStatus = 'محدثة' | 'غير محدثة' | 'لا توجد';

export interface SupportersFormSubmission {
  fullName: string;
  motherName: string;
  birthYear: string;
  phone: string;
  altPhone: string;
  governorate: string;
  district: string;
  address: string;
  nearestPoint: string;
  occupation: string;
  education: string;
  voterCardStatus: VoterCardStatus;
  voterCenterName: string;
  familySupportersCount: string;
  notes: string;
  submittedAt: string;
}

export interface CitizenProfile {
  uid: string;
  phone: string;
  fullName: string;
  motherName: string;
  address: string;
  occupation: string;
  education: string;
  notes: string;
  status: 'فعال' | 'موقوف';
  createdBy?: string;
  supportersForm?: SupportersFormSubmission;
  notificationsEnabled?: boolean;
  notificationsOptInAt?: string;
  photoUrl?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type CitizenRegistrationStatus = 'قيد المراجعة' | 'تم التسجيل' | 'مرفوض';

export interface CitizenRegistrationRequest {
  id: string;
  regCode: string;
  fullName: string;
  motherName: string;
  phone: string;
  address: string;
  occupation: string;
  education: string;
  notes: string;
  status: CitizenRegistrationStatus;
  adminNotes: string;
  citizenUid: string | null;
  trackerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface CitizenRegistrationTrackerResult {
  regId: string;
  regCode: string;
  status: CitizenRegistrationStatus;
  adminNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface PortalRequest {
  id: string;
  requestCode: string;
  serviceId: string;
  serviceTitle: string;
  applicantName: string;
  phone: string;
  citizenUid: string | null;
  fields: Record<string, string>;
  status: RequestStatus;
  adminNotes: string;
  trackerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface RequestTrackerResult {
  requestId: string;
  requestCode: string;
  serviceId: string;
  serviceTitle: string;
  status: RequestStatus;
  createdAt: string;
  updatedAt: string;
  source: 'firebase' | 'sheets';
}

export interface NewsItem {
  id: string;
  title: string;
  body: string;
  date: string;
  image: string;
  ticker: boolean;
  published: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface PortalSection {
  id: string;
  title: string;
  description: string;
  items: string[];
  order: number;
  published: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface DashboardStatsConfig {
  showTotalRequests: boolean;
  showPendingRequests: boolean;
  showApprovedRequests: boolean;
  showRejectedRequests: boolean;
  showActiveCitizens: boolean;
  showSuspendedCitizens: boolean;
  showSupportersForms: boolean;
  showActiveServices: boolean;
  showNewsAndSections: boolean;
}

export type StatWidgetSourceType = 'google_sheet_count' | 'pinned_sheet_count';
export type StatWidgetCountMode = 'all_rows' | 'without_shortage' | 'with_shortage';
export type StatWidgetAccent = 'emerald' | 'gold' | 'amber' | 'crimson';

export interface StatWidget {
  id: string;
  title: string;
  subtitle: string;
  sourceType: StatWidgetSourceType;
  spreadsheetId: string;
  sheetName: string;
  countMode: StatWidgetCountMode;
  shortageColumn: string;
  accent: StatWidgetAccent;
  active: boolean;
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface PortalSettingsPublic {
  title: string;
  subtitle: string;
  regionLabel: string;
  heroEyebrow: string;
  heroDescription: string;
  servicesKicker: string;
  servicesHeading: string;
  servicesDescription: string;
  servicesHomeCount: number;
  requestPrefix: string;
  sheetsInquiryEnabled: boolean;
  logoUrl: string;
  chantEnabled: boolean;
  chantButtonLabel: string;
  chantTitle: string;
  chantSubtitle: string;
  chantAudioUrl: string;
  chantHasStoredAudio: boolean;
  chantAudioMime: string;
  chantChunkCount: number;
  chantAudioVersion: number;
  chantPopMastering: boolean;
  vapidPublicKey?: string;
  updatedAt?: string;
}

export interface PortalSettingsIntegration extends PortalSettingsPublic {
  sheetsEndpointUrl: string;
  statsConfig: DashboardStatsConfig;
}

export type InquiryType = 'sheets_phone' | 'firebase_phone' | 'request_code';

export interface PortalInquiry {
  id: string;
  title: string;
  description: string;
  type: InquiryType;
  iconName: string;
  spreadsheetId?: string;
  sheetName?: string;
  shortageColumn?: string;
  appsScriptUrl?: string;
  active: boolean;
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface InquiryRecord {
  id: string;
  inquiryId: string;
  fullName: string;
  phone: string;
  motherName: string;
  address: string;
  shortage: string;
  education?: string;
  maritalStatus?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CitizenSheetLookupResult {
  inquiryId: string;
  inquiryTitle: string;
  fullName: string;
  phone: string;
  motherName: string;
  address: string;
  shortage: string;
  hasShortage: boolean;
  education?: string;
  maritalStatus?: string;
  serialNumber?: string;
  source: 'sheets' | 'firebase';
}

export type NotificationCategory =
  | 'appointments'
  | 'new_registration'
  | 'land_plots'
  | 'general_services'
  | 'urgent';

export interface PortalNotification {
  id: string;
  title: string;
  body: string;
  category: NotificationCategory;
  imageUrl: string;
  targetMode: 'all' | 'citizen';
  targetCitizenUid: string;
  targetCitizenName: string;
  playSound: boolean;
  createdBy: string;
  createdByName: string;
  sentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CitizenPushSubscription {
  id: string;
  citizenUid: string;
  citizenName: string;
  citizenPhone: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string;
  createdAt: string;
  updatedAt: string;
}

