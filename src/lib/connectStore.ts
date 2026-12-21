import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  BlockedUserRecord,
  ClassroomMemberRecord,
  ClassroomRecord,
  ClassScheduleRecord,
  CommunityCommentRecord,
  CommunityPostRecord,
  CommunityPostType,
  CommunityRecord,
  ConnectAgeGroup,
  ConnectMessageRecord,
  ConnectMessageType,
  ConnectNotificationPrefs,
  ConnectNotificationRecord,
  ConnectNotificationType,
  ConnectRole,
  ConnectSection,
  ConnectUserProfile,
  ConversationMemberRecord,
  ConversationRecord,
  ConversationType,
  GroupMemberRecord,
  LiveMeetingRecord,
  MeetingAttendanceRecord,
  SafetyReportRecord,
  StudyGroupRecord,
  TeacherAnnouncementRecord,
  UserPermissionsRecord,
} from '../types/connect';

export const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'scarvex',
  'scarvex_ai',
  'scarvex_edu',
  'support',
  'moderator',
  'mod',
  'system',
  'root',
  'staff',
  'official',
  'teacher',
  'student',
  'security',
  'privacy',
  'help',
  'connect',
  'live',
]);

export const DEFAULT_NOTIF_PREFS: ConnectNotificationPrefs = {
  messages: true,
  classInvites: true,
  scheduledClasses: true,
  classReminders: true,
  teacherAnnouncements: true,
  groupInvites: true,
  repliesAndMentions: true,
  assignments: true,
  communityActivity: true,
  browserPush: false,
};

export const USERNAME_CHANGE_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

export function makeConnectId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function generateMeetingCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = () =>
    Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `SCX-${seg()}-${seg()}`;
}

export function generateJoinCode(prefix = 'CLS'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `${prefix}-${seg}`;
}

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'seconds' in (val as Record<string, unknown>)) {
    return Number((val as { seconds: number }).seconds) * 1000;
  }
  return Date.now();
}

export async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with your SCARVEX account first.');
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

// ============================================================================
// BACKEND API HELPERS (Verified JWT Auth)
// ============================================================================
export async function fetchServerWhoAmI(): Promise<{
  uid: string;
  name: string;
  emailVerified: boolean;
  isAdmin: boolean;
  teacherCodeConfigured: boolean;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/connect/auth/whoami', { headers });
  if (!res.ok) throw new Error('Unable to verify account role.');
  return (await res.json()) as {
    uid: string;
    name: string;
    emailVerified: boolean;
    isAdmin: boolean;
    teacherCodeConfigured: boolean;
  };
}

export async function fetchWebRtcConfig(): Promise<{
  iceServers: RTCIceServer[];
  sfuProvider: string;
  livekitUrl: string | null;
  wsPath: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/connect/webrtc/config', { headers });
  if (!res.ok) {
    return {
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      sfuProvider: 'webrtc-mesh-signaling',
      livekitUrl: null,
      wsPath: '/ws/connect',
    };
  }
  return (await res.json()) as {
    iceServers: RTCIceServer[];
    sfuProvider: string;
    livekitUrl: string | null;
    wsPath: string;
  };
}

export async function checkMessageSafetyServer(
  text: string,
  isMinor: boolean,
): Promise<{ allowed: boolean; flagged: boolean; reason?: string; sanitizedText: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/connect/safety/check', {
    method: 'POST',
    headers,
    body: JSON.stringify({ text, isMinor }),
  });
  if (res.status === 429) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    return { allowed: false, flagged: true, reason: body.error || 'Rate limit reached.', sanitizedText: '' };
  }
  if (!res.ok) {
    return { allowed: true, flagged: false, sanitizedText: text.trim() };
  }
  return (await res.json()) as {
    allowed: boolean;
    flagged: boolean;
    reason?: string;
    sanitizedText: string;
  };
}

export async function uploadConnectFile(params: {
  fileName: string;
  mimeType: string;
  base64: string;
  category: 'avatar' | 'cover' | 'attachment' | 'voice' | 'resource';
}): Promise<{ fileId: string; url: string; fileName: string; mimeType: string; sizeBytes: number }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/connect/uploads', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    fileId?: string;
    url?: string;
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
    error?: string;
  };
  if (!res.ok || !data.url || !data.fileId) {
    throw new Error(data.error || 'Upload failed.');
  }
  return {
    fileId: data.fileId,
    url: data.url,
    fileName: data.fileName || params.fileName,
    mimeType: data.mimeType || params.mimeType,
    sizeBytes: data.sizeBytes || 0,
  };
}

export async function verifyTeacherInstitutionalCode(code: string): Promise<{
  verified: boolean;
  role?: string;
  message?: string;
  error?: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/connect/teacher/verify-code', {
    method: 'POST',
    headers,
    body: JSON.stringify({ code }),
  });
  return (await res.json()) as { verified: boolean; role?: string; message?: string; error?: string };
}

// ============================================================================
// 1. PROFILE & USERNAME MANAGEMENT (Zero-PII + Minor Safety Defaults)
// ============================================================================
export function validateUsernameFormat(raw: string): { valid: boolean; normalized: string; error?: string } {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (trimmed.length < 3 || trimmed.length > 24) {
    return { valid: false, normalized: lower, error: 'Username must be 3 to 24 characters.' };
  }
  if (!/^[a-zA-Z0-9_]{3,24}$/.test(trimmed)) {
    return { valid: false, normalized: lower, error: 'Only letters, numbers, and underscores (_) are allowed.' };
  }
  if (RESERVED_USERNAMES.has(lower)) {
    return { valid: false, normalized: lower, error: 'This username is reserved by SCARVEX.' };
  }
  return { valid: true, normalized: lower };
}

export async function checkUsernameAvailability(
  rawUsername: string,
  currentUid: string,
): Promise<{ available: boolean; reason?: string; normalized: string }> {
  const check = validateUsernameFormat(rawUsername);
  if (!check.valid) {
    return { available: false, reason: check.error, normalized: check.normalized };
  }
  try {
    const snap = await getDoc(doc(db, 'usernames', check.normalized));
    if (!snap.exists()) return { available: true, normalized: check.normalized };
    const data = snap.data() as { ownerId?: string };
    if (data.ownerId === currentUid) return { available: true, normalized: check.normalized };
    return { available: false, reason: 'This username is already taken.', normalized: check.normalized };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `usernames/${check.normalized}`);
  }
}

