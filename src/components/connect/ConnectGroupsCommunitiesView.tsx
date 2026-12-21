import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUp,
  BookOpen,
  Calendar,
  Check,
  Copy,
  FileText,
  Flag,
  Flame,
  FolderOpen,
  HelpCircle,
  Layers,
  Lock,
  Megaphone,
  MessageSquare,
  Play,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Timer,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  ClassroomRecord,
  CommunityCommentRecord,
  CommunityPostRecord,
  CommunityPostType,
  CommunityRecord,
  ConnectUserProfile,
  GroupMemberRecord,
  StudyGroupRecord,
  UserPermissionsRecord,
} from '../../types/connect';
import {
  addCommunityComment,
  checkMessageSafetyServer,
  createCommunity,
  createCommunityPost,
  createLiveMeetingDoc,
  createStudyGroup,
  joinStudyGroup,
  listCommunities,
  listMyGroupMemberships,
  listPostComments,
  listStudyGroups,
  submitSafetyReport,
  subscribeCommunityPosts,
  upvoteCommunityPost,
} from '../../lib/connectStore';
import { useStudy } from '../../context/StudyContext';

interface ConnectGroupsCommunitiesViewProps {
  section: 'groups' | 'study_rooms' | 'communities';
  currentUserId: string;
  myProfile: ConnectUserProfile;
  myPermissions: UserPermissionsRecord;
  classrooms: ClassroomRecord[];
  onOpenConversation: (conversationId: string) => void;
  onLaunchLiveMeeting: (meetingId: string) => void;
}

