import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  BellOff,
  BellRing,
  Bookmark,
  Check,
  CheckCheck,
  Download,
  Edit3,
  FileText,
  Flag,
  Forward,
  Image as ImageIcon,
  Info,
  Mic,
  Paperclip,
  Pin,
  Play,
  Plus,
  Reply,
  Search,
  Send,
  ShieldAlert,
  Smile,
  Square,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  BlockedUserRecord,
  ConnectMessageRecord,
  ConnectUserProfile,
  ConversationMemberRecord,
  ConversationRecord,
  UserPermissionsRecord,
} from '../../types/connect';
import {
  blockConnectUser,
  checkMessageSafetyServer,
  createConversation,
  createLiveMeetingDoc,
  editConnectMessage,
  markMessageReadAndUpdateMember,
  sendConnectMessage,
  softDeleteConnectMessage,
  submitSafetyReport,
  subscribeConversationMessages,
  toggleBookmarkMessage,
  toggleConversationMute,
  toggleMessageReaction,
  togglePinMessage,
  uploadConnectFile,
} from '../../lib/connectStore';
import { sanitizeAssetUrl, sanitizeAvatarUrl } from '../../lib/safeUrl';

interface TypingIndicator {
  userId: string;
  displayName: string;
  expiresAtMs: number;
}

interface ConnectMessagingViewProps {
  currentUserId: string;
  myProfile: ConnectUserProfile;
  myPermissions: UserPermissionsRecord;
  conversations: ConversationRecord[];
  memberStates: Record<string, ConversationMemberRecord>;
  people: ConnectUserProfile[];
  onlineUserIds: string[];
  blockedUsers: BlockedUserRecord[];
  activeConversationId: string | null;
  onSelectConversation: (id: string | null) => void;
  typingByConversation: Record<string, TypingIndicator[]>;
  onEmitTyping: (conversationId: string, recipientIds: string[], isTyping: boolean) => void;
  onLaunchLiveMeeting: (meetingId: string) => void;
}

const QUICK_REACTIONS = ['👍', '❤️', '🔥', '👏', '💡', '🎉'];

