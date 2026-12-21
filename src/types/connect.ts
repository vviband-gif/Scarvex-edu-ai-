export type ConnectSection =
  | 'connect_dashboard'
  | 'collab_hub'
  | 'live_classes'
  | 'schedule_classes'
  | 'messages'
  | 'groups'
  | 'communities'
  | 'study_rooms'
  | 'people'
  | 'notifications'
  | 'my_profile'
  | 'profile_settings'
  | 'teacher_dashboard';

export type ConnectRole = 'student' | 'teacher' | 'admin';
export type ProfileVisibility = 'private' | 'classmates' | 'public';
export type DirectMessagePolicy = 'teachers_only' | 'classmates' | 'everyone';
export type ConnectAgeGroup = 'under_13' | '13_to_17' | '18_plus';

export interface ConnectUserProfile {
  userId: string;
  fullName: string;
  username: string;
  usernameLower: string;
  avatarUrl: string;
  coverUrl: string;
  bio: string;
  subjects: string[];
  educationLevel: string;
  institution: string;
  preferredLanguages: string[];
  learningInterests: string[];
  visibility: ProfileVisibility;
  allowDirectMessagesFrom: DirectMessagePolicy;
  discoverable: boolean;
  role: ConnectRole;
  verifiedTeacher: boolean;
  isMinor: boolean;
  guardianApproved: boolean;
  xp: number;
  streakDays: number;
  badgeCount: number;
  certificateCount: number;
  usernameChangedAtMs: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface ConnectNotificationPrefs {
  messages: boolean;
  classInvites: boolean;
  scheduledClasses: boolean;
  classReminders: boolean;
  teacherAnnouncements: boolean;
  groupInvites: boolean;
  repliesAndMentions: boolean;
  assignments: boolean;
  communityActivity: boolean;
  browserPush: boolean;
}

export interface UserPermissionsRecord {
  userId: string;
  role: ConnectRole;
  verifiedTeacher: boolean;
  teacherVerificationStatus: 'none' | 'pending' | 'approved' | 'revoked';
  institutionName: string;
  teacherNote: string;
  canCreateClassrooms: boolean;
  canStartLiveClasses: boolean;
  canSendDirectMessages: boolean;
  canJoinPublicCommunities: boolean;
  ageGroup: ConnectAgeGroup;
  guardianApproved: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string; // HH:MM
  quietHoursEnd: string; // HH:MM
  notifPrefs: ConnectNotificationPrefs;
  updatedAtMs?: number;
}

export interface ClassroomRecord {
  classroomId: string;
  teacherId: string;
  teacherName: string;
  title: string;
  subject: string;
  gradeLevel: string;
  description: string;
  joinCode: string;
  allowStudentChat: boolean;
  allowStudentPosts: boolean;
  requireApproval: boolean;
  status: 'active' | 'archived';
  memberCount: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface ClassroomMemberRecord {
  id: string; // `${classroomId}_${userId}`
  classroomId: string;
  userId: string;
  displayName: string;
  role: 'teacher' | 'co_teacher' | 'student';
  status: 'active' | 'pending' | 'removed';
  attendanceCount: number;
  participationScore: number;
  joinedAtMs?: number;
}

export interface LiveMeetingRecord {
  meetingId: string; // SCX-XXXX-XXXX
  classroomId: string;
  hostId: string;
  hostName: string;
  coHostIds: string[];
  title: string;
  subject: string;
  description: string;
  scheduledStartAtMs: number;
  durationMin: number;
  waitingRoomEnabled: boolean;
  recordingEnabled: boolean; // ALWAYS defaults to false
  recordingConsentRequired: boolean;
  allowStudentVideo: boolean;
  allowStudentAudio: boolean;
  allowScreenShare: boolean;
  status: 'scheduled' | 'live' | 'ended';
  reportSummaryJson?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface MeetingParticipantRecord {
  id: string; // `${meetingId}_${userId}`
  meetingId: string;
  userId: string;
  displayName: string;
  avatarUrl: string;
  role: 'host' | 'co_host' | 'participant';
  status: 'waiting' | 'admitted' | 'left' | 'removed';
  handRaised: boolean;
  mutedByHost: boolean;
  breakoutRoomId: string;
  joinedAtMs?: number;
  updatedAtMs?: number;
}

export interface MeetingAttendanceRecord {
  id: string; // `${meetingId}_${userId}`
  meetingId: string;
  classroomId: string;
  userId: string;
  displayName: string;
  joinedAtMs: number;
  leftAtMs: number;
  durationSec: number;
  status: 'present' | 'late' | 'left_early';
}

export type ConversationType = 'direct' | 'teacher_student' | 'group' | 'class_group';

export interface ConversationRecord {
  conversationId: string;
  type: ConversationType;
  title: string;
  classroomId: string;
  groupId: string;
  createdBy: string;
  memberIds: string[];
  adminIds: string[];
  lastMessagePreview: string;
  lastMessageSenderId: string;
  lastMessageAtMs: number;
  pinnedMessageIds: string[];
  archived: boolean;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface ConversationMemberRecord {
  id: string; // `${conversationId}_${userId}`
  conversationId: string;
  userId: string;
  displayName: string;
  role: 'admin' | 'member';
  muted: boolean;
  lastReadAtMs: number;
  unreadCount: number;
  bookmarkedMessageIds: string[];
  joinedAtMs?: number;
  updatedAtMs?: number;
}

export type ConnectMessageType = 'text' | 'voice' | 'image' | 'pdf' | 'file' | 'system';

export interface ConnectMessageRecord {
  messageId: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl: string;
  type: ConnectMessageType;
  body: string;
  attachmentId: string;
  attachmentName: string;
  attachmentMime: string;
  attachmentUrl: string;
  attachmentSizeBytes: number;
  audioDurationSec: number;
  replyToMessageId: string;
  replyToPreview: string;
  forwardedFromId: string;
  reactions: Record<string, string[]>; // emoji -> array of userIds
  edited: boolean;
  deleted: boolean;
  pinned: boolean;
  readByIds: string[];
  createdAtMs: number;
  updatedAtMs?: number;
}

export interface MessageAttachmentRecord {
  attachmentId: string;
  conversationId: string;
  messageId: string;
  ownerId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  kind: 'image' | 'pdf' | 'audio' | 'file';
  createdAtMs?: number;
}

export interface StudyGroupRecord {
  groupId: string;
  name: string;
  description: string;
  subject: string;
  type: 'study_group' | 'class_group' | 'study_room';
  classroomId: string;
  ownerId: string;
  ownerName: string;
  isPrivate: boolean;
  joinCode: string;
  memberCount: number;
  coverColor: string;
  conversationId: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface GroupMemberRecord {
  id: string; // `${groupId}_${userId}`
  groupId: string;
  userId: string;
  displayName: string;
  role: 'admin' | 'moderator' | 'member';
  status: 'active' | 'pending' | 'muted';
  joinedAtMs?: number;
}

export interface CommunityRecord {
  communityId: string;
  name: string;
  description: string;
  subject: string;
  type: 'subject' | 'classroom' | 'teacher_managed';
  classroomId: string;
  ownerId: string;
  ownerName: string;
  teacherManaged: boolean;
  memberCount: number;
  postCount: number;
  isPrivate: boolean;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export type CommunityPostType =
  | 'discussion'
  | 'question'
  | 'resource'
  | 'shared_note'
  | 'shared_flashcards'
  | 'announcement'
  | 'study_event';

export interface CommunityPostRecord {
  postId: string;
  communityId: string;
  authorId: string;
  authorName: string;
  authorRole: ConnectRole;
  postType: CommunityPostType;
  title: string;
  body: string;
  tags: string[];
  attachmentUrl: string;
  sharedPayloadJson: string;
  eventDateIso: string;
  pinned: boolean;
  solved: boolean;
  upvotes: number;
  commentCount: number;
  createdAtMs: number;
  updatedAtMs?: number;
}

export interface CommunityCommentRecord {
  commentId: string;
  postId: string;
  communityId: string;
  authorId: string;
  authorName: string;
  authorRole: ConnectRole;
  body: string;
  isAcceptedAnswer: boolean;
  upvotes: number;
  createdAtMs: number;
  updatedAtMs?: number;
}

export type ConnectNotificationType =
  | 'message'
  | 'class_invite'
  | 'class_scheduled'
  | 'class_starting'
  | 'announcement'
  | 'group_invite'
  | 'mention'
  | 'reply'
  | 'assignment'
  | 'community_activity';

export interface ConnectNotificationRecord {
  notificationId: string;
  recipientId: string;
  senderId: string;
  senderName: string;
  type: ConnectNotificationType;
  title: string;
  body: string;
  actionSection: ConnectSection;
  actionRefId: string;
  read: boolean;
  createdAtMs: number;
}

export interface TeacherAnnouncementRecord {
  announcementId: string;
  classroomId: string;
  teacherId: string;
  teacherName: string;
  kind: 'announcement' | 'assignment' | 'material';
  title: string;
  body: string;
  subject: string;
  dueDateIso: string;
  maxPoints: number;
  attachmentUrl: string;
  attachmentName: string;
  pinned: boolean;
  createdAtMs: number;
  updatedAtMs?: number;
}

export interface ClassScheduleRecord {
  scheduleId: string;
  classroomId: string;
  meetingId: string;
  teacherId: string;
  teacherName: string;
  title: string;
  subject: string;
  dayOfWeek: string;
  dateIso: string;
  startTime: string;
  durationMin: number;
  recurring: boolean;
  status: 'scheduled' | 'live' | 'completed' | 'cancelled';
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface SafetyReportRecord {
  reportId: string;
  reporterId: string;
  targetType: 'user' | 'message' | 'post' | 'comment' | 'meeting' | 'group';
  targetId: string;
  targetUserId: string;
  reason: string;
  details: string;
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
  createdAtMs: number;
  updatedAtMs?: number;
}

export interface BlockedUserRecord {
  id: string; // `${blockerId}_${blockedUserId}`
  blockerId: string;
  blockedUserId: string;
  blockedDisplayName: string;
  reason: string;
  createdAtMs: number;
}

// Real-time Classroom Collaboration Types (Synced via WebSocket)
export interface WhiteboardStroke {
  id: string;
  authorId: string;
  color: string;
  width: number;
  tool: 'pen' | 'highlighter' | 'eraser';
  points: { x: number; y: number }[];
}

export interface ClassroomPoll {
  id: string;
  question: string;
  options: { id: string; text: string; votes: string[] }[];
  createdBy: string;
  createdByName: string;
  closed: boolean;
  createdAtMs: number;
}

export interface ClassroomQaItem {
  id: string;
  authorId: string;
  authorName: string;
  question: string;
  upvotes: string[];
  answered: boolean;
  answerText?: string;
  createdAtMs: number;
}

export interface BreakoutRoom {
  id: string;
  name: string;
  topic: string;
  participantIds: string[];
  isOpen: boolean;
}

export interface LiveChatItem {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl?: string;
  text: string;
  breakoutRoomId: string;
  isAnnouncement?: boolean;
  createdAtMs: number;
}

export interface LivePeerInfo {
  userId: string;
  displayName: string;
  avatarUrl: string;
  role: 'host' | 'co_host' | 'participant';
  audioEnabled: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  breakoutRoomId: string;
  status: 'waiting' | 'admitted';
  joinedAtMs: number;
}