export async function ensureConnectProfileAndPermissions(params: {
  uid: string;
  fullName: string;
  ageGroup: ConnectAgeGroup;
  guardianApproved: boolean;
  isAdmin: boolean;
  xp: number;
  streakDays: number;
  badgeCount: number;
  certificateCount: number;
  preferredLanguage: string;
  preferredPortalRole?: 'student' | 'teacher';
  institutionName?: string;
}): Promise<{ profile: ConnectUserProfile; permissions: UserPermissionsRecord }> {
  const isMinor = params.ageGroup !== '18_plus';
  const permRef = doc(db, 'user_permissions', params.uid);
  const profRef = doc(db, 'user_profiles', params.uid);

  let permissions: UserPermissionsRecord;
  try {
    const permSnap = await getDoc(permRef);
    if (permSnap.exists()) {
      const d = permSnap.data();
      let parsedPrefs = DEFAULT_NOTIF_PREFS;
      try {
        if (typeof d.notifPrefsJson === 'string') {
          parsedPrefs = { ...DEFAULT_NOTIF_PREFS, ...(JSON.parse(d.notifPrefsJson) as Partial<ConnectNotificationPrefs>) };
        }
      } catch {
        // default
      }
      permissions = {
        userId: params.uid,
        role: params.isAdmin ? 'admin' : ((d.role as ConnectRole) || 'student'),
        verifiedTeacher: params.isAdmin ? true : Boolean(d.verifiedTeacher),
        teacherVerificationStatus: params.isAdmin
          ? 'approved'
          : ((d.teacherVerificationStatus as UserPermissionsRecord['teacherVerificationStatus']) || 'none'),
        institutionName: String(d.institutionName || ''),
        teacherNote: String(d.teacherNote || ''),
        canCreateClassrooms: params.isAdmin ? true : Boolean(d.canCreateClassrooms),
        canStartLiveClasses: params.isAdmin ? true : Boolean(d.canStartLiveClasses),
        canSendDirectMessages: Boolean(d.canSendDirectMessages ?? true),
        canJoinPublicCommunities: Boolean(d.canJoinPublicCommunities ?? !isMinor),
        ageGroup: (d.ageGroup as ConnectAgeGroup) || params.ageGroup,
        guardianApproved: Boolean(d.guardianApproved ?? params.guardianApproved),
        quietHoursEnabled: Boolean(d.quietHoursEnabled ?? false),
        quietHoursStart: String(d.quietHoursStart || '22:00'),
        quietHoursEnd: String(d.quietHoursEnd || '07:00'),
        notifPrefs: parsedPrefs,
        updatedAtMs: tsToMs(d.updatedAt),
      };
    } else {
      const wantsTeacherPortal = params.preferredPortalRole === 'teacher';
      const initPerm = {
        userId: params.uid,
        role: params.isAdmin ? 'admin' : 'student',
        verifiedTeacher: params.isAdmin,
        teacherVerificationStatus: params.isAdmin
          ? 'approved'
          : wantsTeacherPortal
            ? 'pending'
            : 'none',
        institutionName: (params.institutionName || '').trim().slice(0, 120),
        teacherNote: wantsTeacherPortal ? 'Registered via SCARVEX Teacher Login Portal' : '',
        canCreateClassrooms: params.isAdmin,
        canStartLiveClasses: params.isAdmin,
        canSendDirectMessages: !isMinor || params.guardianApproved,
        canJoinPublicCommunities: !isMinor || params.guardianApproved,
        ageGroup: params.ageGroup,
        guardianApproved: params.guardianApproved,
        quietHoursEnabled: false,
        quietHoursStart: '22:00',
        quietHoursEnd: '07:00',
        notifPrefsJson: JSON.stringify(DEFAULT_NOTIF_PREFS),
        updatedAt: serverTimestamp(),
      };
      await setDoc(permRef, initPerm);
      permissions = {
        ...initPerm,
        role: initPerm.role as ConnectRole,
        teacherVerificationStatus: initPerm.teacherVerificationStatus as UserPermissionsRecord['teacherVerificationStatus'],
        notifPrefs: DEFAULT_NOTIF_PREFS,
        updatedAtMs: Date.now(),
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `user_permissions/${params.uid}`);
  }

  let profile: ConnectUserProfile;
  try {
    const profSnap = await getDoc(profRef);
    if (profSnap.exists()) {
      const d = profSnap.data();
      profile = {
        userId: params.uid,
        fullName: String(d.fullName || params.fullName || 'Scholar'),
        username: String(d.username || `scholar_${params.uid.slice(0, 6).toLowerCase()}`),
        usernameLower: String(d.usernameLower || `scholar_${params.uid.slice(0, 6).toLowerCase()}`),
        avatarUrl: String(d.avatarUrl || ''),
        coverUrl: String(d.coverUrl || ''),
        bio: String(d.bio || ''),
        subjects: Array.isArray(d.subjects) ? (d.subjects as string[]) : [],
        educationLevel: String(d.educationLevel || ''),
        institution: String(d.institution || ''),
        preferredLanguages: Array.isArray(d.preferredLanguages) ? (d.preferredLanguages as string[]) : [params.preferredLanguage || 'English'],
        learningInterests: Array.isArray(d.learningInterests) ? (d.learningInterests as string[]) : [],
        visibility: (d.visibility as ConnectUserProfile['visibility']) || (isMinor ? 'private' : 'classmates'),
        allowDirectMessagesFrom:
          (d.allowDirectMessagesFrom as ConnectUserProfile['allowDirectMessagesFrom']) ||
          (isMinor ? 'teachers_only' : 'classmates'),
        discoverable: Boolean(d.discoverable ?? !isMinor),
        role: permissions.role,
        verifiedTeacher: permissions.verifiedTeacher,
        isMinor: Boolean(d.isMinor ?? isMinor),
        guardianApproved: Boolean(d.guardianApproved ?? params.guardianApproved),
        xp: Number(d.xp ?? params.xp) || 0,
        streakDays: Number(d.streakDays ?? params.streakDays) || 0,
        badgeCount: Number(d.badgeCount ?? params.badgeCount) || 0,
        certificateCount: Number(d.certificateCount ?? params.certificateCount) || 0,
        usernameChangedAtMs: Number(d.usernameChangedAtMs ?? 0) || 0,
        createdAtMs: tsToMs(d.createdAt),
        updatedAtMs: tsToMs(d.updatedAt),
      };
    } else {
      const baseSlug = (params.fullName || 'scholar')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 14) || 'scholar';
      let candidate = `${baseSlug}_${params.uid.slice(0, 5).toLowerCase()}`.slice(0, 24);
      if (RESERVED_USERNAMES.has(candidate) || candidate.length < 3) {
        candidate = `learner_${params.uid.slice(0, 8).toLowerCase()}`;
      }
      const unameCheck = await checkUsernameAvailability(candidate, params.uid);
      if (!unameCheck.available) {
        candidate = `scx_${Math.random().toString(36).slice(2, 10)}`;
      }

      const initProfile = {
        userId: params.uid,
        fullName: (params.fullName || 'SCARVEX Scholar').slice(0, 100),
        username: candidate,
        usernameLower: candidate.toLowerCase(),
        avatarUrl: '',
        coverUrl: '',
        bio: '',
        subjects: ['Mathematics', 'Science'],
        educationLevel: 'High School',
        institution: '',
        preferredLanguages: [params.preferredLanguage || 'English'],
        learningInterests: ['Problem Solving'],
        visibility: isMinor ? 'private' : 'classmates',
        allowDirectMessagesFrom: isMinor ? 'teachers_only' : 'classmates',
        discoverable: !isMinor,
        role: permissions.role,
        verifiedTeacher: permissions.verifiedTeacher,
        isMinor,
        guardianApproved: params.guardianApproved,
        xp: Math.max(0, Math.round(params.xp || 0)),
        streakDays: Math.max(0, Math.round(params.streakDays || 0)),
        badgeCount: Math.max(0, Math.round(params.badgeCount || 0)),
        certificateCount: Math.max(0, Math.round(params.certificateCount || 0)),
        usernameChangedAtMs: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const batch = writeBatch(db);
      batch.set(doc(db, 'usernames', initProfile.usernameLower), {
        usernameLower: initProfile.usernameLower,
        ownerId: params.uid,
        createdAt: serverTimestamp(),
      });
      batch.set(profRef, initProfile);
      await batch.commit();

      profile = {
        ...initProfile,
        visibility: initProfile.visibility as ConnectUserProfile['visibility'],
        allowDirectMessagesFrom: initProfile.allowDirectMessagesFrom as ConnectUserProfile['allowDirectMessagesFrom'],
        role: initProfile.role as ConnectRole,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `user_profiles/${params.uid}`);
  }

  return { profile, permissions };
}

export async function updateConnectProfile(
  uid: string,
  currentProfile: ConnectUserProfile,
  patch: Partial<ConnectUserProfile>,
): Promise<ConnectUserProfile> {
  const nextUsername = (patch.username ?? currentProfile.username).trim();
  const nextUsernameLower = nextUsername.toLowerCase();
  const usernameChanged = nextUsernameLower !== currentProfile.usernameLower;

  if (usernameChanged) {
    if (
      currentProfile.usernameChangedAtMs > 0 &&
      Date.now() - currentProfile.usernameChangedAtMs < USERNAME_CHANGE_COOLDOWN_MS
    ) {
      const daysLeft = Math.ceil(
        (USERNAME_CHANGE_COOLDOWN_MS - (Date.now() - currentProfile.usernameChangedAtMs)) / 86_400_000,
      );
      throw new Error(`You can change your username again in ${daysLeft} day(s).`);
    }
    const avail = await checkUsernameAvailability(nextUsername, uid);
    if (!avail.available) {
      throw new Error(avail.reason || 'Username unavailable.');
    }
  }

  const isMinor = patch.isMinor ?? currentProfile.isMinor;
  const visibility = isMinor && !(patch.guardianApproved ?? currentProfile.guardianApproved)
    ? 'private'
    : (patch.visibility ?? currentProfile.visibility);
  const discoverable = isMinor && !(patch.guardianApproved ?? currentProfile.guardianApproved)
    ? false
    : (patch.discoverable ?? currentProfile.discoverable);
  const allowDirectMessagesFrom = isMinor && !(patch.guardianApproved ?? currentProfile.guardianApproved)
    ? 'teachers_only'
    : (patch.allowDirectMessagesFrom ?? currentProfile.allowDirectMessagesFrom);

  const updates = {
    fullName: (patch.fullName ?? currentProfile.fullName).trim().slice(0, 100) || currentProfile.fullName,
    username: nextUsername,
    usernameLower: nextUsernameLower,
    avatarUrl: (patch.avatarUrl ?? currentProfile.avatarUrl).slice(0, 500),
    coverUrl: (patch.coverUrl ?? currentProfile.coverUrl).slice(0, 500),
    bio: (patch.bio ?? currentProfile.bio).trim().slice(0, 500),
    subjects: (patch.subjects ?? currentProfile.subjects).slice(0, 15),
    educationLevel: (patch.educationLevel ?? currentProfile.educationLevel).trim().slice(0, 80),
    institution: (patch.institution ?? currentProfile.institution).trim().slice(0, 120),
    preferredLanguages: (patch.preferredLanguages ?? currentProfile.preferredLanguages).slice(0, 8),
    learningInterests: (patch.learningInterests ?? currentProfile.learningInterests).slice(0, 15),
    visibility,
    allowDirectMessagesFrom,
    discoverable,
    isMinor,
    guardianApproved: patch.guardianApproved ?? currentProfile.guardianApproved,
    xp: Math.max(0, Math.round(patch.xp ?? currentProfile.xp)),
    streakDays: Math.max(0, Math.round(patch.streakDays ?? currentProfile.streakDays)),
    badgeCount: Math.max(0, Math.round(patch.badgeCount ?? currentProfile.badgeCount)),
    certificateCount: Math.max(0, Math.round(patch.certificateCount ?? currentProfile.certificateCount)),
    usernameChangedAtMs: usernameChanged ? Date.now() : currentProfile.usernameChangedAtMs,
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    if (usernameChanged) {
      batch.set(doc(db, 'usernames', nextUsernameLower), {
        usernameLower: nextUsernameLower,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
      if (currentProfile.usernameLower && currentProfile.usernameLower !== nextUsernameLower) {
        batch.delete(doc(db, 'usernames', currentProfile.usernameLower));
      }
    }
    batch.update(doc(db, 'user_profiles', uid), updates);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `user_profiles/${uid}`);
  }

  return {
    ...currentProfile,
    ...updates,
    updatedAtMs: Date.now(),
  };
}

export async function updateUserPermissionsSelf(
  uid: string,
  patch: Partial<{
    teacherVerificationStatus: 'none' | 'pending';
    institutionName: string;
    teacherNote: string;
    canSendDirectMessages: boolean;
    canJoinPublicCommunities: boolean;
    ageGroup: ConnectAgeGroup;
    guardianApproved: boolean;
    quietHoursEnabled: boolean;
    quietHoursStart: string;
    quietHoursEnd: string;
    notifPrefs: ConnectNotificationPrefs;
  }>,
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.teacherVerificationStatus) payload.teacherVerificationStatus = patch.teacherVerificationStatus;
  if (patch.institutionName !== undefined) payload.institutionName = patch.institutionName.trim().slice(0, 120);
  if (patch.teacherNote !== undefined) payload.teacherNote = patch.teacherNote.trim().slice(0, 400);
  if (patch.canSendDirectMessages !== undefined) payload.canSendDirectMessages = patch.canSendDirectMessages;
  if (patch.canJoinPublicCommunities !== undefined) payload.canJoinPublicCommunities = patch.canJoinPublicCommunities;
  if (patch.ageGroup) payload.ageGroup = patch.ageGroup;
  if (patch.guardianApproved !== undefined) payload.guardianApproved = patch.guardianApproved;
  if (patch.quietHoursEnabled !== undefined) payload.quietHoursEnabled = patch.quietHoursEnabled;
  if (patch.quietHoursStart !== undefined) payload.quietHoursStart = patch.quietHoursStart.slice(0, 8);
  if (patch.quietHoursEnd !== undefined) payload.quietHoursEnd = patch.quietHoursEnd.slice(0, 8);
  if (patch.notifPrefs) payload.notifPrefsJson = JSON.stringify(patch.notifPrefs);

  try {
    await updateDoc(doc(db, 'user_permissions', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `user_permissions/${uid}`);
  }
}

export async function adminApproveTeacherRole(
  targetUid: string,
  approve: boolean,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'user_permissions', targetUid), {
      role: approve ? 'teacher' : 'student',
      verifiedTeacher: approve,
      teacherVerificationStatus: approve ? 'approved' : 'revoked',
      canCreateClassrooms: approve,
      canStartLiveClasses: approve,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'user_profiles', targetUid), {
      role: approve ? 'teacher' : 'student',
      verifiedTeacher: approve,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `user_permissions/${targetUid}`);
  }
}

export async function listDiscoverablePeople(maxCount = 40): Promise<ConnectUserProfile[]> {
  try {
    const q = query(
      collection(db, 'user_profiles'),
      where('discoverable', '==', true),
      where('visibility', 'in', ['public', 'classmates']),
      limit(maxCount),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const x = d.data();
      return {
        userId: d.id,
        fullName: String(x.fullName || 'Scholar'),
        username: String(x.username || d.id.slice(0, 8)),
        usernameLower: String(x.usernameLower || d.id.slice(0, 8)),
        avatarUrl: String(x.avatarUrl || ''),
        coverUrl: String(x.coverUrl || ''),
        bio: String(x.bio || ''),
        subjects: Array.isArray(x.subjects) ? (x.subjects as string[]) : [],
        educationLevel: String(x.educationLevel || ''),
        institution: String(x.institution || ''),
        preferredLanguages: Array.isArray(x.preferredLanguages) ? (x.preferredLanguages as string[]) : [],
        learningInterests: Array.isArray(x.learningInterests) ? (x.learningInterests as string[]) : [],
        visibility: (x.visibility as ConnectUserProfile['visibility']) || 'classmates',
        allowDirectMessagesFrom:
          (x.allowDirectMessagesFrom as ConnectUserProfile['allowDirectMessagesFrom']) || 'classmates',
        discoverable: Boolean(x.discoverable),
        role: (x.role as ConnectRole) || 'student',
        verifiedTeacher: Boolean(x.verifiedTeacher),
        isMinor: Boolean(x.isMinor),
        guardianApproved: Boolean(x.guardianApproved),
        xp: Number(x.xp) || 0,
        streakDays: Number(x.streakDays) || 0,
        badgeCount: Number(x.badgeCount) || 0,
        certificateCount: Number(x.certificateCount) || 0,
        usernameChangedAtMs: Number(x.usernameChangedAtMs) || 0,
        createdAtMs: tsToMs(x.createdAt),
        updatedAtMs: tsToMs(x.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'user_profiles');
  }
}

// ============================================================================
// 2. REAL-TIME MESSAGING (Conversations, Messages, Attachments, Reactions, Bookmarks)
// ============================================================================
export function subscribeUserConversations(
  uid: string,
  onChange: (items: ConversationRecord[]) => void,
): () => void {
  const q = query(
    collection(db, 'conversations'),
    where('memberIds', 'array-contains', uid),
    limit(50),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: ConversationRecord[] = snap.docs
        .map((d) => {
          const x = d.data();
          return {
            conversationId: d.id,
            type: (x.type as ConversationType) || 'direct',
            title: String(x.title || 'Conversation'),
            classroomId: String(x.classroomId || ''),
            groupId: String(x.groupId || ''),
            createdBy: String(x.createdBy || ''),
            memberIds: Array.isArray(x.memberIds) ? (x.memberIds as string[]) : [],
            adminIds: Array.isArray(x.adminIds) ? (x.adminIds as string[]) : [],
            lastMessagePreview: String(x.lastMessagePreview || ''),
            lastMessageSenderId: String(x.lastMessageSenderId || ''),
            lastMessageAtMs: Number(x.lastMessageAtMs) || 0,
            pinnedMessageIds: Array.isArray(x.pinnedMessageIds) ? (x.pinnedMessageIds as string[]) : [],
            archived: Boolean(x.archived),
            createdAtMs: tsToMs(x.createdAt),
            updatedAtMs: tsToMs(x.updatedAt),
          };
        })
        .sort((a, b) => b.lastMessageAtMs - a.lastMessageAtMs);
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'conversations'),
  );
}

export function subscribeConversationMemberStates(
  uid: string,
  onChange: (byConvId: Record<string, ConversationMemberRecord>) => void,
): () => void {
  const q = query(collection(db, 'conversation_members'), where('userId', '==', uid), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const map: Record<string, ConversationMemberRecord> = {};
      for (const d of snap.docs) {
        const x = d.data();
        const rec: ConversationMemberRecord = {
          id: d.id,
          conversationId: String(x.conversationId || ''),
          userId: String(x.userId || uid),
          displayName: String(x.displayName || ''),
          role: (x.role as 'admin' | 'member') || 'member',
          muted: Boolean(x.muted),
          lastReadAtMs: Number(x.lastReadAtMs) || 0,
          unreadCount: Number(x.unreadCount) || 0,
          bookmarkedMessageIds: Array.isArray(x.bookmarkedMessageIds) ? (x.bookmarkedMessageIds as string[]) : [],
          joinedAtMs: tsToMs(x.joinedAt),
          updatedAtMs: tsToMs(x.updatedAt),
        };
        map[rec.conversationId] = rec;
      }
      onChange(map);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'conversation_members'),
  );
}

export function subscribeConversationMessages(
  conversationId: string,
  onChange: (items: ConnectMessageRecord[]) => void,
): () => void {
  const q = query(
    collection(db, 'messages'),
    where('conversationId', '==', conversationId),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: ConnectMessageRecord[] = snap.docs
        .map((d) => {
          const x = d.data();
          let reactions: Record<string, string[]> = {};
          try {
            if (typeof x.reactionsJson === 'string' && x.reactionsJson) {
              reactions = JSON.parse(x.reactionsJson) as Record<string, string[]>;
            }
          } catch {
            reactions = {};
          }
          return {
            messageId: d.id,
            conversationId: String(x.conversationId || conversationId),
            senderId: String(x.senderId || ''),
            senderName: String(x.senderName || 'Scholar'),
            senderAvatarUrl: String(x.senderAvatarUrl || ''),
            type: (x.type as ConnectMessageType) || 'text',
            body: String(x.body || ''),
            attachmentId: String(x.attachmentId || ''),
            attachmentName: String(x.attachmentName || ''),
            attachmentMime: String(x.attachmentMime || ''),
            attachmentUrl: String(x.attachmentUrl || ''),
            attachmentSizeBytes: Number(x.attachmentSizeBytes) || 0,
            audioDurationSec: Number(x.audioDurationSec) || 0,
            replyToMessageId: String(x.replyToMessageId || ''),
            replyToPreview: String(x.replyToPreview || ''),
            forwardedFromId: String(x.forwardedFromId || ''),
            reactions,
            edited: Boolean(x.edited),
            deleted: Boolean(x.deleted),
            pinned: Boolean(x.pinned),
            readByIds: Array.isArray(x.readByIds) ? (x.readByIds as string[]) : [],
            createdAtMs: tsToMs(x.createdAt),
            updatedAtMs: tsToMs(x.updatedAt),
          };
        })
        .sort((a, b) => a.createdAtMs - b.createdAtMs);
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `messages/${conversationId}`),
  );
}