export const ConnectGroupsCommunitiesView: React.FC<ConnectGroupsCommunitiesViewProps> = ({
  section,
  currentUserId,
  myProfile,
  myPermissions,
  classrooms,
  onOpenConversation,
  onLaunchLiveMeeting,
}) => {
  const { notes, decks, cardsByDeck, saveNote, createDeck } = useStudy();

  // Groups & Study Rooms State
  const [groups, setGroups] = useState<StudyGroupRecord[]>([]);
  const [memberships, setMemberships] = useState<GroupMemberRecord[]>([]);
  const [groupSearch, setGroupSearch] = useState('');
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [grpName, setGrpName] = useState('');
  const [grpSubject, setGrpSubject] = useState('Mathematics');
  const [grpDesc, setGrpDesc] = useState('');
  const [grpPrivate, setGrpPrivate] = useState(false);
  const [grpClassroomId, setGrpClassroomId] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Study Room Focus Timer
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [focusSeconds, setFocusSeconds] = useState(25 * 60);
  const [focusRunning, setFocusRunning] = useState(false);

  // Communities State
  const [communities, setCommunities] = useState<CommunityRecord[]>([]);
  const [selectedCommunityId, setSelectedCommunityId] = useState<string | null>(null);
  const [posts, setPosts] = useState<CommunityPostRecord[]>([]);
  const [postFilter, setPostFilter] = useState<'all' | CommunityPostType>('all');
  const [showCreateCommunity, setShowCreateCommunity] = useState(false);
  const [comName, setComName] = useState('');
  const [comSubject, setComSubject] = useState('Computer Science');
  const [comDesc, setComDesc] = useState('');
  const [comType, setComType] = useState<CommunityRecord['type']>('subject');

  // New Community Post Modal
  const [showNewPost, setShowNewPost] = useState(false);
  const [postType, setPostType] = useState<CommunityPostType>('discussion');
  const [postTitle, setPostTitle] = useState('');
  const [postBody, setPostBody] = useState('');
  const [postTags, setPostTags] = useState('');
  const [postEventDate, setPostEventDate] = useState('');
  const [selectedShareNoteId, setSelectedShareNoteId] = useState('');
  const [selectedShareDeckId, setSelectedShareDeckId] = useState('');

  // Comments per post
  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, CommunityCommentRecord[]>>({});
  const [commentDraft, setCommentDraft] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadGroupsAndCommunities = async () => {
    const [gList, mList, cList] = await Promise.all([
      listStudyGroups(currentUserId),
      listMyGroupMemberships(currentUserId),
      listCommunities(currentUserId),
    ]);
    setGroups(gList);
    setMemberships(mList);
    setCommunities(cList);
    if (!selectedCommunityId && cList.length > 0) {
      setSelectedCommunityId(cList[0].communityId);
    }
  };

  useEffect(() => {
    loadGroupsAndCommunities().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUserId]);

  useEffect(() => {
    if (!selectedCommunityId || section !== 'communities') {
      setPosts([]);
      return;
    }
    const unsub = subscribeCommunityPosts(selectedCommunityId, setPosts);
    return () => unsub();
  }, [selectedCommunityId, section]);

  useEffect(() => {
    if (!focusRunning) return;
    const t = window.setInterval(() => {
      setFocusSeconds((prev) => {
        if (prev <= 1) {
          setFocusRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [focusRunning]);

  const myGroupIds = useMemo(() => new Set(memberships.map((m) => m.groupId)), [memberships]);

  const visibleGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase();
    return groups
      .filter((g) => (section === 'study_rooms' ? g.type === 'study_room' : g.type !== 'study_room'))
      .filter((g) => {
        if (!q) return true;
        return (
          g.name.toLowerCase().includes(q) ||
          g.subject.toLowerCase().includes(q) ||
          g.description.toLowerCase().includes(q)
        );
      });
  }, [groups, section, groupSearch]);

  const selectedCommunity = useMemo(
    () => communities.find((c) => c.communityId === selectedCommunityId) || null,
    [communities, selectedCommunityId],
  );

  const visiblePosts = useMemo(() => {
    if (postFilter === 'all') return posts;
    return posts.filter((p) => p.postType === postFilter);
  }, [posts, postFilter]);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grpName.trim()) return;
    setNotice(null);
    try {
      const created = await createStudyGroup({
        ownerId: currentUserId,
        ownerName: myProfile.fullName,
        name: grpName.trim(),
        description: grpDesc.trim() || 'Collaborative SCARVEX study space.',
        subject: grpSubject.trim() || 'General',
        type: section === 'study_rooms' ? 'study_room' : grpClassroomId ? 'class_group' : 'study_group',
        isPrivate: grpPrivate,
        classroomId: grpClassroomId || undefined,
      });
      setGroups((prev) => [created, ...prev]);
      setMemberships((prev) => [
        ...prev,
        {
          id: `${created.groupId}_${currentUserId}`,
          groupId: created.groupId,
          userId: currentUserId,
          displayName: myProfile.fullName,
          role: 'admin',
          status: 'active',
        },
      ]);
      setShowCreateGroup(false);
      setGrpName('');
      setGrpDesc('');
      setNotice({ kind: 'ok', text: `Created "${created.name}" with linked group chat.` });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Unable to create group.' });
    }
  };

  const handleJoinGroup = async (group: StudyGroupRecord) => {
    try {
      await joinStudyGroup(group, currentUserId, myProfile.fullName);
      setMemberships((prev) => [
        ...prev,
        {
          id: `${group.groupId}_${currentUserId}`,
          groupId: group.groupId,
          userId: currentUserId,
          displayName: myProfile.fullName,
          role: 'member',
          status: 'active',
        },
      ]);
      setGroups((prev) =>
        prev.map((g) => (g.groupId === group.groupId ? { ...g, memberCount: g.memberCount + 1 } : g)),
      );
      setNotice({ kind: 'ok', text: `Joined ${group.name}!` });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Unable to join group.' });
    }
  };

  const handleLaunchStudyRoomVideo = async (room: StudyGroupRecord) => {
    try {
      const meeting = await createLiveMeetingDoc({
        hostId: currentUserId,
        hostName: myProfile.fullName,
        title: `${room.name} · Study Room Live`,
        subject: room.subject,
        description: room.description,
        scheduledStartAtMs: Date.now(),
        durationMin: 60,
        waitingRoomEnabled: false,
        status: 'live',
      });
      onLaunchLiveMeeting(meeting.meetingId);
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Unable to launch study video.' });
    }
  };

  const handleCreateCommunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comName.trim()) return;
    if (myProfile.isMinor && !myProfile.guardianApproved) {
      setNotice({
        kind: 'err',
        text: 'Under-18 safety policy: Guardian approval is required before creating public communities.',
      });
      return;
    }
    try {
      const created = await createCommunity({
        ownerId: currentUserId,
        ownerName: myProfile.fullName,
        name: comName.trim(),
        description: comDesc.trim() || 'Academic learning community on SCARVEX CONNECT.',
        subject: comSubject.trim() || 'General',
        type: comType,
        teacherManaged: myPermissions.verifiedTeacher || myPermissions.role === 'admin',
        isPrivate: false,
      });
      setCommunities((prev) => [created, ...prev]);
      setSelectedCommunityId(created.communityId);
      setShowCreateCommunity(false);
      setComName('');
      setComDesc('');
      setNotice({ kind: 'ok', text: `Community "${created.name}" is now live.` });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Unable to create community.' });
    }
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCommunity || !postTitle.trim()) return;
    setNotice(null);

    try {
      const safety = await checkMessageSafetyServer(`${postTitle}\n${postBody}`, myProfile.isMinor);
      if (!safety.allowed) {
        setNotice({ kind: 'err', text: safety.reason || 'Post blocked by Student Safety filter.' });
        return;
      }

      let sharedPayloadJson = '';
      if (postType === 'shared_note' && selectedShareNoteId) {
        const note = notes.find((n) => n.id === selectedShareNoteId);
        if (note) {
          sharedPayloadJson = JSON.stringify({
            kind: 'note',
            title: note.title,
            subject: note.subject,
            content: note.content.slice(0, 8000),
            tags: note.tags,
          });
        }
      } else if (postType === 'shared_flashcards' && selectedShareDeckId) {
        const deck = decks.find((d) => d.id === selectedShareDeckId);
        if (deck) {
          const cards = cardsByDeck[deck.id] || [];
          sharedPayloadJson = JSON.stringify({
            kind: 'flashcards',
            title: deck.title,
            subject: deck.subject,
            cards: cards.slice(0, 25).map((c) => ({ front: c.front, back: c.back, hint: c.hint || '' })),
          });
        }
      }

      await createCommunityPost({
        communityId: selectedCommunity.communityId,
        authorId: currentUserId,
        authorName: myProfile.fullName,
        authorRole: myPermissions.role,
        postType,
        title: postTitle.trim(),
        body: postBody.trim(),
        tags: postTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        sharedPayloadJson,
        eventDateIso: postType === 'study_event' ? postEventDate : '',
      });

      setShowNewPost(false);
      setPostTitle('');
      setPostBody('');
      setPostTags('');
      setSelectedShareNoteId('');
      setSelectedShareDeckId('');
      setNotice({ kind: 'ok', text: 'Published to community feed!' });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Unable to publish post.' });
    }
  };

  const handleToggleComments = async (postId: string) => {
    if (expandedPostId === postId) {
      setExpandedPostId(null);
      return;
    }
    setExpandedPostId(postId);
    const list = await listPostComments(postId);
    setCommentsByPost((prev) => ({ ...prev, [postId]: list }));
  };

  const handleAddComment = async (post: CommunityPostRecord) => {
    if (!commentDraft.trim()) return;
    const safety = await checkMessageSafetyServer(commentDraft, myProfile.isMinor);
    if (!safety.allowed) {
      setNotice({ kind: 'err', text: safety.reason || 'Comment blocked by safety filter.' });
      return;
    }
    const created = await addCommunityComment({
      postId: post.postId,
      communityId: post.communityId,
      authorId: currentUserId,
      authorName: myProfile.fullName,
      authorRole: myPermissions.role,
      body: safety.sanitizedText,
      postAuthorId: post.authorId,
      postTitle: post.title,
    });
    setCommentsByPost((prev) => ({
      ...prev,
      [post.postId]: [...(prev[post.postId] || []), created],
    }));
    setCommentDraft('');
  };

  const handleImportSharedPayload = (post: CommunityPostRecord) => {
    if (!post.sharedPayloadJson) return;
    try {
      const parsed = JSON.parse(post.sharedPayloadJson) as {
        kind: 'note' | 'flashcards';
        title: string;
        subject: string;
        content?: string;
        tags?: string[];
        cards?: Array<{ front: string; back: string }>;
      };
      if (parsed.kind === 'note' && parsed.content) {
        saveNote({
          title: parsed.title,
          subject: parsed.subject || 'Community',
          folder: 'Community Shared',
          content: parsed.content,
          tags: parsed.tags || ['community'],
        }).catch(() => {});
        setNotice({ kind: 'ok', text: `Imported note "${parsed.title}" into your SCARVEX Notes!` });
      } else if (parsed.kind === 'flashcards' && Array.isArray(parsed.cards) && parsed.cards.length > 0) {
        createDeck({
          title: parsed.title,
          subject: parsed.subject || 'Community',
          description: 'Imported from SCARVEX CONNECT Community',
          initialCards: parsed.cards.map((c) => ({
            front: c.front,
            back: c.back,
            hint: '',
          })),
        }).catch(() => {});
        setNotice({ kind: 'ok', text: `Imported flashcard deck "${parsed.title}" (${parsed.cards.length} cards)!` });
      }
    } catch {
      setNotice({ kind: 'err', text: 'Unable to import shared study material.' });
    }
  };

  // ============================================================================
  // VIEW A: GROUPS & STUDY ROOMS
  // ============================================================================
  if (section === 'groups' || section === 'study_rooms') {
    const isRoomMode = section === 'study_rooms';
    const focusMin = Math.floor(focusSeconds / 60);
    const focusRem = focusSeconds % 60;

    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-white/10 pb-5">
          <div>
            <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#A1A1AA]">
              SCARVEX CONNECT · {isRoomMode ? 'COLLABORATIVE STUDY ROOMS' : 'STUDY & CLASS GROUPS'}
            </p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-white">
              {isRoomMode ? 'Live Study Rooms' : 'Study Groups & Class Groups'}
            </h2>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              {isRoomMode
                ? 'Focus together with synchronized Pomodoro timers, linked group chats, and instant WebRTC video sessions.'
                : 'Organize subject study groups and class channels with real-time messaging and join codes.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateGroup(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
          >
            <Plus className="h-4 w-4" />
            {isRoomMode ? 'Create Study Room' : 'Create Study Group'}
          </button>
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

        {/* Active Study Room Pomodoro Bar */}
        {isRoomMode && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#292929] bg-[#181818] p-5">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#222222] text-[#FFFFFF]">
                <Timer className="h-6 w-6" />
              </div>
              <div>
                <p className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA]">
                  Focus Session Timer {activeRoomId ? `· ${groups.find((g) => g.groupId === activeRoomId)?.name || ''}` : ''}
                </p>
                <p className="mt-0.5 text-3xl font-mono font-semibold tabular-nums text-white">
                  {focusMin < 10 ? `0${focusMin}` : focusMin}:{focusRem < 10 ? `0${focusRem}` : focusRem}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFocusRunning(false);
                  setFocusSeconds(25 * 60);
                }}
                className="rounded-lg border border-white/10 bg-[#222222] px-3 py-1.5 text-xs text-[#D0D0D0] hover:text-white"
              >
                25m Focus
              </button>
              <button
                type="button"
                onClick={() => {
                  setFocusRunning(false);
                  setFocusSeconds(50 * 60);
                }}
                className="rounded-lg border border-white/10 bg-[#222222] px-3 py-1.5 text-xs text-[#D0D0D0] hover:text-white"
              >
                50m Deep Work
              </button>
              <button
                type="button"
                onClick={() => setFocusRunning((r) => !r)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
              >
                <Play className="h-3.5 w-3.5" />
                {focusRunning ? 'Pause' : 'Start Focus'}
              </button>
            </div>
          </div>
        )}

        {/* Search */}
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
          <input
            type="text"
            value={groupSearch}
            onChange={(e) => setGroupSearch(e.target.value)}
            placeholder={isRoomMode ? 'Search study rooms...' : 'Search study groups by name or subject...'}
            className="w-full rounded-xl border border-white/10 bg-[#181818] py-2.5 pl-10 pr-4 text-xs text-white placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
          />
        </div>

        {/* Grid */}
        {visibleGroups.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#181818] p-10 text-center">
            <Users className="mx-auto h-10 w-10 text-[#A1A1AA]" />
            <h3 className="mt-3 text-sm font-medium text-white">
              {isRoomMode ? 'No Study Rooms created yet' : 'No Study Groups found'}
            </h3>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Create your first collaborative space to share study notes, chat in real time, and host live study calls.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visibleGroups.map((grp) => {
              const isMember = myGroupIds.has(grp.groupId) || grp.ownerId === currentUserId;
              return (
                <div
                  key={grp.groupId}
                  className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-4"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-[#FFFFFF]">{grp.subject}</span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#A1A1AA]">
                        {grp.isPrivate && <Lock className="h-3 w-3" />}
                        {grp.memberCount} member{grp.memberCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <h3 className="mt-2 text-base font-semibold text-white">{grp.name}</h3>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#A1A1AA]">
                      {grp.description}
                    </p>
                    <p className="mt-2 text-[11px] font-mono text-[#A1A1AA]">
                      Host: {grp.ownerName} · Code: {grp.joinCode}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                    {isMember ? (
                      <>
                        {grp.conversationId && (
                          <button
                            type="button"
                            onClick={() => onOpenConversation(grp.conversationId)}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#222222] px-3 py-2 text-xs font-medium text-white hover:border-[#FFFFFF]"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            Group Chat
                          </button>
                        )}
                        {isRoomMode && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveRoomId(grp.groupId);
                              handleLaunchStudyRoomVideo(grp);
                            }}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
                          >
                            <Video className="h-3.5 w-3.5" />
                            Live Video
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleJoinGroup(grp)}
                        className="flex-1 rounded-xl bg-[#FFFFFF] py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
                      >
                        Join {isRoomMode ? 'Room' : 'Group'}
                      </button>
                    )}

                    <button
                      type="button"
                      title="Copy Join Code"
                      onClick={() => {
                        navigator.clipboard?.writeText(grp.joinCode).catch(() => {});
                        setCopiedCode(grp.groupId);
                        window.setTimeout(() => setCopiedCode(null), 1800);
                      }}
                      className="rounded-xl border border-white/10 bg-[#222222] p-2 text-[#A1A1AA] hover:text-white"
                    >
                      {copiedCode === grp.groupId ? (
                        <Check className="h-3.5 w-3.5 text-[#D0D0D0]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Create Group/Room Modal */}
        {showCreateGroup && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <form
              onSubmit={handleCreateGroup}
              className="w-full max-w-md rounded-2xl border border-white/10 bg-[#181818] p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-white">
                  {isRoomMode ? 'Create Live Study Room' : 'Create Study Group'}
                </h3>
                <button type="button" onClick={() => setShowCreateGroup(false)} className="text-[#A1A1AA] hover:text-white">
                  <X className="h-4 w-4" />
                </button>
              </div>

              <input
                type="text"
                required
                value={grpName}
                onChange={(e) => setGrpName(e.target.value)}
                placeholder={isRoomMode ? 'Room name (e.g. Late Night Physics Focus)' : 'Group name (e.g. Calculus II Study Circle)'}
                className="w-full rounded-xl border border-white/10 bg-[#111111] px-3.5 py-2.5 text-xs text-white"
              />
              <input
                type="text"
                value={grpSubject}
                onChange={(e) => setGrpSubject(e.target.value)}
                placeholder="Subject"
                className="w-full rounded-xl border border-white/10 bg-[#111111] px-3.5 py-2.5 text-xs text-white"
              />
              <textarea
                rows={3}
                value={grpDesc}
                onChange={(e) => setGrpDesc(e.target.value)}
                placeholder="Goals, topics, and guidelines..."
                className="w-full rounded-xl border border-white/10 bg-[#111111] px-3.5 py-2.5 text-xs text-white"
              />

              {!isRoomMode && classrooms.length > 0 && (
                <select
                  value={grpClassroomId}
                  onChange={(e) => setGrpClassroomId(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
                >
                  <option value="">Independent Study Group</option>
                  {classrooms.map((c) => (
                    <option key={c.classroomId} value={c.classroomId}>
                      Class Group for {c.title}
                    </option>
                  ))}
                </select>
              )}

              <label className="flex items-center gap-2 text-xs text-[#D0D0D0] cursor-pointer">
                <input
                  type="checkbox"
                  checked={grpPrivate}
                  onChange={(e) => setGrpPrivate(e.target.checked)}
                  className="accent-[#D0D0D0]"
                />
                Private (invite by join code only)
              </label>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateGroup(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs text-[#D0D0D0]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
                >
                  Create
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // VIEW B: ACADEMIC COMMUNITIES (Threads, Q&A, Shared Notes, Flashcards, Events)
  // ============================================================================
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-white/10 pb-5">
        <div>
          <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#A1A1AA]">
            SCARVEX CONNECT · ACADEMIC COMMUNITIES
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-white">
            Subject & Classroom Communities
          </h2>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            Discuss concepts, ask Q&A, share your SCARVEX notes & flashcard decks, and coordinate study events.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateCommunity(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
        >
          <Plus className="h-4 w-4" />
          New Community
        </button>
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

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[280px_1fr]">
        {/* Community Selector Sidebar */}
        <aside className="space-y-2">
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#A1A1AA]">
            Communities ({communities.length})
          </p>
          {communities.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#181818] p-5 text-xs text-[#A1A1AA]">
              No communities yet. Create a subject or teacher-managed community to get started.
            </div>
          ) : (
            <div className="space-y-2">
              {communities.map((com) => (
                <button
                  key={com.communityId}
                  type="button"
                  onClick={() => setSelectedCommunityId(com.communityId)}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                    com.communityId === selectedCommunityId
                      ? 'border-[#FFFFFF] bg-[#181818]'
                      : 'border-white/10 bg-[#181818] hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-white">{com.name}</p>
                    {com.teacherManaged && (
                      <span title="Teacher Managed" className="shrink-0">
                        <ShieldCheck className="h-3.5 w-3.5 text-[#FFFFFF]" />
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] font-mono text-[#A1A1AA]">
                    {com.subject} · {com.postCount} posts
                  </p>
                </button>
              ))}
            </div>
          )}
        </aside>

        {/* Active Community Feed */}
        <div className="space-y-4">
          {!selectedCommunity ? (
            <div className="rounded-2xl border border-white/10 bg-[#181818] p-10 text-center text-xs text-[#A1A1AA]">
              Select or create a community to explore discussions, shared notes, and flashcards.
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#181818] p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-semibold text-white">{selectedCommunity.name}</h3>
                    {selectedCommunity.teacherManaged && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#FFFFFF]">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Teacher Managed
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[#A1A1AA]">{selectedCommunity.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNewPost(true)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Post
                </button>
              </div>

              {/* Post Filter Bar */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'discussion', label: 'Discussions' },
                    { id: 'question', label: 'Q&A' },
                    { id: 'shared_note', label: 'Shared Notes' },
                    { id: 'shared_flashcards', label: 'Flashcards' },
                    { id: 'resource', label: 'Resources' },
                    { id: 'study_event', label: 'Events' },
                    { id: 'announcement', label: 'Announcements' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPostFilter(f.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      postFilter === f.id
                        ? 'bg-[#FFFFFF] text-[#000000]'
                        : 'border border-white/10 bg-[#181818] text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {/* Posts List */}
              {visiblePosts.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-[#181818] p-8 text-center text-xs text-[#A1A1AA]">
                  No posts in this category yet. Share a study note, flashcard deck, or ask a question!
                </div>
              ) : (
                <div className="space-y-3">
                  {visiblePosts.map((post) => {
                    const isExpanded = expandedPostId === post.postId;
                    const comments = commentsByPost[post.postId] || [];
                    return (
                      <article
                        key={post.postId}
                        className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#A1A1AA]">
                              <span className="uppercase text-[#FFFFFF]">
                                {post.postType.replace('_', ' ')}
                              </span>
                              <span>·</span>
                              <span>{post.authorName}</span>
                              {post.authorRole !== 'student' && (
                                <span className="text-[#D0D0D0]">({post.authorRole})</span>
                              )}
                              <span>·</span>
                              <span>{new Date(post.createdAtMs).toLocaleDateString()}</span>
                            </div>
                            <h4 className="mt-1 text-base font-semibold text-white">{post.title}</h4>
                          </div>

                          <button
                            type="button"
                            title="Report post"
                            onClick={() =>
                              submitSafetyReport({
                                reporterId: currentUserId,
                                targetType: 'post',
                                targetId: post.postId,
                                targetUserId: post.authorId,
                                reason: 'Community moderation review',
                                details: post.title,
                              }).then(() =>
                                setNotice({ kind: 'ok', text: 'Post flagged for teacher/admin review.' }),
                              )
                            }
                            className="rounded-lg p-1.5 text-[#A1A1AA] hover:bg-white/5 hover:text-[#FFFFFF]"
                          >
                            <Flag className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {post.body && (
                          <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#D0D0D0]">
                            {post.body}
                          </p>
                        )}

                        {post.eventDateIso && (
                          <div className="inline-flex items-center gap-2 rounded-xl border border-[#292929] bg-[#181818] px-3 py-1.5 text-xs text-[#FFFFFF]">
                            <Calendar className="h-3.5 w-3.5" />
                            Study Event: {post.eventDateIso}
                          </div>
                        )}

                        {post.sharedPayloadJson && (
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#111111] p-3.5">
                            <div className="flex items-center gap-2.5 text-xs text-[#FFFFFF]">
                              {post.postType === 'shared_flashcards' ? (
                                <Layers className="h-4 w-4 text-[#FFFFFF]" />
                              ) : (
                                <FileText className="h-4 w-4 text-[#FFFFFF]" />
                              )}
                              <span>
                                Attached{' '}
                                {post.postType === 'shared_flashcards' ? 'SCARVEX Flashcard Deck' : 'SCARVEX Study Note'}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleImportSharedPayload(post)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
                            >
                              <Sparkles className="h-3.5 w-3.5" />
                              Import to My Workspace
                            </button>
                          </div>
                        )}

                        {/* Actions Bar */}
                        <div className="flex items-center gap-4 border-t border-white/10 pt-3 text-xs text-[#A1A1AA]">
                          <button
                            type="button"
                            onClick={() => upvoteCommunityPost(post.postId)}
                            className="inline-flex items-center gap-1 hover:text-white"
                          >
                            <ArrowUp className="h-3.5 w-3.5 text-[#FFFFFF]" />
                            <span className="font-mono tabular-nums">{post.upvotes}</span> Upvotes
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleComments(post.postId)}
                            className="inline-flex items-center gap-1 hover:text-white"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            <span className="font-mono tabular-nums">{post.commentCount}</span> Comments
                          </button>
                          {post.tags.length > 0 && (
                            <span className="ml-auto hidden sm:inline font-mono text-[11px] text-[#A1A1AA]">
                              {post.tags.map((t) => `#${t}`).join(' ')}
                            </span>
                          )}
                        </div>

                        {/* Comments Drawer */}
                        {isExpanded && (
                          <div className="space-y-3 border-t border-white/10 pt-3">
                            {comments.map((cmt) => (
                              <div
                                key={cmt.commentId}
                                className="rounded-xl border border-white/10 bg-[#111111] p-3 text-xs"
                              >
                                <div className="flex items-center justify-between text-[11px] text-[#A1A1AA]">
                                  <span className="font-medium text-[#FFFFFF]">{cmt.authorName}</span>
                                  <span className="font-mono">
                                    {new Date(cmt.createdAtMs).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                </div>
                                <p className="mt-1 text-[#D0D0D0]">{cmt.body}</p>
                              </div>
                            ))}
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={commentDraft}
                                onChange={(e) => setCommentDraft(e.target.value)}
                                placeholder="Write a helpful reply..."
                                className="flex-1 rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => handleAddComment(post)}
                                className="rounded-xl bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#000000]"
                              >
                                <Send className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Create Community Modal */}
      {showCreateCommunity && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleCreateCommunity}
            className="w-full max-w-md rounded-2xl border border-white/10 bg-[#181818] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">Create Community</h3>
              <button type="button" onClick={() => setShowCreateCommunity(false)} className="text-[#A1A1AA] hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={comName}
              onChange={(e) => setComName(e.target.value)}
              placeholder="Community name (e.g. AP Physics Hub)"
              className="w-full rounded-xl border border-white/10 bg-[#111111] px-3.5 py-2.5 text-xs text-white"
            />
            <input
              type="text"
              value={comSubject}
              onChange={(e) => setComSubject(e.target.value)}
              placeholder="Subject"
              className="w-full rounded-xl border border-white/10 bg-[#111111] px-3.5 py-2.5 text-xs text-white"
            />
            <select
              value={comType}
              onChange={(e) => setComType(e.target.value as CommunityRecord['type'])}
              className="w-full rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white"
            >
              <option value="subject">Subject Community</option>
              <option value="classroom">Classroom Community</option>
              <option value="teacher_managed">Teacher-Managed Community</option>
            </select>
            <textarea
              rows={3}
              value={comDesc}
              onChange={(e) => setComDesc(e.target.value)}
              placeholder="Describe topics and community guidelines..."
              className="w-full rounded-xl border border-white/10 bg-[#111111] px-3.5 py-2.5 text-xs text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateCommunity(false)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs text-[#D0D0D0]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
              >
                Create Community
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Community Post Modal */}
      {showNewPost && selectedCommunity && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleCreatePost}
            className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#181818] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">
                Post in {selectedCommunity.name}
              </h3>
              <button type="button" onClick={() => setShowNewPost(false)} className="text-[#A1A1AA] hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { id: 'discussion', label: 'Discussion', icon: MessageSquare },
                  { id: 'question', label: 'Q&A', icon: HelpCircle },
                  { id: 'shared_note', label: 'Share Note', icon: BookOpen },
                  { id: 'shared_flashcards', label: 'Flashcards', icon: Layers },
                  { id: 'resource', label: 'Resource', icon: FolderOpen },
                  { id: 'study_event', label: 'Study Event', icon: Calendar },
                  { id: 'announcement', label: 'Announce', icon: Megaphone },
                ] as const
              ).map((pt) => (
                <button
                  key={pt.id}
                  type="button"
                  onClick={() => setPostType(pt.id)}
                  className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-medium ${
                    postType === pt.id
                      ? 'border-[#FFFFFF] bg-[#222222] text-white'
                      : 'border-white/10 bg-[#111111] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  <pt.icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{pt.label}</span>
                </button>
              ))}
            </div>

            <input
              type="text"
              required
              value={postTitle}
              onChange={(e) => setPostTitle(e.target.value)}
              placeholder="Post title..."
              className="w-full rounded-xl border border-white/10 bg-[#111111] px-3.5 py-2.5 text-xs text-white"
            />

            {postType === 'shared_note' && (
              <select
                value={selectedShareNoteId}
                onChange={(e) => setSelectedShareNoteId(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
              >
                <option value="">Select one of your SCARVEX Study Notes to attach...</option>
                {notes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title} ({n.subject})
                  </option>
                ))}
              </select>
            )}

            {postType === 'shared_flashcards' && (
              <select
                value={selectedShareDeckId}
                onChange={(e) => setSelectedShareDeckId(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
              >
                <option value="">Select one of your SCARVEX Flashcard Decks...</option>
                {decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title} ({d.cardCount} cards)
                  </option>
                ))}
              </select>
            )}

            {postType === 'study_event' && (
              <input
                type="datetime-local"
                value={postEventDate}
                onChange={(e) => setPostEventDate(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white"
              />
            )}

            <textarea
              rows={4}
              value={postBody}
              onChange={(e) => setPostBody(e.target.value)}
              placeholder="Write your discussion, question, or study tips..."
              className="w-full rounded-xl border border-white/10 bg-[#111111] px-3.5 py-2.5 text-xs text-white"
            />

            <input
              type="text"
              value={postTags}
              onChange={(e) => setPostTags(e.target.value)}
              placeholder="Tags separated by commas (e.g. exam-prep, physics)"
              className="w-full rounded-xl border border-white/10 bg-[#111111] px-3.5 py-2 text-xs text-white"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewPost(false)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs text-[#D0D0D0]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
              >
                Publish Post
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
