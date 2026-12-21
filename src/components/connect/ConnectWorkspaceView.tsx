import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildWebSocketUrl } from '../../lib/nativeBridge';
import {
  Bell,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Compass,
  GraduationCap,
  LayoutDashboard,
  Library,
  Loader2,
  Lock,
  MessageSquare,
  Radio,
  Settings,
  ShieldCheck,
  Timer,
  User,
  Users,
  Video,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { useLegal } from '../../context/LegalContext';
import {
  BlockedUserRecord,
  ClassroomRecord,
  ClassScheduleRecord,
  ConnectNotificationRecord,
  ConnectSection,
  ConnectUserProfile,
  ConversationMemberRecord,
  ConversationRecord,
  LiveMeetingRecord,
  UserPermissionsRecord,
} from '../../types/connect';
import {
  ensureConnectProfileAndPermissions,
  fetchServerWhoAmI,
  listClassrooms,
  listDiscoverablePeople,
  subscribeBlockedUsers,
  subscribeClassSchedules,
  subscribeConversationMemberStates,
  subscribeLiveMeetings,
  subscribeUserConversations,
  subscribeUserNotifications,
} from '../../lib/connectStore';
import { ConnectProfileView } from './ConnectProfileView';
import { ConnectPeopleView } from './ConnectPeopleView';
import { ConnectMessagingView } from './ConnectMessagingView';
import { ConnectLiveClassroomView } from './ConnectLiveClassroomView';
import { ConnectGroupsCommunitiesView } from './ConnectGroupsCommunitiesView';
import { ConnectDashboardsAndNotifsView } from './ConnectDashboardsAndNotifsView';
import { ClassroomCollabHubView } from '../v21/ClassroomCollabHubView';

interface ConnectWorkspaceViewProps {
  initialMeetingId?: string | null;
  onClearInitialMeetingId?: () => void;
}

interface TypingIndicator {
  userId: string;
  displayName: string;
  expiresAtMs: number;
}

function isInsideQuietHours(enabled: boolean, start: string, end: string): boolean {
  if (!enabled || !start || !end) return false;
  const now = new Date();
  const cur = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  if (Number.isNaN(sh) || Number.isNaN(eh)) return false;
  const sMin = sh * 60 + (sm || 0);
  const eMin = eh * 60 + (em || 0);
  if (sMin <= eMin) return cur >= sMin && cur <= eMin;
  return cur >= sMin || cur <= eMin;
}

export const ConnectWorkspaceView: React.FC<ConnectWorkspaceViewProps> = ({
  initialMeetingId,
  onClearInitialMeetingId,
}) => {
  const { user, isGuest, profile: studyProfile, badgeProgress, certificates, exitSession } = useStudy();
  const { ageGroup, parentalConsent } = useLegal();

  const [activeSubSection, setActiveSubSection] = useState<ConnectSection>(
    initialMeetingId ? 'live_classes' : 'connect_dashboard',
  );
  const [queuedMeetingId, setQueuedMeetingId] = useState<string | null>(initialMeetingId || null);

  // Horizontal cursor-glide & scroll indicator state for the 12-section CONNECT sub-navigation bar
  const navRailRef = useRef<HTMLDivElement | null>(null);
  const navTargetScrollRef = useRef<number | null>(null);
  const navRafRef = useRef<number | null>(null);
  const navPointerDownRef = useRef(false);
  const [navScrollState, setNavScrollState] = useState({
    canLeft: false,
    canRight: false,
    progress: 0,
    thumbWidthPct: 100,
  });

  const syncNavScrollState = useCallback(() => {
    const el = navRailRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const current = el.scrollLeft;
    const progress = maxScroll > 0 ? Math.min(1, Math.max(0, current / maxScroll)) : 0;
    const thumbWidthPct =
      el.scrollWidth > 0 ? Math.min(100, Math.max(14, (el.clientWidth / el.scrollWidth) * 100)) : 100;
    setNavScrollState({
      canLeft: current > 4,
      canRight: current < maxScroll - 4,
      progress,
      thumbWidthPct,
    });
  }, []);

  const stopNavGlide = useCallback(() => {
    navTargetScrollRef.current = null;
    if (navRafRef.current !== null) {
      window.cancelAnimationFrame(navRafRef.current);
      navRafRef.current = null;
    }
  }, []);

  const stepNavGlide = useCallback(() => {
    const el = navRailRef.current;
    const target = navTargetScrollRef.current;
    if (!el || target === null || navPointerDownRef.current) {
      navRafRef.current = null;
      return;
    }
    const diff = target - el.scrollLeft;
    if (Math.abs(diff) < 0.75) {
      el.scrollLeft = target;
      syncNavScrollState();
      navRafRef.current = null;
      return;
    }
    el.scrollLeft += diff * 0.14;
    syncNavScrollState();
    navRafRef.current = window.requestAnimationFrame(stepNavGlide);
  }, [syncNavScrollState]);

  const handleNavMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (navPointerDownRef.current) return;
      const el = navRailRef.current;
      if (!el) return;
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 4) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawNorm = (e.clientX - rect.left) / rect.width;
      const mapped = Math.min(1, Math.max(0, (rawNorm - 0.08) / 0.84));
      navTargetScrollRef.current = mapped * maxScroll;
      if (navRafRef.current === null) {
        navRafRef.current = window.requestAnimationFrame(stepNavGlide);
      }
    },
    [stepNavGlide],
  );

  const nudgeNavRail = useCallback(
    (direction: -1 | 1) => {
      const el = navRailRef.current;
      if (!el) return;
      stopNavGlide();
      const step = Math.max(180, Math.round(el.clientWidth * 0.55));
      el.scrollBy({ left: direction * step, behavior: 'smooth' });
    },
    [stopNavGlide],
  );

  const [bootstrapping, setBootstrapping] = useState(true);

  useEffect(() => {
    syncNavScrollState();
    const handleResize = () => syncNavScrollState();
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      if (navRafRef.current !== null) {
        window.cancelAnimationFrame(navRafRef.current);
      }
    };
  }, [syncNavScrollState, bootstrapping, activeSubSection]);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [myProfile, setMyProfile] = useState<ConnectUserProfile | null>(null);
  const [myPermissions, setMyPermissions] = useState<UserPermissionsRecord | null>(null);

  // Real-time Collections State
  const [people, setPeople] = useState<ConnectUserProfile[]>([]);
  const [loadingPeople, setLoadingPeople] = useState(false);
  const [classrooms, setClassrooms] = useState<ClassroomRecord[]>([]);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [memberStates, setMemberStates] = useState<Record<string, ConversationMemberRecord>>({});
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [meetings, setMeetings] = useState<LiveMeetingRecord[]>([]);
  const [schedules, setSchedules] = useState<ClassScheduleRecord[]>([]);
  const [notifications, setNotifications] = useState<ConnectNotificationRecord[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUserRecord[]>([]);

  // Shared Authenticated WebSocket State (/ws/connect)
  const [wsConnected, setWsConnected] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [typingByConversation, setTypingByConversation] = useState<Record<string, TypingIndicator[]>>({});
  const wsRef = useRef<WebSocket | null>(null);
  const wsListenersRef = useRef<Set<(msg: Record<string, unknown>) => void>>(new Set());
  const prevNotifCountRef = useRef<number>(0);

  // Deep-link meeting activation
  useEffect(() => {
    if (initialMeetingId) {
      setQueuedMeetingId(initialMeetingId);
      setActiveSubSection('live_classes');
    }
  }, [initialMeetingId]);

  const wsSend = useCallback((payload: Record<string, unknown>): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }, []);

  const wsSubscribe = useCallback((listener: (msg: Record<string, unknown>) => void) => {
    wsListenersRef.current.add(listener);
    return () => {
      wsListenersRef.current.delete(listener);
    };
  }, []);

  // Refresh people & classrooms helpers
  const refreshPeople = useCallback(async () => {
    setLoadingPeople(true);
    try {
      const list = await listDiscoverablePeople(50);
      setPeople(list);
    } finally {
      setLoadingPeople(false);
    }
  }, []);

  const refreshClassrooms = useCallback(async () => {
    try {
      const list = await listClassrooms();
      setClassrooms(list);
    } catch {
      // ignore
    }
  }, []);

  // 1. Bootstrap User Profile & Permissions (Zero-PII + Minor Safety)
  useEffect(() => {
    if (!user || isGuest) {
      setBootstrapping(false);
      return;
    }
    let cancelled = false;
    setBootstrapping(true);
    setBootstrapError(null);

    (async () => {
      try {
        const who = await fetchServerWhoAmI().catch(() => ({
          uid: user.uid,
          name: user.displayName || studyProfile?.displayName || 'SCARVEX Scholar',
          emailVerified: Boolean(user.emailVerified),
          isAdmin: false,
          teacherCodeConfigured: false,
        }));

        const unlockedCount = badgeProgress.filter((b) => b.unlocked).length;
        const { profile, permissions } = await ensureConnectProfileAndPermissions({
          uid: user.uid,
          fullName: studyProfile?.displayName || user.displayName || who.name || 'SCARVEX Scholar',
          ageGroup: ageGroup || '18_plus',
          guardianApproved: parentalConsent?.status === 'verified',
          isAdmin: who.isAdmin,
          xp: studyProfile?.xp || 0,
          streakDays: studyProfile?.streakDays || 1,
          badgeCount: unlockedCount,
          certificateCount: certificates.length,
          preferredLanguage: studyProfile?.preferredLanguage || 'English',
          preferredPortalRole: studyProfile?.accountRole,
          institutionName: studyProfile?.institutionName,
        });

        if (!cancelled) {
          setIsAdmin(who.isAdmin);
          setMyProfile(profile);
          setMyPermissions(permissions);
          setBootstrapping(false);
          refreshPeople().catch(() => {});
          refreshClassrooms().catch(() => {});
        }
      } catch (err) {
        if (!cancelled) {
          setBootstrapError(
            err instanceof Error ? err.message : 'Unable to initialize SCARVEX CONNECT.',
          );
          setBootstrapping(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, isGuest]);

  // 2. Real-time Firestore Listeners
  useEffect(() => {
    if (!user || isGuest || !myProfile) return;

    const unsubs = [
      subscribeUserConversations(user.uid, setConversations),
      subscribeConversationMemberStates(user.uid, setMemberStates),
      subscribeLiveMeetings(setMeetings),
      subscribeClassSchedules(setSchedules),
      subscribeUserNotifications(user.uid, (list) => {
        setNotifications(list);
        // Optional Browser Push Notification when new unread notification arrives outside quiet hours
        const unread = list.filter((n) => !n.read);
        if (
          unread.length > prevNotifCountRef.current &&
          myPermissions?.notifPrefs.browserPush &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted' &&
          !isInsideQuietHours(
            myPermissions.quietHoursEnabled,
            myPermissions.quietHoursStart,
            myPermissions.quietHoursEnd,
          )
        ) {
          const newest = unread[0];
          if (newest) {
            try {
              new Notification(newest.title, { body: newest.body });
            } catch {
              // ignore
            }
          }
        }
        prevNotifCountRef.current = unread.length;
      }),
      subscribeBlockedUsers(user.uid, setBlockedUsers),
    ];

    return () => {
      for (const fn of unsubs) fn();
    };
  }, [user, isGuest, myProfile, myPermissions]);

  // 3. Authenticated Real-Time WebSocket Connection (/ws/connect) with Reconnect
  useEffect(() => {
    if (!user || isGuest || !myProfile) return;
    let disposed = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const connect = async () => {
      if (disposed) return;
      try {
        const token = await user.getIdToken();
        if (disposed) return;
        const ws = new WebSocket(buildWebSocketUrl('/ws/connect'));
        wsRef.current = ws;

        ws.onopen = () => {
          attempt = 0;
          ws.send(
            JSON.stringify({
              type: 'auth',
              token,
              isMinor: myProfile.isMinor,
            }),
          );
        };

        ws.onmessage = (ev) => {
          let data: Record<string, unknown>;
          try {
            data = JSON.parse(String(ev.data)) as Record<string, unknown>;
          } catch {
            return;
          }

          const type = String(data.type || '');
          if (type === 'auth:ok') {
            setWsConnected(true);
            if (Array.isArray(data.onlineUserIds)) {
              setOnlineUserIds(data.onlineUserIds as string[]);
            }
          } else if (type === 'presence:list' && Array.isArray(data.onlineUserIds)) {
            setOnlineUserIds(data.onlineUserIds as string[]);
          } else if (type === 'chat:typing') {
            const convId = String(data.conversationId || '');
            const uid = String(data.userId || '');
            const displayName = String(data.displayName || 'Someone');
            const isTyping = Boolean(data.isTyping);
            if (convId && uid) {
              setTypingByConversation((prev) => {
                const existing = (prev[convId] || []).filter(
                  (t) => t.userId !== uid && t.expiresAtMs > Date.now(),
                );
                if (isTyping) {
                  existing.push({ userId: uid, displayName, expiresAtMs: Date.now() + 3500 });
                }
                return { ...prev, [convId]: existing };
              });
            }
          }

          for (const listener of wsListenersRef.current) {
            listener(data);
          }
        };

        ws.onclose = () => {
          setWsConnected(false);
          if (!disposed) {
            const delay = Math.min(10_000, 1200 * Math.pow(1.6, attempt));
            attempt += 1;
            reconnectTimer = window.setTimeout(connect, delay);
          }
        };

        ws.onerror = () => {
          // handled by onclose reconnect
        };
      } catch {
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 4000);
        }
      }
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
  }, [user, isGuest, myProfile?.isMinor]);

  const handleEmitTyping = useCallback(
    (conversationId: string, recipientIds: string[], isTyping: boolean) => {
      if (!myProfile) return;
      wsSend({
        type: 'chat:typing',
        conversationId,
        recipientIds,
        displayName: myProfile.fullName,
        isTyping,
      });
    },
    [myProfile, wsSend],
  );

  const handleOpenConversation = useCallback((conversationId: string) => {
    setActiveConversationId(conversationId);
    setActiveSubSection('messages');
  }, []);

  const handleLaunchLiveMeeting = useCallback((meetingId: string) => {
    setQueuedMeetingId(meetingId);
    setActiveSubSection('live_classes');
  }, []);

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const unreadMessageCount = useMemo(() => {
    if (!user) return 0;
    return conversations.filter((c) => {
      const m = memberStates[c.conversationId];
      return c.lastMessageSenderId !== user.uid && c.lastMessageAtMs > (m?.lastReadAtMs || 0);
    }).length;
  }, [conversations, memberStates, user]);

  const liveClassCount = useMemo(
    () => meetings.filter((m) => m.status === 'live').length,
    [meetings],
  );

  // Guest Mode Gate — Requires Real Authenticated SCARVEX Account
  if (isGuest || !user) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-white/10 bg-[#181818] p-8 text-center space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#292929] bg-[#181818]">
          <Lock className="h-7 w-7 text-[#FFFFFF]" />
        </div>
        <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#FFFFFF]">
          SCARVEX CONNECT
        </p>
        <h2 className="text-xl font-semibold text-white">
          Sign in to access Live Classes & Real-Time Messaging
        </h2>
        <p className="text-sm text-[#A1A1AA]">
          SCARVEX CONNECT uses verified Firebase accounts, end-to-end WebRTC live classrooms, and student safety protections. Guest sessions are local-only.
        </p>
        <button
          type="button"
          onClick={() => exitSession()}
          className="inline-flex items-center gap-2 rounded-xl bg-[#FFFFFF] px-5 py-2.5 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
        >
          <ShieldCheck className="h-4 w-4" />
          Sign In / Create Free SCARVEX Account
        </button>
      </div>
    );
  }

  if (bootstrapping || !myProfile || !myPermissions) {
    return (
      <div className="flex min-h-[55vh] flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#181818] p-8 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#D0D0D0]" />
        <p className="mt-3 text-sm font-medium text-white">Connecting to SCARVEX CONNECT...</p>
        {bootstrapError && <p className="mt-2 text-xs text-[#D0D0D0]">{bootstrapError}</p>}
      </div>
    );
  }

  const navTabs: Array<{
    id: ConnectSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'connect_dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'collab_hub', label: 'Collab Hub', icon: Library },
    { id: 'live_classes', label: 'Live Classes', icon: Video, badge: liveClassCount },
    { id: 'schedule_classes', label: 'Schedule', icon: Calendar },
    { id: 'messages', label: 'Messages', icon: MessageSquare, badge: unreadMessageCount },
    { id: 'groups', label: 'Groups', icon: Users },
    { id: 'communities', label: 'Communities', icon: Compass },
    { id: 'study_rooms', label: 'Study Rooms', icon: Timer },
    { id: 'people', label: 'People', icon: Radio },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadNotifCount },
    { id: 'my_profile', label: 'My Profile', icon: User },
    { id: 'profile_settings', label: 'Profile Settings', icon: Settings },
    { id: 'teacher_dashboard', label: 'Teacher Hub', icon: GraduationCap },
  ];

  return (
    <div className="space-y-5">
      {/* SCARVEX CONNECT Top Sub-Navigation with Smooth Cursor Horizontal Glide & Arrow Controls */}
      <nav
        aria-label="SCARVEX CONNECT Sections"
        className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 space-y-1.5"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            aria-label="Scroll sections left"
            disabled={!navScrollState.canLeft}
            onClick={() => nudgeNavRail(-1)}
            className="w-8 h-8 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] text-[var(--text-primary)] flex items-center justify-center shrink-0 transition-opacity disabled:opacity-25 disabled:pointer-events-none"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div
            ref={navRailRef}
            data-hscroll="true"
            onScroll={syncNavScrollState}
            onMouseMove={handleNavMouseMove}
            onMouseLeave={stopNavGlide}
            onPointerDown={() => {
              navPointerDownRef.current = true;
              stopNavGlide();
            }}
            onPointerUp={() => {
              navPointerDownRef.current = false;
            }}
            onPointerCancel={() => {
              navPointerDownRef.current = false;
            }}
            className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
          >
            {navTabs.map((tab) => {
              const active = activeSubSection === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={(e) => {
                    setActiveSubSection(tab.id);
                    stopNavGlide();
                    e.currentTarget.scrollIntoView({
                      behavior: 'smooth',
                      inline: 'center',
                      block: 'nearest',
                    });
                  }}
                  className={`relative flex shrink-0 items-center gap-1.5 rounded-xl min-h-[36px] px-3 text-xs font-medium border transition-colors whitespace-nowrap touch-manipulation ${
                    active
                      ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-[var(--text-primary)] font-semibold'
                      : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <tab.icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && tab.badge > 0 && (
                    <span
                      className={`ml-0.5 rounded px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums ${
                        active
                          ? 'bg-[var(--bg-canvas)]/15 text-[var(--bg-canvas)]'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-hairline)]'
                      }`}
                    >
                      {tab.badge > 99 ? '99+' : tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-label="Scroll sections right"
            disabled={!navScrollState.canRight}
            onClick={() => nudgeNavRail(1)}
            className="w-8 h-8 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] text-[var(--text-primary)] flex items-center justify-center shrink-0 transition-opacity disabled:opacity-25 disabled:pointer-events-none"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {navScrollState.thumbWidthPct < 99 && (
          <div
            aria-hidden="true"
            className="h-[2px] w-full rounded-full bg-[var(--border-hairline)] overflow-hidden"
          >
            <div
              className="h-full rounded-full bg-[var(--text-primary)] transition-[transform,width] duration-75"
              style={{
                width: `${navScrollState.thumbWidthPct}%`,
                transform: `translateX(${
                  navScrollState.progress *
                  ((100 - navScrollState.thumbWidthPct) / navScrollState.thumbWidthPct) *
                  100
                }%)`,
              }}
            />
          </div>
        )}
      </nav>

      {/* Active Sub-Section Content */}
      {(activeSubSection === 'connect_dashboard' ||
        activeSubSection === 'teacher_dashboard' ||
        activeSubSection === 'notifications') && (
        <ConnectDashboardsAndNotifsView
          section={activeSubSection}
          currentUserId={user.uid}
          myProfile={myProfile}
          myPermissions={myPermissions}
          onPermissionsChange={setMyPermissions}
          classrooms={classrooms}
          onRefreshClassrooms={refreshClassrooms}
          meetings={meetings}
          schedules={schedules}
          conversations={conversations}
          notifications={notifications}
          onNavigateSection={setActiveSubSection}
          onOpenConversation={handleOpenConversation}
          onLaunchLiveMeeting={handleLaunchLiveMeeting}
        />
      )}

      {activeSubSection === 'collab_hub' && (
        <ClassroomCollabHubView
          onOpenConnectSection={(target) => {
            if (target === 'live_rooms') setActiveSubSection('live_classes');
            else if (target === 'groups') setActiveSubSection('groups');
            else if (target === 'discussions') setActiveSubSection('communities');
            else setActiveSubSection('people');
          }}
        />
      )}

      {(activeSubSection === 'live_classes' || activeSubSection === 'schedule_classes') && (
        <ConnectLiveClassroomView
          mode={activeSubSection === 'schedule_classes' ? 'schedule' : 'live'}
          currentUserId={user.uid}
          myProfile={myProfile}
          myPermissions={myPermissions}
          meetings={meetings}
          schedules={schedules}
          classrooms={classrooms}
          initialJoinMeetingId={queuedMeetingId}
          onClearInitialJoin={() => {
            setQueuedMeetingId(null);
            onClearInitialMeetingId?.();
          }}
          wsConnected={wsConnected}
          wsSend={wsSend}
          wsSubscribe={wsSubscribe}
        />
      )}

      {activeSubSection === 'messages' && (
        <ConnectMessagingView
          currentUserId={user.uid}
          myProfile={myProfile}
          myPermissions={myPermissions}
          conversations={conversations}
          memberStates={memberStates}
          people={people}
          onlineUserIds={onlineUserIds}
          blockedUsers={blockedUsers}
          activeConversationId={activeConversationId}
          onSelectConversation={setActiveConversationId}
          typingByConversation={typingByConversation}
          onEmitTyping={handleEmitTyping}
          onLaunchLiveMeeting={handleLaunchLiveMeeting}
        />
      )}

      {(activeSubSection === 'groups' ||
        activeSubSection === 'study_rooms' ||
        activeSubSection === 'communities') && (
        <ConnectGroupsCommunitiesView
          section={activeSubSection}
          currentUserId={user.uid}
          myProfile={myProfile}
          myPermissions={myPermissions}
          classrooms={classrooms}
          onOpenConversation={handleOpenConversation}
          onLaunchLiveMeeting={handleLaunchLiveMeeting}
        />
      )}

      {activeSubSection === 'people' && (
        <ConnectPeopleView
          currentUserId={user.uid}
          myProfile={myProfile}
          myPermissions={myPermissions}
          people={people}
          loadingPeople={loadingPeople}
          onRefreshPeople={refreshPeople}
          onlineUserIds={onlineUserIds}
          conversations={conversations}
          blockedUsers={blockedUsers}
          onOpenConversation={handleOpenConversation}
        />
      )}

      {(activeSubSection === 'my_profile' || activeSubSection === 'profile_settings') && (
        <ConnectProfileView
          mode={activeSubSection}
          connectProfile={myProfile}
          permissions={myPermissions}
          isAdmin={isAdmin}
          blockedUsers={blockedUsers}
          onProfileUpdated={setMyProfile}
          onPermissionsUpdated={setMyPermissions}
          onSwitchMode={setActiveSubSection}
        />
      )}
    </div>
  );
};