export async function createConversation(params: {
  createdBy: string;
  creatorName: string;
  type: ConversationType;
  title: string;
  memberIds: string[];
  classroomId?: string;
  groupId?: string;
}): Promise<string> {
  const uniqueMembers = Array.from(new Set([params.createdBy, ...params.memberIds])).slice(0, 50);
  const conversationId = makeConnectId('conv');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'conversations', conversationId), {
      conversationId,
      type: params.type,
      title: params.title.trim().slice(0, 140) || 'Study Chat',
      classroomId: (params.classroomId || '').slice(0, 128),
      groupId: (params.groupId || '').slice(0, 128),
      createdBy: params.createdBy,
      memberIds: uniqueMembers,
      adminIds: [params.createdBy],
      lastMessagePreview: 'Conversation started',
      lastMessageSenderId: params.createdBy,
      lastMessageAtMs: Date.now(),
      pinnedMessageIds: [],
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'conversation_members', `${conversationId}_${params.createdBy}`), {
      conversationId,
      userId: params.createdBy,
      displayName: params.creatorName.slice(0, 100),
      role: 'admin',
      muted: false,
      lastReadAtMs: Date.now(),
      unreadCount: 0,
      bookmarkedMessageIds: [],
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return conversationId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `conversations/${conversationId}`);
  }
}

