import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUp,
  BookMarked,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileEdit,
  Library,
  MessageSquare,
  NotebookPen,
  Plus,
  Radio,
  Save,
  Search,
  Send,
  Trash2,
  Users,
  Vote,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import {
  createClassResource,
  createForumThread,
  createGroupAssignment,
  createSharedNote,
  deleteClassResource,
  deleteSharedNote,
  sanitizeExternalHttpUrl,
  subscribeClassResources,
  subscribeForumThreads,
  subscribeGroupAssignments,
  subscribeSharedNotes,
  updateForumThreadInteraction,
  updateGroupAssignmentSubmissions,
  updateSharedNoteContent,
} from '../../lib/v21Store';
import { MonoMarkdown as MarkdownRenderer } from './MonoMarkdown';
import type {
  ForumReplyEntry,
  GroupSubmissionEntry,
  V21ClassResourceRecord,
  V21ForumThreadRecord,
  V21GroupAssignmentRecord,
  V21SharedNoteRecord,
} from '../../types/v21';

interface ClassroomCollabHubViewProps {
  onOpenConnectSection?: (section: 'live_rooms' | 'groups' | 'discussions' | 'discovery') => void;
}

type CollabTab = 'shared_notes' | 'assignments' | 'forums' | 'resources';

const PAGE_SIZE = 8;

const RESOURCE_TYPES: Array<{ value: V21ClassResourceRecord['resourceType']; label: string }> = [
  { value: 'notes', label: 'Lecture Notes' },
  { value: 'formula_sheet', label: 'Formula Sheet' },
  { value: 'syllabus', label: 'Syllabus' },
  { value: 'slides', label: 'Slides' },
  { value: 'practice_set', label: 'Practice Set' },
  { value: 'link', label: 'Reference Link' },
];

