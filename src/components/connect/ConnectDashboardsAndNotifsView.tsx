import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Bell,
  BellOff,
  BookOpen,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  Clock,
  Flame,
  GraduationCap,
  Megaphone,
  MessageSquare,
  Moon,
  Play,
  Plus,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  ClassroomMemberRecord,
  ClassroomRecord,
  ClassScheduleRecord,
  ConnectNotificationPrefs,
  ConnectNotificationRecord,
  ConnectSection,
  ConnectUserProfile,
  ConversationRecord,
  LiveMeetingRecord,
  MeetingAttendanceRecord,
  SafetyReportRecord,
  TeacherAnnouncementRecord,
  UserPermissionsRecord,
} from '../../types/connect';
import {
  adminApproveTeacherRole,
  createClassroom,
  createLiveMeetingDoc,
  createTeacherAnnouncement,
  deleteConnectNotification,
  joinClassroomByCode,
  listClassroomMembers,
  listPendingTeacherRequests,
  listSafetyReports,
  listTeacherAnnouncements,
  listUserAttendance,
  markConnectNotificationRead,
  updateSafetyReportStatus,
  updateUserPermissionsSelf,
} from '../../lib/connectStore';

interface ConnectDashboardsAndNotifsViewProps {
  section: 'connect_dashboard' | 'teacher_dashboard' | 'notifications';
  currentUserId: string;
  myProfile: ConnectUserProfile;
  myPermissions: UserPermissionsRecord;
  onPermissionsChange: (next: UserPermissionsRecord) => void;
  classrooms: ClassroomRecord[];
  onRefreshClassrooms: () => void;
  meetings: LiveMeetingRecord[];
  schedules: ClassScheduleRecord[];
  conversations: ConversationRecord[];
  notifications: ConnectNotificationRecord[];
  onNavigateSection: (sec: ConnectSection) => void;
  onOpenConversation: (conversationId: string) => void;
  onLaunchLiveMeeting: (meetingId: string) => void;
}