export async function sendConnectMessage(params: {
  conversationId: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl?: string;
  type: ConnectMessageType;
  body: string;
  attachment?: {
    attachmentId: string;
    fileName: string;
    mimeType: string;
    url: string;
    sizeBytes: number;
    kind: 'image' | 'pdf' | 'audio' | 'file';
    audioDurationSec?: number;
  };
  replyToMessageId?: string;
  replyToPreview?: string;
  forwardedFromId?: string;
  recipientIds?: string[];
  conversationTitle?: string;
}): Promise<string> {
  const messageId = makeConnectId('msg');
  const preview =
    params.body.trim().slice(0, 180) ||
    (params.type === 'voice'
      ? 'Voice message'
      : params.attachment?.fileName
        ? `Sent ${params.attachment.fileName}`
        : 'New message');

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'messages', messageId), {
      messageId,
      conversationId: params.conversationId,
      senderId: params.senderId,
      senderName: params.senderName.slice(0, 100),
      senderAvatarUrl: (params.senderAvatarUrl || '').slice(0, 500),
      type: params.type,
      body: params.body.slice(0, 4000),
      attachmentId: params.attachment?.attachmentId || '',
      attachmentName: (params.attachment?.fileName || '').slice(0, 200),
      attachmentMime: (params.attachment?.mimeType || '').slice(0, 120),
      attachmentUrl: (params.attachment?.url || '').slice(0, 500),
      attachmentSizeBytes: params.attachment?.sizeBytes || 0,
      audioDurationSec: params.attachment?.audioDurationSec || 0,
      replyToMessageId: (params.replyToMessageId || '').slice(0, 128),
      replyToPreview: (params.replyToPreview || '').slice(0, 240),
      forwardedFromId: (params.forwardedFromId || '').slice(0, 128),
      reactionsJson: '{}',
      edited: false,
      deleted: false,
      pinned: false,
      readByIds: [params.senderId],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (params.attachment) {
      batch.set(doc(db, 'message_attachments', params.attachment.attachmentId), {
        attachmentId: params.attachment.attachmentId,
        conversationId: params.conversationId,
        messageId,
        ownerId: params.senderId,
        fileName: params.attachment.fileName.slice(0, 200),
        mimeType: params.attachment.mimeType.slice(0, 120),
        sizeBytes: Math.max(1, params.attachment.sizeBytes),
        url: params.attachment.url.slice(0, 500),
        kind: params.attachment.kind,
        createdAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, 'conversations', params.conversationId), {
      lastMessagePreview: preview.slice(0, 240),
      lastMessageSenderId: params.senderId,
      lastMessageAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    // Emit lightweight notifications to other members (capped to 10 recipients)
    const recipients = (params.recipientIds || []).filter((id) => id !== params.senderId).slice(0, 10);
    for (const recipientId of recipients) {
      await createConnectNotification({
        recipientId,
        senderId: params.senderId,
        senderName: params.senderName,
        type: 'message',
        title: `New message in ${params.conversationTitle || 'Chat'}`,
        body: `${params.senderName}: ${preview}`,
        actionSection: 'messages',
        actionRefId: params.conversationId,
      }).catch(() => {});
    }
    return messageId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `messages/${messageId}`);
  }
}

export async function editConnectMessage(messageId: string, nextBody: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'messages', messageId), {
      body: nextBody.trim().slice(0, 4000),
      edited: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `messages/${messageId}`);
  }
}

export async function softDeleteConnectMessage(messageId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'messages', messageId), {
      body: 'This message was deleted.',
      deleted: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `messages/${messageId}`);
  }
}

export async function toggleMessageReaction(
  msg: ConnectMessageRecord,
  uid: string,
  emoji: string,
): Promise<void> {
  const next: Record<string, string[]> = { ...msg.reactions };
  const arr = Array.isArray(next[emoji]) ? [...next[emoji]] : [];
  if (arr.includes(uid)) {
    next[emoji] = arr.filter((id) => id !== uid);
    if (next[emoji].length === 0) delete next[emoji];
  } else {
    next[emoji] = [...arr, uid].slice(0, 50);
  }
  try {
    await updateDoc(doc(db, 'messages', msg.messageId), {
      reactionsJson: JSON.stringify(next).slice(0, 4000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `messages/${msg.messageId}`);
  }
}

export async function togglePinMessage(msg: ConnectMessageRecord, conv: ConversationRecord): Promise<void> {
  const nextPinned = !msg.pinned;
  const nextPinnedIds = nextPinned
    ? Array.from(new Set([...conv.pinnedMessageIds, msg.messageId])).slice(0, 10)
    : conv.pinnedMessageIds.filter((id) => id !== msg.messageId);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'messages', msg.messageId), { pinned: nextPinned, updatedAt: serverTimestamp() });
    batch.update(doc(db, 'conversations', conv.conversationId), {
      pinnedMessageIds: nextPinnedIds,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `messages/${msg.messageId}`);
  }
}

