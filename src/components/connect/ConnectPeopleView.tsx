import React, { useMemo, useState } from 'react';
import {
  Award,
  Ban,
  BookOpen,
  CheckCircle2,
  Flag,
  Flame,
  GraduationCap,
  Languages,
  MessageSquare,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  BlockedUserRecord,
  ConnectUserProfile,
  ConversationRecord,
  UserPermissionsRecord,
} from '../../types/connect';
import {
  blockConnectUser,
  createConversation,
  submitSafetyReport,
} from '../../lib/connectStore';
import { sanitizeAvatarUrl, sanitizeCssBackgroundUrl } from '../../lib/safeUrl';

interface ConnectPeopleViewProps {
  currentUserId: string;
  myProfile: ConnectUserProfile;
  myPermissions: UserPermissionsRecord;
  people: ConnectUserProfile[];
  loadingPeople: boolean;
  onRefreshPeople: () => void;
  onlineUserIds: string[];
  conversations: ConversationRecord[];
  blockedUsers: BlockedUserRecord[];
  onOpenConversation: (conversationId: string) => void;
}

export const ConnectPeopleView: React.FC<ConnectPeopleViewProps> = ({
  currentUserId,
  myProfile,
  myPermissions,
  people,
  loadingPeople,
  onRefreshPeople,
  onlineUserIds,
  conversations,
  blockedUsers,
  onOpenConversation,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'teachers' | 'students'>('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [selectedPerson, setSelectedPerson] = useState<ConnectUserProfile | null>(null);
  const [reportTarget, setReportTarget] = useState<ConnectUserProfile | null>(null);
  const [reportReason, setReportReason] = useState('Harassment or inappropriate behavior');
  const [reportDetails, setReportDetails] = useState('');
  const [reportConsent, setReportConsent] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const onlineSet = useMemo(() => new Set(onlineUserIds), [onlineUserIds]);
  const blockedSet = useMemo(
    () => new Set(blockedUsers.map((b) => b.blockedUserId)),
    [blockedUsers],
  );

  const allSubjects = useMemo(() => {
    const s = new Set<string>();
    for (const p of people) {
      for (const subj of p.subjects) {
        if (subj.trim()) s.add(subj.trim());
      }
    }
    return Array.from(s).sort();
  }, [people]);

  const filteredPeople = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return people
      .filter((p) => p.userId !== currentUserId && !blockedSet.has(p.userId))
      .filter((p) => {
        if (roleFilter === 'teachers') return p.verifiedTeacher || p.role === 'teacher' || p.role === 'admin';
        if (roleFilter === 'students') return !p.verifiedTeacher && p.role === 'student';
        return true;
      })
      .filter((p) => {
        if (subjectFilter === 'all') return true;
        return p.subjects.some((s) => s.toLowerCase() === subjectFilter.toLowerCase());
      })
      .filter((p) => {
        if (!q) return true;
        return (
          p.fullName.toLowerCase().includes(q) ||
          p.username.toLowerCase().includes(q) ||
          p.bio.toLowerCase().includes(q) ||
          p.institution.toLowerCase().includes(q) ||
          p.subjects.some((s) => s.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const aOnline = onlineSet.has(a.userId) ? 1 : 0;
        const bOnline = onlineSet.has(b.userId) ? 1 : 0;
        if (aOnline !== bOnline) return bOnline - aOnline;
        if (a.verifiedTeacher !== b.verifiedTeacher) return Number(b.verifiedTeacher) - Number(a.verifiedTeacher);
        return b.xp - a.xp;
      });
  }, [people, currentUserId, blockedSet, roleFilter, subjectFilter, searchQuery, onlineSet]);

  const canMessageTarget = (target: ConnectUserProfile): { allowed: boolean; reason?: string } => {
    if (blockedSet.has(target.userId)) {
      return { allowed: false, reason: 'You have blocked this user.' };
    }
    if (myProfile.isMinor && !myProfile.guardianApproved && !target.verifiedTeacher && target.role !== 'admin') {
      return {
        allowed: false,
        reason: 'Under-18 safety policy: Direct messages are restricted to verified teachers until guardian consent is confirmed.',
      };
    }
    if (target.allowDirectMessagesFrom === 'teachers_only' && !myPermissions.verifiedTeacher && myPermissions.role !== 'admin') {
      return {
        allowed: false,
        reason: 'This learner only accepts direct messages from verified teachers.',
      };
    }
    return { allowed: true };
  };

  const handleStartMessage = async (target: ConnectUserProfile) => {
    const policy = canMessageTarget(target);
    if (!policy.allowed) {
      setFeedback({ kind: 'err', text: policy.reason || 'Messaging is restricted for this user.' });
      return;
    }

    // Reuse existing 1-on-1 conversation if one already exists
    const existing = conversations.find(
      (c) =>
        (c.type === 'direct' || c.type === 'teacher_student') &&
        c.memberIds.length === 2 &&
        c.memberIds.includes(currentUserId) &&
        c.memberIds.includes(target.userId),
    );
    if (existing) {
      onOpenConversation(existing.conversationId);
      return;
    }

    setBusyUid(target.userId);
    setFeedback(null);
    try {
      const isTeacherChat =
        target.verifiedTeacher || myPermissions.verifiedTeacher || target.role === 'admin';
      const convId = await createConversation({
        createdBy: currentUserId,
        creatorName: myProfile.fullName,
        type: isTeacherChat ? 'teacher_student' : 'direct',
        title: `${target.fullName} & ${myProfile.fullName}`,
        memberIds: [currentUserId, target.userId],
      });
      onOpenConversation(convId);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to start conversation.',
      });
    } finally {
      setBusyUid(null);
    }
  };

  const handleBlock = async (target: ConnectUserProfile) => {
    setBusyUid(target.userId);
    try {
      await blockConnectUser({
        blockerId: currentUserId,
        blockedUserId: target.userId,
        blockedDisplayName: target.fullName,
        reason: 'Blocked from People directory',
      });
      setSelectedPerson(null);
      setFeedback({ kind: 'ok', text: `${target.fullName} has been blocked. Manage blocked accounts in Profile Settings.` });
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to block user.' });
    } finally {
      setBusyUid(null);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget) return;
    if (!reportConsent) {
      setFeedback({
        kind: 'err',
        text: 'Please agree to the Privacy Policy and Terms & Conditions before submitting.',
      });
      return;
    }
    setBusyUid(reportTarget.userId);
    try {
      await submitSafetyReport({
        reporterId: currentUserId,
        targetType: 'user',
        targetId: reportTarget.userId,
        targetUserId: reportTarget.userId,
        reason: reportReason,
        details: reportDetails.trim() || 'Reported from SCARVEX CONNECT People directory.',
      });
      setFeedback({ kind: 'ok', text: 'Safety report submitted to SCARVEX moderators.' });
      setReportTarget(null);
      setReportDetails('');
      setReportConsent(false);
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to submit report.' });
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-white/10 pb-5">
        <div>
          <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#A1A1AA]">
            SCARVEX CONNECT · DIRECTORY
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-white">
            People & Verified Educators
          </h2>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            Connect with discoverable classmates and verified teachers. Under-18 profiles remain private by default.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefreshPeople}
          disabled={loadingPeople}
          className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#181818] px-3.5 py-2 text-xs font-medium text-[#FFFFFF] hover:border-white/20 hover:bg-[#222222] transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingPeople ? 'animate-spin' : ''}`} />
          Refresh Directory
        </button>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm ${
            feedback.kind === 'ok'
              ? 'border-[#292929] bg-[#181818] text-[#FFFFFF]'
              : 'border-[#292929] bg-[#181818] text-[#FFFFFF]'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs opacity-70 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-xl">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, @username, subject, or institution..."
            className="w-full rounded-xl border border-white/10 bg-[#181818] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-white/10 bg-[#181818] p-1">
            {(['all', 'teachers', 'students'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setRoleFilter(tab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                  roleFilter === tab
                    ? 'bg-[#FFFFFF] text-[#000000]'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                {tab === 'teachers' ? 'Verified Teachers' : tab}
              </button>
            ))}
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
          >
            <option value="all">All Subjects</option>
            {allSubjects.map((subj) => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Directory Grid */}
      {loadingPeople && filteredPeople.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-52 animate-pulse rounded-2xl border border-white/10 bg-[#181818]"
            />
          ))}
        </div>
      ) : filteredPeople.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#181818] p-10 text-center">
          <Users className="mx-auto h-10 w-10 text-[#A1A1AA]" />
          <h3 className="mt-4 text-base font-medium text-white">No matching discoverable members</h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#A1A1AA]">
            SCARVEX CONNECT only displays real registered learners and verified educators who have enabled profile discovery. Invite classmates or teachers to join SCARVEX EDU AI to connect with them here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredPeople.map((person) => {
            const isOnline = onlineSet.has(person.userId);
            const dmPolicy = canMessageTarget(person);
            return (
              <div
                key={person.userId}
                className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-white/10 bg-[#181818] transition-colors hover:border-white/20"
              >
                <div>
                  {/* Cover Strip */}
                  <div
                    className="h-20 w-full bg-[#181818] bg-cover bg-center"
                    style={
                      sanitizeCssBackgroundUrl(person.coverUrl)
                        ? { backgroundImage: sanitizeCssBackgroundUrl(person.coverUrl) }
                        : undefined
                    }
                  />

                  <div className="px-5 pb-4">
                    <div className="-mt-8 flex items-end justify-between">
                      <div className="relative">
                        {sanitizeAvatarUrl(person.avatarUrl) ? (
                          <img
                            src={sanitizeAvatarUrl(person.avatarUrl)}
                            alt={person.fullName}
                            referrerPolicy="no-referrer"
                            className="h-16 w-16 rounded-2xl border-2 border-[#141414] object-cover bg-[#222222]"
                          />
                        ) : (
                          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-[#141414] bg-[#222222] text-lg font-semibold text-white">
                            {person.fullName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <span
                          title={isOnline ? 'Online now' : 'Offline'}
                          className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-[#141414] ${
                            isOnline ? 'bg-[#FFFFFF]' : 'bg-[#303030]'
                          }`}
                        />
                      </div>

                      <div className="flex items-center gap-1.5 text-xs text-[#A1A1AA]">
                        {person.verifiedTeacher ? (
                          <span className="inline-flex items-center gap-1 font-medium text-[#FFFFFF]">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Verified Teacher
                          </span>
                        ) : (
                          <span>Learner</span>
                        )}
                      </div>
                    </div>

                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={() => setSelectedPerson(person)}
                        className="text-left text-base font-semibold text-white hover:text-[#FFFFFF] transition-colors"
                      >
                        {person.fullName}
                      </button>
                      <p className="text-xs font-mono text-[#A1A1AA]">
                        @{person.username}
                        {person.educationLevel ? ` · ${person.educationLevel}` : ''}
                        {isOnline ? ' · Online' : ''}
                      </p>
                    </div>

                    {person.bio && (
                      <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-[#A1A1AA]">
                        {person.bio}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#A1A1AA]">
                      <BookOpen className="h-3.5 w-3.5 text-[#A1A1AA] shrink-0" />
                      <span className="truncate">
                        {person.subjects.length > 0 ? person.subjects.slice(0, 3).join(' · ') : 'General Studies'}
                      </span>
                    </div>

                    <div className="mt-3 flex items-center gap-4 border-t border-white/5 pt-3 text-xs font-mono tabular-nums text-[#A1A1AA]">
                      <span className="inline-flex items-center gap-1">
                        <Sparkles className="h-3 w-3 text-[#D0D0D0]" />
                        {person.xp.toLocaleString()} XP
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Flame className="h-3 w-3 text-[#D0D0D0]" />
                        {person.streakDays}d streak
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Award className="h-3 w-3 text-[#A1A1AA]" />
                        {person.badgeCount} badges
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card Actions */}
                <div className="flex items-center gap-2 border-t border-white/10 bg-[#181818] px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setSelectedPerson(person)}
                    className="flex-1 rounded-lg border border-white/10 bg-[#222222] px-3 py-2 text-xs font-medium text-[#FFFFFF] hover:border-white/20 hover:text-white transition-colors"
                  >
                    View Profile
                  </button>
                  <button
                    type="button"
                    disabled={busyUid === person.userId || !dmPolicy.allowed}
                    title={dmPolicy.reason || 'Send Direct Message'}
                    onClick={() => handleStartMessage(person)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Message
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Zero-PII Public Profile Modal */}
      {selectedPerson && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/10 bg-[#181818] shadow-2xl">
            <div
              className="relative h-32 bg-[#181818] bg-cover bg-center"
              style={
                sanitizeCssBackgroundUrl(selectedPerson.coverUrl)
                  ? { backgroundImage: sanitizeCssBackgroundUrl(selectedPerson.coverUrl) }
                  : undefined
              }
            >
              <button
                type="button"
                onClick={() => setSelectedPerson(null)}
                className="absolute right-3 top-3 rounded-lg bg-black/60 p-1.5 text-[#D0D0D0] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-6 pb-6">
              <div className="-mt-10 flex items-end justify-between">
                {sanitizeAvatarUrl(selectedPerson.avatarUrl) ? (
                  <img
                    src={sanitizeAvatarUrl(selectedPerson.avatarUrl)}
                    alt={selectedPerson.fullName}
                    referrerPolicy="no-referrer"
                    className="h-20 w-20 rounded-2xl border-4 border-[#141414] object-cover bg-[#222222]"
                  />
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-2xl border-4 border-[#141414] bg-[#222222] text-2xl font-semibold text-white">
                    {selectedPerson.fullName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setReportTarget(selectedPerson);
                      setSelectedPerson(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#222222] px-2.5 py-1.5 text-xs text-[#D0D0D0] hover:border-[#52525B] hover:text-[#FFFFFF]"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    Report
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBlock(selectedPerson)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#222222] px-2.5 py-1.5 text-xs text-[#D0D0D0] hover:border-[#52525B] hover:text-[#FFFFFF]"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    Block
                  </button>
                </div>
              </div>

              <div className="mt-4">
                <div className="flex items-center gap-2">
                  <h3 className="text-xl font-semibold text-white">{selectedPerson.fullName}</h3>
                  {selectedPerson.verifiedTeacher && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#FFFFFF]">
                      <CheckCircle2 className="h-4 w-4" />
                      Verified Teacher
                    </span>
                  )}
                </div>
                <p className="text-xs font-mono text-[#A1A1AA]">
                  @{selectedPerson.username}
                  {onlineSet.has(selectedPerson.userId) ? ' · Online now' : ' · Offline'}
                </p>
                {selectedPerson.bio && (
                  <p className="mt-3 text-sm leading-relaxed text-[#D0D0D0]">{selectedPerson.bio}</p>
                )}
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-white/10 bg-[#111111] p-3">
                  <p className="text-[11px] text-[#A1A1AA]">Total XP</p>
                  <p className="mt-1 text-base font-mono font-semibold tabular-nums text-white">
                    {selectedPerson.xp.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#111111] p-3">
                  <p className="text-[11px] text-[#A1A1AA]">Streak</p>
                  <p className="mt-1 text-base font-mono font-semibold tabular-nums text-white">
                    {selectedPerson.streakDays} days
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#111111] p-3">
                  <p className="text-[11px] text-[#A1A1AA]">Badges</p>
                  <p className="mt-1 text-base font-mono font-semibold tabular-nums text-white">
                    {selectedPerson.badgeCount}
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#111111] p-3">
                  <p className="text-[11px] text-[#A1A1AA]">Certificates</p>
                  <p className="mt-1 text-base font-mono font-semibold tabular-nums text-white">
                    {selectedPerson.certificateCount}
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-3 border-t border-white/10 pt-4 text-xs text-[#D0D0D0]">
                <div className="flex items-start gap-2.5">
                  <GraduationCap className="mt-0.5 h-4 w-4 text-[#A1A1AA] shrink-0" />
                  <div>
                    <span className="text-[#A1A1AA]">Education: </span>
                    {selectedPerson.educationLevel || 'Not specified'}
                    {selectedPerson.institution ? ` · ${selectedPerson.institution}` : ''}
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <BookOpen className="mt-0.5 h-4 w-4 text-[#A1A1AA] shrink-0" />
                  <div>
                    <span className="text-[#A1A1AA]">Subjects: </span>
                    {selectedPerson.subjects.length > 0 ? selectedPerson.subjects.join(' · ') : 'General Studies'}
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Languages className="mt-0.5 h-4 w-4 text-[#A1A1AA] shrink-0" />
                  <div>
                    <span className="text-[#A1A1AA]">Languages: </span>
                    {selectedPerson.preferredLanguages.length > 0
                      ? selectedPerson.preferredLanguages.join(' · ')
                      : 'English'}
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Shield className="mt-0.5 h-4 w-4 text-[#D0D0D0] shrink-0" />
                  <span className="text-[#A1A1AA]">
                    Privacy Shield active: Personal email, phone number, and exact location are never shared on public profiles.
                  </span>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedPerson(null)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-[#D0D0D0] hover:bg-white/5"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={!canMessageTarget(selectedPerson).allowed || busyUid === selectedPerson.userId}
                  onClick={() => handleStartMessage(selectedPerson)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  Start Safe Conversation
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Safety Report Modal */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleSubmitReport}
            className="w-full max-w-md rounded-2xl border border-white/10 bg-[#181818] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">Report {reportTarget.fullName}</h3>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="text-[#A1A1AA] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[#A1A1AA]">
              Reports are reviewed privately by verified teachers and platform administrators.
            </p>
            <div>
              <label className="block text-xs font-medium text-[#D0D0D0]">Reason</label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white focus:border-[#FFFFFF] focus:outline-none"
              >
                <option>Harassment or inappropriate behavior</option>
                <option>Spam or unsolicited links</option>
                <option>Impersonation of a teacher or student</option>
                <option>Minor safety concern</option>
                <option>Academic misconduct</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D0D0D0]">Additional Details</label>
              <textarea
                rows={3}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Describe what happened..."
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
              />
            </div>
            <label className="flex items-start gap-2 text-[11px] text-[#D0D0D0] cursor-pointer">
              <input
                type="checkbox"
                checked={reportConsent}
                onChange={(e) => setReportConsent(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[#FFFFFF]"
              />
              <span className="leading-snug">
                I agree to the{' '}
                <a href="/privacy-policy" className="text-white underline hover:opacity-80">
                  Privacy Policy
                </a>{' '}
                and{' '}
                <a href="/terms" className="text-white underline hover:opacity-80">
                  Terms &amp; Conditions
                </a>
                , and consent to SCARVEX LABS contacting me regarding my account or inquiry.
              </span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs text-[#D0D0D0] hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyUid === reportTarget.userId}
                className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