function formatMsgTime(ms: number): string {
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const ConnectMessagingView: React.FC<ConnectMessagingViewProps> = ({
  currentUserId,
  myProfile,
  myPermissions,
  conversations,
  memberStates,
  people,
  onlineUserIds,
  blockedUsers,
  activeConversationId,
  onSelectConversation,
  typingByConversation,
  onEmitTyping,
  onLaunchLiveMeeting,
}) => {
  const [searchConv, setSearchConv] = useState('');
  const [convFilter, setConvFilter] = useState<'all' | 'direct' | 'teachers' | 'groups' | 'bookmarks'>('all');
  const [messages, setMessages] = useState<ConnectMessageRecord[]>([]);
  const [composerText, setComposerText] = useState('');
  const [inChatSearch, setInChatSearch] = useState('');
  const [showInChatSearch, setShowInChatSearch] = useState(false);
  const [showDetailsPanel, setShowDetailsPanel] = useState(true);
  const [replyTo, setReplyTo] = useState<ConnectMessageRecord | null>(null);
  const [editingMsg, setEditingMsg] = useState<ConnectMessageRecord | null>(null);
  const [forwardMsg, setForwardMsg] = useState<ConnectMessageRecord | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState<string | null>(null);
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [newChatMode, setNewChatMode] = useState<'direct' | 'group'>('direct');
  const [newGroupTitle, setNewGroupTitle] = useState('');
  const [selectedNewMembers, setSelectedNewMembers] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [safetyAlert, setSafetyAlert] = useState<string | null>(null);
  const [reportMsg, setReportMsg] = useState<ConnectMessageRecord | null>(null);
  const [reportReason, setReportReason] = useState('Harassment or unsafe content');

  // Voice Note MediaRecorder state
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const voiceTimerRef = useRef<number | null>(null);
  const voiceSecondsRef = useRef<number>(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  const onlineSet = useMemo(() => new Set(onlineUserIds), [onlineUserIds]);
  const blockedSet = useMemo(() => new Set(blockedUsers.map((b) => b.blockedUserId)), [blockedUsers]);
  const peopleById = useMemo(() => {
    const map = new Map<string, ConnectUserProfile>();
    map.set(currentUserId, myProfile);
    for (const p of people) map.set(p.userId, p);
    return map;
  }, [people, currentUserId, myProfile]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.conversationId === activeConversationId) || null,
    [conversations, activeConversationId],
  );

  const activeMemberState = activeConversation
    ? memberStates[activeConversation.conversationId]
    : undefined;

  const getConversationDisplay = (conv: ConversationRecord) => {
    if (conv.type === 'direct' || conv.type === 'teacher_student') {
      const otherId = conv.memberIds.find((id) => id !== currentUserId) || currentUserId;
      const other = peopleById.get(otherId);
      return {
        title: other?.fullName || conv.title,
        subtitle: other ? `@${other.username}` : conv.type === 'teacher_student' ? 'Teacher Chat' : 'Direct Chat',
        avatarUrl: other?.avatarUrl || '',
        otherUserId: otherId,
        isOnline: onlineSet.has(otherId),
        isVerifiedTeacher: Boolean(other?.verifiedTeacher),
      };
    }
    const onlineCount = conv.memberIds.filter((id) => onlineSet.has(id)).length;
    return {
      title: conv.title,
      subtitle: `${conv.memberIds.length} members · ${onlineCount} online`,
      avatarUrl: '',
      otherUserId: null as string | null,
      isOnline: onlineCount > 0,
      isVerifiedTeacher: false,
    };
  };

  // Subscribe to active conversation messages
  useEffect(() => {
    if (!activeConversationId) {
      setMessages([]);
      return;
    }
    const unsub = subscribeConversationMessages(activeConversationId, (items) => {
      setMessages(items);
    });
    return () => unsub();
  }, [activeConversationId]);

  // Auto-scroll and mark read receipt
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    if (activeConversation && messages.length > 0) {
      const lastOther = [...messages].reverse().find((m) => m.senderId !== currentUserId);
      markMessageReadAndUpdateMember(
        activeConversation.conversationId,
        currentUserId,
        myProfile.fullName,
        lastOther,
      ).catch(() => {});
    }
  }, [messages.length, activeConversation?.conversationId, currentUserId, myProfile.fullName]);

  // Clean up voice recorder timer on unmount
  useEffect(() => {
    return () => {
      if (voiceTimerRef.current) window.clearInterval(voiceTimerRef.current);
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    };
  }, []);

  const filteredConversations = useMemo(() => {
    const q = searchConv.trim().toLowerCase();
    return conversations.filter((conv) => {
      const disp = getConversationDisplay(conv);
      if (disp.otherUserId && blockedSet.has(disp.otherUserId)) return false;
      if (convFilter === 'direct' && conv.type !== 'direct') return false;
      if (convFilter === 'teachers' && conv.type !== 'teacher_student') return false;
      if (convFilter === 'groups' && conv.type !== 'group' && conv.type !== 'class_group') return false;
      if (convFilter === 'bookmarks') {
        const bm = memberStates[conv.conversationId]?.bookmarkedMessageIds || [];
        if (bm.length === 0) return false;
      }
      if (!q) return true;
      return (
        disp.title.toLowerCase().includes(q) ||
        conv.lastMessagePreview.toLowerCase().includes(q)
      );
    });
  }, [conversations, searchConv, convFilter, blockedSet, memberStates, peopleById, onlineSet]);

  const visibleMessages = useMemo(() => {
    const q = inChatSearch.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.body.toLowerCase().includes(q) ||
        m.attachmentName.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q),
    );
  }, [messages, inChatSearch]);

  const sharedImages = useMemo(
    () => messages.filter((m) => !m.deleted && m.type === 'image' && m.attachmentUrl),
    [messages],
  );
  const sharedFiles = useMemo(
    () => messages.filter((m) => !m.deleted && (m.type === 'pdf' || m.type === 'file') && m.attachmentUrl),
    [messages],
  );
  const pinnedMessages = useMemo(() => messages.filter((m) => m.pinned && !m.deleted), [messages]);
  const bookmarkedIds = activeMemberState?.bookmarkedMessageIds || [];
  const bookmarkedMessages = useMemo(
    () => messages.filter((m) => bookmarkedIds.includes(m.messageId) && !m.deleted),
    [messages, bookmarkedIds],
  );

  const onlineContacts = useMemo(
    () =>
      people
        .filter((p) => p.userId !== currentUserId && onlineSet.has(p.userId) && !blockedSet.has(p.userId))
        .slice(0, 10),
    [people, currentUserId, onlineSet, blockedSet],
  );

  const handleComposerChange = (val: string) => {
    setComposerText(val);
    if (!activeConversation) return;
    onEmitTyping(activeConversation.conversationId, activeConversation.memberIds, val.trim().length > 0);
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      onEmitTyping(activeConversation.conversationId, activeConversation.memberIds, false);
    }, 2400);
  };

  const handleSendText = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeConversation || !composerText.trim() || sending) return;
    setSafetyAlert(null);
    setSending(true);
    try {
      const safety = await checkMessageSafetyServer(composerText, myProfile.isMinor);
      if (!safety.allowed) {
        setSafetyAlert(safety.reason || 'Message blocked by SCARVEX Student Safety filter.');
        setSending(false);
        return;
      }

      if (editingMsg) {
        await editConnectMessage(editingMsg.messageId, safety.sanitizedText);
        setEditingMsg(null);
      } else {
        await sendConnectMessage({
          conversationId: activeConversation.conversationId,
          senderId: currentUserId,
          senderName: myProfile.fullName,
          senderAvatarUrl: myProfile.avatarUrl,
          type: 'text',
          body: safety.sanitizedText,
          replyToMessageId: replyTo?.messageId,
          replyToPreview: replyTo ? `${replyTo.senderName}: ${replyTo.body.slice(0, 90)}` : undefined,
          recipientIds: activeConversation.memberIds,
          conversationTitle: getConversationDisplay(activeConversation).title,
        });
        setReplyTo(null);
      }
      setComposerText('');
      onEmitTyping(activeConversation.conversationId, activeConversation.memberIds, false);
    } catch (err) {
      setSafetyAlert(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleAttachmentPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeConversation) return;
    setSafetyAlert(null);
    setUploading(true);

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read selected file.'));
        reader.readAsDataURL(file);
      });

      const uploaded = await uploadConnectFile({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64: dataUrl,
        category: 'attachment',
      });

      const isImage = uploaded.mimeType.startsWith('image/');
      const isPdf = uploaded.mimeType === 'application/pdf';
      const isAudio = uploaded.mimeType.startsWith('audio/');
      const msgType = isImage ? 'image' : isPdf ? 'pdf' : isAudio ? 'voice' : 'file';
      const kind = isImage ? 'image' : isPdf ? 'pdf' : isAudio ? 'audio' : 'file';

      await sendConnectMessage({
        conversationId: activeConversation.conversationId,
        senderId: currentUserId,
        senderName: myProfile.fullName,
        senderAvatarUrl: myProfile.avatarUrl,
        type: msgType,
        body: composerText.trim(),
        attachment: {
          attachmentId: uploaded.fileId,
          fileName: uploaded.fileName,
          mimeType: uploaded.mimeType,
          url: uploaded.url,
          sizeBytes: uploaded.sizeBytes,
          kind,
        },
        recipientIds: activeConversation.memberIds,
        conversationTitle: getConversationDisplay(activeConversation).title,
      });
      setComposerText('');
    } catch (err) {
      setSafetyAlert(err instanceof Error ? err.message : 'Attachment upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const startVoiceRecording = async () => {
    if (!activeConversation || isRecordingVoice) return;
    setSafetyAlert(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setSafetyAlert('Voice recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/ogg')
          ? 'audio/ogg'
          : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType });
      voiceChunksRef.current = [];
      voiceSecondsRef.current = 0;
      setVoiceSeconds(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) voiceChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (voiceTimerRef.current) {
          window.clearInterval(voiceTimerRef.current);
          voiceTimerRef.current = null;
        }
        const chunks = voiceChunksRef.current;
        const duration = Math.max(1, voiceSecondsRef.current);
        setIsRecordingVoice(false);
        if (chunks.length === 0) return;

        setUploading(true);
        try {
          const blob = new Blob(chunks, { type: mimeType });
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Failed to encode voice message.'));
            reader.readAsDataURL(blob);
          });
          const uploaded = await uploadConnectFile({
            fileName: `voice_${Date.now()}.webm`,
            mimeType,
            base64,
            category: 'voice',
          });
          await sendConnectMessage({
            conversationId: activeConversation.conversationId,
            senderId: currentUserId,
            senderName: myProfile.fullName,
            senderAvatarUrl: myProfile.avatarUrl,
            type: 'voice',
            body: '',
            attachment: {
              attachmentId: uploaded.fileId,
              fileName: uploaded.fileName,
              mimeType: uploaded.mimeType,
              url: uploaded.url,
              sizeBytes: uploaded.sizeBytes,
              kind: 'audio',
              audioDurationSec: duration,
            },
            recipientIds: activeConversation.memberIds,
            conversationTitle: getConversationDisplay(activeConversation).title,
          });
        } catch (err) {
          setSafetyAlert(err instanceof Error ? err.message : 'Failed to send voice note.');
        } finally {
          setUploading(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingVoice(true);
      voiceTimerRef.current = window.setInterval(() => {
        voiceSecondsRef.current += 1;
        setVoiceSeconds(voiceSecondsRef.current);
        if (voiceSecondsRef.current >= 120) {
          recorder.stop();
        }
      }, 1000);
    } catch {
      setSafetyAlert('Microphone access denied. Please allow microphone permissions to record voice messages.');
    }
  };

  const stopVoiceRecording = (cancel = false) => {
    if (cancel) voiceChunksRef.current = [];
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingVoice(false);
  };

  const handleStartCallFromChat = async () => {
    if (!activeConversation) return;
    try {
      const disp = getConversationDisplay(activeConversation);
      const meeting = await createLiveMeetingDoc({
        hostId: currentUserId,
        hostName: myProfile.fullName,
        title: `${disp.title} · Live Session`,
        subject: 'Study Call',
        description: 'Started directly from SCARVEX CONNECT Messages.',
        scheduledStartAtMs: Date.now(),
        durationMin: 45,
        waitingRoomEnabled: false,
        status: 'live',
      });
      await sendConnectMessage({
        conversationId: activeConversation.conversationId,
        senderId: currentUserId,
        senderName: myProfile.fullName,
        senderAvatarUrl: myProfile.avatarUrl,
        type: 'system',
        body: `Started a Live Classroom session (${meeting.meetingId}). Join from Live Classes with ID ${meeting.meetingId}.`,
        recipientIds: activeConversation.memberIds,
        conversationTitle: disp.title,
      });
      onLaunchLiveMeeting(meeting.meetingId);
    } catch (err) {
      setSafetyAlert(err instanceof Error ? err.message : 'Could not start live session.');
    }
  };

  const handleCreateNewChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedNewMembers.length === 0) return;

    // Enforce minor safety when starting new DMs
    if (myProfile.isMinor && !myProfile.guardianApproved && newChatMode === 'direct') {
      const target = peopleById.get(selectedNewMembers[0]);
      if (target && !target.verifiedTeacher && target.role !== 'admin') {
        setSafetyAlert(
          'Under-18 Safety Guard: Private DMs are limited to verified teachers until guardian consent is verified.',
        );
        return;
      }
    }

    try {
      const isGroup = newChatMode === 'group' || selectedNewMembers.length > 1;
      const firstOther = peopleById.get(selectedNewMembers[0]);
      const title = isGroup
        ? newGroupTitle.trim() || 'Study Group Chat'
        : firstOther?.fullName || 'Direct Chat';
      const isTeacher =
        !isGroup && Boolean(firstOther?.verifiedTeacher || myPermissions.verifiedTeacher);

      const convId = await createConversation({
        createdBy: currentUserId,
        creatorName: myProfile.fullName,
        type: isGroup ? 'group' : isTeacher ? 'teacher_student' : 'direct',
        title,
        memberIds: [currentUserId, ...selectedNewMembers],
      });
      setShowNewChatModal(false);
      setNewGroupTitle('');
      setSelectedNewMembers([]);
      onSelectConversation(convId);
    } catch (err) {
      setSafetyAlert(err instanceof Error ? err.message : 'Failed to create conversation.');
    }
  };

  const handleForwardTo = async (targetConv: ConversationRecord) => {
    if (!forwardMsg) return;
    try {
      await sendConnectMessage({
        conversationId: targetConv.conversationId,
        senderId: currentUserId,
        senderName: myProfile.fullName,
        senderAvatarUrl: myProfile.avatarUrl,
        type: forwardMsg.type === 'system' ? 'text' : forwardMsg.type,
        body: forwardMsg.body,
        attachment: forwardMsg.attachmentUrl
          ? {
              attachmentId: `${forwardMsg.attachmentId}_fwd_${Date.now().toString(36)}`,
              fileName: forwardMsg.attachmentName || 'file',
              mimeType: forwardMsg.attachmentMime || 'application/octet-stream',
              url: forwardMsg.attachmentUrl,
              sizeBytes: forwardMsg.attachmentSizeBytes || 1,
              kind:
                forwardMsg.type === 'image'
                  ? 'image'
                  : forwardMsg.type === 'pdf'
                    ? 'pdf'
                    : forwardMsg.type === 'voice'
                      ? 'audio'
                      : 'file',
              audioDurationSec: forwardMsg.audioDurationSec,
            }
          : undefined,
        forwardedFromId: forwardMsg.messageId,
        recipientIds: targetConv.memberIds,
        conversationTitle: getConversationDisplay(targetConv).title,
      });
      setForwardMsg(null);
      onSelectConversation(targetConv.conversationId);
    } catch (err) {
      setSafetyAlert(err instanceof Error ? err.message : 'Unable to forward message.');
    }
  };

  const activeDisp = activeConversation ? getConversationDisplay(activeConversation) : null;
  const activeTypers = activeConversation
    ? (typingByConversation[activeConversation.conversationId] || []).filter(
        (t) => t.userId !== currentUserId && t.expiresAtMs > Date.now(),
      )
    : [];

  return (
    <div className="flex h-[calc(100vh-12.5rem)] min-h-[560px] overflow-hidden rounded-2xl border border-white/10 bg-[#111111]">
      {/* ================================================================== */}
      {/* LEFT PANEL: CONVERSATIONS LIST                                     */}
      {/* ================================================================== */}
      <aside
        className={`${
          activeConversation ? 'hidden lg:flex' : 'flex'
        } w-full lg:w-80 xl:w-[320px] shrink-0 flex-col border-r border-white/10 bg-[#181818]`}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
          <div>
            <h2 className="text-base font-semibold text-white">Messages</h2>
            <p className="text-[11px] font-mono text-[#A1A1AA] tabular-nums">
              {conversations.length} conversations · {onlineUserIds.length} online
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowNewChatModal(true)}
            title="Start new conversation"
            className="inline-flex items-center gap-1 rounded-lg bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7] transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            New
          </button>
        </div>

        {/* Search */}
        <div className="p-3 pb-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A1A1AA]" />
            <input
              type="text"
              value={searchConv}
              onChange={(e) => setSearchConv(e.target.value)}
              placeholder="Search conversations..."
              className="w-full rounded-xl border border-white/10 bg-[#222222] py-2 pl-9 pr-3 text-xs text-white placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
            />
          </div>
        </div>

        {/* Online Now Strip */}
        {onlineContacts.length > 0 && (
          <div className="border-b border-white/5 px-3 pb-3 pt-1">
            <p className="mb-2 text-[10px] font-mono uppercase tracking-wider text-[#A1A1AA]">
              Online Now
            </p>
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {onlineContacts.map((p) => (
                <button
                  key={p.userId}
                  type="button"
                  onClick={() => {
                    setSelectedNewMembers([p.userId]);
                    setNewChatMode('direct');
                    setShowNewChatModal(true);
                  }}
                  className="flex w-12 shrink-0 flex-col items-center gap-1 group"
                >
                  <div className="relative">
                    {sanitizeAvatarUrl(p.avatarUrl) ? (
                      <img
                        src={sanitizeAvatarUrl(p.avatarUrl)}
                        alt={p.fullName}
                        referrerPolicy="no-referrer"
                        className="h-10 w-10 rounded-full object-cover ring-1 ring-white/15 group-hover:ring-[#FFFFFF]"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#222222] text-xs font-semibold text-white ring-1 ring-white/15">
                        {p.fullName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-[#141414] bg-[#FFFFFF]" />
                  </div>
                  <span className="w-full truncate text-center text-[10px] text-[#A1A1AA] group-hover:text-white">
                    {p.fullName.split(' ')[0]}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Filter Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-white/10 px-3 py-2">
          {(['all', 'direct', 'teachers', 'groups', 'bookmarks'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setConvFilter(f)}
              className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-medium capitalize transition-colors ${
                convFilter === f
                  ? 'bg-[#222222] text-[#FFFFFF]'
                  : 'text-[#A1A1AA] hover:bg-white/5 hover:text-white'
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        {/* Conversation List */}
        <div className="flex-1 overflow-y-auto divide-y divide-white/5">
          {filteredConversations.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-xs text-[#A1A1AA]">No conversations yet.</p>
              <button
                type="button"
                onClick={() => setShowNewChatModal(true)}
                className="mt-3 rounded-lg border border-white/10 bg-[#222222] px-3 py-1.5 text-xs text-[#FFFFFF] hover:border-[#FFFFFF]"
              >
                Start a conversation
              </button>
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const disp = getConversationDisplay(conv);
              const isSelected = conv.conversationId === activeConversationId;
              const mState = memberStates[conv.conversationId];
              const isMuted = Boolean(mState?.muted);
              const unread =
                !isSelected &&
                conv.lastMessageSenderId !== currentUserId &&
                conv.lastMessageAtMs > (mState?.lastReadAtMs || 0);
              const typers = (typingByConversation[conv.conversationId] || []).filter(
                (t) => t.userId !== currentUserId && t.expiresAtMs > Date.now(),
              );

              return (
                <button
                  key={conv.conversationId}
                  type="button"
                  onClick={() => onSelectConversation(conv.conversationId)}
                  className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors ${
                    isSelected
                      ? 'bg-[#181818] border-l-2 border-l-[#FFFFFF]'
                      : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="relative shrink-0">
                    {sanitizeAvatarUrl(disp.avatarUrl) ? (
                      <img
                        src={sanitizeAvatarUrl(disp.avatarUrl)}
                        alt={disp.title}
                        referrerPolicy="no-referrer"
                        className="h-10 w-10 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#222222] text-xs font-semibold text-white">
                        {conv.type === 'group' || conv.type === 'class_group' ? (
                          <Users className="h-4 w-4 text-[#FFFFFF]" />
                        ) : (
                          disp.title.slice(0, 2).toUpperCase()
                        )}
                      </div>
                    )}
                    {disp.isOnline && (
                      <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-[#141414] bg-[#FFFFFF]" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-medium text-white">{disp.title}</p>
                      <span className="shrink-0 text-[10px] font-mono tabular-nums text-[#A1A1AA]">
                        {formatMsgTime(conv.lastMessageAtMs)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      {typers.length > 0 ? (
                        <p className="truncate text-xs text-[#FFFFFF]">
                          {typers[0].displayName} is typing…
                        </p>
                      ) : (
                        <p className="truncate text-xs text-[#A1A1AA]">
                          {conv.lastMessagePreview || 'No messages yet'}
                        </p>
                      )}
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isMuted && <BellOff className="h-3 w-3 text-[#A1A1AA]" />}
                        {unread && (
                          <span className="h-2 w-2 rounded-full bg-[#FFFFFF]" />
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* ================================================================== */}
      {/* CENTER PANEL: ACTIVE MESSAGE THREAD                                */}
      {/* ================================================================== */}
      <section
        className={`${
          activeConversation ? 'flex' : 'hidden lg:flex'
        } min-w-0 flex-1 flex-col bg-[#111111]`}
      >
        {!activeConversation || !activeDisp ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-[#181818]">
              <Send className="h-6 w-6 text-[#D0D0D0]" />
            </div>
            <h3 className="mt-4 text-base font-semibold text-white">SCARVEX Real-Time Messaging</h3>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#A1A1AA]">
              Select a conversation on the left or start a new study chat with verified teachers, classmates, or class groups.
            </p>
            <button
              type="button"
              onClick={() => setShowNewChatModal(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
            >
              <Plus className="h-3.5 w-3.5" />
              New Conversation
            </button>
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <header className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#181818] px-4 py-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => onSelectConversation(null)}
                  className="lg:hidden rounded-lg p-1.5 text-[#A1A1AA] hover:bg-white/5 hover:text-white"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                {sanitizeAvatarUrl(activeDisp.avatarUrl) ? (
                  <img
                    src={sanitizeAvatarUrl(activeDisp.avatarUrl)}
                    alt={activeDisp.title}
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#222222] text-xs font-semibold text-white">
                    {activeDisp.title.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-semibold text-white">{activeDisp.title}</h3>
                  <p className="truncate text-[11px] text-[#A1A1AA]">
                    {activeTypers.length > 0 ? (
                      <span className="text-[#FFFFFF]">{activeTypers[0].displayName} is typing…</span>
                    ) : (
                      <>
                        {activeDisp.subtitle}
                        {activeDisp.isOnline ? ' · Online' : ''}
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleStartCallFromChat}
                  title="Start Live Classroom video call"
                  className="rounded-lg border border-white/10 bg-[#222222] p-2 text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-white transition-colors"
                >
                  <Video className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowInChatSearch((s) => !s)}
                  title="Search inside conversation"
                  className={`rounded-lg border p-2 transition-colors ${
                    showInChatSearch
                      ? 'border-[#FFFFFF] bg-[#222222] text-white'
                      : 'border-white/10 bg-[#222222] text-[#D0D0D0] hover:text-white'
                  }`}
                >
                  <Search className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    toggleConversationMute(
                      activeConversation.conversationId,
                      currentUserId,
                      myProfile.fullName,
                      !activeMemberState?.muted,
                    )
                  }
                  title={activeMemberState?.muted ? 'Unmute conversation' : 'Mute conversation'}
                  className="rounded-lg border border-white/10 bg-[#222222] p-2 text-[#D0D0D0] hover:text-white transition-colors"
                >
                  {activeMemberState?.muted ? (
                    <BellOff className="h-4 w-4 text-[#D0D0D0]" />
                  ) : (
                    <BellRing className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowDetailsPanel((v) => !v)}
                  title="Toggle details panel"
                  className={`rounded-lg border p-2 transition-colors ${
                    showDetailsPanel
                      ? 'border-[#FFFFFF] bg-[#222222] text-white'
                      : 'border-white/10 bg-[#222222] text-[#D0D0D0] hover:text-white'
                  }`}
                >
                  <Info className="h-4 w-4" />
                </button>
              </div>
            </header>

            {/* In-chat Search Bar */}
            {showInChatSearch && (
              <div className="flex items-center gap-2 border-b border-white/10 bg-[#181818] px-4 py-2">
                <Search className="h-3.5 w-3.5 text-[#A1A1AA]" />
                <input
                  type="text"
                  value={inChatSearch}
                  onChange={(e) => setInChatSearch(e.target.value)}
                  placeholder="Filter messages or attachments..."
                  className="flex-1 bg-transparent text-xs text-white placeholder:text-[#A1A1AA] focus:outline-none"
                />
                {inChatSearch && (
                  <button
                    type="button"
                    onClick={() => setInChatSearch('')}
                    className="text-xs text-[#A1A1AA] hover:text-white"
                  >
                    Clear
                  </button>
                )}
              </div>
            )}

            {/* Pinned Message Banner */}
            {pinnedMessages.length > 0 && (
              <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#181818] px-4 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Pin className="h-3.5 w-3.5 text-[#FFFFFF] shrink-0" />
                  <span className="truncate text-[#FFFFFF]">
                    <strong className="font-medium text-[#FFFFFF]">{pinnedMessages[0].senderName}:</strong>{' '}
                    {pinnedMessages[0].body || pinnedMessages[0].attachmentName}
                  </span>
                </div>
                <span className="shrink-0 text-[10px] font-mono text-[#A1A1AA]">
                  {pinnedMessages.length} pinned
                </span>
              </div>
            )}

            {/* Safety Alert */}
            {safetyAlert && (
              <div className="flex items-center justify-between gap-2 border-b border-[#292929] bg-[#181818] px-4 py-2 text-xs text-[#FFFFFF]">
                <span className="inline-flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  {safetyAlert}
                </span>
                <button type="button" onClick={() => setSafetyAlert(null)}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Messages Feed */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
              {visibleMessages.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#A1A1AA]">
                  No messages yet. Say hello or share study notes, PDFs, or voice memos below.
                </div>
              ) : (
                visibleMessages.map((msg) => {
                  const isMine = msg.senderId === currentUserId;
                  const isBookmarked = bookmarkedIds.includes(msg.messageId);
                  const reactionEntries = Object.entries(msg.reactions || {}).filter(
                    ([, users]) => users.length > 0,
                  );

                  if (msg.type === 'system') {
                    return (
                      <div key={msg.messageId} className="flex justify-center">
                        <div className="rounded-xl border border-white/10 bg-[#181818] px-3.5 py-2 text-center text-xs text-[#D0D0D0]">
                          {msg.body}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={msg.messageId}
                      className={`group flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div className={`flex max-w-[85%] sm:max-w-[75%] gap-2.5 ${isMine ? 'flex-row-reverse' : ''}`}>
                        {!isMine && (
                          sanitizeAvatarUrl(msg.senderAvatarUrl) ? (
                            <img
                              src={sanitizeAvatarUrl(msg.senderAvatarUrl)}
                              alt={msg.senderName}
                              referrerPolicy="no-referrer"
                              className="mt-1 h-7 w-7 rounded-full object-cover shrink-0"
                            />
                          ) : (
                            <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#222222] text-[10px] font-semibold text-white">
                              {msg.senderName.slice(0, 2).toUpperCase()}
                            </div>
                          )
                        )}

                        <div className="min-w-0">
                          <div className={`mb-1 flex items-center gap-2 text-[11px] ${isMine ? 'justify-end' : ''}`}>
                            <span className="font-medium text-[#D0D0D0]">
                              {isMine ? 'You' : msg.senderName}
                            </span>
                            <span className="font-mono text-[10px] tabular-nums text-[#A1A1AA]">
                              {formatMsgTime(msg.createdAtMs)}
                            </span>
                            {msg.pinned && <Pin className="h-3 w-3 text-[#FFFFFF]" />}
                            {isBookmarked && <Bookmark className="h-3 w-3 text-[#D0D0D0] fill-[#FFFFFF]" />}
                          </div>

                          <div
                            className={`relative rounded-2xl px-3.5 py-2.5 text-sm ${
                              msg.deleted
                                ? 'border border-white/10 bg-[#181818] italic text-[#A1A1AA]'
                                : isMine
                                  ? 'bg-[#FFFFFF] text-[#000000]'
                                  : 'border border-white/10 bg-[#222222] text-[#FFFFFF]'
                            }`}
                          >
                            {msg.forwardedFromId && !msg.deleted && (
                              <p className="mb-1 text-[10px] uppercase tracking-wider opacity-75">
                                Forwarded
                              </p>
                            )}

                            {msg.replyToPreview && !msg.deleted && (
                              <div
                                className={`mb-2 rounded-lg border-l-2 px-2.5 py-1 text-xs ${
                                  isMine
                                    ? 'border-white/60 bg-black/20 text-white/90'
                                    : 'border-[#FFFFFF] bg-black/30 text-[#D0D0D0]'
                                }`}
                              >
                                {msg.replyToPreview}
                              </div>
                            )}

                            {/* Image Attachment */}
                            {!msg.deleted && msg.type === 'image' && sanitizeAssetUrl(msg.attachmentUrl) && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxImage({
                                    url: sanitizeAssetUrl(msg.attachmentUrl)!,
                                    name: msg.attachmentName || 'Image',
                                  })
                                }
                                className="mb-2 block overflow-hidden rounded-xl"
                              >
                                <img
                                  src={sanitizeAssetUrl(msg.attachmentUrl)}
                                  alt={msg.attachmentName || 'Shared image'}
                                  className="max-h-64 w-auto rounded-xl object-cover"
                                />
                              </button>
                            )}

                            {/* Voice Message */}
                            {!msg.deleted && msg.type === 'voice' && sanitizeAssetUrl(msg.attachmentUrl) && (
                              <div className="flex items-center gap-2.5 py-1">
                                <Play className="h-4 w-4 shrink-0 opacity-80" />
                                <audio
                                  controls
                                  src={sanitizeAssetUrl(msg.attachmentUrl)}
                                  className="h-8 max-w-[230px]"
                                />
                                {msg.audioDurationSec > 0 && (
                                  <span className="text-[11px] font-mono tabular-nums opacity-80">
                                    {formatDuration(msg.audioDurationSec)}
                                  </span>
                                )}
                              </div>
                            )}

                            {/* PDF / File Attachment */}
                            {!msg.deleted &&
                              (msg.type === 'pdf' || msg.type === 'file') &&
                              sanitizeAssetUrl(msg.attachmentUrl) && (
                                <a
                                  href={sanitizeAssetUrl(msg.attachmentUrl)}
                                  download={msg.attachmentName}
                                  rel="noopener noreferrer"
                                  className={`mb-1.5 flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
                                    isMine
                                      ? 'border-white/25 bg-black/20 hover:bg-black/30'
                                      : 'border-white/10 bg-[#181818] hover:border-white/20'
                                  }`}
                                >
                                  <FileText className="h-5 w-5 shrink-0" />
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-xs font-medium">
                                      {msg.attachmentName || 'Attachment'}
                                    </p>
                                    <p className="text-[10px] font-mono opacity-75">
                                      {msg.type === 'pdf' ? 'PDF Document' : 'Study File'} ·{' '}
                                      {formatBytes(msg.attachmentSizeBytes)}
                                    </p>
                                  </div>
                                  <Download className="h-4 w-4 shrink-0 opacity-80" />
                                </a>
                              )}

                            {/* Body Text */}
                            {msg.body && (
                              <p className="whitespace-pre-wrap break-words leading-relaxed">
                                {msg.body}
                              </p>
                            )}

                            <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] opacity-75">
                              {msg.edited && !msg.deleted && <span>edited</span>}
                              {isMine && !msg.deleted && (
                                msg.readByIds.length > 1 ? (
                                  <CheckCheck className="h-3.5 w-3.5" />
                                ) : (
                                  <Check className="h-3.5 w-3.5" />
                                )
                              )}
                            </div>
                          </div>

                          {/* Reactions Display */}
                          {reactionEntries.length > 0 && (
                            <div className={`mt-1.5 flex flex-wrap gap-1 ${isMine ? 'justify-end' : ''}`}>
                              {reactionEntries.map(([emoji, users]) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => toggleMessageReaction(msg, currentUserId, emoji)}
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs ${
                                    users.includes(currentUserId)
                                      ? 'border-[#808080] bg-[#222222] text-white'
                                      : 'border-white/10 bg-[#181818] text-[#D0D0D0]'
                                  }`}
                                >
                                  <span>{emoji}</span>
                                  <span className="font-mono text-[10px] tabular-nums">{users.length}</span>
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Hover Action Bar */}
                          {!msg.deleted && (
                            <div
                              className={`mt-1 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 ${
                                isMine ? 'justify-end' : ''
                              }`}
                            >
                              <button
                                type="button"
                                title="React"
                                onClick={() =>
                                  setReactionPickerMsgId(
                                    reactionPickerMsgId === msg.messageId ? null : msg.messageId,
                                  )
                                }
                                className="rounded p-1 text-[#A1A1AA] hover:bg-white/5 hover:text-white"
                              >
                                <Smile className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Reply"
                                onClick={() => {
                                  setEditingMsg(null);
                                  setReplyTo(msg);
                                }}
                                className="rounded p-1 text-[#A1A1AA] hover:bg-white/5 hover:text-white"
                              >
                                <Reply className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Forward"
                                onClick={() => setForwardMsg(msg)}
                                className="rounded p-1 text-[#A1A1AA] hover:bg-white/5 hover:text-white"
                              >
                                <Forward className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title={msg.pinned ? 'Unpin' : 'Pin'}
                                onClick={() => togglePinMessage(msg, activeConversation)}
                                className="rounded p-1 text-[#A1A1AA] hover:bg-white/5 hover:text-white"
                              >
                                <Pin className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Bookmark"
                                onClick={() =>
                                  toggleBookmarkMessage(
                                    activeConversation.conversationId,
                                    currentUserId,
                                    myProfile.fullName,
                                    msg.messageId,
                                    bookmarkedIds,
                                  )
                                }
                                className="rounded p-1 text-[#A1A1AA] hover:bg-white/5 hover:text-white"
                              >
                                <Bookmark className="h-3.5 w-3.5" />
                              </button>
                              {isMine ? (
                                <>
                                  {msg.type === 'text' && (
                                    <button
                                      type="button"
                                      title="Edit"
                                      onClick={() => {
                                        setReplyTo(null);
                                        setEditingMsg(msg);
                                        setComposerText(msg.body);
                                      }}
                                      className="rounded p-1 text-[#A1A1AA] hover:bg-white/5 hover:text-white"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    title="Delete"
                                    onClick={() => softDeleteConnectMessage(msg.messageId)}
                                    className="rounded p-1 text-[#A1A1AA] hover:bg-white/5 hover:text-[#FFFFFF]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  title="Report message"
                                  onClick={() => setReportMsg(msg)}
                                  className="rounded p-1 text-[#A1A1AA] hover:bg-white/5 hover:text-[#FFFFFF]"
                                >
                                  <Flag className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          )}

                          {/* Quick Reaction Popover */}
                          {reactionPickerMsgId === msg.messageId && (
                            <div className="mt-1 inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#222222] px-2 py-1">
                              {QUICK_REACTIONS.map((em) => (
                                <button
                                  key={em}
                                  type="button"
                                  onClick={() => {
                                    toggleMessageReaction(msg, currentUserId, em);
                                    setReactionPickerMsgId(null);
                                  }}
                                  className="rounded p-1 text-sm hover:bg-white/10"
                                >
                                  {em}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Reply / Edit Banner */}
            {(replyTo || editingMsg) && (
              <div className="flex items-center justify-between border-t border-white/10 bg-[#181818] px-4 py-2 text-xs">
                <div className="truncate text-[#D0D0D0]">
                  {editingMsg ? (
                    <span>Editing message</span>
                  ) : (
                    <span>
                      Replying to <strong className="text-white">{replyTo?.senderName}</strong>:{' '}
                      {replyTo?.body.slice(0, 80)}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReplyTo(null);
                    setEditingMsg(null);
                    setComposerText('');
                  }}
                  className="text-[#A1A1AA] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Composer */}
            <form
              onSubmit={handleSendText}
              className="border-t border-white/10 bg-[#181818] px-4 py-3"
            >
              {isRecordingVoice ? (
                <div className="flex items-center justify-between rounded-xl border border-[#292929] bg-[#181818] px-4 py-2.5">
                  <div className="flex items-center gap-3">
                    <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#FFFFFF]" />
                    <span className="text-xs font-medium text-[#FFFFFF]">
                      Recording voice note · {formatDuration(voiceSeconds)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => stopVoiceRecording(true)}
                      className="rounded-lg border border-white/10 px-3 py-1 text-xs text-[#D0D0D0] hover:bg-white/10"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => stopVoiceRecording(false)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-3 py-1 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
                    >
                      <Square className="h-3 w-3 fill-current" />
                      Send Voice
                    </button>
                  </div>
                </div>
              ) : (
                <div className="relative flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf,.docx,.txt,audio/*"
                    onChange={handleAttachmentPicked}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    title="Attach image, PDF, or study document"
                    className="rounded-xl border border-white/10 bg-[#222222] p-2.5 text-[#D0D0D0] hover:border-white/20 hover:text-white disabled:opacity-40"
                  >
                    <Paperclip className="h-4 w-4" />
                  </button>

                  <div className="relative flex-1">
                    <input
                      type="text"
                      value={composerText}
                      onChange={(e) => handleComposerChange(e.target.value)}
                      placeholder={
                        uploading
                          ? 'Uploading attachment...'
                          : `Message ${activeDisp.title}...`
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#222222] py-2.5 pl-4 pr-10 text-sm text-white placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEmojiPicker((s) => !s)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-white"
                    >
                      <Smile className="h-4 w-4" />
                    </button>
                    {showEmojiPicker && (
                      <div className="absolute bottom-12 right-0 z-20 flex gap-1 rounded-xl border border-white/10 bg-[#222222] p-2 shadow-xl">
                        {['👍', '🔥', '💡', '📚', '✅', '🎉', '🙏', '😊'].map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => {
                              setComposerText((prev) => `${prev}${em}`);
                              setShowEmojiPicker(false);
                            }}
                            className="rounded p-1.5 text-base hover:bg-white/10"
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={uploading}
                    onClick={startVoiceRecording}
                    title="Record voice message"
                    className="rounded-xl border border-white/10 bg-[#222222] p-2.5 text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-white disabled:opacity-40"
                  >
                    <Mic className="h-4 w-4" />
                  </button>

                  <button
                    type="submit"
                    disabled={!composerText.trim() || sending || uploading}
                    className="inline-flex items-center justify-center rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 transition-colors"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              )}
            </form>
          </>
        )}
      </section>

      {/* ================================================================== */}
      {/* RIGHT PANEL: CONTACT / GROUP DETAILS, MEDIA, FILES & BOOKMARKS     */}
      {/* ================================================================== */}
      {activeConversation && activeDisp && showDetailsPanel && (
        <aside className="hidden xl:flex w-80 shrink-0 flex-col border-l border-white/10 bg-[#181818] overflow-y-auto">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
            <h4 className="text-sm font-semibold text-white">Conversation Details</h4>
            <button
              type="button"
              onClick={() => setShowDetailsPanel(false)}
              className="text-[#A1A1AA] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-5 text-center border-b border-white/10">
            {sanitizeAvatarUrl(activeDisp.avatarUrl) ? (
              <img
                src={sanitizeAvatarUrl(activeDisp.avatarUrl)}
                alt={activeDisp.title}
                referrerPolicy="no-referrer"
                className="mx-auto h-16 w-16 rounded-full object-cover ring-2 ring-white/10"
              />
            ) : (
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#222222] text-lg font-semibold text-white ring-2 ring-white/10">
                {activeDisp.title.slice(0, 2).toUpperCase()}
              </div>
            )}
            <h5 className="mt-3 text-sm font-semibold text-white">{activeDisp.title}</h5>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">{activeDisp.subtitle}</p>
          </div>

          {/* Members */}
          <div className="border-b border-white/10 p-4">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#A1A1AA]">
              Members ({activeConversation.memberIds.length})
            </p>
            <div className="mt-2.5 space-y-2">
              {activeConversation.memberIds.slice(0, 8).map((uid) => {
                const p = peopleById.get(uid);
                const isAdminMember = activeConversation.adminIds.includes(uid);
                return (
                  <div key={uid} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          onlineSet.has(uid) ? 'bg-[#FFFFFF]' : 'bg-[#303030]'
                        }`}
                      />
                      <span className="truncate text-[#FFFFFF]">
                        {uid === currentUserId ? `${myProfile.fullName} (You)` : p?.fullName || uid.slice(0, 10)}
                      </span>
                    </div>
                    {isAdminMember && (
                      <span className="text-[10px] font-mono text-[#FFFFFF]">Admin</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Shared Media */}
          <div className="border-b border-white/10 p-4">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#A1A1AA]">
                Media ({sharedImages.length})
              </p>
              <ImageIcon className="h-3.5 w-3.5 text-[#A1A1AA]" />
            </div>
            {sharedImages.length === 0 ? (
              <p className="mt-2 text-xs text-[#A1A1AA]">No shared images yet.</p>
            ) : (
              <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                {sharedImages.slice(0, 6).map((img) => {
                  const safeImg = sanitizeAssetUrl(img.attachmentUrl);
                  if (!safeImg) return null;
                  return (
                    <button
                      key={img.messageId}
                      type="button"
                      onClick={() =>
                        setLightboxImage({ url: safeImg, name: img.attachmentName || 'Image' })
                      }
                      className="aspect-square overflow-hidden rounded-lg border border-white/10"
                    >
                      <img
                        src={safeImg}
                        alt={img.attachmentName}
                        className="h-full w-full object-cover hover:scale-105 transition-transform"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Shared Files */}
          <div className="border-b border-white/10 p-4">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#A1A1AA]">
              Files ({sharedFiles.length})
            </p>
            {sharedFiles.length === 0 ? (
              <p className="mt-2 text-xs text-[#A1A1AA]">No shared PDFs or documents yet.</p>
            ) : (
              <div className="mt-2.5 space-y-2">
                {sharedFiles.slice(0, 6).map((f) => {
                  const safeFile = sanitizeAssetUrl(f.attachmentUrl);
                  if (!safeFile) return null;
                  return (
                    <a
                      key={f.messageId}
                      href={safeFile}
                      download={f.attachmentName}
                      rel="noopener noreferrer"
                      className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#222222] p-2.5 text-xs hover:border-white/20"
                    >
                    <FileText className="h-4 w-4 text-[#FFFFFF] shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-[#FFFFFF]">{f.attachmentName}</p>
                      <p className="text-[10px] font-mono text-[#A1A1AA]">
                        {formatBytes(f.attachmentSizeBytes)}
                      </p>
                    </div>
                  </a>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bookmarks */}
          <div className="border-b border-white/10 p-4">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#A1A1AA]">
              Bookmarks ({bookmarkedMessages.length})
            </p>
            {bookmarkedMessages.length === 0 ? (
              <p className="mt-2 text-xs text-[#A1A1AA]">Bookmark study messages to review them quickly.</p>
            ) : (
              <div className="mt-2.5 space-y-2">
                {bookmarkedMessages.slice(0, 5).map((bm) => (
                  <div
                    key={bm.messageId}
                    className="rounded-xl border border-white/10 bg-[#222222] p-2.5 text-xs text-[#D0D0D0]"
                  >
                    <p className="text-[10px] font-medium text-[#FFFFFF]">{bm.senderName}</p>
                    <p className="mt-0.5 line-clamp-2">{bm.body || bm.attachmentName}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Safety Actions */}
          {activeDisp.otherUserId && activeDisp.otherUserId !== currentUserId && (
            <div className="p-4 space-y-2">
              <button
                type="button"
                onClick={async () => {
                  await blockConnectUser({
                    blockerId: currentUserId,
                    blockedUserId: activeDisp.otherUserId!,
                    blockedDisplayName: activeDisp.title,
                    reason: 'Blocked from Messages',
                  });
                  onSelectConversation(null);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#292929] bg-[#181818] py-2 text-xs font-medium text-[#FFFFFF] hover:bg-[#222222]"
              >
                <Ban className="h-3.5 w-3.5" />
                Block {activeDisp.title.split(' ')[0]}
              </button>
            </div>
          )}
        </aside>
      )}

      {/* ================================================================== */}
      {/* MODALS: NEW CHAT, FORWARD, LIGHTBOX, REPORT                        */}
      {/* ================================================================== */}
      {showNewChatModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleCreateNewChat}
            className="w-full max-w-md rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">New Conversation</h3>
              <button
                type="button"
                onClick={() => setShowNewChatModal(false)}
                className="text-[#A1A1AA] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-[#111111] p-1">
              {(['direct', 'group'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setNewChatMode(m);
                    setSelectedNewMembers([]);
                  }}
                  className={`rounded-lg py-1.5 text-xs font-medium capitalize ${
                    newChatMode === m ? 'bg-[#FFFFFF] text-[#000000]' : 'text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  {m === 'direct' ? 'Direct Message' : 'Group Chat'}
                </button>
              ))}
            </div>

            {newChatMode === 'group' && (
              <input
                type="text"
                value={newGroupTitle}
                onChange={(e) => setNewGroupTitle(e.target.value)}
                placeholder="Group name (e.g. Physics Exam Prep)"
                className="w-full rounded-xl border border-white/10 bg-[#111111] px-3.5 py-2 text-xs text-white placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
              />
            )}

            <div className="max-h-60 overflow-y-auto space-y-1.5">
              {people.filter((p) => p.userId !== currentUserId && !blockedSet.has(p.userId)).length === 0 ? (
                <p className="py-6 text-center text-xs text-[#A1A1AA]">
                  No other discoverable members available yet.
                </p>
              ) : (
                people
                  .filter((p) => p.userId !== currentUserId && !blockedSet.has(p.userId))
                  .map((p) => {
                    const checked = selectedNewMembers.includes(p.userId);
                    return (
                      <button
                        key={p.userId}
                        type="button"
                        onClick={() => {
                          if (newChatMode === 'direct') {
                            setSelectedNewMembers([p.userId]);
                          } else {
                            setSelectedNewMembers((prev) =>
                              prev.includes(p.userId)
                                ? prev.filter((id) => id !== p.userId)
                                : [...prev, p.userId],
                            );
                          }
                        }}
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs ${
                          checked
                            ? 'border-[#FFFFFF] bg-[#181818] text-white'
                            : 'border-white/10 bg-[#111111] text-[#D0D0D0] hover:border-white/20'
                        }`}
                      >
                        <div>
                          <p className="font-medium">{p.fullName}</p>
                          <p className="text-[11px] font-mono text-[#A1A1AA]">
                            @{p.username}
                            {p.verifiedTeacher ? ' · Verified Teacher' : ''}
                          </p>
                        </div>
                        {checked && <Check className="h-4 w-4 text-[#FFFFFF]" />}
                      </button>
                    );
                  })
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowNewChatModal(false)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs text-[#D0D0D0]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={selectedNewMembers.length === 0}
                className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40"
              >
                Start Chat
              </button>
            </div>
          </form>
        </div>
      )}

      {forwardMsg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Forward Message</h3>
              <button type="button" onClick={() => setForwardMsg(null)} className="text-[#A1A1AA] hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto space-y-1.5">
              {conversations.map((conv) => (
                <button
                  key={conv.conversationId}
                  type="button"
                  onClick={() => handleForwardTo(conv)}
                  className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-[#111111] px-3 py-2.5 text-left text-xs text-[#FFFFFF] hover:border-[#FFFFFF]"
                >
                  <span className="truncate">{getConversationDisplay(conv).title}</span>
                  <Forward className="h-3.5 w-3.5 text-[#FFFFFF]" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-6"
        >
          <div className="relative max-h-[90vh] max-w-4xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="absolute -top-10 right-0 rounded-lg bg-white/10 p-2 text-white hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={sanitizeAssetUrl(lightboxImage.url) || ''}
              alt={lightboxImage.name}
              className="max-h-[82vh] rounded-xl object-contain"
            />
            <div className="mt-2 flex items-center justify-between text-xs text-[#D0D0D0]">
              <span>{lightboxImage.name}</span>
              {sanitizeAssetUrl(lightboxImage.url) && (
                <a
                  href={sanitizeAssetUrl(lightboxImage.url)}
                  download={lightboxImage.name}
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#FFFFFF] hover:underline"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {reportMsg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Report Message</h3>
            <p className="rounded-xl border border-white/10 bg-[#111111] p-3 text-xs text-[#D0D0D0]">
              "{reportMsg.body.slice(0, 180)}"
            </p>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white"
            >
              <option>Harassment or unsafe content</option>
              <option>Spam or scam link</option>
              <option>Minor safety violation</option>
              <option>Inappropriate file attachment</option>
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportMsg(null)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs text-[#D0D0D0]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await submitSafetyReport({
                    reporterId: currentUserId,
                    targetType: 'message',
                    targetId: reportMsg.messageId,
                    targetUserId: reportMsg.senderId,
                    reason: reportReason,
                    details: `Conversation ${reportMsg.conversationId}: ${reportMsg.body.slice(0, 300)}`,
                  });
                  setReportMsg(null);
                  setSafetyAlert('Message reported to SCARVEX moderators.');
                }}
                className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
              >
                Submit Report
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