export async function markMessageReadAndUpdateMember(
  conversationId: string,
  uid: string,
  displayName: string,
  latestUnreadMsg?: ConnectMessageRecord,
): Promise<void> {
  const memberRef = doc(db, 'conversation_members', `${conversationId}_${uid}`);
  try {
    const snap = await getDoc(memberRef);
    if (snap.exists()) {
      await updateDoc(memberRef, {
        lastReadAtMs: Date.now(),
        unreadCount: 0,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(memberRef, {
        conversationId,
        userId: uid,
        displayName: displayName.slice(0, 100),
        role: 'member',
        muted: false,
        lastReadAtMs: Date.now(),
        unreadCount: 0,
        bookmarkedMessageIds: [],
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    if (latestUnreadMsg && !latestUnreadMsg.readByIds.includes(uid)) {
      await updateDoc(doc(db, 'messages', latestUnreadMsg.messageId), {
        readByIds: [...latestUnreadMsg.readByIds, uid].slice(0, 50),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // non-fatal read receipt error
  }
}

export async function toggleConversationMute(
  conversationId: string,
  uid: string,
  displayName: string,
  muted: boolean,
): Promise<void> {
  const ref = doc(db, 'conversation_members', `${conversationId}_${uid}`);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, { muted, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        conversationId,
        userId: uid,
        displayName: displayName.slice(0, 100),
        role: 'member',
        muted,
        lastReadAtMs: Date.now(),
        unreadCount: 0,
        bookmarkedMessageIds: [],
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversation_members/${conversationId}_${uid}`);
  }
}

export async function toggleBookmarkMessage(
  conversationId: string,
  uid: string,
  displayName: string,
  messageId: string,
  currentBookmarks: string[],
): Promise<string[]> {
  const next = currentBookmarks.includes(messageId)
    ? currentBookmarks.filter((id) => id !== messageId)
    : [...currentBookmarks, messageId].slice(0, 50);
  const ref = doc(db, 'conversation_members', `${conversationId}_${uid}`);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, { bookmarkedMessageIds: next, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        conversationId,
        userId: uid,
        displayName: displayName.slice(0, 100),
        role: 'member',
        muted: false,
        lastReadAtMs: Date.now(),
        unreadCount: 0,
        bookmarkedMessageIds: next,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return next;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversation_members/${conversationId}_${uid}`);
  }
}

// ============================================================================
// 3. CLASSROOMS, LIVE MEETINGS, SCHEDULES, ANNOUNCEMENTS & ATTENDANCE
// ============================================================================
export async function createClassroom(params: {
  teacherId: string;
  teacherName: string;
  title: string;
  subject: string;
  gradeLevel: string;
  description: string;
  requireApproval: boolean;
}): Promise<ClassroomRecord> {
  const classroomId = makeConnectId('cls');
  const joinCode = generateJoinCode('SCX');
  const payload = {
    classroomId,
    teacherId: params.teacherId,
    teacherName: params.teacherName.slice(0, 100),
    title: params.title.trim().slice(0, 140),
    subject: params.subject.trim().slice(0, 80) || 'General',
    gradeLevel: params.gradeLevel.trim().slice(0, 60),
    description: params.description.trim().slice(0, 800),
    joinCode,
    allowStudentChat: true,
    allowStudentPosts: true,
    requireApproval: params.requireApproval,
    status: 'active' as const,
    memberCount: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'classrooms', classroomId), payload);
    batch.set(doc(db, 'classroom_members', `${classroomId}_${params.teacherId}`), {
      classroomId,
      userId: params.teacherId,
      displayName: params.teacherName.slice(0, 100),
      role: 'teacher',
      status: 'active',
      attendanceCount: 0,
      participationScore: 0,
      joinedAt: serverTimestamp(),
    });
    await batch.commit();
    return { ...payload, createdAtMs: Date.now(), updatedAtMs: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `classrooms/${classroomId}`);
  }
}

export async function joinClassroomByCode(
  joinCode: string,
  uid: string,
  displayName: string,
): Promise<ClassroomRecord> {
  const normalized = joinCode.trim().toUpperCase();
  try {
    const q = query(collection(db, 'classrooms'), where('joinCode', '==', normalized), limit(1));
    const snap = await getDocs(q);
    if (snap.empty) throw new Error('No classroom found with that Join Code.');
    const docSnap = snap.docs[0];
    const x = docSnap.data();
    const classroomId = docSnap.id;
    const status = x.requireApproval ? 'pending' : 'active';

    const batch = writeBatch(db);
    batch.set(doc(db, 'classroom_members', `${classroomId}_${uid}`), {
      classroomId,
      userId: uid,
      displayName: displayName.slice(0, 100),
      role: 'student',
      status,
      attendanceCount: 0,
      participationScore: 0,
      joinedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'classrooms', classroomId), {
      memberCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      classroomId,
      teacherId: String(x.teacherId || ''),
      teacherName: String(x.teacherName || 'Teacher'),
      title: String(x.title || 'Classroom'),
      subject: String(x.subject || 'General'),
      gradeLevel: String(x.gradeLevel || ''),
      description: String(x.description || ''),
      joinCode: String(x.joinCode || normalized),
      allowStudentChat: Boolean(x.allowStudentChat ?? true),
      allowStudentPosts: Boolean(x.allowStudentPosts ?? true),
      requireApproval: Boolean(x.requireApproval),
      status: (x.status as 'active' | 'archived') || 'active',
      memberCount: (Number(x.memberCount) || 1) + 1,
      createdAtMs: tsToMs(x.createdAt),
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('Join Code')) throw err;
    handleFirestoreError(err, OperationType.WRITE, 'classrooms');
  }
}

export async function listClassrooms(): Promise<ClassroomRecord[]> {
  try {
    const q = query(collection(db, 'classrooms'), where('status', 'in', ['active', 'archived']), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const x = d.data();
      return {
        classroomId: d.id,
        teacherId: String(x.teacherId || ''),
        teacherName: String(x.teacherName || ''),
        title: String(x.title || ''),
        subject: String(x.subject || ''),
        gradeLevel: String(x.gradeLevel || ''),
        description: String(x.description || ''),
        joinCode: String(x.joinCode || ''),
        allowStudentChat: Boolean(x.allowStudentChat ?? true),
        allowStudentPosts: Boolean(x.allowStudentPosts ?? true),
        requireApproval: Boolean(x.requireApproval),
        status: (x.status as 'active' | 'archived') || 'active',
        memberCount: Number(x.memberCount) || 1,
        createdAtMs: tsToMs(x.createdAt),
        updatedAtMs: tsToMs(x.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'classrooms');
  }
}

export async function listClassroomMembers(classroomId?: string): Promise<ClassroomMemberRecord[]> {
  try {
    const q = classroomId
      ? query(collection(db, 'classroom_members'), where('classroomId', '==', classroomId), limit(100))
      : query(collection(db, 'classroom_members'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        classroomId: String(x.classroomId || ''),
        userId: String(x.userId || ''),
        displayName: String(x.displayName || 'Student'),
        role: (x.role as ClassroomMemberRecord['role']) || 'student',
        status: (x.status as ClassroomMemberRecord['status']) || 'active',
        attendanceCount: Number(x.attendanceCount) || 0,
        participationScore: Number(x.participationScore) || 0,
        joinedAtMs: tsToMs(x.joinedAt),
      };
    });
  } catch {
    return [];
  }
}

export async function createLiveMeetingDoc(params: {
  hostId: string;
  hostName: string;
  title: string;
  subject: string;
  description?: string;
  classroomId?: string;
  scheduledStartAtMs: number;
  durationMin: number;
  waitingRoomEnabled: boolean;
  status: 'scheduled' | 'live';
}): Promise<LiveMeetingRecord> {
  const meetingId = generateMeetingCode();
  const payload = {
    meetingId,
    classroomId: (params.classroomId || '').slice(0, 128),
    hostId: params.hostId,
    hostName: params.hostName.slice(0, 100),
    coHostIds: [] as string[],
    title: params.title.trim().slice(0, 160),
    subject: params.subject.trim().slice(0, 80),
    description: (params.description || '').trim().slice(0, 800),
    scheduledStartAtMs: Math.max(0, Math.round(params.scheduledStartAtMs)),
    durationMin: Math.max(5, Math.min(480, Math.round(params.durationMin))),
    waitingRoomEnabled: params.waitingRoomEnabled,
    recordingEnabled: false, // STRICT SAFETY DEFAULT: NEVER ON BY DEFAULT
    recordingConsentRequired: true,
    allowStudentVideo: true,
    allowStudentAudio: true,
    allowScreenShare: true,
    status: params.status,
    reportSummaryJson: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'live_meetings', meetingId), payload);
    return { ...payload, createdAtMs: Date.now(), updatedAtMs: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `live_meetings/${meetingId}`);
  }
}

export function subscribeLiveMeetings(onChange: (items: LiveMeetingRecord[]) => void): () => void {
  const q = query(
    collection(db, 'live_meetings'),
    where('status', 'in', ['scheduled', 'live', 'ended']),
    limit(50),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: LiveMeetingRecord[] = snap.docs
        .map((d) => {
          const x = d.data();
          return {
            meetingId: d.id,
            classroomId: String(x.classroomId || ''),
            hostId: String(x.hostId || ''),
            hostName: String(x.hostName || 'Host'),
            coHostIds: Array.isArray(x.coHostIds) ? (x.coHostIds as string[]) : [],
            title: String(x.title || 'Live Class'),
            subject: String(x.subject || ''),
            description: String(x.description || ''),
            scheduledStartAtMs: Number(x.scheduledStartAtMs) || Date.now(),
            durationMin: Number(x.durationMin) || 45,
            waitingRoomEnabled: Boolean(x.waitingRoomEnabled),
            recordingEnabled: Boolean(x.recordingEnabled),
            recordingConsentRequired: Boolean(x.recordingConsentRequired ?? true),
            allowStudentVideo: Boolean(x.allowStudentVideo ?? true),
            allowStudentAudio: Boolean(x.allowStudentAudio ?? true),
            allowScreenShare: Boolean(x.allowScreenShare ?? true),
            status: (x.status as LiveMeetingRecord['status']) || 'scheduled',
            reportSummaryJson: String(x.reportSummaryJson || ''),
            createdAtMs: tsToMs(x.createdAt),
            updatedAtMs: tsToMs(x.updatedAt),
          };
        })
        .sort((a, b) => b.scheduledStartAtMs - a.scheduledStartAtMs);
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'live_meetings'),
  );
}

export async function updateLiveMeetingStatus(
  meetingId: string,
  status: 'live' | 'ended',
  reportSummaryJson?: string,
): Promise<void> {
  try {
    const patch: Record<string, unknown> = { status, updatedAt: serverTimestamp() };
    if (reportSummaryJson !== undefined) patch.reportSummaryJson = reportSummaryJson.slice(0, 20000);
    await updateDoc(doc(db, 'live_meetings', meetingId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `live_meetings/${meetingId}`);
  }
}

export async function recordMeetingAttendance(entry: {
  meetingId: string;
  classroomId: string;
  userId: string;
  displayName: string;
  joinedAtMs: number;
  leftAtMs: number;
  durationSec: number;
  status: 'present' | 'late' | 'left_early';
}): Promise<void> {
  const id = `${entry.meetingId}_${entry.userId}`;
  try {
    await setDoc(doc(db, 'meeting_attendance', id), {
      meetingId: entry.meetingId,
      classroomId: entry.classroomId.slice(0, 128),
      userId: entry.userId,
      displayName: entry.displayName.slice(0, 100),
      joinedAtMs: Math.round(entry.joinedAtMs),
      leftAtMs: Math.round(entry.leftAtMs),
      durationSec: Math.max(0, Math.min(86400, Math.round(entry.durationSec))),
      status: entry.status,
      recordedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal
  }
}

export async function listUserAttendance(uid: string): Promise<MeetingAttendanceRecord[]> {
  try {
    const q = query(collection(db, 'meeting_attendance'), where('userId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        meetingId: String(x.meetingId || ''),
        classroomId: String(x.classroomId || ''),
        userId: String(x.userId || uid),
        displayName: String(x.displayName || ''),
        joinedAtMs: Number(x.joinedAtMs) || 0,
        leftAtMs: Number(x.leftAtMs) || 0,
        durationSec: Number(x.durationSec) || 0,
        status: (x.status as MeetingAttendanceRecord['status']) || 'present',
      };
    });
  } catch {
    return [];
  }
}

export async function createClassSchedule(params: {
  classroomId?: string;
  meetingId?: string;
  teacherId: string;
  teacherName: string;
  title: string;
  subject: string;
  dateIso: string;
  startTime: string;
  durationMin: number;
  recurring: boolean;
}): Promise<ClassScheduleRecord> {
  const scheduleId = makeConnectId('sch');
  const d = new Date(`${params.dateIso}T00:00:00`);
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayOfWeek = Number.isNaN(d.getTime()) ? 'Monday' : dayNames[d.getDay()];

  const payload = {
    scheduleId,
    classroomId: (params.classroomId || '').slice(0, 128),
    meetingId: (params.meetingId || '').slice(0, 32),
    teacherId: params.teacherId,
    teacherName: params.teacherName.slice(0, 100),
    title: params.title.trim().slice(0, 160),
    subject: params.subject.trim().slice(0, 80) || 'General',
    dayOfWeek,
    dateIso: params.dateIso.slice(0, 20),
    startTime: params.startTime.slice(0, 16),
    durationMin: Math.max(10, Math.min(480, Math.round(params.durationMin))),
    recurring: params.recurring,
    status: 'scheduled' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'class_schedules', scheduleId), payload);
    return { ...payload, createdAtMs: Date.now(), updatedAtMs: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `class_schedules/${scheduleId}`);
  }
}

export function subscribeClassSchedules(onChange: (items: ClassScheduleRecord[]) => void): () => void {
  const q = query(
    collection(db, 'class_schedules'),
    where('status', 'in', ['scheduled', 'live', 'completed', 'cancelled']),
    limit(60),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: ClassScheduleRecord[] = snap.docs
        .map((d) => {
          const x = d.data();
          return {
            scheduleId: d.id,
            classroomId: String(x.classroomId || ''),
            meetingId: String(x.meetingId || ''),
            teacherId: String(x.teacherId || ''),
            teacherName: String(x.teacherName || 'Instructor'),
            title: String(x.title || ''),
            subject: String(x.subject || ''),
            dayOfWeek: String(x.dayOfWeek || ''),
            dateIso: String(x.dateIso || ''),
            startTime: String(x.startTime || ''),
            durationMin: Number(x.durationMin) || 45,
            recurring: Boolean(x.recurring),
            status: (x.status as ClassScheduleRecord['status']) || 'scheduled',
            createdAtMs: tsToMs(x.createdAt),
            updatedAtMs: tsToMs(x.updatedAt),
          };
        })
        .sort((a, b) => `${a.dateIso} ${a.startTime}`.localeCompare(`${b.dateIso} ${b.startTime}`));
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'class_schedules'),
  );
}

export async function createTeacherAnnouncement(params: {
  classroomId: string;
  teacherId: string;
  teacherName: string;
  kind: 'announcement' | 'assignment' | 'material';
  title: string;
  body: string;
  subject: string;
  dueDateIso?: string;
  maxPoints?: number;
  attachmentUrl?: string;
  attachmentName?: string;
  pinned?: boolean;
}): Promise<TeacherAnnouncementRecord> {
  const announcementId = makeConnectId('ann');
  const payload = {
    announcementId,
    classroomId: params.classroomId,
    teacherId: params.teacherId,
    teacherName: params.teacherName.slice(0, 100),
    kind: params.kind,
    title: params.title.trim().slice(0, 180),
    body: params.body.trim().slice(0, 6000),
    subject: params.subject.trim().slice(0, 80),
    dueDateIso: (params.dueDateIso || '').slice(0, 32),
    maxPoints: Math.max(0, Math.min(1000, Math.round(params.maxPoints || 100))),
    attachmentUrl: (params.attachmentUrl || '').slice(0, 500),
    attachmentName: (params.attachmentName || '').slice(0, 200),
    pinned: Boolean(params.pinned),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'teacher_announcements', announcementId), payload);
    return { ...payload, createdAtMs: Date.now(), updatedAtMs: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `teacher_announcements/${announcementId}`);
  }
}

export async function listTeacherAnnouncements(): Promise<TeacherAnnouncementRecord[]> {
  try {
    const q = query(collection(db, 'teacher_announcements'), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const x = d.data();
        return {
          announcementId: d.id,
          classroomId: String(x.classroomId || ''),
          teacherId: String(x.teacherId || ''),
          teacherName: String(x.teacherName || 'Teacher'),
          kind: (x.kind as TeacherAnnouncementRecord['kind']) || 'announcement',
          title: String(x.title || ''),
          body: String(x.body || ''),
          subject: String(x.subject || ''),
          dueDateIso: String(x.dueDateIso || ''),
          maxPoints: Number(x.maxPoints) || 0,
          attachmentUrl: String(x.attachmentUrl || ''),
          attachmentName: String(x.attachmentName || ''),
          pinned: Boolean(x.pinned),
          createdAtMs: tsToMs(x.createdAt),
          updatedAtMs: tsToMs(x.updatedAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch {
    return [];
  }
}

// ============================================================================
// 4. GROUPS, STUDY ROOMS & COMMUNITIES
// ============================================================================
export async function createStudyGroup(params: {
  ownerId: string;
  ownerName: string;
  name: string;
  description: string;
  subject: string;
  type: 'study_group' | 'class_group' | 'study_room';
  isPrivate: boolean;
  classroomId?: string;
}): Promise<StudyGroupRecord> {
  const groupId = makeConnectId('grp');
  const joinCode = generateJoinCode('GRP');
  const conversationId = await createConversation({
    createdBy: params.ownerId,
    creatorName: params.ownerName,
    type: params.type === 'class_group' ? 'class_group' : 'group',
    title: params.name.trim().slice(0, 140),
    memberIds: [params.ownerId],
    classroomId: params.classroomId,
    groupId,
  });

  const payload = {
    groupId,
    name: params.name.trim().slice(0, 120),
    description: params.description.trim().slice(0, 600),
    subject: params.subject.trim().slice(0, 80) || 'General',
    type: params.type,
    classroomId: (params.classroomId || '').slice(0, 128),
    ownerId: params.ownerId,
    ownerName: params.ownerName.slice(0, 100),
    isPrivate: params.isPrivate,
    joinCode,
    memberCount: 1,
    coverColor: '#D0D0D0',
    conversationId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'groups', groupId), payload);
    batch.set(doc(db, 'group_members', `${groupId}_${params.ownerId}`), {
      groupId,
      userId: params.ownerId,
      displayName: params.ownerName.slice(0, 100),
      role: 'admin',
      status: 'active',
      joinedAt: serverTimestamp(),
    });
    await batch.commit();
    return { ...payload, createdAtMs: Date.now(), updatedAtMs: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `groups/${groupId}`);
  }
}

export async function listStudyGroups(uid: string): Promise<StudyGroupRecord[]> {
  try {
    const publicQ = query(collection(db, 'groups'), where('isPrivate', '==', false), limit(50));
    const mineQ = query(collection(db, 'groups'), where('ownerId', '==', uid), limit(30));
    const [pubSnap, mineSnap] = await Promise.all([getDocs(publicQ), getDocs(mineQ)]);
    const byId = new Map<string, StudyGroupRecord>();
    for (const d of [...pubSnap.docs, ...mineSnap.docs]) {
      const x = d.data();
      byId.set(d.id, {
        groupId: d.id,
        name: String(x.name || ''),
        description: String(x.description || ''),
        subject: String(x.subject || ''),
        type: (x.type as StudyGroupRecord['type']) || 'study_group',
        classroomId: String(x.classroomId || ''),
        ownerId: String(x.ownerId || ''),
        ownerName: String(x.ownerName || ''),
        isPrivate: Boolean(x.isPrivate),
        joinCode: String(x.joinCode || ''),
        memberCount: Number(x.memberCount) || 1,
        coverColor: String(x.coverColor || '#D0D0D0'),
        conversationId: String(x.conversationId || ''),
        createdAtMs: tsToMs(x.createdAt),
        updatedAtMs: tsToMs(x.updatedAt),
      });
    }
    return Array.from(byId.values()).sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'groups');
  }
}

export async function joinStudyGroup(group: StudyGroupRecord, uid: string, displayName: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'group_members', `${group.groupId}_${uid}`), {
      groupId: group.groupId,
      userId: uid,
      displayName: displayName.slice(0, 100),
      role: 'member',
      status: 'active',
      joinedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'groups', group.groupId), {
      memberCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `group_members/${group.groupId}_${uid}`);
  }
}