export const ConnectDashboardsAndNotifsView: React.FC<ConnectDashboardsAndNotifsViewProps> = ({
  section,
  currentUserId,
  myProfile,
  myPermissions,
  onPermissionsChange,
  classrooms,
  onRefreshClassrooms,
  meetings,
  schedules,
  conversations,
  notifications,
  onNavigateSection,
  onOpenConversation,
  onLaunchLiveMeeting,
}) => {
  const [announcements, setAnnouncements] = useState<TeacherAnnouncementRecord[]>([]);
  const [attendance, setAttendance] = useState<MeetingAttendanceRecord[]>([]);
  const [joinClassCode, setJoinClassCode] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Teacher Dashboard state
  const [clsTitle, setClsTitle] = useState('');
  const [clsSubject, setClsSubject] = useState('Mathematics');
  const [clsGrade, setClsGrade] = useState('Grade 10');
  const [clsDesc, setClsDesc] = useState('');
  const [clsRequireApproval, setClsRequireApproval] = useState(false);

  const [annKind, setAnnKind] = useState<'announcement' | 'assignment' | 'material'>('announcement');
  const [annClassroomId, setAnnClassroomId] = useState('');
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annDueDate, setAnnDueDate] = useState('');
  const [annMaxPoints, setAnnMaxPoints] = useState(100);

  const [classroomMembers, setClassroomMembers] = useState<ClassroomMemberRecord[]>([]);
  const [reports, setReports] = useState<SafetyReportRecord[]>([]);
  const [pendingTeachers, setPendingTeachers] = useState<UserPermissionsRecord[]>([]);

  // Notifications state
  const [notifFilter, setNotifFilter] = useState<'all' | 'unread' | 'classes' | 'messages'>('all');
  const [pushPerm, setPushPerm] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );

  const isTeacherOrAdmin = myPermissions.verifiedTeacher || myPermissions.role === 'admin';
  const isAdmin = myPermissions.role === 'admin';

  useEffect(() => {
    listTeacherAnnouncements().then(setAnnouncements).catch(() => {});
    listUserAttendance(currentUserId).then(setAttendance).catch(() => {});
    if (isTeacherOrAdmin) {
      listClassroomMembers().then(setClassroomMembers).catch(() => {});
      listSafetyReports(true, currentUserId).then(setReports).catch(() => {});
    }
    if (isAdmin) {
      listPendingTeacherRequests().then(setPendingTeachers).catch(() => {});
    }
  }, [currentUserId, isTeacherOrAdmin, isAdmin, section]);

  const profileCompletion = useMemo(() => {
    let score = 20;
    if (myProfile.fullName) score += 15;
    if (myProfile.avatarUrl) score += 15;
    if (myProfile.bio) score += 15;
    if (myProfile.subjects.length > 0) score += 15;
    if (myProfile.educationLevel) score += 10;
    if (myProfile.learningInterests.length > 0) score += 10;
    return Math.min(100, score);
  }, [myProfile]);

  const handleJoinClassroom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinClassCode.trim()) return;
    setNotice(null);
    try {
      const joined = await joinClassroomByCode(joinClassCode, currentUserId, myProfile.fullName);
      setJoinClassCode('');
      onRefreshClassrooms();
      setNotice({
        kind: 'ok',
        text: joined.requireApproval
          ? `Enrollment requested for "${joined.title}". Awaiting teacher approval.`
          : `Enrolled in "${joined.title}"!`,
      });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Unable to join classroom.' });
    }
  };

  const handleCreateClassroom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clsTitle.trim()) return;
    setNotice(null);
    try {
      const created = await createClassroom({
        teacherId: currentUserId,
        teacherName: myProfile.fullName,
        title: clsTitle.trim(),
        subject: clsSubject.trim() || 'General',
        gradeLevel: clsGrade.trim(),
        description: clsDesc.trim(),
        requireApproval: clsRequireApproval,
      });
      setClsTitle('');
      setClsDesc('');
      onRefreshClassrooms();
      setNotice({ kind: 'ok', text: `Classroom "${created.title}" created! Join code: ${created.joinCode}` });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to create classroom.' });
    }
  };

  const handlePostAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    setNotice(null);
    const chosenClass = classrooms.find((c) => c.classroomId === annClassroomId);
    try {
      const created = await createTeacherAnnouncement({
        classroomId: annClassroomId || 'general',
        teacherId: currentUserId,
        teacherName: myProfile.fullName,
        kind: annKind,
        title: annTitle.trim(),
        body: annBody.trim(),
        subject: chosenClass?.subject || 'General',
        dueDateIso: annKind === 'assignment' ? annDueDate : '',
        maxPoints: annKind === 'assignment' ? annMaxPoints : 0,
      });
      setAnnouncements((prev) => [created, ...prev]);
      setAnnTitle('');
      setAnnBody('');
      setNotice({ kind: 'ok', text: `Published ${annKind}: "${created.title}".` });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to publish.' });
    }
  };

  const updateNotifPref = async (key: keyof ConnectNotificationPrefs, val: boolean) => {
    const nextPrefs = { ...myPermissions.notifPrefs, [key]: val };
    await updateUserPermissionsSelf(currentUserId, { notifPrefs: nextPrefs });
    onPermissionsChange({ ...myPermissions, notifPrefs: nextPrefs });
  };

  const handleEnableBrowserPush = async () => {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setPushPerm(perm);
    if (perm === 'granted') {
      await updateNotifPref('browserPush', true);
      new Notification('SCARVEX CONNECT', {
        body: 'Live classroom and message notifications are now active.',
      });
    }
  };

  // ============================================================================
  // VIEW 1: NOTIFICATIONS CENTER
  // ============================================================================
  if (section === 'notifications') {
    const filteredNotifs = notifications.filter((n) => {
      if (notifFilter === 'unread') return !n.read;
      if (notifFilter === 'classes') {
        return ['class_invite', 'class_scheduled', 'class_starting', 'announcement', 'assignment'].includes(n.type);
      }
      if (notifFilter === 'messages') return n.type === 'message' || n.type === 'reply' || n.type === 'mention';
      return true;
    });

    const unreadCount = notifications.filter((n) => !n.read).length;

    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-white/10 pb-5">
          <div>
            <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#A1A1AA]">
              SCARVEX CONNECT · ALERTS & QUIET HOURS
            </p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-white">
              Notifications ({unreadCount} unread)
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await Promise.all(
                    notifications
                      .filter((n) => !n.read)
                      .map((n) => markConnectNotificationRead(n.notificationId)),
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#222222] px-3.5 py-2 text-xs text-[#FFFFFF] hover:text-white"
              >
                <CheckCheck className="h-3.5 w-3.5 text-[#FFFFFF]" />
                Mark All Read
              </button>
            )}
            {pushPerm !== 'granted' && pushPerm !== 'unsupported' && (
              <button
                type="button"
                onClick={handleEnableBrowserPush}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
              >
                <Bell className="h-3.5 w-3.5" />
                Enable Browser Alerts
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_340px]">
          {/* Feed */}
          <div className="space-y-3">
            <div className="flex items-center gap-1.5">
              {(['all', 'unread', 'classes', 'messages'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setNotifFilter(tab)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize ${
                    notifFilter === tab
                      ? 'bg-[#FFFFFF] text-[#000000]'
                      : 'border border-white/10 bg-[#181818] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {filteredNotifs.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#181818] p-10 text-center text-xs text-[#A1A1AA]">
                You are all caught up! Real-time alerts for messages, classes, replies, and assignments will appear here.
              </div>
            ) : (
              <div className="divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/10 bg-[#181818]">
                {filteredNotifs.map((n) => (
                  <div
                    key={n.notificationId}
                    className={`flex items-start justify-between gap-3 p-4 transition-colors ${
                      n.read ? 'bg-transparent' : 'bg-[#D0D0D0]/[0.06]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={async () => {
                        if (!n.read) await markConnectNotificationRead(n.notificationId);
                        if (n.actionSection === 'messages' && n.actionRefId) {
                          onOpenConversation(n.actionRefId);
                        } else {
                          onNavigateSection(n.actionSection);
                        }
                      }}
                      className="flex-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        {!n.read && <span className="h-2 w-2 rounded-full bg-[#FFFFFF]" />}
                        <p className="text-sm font-medium text-white">{n.title}</p>
                      </div>
                      <p className="mt-1 text-xs text-[#A1A1AA]">{n.body}</p>
                      <p className="mt-1.5 font-mono text-[10px] text-[#A1A1AA]">
                        {new Date(n.createdAtMs).toLocaleString()} · {n.type.replace('_', ' ')}
                      </p>
                    </button>
                    <button
                      type="button"
                      title="Delete notification"
                      onClick={() => deleteConnectNotification(n.notificationId)}
                      className="rounded-lg p-1.5 text-[#A1A1AA] hover:bg-white/5 hover:text-[#FFFFFF]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Preferences & Quiet Hours */}
          <aside className="space-y-4">
            <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Quiet Hours</h3>
                <Moon className="h-4 w-4 text-[#FFFFFF]" />
              </div>
              <label className="flex items-center justify-between text-xs text-[#D0D0D0] cursor-pointer">
                <span>Pause push alerts during study sleep</span>
                <input
                  type="checkbox"
                  checked={myPermissions.quietHoursEnabled}
                  onChange={async (e) => {
                    const enabled = e.target.checked;
                    await updateUserPermissionsSelf(currentUserId, { quietHoursEnabled: enabled });
                    onPermissionsChange({ ...myPermissions, quietHoursEnabled: enabled });
                  }}
                  className="accent-[#D0D0D0]"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] text-[#A1A1AA]">Start</label>
                  <input
                    type="time"
                    value={myPermissions.quietHoursStart}
                    onChange={async (e) => {
                      const val = e.target.value;
                      await updateUserPermissionsSelf(currentUserId, { quietHoursStart: val });
                      onPermissionsChange({ ...myPermissions, quietHoursStart: val });
                    }}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#111111] px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#A1A1AA]">End</label>
                  <input
                    type="time"
                    value={myPermissions.quietHoursEnd}
                    onChange={async (e) => {
                      const val = e.target.value;
                      await updateUserPermissionsSelf(currentUserId, { quietHoursEnd: val });
                      onPermissionsChange({ ...myPermissions, quietHoursEnd: val });
                    }}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#111111] px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">Notification Preferences</h3>
              {(
                [
                  ['messages', 'New messages'],
                  ['classInvites', 'Live class invitations'],
                  ['scheduledClasses', 'Scheduled classes'],
                  ['classReminders', 'Class reminders'],
                  ['teacherAnnouncements', 'Teacher announcements'],
                  ['groupInvites', 'Study group invitations'],
                  ['repliesAndMentions', 'Replies & mentions'],
                  ['assignments', 'Assignments & due dates'],
                  ['communityActivity', 'Community activity'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between text-xs text-[#D0D0D0] cursor-pointer"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(myPermissions.notifPrefs[key])}
                    onChange={(e) => updateNotifPref(key, e.target.checked)}
                    className="accent-[#D0D0D0]"
                  />
                </label>
              ))}
            </div>
          </aside>
        </div>
      </div>
    );
  }

  // ============================================================================
  // VIEW 2: VERIFIED TEACHER & ADMIN DASHBOARD
  // ============================================================================
  if (section === 'teacher_dashboard') {
    if (!isTeacherOrAdmin) {
      return (
        <div className="rounded-2xl border border-white/10 bg-[#181818] p-10 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#292929] bg-[#181818]">
            <Shield className="h-7 w-7 text-[#FFFFFF]" />
          </div>
          <h2 className="text-xl font-semibold text-white">Verified Educator Workspace</h2>
          <p className="mx-auto max-w-md text-sm text-[#A1A1AA]">
            Classroom creation, student roster controls, official announcements, and moderation tools are protected for verified teachers and platform administrators.
          </p>
          <p className="text-xs font-mono text-[#A1A1AA]">
            Current verification status: {myPermissions.teacherVerificationStatus}
          </p>
          <button
            type="button"
            onClick={() => onNavigateSection('profile_settings')}
            className="inline-flex items-center gap-2 rounded-xl bg-[#FFFFFF] px-5 py-2.5 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
          >
            <ShieldCheck className="h-4 w-4" />
            Request Teacher Verification in Profile Settings
          </button>
        </div>
      );
    }

    const myClassrooms = isAdmin
      ? classrooms
      : classrooms.filter((c) => c.teacherId === currentUserId);

    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-white/10 pb-5">
          <div>
            <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#FFFFFF]">
              SCARVEX CONNECT · {isAdmin ? 'ADMIN & EDUCATOR CONTROL' : 'VERIFIED TEACHER WORKSPACE'}
            </p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-white">
              Teacher Classroom & Moderation Hub
            </h2>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onNavigateSection('schedule_classes')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#222222] px-3.5 py-2 text-xs text-[#FFFFFF] hover:text-white"
            >
              <Calendar className="h-3.5 w-3.5" />
              Schedule Lesson
            </button>
            <button
              type="button"
              onClick={async () => {
                const m = await createLiveMeetingDoc({
                  hostId: currentUserId,
                  hostName: myProfile.fullName,
                  title: `${myProfile.fullName}'s Live Class`,
                  subject: myProfile.subjects[0] || 'General',
                  scheduledStartAtMs: Date.now(),
                  durationMin: 60,
                  waitingRoomEnabled: true,
                  status: 'live',
                });
                onLaunchLiveMeeting(m.meetingId);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
            >
              <Video className="h-3.5 w-3.5" />
              Start Live Class
            </button>
          </div>
        </div>

        {notice && (
          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs ${
              notice.kind === 'ok'
                ? 'border-[#292929] bg-[#181818] text-[#FFFFFF]'
                : 'border-[#292929] bg-[#181818] text-[#FFFFFF]'
            }`}
          >
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Admin-Only Pending Teacher Verification Approvals */}
        {isAdmin && pendingTeachers.length > 0 && (
          <section className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                Pending Teacher Verification Requests ({pendingTeachers.length})
              </h3>
              <ShieldCheck className="h-4 w-4 text-[#FFFFFF]" />
            </div>
            <div className="divide-y divide-white/10">
              {pendingTeachers.map((req) => (
                <div
                  key={req.userId}
                  className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between text-xs"
                >
                  <div>
                    <p className="font-medium text-white">
                      {req.institutionName || 'Educator Applicant'} ·{' '}
                      <span className="font-mono text-[#A1A1AA]">{req.userId.slice(0, 12)}</span>
                    </p>
                    <p className="mt-0.5 text-[#A1A1AA]">{req.teacherNote || 'No note provided.'}</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await adminApproveTeacherRole(req.userId, true);
                        setPendingTeachers((prev) => prev.filter((x) => x.userId !== req.userId));
                        setNotice({ kind: 'ok', text: 'Teacher role approved securely in Firestore.' });
                      }}
                      className="rounded-lg bg-[#FFFFFF] px-3 py-1.5 font-medium text-[#000000] hover:bg-[#E4E4E7]"
                    >
                      Approve Teacher
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await adminApproveTeacherRole(req.userId, false);
                        setPendingTeachers((prev) => prev.filter((x) => x.userId !== req.userId));
                        setNotice({ kind: 'ok', text: 'Teacher verification request declined.' });
                      }}
                      className="rounded-lg border border-[#292929] px-3 py-1.5 text-[#FFFFFF]"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Create Classroom & Publish Announcement/Assignment */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <form
            onSubmit={handleCreateClassroom}
            className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-3.5"
          >
            <h3 className="text-sm font-semibold text-white">Create Classroom</h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                required
                value={clsTitle}
                onChange={(e) => setClsTitle(e.target.value)}
                placeholder="Classroom Title (e.g. Physics 101)"
                className="rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={clsSubject}
                onChange={(e) => setClsSubject(e.target.value)}
                placeholder="Subject"
                className="rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white"
              />
            </div>
            <input
              type="text"
              value={clsGrade}
              onChange={(e) => setClsGrade(e.target.value)}
              placeholder="Grade / Level (e.g. Grade 11 · Honors)"
              className="w-full rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white"
            />
            <textarea
              rows={2}
              value={clsDesc}
              onChange={(e) => setClsDesc(e.target.value)}
              placeholder="Syllabus overview..."
              className="w-full rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white"
            />
            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 text-xs text-[#D0D0D0] cursor-pointer">
                <input
                  type="checkbox"
                  checked={clsRequireApproval}
                  onChange={(e) => setClsRequireApproval(e.target.checked)}
                  className="accent-[#D0D0D0]"
                />
                Require enrollment approval
              </label>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Classroom
              </button>
            </div>
          </form>

          <form
            onSubmit={handlePostAnnouncement}
            className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Post Announcement / Assignment</h3>
              <div className="inline-flex rounded-lg border border-white/10 bg-[#111111] p-0.5 text-[11px]">
                {(['announcement', 'assignment', 'material'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setAnnKind(k)}
                    className={`rounded-md px-2 py-1 capitalize ${
                      annKind === k ? 'bg-[#FFFFFF] text-[#000000]' : 'text-[#A1A1AA]'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                required
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Title..."
                className="rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white"
              />
              <select
                value={annClassroomId}
                onChange={(e) => setAnnClassroomId(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
              >
                <option value="">All Students / General</option>
                {myClassrooms.map((c) => (
                  <option key={c.classroomId} value={c.classroomId}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>

            {annKind === 'assignment' && (
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="date"
                  value={annDueDate}
                  onChange={(e) => setAnnDueDate(e.target.value)}
                  className="rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white"
                />
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={annMaxPoints}
                  onChange={(e) => setAnnMaxPoints(Number(e.target.value) || 100)}
                  placeholder="Max points"
                  className="rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white"
                />
              </div>
            )}

            <textarea
              rows={2}
              required
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              placeholder="Write instructions, study links, or announcement details..."
              className="w-full rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
              >
                <Megaphone className="h-3.5 w-3.5" />
                Publish
              </button>
            </div>
          </form>
        </div>

        {/* My Classrooms Roster & Safety Moderation Queue */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">
              Active Classrooms ({myClassrooms.length})
            </h3>
            {myClassrooms.length === 0 ? (
              <p className="text-xs text-[#A1A1AA]">Create your first classroom above to generate a student join code.</p>
            ) : (
              <div className="space-y-2.5">
                {myClassrooms.map((c) => {
                  const enrolled = classroomMembers.filter((m) => m.classroomId === c.classroomId);
                  return (
                    <div
                      key={c.classroomId}
                      className="rounded-xl border border-white/10 bg-[#111111] p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <p className="font-semibold text-white">{c.title}</p>
                        <span className="font-mono text-[#FFFFFF]">{c.joinCode}</span>
                      </div>
                      <p className="mt-0.5 text-[#A1A1AA]">
                        {c.subject} · {c.gradeLevel || 'All Levels'} · {Math.max(c.memberCount, enrolled.length)} members
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                Safety & Moderation Queue ({reports.filter((r) => r.status === 'open').length} open)
              </h3>
              <ShieldAlert className="h-4 w-4 text-[#D0D0D0]" />
            </div>
            {reports.length === 0 ? (
              <p className="text-xs text-[#A1A1AA]">No safety reports logged. All student spaces are healthy.</p>
            ) : (
              <div className="max-h-72 overflow-y-auto space-y-2">
                {reports.map((rpt) => (
                  <div
                    key={rpt.reportId}
                    className="rounded-xl border border-white/10 bg-[#111111] p-3 text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-white">
                        [{rpt.targetType}] {rpt.reason}
                      </span>
                      <span className="font-mono text-[10px] uppercase text-[#A1A1AA]">{rpt.status}</span>
                    </div>
                    <p className="text-[#A1A1AA]">{rpt.details}</p>
                    {rpt.status === 'open' && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await updateSafetyReportStatus(rpt.reportId, 'resolved');
                            setReports((prev) =>
                              prev.map((x) => (x.reportId === rpt.reportId ? { ...x, status: 'resolved' } : x)),
                            );
                          }}
                          className="rounded-lg bg-[#FFFFFF] px-2.5 py-1 text-[11px] text-[#000000]"
                        >
                          Resolve
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await updateSafetyReportStatus(rpt.reportId, 'dismissed');
                            setReports((prev) =>
                              prev.map((x) => (x.reportId === rpt.reportId ? { ...x, status: 'dismissed' } : x)),
                            );
                          }}
                          className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-[#D0D0D0]"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // VIEW 3: CONNECT STUDENT DASHBOARD (Home)
  // ============================================================================
  const liveNow = meetings.filter((m) => m.status === 'live');
  const assignments = announcements.filter((a) => a.kind === 'assignment');
  const teacherNotes = announcements.filter((a) => a.kind !== 'assignment');

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#181818] p-6 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#FFFFFF]">
            SCARVEX CONNECT · SOCIAL LEARNING HUB
          </p>
          <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-white">
            Welcome back, {myProfile.fullName}
          </h2>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            @{myProfile.username} · {myProfile.verifiedTeacher ? 'Verified Teacher' : 'Student'} ·{' '}
            {myProfile.isMinor ? 'Under-18 Safety Shield Active' : 'Standard Privacy'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigateSection('live_classes')}
            className="inline-flex items-center gap-2 rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
          >
            <Video className="h-4 w-4" />
            Live Classes
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('messages')}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#222222] px-4 py-2.5 text-xs font-medium text-white hover:border-white/20"
          >
            <MessageSquare className="h-4 w-4" />
            Messages
          </button>
          {isTeacherOrAdmin && (
            <button
              type="button"
              onClick={() => onNavigateSection('teacher_dashboard')}
              className="inline-flex items-center gap-2 rounded-xl border border-[#292929] bg-[#181818] px-4 py-2.5 text-xs font-medium text-[#FFFFFF] hover:bg-[#222222]"
            >
              <GraduationCap className="h-4 w-4" />
              Teacher Workspace
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs ${
            notice.kind === 'ok'
              ? 'border-[#292929] bg-[#181818] text-[#FFFFFF]'
              : 'border-[#292929] bg-[#181818] text-[#FFFFFF]'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Key Metrics Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-[#181818] p-4">
          <p className="text-xs text-[#A1A1AA]">Live Classes Now</p>
          <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-white">
            {liveNow.length}
          </p>
          <p className="mt-1 text-[11px] text-[#A1A1AA]">{schedules.length} scheduled</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#181818] p-4">
          <p className="text-xs text-[#A1A1AA]">Conversations</p>
          <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-white">
            {conversations.length}
          </p>
          <p className="mt-1 text-[11px] text-[#A1A1AA]">Real-time messaging</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#181818] p-4">
          <p className="text-xs text-[#A1A1AA]">Attendance Logged</p>
          <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-white">
            {attendance.length}
          </p>
          <p className="mt-1 text-[11px] text-[#A1A1AA]">Verified class sessions</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#181818] p-4">
          <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
            <span>Profile Setup</span>
            <span className="font-mono text-[#FFFFFF]">{profileCompletion}%</span>
          </div>
          <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-white/10">
            <div
              style={{ width: `${profileCompletion}%` }}
              className="h-full rounded-full bg-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            onClick={() => onNavigateSection('profile_settings')}
            className="mt-2 text-[11px] text-[#FFFFFF] hover:underline"
          >
            Complete profile →
          </button>
        </div>
      </div>

      {/* Main Content Columns */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Column 1: Timetable & Live Classes */}
        <section className="space-y-4 lg:col-span-2">
          <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Upcoming & Live Classes</h3>
              <button
                type="button"
                onClick={() => onNavigateSection('schedule_classes')}
                className="text-xs text-[#FFFFFF] hover:underline"
              >
                Full timetable
              </button>
            </div>

            {liveNow.length === 0 && schedules.length === 0 ? (
              <p className="py-4 text-xs text-[#A1A1AA]">
                No classes scheduled yet. Start an instant WebRTC classroom or schedule one anytime.
              </p>
            ) : (
              <div className="space-y-2.5">
                {liveNow.slice(0, 3).map((m) => (
                  <div
                    key={m.meetingId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#292929] bg-[#222222] p-3.5"
                  >
                    <div>
                      <p className="text-xs font-mono text-[#D0D0D0]">LIVE NOW · {m.meetingId}</p>
                      <p className="mt-0.5 text-sm font-medium text-white">{m.title}</p>
                      <p className="text-xs text-[#A1A1AA]">Host: {m.hostName}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onLaunchLiveMeeting(m.meetingId)}
                      className="rounded-xl bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
                    >
                      Join
                    </button>
                  </div>
                ))}

                {schedules.slice(0, 4).map((s) => (
                  <div
                    key={s.scheduleId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#111111] p-3.5 text-xs"
                  >
                    <div>
                      <p className="font-medium text-white">{s.title}</p>
                      <p className="mt-0.5 font-mono text-[#A1A1AA]">
                        {s.dayOfWeek} · {s.dateIso} {s.startTime} ({s.durationMin}m) · {s.teacherName}
                      </p>
                    </div>
                    {s.meetingId && (
                      <button
                        type="button"
                        onClick={() => onLaunchLiveMeeting(s.meetingId)}
                        className="rounded-lg border border-white/10 bg-[#222222] px-3 py-1.5 text-[#FFFFFF] hover:border-[#FFFFFF]"
                      >
                        Enter
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Announcements & Assignments */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Teacher Announcements</h3>
                <Megaphone className="h-4 w-4 text-[#FFFFFF]" />
              </div>
              {teacherNotes.length === 0 ? (
                <p className="text-xs text-[#A1A1AA]">No announcements yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {teacherNotes.slice(0, 4).map((a) => (
                    <div key={a.announcementId} className="rounded-xl border border-white/10 bg-[#111111] p-3 text-xs">
                      <p className="font-medium text-white">{a.title}</p>
                      <p className="mt-1 line-clamp-2 text-[#A1A1AA]">{a.body}</p>
                      <p className="mt-1.5 font-mono text-[10px] text-[#A1A1AA]">
                        {a.teacherName} · {a.subject}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Pending Assignments</h3>
                <ClipboardList className="h-4 w-4 text-[#D0D0D0]" />
              </div>
              {assignments.length === 0 ? (
                <p className="text-xs text-[#A1A1AA]">No pending classroom assignments.</p>
              ) : (
                <div className="space-y-2.5">
                  {assignments.slice(0, 4).map((a) => (
                    <div key={a.announcementId} className="rounded-xl border border-white/10 bg-[#111111] p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <p className="font-medium text-white">{a.title}</p>
                        {a.maxPoints > 0 && (
                          <span className="font-mono text-[10px] text-[#FFFFFF]">{a.maxPoints} pts</span>
                        )}
                      </div>
                      <p className="mt-1 line-clamp-2 text-[#A1A1AA]">{a.body}</p>
                      {a.dueDateIso && (
                        <p className="mt-1.5 font-mono text-[10px] text-[#FFFFFF]">
                          Due: {a.dueDateIso}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Column 2: Join Classroom, Recent Chats & Progress */}
        <aside className="space-y-4">
          {/* Join Classroom by Code */}
          <form
            onSubmit={handleJoinClassroom}
            className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-3"
          >
            <h3 className="text-sm font-semibold text-white">Join a Classroom</h3>
            <p className="text-xs text-[#A1A1AA]">
              Enter your teacher&apos;s join code (e.g. <span className="font-mono text-[#FFFFFF]">SCX-XXXXXX</span>).
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={joinClassCode}
                onChange={(e) => setJoinClassCode(e.target.value)}
                placeholder="SCX-XXXXXX"
                className="flex-1 rounded-xl border border-white/10 bg-[#111111] px-3 py-2 font-mono text-xs text-white"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
              >
                Join
              </button>
            </div>
          </form>

          {/* Recent Messages */}
          <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Recent Messages</h3>
              <button
                type="button"
                onClick={() => onNavigateSection('messages')}
                className="text-xs text-[#FFFFFF] hover:underline"
              >
                Open inbox
              </button>
            </div>
            {conversations.length === 0 ? (
              <p className="text-xs text-[#A1A1AA]">No conversations started yet.</p>
            ) : (
              <div className="space-y-2">
                {conversations.slice(0, 4).map((c) => (
                  <button
                    key={c.conversationId}
                    type="button"
                    onClick={() => onOpenConversation(c.conversationId)}
                    className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-[#111111] px-3 py-2.5 text-left text-xs hover:border-[#FFFFFF]"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-white">{c.title}</p>
                      <p className="truncate text-[11px] text-[#A1A1AA]">{c.lastMessagePreview}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Learning Achievements Summary */}
          <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Learning Progress</h3>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl border border-white/10 bg-[#111111] p-3">
                <p className="text-[#A1A1AA]">Total XP</p>
                <p className="mt-1 inline-flex items-center gap-1 font-mono text-sm font-semibold text-white">
                  <Sparkles className="h-3.5 w-3.5 text-[#D0D0D0]" />
                  {myProfile.xp.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#111111] p-3">
                <p className="text-[#A1A1AA]">Streak</p>
                <p className="mt-1 inline-flex items-center gap-1 font-mono text-sm font-semibold text-white">
                  <Flame className="h-3.5 w-3.5 text-[#D0D0D0]" />
                  {myProfile.streakDays}d
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#111111] p-3">
                <p className="text-[#A1A1AA]">Badges</p>
                <p className="mt-1 inline-flex items-center gap-1 font-mono text-sm font-semibold text-white">
                  <Award className="h-3.5 w-3.5 text-[#D0D0D0]" />
                  {myProfile.badgeCount}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#111111] p-3">
                <p className="text-[#A1A1AA]">Subjects</p>
                <p className="mt-1 inline-flex items-center gap-1 font-mono text-sm font-semibold text-white">
                  <BookOpen className="h-3.5 w-3.5 text-[#A1A1AA]" />
                  {myProfile.subjects.length}
                </p>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
