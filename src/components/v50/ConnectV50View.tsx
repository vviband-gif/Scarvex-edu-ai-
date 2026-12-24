import React, { useCallback, useEffect, useRef, useState } from 'react';
import { buildWebSocketUrl } from '../../lib/nativeBridge';
import {
  BookMarked,
  Calendar,
  CheckSquare,
  Clock,
  FileEdit,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldAlert,
  Star,
  Users,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { auth } from '../../lib/firebase';
import { v50Get, v50Post } from '../../lib/v50Client';
import { makeV50Id } from '../../lib/v50Store';

type ConnectTab =
  | 'workspace'
  | 'live_notes'
  | 'assignments'
  | 'peer_review'
  | 'research_lib'
  | 'office_hours'
  | 'calendar'
  | 'moderation';

interface V50CollabMessage {
  id: string;
  author: string;
  text: string;
  createdAt: string;
}

interface V50CollabTask {
  id: string;
  title: string;
  assignee: string;
  done: boolean;
}

interface V50PeerReview {
  id: string;
  reviewer: string;
  submissionTitle: string;
  score10: number;
  feedback: string;
  createdAt: string;
}

interface V50RoomState {
  roomId: string;
  name: string;
  kind: string;
  liveNote: string;
  noteUpdatedBy: string;
  noteUpdatedAt: string;
  messages: V50CollabMessage[];
  tasks: V50CollabTask[];
  peerReviews: V50PeerReview[];
  libraryLinks: Array<{ id: string; title: string; author: string; summary: string }>;
}

interface OfficeHourSlot {
  id: string;
  instructor: string;
  subject: string;
  timeWindow: string;
  bookedBy?: string;
}

interface CalendarEvent {
  id: string;
  title: string;
  course: string;
  date: string;
  time: string;
  type: 'Lecture' | 'Lab' | 'Exam' | 'Office Hours';
}

const ROOM_OPTIONS = [
  { id: 'stem-core', label: '#41 STEM Core Study Workspace' },
  { id: 'robotics-capstone', label: '#42 Robotics Capstone Project Room' },
  { id: 'research-circle', label: '#44 Collaborative Research Circle' },
];

export function ConnectV50View() {
  const { profile, user, isGuest } = useStudy();
  const displayName = profile?.displayName || user?.email?.split('@')[0] || 'Scholar';
  const isAdmin = Boolean(
    user && !isGuest && user.emailVerified && user.email?.toLowerCase() === 'vviband@gmail.com',
  );

  const [tab, setTab] = useState<ConnectTab>('workspace');
  const [roomId, setRoomId] = useState('stem-core');
  const [wsState, setWsState] = useState<'connecting' | 'connected' | 'reconnecting'>('connecting');
  const [room, setRoom] = useState<V50RoomState | null>(null);
  const [participants, setParticipants] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Inputs
  const [chatText, setChatText] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskAssignee, setTaskAssignee] = useState('');
  const [prTitle, setPrTitle] = useState('');
  const [prScore, setPrScore] = useState(9);
  const [prFeedback, setPrFeedback] = useState('');
  const [libTitle, setLibTitle] = useState('');
  const [libSummary, setLibSummary] = useState('');

  // Office hours & calendar REST state
  const [officeSlots, setOfficeSlots] = useState<OfficeHourSlot[]>([]);
  const [calEvents, setCalEvents] = useState<CalendarEvent[]>([]);
  const [calTitle, setCalTitle] = useState('');
  const [calCourse, setCalCourse] = useState('Physics 202');
  const [calDate, setCalDate] = useState(new Date().toISOString().slice(0, 10));
  const [calTime, setCalTime] = useState('14:00');
  const [calType, setCalType] = useState<CalendarEvent['type']>('Lecture');

  const wsRef = useRef<WebSocket | null>(null);
  const noteDebounceRef = useRef<number | null>(null);
  const roomIdRef = useRef(roomId);
  roomIdRef.current = roomId;

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  // Live WebSocket Connection with automatic reconnect
  useEffect(() => {
    let closedByUnmount = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closedByUnmount) return;
      setWsState('connecting');
      const ws = new WebSocket(buildWebSocketUrl('/ws/v50-connect'));
      wsRef.current = ws;

      ws.onopen = async () => {
        setWsState('connected');
        let token = '';
        try {
          token = (await auth.currentUser?.getIdToken()) || '';
        } catch {
          token = '';
        }
        if (ws.readyState !== WebSocket.OPEN) return;
        if (token) {
          ws.send(JSON.stringify({ type: 'auth', token, displayName }));
        }
        ws.send(JSON.stringify({ type: 'room:join', roomId: roomIdRef.current, displayName, ...(token ? { token } : {}) }));
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          if (msg.type === 'auth:required' || msg.type === 'auth:error' || msg.type === 'error') {
            setError(String(msg.error || 'Sign in required for collaborative room edits.'));
          } else if (msg.type === 'room:init' && msg.room) {
            const incoming = msg.room as V50RoomState;
            setRoom(incoming);
            setNoteDraft(incoming.liveNote);
            setParticipants(Array.isArray(msg.participants) ? (msg.participants as string[]) : []);
          } else if (msg.type === 'room:presence') {
            setParticipants(Array.isArray(msg.participants) ? (msg.participants as string[]) : []);
          } else if (msg.type === 'note:updated') {
            const nextNote = String(msg.liveNote ?? '');
            setNoteDraft(nextNote);
            setRoom((prev) =>
              prev
                ? {
                    ...prev,
                    liveNote: nextNote,
                    noteUpdatedBy: String(msg.noteUpdatedBy ?? prev.noteUpdatedBy),
                    noteUpdatedAt: String(msg.noteUpdatedAt ?? prev.noteUpdatedAt),
                  }
                : prev,
            );
          } else if (msg.type === 'chat:added' && msg.message) {
            const entry = msg.message as V50CollabMessage;
            setRoom((prev) =>
              prev
                ? { ...prev, messages: [entry, ...prev.messages.filter((m) => m.id !== entry.id)] }
                : prev,
            );
          } else if (msg.type === 'tasks:updated' && Array.isArray(msg.tasks)) {
            setRoom((prev) => (prev ? { ...prev, tasks: msg.tasks as V50CollabTask[] } : prev));
          } else if (msg.type === 'reviews:updated' && Array.isArray(msg.peerReviews)) {
            setRoom((prev) => (prev ? { ...prev, peerReviews: msg.peerReviews as V50PeerReview[] } : prev));
          } else if (msg.type === 'library:updated' && Array.isArray(msg.libraryLinks)) {
            setRoom((prev) =>
              prev
                ? { ...prev, libraryLinks: msg.libraryLinks as V50RoomState['libraryLinks'] }
                : prev,
            );
          }
        } catch {
          // ignore malformed event
        }
      };

      ws.onclose = () => {
        if (!closedByUnmount) {
          setWsState('reconnecting');
          reconnectTimer = window.setTimeout(connect, 2200);
        }
      };
    };

    connect();
    return () => {
      closedByUnmount = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (noteDebounceRef.current !== null) window.clearTimeout(noteDebounceRef.current);
      wsRef.current?.close();
    };
  }, [displayName]);

  // Switch rooms over active WebSocket
  useEffect(() => {
    sendWs({ type: 'room:join', roomId, displayName });
  }, [roomId, displayName, sendWs]);

  // Load REST Office Hours & Class Calendar
  const loadRestSchedule = useCallback(async () => {
    try {
      const [oh, cal] = await Promise.all([
        v50Get<{ slots: OfficeHourSlot[] }>('/api/v50/connect/office-hours'),
        v50Get<{ events: CalendarEvent[] }>('/api/v50/connect/calendar'),
      ]);
      setOfficeSlots(oh.slots || []);
      setCalEvents(cal.events || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load office hours and class calendar.');
    }
  }, []);

  useEffect(() => {
    void loadRestSchedule();
  }, [loadRestSchedule]);

  const handleNoteChange = (val: string) => {
    setNoteDraft(val);
    if (noteDebounceRef.current !== null) window.clearTimeout(noteDebounceRef.current);
    noteDebounceRef.current = window.setTimeout(() => {
      sendWs({ type: 'note:update', content: val });
    }, 260);
  };

  const bookSlot = async (slotId: string) => {
    setError('');
    try {
      const resp = await v50Post<{ slots: OfficeHourSlot[] }>('/api/v50/connect/office-hours', {
        slotId,
        studentName: displayName,
      });
      setOfficeSlots(resp.slots);
      setNotice('Office hour reservation updated.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Booking failed.');
    }
  };

  const addCalendarEvent = async () => {
    if (!calTitle.trim()) return;
    setError('');
    try {
      const resp = await v50Post<{ events: CalendarEvent[] }>('/api/v50/connect/calendar', {
        title: calTitle.trim(),
        course: calCourse.trim(),
        date: calDate,
        time: calTime,
        type: calType,
      });
      setCalEvents(resp.events);
      setCalTitle('');
      setNotice('Class calendar event published.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create calendar event.');
    }
  };

  const moderateRemoveMessage = async (messageId: string) => {
    setError('');
    setNotice('');
    try {
      await v50Post('/api/v50/connect/moderation', { roomId, messageId, action: 'remove' });
      setNotice('Message removed and moderation audit event logged.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Moderation requires verified administrator authentication.');
    }
  };

  const CONNECT_TABS: Array<{ id: ConnectTab; label: string; badge: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'workspace', label: 'Rooms & Chat', badge: '#41–42', icon: MessageSquare },
    { id: 'live_notes', label: 'Live Notes', badge: '#50', icon: FileEdit },
    { id: 'assignments', label: 'Assignments', badge: '#47', icon: CheckSquare },
    { id: 'peer_review', label: 'Peer Review', badge: '#48', icon: Star },
    { id: 'research_lib', label: 'Research & Library', badge: '#44–45', icon: BookMarked },
    { id: 'office_hours', label: 'Office Hours', badge: '#43', icon: Clock },
    { id: 'calendar', label: 'Class Calendar', badge: '#46', icon: Calendar },
    { id: 'moderation', label: 'Moderation', badge: '#49', icon: ShieldAlert },
  ];

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-widest text-[#A1A1AA]">
            <Users className="w-3.5 h-3.5 text-[#FFFFFF]" />
            SCARVEX EDU AI · STUDY CONNECT
          </div>
          <h2 className="text-xl font-bold text-[#FFFFFF] tracking-tight mt-1">
            SCARVEX CONNECT — Real-Time Collaborative Academic Hub
          </h2>
          <p className="text-xs text-[#A1A1AA] mt-1">
            Server-authoritative WebSocket rooms (/ws/v50-connect) syncing live notes, assignment boards, peer reviews, group libraries, office hours, and moderation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
          >
            {ROOM_OPTIONS.map((r) => (
              <option key={r.id} value={r.id}>{r.label}</option>
            ))}
          </select>
          <span className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-[11px] font-mono text-[#FFFFFF]">
            WS: {wsState.toUpperCase()} · {participants.length} ACTIVE
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {CONNECT_TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setError('');
                setNotice('');
              }}
              className={`rounded-xl border px-3 py-2.5 text-left transition-colors flex items-center gap-2 ${
                active
                  ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold'
                  : 'border-[#292929] bg-[#181818] text-[#D0D0D0] hover:border-[#52525B]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <div className={`text-[10px] font-mono ${active ? 'text-[#000000]/70' : 'text-[#A1A1AA]'}`}>{item.badge}</div>
                <div className="text-xs truncate">{item.label}</div>
              </div>
            </button>
          );
        })}
      </div>

      {error && <div className="rounded-xl border border-[#808080] bg-[#181818] px-4 py-3 text-xs text-[#FFFFFF]">{error}</div>}
      {notice && <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] px-4 py-3 text-xs text-[#FFFFFF]">{notice}</div>}

      {/* #41 & #42 SHARED WORKSPACE & PROJECT ROOMS */}
      {tab === 'workspace' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#FFFFFF]">{room?.name || 'Connecting to Room...'}</h3>
              <span className="text-[11px] font-mono text-[#A1A1AA]">LIVE WEBSOCKET STREAM</span>
            </div>
            <div className="flex gap-2">
              <input
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && chatText.trim()) {
                    sendWs({ type: 'chat:send', id: makeV50Id('msg'), text: chatText.trim() });
                    setChatText('');
                  }
                }}
                placeholder="Post update or question to active room..."
                className="flex-1 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
              />
              <button
                type="button"
                onClick={() => {
                  if (!chatText.trim()) return;
                  sendWs({ type: 'chat:send', id: makeV50Id('msg'), text: chatText.trim() });
                  setChatText('');
                }}
                className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] inline-flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                Send
              </button>
            </div>
            <div className="space-y-2 max-h-[340px] overflow-y-auto">
              {(room?.messages || []).map((m) => (
                <div key={m.id} className="rounded-xl border border-[#292929] bg-[#181818] p-3 space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#A1A1AA]">
                    <span className="text-[#FFFFFF]">{m.author}</span>
                    <span>{m.createdAt.slice(11, 19)}</span>
                  </div>
                  <p className="text-xs text-[#D0D0D0]">{m.text}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#FFFFFF]">Active Room Participants</h3>
            <div className="space-y-2">
              {participants.map((p, idx) => (
                <div key={`${p}-${idx}`} className="rounded-lg border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF] flex items-center justify-between">
                  <span>{p}</span>
                  <span className="text-[10px] font-mono text-[#A1A1AA]">ONLINE</span>
                </div>
              ))}
              {participants.length === 0 && (
                <p className="text-xs text-[#A1A1AA]">Connecting to room presence...</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* #50 LIVE COLLABORATIVE NOTES */}
      {tab === 'live_notes' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#FFFFFF]">#50 Live Collaborative Notes ({room?.name})</h3>
            <span className="text-[11px] font-mono text-[#A1A1AA]">
              Last edited by {room?.noteUpdatedBy || displayName}
            </span>
          </div>
          <textarea
            value={noteDraft}
            onChange={(e) => handleNoteChange(e.target.value)}
            rows={14}
            className="w-full rounded-xl border border-[#292929] bg-[#000000] p-4 text-sm font-mono text-[#FFFFFF] leading-relaxed"
          />
          <p className="text-[11px] text-[#A1A1AA]">
            Changes broadcast automatically over WebSocket to every participant connected to "{roomId}".
          </p>
        </div>
      )}

      {/* #47 ASSIGNMENT COLLABORATION */}
      {tab === 'assignments' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#47 Shared Assignment Collaboration Board</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Deliverable or task title..."
              className="sm:col-span-2 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={taskAssignee}
              onChange={(e) => setTaskAssignee(e.target.value)}
              placeholder="Assignee (default: you)"
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              if (!taskTitle.trim()) return;
              sendWs({
                type: 'task:add',
                id: makeV50Id('tsk'),
                title: taskTitle.trim(),
                assignee: taskAssignee.trim() || displayName,
              });
              setTaskTitle('');
              setTaskAssignee('');
            }}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000]"
          >
            Add Shared Task
          </button>

          <div className="space-y-2">
            {(room?.tasks || []).map((t) => (
              <div key={t.id} className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className={`text-sm font-medium ${t.done ? 'line-through text-[#A1A1AA]' : 'text-[#FFFFFF]'}`}>
                    {t.title}
                  </div>
                  <div className="text-[11px] font-mono text-[#A1A1AA]">Assignee: {t.assignee}</div>
                </div>
                <button
                  type="button"
                  onClick={() => sendWs({ type: 'task:toggle', id: t.id })}
                  className={`rounded-lg border px-3 py-1.5 text-[11px] font-mono ${
                    t.done ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold' : 'border-[#292929] bg-[#111111] text-[#D0D0D0]'
                  }`}
                >
                  {t.done ? 'DONE' : 'OPEN'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* #48 PEER REVIEW */}
      {tab === 'peer_review' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#48 Structured Peer Review Exchange</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <input
              value={prTitle}
              onChange={(e) => setPrTitle(e.target.value)}
              placeholder="Submission title reviewed..."
              className="md:col-span-2 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              type="number"
              min={1}
              max={10}
              value={prScore}
              onChange={(e) => setPrScore(Number(e.target.value) || 8)}
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </div>
          <textarea
            value={prFeedback}
            onChange={(e) => setPrFeedback(e.target.value)}
            rows={2}
            placeholder="Constructive rubric critique and specific revision suggestions..."
            className="w-full rounded-xl border border-[#292929] bg-[#181818] p-3 text-xs text-[#FFFFFF]"
          />
          <button
            type="button"
            onClick={() => {
              if (!prTitle.trim() || !prFeedback.trim()) return;
              sendWs({
                type: 'review:submit',
                id: makeV50Id('pr'),
                submissionTitle: prTitle.trim(),
                score10: prScore,
                feedback: prFeedback.trim(),
              });
              setPrTitle('');
              setPrFeedback('');
            }}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000]"
          >
            Publish Peer Review
          </button>

          <div className="space-y-2.5">
            {(room?.peerReviews || []).map((r) => (
              <div key={r.id} className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#FFFFFF]">{r.submissionTitle}</span>
                  <span className="font-mono text-[#FFFFFF]">{r.score10} / 10</span>
                </div>
                <div className="text-[10px] font-mono text-[#A1A1AA]">Reviewer: {r.reviewer}</div>
                <p className="text-xs text-[#D0D0D0]">{r.feedback}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* #44 COLLABORATIVE RESEARCH & #45 GROUP KNOWLEDGE LIBRARY */}
      {tab === 'research_lib' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#44–#45 Collaborative Research &amp; Group Knowledge Library</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <input
              value={libTitle}
              onChange={(e) => setLibTitle(e.target.value)}
              placeholder="Reference / formula sheet / paper title..."
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={libSummary}
              onChange={(e) => setLibSummary(e.target.value)}
              placeholder="Key takeaway or verification note..."
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              if (!libTitle.trim()) return;
              sendWs({ type: 'library:add', id: makeV50Id('lib'), title: libTitle.trim(), summary: libSummary.trim() });
              setLibTitle('');
              setLibSummary('');
            }}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000]"
          >
            Share to Group Library
          </button>

          <div className="space-y-2.5">
            {(room?.libraryLinks || []).map((item) => (
              <div key={item.id} className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-1">
                <div className="text-sm font-semibold text-[#FFFFFF]">{item.title}</div>
                <div className="text-[10px] font-mono text-[#A1A1AA]">Shared by {item.author}</div>
                <p className="text-xs text-[#D0D0D0]">{item.summary}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* #43 TEACHER OFFICE HOURS */}
      {tab === 'office_hours' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#FFFFFF]">#43 Teacher Office Hours Booking</h3>
            <button
              type="button"
              onClick={() => void loadRestSchedule()}
              className="rounded-lg border border-[#292929] bg-[#181818] px-3 py-1.5 text-xs text-[#FFFFFF] inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {officeSlots.map((slot) => {
              const bookedByMe = slot.bookedBy === displayName;
              return (
                <div key={slot.id} className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-2">
                  <div className="text-sm font-semibold text-[#FFFFFF]">{slot.instructor}</div>
                  <div className="text-xs text-[#D0D0D0]">{slot.subject}</div>
                  <div className="text-[11px] font-mono text-[#A1A1AA]">{slot.timeWindow}</div>
                  <div className="text-[11px] font-mono text-[#FFFFFF]">
                    {slot.bookedBy ? `Reserved by: ${slot.bookedBy}` : 'Available'}
                  </div>
                  <button
                    type="button"
                    onClick={() => void bookSlot(slot.id)}
                    className={`w-full rounded-lg border py-2 text-xs font-semibold ${
                      bookedByMe
                        ? 'border-[#FFFFFF] bg-[#111111] text-[#FFFFFF]'
                        : 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                    }`}
                  >
                    {bookedByMe ? 'Cancel Booking' : 'Reserve Slot'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* #46 CLASS CALENDAR */}
      {tab === 'calendar' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#46 Shared Academic Class Calendar</h3>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
            <input value={calTitle} onChange={(e) => setCalTitle(e.target.value)} placeholder="Session title..." className="sm:col-span-2 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]" />
            <input value={calCourse} onChange={(e) => setCalCourse(e.target.value)} placeholder="Course..." className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]" />
            <input type="date" value={calDate} onChange={(e) => setCalDate(e.target.value)} className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]" />
            <div className="flex gap-1.5">
              <input type="time" value={calTime} onChange={(e) => setCalTime(e.target.value)} className="w-full rounded-xl border border-[#292929] bg-[#181818] px-2 py-2 text-xs text-[#FFFFFF]" />
              <select value={calType} onChange={(e) => setCalType(e.target.value as CalendarEvent['type'])} className="rounded-xl border border-[#292929] bg-[#181818] px-2 py-2 text-xs text-[#FFFFFF]">
                <option value="Lecture">Lecture</option>
                <option value="Lab">Lab</option>
                <option value="Exam">Exam</option>
                <option value="Office Hours">Office</option>
              </select>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void addCalendarEvent()}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000]"
          >
            Publish Calendar Event
          </button>

          <div className="space-y-2">
            {calEvents.map((ev) => (
              <div key={ev.id} className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-[#FFFFFF]">{ev.title}</div>
                  <div className="text-xs text-[#A1A1AA]">{ev.course} · {ev.type}</div>
                </div>
                <span className="rounded border border-[#292929] bg-[#111111] px-2.5 py-1 text-xs font-mono text-[#FFFFFF]">
                  {ev.date} · {ev.time}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* #49 COMMUNITY MODERATION (ADMIN RBAC) */}
      {tab === 'moderation' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#FFFFFF]">#49 Community Moderation Console (Admin RBAC Enforced)</h3>
              <p className="text-xs text-[#A1A1AA]">
                Removal actions verify Firebase administrator Bearer tokens server-side and log immutable audit events.
              </p>
            </div>
            <span className="rounded border border-[#FFFFFF] px-2.5 py-1 text-[11px] font-mono text-[#FFFFFF]">
              {isAdmin ? 'VERIFIED ADMIN SESSION' : 'READ-ONLY (ADMIN REQUIRED)'}
            </span>
          </div>
          <div className="space-y-2">
            {(room?.messages || []).map((m) => (
              <div key={m.id} className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-mono text-[#A1A1AA]">{m.author} · {m.createdAt.slice(0, 19).replace('T', ' ')}</div>
                  <p className="text-xs text-[#FFFFFF] mt-0.5">{m.text}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void moderateRemoveMessage(m.id)}
                  className="rounded-lg border border-[#FFFFFF] bg-[#111111] px-3 py-1.5 text-xs text-[#FFFFFF] hover:bg-[#FFFFFF] hover:text-[#000000] shrink-0"
                >
                  Remove Message
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