export async function listMyGroupMemberships(uid: string): Promise<GroupMemberRecord[]> {
  try {
    const q = query(collection(db, 'group_members'), where('userId', '==', uid), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        groupId: String(x.groupId || ''),
        userId: String(x.userId || uid),
        displayName: String(x.displayName || ''),
        role: (x.role as GroupMemberRecord['role']) || 'member',
        status: (x.status as GroupMemberRecord['status']) || 'active',
        joinedAtMs: tsToMs(x.joinedAt),
      };
    });
  } catch {
    return [];
  }
}

export async function createCommunity(params: {
  ownerId: string;
  ownerName: string;
  name: string;
  description: string;
  subject: string;
  type: 'subject' | 'classroom' | 'teacher_managed';
  teacherManaged: boolean;
  isPrivate: boolean;
  classroomId?: string;
}): Promise<CommunityRecord> {
  const communityId = makeConnectId('com');
  const payload = {
    communityId,
    name: params.name.trim().slice(0, 120),
    description: params.description.trim().slice(0, 800),
    subject: params.subject.trim().slice(0, 80) || 'General',
    type: params.type,
    classroomId: (params.classroomId || '').slice(0, 128),
    ownerId: params.ownerId,
    ownerName: params.ownerName.slice(0, 100),
    teacherManaged: params.teacherManaged,
    memberCount: 1,
    postCount: 0,
    isPrivate: params.isPrivate,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'communities', communityId), payload);
    return { ...payload, createdAtMs: Date.now(), updatedAtMs: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `communities/${communityId}`);
  }
}