export const ClassroomCollabHubView: React.FC<ClassroomCollabHubViewProps> = ({
  onOpenConnectSection,
}) => {
  const { activeUid, isGuest, accountRole, profile, saveNote, awardXp } = useStudy();

  const uid = activeUid || 'guest';
  const isTeacherOrAdmin = accountRole === 'teacher';
  const displayName = profile?.displayName || (isTeacherOrAdmin ? 'Teacher' : 'Scholar');

  const [activeTab, setActiveTab] = useState<CollabTab>('shared_notes');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const notify = (msg: string) => {
    setErrorMsg(null);
    setStatusMsg(msg);
  };
  const fail = (msg: string) => {
    setStatusMsg(null);
    setErrorMsg(msg);
  };

  // =========================================================================
  // REAL-TIME FIRESTORE SUBSCRIPTIONS (bounded limit 40 + clean unmount)
  // =========================================================================
  const [sharedNotes, setSharedNotes] = useState<V21SharedNoteRecord[]>([]);
  const [assignments, setAssignments] = useState<V21GroupAssignmentRecord[]>([]);
  const [threads, setThreads] = useState<V21ForumThreadRecord[]>([]);
  const [resources, setResources] = useState<V21ClassResourceRecord[]>([]);

  useEffect(() => {
    const unsubNotes = subscribeSharedNotes(
      isGuest,
      (list) => setSharedNotes(list),
      (err) => fail(err.message),
    );
    const unsubAssign = subscribeGroupAssignments(
      isGuest,
      (list) => setAssignments(list),
      (err) => fail(err.message),
    );
    const unsubForums = subscribeForumThreads(
      isGuest,
      (list) => setThreads(list),
      (err) => fail(err.message),
    );
    const unsubRes = subscribeClassResources(
      isGuest,
      (list) => setResources(list),
      (err) => fail(err.message),
    );
    return () => {
      unsubNotes();
      unsubAssign();
      unsubForums();
      unsubRes();
    };
  }, [isGuest]);

  // =========================================================================
  // 1. REAL-TIME SHARED NOTES (Item 16)
  // =========================================================================
  const [selectedNoteId, setSelectedNoteId] = useState<string>('');
  const [editorDraft, setEditorDraft] = useState<string>('');
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteSubject, setNewNoteSubject] = useState('General');
  const [newNoteRoomTag, setNewNoteRoomTag] = useState('Study-Room-A');
  const [creatingNote, setCreatingNote] = useState(false);
  const [savingShared, setSavingShared] = useState(false);

  const selectedSharedNote = useMemo(
    () => sharedNotes.find((n) => n.id === selectedNoteId) || sharedNotes[0] || null,
    [sharedNotes, selectedNoteId],
  );

  useEffect(() => {
    if (selectedSharedNote) {
      setSelectedNoteId(selectedSharedNote.id);
      setEditorDraft(selectedSharedNote.content);
    }
  }, [selectedSharedNote?.id]);

  const handleCreateSharedNote = async () => {
    if (!newNoteTitle.trim()) {
      fail('Enter a title for the shared note.');
      return;
    }
    setCreatingNote(true);
    try {
      const created = await createSharedNote({
        uid,
        userName: displayName,
        isGuest,
        title: newNoteTitle.trim(),
        subject: newNoteSubject.trim() || 'General',
        roomTag: newNoteRoomTag.trim() || 'Class-Room',
        content: `# ${newNoteTitle.trim()}\n\nCollaborative notes started by ${displayName}.\n\n- Key takeaways:\n- Questions to review:\n`,
      });
      if (isGuest) setSharedNotes((prev) => [created, ...prev]);
      setSelectedNoteId(created.id);
      setEditorDraft(created.content);
      setNewNoteTitle('');
      await awardXp(15, { reason: 'Created real-time shared study note' });
      notify(`Created shared note "${created.title}".`);
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Unable to create shared note.');
    } finally {
      setCreatingNote(false);
    }
  };

  const handleSaveSharedContent = async () => {
    if (!selectedSharedNote) return;
    setSavingShared(true);
    try {
      await updateSharedNoteContent({
        noteId: selectedSharedNote.id,
        content: editorDraft,
        editorName: displayName,
        isGuest,
      });
      if (isGuest) {
        setSharedNotes((prev) =>
          prev.map((n) =>
            n.id === selectedSharedNote.id
              ? { ...n, content: editorDraft, lastEditedByName: displayName, updatedAtMs: Date.now() }
              : n,
          ),
        );
      }
      notify('Published collaborative note update to all classmates.');
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Unable to update shared note.');
    } finally {
      setSavingShared(false);
    }
  };

  const handleDeleteShared = async (noteId: string) => {
    try {
      await deleteSharedNote(noteId, isGuest);
      if (isGuest) setSharedNotes((prev) => prev.filter((n) => n.id !== noteId));
      notify('Deleted shared note.');
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Unable to delete shared note.');
    }
  };

  // =========================================================================
  // 2. GROUP ASSIGNMENTS (Item 17 — Teacher RBAC Publish/Grade + Student Submit)
  // =========================================================================
  const [asTitle, setAsTitle] = useState('');
  const [asSubject, setAsSubject] = useState('Physics');
  const [asDesc, setAsDesc] = useState('');
  const [asDue, setAsDue] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [asMaxPts, setAsMaxPts] = useState(100);
  const [asCreating, setAsCreating] = useState(false);

  const [submitOpenId, setSubmitOpenId] = useState<string | null>(null);
  const [teamName, setTeamName] = useState('');
  const [teamMembers, setTeamMembers] = useState('');
  const [teamSummary, setTeamSummary] = useState('');
  const [teamUrl, setTeamUrl] = useState('');
  const [gradeDrafts, setGradeDrafts] = useState<Record<string, { score: string; feedback: string }>>({});

  const handleCreateAssignment = async () => {
    if (!isTeacherOrAdmin) {
      fail('Only teacher accounts can publish group assignments.');
      return;
    }
    if (!asTitle.trim() || !asDesc.trim()) {
      fail('Enter a title and brief instructions for the group assignment.');
      return;
    }
    setAsCreating(true);
    try {
      const created = await createGroupAssignment({
        teacherUid: uid,
        teacherName: displayName,
        isGuest,
        title: asTitle.trim(),
        subject: asSubject.trim() || 'General',
        description: asDesc.trim(),
        dueDateIso: asDue,
        maxPoints: asMaxPts,
      });
      if (isGuest) setAssignments((prev) => [created, ...prev]);
      setAsTitle('');
      setAsDesc('');
      notify(`Published group assignment "${created.title}".`);
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Unable to publish assignment.');
    } finally {
      setAsCreating(false);
    }
  };

  const handleSubmitTeamDeliverable = async (assignment: V21GroupAssignmentRecord) => {
    if (!teamName.trim() || !teamSummary.trim()) {
      fail('Enter your team name and deliverable summary.');
      return;
    }
    const cleanUrl = teamUrl.trim() ? sanitizeExternalHttpUrl(teamUrl) : '';
    if (teamUrl.trim() && !cleanUrl) {
      fail('Deliverable link must be a valid http:// or https:// URL.');
      return;
    }
    const entry: GroupSubmissionEntry = {
      id: `sub_${Date.now().toString(36)}`,
      teamName: teamName.trim().slice(0, 80),
      submittedByUid: uid,
      submittedByName: displayName,
      members: teamMembers
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean)
        .slice(0, 8),
      summary: teamSummary.trim().slice(0, 1200),
      deliverableUrl: cleanUrl,
      submittedAtIso: new Date().toISOString(),
    };
    const nextSubs = [entry, ...assignment.submissions];
    try {
      await updateGroupAssignmentSubmissions({
        assignmentId: assignment.id,
        submissions: nextSubs,
        isGuest,
      });
      if (isGuest) {
        setAssignments((prev) =>
          prev.map((a) => (a.id === assignment.id ? { ...a, submissions: nextSubs } : a)),
        );
      }
      setTeamName('');
      setTeamMembers('');
      setTeamSummary('');
      setTeamUrl('');
      setSubmitOpenId(null);
      await awardXp(30, { reason: 'Submitted group assignment deliverable' });
      notify(`Submitted deliverable for "${assignment.title}".`);
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Submission failed.');
    }
  };

  const handleGradeSubmission = async (
    assignment: V21GroupAssignmentRecord,
    submissionId: string,
  ) => {
    if (!isTeacherOrAdmin) return;
    const draft = gradeDrafts[submissionId];
    if (!draft) return;
    const numericScore = Math.min(assignment.maxPoints, Math.max(0, Number(draft.score) || 0));
    const nextSubs = assignment.submissions.map((s) =>
      s.id === submissionId
        ? { ...s, teacherScore: numericScore, teacherFeedback: draft.feedback.trim().slice(0, 500) }
        : s,
    );
    try {
      await updateGroupAssignmentSubmissions({
        assignmentId: assignment.id,
        submissions: nextSubs,
        isGuest,
      });
      if (isGuest) {
        setAssignments((prev) =>
          prev.map((a) => (a.id === assignment.id ? { ...a, submissions: nextSubs } : a)),
        );
      }
      notify('Saved team grade and feedback.');
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Unable to save grade.');
    }
  };

  // =========================================================================
  // 3. STUDENT DISCUSSION FORUMS (Item 20 — Upvotes, Search, Pagination, Teacher Verify)
  // =========================================================================
  const [forumSearch, setForumSearch] = useState('');
  const [forumSubjectFilter, setForumSubjectFilter] = useState('All');
  const [forumPage, setForumPage] = useState(1);
  const [newThreadTitle, setNewThreadTitle] = useState('');
  const [newThreadSubject, setNewThreadSubject] = useState('Mathematics');
  const [newThreadBody, setNewThreadBody] = useState('');
  const [newThreadTags, setNewThreadTags] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const forumSubjects = useMemo(() => {
    const s = new Set<string>(['All']);
    threads.forEach((t) => {
      if (t.subject) s.add(t.subject);
    });
    return Array.from(s);
  }, [threads]);

  const filteredThreads = useMemo(() => {
    const q = forumSearch.trim().toLowerCase();
    return threads.filter((t) => {
      if (forumSubjectFilter !== 'All' && t.subject !== forumSubjectFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.body.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.tags.some((tg) => tg.toLowerCase().includes(q))
      );
    });
  }, [threads, forumSearch, forumSubjectFilter]);

  const forumTotalPages = Math.max(1, Math.ceil(filteredThreads.length / PAGE_SIZE));
  const pagedThreads = filteredThreads.slice((forumPage - 1) * PAGE_SIZE, forumPage * PAGE_SIZE);

  const handleCreateThread = async () => {
    if (!newThreadTitle.trim() || !newThreadBody.trim()) {
      fail('Enter both a question title and details to post to the discussion forum.');
      return;
    }
    try {
      const created = await createForumThread({
        uid,
        authorName: displayName,
        authorRole: isTeacherOrAdmin ? 'teacher' : 'student',
        isGuest,
        title: newThreadTitle.trim(),
        subject: newThreadSubject.trim() || 'General',
        body: newThreadBody.trim(),
        tags: newThreadTags.split(',').map((t) => t.trim()).filter(Boolean),
      });
      if (isGuest) setThreads((prev) => [created, ...prev]);
      setNewThreadTitle('');
      setNewThreadBody('');
      setNewThreadTags('');
      await awardXp(15, { reason: 'Started discussion forum thread' });
      notify('Published discussion thread.');
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Unable to post thread.');
    }
  };

  const handleToggleUpvote = async (thread: V21ForumThreadRecord) => {
    const hasVoted = thread.upvoterIds.includes(uid);
    const nextUpvoters = hasVoted
      ? thread.upvoterIds.filter((id) => id !== uid)
      : [...thread.upvoterIds, uid];
    try {
      await updateForumThreadInteraction({
        threadId: thread.id,
        replies: thread.replies,
        upvoterIds: nextUpvoters,
        includeTeacherVerify: false,
        isGuest,
      });
      if (isGuest) {
        setThreads((prev) =>
          prev.map((t) => (t.id === thread.id ? { ...t, upvoterIds: nextUpvoters } : t)),
        );
      }
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Unable to update upvote.');
    }
  };

  const handlePostReply = async (thread: V21ForumThreadRecord) => {
    const body = (replyDrafts[thread.id] || '').trim();
    if (!body) return;
    const newReply: ForumReplyEntry = {
      id: `rep_${Date.now().toString(36)}`,
      authorId: uid,
      authorName: displayName,
      authorRole: isTeacherOrAdmin ? 'teacher' : 'student',
      body: body.slice(0, 2000),
      createdAtIso: new Date().toISOString(),
    };
    const nextReplies = [...thread.replies, newReply];
    try {
      await updateForumThreadInteraction({
        threadId: thread.id,
        replies: nextReplies,
        upvoterIds: thread.upvoterIds,
        includeTeacherVerify: false,
        isGuest,
      });
      if (isGuest) {
        setThreads((prev) =>
          prev.map((t) => (t.id === thread.id ? { ...t, replies: nextReplies } : t)),
        );
      }
      setReplyDrafts((prev) => ({ ...prev, [thread.id]: '' }));
      await awardXp(10, { reason: 'Contributed to peer discussion forum' });
      notify('Posted reply.');
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Unable to post reply.');
    }
  };

  const handleTeacherVerifyReply = async (thread: V21ForumThreadRecord, replyId: string) => {
    if (!isTeacherOrAdmin) return;
    const isSame = thread.verifiedByTeacher && thread.verifiedReplyId === replyId;
    try {
      await updateForumThreadInteraction({
        threadId: thread.id,
        replies: thread.replies,
        upvoterIds: thread.upvoterIds,
        verifiedByTeacher: !isSame,
        verifiedReplyId: isSame ? '' : replyId,
        includeTeacherVerify: true,
        isGuest,
      });
      if (isGuest) {
        setThreads((prev) =>
          prev.map((t) =>
            t.id === thread.id
              ? { ...t, verifiedByTeacher: !isSame, verifiedReplyId: isSame ? '' : replyId }
              : t,
          ),
        );
      }
      notify(isSame ? 'Removed teacher verification.' : 'Marked reply as Teacher-Verified Answer.');
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Unable to update verification.');
    }
  };

  // =========================================================================
  // 4. CLASS RESOURCE LIBRARY (Item 21)
  // =========================================================================
  const [resSearch, setResSearch] = useState('');
  const [resTypeFilter, setResTypeFilter] = useState<'all' | V21ClassResourceRecord['resourceType']>('all');
  const [resPage, setResPage] = useState(1);
  const [resTitle, setResTitle] = useState('');
  const [resSubject, setResSubject] = useState('Physics');
  const [resType, setResType] = useState<V21ClassResourceRecord['resourceType']>('formula_sheet');
  const [resDesc, setResDesc] = useState('');
  const [resContent, setResContent] = useState('');
  const [resUrl, setResUrl] = useState('');
  const [expandedResId, setExpandedResId] = useState<string | null>(null);

  const filteredResources = useMemo(() => {
    const q = resSearch.trim().toLowerCase();
    return resources.filter((r) => {
      if (resTypeFilter !== 'all' && r.resourceType !== resTypeFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.subject.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q)
      );
    });
  }, [resources, resSearch, resTypeFilter]);

  const resTotalPages = Math.max(1, Math.ceil(filteredResources.length / PAGE_SIZE));
  const pagedResources = filteredResources.slice((resPage - 1) * PAGE_SIZE, resPage * PAGE_SIZE);

  const handleAddResource = async () => {
    if (!resTitle.trim()) {
      fail('Enter a resource title.');
      return;
    }
    const cleanUrl = resUrl.trim() ? sanitizeExternalHttpUrl(resUrl) : '';
    if (resUrl.trim() && !cleanUrl) {
      fail('External link must be a valid http:// or https:// URL.');
      return;
    }
    try {
      const created = await createClassResource({
        uid,
        uploaderName: displayName,
        uploaderRole: isTeacherOrAdmin ? 'teacher' : 'student',
        isGuest,
        title: resTitle.trim(),
        subject: resSubject.trim() || 'General',
        resourceType: resType,
        description: resDesc.trim(),
        contentMarkdown: resContent.trim(),
        externalUrl: cleanUrl,
        tags: [resType, resSubject.trim()].filter(Boolean),
      });
      if (isGuest) setResources((prev) => [created, ...prev]);
      setResTitle('');
      setResDesc('');
      setResContent('');
      setResUrl('');
      await awardXp(15, { reason: 'Added resource to Class Resource Library' });
      notify(`Added "${created.title}" to Class Resource Library.`);
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Unable to save resource.');
    }
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Header + Quick Bar to Existing Live Rooms, Polls, Whiteboard, Peer Groups */}
      <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#A1A1AA]">
              SCARVEX · Classroom & Collaboration Hub
            </p>
            <h2 className="mt-1 text-xl font-bold text-[#FFFFFF]">
              Real-Time Shared Notes, Group Assignments, Forums & Resource Library
            </h2>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Signed in as <span className="text-[#FFFFFF]">{displayName}</span> · Role:{' '}
              <span className="uppercase text-[#FFFFFF]">{accountRole}</span>
              {isGuest ? ' · Local Preview Mode' : ' · Live Cloud Sync'}
            </p>
          </div>
          {onOpenConnectSection && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onOpenConnectSection('live_rooms')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-[#111111] px-3 py-1.5 text-xs text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
              >
                <Radio className="h-3.5 w-3.5" />
                Live Study Rooms & Whiteboard
              </button>
              <button
                type="button"
                onClick={() => onOpenConnectSection('groups')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-[#111111] px-3 py-1.5 text-xs text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
              >
                <Users className="h-3.5 w-3.5" />
                Peer Learning Groups
              </button>
              <button
                type="button"
                onClick={() => onOpenConnectSection('live_rooms')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-[#111111] px-3 py-1.5 text-xs text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
              >
                <Vote className="h-3.5 w-3.5" />
                Teacher Live Polls
              </button>
            </div>
          )}
        </div>

        {/* Sub-tab bar */}
        <div className="flex flex-wrap gap-2 border-t border-[#292929] pt-4">
          {[
            { id: 'shared_notes' as CollabTab, label: `Shared Notes (${sharedNotes.length})`, icon: FileEdit },
            { id: 'assignments' as CollabTab, label: `Group Assignments (${assignments.length})`, icon: ClipboardList },
            { id: 'forums' as CollabTab, label: `Discussion Forums (${threads.length})`, icon: MessageSquare },
            { id: 'resources' as CollabTab, label: `Class Resource Library (${resources.length})`, icon: Library },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setErrorMsg(null);
                }}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                  active
                    ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                    : 'border-[#292929] bg-[#111111] text-[#D0D0D0] hover:border-[#52525B] hover:text-[#FFFFFF]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {statusMsg && (
        <div className="flex items-center justify-between rounded-lg border border-[#FFFFFF] bg-[#181818] px-4 py-2.5 text-xs text-[#FFFFFF]">
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="text-[#A1A1AA] hover:text-[#FFFFFF]">
            Dismiss
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center justify-between rounded-lg border border-[#808080] bg-[#222222] px-4 py-2.5 text-xs text-[#FFFFFF]">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-[#D0D0D0] hover:text-[#FFFFFF]">
            Dismiss
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 1: REAL-TIME SHARED NOTES                                     */}
      {/* ================================================================= */}
      {activeTab === 'shared_notes' && (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-4">
            <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                New Collaborative Note
              </div>
              <input
                type="text"
                value={newNoteTitle}
                onChange={(e) => setNewNoteTitle(e.target.value)}
                placeholder="Note title (e.g., Lab 4 Optics Summary)"
                className="w-full rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newNoteSubject}
                  onChange={(e) => setNewNoteSubject(e.target.value)}
                  placeholder="Subject"
                  className="rounded-lg border border-[#292929] bg-[#111111] px-2.5 py-1.5 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                />
                <input
                  type="text"
                  value={newNoteRoomTag}
                  onChange={(e) => setNewNoteRoomTag(e.target.value)}
                  placeholder="Room tag"
                  className="rounded-lg border border-[#292929] bg-[#111111] px-2.5 py-1.5 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={handleCreateSharedNote}
                disabled={creatingNote}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Shared Note
              </button>
            </div>

            <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Active Class Notes
              </div>
              {sharedNotes.length === 0 ? (
                <p className="py-4 text-center text-xs text-[#A1A1AA]">
                  No shared notes yet. Create one above to collaborate in real time.
                </p>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {sharedNotes.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        setSelectedNoteId(n.id);
                        setEditorDraft(n.content);
                      }}
                      className={`w-full rounded-lg border p-3 text-left transition ${
                        selectedSharedNote?.id === n.id
                          ? 'border-[#FFFFFF] bg-[#222222]'
                          : 'border-[#292929] bg-[#111111] hover:border-[#52525B]'
                      }`}
                    >
                      <div className="truncate text-xs font-semibold text-[#FFFFFF]">{n.title}</div>
                      <div className="mt-1 text-[11px] text-[#A1A1AA]">
                        {n.subject} · {n.roomTag || 'Class'} · Edited by {n.lastEditedByName}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-2 rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            {selectedSharedNote ? (
              <>
                <div className="flex flex-col gap-3 border-b border-[#292929] pb-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-base font-bold text-[#FFFFFF]">{selectedSharedNote.title}</h3>
                    <p className="text-xs text-[#A1A1AA]">
                      Owner: {selectedSharedNote.ownerName} · Last edited by {selectedSharedNote.lastEditedByName}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleSaveSharedContent}
                      disabled={savingShared}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {savingShared ? 'Publishing…' : 'Publish Update'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await saveNote({
                          title: selectedSharedNote.title,
                          subject: selectedSharedNote.subject,
                          folder: 'Classroom Collab',
                          tags: ['shared-note', 'v2.1'],
                          content: editorDraft,
                        });
                        notify('Copied shared note into your personal Study Notes.');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-[#111111] px-3 py-1.5 text-xs text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                    >
                      <NotebookPen className="h-3.5 w-3.5" />
                      Copy to Personal Notes
                    </button>
                    {(selectedSharedNote.ownerId === activeUid || isTeacherOrAdmin) && (
                      <button
                        type="button"
                        onClick={() => handleDeleteShared(selectedSharedNote.id)}
                        className="rounded-lg border border-[#292929] bg-[#111111] p-1.5 text-[#A1A1AA] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                        title="Delete shared note"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <textarea
                  rows={14}
                  value={editorDraft}
                  onChange={(e) => setEditorDraft(e.target.value)}
                  className="w-full rounded-lg border border-[#292929] bg-[#111111] p-3.5 font-mono text-xs leading-relaxed text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                />
                <p className="text-[11px] text-[#A1A1AA]">
                  Click “Publish Update” when ready to sync your edits to all classmates viewing this room note.
                </p>
              </>
            ) : (
              <div className="flex h-64 items-center justify-center text-xs text-[#A1A1AA]">
                Select or create a shared note on the left to begin collaborating.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: GROUP ASSIGNMENTS                                          */}
      {/* ================================================================= */}
      {activeTab === 'assignments' && (
        <div className="space-y-5">
          {isTeacherOrAdmin ? (
            <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Teacher Portal · Publish New Group Assignment
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <input
                  type="text"
                  value={asTitle}
                  onChange={(e) => setAsTitle(e.target.value)}
                  placeholder="Assignment title..."
                  className="sm:col-span-2 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                />
                <input
                  type="text"
                  value={asSubject}
                  onChange={(e) => setAsSubject(e.target.value)}
                  placeholder="Subject"
                  className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={asDue}
                    onChange={(e) => setAsDue(e.target.value)}
                    className="rounded-lg border border-[#292929] bg-[#111111] px-2 py-2 text-xs text-[#FFFFFF]"
                  />
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={asMaxPts}
                    onChange={(e) => setAsMaxPts(Number(e.target.value) || 100)}
                    placeholder="Pts"
                    className="rounded-lg border border-[#292929] bg-[#111111] px-2 py-2 text-xs text-[#FFFFFF]"
                  />
                </div>
              </div>
              <textarea
                rows={3}
                value={asDesc}
                onChange={(e) => setAsDesc(e.target.value)}
                placeholder="Instructions, team size, rubric criteria..."
                className="w-full rounded-lg border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleCreateAssignment}
                  disabled={asCreating}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Publish Assignment
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-[#292929] bg-[#181818] px-4 py-3 text-xs text-[#A1A1AA]">
              Group assignments are published by teachers. Select an open assignment below to submit your team deliverable.
            </div>
          )}

          {assignments.length === 0 ? (
            <div className="rounded-xl border border-[#292929] bg-[#181818] p-8 text-center text-xs text-[#A1A1AA]">
              No group assignments published yet.
            </div>
          ) : (
            <div className="space-y-4">
              {assignments.map((a) => (
                <div key={a.id} className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="text-xs text-[#A1A1AA]">
                        {a.subject} · Due <span className="font-mono text-[#FFFFFF]">{a.dueDateIso}</span> · Max{' '}
                        {a.maxPoints} pts · By {a.teacherName}
                      </div>
                      <h3 className="mt-1 text-base font-bold text-[#FFFFFF]">{a.title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#D0D0D0]">{a.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSubmitOpenId(submitOpenId === a.id ? null : a.id)}
                      className="shrink-0 rounded-lg border border-[#FFFFFF] bg-[#000000] px-3 py-2 text-xs font-medium text-[#FFFFFF] hover:bg-[#222222]"
                    >
                      {submitOpenId === a.id ? 'Close Form' : 'Submit Team Work'}
                    </button>
                  </div>

                  {submitOpenId === a.id && (
                    <div className="rounded-lg border border-[#292929] bg-[#111111] p-4 space-y-2.5">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          value={teamName}
                          onChange={(e) => setTeamName(e.target.value)}
                          placeholder="Team name (e.g., Quantum Squad)"
                          className="rounded-lg border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
                        />
                        <input
                          type="text"
                          value={teamMembers}
                          onChange={(e) => setTeamMembers(e.target.value)}
                          placeholder="Team members (comma-separated)"
                          className="rounded-lg border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
                        />
                      </div>
                      <textarea
                        rows={3}
                        value={teamSummary}
                        onChange={(e) => setTeamSummary(e.target.value)}
                        placeholder="Summarize your group findings and solution..."
                        className="w-full rounded-lg border border-[#292929] bg-[#181818] p-2.5 text-xs text-[#FFFFFF]"
                      />
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="url"
                          value={teamUrl}
                          onChange={(e) => setTeamUrl(e.target.value)}
                          placeholder="Optional deliverable link (https://...)"
                          className="min-w-0 flex-1 rounded-lg border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
                        />
                        <button
                          type="button"
                          onClick={() => handleSubmitTeamDeliverable(a)}
                          className="rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
                        >
                          Submit Deliverable
                        </button>
                      </div>
                    </div>
                  )}

                  {a.submissions.length > 0 && (
                    <div className="space-y-2 border-t border-[#292929] pt-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                        Team Submissions ({a.submissions.length})
                      </div>
                      {a.submissions.map((sub) => {
                        const safeLink = sanitizeExternalHttpUrl(sub.deliverableUrl || '');
                        const draft = gradeDrafts[sub.id] || {
                          score: sub.teacherScore !== undefined ? String(sub.teacherScore) : '',
                          feedback: sub.teacherFeedback || '',
                        };
                        return (
                          <div key={sub.id} className="rounded-lg border border-[#292929] bg-[#111111] p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-xs font-semibold text-[#FFFFFF]">
                                {sub.teamName} · <span className="font-normal text-[#A1A1AA]">Submitted by {sub.submittedByName}</span>
                              </div>
                              {sub.teacherScore !== undefined && (
                                <span className="font-mono text-xs font-bold text-[#FFFFFF]">
                                  Score: {sub.teacherScore}/{a.maxPoints}
                                </span>
                              )}
                            </div>
                            {sub.members.length > 0 && (
                              <div className="text-[11px] text-[#A1A1AA]">Members: {sub.members.join(', ')}</div>
                            )}
                            <p className="text-xs text-[#D0D0D0]">{sub.summary}</p>
                            {safeLink && (
                              <a
                                href={safeLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-[#FFFFFF] underline"
                              >
                                View Deliverable <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                            {sub.teacherFeedback && (
                              <div className="border-t border-[#292929] pt-2 text-xs text-[#D0D0D0]">
                                <strong className="text-[#FFFFFF]">Teacher Feedback:</strong> {sub.teacherFeedback}
                              </div>
                            )}
                            {isTeacherOrAdmin && (
                              <div className="flex flex-wrap items-center gap-2 border-t border-[#292929] pt-2">
                                <input
                                  type="number"
                                  min={0}
                                  max={a.maxPoints}
                                  value={draft.score}
                                  onChange={(e) =>
                                    setGradeDrafts((prev) => ({
                                      ...prev,
                                      [sub.id]: { ...draft, score: e.target.value },
                                    }))
                                  }
                                  placeholder={`0-${a.maxPoints}`}
                                  className="w-20 rounded-md border border-[#292929] bg-[#181818] px-2 py-1 text-xs text-[#FFFFFF]"
                                />
                                <input
                                  type="text"
                                  value={draft.feedback}
                                  onChange={(e) =>
                                    setGradeDrafts((prev) => ({
                                      ...prev,
                                      [sub.id]: { ...draft, feedback: e.target.value },
                                    }))
                                  }
                                  placeholder="Rubric feedback..."
                                  className="min-w-0 flex-1 rounded-md border border-[#292929] bg-[#181818] px-2.5 py-1 text-xs text-[#FFFFFF]"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleGradeSubmission(a, sub.id)}
                                  className="rounded-md bg-[#FFFFFF] px-3 py-1 text-xs font-semibold text-[#000000]"
                                >
                                  Save Grade
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: STUDENT DISCUSSION FORUMS                                  */}
      {/* ================================================================= */}
      {activeTab === 'forums' && (
        <div className="space-y-5">
          {/* Post Thread */}
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
              Ask a Question or Start a Subject Thread
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                type="text"
                value={newThreadTitle}
                onChange={(e) => setNewThreadTitle(e.target.value)}
                placeholder="Thread title (e.g., Why does entropy increase in adiabatic expansion?)"
                className="sm:col-span-2 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              />
              <input
                type="text"
                value={newThreadSubject}
                onChange={(e) => setNewThreadSubject(e.target.value)}
                placeholder="Subject"
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              />
            </div>
            <textarea
              rows={3}
              value={newThreadBody}
              onChange={(e) => setNewThreadBody(e.target.value)}
              placeholder="Share context, attempted steps, or references..."
              className="w-full rounded-lg border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                type="text"
                value={newThreadTags}
                onChange={(e) => setNewThreadTags(e.target.value)}
                placeholder="Tags (comma-separated, e.g., thermodynamics, exam-prep)"
                className="min-w-[220px] flex-1 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
              />
              <button
                type="button"
                onClick={handleCreateThread}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
              >
                <Send className="h-3.5 w-3.5" />
                Post Thread
              </button>
            </div>
          </div>

          {/* Search & Subject Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A1A1AA]" />
              <input
                type="text"
                value={forumSearch}
                onChange={(e) => {
                  setForumSearch(e.target.value);
                  setForumPage(1);
                }}
                placeholder="Search forum discussions..."
                className="w-full rounded-lg border border-[#292929] bg-[#181818] py-2 pl-9 pr-3 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              />
            </div>
            <select
              value={forumSubjectFilter}
              onChange={(e) => {
                setForumSubjectFilter(e.target.value);
                setForumPage(1);
              }}
              className="rounded-lg border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            >
              {forumSubjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {pagedThreads.length === 0 ? (
            <div className="rounded-xl border border-[#292929] bg-[#181818] p-8 text-center text-xs text-[#A1A1AA]">
              No matching discussion threads yet.
            </div>
          ) : (
            <div className="space-y-4">
              {pagedThreads.map((t) => {
                const upvoted = t.upvoterIds.includes(uid);
                return (
                  <div key={t.id} className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-[11px] text-[#A1A1AA]">
                          {t.subject} · {t.authorName} ({t.authorRole})
                          {t.verifiedByTeacher ? ' · Teacher-Verified Solution' : ''}
                        </div>
                        <h3 className="mt-1 text-base font-bold text-[#FFFFFF]">{t.title}</h3>
                        <p className="mt-1 text-xs leading-relaxed text-[#D0D0D0]">{t.body}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleUpvote(t)}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-mono ${
                          upvoted
                            ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                            : 'border-[#292929] bg-[#111111] text-[#D0D0D0] hover:border-[#FFFFFF]'
                        }`}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                        {t.upvoterIds.length}
                      </button>
                    </div>

                    {t.replies.length > 0 && (
                      <div className="space-y-2 border-t border-[#292929] pt-3">
                        {t.replies.map((r) => {
                          const isVerified = t.verifiedByTeacher && t.verifiedReplyId === r.id;
                          return (
                            <div
                              key={r.id}
                              className={`rounded-lg border p-3 text-xs ${
                                isVerified ? 'border-[#FFFFFF] bg-[#222222]' : 'border-[#292929] bg-[#111111]'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-[#FFFFFF]">
                                  {r.authorName}{' '}
                                  <span className="font-normal text-[#A1A1AA]">({r.authorRole})</span>
                                  {isVerified && (
                                    <span className="ml-2 inline-flex items-center gap-1 text-[#FFFFFF]">
                                      <CheckCircle2 className="h-3 w-3" /> Teacher Verified
                                    </span>
                                  )}
                                </span>
                                {isTeacherOrAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => handleTeacherVerifyReply(t, r.id)}
                                    className="text-[11px] text-[#D0D0D0] underline hover:text-[#FFFFFF]"
                                  >
                                    {isVerified ? 'Unverify' : 'Verify Answer'}
                                  </button>
                                )}
                              </div>
                              <p className="mt-1 text-[#D0D0D0]">{r.body}</p>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex gap-2 pt-1">
                      <input
                        type="text"
                        value={replyDrafts[t.id] || ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))
                        }
                        placeholder="Write a helpful reply..."
                        className="min-w-0 flex-1 rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handlePostReply(t)}
                        className="rounded-lg border border-[#FFFFFF] bg-[#000000] px-3 py-2 text-xs font-medium text-[#FFFFFF] hover:bg-[#222222]"
                      >
                        Reply
                      </button>
                    </div>
                  </div>
                );
              })}

              {forumTotalPages > 1 && (
                <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
                  <span>
                    Page {forumPage} of {forumTotalPages}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={forumPage <= 1}
                      onClick={() => setForumPage((p) => Math.max(1, p - 1))}
                      className="rounded-lg border border-[#292929] px-3 py-1 disabled:opacity-40"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={forumPage >= forumTotalPages}
                      onClick={() => setForumPage((p) => Math.min(forumTotalPages, p + 1))}
                      className="rounded-lg border border-[#292929] px-3 py-1 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: CLASS RESOURCE LIBRARY                                     */}
      {/* ================================================================= */}
      {activeTab === 'resources' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-[#292929] bg-[#181818] p-5 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
              Share Class Study Resource
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                type="text"
                value={resTitle}
                onChange={(e) => setResTitle(e.target.value)}
                placeholder="Resource title (e.g., Kinematics Formula Sheet)"
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
              />
              <input
                type="text"
                value={resSubject}
                onChange={(e) => setResSubject(e.target.value)}
                placeholder="Subject"
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
              />
              <select
                value={resType}
                onChange={(e) => setResType(e.target.value as V21ClassResourceRecord['resourceType'])}
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
              >
                {RESOURCE_TYPES.map((rt) => (
                  <option key={rt.value} value={rt.value}>
                    {rt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={resDesc}
                onChange={(e) => setResDesc(e.target.value)}
                placeholder="Short description..."
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
              />
              <input
                type="url"
                value={resUrl}
                onChange={(e) => setResUrl(e.target.value)}
                placeholder="Optional reference link (https://...)"
                className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
              />
            </div>
            <textarea
              rows={3}
              value={resContent}
              onChange={(e) => setResContent(e.target.value)}
              placeholder="Optional Markdown formula sheet, syllabus outline, or practice questions..."
              className="w-full rounded-lg border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF]"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleAddResource}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
              >
                <BookMarked className="h-3.5 w-3.5" />
                Add to Library
              </button>
            </div>
          </div>

          {/* Search & Type Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A1A1AA]" />
              <input
                type="text"
                value={resSearch}
                onChange={(e) => {
                  setResSearch(e.target.value);
                  setResPage(1);
                }}
                placeholder="Search class library..."
                className="w-full rounded-lg border border-[#292929] bg-[#181818] py-2 pl-9 pr-3 text-xs text-[#FFFFFF]"
              />
            </div>
            <select
              value={resTypeFilter}
              onChange={(e) => {
                setResTypeFilter(e.target.value as 'all' | V21ClassResourceRecord['resourceType']);
                setResPage(1);
              }}
              className="rounded-lg border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            >
              <option value="all">All Types</option>
              {RESOURCE_TYPES.map((rt) => (
                <option key={rt.value} value={rt.value}>
                  {rt.label}
                </option>
              ))}
            </select>
          </div>

          {pagedResources.length === 0 ? (
            <div className="rounded-xl border border-[#292929] bg-[#181818] p-8 text-center text-xs text-[#A1A1AA]">
              No matching resources in the class library yet.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {pagedResources.map((r) => {
                const safeHref = sanitizeExternalHttpUrl(r.externalUrl || '');
                const isOpen = expandedResId === r.id;
                return (
                  <div key={r.id} className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[11px] text-[#A1A1AA]">
                          {r.subject} · {r.resourceType.replace('_', ' ')} · By {r.uploaderName}
                        </div>
                        <h3 className="mt-0.5 text-sm font-bold text-[#FFFFFF]">{r.title}</h3>
                      </div>
                      {(r.uploaderId === activeUid || isTeacherOrAdmin) && (
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteClassResource(r.id, isGuest);
                            if (isGuest) setResources((prev) => prev.filter((item) => item.id !== r.id));
                            notify('Removed resource from library.');
                          }}
                          className="text-[#A1A1AA] hover:text-[#FFFFFF]"
                          title="Delete resource"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    {r.description && <p className="text-xs text-[#D0D0D0]">{r.description}</p>}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {r.contentMarkdown && (
                        <button
                          type="button"
                          onClick={() => setExpandedResId(isOpen ? null : r.id)}
                          className="rounded-md border border-[#292929] bg-[#111111] px-2.5 py-1 text-[11px] text-[#FFFFFF] hover:border-[#FFFFFF]"
                        >
                          {isOpen ? 'Hide Content' : 'Read Inline'}
                        </button>
                      )}
                      {r.contentMarkdown && (
                        <button
                          type="button"
                          onClick={async () => {
                            await saveNote({
                              title: r.title,
                              subject: r.subject,
                              folder: 'Classroom Collab',
                              tags: ['class-library', r.resourceType],
                              content: r.contentMarkdown,
                            });
                            notify(`Saved "${r.title}" to your personal Study Notes.`);
                          }}
                          className="rounded-md border border-[#292929] bg-[#111111] px-2.5 py-1 text-[11px] text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF]"
                        >
                          Save to Notes
                        </button>
                      )}
                      {safeHref && (
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#FFFFFF]"
                        >
                          Open Link <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>

                    {isOpen && r.contentMarkdown && (
                      <div className="mt-2 rounded-lg border border-[#292929] bg-[#111111] p-3">
                        <MarkdownRenderer content={r.contentMarkdown} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {resTotalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
              <span>
                Page {resPage} of {resTotalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={resPage <= 1}
                  onClick={() => setResPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-[#292929] px-3 py-1 disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={resPage >= resTotalPages}
                  onClick={() => setResPage((p) => Math.min(resTotalPages, p + 1))}
                  className="rounded-lg border border-[#292929] px-3 py-1 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
