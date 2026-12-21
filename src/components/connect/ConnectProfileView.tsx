import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BadgeCheck,
  Ban,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  Eye,
  Flame,
  Globe,
  GraduationCap,
  Image as ImageIcon,
  Languages,
  Loader2,
  Lock,
  Move,
  Save,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trophy,
  User,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { useLegal } from '../../context/LegalContext';
import {
  adminApproveTeacherRole,
  checkUsernameAvailability,
  unblockConnectUser,
  updateConnectProfile,
  updateUserPermissionsSelf,
  uploadConnectFile,
  USERNAME_CHANGE_COOLDOWN_MS,
  validateUsernameFormat,
  verifyTeacherInstitutionalCode,
} from '../../lib/connectStore';
import {
  BlockedUserRecord,
  ConnectUserProfile,
  DirectMessagePolicy,
  ProfileVisibility,
  UserPermissionsRecord,
} from '../../types/connect';
import { BadgeArtwork } from '../BadgeArtwork';
import { sanitizeAssetUrl, sanitizeAvatarUrl } from '../../lib/safeUrl';

const SUBJECT_OPTIONS = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Computer Science',
  'History',
  'Literature',
  'Economics',
  'Psychology',
  'Geography',
  'Art & Design',
  'Languages',
];

const LANGUAGE_OPTIONS = [
  'English',
  'Hindi',
  'Spanish',
  'French',
  'German',
  'Japanese',
  'Mandarin',
  'Arabic',
  'Tamil',
  'Telugu',
];

const INTEREST_OPTIONS = [
  'Competitive Exams',
  'AI & Machine Learning',
  'Robotics',
  'Medical Entrance',
  'Olympiads',
  'Creative Writing',
  'Debate & Rhetoric',
  'Research Papers',
  'Group Study',
  'Coding Contests',
];

interface ConnectProfileViewProps {
  mode: 'my_profile' | 'profile_settings';
  connectProfile: ConnectUserProfile;
  permissions: UserPermissionsRecord;
  isAdmin: boolean;
  blockedUsers: BlockedUserRecord[];
  onProfileUpdated: (next: ConnectUserProfile) => void;
  onPermissionsUpdated: (next: UserPermissionsRecord) => void;
  onSwitchMode: (mode: 'my_profile' | 'profile_settings') => void;
}