export async function listCommunities(uid: string): Promise<CommunityRecord[]> {
  try {
    const pubQ = query(collection(db, 'communities'), where('isPrivate', '==', false), limit(50));
    const mineQ = query(collection(db, 'communities'), where('ownerId', '==', uid), limit(30));
    const [pubSnap, mineSnap] = await Promise.all([getDocs(pubQ), getDocs(mineQ)]);
    const byId = new Map<string, CommunityRecord>();
    for (const d of [...pubSnap.docs, ...mineSnap.docs]) {
      const x = d.data();
      byId.set(d.id, {
        communityId: d.id,
        name: String(x.name || ''),
        description: String(x.description || ''),
        subject: String(x.subject || ''),
        type: (x.type as CommunityRecord['type']) || 'subject',
        classroomId: String(x.classroomId || ''),
        ownerId: String(x.ownerId || ''),
        ownerName: String(x.ownerName || ''),
        teacherManaged: Boolean(x.teacherManaged),
        memberCount: Number(x.memberCount) || 1,
        postCount: Number(x.postCount) || 0,
        isPrivate: Boolean(x.isPrivate),
        createdAtMs: tsToMs(x.createdAt),
        updatedAtMs: tsToMs(x.updatedAt),
      });
    }
    return Array.from(byId.values()).sort((a, b) => b.postCount - a.postCount);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'communities');
  }
}

export async function createCommunityPost(params: {
  communityId: string;
  authorId: string;
  authorName: string;
  authorRole: ConnectRole;
  postType: CommunityPostType;
  title: string;
  body: string;
  tags: string[];
  sharedPayloadJson?: string;
  eventDateIso?: string;
  attachmentUrl?: string;
}): Promise<CommunityPostRecord> {
  const postId = makeConnectId('post');
  const payload = {
    postId,
    communityId: params.communityId,
    authorId: params.authorId,
    authorName: params.authorName.slice(0, 100),
    authorRole: params.authorRole,
    postType: params.postType,
    title: params.title.trim().slice(0, 180),
    body: params.body.trim().slice(0, 8000),
    tags: params.tags.map((t) => t.trim().slice(0, 32)).filter(Boolean).slice(0, 8),
    attachmentUrl: (params.attachmentUrl || '').slice(0, 500),
    sharedPayloadJson: (params.sharedPayloadJson || '').slice(0, 40000),
    eventDateIso: (params.eventDateIso || '').slice(0, 32),
    pinned: false,
    solved: false,
    upvotes: 0,
    commentCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'community_posts', postId), payload);
    batch.update(doc(db, 'communities', params.communityId), {
      postCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { ...payload, createdAtMs: Date.now(), updatedAtMs: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `community_posts/${postId}`);
  }
}

export function subscribeCommunityPosts(
  communityId: string,
  onChange: (items: CommunityPostRecord[]) => void,
): () => void {
  const q = query(collection(db, 'community_posts'), where('communityId', '==', communityId), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const list: CommunityPostRecord[] = snap.docs
        .map((d) => {
          const x = d.data();
          return {
            postId: d.id,
            communityId: String(x.communityId || communityId),
            authorId: String(x.authorId || ''),
            authorName: String(x.authorName || 'Scholar'),
            authorRole: (x.authorRole as ConnectRole) || 'student',
            postType: (x.postType as CommunityPostType) || 'discussion',
            title: String(x.title || ''),
            body: String(x.body || ''),
            tags: Array.isArray(x.tags) ? (x.tags as string[]) : [],
            attachmentUrl: String(x.attachmentUrl || ''),
            sharedPayloadJson: String(x.sharedPayloadJson || ''),
            eventDateIso: String(x.eventDateIso || ''),
            pinned: Boolean(x.pinned),
            solved: Boolean(x.solved),
            upvotes: Number(x.upvotes) || 0,
            commentCount: Number(x.commentCount) || 0,
            createdAtMs: tsToMs(x.createdAt),
            updatedAtMs: tsToMs(x.updatedAt),
          };
        })
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAtMs - a.createdAtMs);
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `community_posts/${communityId}`),
  );
}

export async function upvoteCommunityPost(postId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'community_posts', postId), {
      upvotes: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `community_posts/${postId}`);
  }
}

export async function addCommunityComment(params: {
  postId: string;
  communityId: string;
  authorId: string;
  authorName: string;
  authorRole: ConnectRole;
  body: string;
  postAuthorId?: string;
  postTitle?: string;
}): Promise<CommunityCommentRecord> {
  const commentId = makeConnectId('cmt');
  const payload = {
    commentId,
    postId: params.postId,
    communityId: params.communityId,
    authorId: params.authorId,
    authorName: params.authorName.slice(0, 100),
    authorRole: params.authorRole,
    body: params.body.trim().slice(0, 3000),
    isAcceptedAnswer: false,
    upvotes: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'comments', commentId), payload);
    batch.update(doc(db, 'community_posts', params.postId), {
      commentCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    if (params.postAuthorId && params.postAuthorId !== params.authorId) {
      await createConnectNotification({
        recipientId: params.postAuthorId,
        senderId: params.authorId,
        senderName: params.authorName,
        type: 'reply',
        title: `New reply on "${(params.postTitle || 'your post').slice(0, 60)}"`,
        body: `${params.authorName}: ${params.body.slice(0, 160)}`,
        actionSection: 'communities',
        actionRefId: params.communityId,
      }).catch(() => {});
    }
    return { ...payload, createdAtMs: Date.now(), updatedAtMs: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `comments/${commentId}`);
  }
}

export async function listPostComments(postId: string): Promise<CommunityCommentRecord[]> {
  try {
    const q = query(collection(db, 'comments'), where('postId', '==', postId), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const x = d.data();
        return {
          commentId: d.id,
          postId: String(x.postId || postId),
          communityId: String(x.communityId || ''),
          authorId: String(x.authorId || ''),
          authorName: String(x.authorName || ''),
          authorRole: (x.authorRole as ConnectRole) || 'student',
          body: String(x.body || ''),
          isAcceptedAnswer: Boolean(x.isAcceptedAnswer),
          upvotes: Number(x.upvotes) || 0,
          createdAtMs: tsToMs(x.createdAt),
          updatedAtMs: tsToMs(x.updatedAt),
        };
      })
      .sort((a, b) => a.createdAtMs - b.createdAtMs);
  } catch {
    return [];
  }
}

// ============================================================================
// 5. NOTIFICATIONS, BLOCKING & SAFETY REPORTS
// ============================================================================
export async function createConnectNotification(params: {
  recipientId: string;
  senderId: string;
  senderName: string;
  type: ConnectNotificationType;
  title: string;
  body: string;
  actionSection: ConnectSection;
  actionRefId?: string;
}): Promise<void> {
  const notificationId = makeConnectId('ntf');
  try {
    await setDoc(doc(db, 'notifications', notificationId), {
      notificationId,
      recipientId: params.recipientId,
      senderId: params.senderId,
      senderName: params.senderName.slice(0, 100),
      type: params.type,
      title: params.title.slice(0, 140),
      body: params.body.slice(0, 400),
      actionSection: params.actionSection,
      actionRefId: (params.actionRefId || '').slice(0, 128),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // non-fatal notification failure
  }
}

export function subscribeUserNotifications(
  uid: string,
  onChange: (items: ConnectNotificationRecord[]) => void,
): () => void {
  const q = query(collection(db, 'notifications'), where('recipientId', '==', uid), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const list: ConnectNotificationRecord[] = snap.docs
        .map((d) => {
          const x = d.data();
          return {
            notificationId: d.id,
            recipientId: String(x.recipientId || uid),
            senderId: String(x.senderId || ''),
            senderName: String(x.senderName || 'SCARVEX'),
            type: (x.type as ConnectNotificationType) || 'community_activity',
            title: String(x.title || ''),
            body: String(x.body || ''),
            actionSection: (x.actionSection as ConnectSection) || 'connect_dashboard',
            actionRefId: String(x.actionRefId || ''),
            read: Boolean(x.read),
            createdAtMs: tsToMs(x.createdAt),
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'notifications'),
  );
}

export async function markConnectNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function deleteConnectNotification(notificationId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'notifications', notificationId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `notifications/${notificationId}`);
  }
}

export async function blockConnectUser(params: {
  blockerId: string;
  blockedUserId: string;
  blockedDisplayName: string;
  reason?: string;
}): Promise<void> {
  const id = `${params.blockerId}_${params.blockedUserId}`;
  try {
    await setDoc(doc(db, 'blocked_users', id), {
      blockerId: params.blockerId,
      blockedUserId: params.blockedUserId,
      blockedDisplayName: params.blockedDisplayName.slice(0, 100),
      reason: (params.reason || '').slice(0, 200),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `blocked_users/${id}`);
  }
}

export async function unblockConnectUser(blockerId: string, blockedUserId: string): Promise<void> {
  const id = `${blockerId}_${blockedUserId}`;
  try {
    await deleteDoc(doc(db, 'blocked_users', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `blocked_users/${id}`);
  }
}

export function subscribeBlockedUsers(
  uid: string,
  onChange: (items: BlockedUserRecord[]) => void,
): () => void {
  const q = query(collection(db, 'blocked_users'), where('blockerId', '==', uid), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onChange(
        snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            blockerId: String(x.blockerId || uid),
            blockedUserId: String(x.blockedUserId || ''),
            blockedDisplayName: String(x.blockedDisplayName || 'Blocked User'),
            reason: String(x.reason || ''),
            createdAtMs: tsToMs(x.createdAt),
          };
        }),
      );
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'blocked_users'),
  );
}

export async function submitSafetyReport(params: {
  reporterId: string;
  targetType: SafetyReportRecord['targetType'];
  targetId: string;
  targetUserId?: string;
  reason: string;
  details: string;
}): Promise<void> {
  const reportId = makeConnectId('rpt');
  try {
    await setDoc(doc(db, 'reports', reportId), {
      reportId,
      reporterId: params.reporterId,
      targetType: params.targetType,
      targetId: params.targetId.slice(0, 128),
      targetUserId: (params.targetUserId || '').slice(0, 128),
      reason: params.reason.trim().slice(0, 120),
      details: params.details.trim().slice(0, 2000),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reports/${reportId}`);
  }
}

export async function listSafetyReports(canModerate: boolean, uid: string): Promise<SafetyReportRecord[]> {
  try {
    const q = canModerate
      ? query(collection(db, 'reports'), limit(60))
      : query(collection(db, 'reports'), where('reporterId', '==', uid), limit(30));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const x = d.data();
        return {
          reportId: d.id,
          reporterId: String(x.reporterId || ''),
          targetType: (x.targetType as SafetyReportRecord['targetType']) || 'user',
          targetId: String(x.targetId || ''),
          targetUserId: String(x.targetUserId || ''),
          reason: String(x.reason || ''),
          details: String(x.details || ''),
          status: (x.status as SafetyReportRecord['status']) || 'open',
          createdAtMs: tsToMs(x.createdAt),
          updatedAtMs: tsToMs(x.updatedAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch {
    return [];
  }
}

export async function updateSafetyReportStatus(
  reportId: string,
  status: SafetyReportRecord['status'],
): Promise<void> {
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reports/${reportId}`);
  }
}

export async function listPendingTeacherRequests(): Promise<UserPermissionsRecord[]> {
  try {
    const q = query(collection(db, 'user_permissions'), where('teacherVerificationStatus', '==', 'pending'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const x = d.data();
      return {
        userId: d.id,
        role: (x.role as ConnectRole) || 'student',
        verifiedTeacher: Boolean(x.verifiedTeacher),
        teacherVerificationStatus: 'pending',
        institutionName: String(x.institutionName || ''),
        teacherNote: String(x.teacherNote || ''),
        canCreateClassrooms: Boolean(x.canCreateClassrooms),
        canStartLiveClasses: Boolean(x.canStartLiveClasses),
        canSendDirectMessages: Boolean(x.canSendDirectMessages),
        canJoinPublicCommunities: Boolean(x.canJoinPublicCommunities),
        ageGroup: (x.ageGroup as ConnectAgeGroup) || '18_plus',
        guardianApproved: Boolean(x.guardianApproved),
        quietHoursEnabled: Boolean(x.quietHoursEnabled),
        quietHoursStart: String(x.quietHoursStart || '22:00'),
        quietHoursEnd: String(x.quietHoursEnd || '07:00'),
        notifPrefs: DEFAULT_NOTIF_PREFS,
        updatedAtMs: tsToMs(x.updatedAt),
      };
    });
  } catch {
    return [];
  }
}