export function ConnectProfileView({
  mode,
  connectProfile,
  permissions,
  isAdmin,
  blockedUsers,
  onProfileUpdated,
  onPermissionsUpdated,
  onSwitchMode,
}: ConnectProfileViewProps) {
  const { profile: studyProfile, badgeProgress, certificates, quizzes, notes } = useStudy();
  const { ageGroup, parentalConsent } = useLegal();

  // Editable Profile Form State
  const [fullName, setFullName] = useState(connectProfile.fullName);
  const [username, setUsername] = useState(connectProfile.username);
  const [bio, setBio] = useState(connectProfile.bio);
  const [educationLevel, setEducationLevel] = useState(connectProfile.educationLevel || 'High School');
  const [institution, setInstitution] = useState(connectProfile.institution || '');
  const [subjects, setSubjects] = useState<string[]>(connectProfile.subjects);
  const [preferredLanguages, setPreferredLanguages] = useState<string[]>(connectProfile.preferredLanguages);
  const [learningInterests, setLearningInterests] = useState<string[]>(connectProfile.learningInterests);
  const [visibility, setVisibility] = useState<ProfileVisibility>(connectProfile.visibility);
  const [dmPolicy, setDmPolicy] = useState<DirectMessagePolicy>(connectProfile.allowDirectMessagesFrom);
  const [discoverable, setDiscoverable] = useState<boolean>(connectProfile.discoverable);
  const [avatarUrl, setAvatarUrl] = useState(connectProfile.avatarUrl);
  const [coverUrl, setCoverUrl] = useState(connectProfile.coverUrl);

  // Username Availability Checking
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [usernameMsg, setUsernameMsg] = useState('');

  // Avatar Interactive Crop & Reposition Modal
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [cropSourceUrl, setCropSourceUrl] = useState('');
  const [cropZoom, setCropZoom] = useState(1.1);
  const [cropOffsetX, setCropOffsetX] = useState(0);
  const [cropOffsetY, setCropOffsetY] = useState(0);
  const [draggingCrop, setDraggingCrop] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const cropImgRef = useRef<HTMLImageElement | null>(null);

  // Upload & Save Feedback
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Public Profile Preview toggle
  const [previewPublic, setPreviewPublic] = useState(false);

  // Teacher Verification Request Form
  const [teacherInst, setTeacherInst] = useState(permissions.institutionName || '');
  const [teacherNote, setTeacherNote] = useState(permissions.teacherNote || '');
  const [teacherCode, setTeacherCode] = useState('');
  const [teacherBusy, setTeacherBusy] = useState(false);

  // Sync local state if connectProfile updates externally
  useEffect(() => {
    setFullName(connectProfile.fullName);
    setUsername(connectProfile.username);
    setBio(connectProfile.bio);
    setEducationLevel(connectProfile.educationLevel || 'High School');
    setInstitution(connectProfile.institution || '');
    setSubjects(connectProfile.subjects);
    setPreferredLanguages(connectProfile.preferredLanguages);
    setLearningInterests(connectProfile.learningInterests);
    setVisibility(connectProfile.visibility);
    setDmPolicy(connectProfile.allowDirectMessagesFrom);
    setDiscoverable(connectProfile.discoverable);
    setAvatarUrl(connectProfile.avatarUrl);
    setCoverUrl(connectProfile.coverUrl);
  }, [connectProfile]);

  // Debounced live username availability check
  useEffect(() => {
    const trimmed = username.trim();
    if (trimmed.toLowerCase() === connectProfile.usernameLower) {
      setUsernameStatus('idle');
      setUsernameMsg('');
      return;
    }
    const formatCheck = validateUsernameFormat(trimmed);
    if (!formatCheck.valid) {
      setUsernameStatus('invalid');
      setUsernameMsg(formatCheck.error || 'Invalid username');
      return;
    }
    setUsernameStatus('checking');
    const t = window.setTimeout(async () => {
      try {
        const res = await checkUsernameAvailability(trimmed, connectProfile.userId);
        setUsernameStatus(res.available ? 'available' : 'taken');
        setUsernameMsg(res.available ? `@${res.normalized} is available` : res.reason || 'Unavailable');
      } catch {
        setUsernameStatus('invalid');
        setUsernameMsg('Could not verify availability right now.');
      }
    }, 450);
    return () => window.clearTimeout(t);
  }, [username, connectProfile.usernameLower, connectProfile.userId]);

  const isMinor = ageGroup !== '18_plus';
  const guardianVerified = parentalConsent?.status === 'verified' || permissions.guardianApproved;
  const minorLocked = isMinor && !guardianVerified;

  const unlockedBadges = useMemo(() => badgeProgress.filter((b) => b.unlocked), [badgeProgress]);

  const profileCompletion = useMemo(() => {
    let score = 20; // account exists
    if (fullName.trim().length >= 2) score += 15;
    if (username.trim().length >= 3) score += 15;
    if (avatarUrl) score += 15;
    if (bio.trim().length >= 10) score += 15;
    if (subjects.length > 0) score += 10;
    if (educationLevel.trim()) score += 10;
    return Math.min(100, score);
  }, [fullName, username, avatarUrl, bio, subjects, educationLevel]);

  const cooldownDaysRemaining = useMemo(() => {
    if (!connectProfile.usernameChangedAtMs) return 0;
    const diff = USERNAME_CHANGE_COOLDOWN_MS - (Date.now() - connectProfile.usernameChangedAtMs);
    return diff > 0 ? Math.ceil(diff / 86_400_000) : 0;
  }, [connectProfile.usernameChangedAtMs]);

  const handleSelectAvatarFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setFeedback({ kind: 'err', text: 'Profile pictures must be JPG, PNG, or WEBP.' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFeedback({ kind: 'err', text: 'Profile picture must be under 5 MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCropSourceUrl(String(reader.result || ''));
      setCropZoom(1.1);
      setCropOffsetX(0);
      setCropOffsetY(0);
      setCropModalOpen(true);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleConfirmCroppedAvatar = async () => {
    if (!cropImgRef.current) return;
    setUploadingAvatar(true);
    setFeedback(null);
    try {
      const img = cropImgRef.current;
      const canvas = document.createElement('canvas');
      const size = 400;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      ctx.fillStyle = '#141414';
      ctx.fillRect(0, 0, size, size);

      const scaleBase = Math.max(size / img.naturalWidth, size / img.naturalHeight);
      const scale = scaleBase * cropZoom;
      const drawW = img.naturalWidth * scale;
      const drawH = img.naturalHeight * scale;
      const dx = (size - drawW) / 2 + cropOffsetX * 1.6;
      const dy = (size - drawH) / 2 + cropOffsetY * 1.6;
      ctx.drawImage(img, dx, dy, drawW, drawH);

      const dataUrl = canvas.toDataURL('image/webp', 0.88);
      const uploaded = await uploadConnectFile({
        fileName: `avatar_${connectProfile.userId.slice(0, 8)}.webp`,
        mimeType: 'image/webp',
        base64: dataUrl,
        category: 'avatar',
      });
      setAvatarUrl(uploaded.url);
      const updated = await updateConnectProfile(connectProfile.userId, connectProfile, {
        avatarUrl: uploaded.url,
      });
      onProfileUpdated(updated);
      setCropModalOpen(false);
      setFeedback({ kind: 'ok', text: 'Profile picture cropped and updated securely.' });
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to upload profile picture.' });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSelectCoverFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setFeedback({ kind: 'err', text: 'Cover image must be JPG, PNG, or WEBP.' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFeedback({ kind: 'err', text: 'Cover image must be under 5 MB.' });
      return;
    }
    setUploadingCover(true);
    setFeedback(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });
      const uploaded = await uploadConnectFile({
        fileName: file.name,
        mimeType: file.type,
        base64,
        category: 'cover',
      });
      setCoverUrl(uploaded.url);
      const updated = await updateConnectProfile(connectProfile.userId, connectProfile, {
        coverUrl: uploaded.url,
      });
      onProfileUpdated(updated);
      setFeedback({ kind: 'ok', text: 'Cover image uploaded and saved.' });
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Cover upload failed.' });
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (usernameStatus === 'taken' || usernameStatus === 'invalid') {
      setFeedback({ kind: 'err', text: usernameMsg || 'Please choose a valid, available username.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await updateConnectProfile(connectProfile.userId, connectProfile, {
        fullName,
        username,
        bio,
        educationLevel,
        institution,
        subjects,
        preferredLanguages,
        learningInterests,
        visibility: minorLocked ? 'private' : visibility,
        allowDirectMessagesFrom: minorLocked ? 'teachers_only' : dmPolicy,
        discoverable: minorLocked ? false : discoverable,
        avatarUrl,
        coverUrl,
        isMinor,
        guardianApproved: guardianVerified,
        xp: studyProfile?.xp ?? connectProfile.xp,
        streakDays: studyProfile?.streakDays ?? connectProfile.streakDays,
        badgeCount: unlockedBadges.length,
        certificateCount: certificates.length,
      });
      onProfileUpdated(updated);
      setFeedback({ kind: 'ok', text: 'Profile and privacy settings saved to SCARVEX CONNECT.' });
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to save profile.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitTeacherRequest = async () => {
    if (isMinor) {
      setFeedback({ kind: 'err', text: 'Teacher verification requires an adult (18+) educator account.' });
      return;
    }
    if (!teacherInst.trim()) {
      setFeedback({ kind: 'err', text: 'Enter your school, college, or academy name.' });
      return;
    }
    setTeacherBusy(true);
    setFeedback(null);
    try {
      if (teacherCode.trim()) {
        const res = await verifyTeacherInstitutionalCode(teacherCode.trim());
        if (!res.verified) {
          throw new Error(res.error || 'Verification code rejected.');
        }
        if (isAdmin) {
          await adminApproveTeacherRole(connectProfile.userId, true);
        }
      }
      await updateUserPermissionsSelf(connectProfile.userId, {
        teacherVerificationStatus: 'pending',
        institutionName: teacherInst.trim(),
        teacherNote: teacherNote.trim(),
      });
      onPermissionsUpdated({
        ...permissions,
        teacherVerificationStatus: 'pending',
        institutionName: teacherInst.trim(),
        teacherNote: teacherNote.trim(),
      });
      setFeedback({
        kind: 'ok',
        text: 'Teacher verification request submitted. Once approved by a SCARVEX Admin, Teacher Dashboard controls unlock automatically.',
      });
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Request failed.' });
    } finally {
      setTeacherBusy(false);
    }
  };

  const toggleChip = (list: string[], setList: (v: string[]) => void, item: string, max: number) => {
    if (list.includes(item)) {
      setList(list.filter((x) => x !== item));
    } else if (list.length < max) {
      setList([...list, item]);
    }
  };

  // ============================================================================
  // VIEW 1: MY PROFILE (Dark Showcase Layout Inspired by User's Profile Reference)
  // ============================================================================
  if (mode === 'my_profile') {
    const displayedVisibility = previewPublic ? 'Public Preview (Zero Private PII)' : `${connectProfile.visibility} visibility`;
    return (
      <div className="space-y-6">
        {/* Hero Cover + Identity Banner */}
        <div className="rounded-2xl border border-white/10 bg-[#181818] overflow-hidden">
          <div className="relative h-40 sm:h-48 w-full bg-[#181818]">
            {sanitizeAssetUrl(coverUrl) && (
              <img
                src={sanitizeAssetUrl(coverUrl)}
                alt="Profile cover"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            )}
            <div className="absolute inset-0 bg-[#181818]" />
            <div className="absolute top-3 right-3 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewPublic((v) => !v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border transition-colors ${
                  previewPublic
                    ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                    : 'bg-black/60 text-[#FFFFFF] border-white/15 hover:bg-black/80'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                {previewPublic ? 'Exit Public Preview' : 'Preview Public Profile'}
              </button>
              {!previewPublic && (
                <button
                  type="button"
                  onClick={() => onSwitchMode('profile_settings')}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/15 text-white border border-white/15 inline-flex items-center gap-1.5 transition-colors"
                >
                  Edit Profile
                </button>
              )}
            </div>
          </div>

          <div className="px-5 sm:px-7 pb-6 -mt-12 relative">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="flex items-end gap-4">
                <div className="relative w-24 h-24 rounded-2xl border-4 border-[#141414] bg-[#222222] overflow-hidden shrink-0 flex items-center justify-center shadow-xl">
                  {sanitizeAvatarUrl(avatarUrl) ? (
                    <img
                      src={sanitizeAvatarUrl(avatarUrl)}
                      alt={connectProfile.fullName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-2xl font-display font-bold text-[#D0D0D0]">
                      {connectProfile.fullName.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="pb-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-xl sm:text-2xl font-display font-semibold text-white truncate">
                      {connectProfile.fullName}
                    </h2>
                    {connectProfile.verifiedTeacher && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#FFFFFF]">
                        <BadgeCheck className="w-4 h-4 text-[#D0D0D0]" />
                        Verified Teacher
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[#A1A1AA] flex-wrap mt-0.5">
                    <span className="font-mono text-[#D0D0D0]">@{connectProfile.username}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{connectProfile.role}</span>
                    <span aria-hidden="true">·</span>
                    <span>{displayedVisibility}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-5 text-xs text-[#A1A1AA] tabular-nums">
                <div>
                  <span className="block text-lg font-semibold text-white font-mono">
                    {studyProfile?.xp ?? connectProfile.xp}
                  </span>
                  <span>Total XP</span>
                </div>
                <div className="h-8 w-px bg-white/10" />
                <div>
                  <span className="block text-lg font-semibold text-white font-mono">
                    {studyProfile?.streakDays ?? connectProfile.streakDays}d
                  </span>
                  <span>Streak</span>
                </div>
                <div className="h-8 w-px bg-white/10" />
                <div>
                  <span className="block text-lg font-semibold text-white font-mono">
                    {unlockedBadges.length}
                  </span>
                  <span>Badges</span>
                </div>
                <div className="h-8 w-px bg-white/10" />
                <div>
                  <span className="block text-lg font-semibold text-white font-mono">
                    {certificates.length}
                  </span>
                  <span>Certificates</span>
                </div>
              </div>
            </div>

            {connectProfile.bio && (
              <p className="mt-4 text-sm text-[#D0D0D0] max-w-2xl leading-relaxed">{connectProfile.bio}</p>
            )}

            {previewPublic && (
              <div className="mt-4 p-3 rounded-xl border border-[#292929] bg-[#181818] text-xs text-[#FFFFFF] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                Public Privacy Verification: Email address, phone number, guardian details, and exact location are never stored on or exposed via public profiles.
              </div>
            )}
          </div>
        </div>

        {/* Two-Column Profile Grid (Left: Education & Achievements | Right: Progress, Subjects & Certificates) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column */}
          <div className="lg:col-span-4 space-y-6">
            <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-white">Academic Profile</h3>
              <div className="space-y-3 text-xs">
                <div className="flex items-start gap-3">
                  <GraduationCap className="w-4 h-4 text-[#D0D0D0] mt-0.5 shrink-0" />
                  <div>
                    <p className="text-[#A1A1AA]">Education Level</p>
                    <p className="text-[#FFFFFF] font-medium">{connectProfile.educationLevel || 'Not set'}</p>
                    {connectProfile.institution && (
                      <p className="text-[#A1A1AA] mt-0.5">{connectProfile.institution}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Languages className="w-4 h-4 text-[#D0D0D0] mt-0.5 shrink-0" />
                  <div>
                    <p className="text-[#A1A1AA]">Preferred Languages</p>
                    <p className="text-[#FFFFFF] font-medium">
                      {connectProfile.preferredLanguages.length > 0
                        ? connectProfile.preferredLanguages.join(' · ')
                        : 'English'}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Shield className="w-4 h-4 text-[#D0D0D0] mt-0.5 shrink-0" />
                  <div>
                    <p className="text-[#A1A1AA]">Safety & Contact Control</p>
                    <p className="text-[#FFFFFF] font-medium capitalize">
                      Messages: {connectProfile.allowDirectMessagesFrom.replace('_', ' ')}
                    </p>
                  </div>
                </div>
              </div>

              {!previewPublic && (
                <div className="pt-3 border-t border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#A1A1AA]">Profile completion</span>
                    <span className="font-mono text-white tabular-nums">{profileCompletion}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#FFFFFF] transition-all"
                      style={{ width: `${profileCompletion}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Achievements & Badges Grid */}
            <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Achievements ({unlockedBadges.length})</h3>
                <Trophy className="w-4 h-4 text-[#D0D0D0]" />
              </div>
              {unlockedBadges.length === 0 ? (
                <p className="text-xs text-[#A1A1AA]">
                  Complete quizzes, live classes, and study streaks to unlock SCARVEX badges.
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-3">
                  {unlockedBadges.slice(0, 9).map((item) => (
                    <div
                      key={item.badge.id}
                      className="flex flex-col items-center text-center p-2.5 rounded-xl bg-white/[0.03] border border-white/5"
                    >
                      <BadgeArtwork badge={item.badge} unlocked={true} size="sm" />
                      <span className="mt-1.5 text-[11px] font-medium text-[#FFFFFF] line-clamp-1">
                        {item.badge.name}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column */}
          <div className="lg:col-span-8 space-y-6">
            {/* Learning Statistics */}
            <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-white">Learning Statistics</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="p-3.5 rounded-xl bg-[#111111] border border-white/8">
                  <p className="text-xs text-[#A1A1AA]">Current Streak</p>
                  <p className="mt-1 text-xl font-mono font-semibold text-white tabular-nums">
                    {studyProfile?.streakDays ?? 0} days
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#111111] border border-white/8">
                  <p className="text-xs text-[#A1A1AA]">Quizzes Taken</p>
                  <p className="mt-1 text-xl font-mono font-semibold text-white tabular-nums">
                    {quizzes.length}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#111111] border border-white/8">
                  <p className="text-xs text-[#A1A1AA]">Best Quiz Score</p>
                  <p className="mt-1 text-xl font-mono font-semibold text-white tabular-nums">
                    {studyProfile?.bestQuizScore ?? 0}%
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#111111] border border-white/8">
                  <p className="text-xs text-[#A1A1AA]">Study Notes</p>
                  <p className="mt-1 text-xl font-mono font-semibold text-white tabular-nums">
                    {notes.length}
                  </p>
                </div>
              </div>
            </div>

            {/* Subjects & Learning Interests */}
            <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-white">Subjects & Learning Focus</h3>
              <div className="space-y-3">
                <div>
                  <p className="text-xs text-[#A1A1AA] mb-1.5">Active Subjects</p>
                  <p className="text-sm text-[#FFFFFF]">
                    {connectProfile.subjects.length > 0
                      ? connectProfile.subjects.join('  ·  ')
                      : 'No subjects selected yet'}
                  </p>
                </div>
                <div className="h-px bg-white/8" />
                <div>
                  <p className="text-xs text-[#A1A1AA] mb-1.5">Learning Interests</p>
                  <p className="text-sm text-[#FFFFFF]">
                    {connectProfile.learningInterests.length > 0
                      ? connectProfile.learningInterests.join('  ·  ')
                      : 'No learning interests listed yet'}
                  </p>
                </div>
              </div>
            </div>

            {/* Verified Certificates Showcase */}
            <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Earned Certificates</h3>
                <Award className="w-4 h-4 text-[#D0D0D0]" />
              </div>
              {certificates.length === 0 ? (
                <p className="text-xs text-[#A1A1AA]">
                  Verified SCARVEX certificates earned from achievements appear here automatically.
                </p>
              ) : (
                <div className="divide-y divide-white/8">
                  {certificates.map((cert) => (
                    <div key={cert.certificateId} className="py-3 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">{cert.title}</p>
                        <p className="text-xs text-[#A1A1AA]">
                          {cert.issuedDateFormatted} · ID {cert.certificateId}
                        </p>
                      </div>
                      <span className="text-xs font-medium text-[#D0D0D0] shrink-0">Verified</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // VIEW 2: PROFILE SETTINGS (Photo Cropper, Username Rules, Privacy, Safety & Teacher Role)
  // ============================================================================
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-semibold text-white">Profile & Safety Settings</h2>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Customize your public identity, crop your profile photo, manage privacy, and configure minor safety.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onSwitchMode('my_profile')}
          className="px-3.5 py-2 rounded-xl border border-white/10 bg-[#181818] hover:bg-white/10 text-xs font-medium text-[#FFFFFF] inline-flex items-center gap-1.5 self-start"
        >
          <Eye className="w-3.5 h-3.5" />
          View My Profile
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            feedback.kind === 'ok'
              ? 'border-[#292929] bg-[#181818] text-[#FFFFFF]'
              : 'border-[#292929] bg-[#181818] text-[#FFFFFF]'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-[#A1A1AA] hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Media Uploads: Avatar with Cropper + Cover Banner */}
      <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-5">
        <h3 className="text-sm font-semibold text-white">Profile Picture & Cover Banner</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-2xl border border-white/15 bg-[#222222] overflow-hidden flex items-center justify-center shrink-0">
              {sanitizeAvatarUrl(avatarUrl) ? (
                <img src={sanitizeAvatarUrl(avatarUrl)} alt="Avatar" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              ) : (
                <User className="w-8 h-8 text-[#A1A1AA]" />
              )}
            </div>
            <div className="space-y-2">
              <p className="text-xs text-[#D0D0D0] font-medium">Profile Photo (JPG, PNG, WEBP · Max 5MB)</p>
              <div className="flex items-center gap-2">
                <label className="px-3 py-1.5 rounded-lg bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium cursor-pointer inline-flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5" />
                  {uploadingAvatar ? 'Uploading...' : 'Upload & Crop'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleSelectAvatarFile}
                    className="hidden"
                  />
                </label>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl('')}
                    className="px-2.5 py-1.5 rounded-lg border border-white/10 text-xs text-[#A1A1AA] hover:text-white"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="h-20 w-full rounded-xl border border-white/15 bg-[#181818] overflow-hidden relative">
              {sanitizeAssetUrl(coverUrl) && (
                <img src={sanitizeAssetUrl(coverUrl)} alt="Cover" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              )}
            </div>
            <div className="flex items-center gap-2">
              <label className="px-3 py-1.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-white cursor-pointer inline-flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5" />
                {uploadingCover ? 'Uploading...' : 'Upload Cover Image'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleSelectCoverFile}
                  className="hidden"
                />
              </label>
              {coverUrl && (
                <button
                  type="button"
                  onClick={() => setCoverUrl('')}
                  className="px-2.5 py-1.5 rounded-lg border border-white/10 text-xs text-[#A1A1AA] hover:text-white"
                >
                  Reset Cover
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Editable Profile Form */}
      <form onSubmit={handleSaveProfile} className="space-y-6">
        <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-5">
          <h3 className="text-sm font-semibold text-white">Identity & Academic Details</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#D0D0D0]">Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                maxLength={100}
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#111111] border border-white/10 focus:border-[#FFFFFF] text-sm text-white outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-[#D0D0D0]">Unique Username</label>
                {cooldownDaysRemaining > 0 && (
                  <span className="text-[11px] text-[#D0D0D0]">
                    Change available in {cooldownDaysRemaining}d
                  </span>
                )}
              </div>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A1A1AA] font-mono text-sm">@</span>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={cooldownDaysRemaining > 0}
                  maxLength={24}
                  required
                  className="w-full pl-8 pr-9 py-2.5 rounded-xl bg-[#111111] border border-white/10 focus:border-[#FFFFFF] text-sm font-mono text-white outline-none disabled:opacity-50"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2">
                  {usernameStatus === 'checking' && <Loader2 className="w-4 h-4 text-[#A1A1AA] animate-spin" />}
                  {usernameStatus === 'available' && <CheckCircle2 className="w-4 h-4 text-[#D0D0D0]" />}
                  {(usernameStatus === 'taken' || usernameStatus === 'invalid') && (
                    <X className="w-4 h-4 text-[#D0D0D0]" />
                  )}
                </span>
              </div>
              {usernameMsg && (
                <p
                  className={`text-[11px] ${
                    usernameStatus === 'available' ? 'text-[#D0D0D0]' : 'text-[#D0D0D0]'
                  }`}
                >
                  {usernameMsg}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#D0D0D0]">Education Level</label>
              <input
                type="text"
                value={educationLevel}
                onChange={(e) => setEducationLevel(e.target.value)}
                placeholder="e.g., Grade 11, Undergraduate B.Tech"
                maxLength={80}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#111111] border border-white/10 focus:border-[#FFFFFF] text-sm text-white outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#D0D0D0]">School / Institution (Optional)</label>
              <input
                type="text"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="School, college, or academy"
                maxLength={120}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#111111] border border-white/10 focus:border-[#FFFFFF] text-sm text-white outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#D0D0D0]">Biography ({bio.length}/500)</label>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder="Share your study goals, favorite subjects, or research interests (avoid personal contact info)."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#111111] border border-white/10 focus:border-[#FFFFFF] text-sm text-white outline-none resize-none"
            />
          </div>

          {/* Interactive Subject Selectors */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-[#D0D0D0]">Subjects (up to 15)</label>
            <div className="flex flex-wrap gap-2">
              {SUBJECT_OPTIONS.map((subj) => {
                const active = subjects.includes(subj);
                return (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => toggleChip(subjects, setSubjects, subj, 15)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                        : 'bg-[#111111] text-[#A1A1AA] border-white/10 hover:text-white'
                    }`}
                  >
                    {subj}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-[#D0D0D0]">Preferred Languages (up to 8)</label>
            <div className="flex flex-wrap gap-2">
              {LANGUAGE_OPTIONS.map((lang) => {
                const active = preferredLanguages.includes(lang);
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => toggleChip(preferredLanguages, setPreferredLanguages, lang, 8)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                        : 'bg-[#111111] text-[#A1A1AA] border-white/10 hover:text-white'
                    }`}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-[#D0D0D0]">Learning Interests (up to 15)</label>
            <div className="flex flex-wrap gap-2">
              {INTEREST_OPTIONS.map((item) => {
                const active = learningInterests.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleChip(learningInterests, setLearningInterests, item, 15)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                        : 'bg-[#111111] text-[#A1A1AA] border-white/10 hover:text-white'
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Privacy & Minor Safety Controls */}
        <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">Privacy & Student Safety Controls</h3>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Email addresses, phone numbers, and exact locations are never exposed on SCARVEX CONNECT.
              </p>
            </div>
            <ShieldCheck className="w-5 h-5 text-[#D0D0D0] shrink-0" />
          </div>

          {minorLocked && (
            <div className="p-3.5 rounded-xl border border-[#292929] bg-[#181818] text-xs text-[#FFFFFF] flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Under-18 Safety Protection Active: Your profile is locked to Private, hidden from public directory search, and restricted to verified teacher messaging until parent/guardian consent is verified in Legal & Privacy.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#D0D0D0]">Profile Visibility</label>
              <select
                value={minorLocked ? 'private' : visibility}
                disabled={minorLocked}
                onChange={(e) => setVisibility(e.target.value as ProfileVisibility)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#111111] border border-white/10 text-sm text-white outline-none disabled:opacity-50"
              >
                <option value="private">Private (Only you & admins)</option>
                <option value="classmates">Classmates & Verified Teachers</option>
                <option value="public">Public SCARVEX Community</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#D0D0D0]">Who Can Message You Directly</label>
              <select
                value={minorLocked ? 'teachers_only' : dmPolicy}
                disabled={minorLocked}
                onChange={(e) => setDmPolicy(e.target.value as DirectMessagePolicy)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#111111] border border-white/10 text-sm text-white outline-none disabled:opacity-50"
              >
                <option value="teachers_only">Verified Teachers Only (Safest)</option>
                <option value="classmates">Classmates & Group Members</option>
                <option value="everyone">All SCARVEX Learners (18+ only)</option>
              </select>
            </div>
          </div>

          <label className="flex items-center justify-between gap-3 pt-2 cursor-pointer">
            <div>
              <p className="text-xs font-medium text-[#FFFFFF]">Discoverable in People Directory</p>
              <p className="text-[11px] text-[#A1A1AA]">Allow classmates and teachers to find you by name or @username.</p>
            </div>
            <input
              type="checkbox"
              checked={minorLocked ? false : discoverable}
              disabled={minorLocked}
              onChange={(e) => setDiscoverable(e.target.checked)}
              className="w-4 h-4 accent-[#D0D0D0]"
            />
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-sm font-medium inline-flex items-center gap-2 transition-colors disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Profile & Privacy
          </button>
        </div>
      </form>

      {/* Educator Verification (Server/Admin Verified Only) */}
      <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Verified Teacher Role</h3>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Teacher privileges are strictly verified through server-side roles and administrator approval.
            </p>
          </div>
          {permissions.verifiedTeacher ? (
            <span className="text-xs font-medium text-[#D0D0D0] inline-flex items-center gap-1">
              <BadgeCheck className="w-4 h-4" /> Verified Educator
            </span>
          ) : (
            <span className="text-xs text-[#A1A1AA] capitalize">
              Status: {permissions.teacherVerificationStatus}
            </span>
          )}
        </div>

        {!permissions.verifiedTeacher && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              value={teacherInst}
              onChange={(e) => setTeacherInst(e.target.value)}
              placeholder="School / Institution Name"
              className="px-3.5 py-2 rounded-xl bg-[#111111] border border-white/10 text-xs text-white outline-none"
            />
            <input
              type="text"
              value={teacherNote}
              onChange={(e) => setTeacherNote(e.target.value)}
              placeholder="Subjects taught & credentials"
              className="px-3.5 py-2 rounded-xl bg-[#111111] border border-white/10 text-xs text-white outline-none"
            />
            <input
              type="password"
              value={teacherCode}
              onChange={(e) => setTeacherCode(e.target.value)}
              placeholder="Optional Institutional Code"
              className="px-3.5 py-2 rounded-xl bg-[#111111] border border-white/10 text-xs text-white outline-none"
            />
            <div className="md:col-span-3">
              <button
                type="button"
                disabled={teacherBusy || isMinor}
                onClick={handleSubmitTeacherRequest}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white disabled:opacity-50"
              >
                {teacherBusy ? 'Submitting...' : 'Request Verified Teacher Status'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Blocked Users Manager */}
      <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Blocked Users ({blockedUsers.length})</h3>
          <Ban className="w-4 h-4 text-[#A1A1AA]" />
        </div>
        {blockedUsers.length === 0 ? (
          <p className="text-xs text-[#A1A1AA]">You have not blocked any accounts.</p>
        ) : (
          <div className="divide-y divide-white/8">
            {blockedUsers.map((b) => (
              <div key={b.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-white">{b.blockedDisplayName}</p>
                  {b.reason && <p className="text-[11px] text-[#A1A1AA]">{b.reason}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => void unblockConnectUser(connectProfile.userId, b.blockedUserId)}
                  className="px-3 py-1 rounded-lg border border-white/15 text-xs text-[#D0D0D0] hover:text-white hover:bg-white/10"
                >
                  Unblock
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Interactive Avatar Crop & Reposition Modal */}
      {cropModalOpen && cropSourceUrl && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#181818] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Crop & Reposition Profile Picture</h3>
              <button type="button" onClick={() => setCropModalOpen(false)} className="text-[#A1A1AA] hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              onPointerDown={(e) => {
                setDraggingCrop(true);
                dragStartRef.current = { x: e.clientX, y: e.clientY, ox: cropOffsetX, oy: cropOffsetY };
              }}
              onPointerMove={(e) => {
                if (!draggingCrop || !dragStartRef.current) return;
                const dx = e.clientX - dragStartRef.current.x;
                const dy = e.clientY - dragStartRef.current.y;
                setCropOffsetX(Math.max(-140, Math.min(140, dragStartRef.current.ox + dx)));
                setCropOffsetY(Math.max(-140, Math.min(140, dragStartRef.current.oy + dy)));
              }}
              onPointerUp={() => setDraggingCrop(false)}
              onPointerLeave={() => setDraggingCrop(false)}
              className="relative w-64 h-64 mx-auto rounded-2xl overflow-hidden border-2 border-[#FFFFFF] bg-[#111111] cursor-grab active:cursor-grabbing select-none touch-none"
            >
              <img
                ref={cropImgRef}
                src={cropSourceUrl}
                alt="Crop preview"
                draggable={false}
                style={{
                  transform: `translate(${cropOffsetX}px, ${cropOffsetY}px) scale(${cropZoom})`,
                }}
                className="w-full h-full object-cover pointer-events-none"
              />
              <div className="absolute bottom-2 inset-x-0 text-center pointer-events-none">
                <span className="px-2 py-0.5 rounded bg-black/70 text-[10px] text-[#FFFFFF] inline-flex items-center gap-1">
                  <Move className="w-3 h-3" /> Drag to reposition
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <ZoomIn className="w-4 h-4 text-[#A1A1AA] shrink-0" />
              <input
                type="range"
                min={1}
                max={2.6}
                step={0.05}
                value={cropZoom}
                onChange={(e) => setCropZoom(Number(e.target.value))}
                className="flex-1 accent-[#D0D0D0]"
              />
              <span className="text-xs font-mono text-[#D0D0D0] tabular-nums w-10 text-right">
                {cropZoom.toFixed(1)}x
              </span>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCropModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs text-[#D0D0D0] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={handleConfirmCroppedAvatar}
                className="px-4 py-2 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-xs font-medium text-[#000000] inline-flex items-center gap-1.5"
              >
                {uploadingAvatar ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                Apply & Upload
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
