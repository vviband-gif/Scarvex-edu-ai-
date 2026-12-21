import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eraser,
  FileText,
  Hand,
  HelpCircle,
  Highlighter,
  Layers,
  LayoutGrid,
  Megaphone,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PenTool,
  PhoneOff,
  Play,
  Plus,
  Presentation,
  Radio,
  RotateCcw,
  Send,
  Shield,
  ShieldCheck,
  Smile,
  Sparkles,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  Video,
  VideoOff,
  Wifi,
  X,
} from 'lucide-react';
import {
  BreakoutRoom,
  ClassroomPoll,
  ClassroomQaItem,
  ClassroomRecord,
  ClassScheduleRecord,
  ConnectUserProfile,
  LiveChatItem,
  LiveMeetingRecord,
  LivePeerInfo,
  UserPermissionsRecord,
  WhiteboardStroke,
} from '../../types/connect';
import {
  createClassSchedule,
  createLiveMeetingDoc,
  fetchWebRtcConfig,
  recordMeetingAttendance,
  updateLiveMeetingStatus,
} from '../../lib/connectStore';
import { useStudy } from '../../context/StudyContext';
import { sanitizeAvatarUrl } from '../../lib/safeUrl';

interface FloatingReaction {
  id: string;
  displayName: string;
  emoji: string;
  leftPct: number;
}

interface PresentationState {
  active: boolean;
  presenterId: string;
  presenterName: string;
  title: string;
  slides: string[];
  currentSlide: number;
}

interface MeetingReportData {
  meetingId: string;
  title: string;
  startedAtMs: number;
  endedAtMs: number;
  durationSec: number;
  totalParticipants: number;
  totalChatMessages: number;
  totalPolls: number;
  totalQuestions: number;
  attendees: Array<{
    userId: string;
    displayName: string;
    joinedAtMs: number;
    leftAtMs: number;
    durationSec: number;
    handRaises: number;
    chatCount: number;
    status: 'present' | 'late' | 'left_early';
  }>;
}

interface ConnectLiveClassroomViewProps {
  mode: 'live' | 'schedule';
  currentUserId: string;
  myProfile: ConnectUserProfile;
  myPermissions: UserPermissionsRecord;
  meetings: LiveMeetingRecord[];
  schedules: ClassScheduleRecord[];
  classrooms: ClassroomRecord[];
  initialJoinMeetingId?: string | null;
  onClearInitialJoin?: () => void;
  wsConnected: boolean;
  wsSend: (payload: Record<string, unknown>) => boolean;
  wsSubscribe: (listener: (msg: Record<string, unknown>) => void) => () => void;
}

const VideoTile: React.FC<{
  stream: MediaStream | null;
  muted?: boolean;
  mirrored?: boolean;
  displayName: string;
  avatarUrl?: string;
  role: 'host' | 'co_host' | 'participant';
  audioEnabled: boolean;
  videoEnabled: boolean;
  handRaised: boolean;
  screenSharing?: boolean;
  isSelf?: boolean;
  large?: boolean;
  spotlight?: boolean;
}> = ({
  stream,
  muted,
  mirrored,
  displayName,
  avatarUrl,
  role,
  audioEnabled,
  videoEnabled,
  handRaised,
  screenSharing,
  isSelf,
  large,
  spotlight,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [trackTick, setTrackTick] = useState(0);

  // Re-evaluate live video state whenever tracks are added, removed, unmuted, or ended
  useEffect(() => {
    if (!stream) return;
    const bump = () => setTrackTick((t) => t + 1);
    stream.addEventListener('addtrack', bump);
    stream.addEventListener('removetrack', bump);
    const tracks = stream.getVideoTracks();
    tracks.forEach((tr) => {
      tr.addEventListener('unmute', bump);
      tr.addEventListener('mute', bump);
      tr.addEventListener('ended', bump);
    });
    return () => {
      stream.removeEventListener('addtrack', bump);
      stream.removeEventListener('removetrack', bump);
      tracks.forEach((tr) => {
        tr.removeEventListener('unmute', bump);
        tr.removeEventListener('mute', bump);
        tr.removeEventListener('ended', bump);
      });
    };
  }, [stream]);

  const hasLiveVideoTrack = useMemo(() => {
    void trackTick;
    if (!stream) return false;
    const liveTracks = stream
      .getVideoTracks()
      .filter((t) => t.readyState === 'live' && t.enabled);
    if (liveTracks.length === 0) return false;
    return Boolean(videoEnabled || screenSharing);
  }, [stream, videoEnabled, screenSharing, trackTick]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (stream) {
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      const tryPlay = () => {
        el.play().catch(() => {
          // Autoplay policy fallback for unmuted remote streams if needed
        });
      };
      tryPlay();
      el.onloadedmetadata = tryPlay;
    } else {
      el.srcObject = null;
      el.onloadedmetadata = null;
    }
  }, [stream, hasLiveVideoTrack, screenSharing]);

  const handleFullscreen = () => {
    const target = videoRef.current || containerRef.current;
    if (!target) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      target.requestFullscreen?.().catch(() => {});
    }
  };

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden rounded-2xl border ${
        spotlight ? 'border-[#292929] bg-black min-h-[320px] sm:min-h-[440px]' : 'border-white/10 bg-[#181818]'
      } ${!spotlight && (large ? 'min-h-[300px] sm:min-h-[380px]' : 'aspect-video')}`}
    >
      {/* Keep <video> mounted (never display:none) so remote audio & newly arriving screen frames start instantly */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        className={`h-full w-full ${screenSharing || spotlight ? 'object-contain bg-black' : 'object-cover'} ${
          mirrored && !screenSharing && !spotlight ? '-scale-x-100' : ''
        } ${hasLiveVideoTrack ? 'opacity-100' : 'pointer-events-none absolute inset-0 opacity-0'}`}
      />

      {!hasLiveVideoTrack && (
        <div className="flex h-full w-full flex-col items-center justify-center bg-[#181818] p-4">
          {sanitizeAvatarUrl(avatarUrl) ? (
            <img
              src={sanitizeAvatarUrl(avatarUrl)}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="h-16 w-16 rounded-full object-cover ring-2 ring-white/10"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#222222] text-lg font-semibold text-white ring-2 ring-[#292929]">
              {displayName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <p className="mt-2.5 text-xs text-[#A1A1AA]">
            {screenSharing ? 'Connecting shared screen…' : 'Camera off'}
          </p>
        </div>
      )}

      {/* Top Status Icons */}
      <div className="absolute right-2.5 top-2.5 flex items-center gap-1.5">
        {(screenSharing || spotlight) && hasLiveVideoTrack && (
          <button
            type="button"
            onClick={handleFullscreen}
            title="Toggle fullscreen"
            className="rounded-lg bg-black/65 px-2 py-1 text-[11px] font-medium text-[#FFFFFF] hover:bg-black/85"
          >
            Fullscreen
          </button>
        )}
        {handRaised && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-[#303030] px-2 py-1 text-[11px] font-medium text-black">
            <Hand className="h-3 w-3" />
            Raised
          </span>
        )}
        <span
          className={`flex h-7 w-7 items-center justify-center rounded-lg ${
            audioEnabled ? 'bg-black/50 text-white' : 'bg-[#303030] text-white'
          }`}
        >
          {audioEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
        </span>
      </div>

      {/* Bottom Nameplate */}
      <div className="absolute bottom-2.5 left-2.5 flex items-center gap-2 rounded-lg bg-black/65 px-2.5 py-1 text-xs">
        <span className="font-medium text-white">
          {displayName}
          {isSelf ? ' (You)' : ''}
        </span>
        {role !== 'participant' && (
          <span className="text-[10px] font-mono uppercase text-[#FFFFFF]">
            {role === 'host' ? 'Host' : 'Co-Host'}
          </span>
        )}
        {screenSharing && (
          <span className="text-[10px] font-mono text-[#FFFFFF]">Sharing Screen</span>
        )}
      </div>
    </div>
  );
};

export const ConnectLiveClassroomView: React.FC<ConnectLiveClassroomViewProps> = ({
  mode,
  currentUserId,
  myProfile,
  myPermissions,
  meetings,
  schedules,
  classrooms,
  initialJoinMeetingId,
  onClearInitialJoin,
  wsConnected,
  wsSend,
  wsSubscribe,
}) => {
  const { saveNote } = useStudy();

  // Lobby & Scheduler State
  const [joinCodeInput, setJoinCodeInput] = useState(initialJoinMeetingId || '');
  const [instantTitle, setInstantTitle] = useState('');
  const [instantSubject, setInstantSubject] = useState('General Studies');
  const [instantWaitingRoom, setInstantWaitingRoom] = useState(true);
  const [prejoinAudio, setPrejoinAudio] = useState(true);
  const [prejoinVideo, setPrejoinVideo] = useState(true);
  const [creatingMeeting, setCreatingMeeting] = useState(false);

  // Schedule Class Form
  const [schedTitle, setSchedTitle] = useState('');
  const [schedSubject, setSchedSubject] = useState('Mathematics');
  const [schedClassroomId, setSchedClassroomId] = useState('');
  const [schedDate, setSchedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [schedTime, setSchedTime] = useState('16:00');
  const [schedDuration, setSchedDuration] = useState(45);
  const [schedRecurring, setSchedRecurring] = useState(false);
  const [schedWaitingRoom, setSchedWaitingRoom] = useState(true);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err' | 'info'; text: string } | null>(null);

  // Active Room State
  const [activeMeeting, setActiveMeeting] = useState<LiveMeetingRecord | null>(null);
  const [selfStatus, setSelfStatus] = useState<'admitted' | 'waiting'>('admitted');
  const [selfRole, setSelfRole] = useState<'host' | 'co_host' | 'participant'>('participant');
  const [peers, setPeers] = useState<LivePeerInfo[]>([]);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [screenSharing, setScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [startedAtMs, setStartedAtMs] = useState<number>(Date.now());
  const [elapsedSec, setElapsedSec] = useState(0);
  const [rttMs, setRttMs] = useState<number | null>(null);

  // Recording Consent State (Strictly OFF by default)
  const [recordingActive, setRecordingActive] = useState(false);
  const [recordingNotice, setRecordingNotice] = useState<string | null>(null);
  const [recordingConsented, setRecordingConsented] = useState<boolean | null>(null);

  // Collaboration: Chat, Whiteboard, Polls, Q&A, Breakout Rooms, Presentation, Notes
  const [rightTab, setRightTab] = useState<'participants' | 'chat' | 'polls' | 'breakout' | 'notes'>('chat');
  const [chatItems, setChatItems] = useState<LiveChatItem[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [sendAsAnnouncement, setSendAsAnnouncement] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [showReactionTray, setShowReactionTray] = useState(false);

  // Whiteboard
  const [showWhiteboard, setShowWhiteboard] = useState(false);
  const [wbStrokes, setWbStrokes] = useState<WhiteboardStroke[]>([]);
  const [wbTool, setWbTool] = useState<'pen' | 'highlighter' | 'eraser'>('pen');
  const [wbColor, setWbColor] = useState('#FFFFFF');
  const [wbWidth, setWbWidth] = useState(3);
  const wbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<WhiteboardStroke | null>(null);

  // Presentation
  const [presentation, setPresentation] = useState<PresentationState>({
    active: false,
    presenterId: '',
    presenterName: '',
    title: '',
    slides: [],
    currentSlide: 0,
  });
  const [showSlideModal, setShowSlideModal] = useState(false);
  const [slideTitleInput, setSlideTitleInput] = useState('Lesson Slides');
  const [slideContentInput, setSlideContentInput] = useState(
    'Slide 1: Welcome & Learning Objectives\n- Understand core concepts\n- Practice problem solving\n---\nSlide 2: Key Formula & Examples\nWrite your equations or summary points here.\n---\nSlide 3: Quick Knowledge Check\nOpen the Polls tab to answer!',
  );

  // Polls & Q&A
  const [polls, setPolls] = useState<ClassroomPoll[]>([]);
  const [qaItems, setQaItems] = useState<ClassroomQaItem[]>([]);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionsText, setPollOptionsText] = useState('Option A\nOption B\nOption C');
  const [qaInput, setQaInput] = useState('');
  const [qaReplyDrafts, setQaReplyDrafts] = useState<Record<string, string>>({});

  // Breakout Rooms
  const [breakoutRooms, setBreakoutRooms] = useState<BreakoutRoom[]>([]);
  const [newBreakoutName, setNewBreakoutName] = useState('');
  const [newBreakoutTopic, setNewBreakoutTopic] = useState('');

  // Personal Class Notes
  const [classNotes, setClassNotes] = useState('');
  const [savedNoteMsg, setSavedNoteMsg] = useState<string | null>(null);

  // Meeting Report Modal
  const [reportModal, setReportModal] = useState<MeetingReportData | null>(null);

  // WebRTC Refs
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const remoteTracksRef = useRef<Map<string, Map<string, MediaStreamTrack>>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const makingOfferRef = useRef<Set<string>>(new Set());
  const iceServersRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);
  const joinedAtRef = useRef<number>(Date.now());
  const activeMeetingRef = useRef<LiveMeetingRecord | null>(null);

  useEffect(() => {
    activeMeetingRef.current = activeMeeting;
  }, [activeMeeting]);

  const isHostOrCoHost =
    selfRole === 'host' || selfRole === 'co_host' || myPermissions.role === 'admin';

  const selfPeer = useMemo(
    () => peers.find((p) => p.userId === currentUserId) || null,
    [peers, currentUserId],
  );
  const currentBreakoutId = selfPeer?.breakoutRoomId || 'main';

  const closeAllPeerConnections = useCallback(() => {
    for (const pc of pcsRef.current.values()) {
      try {
        pc.close();
      } catch {
        // ignore
      }
    }
    pcsRef.current.clear();
    remoteTracksRef.current.clear();
    pendingIceRef.current.clear();
    makingOfferRef.current.clear();
    setRemoteStreams({});
  }, []);

  const stopLocalMedia = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    setLocalStream(null);
    setScreenSharing(false);
  }, []);

  // Helper to rebuild a peer's MediaStream from its active received audio/video tracks
  const publishRemotePeerStream = useCallback((remoteUid: string) => {
    const trackMap = remoteTracksRef.current.get(remoteUid);
    if (!trackMap) return;
    const liveTracks = Array.from(trackMap.values()).filter((t) => t.readyState === 'live');
    const freshStream = new MediaStream(liveTracks);
    setRemoteStreams((prev) => ({ ...prev, [remoteUid]: freshStream }));
  }, []);

  // Safely send an SDP renegotiation offer to an existing peer (used when screen share starts/stops)
  const renegotiatePeer = useCallback(
    async (remoteUid: string, pc: RTCPeerConnection) => {
      if (pc.signalingState === 'closed' || makingOfferRef.current.has(remoteUid)) return;
      makingOfferRef.current.add(remoteUid);
      try {
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        if (pc.signalingState !== 'stable') return;
        await pc.setLocalDescription(offer);
        wsSend({
          type: 'webrtc:offer',
          targetUserId: remoteUid,
          payload: pc.localDescription ?? offer,
        });
      } catch {
        // non-fatal glare or state transition; next peer sync will reconcile
      } finally {
        makingOfferRef.current.delete(remoteUid);
      }
    },
    [wsSend],
  );

  // Bind local audio & active video (preferring active screen share) onto an existing peer's transceivers
  const attachLocalTracksToPeer = useCallback(async (pc: RTCPeerConnection) => {
    const activeAudioTrack =
      localStreamRef.current?.getAudioTracks().find((t) => t.readyState === 'live') || null;
    const activeScreenTrack =
      screenStreamRef.current?.getVideoTracks().find((t) => t.readyState === 'live') || null;
    const activeCamTrack =
      localStreamRef.current?.getVideoTracks().find((t) => t.readyState === 'live') || null;
    const activeVideoTrack = activeScreenTrack || activeCamTrack;

    const transceivers = pc.getTransceivers();
    const audioTr = transceivers.find(
      (tr) => tr.receiver?.track?.kind === 'audio' || tr.sender?.track?.kind === 'audio',
    );
    const videoTr = transceivers.find(
      (tr) => tr.receiver?.track?.kind === 'video' || tr.sender?.track?.kind === 'video',
    );

    if (audioTr) {
      if (audioTr.direction !== 'sendrecv') {
        audioTr.direction = 'sendrecv';
      }
      if (activeAudioTrack && audioTr.sender.track !== activeAudioTrack) {
        await audioTr.sender.replaceTrack(activeAudioTrack).catch(() => {});
      }
    } else if (activeAudioTrack) {
      pc.addTrack(activeAudioTrack, localStreamRef.current || new MediaStream([activeAudioTrack]));
    }

    if (videoTr) {
      if (videoTr.direction !== 'sendrecv') {
        videoTr.direction = 'sendrecv';
      }
      if (activeVideoTrack && videoTr.sender.track !== activeVideoTrack) {
        await videoTr.sender.replaceTrack(activeVideoTrack).catch(() => {});
      }
    } else if (activeVideoTrack) {
      const videoSource = activeScreenTrack
        ? screenStreamRef.current || new MediaStream([activeVideoTrack])
        : localStreamRef.current || new MediaStream([activeVideoTrack]);
      pc.addTrack(activeVideoTrack, videoSource);
    }
  }, []);

  // Create or get RTCPeerConnection for a remote peer
  const getOrCreatePeerConnection = useCallback(
    (remoteUid: string, isInitiator = false): RTCPeerConnection => {
      const existing = pcsRef.current.get(remoteUid);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });

      // Only pre-create audio & video transceivers on the initiator side so Unified Plan
      // never creates duplicate unassociated m-lines when the answerer calls setRemoteDescription.
      if (isInitiator) {
        const activeAudioTrack =
          localStreamRef.current?.getAudioTracks().find((t) => t.readyState === 'live') || null;
        const activeScreenTrack =
          screenStreamRef.current?.getVideoTracks().find((t) => t.readyState === 'live') || null;
        const activeCamTrack =
          localStreamRef.current?.getVideoTracks().find((t) => t.readyState === 'live') || null;
        const activeVideoTrack = activeScreenTrack || activeCamTrack;

        const outboundStream = new MediaStream();
        if (activeAudioTrack) {
          outboundStream.addTrack(activeAudioTrack);
          pc.addTrack(activeAudioTrack, outboundStream);
        } else {
          pc.addTransceiver('audio', { direction: 'sendrecv' });
        }

        if (activeVideoTrack) {
          outboundStream.addTrack(activeVideoTrack);
          pc.addTrack(activeVideoTrack, outboundStream);
        } else {
          pc.addTransceiver('video', { direction: 'sendrecv' });
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          wsSend({
            type: 'webrtc:ice-candidate',
            targetUserId: remoteUid,
            payload: ev.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (ev) => {
        const track = ev.track;
        if (!track) return;
        let map = remoteTracksRef.current.get(remoteUid);
        if (!map) {
          map = new Map<string, MediaStreamTrack>();
          remoteTracksRef.current.set(remoteUid, map);
        }
        map.set(track.kind, track);
        publishRemotePeerStream(remoteUid);

        track.onunmute = () => publishRemotePeerStream(remoteUid);
        track.onended = () => {
          const cur = remoteTracksRef.current.get(remoteUid);
          if (cur && cur.get(track.kind)?.id === track.id) {
            cur.delete(track.kind);
            publishRemotePeerStream(remoteUid);
          }
        };
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          pcsRef.current.delete(remoteUid);
          remoteTracksRef.current.delete(remoteUid);
          pendingIceRef.current.delete(remoteUid);
          makingOfferRef.current.delete(remoteUid);
          setRemoteStreams((prev) => {
            const copy = { ...prev };
            delete copy[remoteUid];
            return copy;
          });
        }
      };

      pcsRef.current.set(remoteUid, pc);
      return pc;
    },
    [publishRemotePeerStream, wsSend],
  );

  // Synchronize WebRTC peer mesh with admitted peers in the same breakout room
  const syncWebRtcMesh = useCallback(
    async (allPeers: LivePeerInfo[], myStatus: 'admitted' | 'waiting') => {
      if (myStatus !== 'admitted') {
        closeAllPeerConnections();
        return;
      }
      const me = allPeers.find((p) => p.userId === currentUserId);
      const myRoom = me?.breakoutRoomId || 'main';
      const targetPeers = allPeers.filter(
        (p) =>
          p.userId !== currentUserId &&
          p.status === 'admitted' &&
          (p.breakoutRoomId || 'main') === myRoom,
      );
      const targetIds = new Set(targetPeers.map((p) => p.userId));

      // Close connections to peers who left or switched breakout rooms
      for (const [uid, pc] of pcsRef.current.entries()) {
        if (!targetIds.has(uid)) {
          pc.close();
          pcsRef.current.delete(uid);
          remoteTracksRef.current.delete(uid);
          pendingIceRef.current.delete(uid);
          makingOfferRef.current.delete(uid);
          setRemoteStreams((prev) => {
            const copy = { ...prev };
            delete copy[uid];
            return copy;
          });
        }
      }

      // Deterministic initiator avoids WebRTC offer glare on initial connection
      for (const remote of targetPeers) {
        if (!pcsRef.current.has(remote.userId) && currentUserId < remote.userId) {
          const pc = getOrCreatePeerConnection(remote.userId, true);
          await renegotiatePeer(remote.userId, pc);
        }
      }
    },
    [closeAllPeerConnections, currentUserId, getOrCreatePeerConnection, renegotiatePeer],
  );

  // Join a live classroom session
  const joinLiveClassroom = useCallback(
    async (meeting: LiveMeetingRecord) => {
      setBanner(null);
      setMediaNotice(null);
      setRecordingActive(false);
      setRecordingNotice(null);
      setRecordingConsented(null);

      try {
        const rtcCfg = await fetchWebRtcConfig();
        iceServersRef.current = rtcCfg.iceServers;
      } catch {
        // fallback STUN
      }

      // Acquire real camera/microphone stream via WebRTC getUserMedia
      let acquiredAudio = prejoinAudio;
      let acquiredVideo = prejoinVideo;
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
          });
          stream.getAudioTracks().forEach((t) => {
            t.enabled = prejoinAudio;
          });
          stream.getVideoTracks().forEach((t) => {
            t.enabled = prejoinVideo;
          });
          localStreamRef.current = stream;
          setLocalStream(stream);
        } catch {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
            audioOnly.getAudioTracks().forEach((t) => {
              t.enabled = prejoinAudio;
            });
            localStreamRef.current = audioOnly;
            setLocalStream(audioOnly);
            acquiredVideo = false;
            setMediaNotice('Camera unavailable on this device — joined with audio only.');
          } catch {
            acquiredAudio = false;
            acquiredVideo = false;
            setMediaNotice(
              'No camera or microphone permission granted — joined in listen & chat mode. You can still view streams, whiteboard, and polls.',
            );
          }
        }
      } else {
        acquiredAudio = false;
        acquiredVideo = false;
        setMediaNotice('Browser media capture is unavailable — joined in viewer & chat mode.');
      }

      setAudioEnabled(acquiredAudio);
      setVideoEnabled(acquiredVideo);
      setActiveMeeting(meeting);
      joinedAtRef.current = Date.now();
      setStartedAtMs(Date.now());
      setElapsedSec(0);

      const isHost =
        meeting.hostId === currentUserId ||
        meeting.coHostIds.includes(currentUserId) ||
        myPermissions.role === 'admin';

      wsSend({
        type: 'room:join',
        meetingId: meeting.meetingId,
        title: meeting.title,
        hostId: meeting.hostId,
        isHost,
        waitingRoomEnabled: meeting.waitingRoomEnabled,
        displayName: myProfile.fullName,
        avatarUrl: myProfile.avatarUrl,
        audioEnabled: acquiredAudio,
        videoEnabled: acquiredVideo,
      });
    },
    [currentUserId, myPermissions.role, myProfile.avatarUrl, myProfile.fullName, prejoinAudio, prejoinVideo, wsSend],
  );

  // Auto-join from deep link (?meeting=SCX-...) or Messages launch
  useEffect(() => {
    if (!initialJoinMeetingId || activeMeeting) return;
    const code = initialJoinMeetingId.trim().toUpperCase();
    const match = meetings.find((m) => m.meetingId === code);
    if (match) {
      joinLiveClassroom(match);
      onClearInitialJoin?.();
    } else if (/^SCX-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) {
      setJoinCodeInput(code);
    }
  }, [initialJoinMeetingId, meetings, activeMeeting, joinLiveClassroom, onClearInitialJoin]);

  // Leave current room cleanly & save attendance
  const leaveClassroom = useCallback(
    async (endedByHost = false) => {
      const m = activeMeetingRef.current;
      if (m) {
        const now = Date.now();
        const durationSec = Math.max(1, Math.round((now - joinedAtRef.current) / 1000));
        await recordMeetingAttendance({
          meetingId: m.meetingId,
          classroomId: m.classroomId || '',
          userId: currentUserId,
          displayName: myProfile.fullName,
          joinedAtMs: joinedAtRef.current,
          leftAtMs: now,
          durationSec,
          status: durationSec >= 60 ? 'present' : 'left_early',
        });
      }
      if (!endedByHost) {
        wsSend({ type: 'room:leave' });
      }
      closeAllPeerConnections();
      stopLocalMedia();
      setActiveMeeting(null);
      setPeers([]);
      setChatItems([]);
      setWbStrokes([]);
      setPolls([]);
      setQaItems([]);
      setBreakoutRooms([]);
      setShowWhiteboard(false);
    },
    [closeAllPeerConnections, currentUserId, myProfile.fullName, stopLocalMedia, wsSend],
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (activeMeetingRef.current) {
        wsSend({ type: 'room:leave' });
      }
      closeAllPeerConnections();
      stopLocalMedia();
    };
  }, [closeAllPeerConnections, stopLocalMedia, wsSend]);

  // Subscribe to WebSocket signaling & classroom events
  useEffect(() => {
    const unsub = wsSubscribe(async (msg) => {
      const type = String(msg.type || '');

      if (type === 'net:pong') {
        const sent = Number(msg.clientSentMs) || 0;
        if (sent > 0) setRttMs(Math.max(1, Date.now() - sent));
        return;
      }

      if (!activeMeetingRef.current) return;

      if (type === 'room:state') {
        const nextStatus = (msg.selfStatus as 'admitted' | 'waiting') || 'admitted';
        const nextRole = (msg.selfRole as 'host' | 'co_host' | 'participant') || 'participant';
        const nextPeers = Array.isArray(msg.peers) ? (msg.peers as LivePeerInfo[]) : [];
        setSelfStatus(nextStatus);
        setSelfRole(nextRole);
        setPeers(nextPeers);
        setWbStrokes(Array.isArray(msg.whiteboardStrokes) ? (msg.whiteboardStrokes as WhiteboardStroke[]) : []);
        setPolls(Array.isArray(msg.polls) ? (msg.polls as ClassroomPoll[]) : []);
        setQaItems(Array.isArray(msg.qaItems) ? (msg.qaItems as ClassroomQaItem[]) : []);
        setChatItems(Array.isArray(msg.chatHistory) ? (msg.chatHistory as LiveChatItem[]) : []);
        setBreakoutRooms(Array.isArray(msg.breakoutRooms) ? (msg.breakoutRooms as BreakoutRoom[]) : []);
        if (msg.presentation && typeof msg.presentation === 'object') {
          setPresentation(msg.presentation as PresentationState);
        }
        setRecordingActive(Boolean(msg.recordingActive));
        if (typeof msg.startedAtMs === 'number') setStartedAtMs(msg.startedAtMs);
        await syncWebRtcMesh(nextPeers, nextStatus);
        return;
      }

      if (type === 'room:admitted') {
        const nextPeers = Array.isArray(msg.peers) ? (msg.peers as LivePeerInfo[]) : [];
        setSelfStatus('admitted');
        setPeers(nextPeers);
        setWbStrokes(Array.isArray(msg.whiteboardStrokes) ? (msg.whiteboardStrokes as WhiteboardStroke[]) : []);
        setPolls(Array.isArray(msg.polls) ? (msg.polls as ClassroomPoll[]) : []);
        setQaItems(Array.isArray(msg.qaItems) ? (msg.qaItems as ClassroomQaItem[]) : []);
        setChatItems(Array.isArray(msg.chatHistory) ? (msg.chatHistory as LiveChatItem[]) : []);
        setBreakoutRooms(Array.isArray(msg.breakoutRooms) ? (msg.breakoutRooms as BreakoutRoom[]) : []);
        if (msg.presentation && typeof msg.presentation === 'object') {
          setPresentation(msg.presentation as PresentationState);
        }
        await syncWebRtcMesh(nextPeers, 'admitted');
        return;
      }

      if (type === 'room:peer_joined' || type === 'room:peer_left' || type === 'room:peers_updated') {
        const nextPeers = Array.isArray(msg.peers) ? (msg.peers as LivePeerInfo[]) : [];
        setPeers(nextPeers);
        const me = nextPeers.find((p) => p.userId === currentUserId);
        if (me) setSelfRole(me.role);
        await syncWebRtcMesh(nextPeers, me?.status || selfStatus);
        return;
      }

      if (type === 'room:removed') {
        setBanner({ kind: 'err', text: String(msg.reason || 'You were removed from the classroom.') });
        await leaveClassroom(true);
        return;
      }

      if (type === 'room:force_mute') {
        if (localStreamRef.current) {
          localStreamRef.current.getAudioTracks().forEach((t) => {
            t.enabled = false;
          });
        }
        setAudioEnabled(false);
        setMediaNotice(`Your microphone was muted by ${String(msg.byName || 'the host')}.`);
        return;
      }

      if (type === 'webrtc:offer') {
        const fromUid = String(msg.fromUserId || '');
        const offer = msg.payload as RTCSessionDescriptionInit;
        if (!fromUid || !offer) return;
        try {
          const pc = getOrCreatePeerConnection(fromUid, false);
          // Perfect Negotiation: polite peer (currentUserId > fromUid) rolls back on offer glare
          const offerCollision =
            makingOfferRef.current.has(fromUid) || pc.signalingState !== 'stable';
          const isPolite = currentUserId > fromUid;
          if (offerCollision) {
            if (!isPolite) return;
            await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
          }
          await pc.setRemoteDescription(new RTCSessionDescription(offer));
          // Attach local mic/cam/screen tracks onto the offer's matched transceivers before answering
          await attachLocalTracksToPeer(pc);
          // Flush any ICE candidates that arrived before remoteDescription was ready
          const queued = pendingIceRef.current.get(fromUid) || [];
          pendingIceRef.current.delete(fromUid);
          for (const cand of queued) {
            await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          wsSend({
            type: 'webrtc:answer',
            targetUserId: fromUid,
            payload: pc.localDescription ?? answer,
          });
        } catch {
          // ignore stale offer
        }
        return;
      }

      if (type === 'webrtc:answer') {
        const fromUid = String(msg.fromUserId || '');
        const answer = msg.payload as RTCSessionDescriptionInit;
        const pc = pcsRef.current.get(fromUid);
        if (pc && answer && pc.signalingState === 'have-local-offer') {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(answer));
            const queued = pendingIceRef.current.get(fromUid) || [];
            pendingIceRef.current.delete(fromUid);
            for (const cand of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
          } catch {
            // ignore
          }
        }
        return;
      }

      if (type === 'webrtc:ice-candidate') {
        const fromUid = String(msg.fromUserId || '');
        const candidate = msg.payload as RTCIceCandidateInit;
        if (!fromUid || !candidate) return;
        const pc = pcsRef.current.get(fromUid);
        if (pc && pc.remoteDescription) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } catch {
            // ignore
          }
        } else {
          const list = pendingIceRef.current.get(fromUid) || [];
          list.push(candidate);
          pendingIceRef.current.set(fromUid, list.slice(-50));
        }
        return;
      }

      if (type === 'room:chat' && msg.item) {
        setChatItems((prev) => [...prev.slice(-199), msg.item as LiveChatItem]);
        return;
      }

      if (type === 'room:safety_warning') {
        setMediaNotice(String(msg.reason || 'Message blocked by safety filter.'));
        return;
      }

      if (type === 'room:reaction') {
        const rx: FloatingReaction = {
          id: String(msg.id || Date.now()),
          displayName: String(msg.displayName || 'Learner'),
          emoji: String(msg.emoji || '👍'),
          leftPct: 12 + Math.floor(Math.random() * 76),
        };
        setFloatingReactions((prev) => [...prev, rx]);
        window.setTimeout(() => {
          setFloatingReactions((prev) => prev.filter((item) => item.id !== rx.id));
        }, 3200);
        return;
      }

      if (type === 'whiteboard:stroke' && msg.stroke) {
        const s = msg.stroke as WhiteboardStroke;
        setWbStrokes((prev) => (prev.some((x) => x.id === s.id) ? prev : [...prev, s]));
        return;
      }

      if (type === 'whiteboard:cleared') {
        setWbStrokes([]);
        return;
      }

      if (type === 'whiteboard:sync' && Array.isArray(msg.strokes)) {
        setWbStrokes(msg.strokes as WhiteboardStroke[]);
        return;
      }

      if (type === 'presentation:sync' && msg.presentation) {
        setPresentation(msg.presentation as PresentationState);
        return;
      }

      if (type === 'polls:sync' && Array.isArray(msg.polls)) {
        setPolls(msg.polls as ClassroomPoll[]);
        return;
      }

      if (type === 'qa:sync' && Array.isArray(msg.qaItems)) {
        setQaItems(msg.qaItems as ClassroomQaItem[]);
        return;
      }

      if (type === 'breakout:sync') {
        if (Array.isArray(msg.breakoutRooms)) {
          setBreakoutRooms(msg.breakoutRooms as BreakoutRoom[]);
        }
        if (Array.isArray(msg.peers)) {
          const nextPeers = msg.peers as LivePeerInfo[];
          setPeers(nextPeers);
          await syncWebRtcMesh(nextPeers, selfStatus);
        }
        return;
      }

      if (type === 'recording:status') {
        const active = Boolean(msg.active);
        setRecordingActive(active);
        setRecordingNotice(String(msg.notice || ''));
        setRecordingConsented(active ? null : false);
        return;
      }

      if (type === 'room:ended') {
        const report = msg.report as MeetingReportData | undefined;
        if (report) {
          setReportModal(report);
        }
        setBanner({
          kind: 'info',
          text: `Classroom session ended by ${String(msg.byName || 'the host')}. Attendance report generated.`,
        });
        await leaveClassroom(true);
      }
    });
    return () => unsub();
  }, [attachLocalTracksToPeer, currentUserId, getOrCreatePeerConnection, leaveClassroom, selfStatus, syncWebRtcMesh, wsSend, wsSubscribe]);

  // Elapsed timer + Network RTT probe while inside a live room
  useEffect(() => {
    if (!activeMeeting) return;
    const secTimer = window.setInterval(() => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000)));
    }, 1000);
    const pingTimer = window.setInterval(() => {
      wsSend({ type: 'net:ping', clientSentMs: Date.now() });
    }, 6000);
    wsSend({ type: 'net:ping', clientSentMs: Date.now() });
    return () => {
      window.clearInterval(secTimer);
      window.clearInterval(pingTimer);
    };
  }, [activeMeeting, startedAtMs, wsSend]);

  // Auto-rejoin room if WebSocket reconnects mid-session
  useEffect(() => {
    if (wsConnected && activeMeeting) {
      wsSend({
        type: 'room:join',
        meetingId: activeMeeting.meetingId,
        title: activeMeeting.title,
        hostId: activeMeeting.hostId,
        isHost: activeMeeting.hostId === currentUserId || myPermissions.role === 'admin',
        waitingRoomEnabled: activeMeeting.waitingRoomEnabled,
        displayName: myProfile.fullName,
        avatarUrl: myProfile.avatarUrl,
        audioEnabled,
        videoEnabled,
        screenSharing,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsConnected]);

  // Render Whiteboard canvas whenever strokes change
  useEffect(() => {
    if (!showWhiteboard) return;
    const canvas = wbCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#0A0A0A';
    ctx.fillRect(0, 0, w, h);

    // Subtle dot grid
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    for (let x = 24; x < w; x += 28) {
      for (let y = 24; y < h; y += 28) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }

    for (const stroke of wbStrokes) {
      if (stroke.points.length < 2) continue;
      ctx.save();
      ctx.beginPath();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = stroke.tool === 'highlighter' ? stroke.width * 3.5 : stroke.tool === 'eraser' ? stroke.width * 5 : stroke.width;
      ctx.strokeStyle = stroke.tool === 'eraser' ? '#0A0A0A' : stroke.color;
      ctx.globalAlpha = stroke.tool === 'highlighter' ? 0.35 : 1;
      ctx.moveTo(stroke.points[0].x * w, stroke.points[0].y * h);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x * w, stroke.points[i].y * h);
      }
      ctx.stroke();
      ctx.restore();
    }
  }, [wbStrokes, showWhiteboard]);

  const handleWbPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = wbCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const stroke: WhiteboardStroke = {
      id: `st_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      authorId: currentUserId,
      color: wbColor,
      width: wbWidth,
      tool: wbTool,
      points: [{ x, y }],
    };
    activeStrokeRef.current = stroke;
    setWbStrokes((prev) => [...prev, stroke]);
  };

  const handleWbPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStrokeRef.current || !wbCanvasRef.current) return;
    const rect = wbCanvasRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    activeStrokeRef.current.points.push({ x, y });
    const updated = { ...activeStrokeRef.current, points: [...activeStrokeRef.current.points] };
    setWbStrokes((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };

  const handleWbPointerUp = () => {
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (finished && finished.points.length > 1) {
      wsSend({ type: 'whiteboard:stroke', stroke: finished });
    }
  };

  // Controls
  const toggleMic = () => {
    const next = !audioEnabled;
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = next;
      });
    }
    setAudioEnabled(next);
    wsSend({ type: 'media:state', audioEnabled: next });
  };

  const toggleCamera = () => {
    const next = !videoEnabled;
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((t) => {
        t.enabled = next;
      });
    }
    setVideoEnabled(next);
    wsSend({ type: 'media:state', videoEnabled: next });
  };

  // Replace or attach an outbound video track across ALL connected peers and renegotiate cleanly
  const publishVideoTrackToAllPeers = useCallback(
    async (nextTrack: MediaStreamTrack | null, sourceStream: MediaStream | null) => {
      for (const [remoteUid, pc] of pcsRef.current.entries()) {
        if (pc.signalingState === 'closed') continue;
        try {
          const videoTransceiver = pc
            .getTransceivers()
            .find(
              (tr) =>
                tr.receiver?.track?.kind === 'video' ||
                tr.sender?.track?.kind === 'video',
            );

          if (videoTransceiver) {
            const hadTrack = Boolean(videoTransceiver.sender.track);
            await videoTransceiver.sender.replaceTrack(nextTrack);
            const needsSendDirection =
              videoTransceiver.direction !== 'sendrecv' ||
              !videoTransceiver.currentDirection?.includes('send');
            if (nextTrack && (needsSendDirection || !hadTrack)) {
              videoTransceiver.direction = 'sendrecv';
              await renegotiatePeer(remoteUid, pc);
            }
          } else if (nextTrack) {
            const streamToBind = sourceStream || new MediaStream([nextTrack]);
            pc.addTrack(nextTrack, streamToBind);
            await renegotiatePeer(remoteUid, pc);
          }
        } catch {
          // attempt renegotiation fallback
          if (nextTrack) {
            await renegotiatePeer(remoteUid, pc);
          }
        }
      }
    },
    [renegotiatePeer],
  );

  const stopActiveScreenShare = useCallback(async () => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      screenStreamRef.current = null;
    }
    const camTrack =
      localStreamRef.current?.getVideoTracks().find((t) => t.readyState === 'live') || null;
    await publishVideoTrackToAllPeers(camTrack, localStreamRef.current);
    setLocalStream(localStreamRef.current);
    setScreenSharing(false);
    wsSend({ type: 'media:state', screenSharing: false });
  }, [publishVideoTrackToAllPeers, wsSend]);

  const toggleScreenShare = async () => {
    if (screenSharing) {
      await stopActiveScreenShare();
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      setMediaNotice('Screen sharing is not supported in this browser.');
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 24, max: 30 },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) {
        setMediaNotice('No video track returned from screen capture.');
        return;
      }

      if ('contentHint' in screenTrack) {
        try {
          screenTrack.contentHint = 'detail';
        } catch {
          // ignore unsupported hint
        }
      }

      screenStreamRef.current = displayStream;
      await publishVideoTrackToAllPeers(screenTrack, displayStream);

      setLocalStream(displayStream);
      setScreenSharing(true);
      wsSend({ type: 'media:state', screenSharing: true });

      screenTrack.onended = () => {
        void stopActiveScreenShare();
      };
    } catch {
      setMediaNotice('Screen sharing was cancelled.');
    }
  };

  const handleEndMeetingForAll = async () => {
    if (!activeMeeting || !isHostOrCoHost) return;
    wsSend({ type: 'room:end' });
    await updateLiveMeetingStatus(activeMeeting.meetingId, 'ended').catch(() => {});
  };

  const handleCreateInstantClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingMeeting) return;
    setCreatingMeeting(true);
    setBanner(null);
    try {
      const created = await createLiveMeetingDoc({
        hostId: currentUserId,
        hostName: myProfile.fullName,
        title: instantTitle.trim() || `${instantSubject} Live Session`,
        subject: instantSubject,
        description: 'Instant live classroom created on SCARVEX CONNECT.',
        scheduledStartAtMs: Date.now(),
        durationMin: 60,
        waitingRoomEnabled: instantWaitingRoom,
        status: 'live',
      });
      setInstantTitle('');
      await joinLiveClassroom(created);
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to start live classroom.',
      });
    } finally {
      setCreatingMeeting(false);
    }
  };

  const handleScheduleClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedTitle.trim() || creatingMeeting) return;
    setCreatingMeeting(true);
    setBanner(null);
    try {
      const startMs = new Date(`${schedDate}T${schedTime}:00`).getTime() || Date.now();
      const meeting = await createLiveMeetingDoc({
        hostId: currentUserId,
        hostName: myProfile.fullName,
        classroomId: schedClassroomId,
        title: schedTitle.trim(),
        subject: schedSubject,
        description: `Scheduled ${schedRecurring ? 'recurring ' : ''}live class`,
        scheduledStartAtMs: startMs,
        durationMin: schedDuration,
        waitingRoomEnabled: schedWaitingRoom,
        status: 'scheduled',
      });

      await createClassSchedule({
        classroomId: schedClassroomId,
        meetingId: meeting.meetingId,
        teacherId: currentUserId,
        teacherName: myProfile.fullName,
        title: schedTitle.trim(),
        subject: schedSubject,
        dateIso: schedDate,
        startTime: schedTime,
        durationMin: schedDuration,
        recurring: schedRecurring,
      });

      setSchedTitle('');
      setBanner({
        kind: 'ok',
        text: `Scheduled "${meeting.title}" with Meeting ID ${meeting.meetingId}. Share the ID or start it anytime.`,
      });
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to schedule class.',
      });
    } finally {
      setCreatingMeeting(false);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCodeInput
      .trim()
      .replace(/^.*meeting=/i, '')
      .split('&')[0]
      .toUpperCase();
    if (!/^SCX-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(cleaned)) {
      setBanner({ kind: 'err', text: 'Enter a valid SCARVEX Meeting ID (format: SCX-XXXX-XXXX).' });
      return;
    }
    const existing = meetings.find((m) => m.meetingId === cleaned);
    if (existing) {
      await joinLiveClassroom(existing);
    } else {
      await joinLiveClassroom({
        meetingId: cleaned,
        classroomId: '',
        hostId: '',
        hostName: 'Host',
        coHostIds: [],
        title: `Live Classroom ${cleaned}`,
        subject: 'Live Session',
        description: '',
        scheduledStartAtMs: Date.now(),
        durationMin: 60,
        waitingRoomEnabled: false,
        recordingEnabled: false,
        recordingConsentRequired: true,
        allowStudentVideo: true,
        allowStudentAudio: true,
        allowScreenShare: true,
        status: 'live',
      });
    }
  };

  const copyMeetingLink = async (meetingId: string) => {
    const link = `${window.location.origin}${window.location.pathname}?meeting=${meetingId}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setMediaNotice(`Invite link: ${link}`);
    }
  };

  const exportReportCsv = (report: MeetingReportData) => {
    const header = 'Display Name,User ID,Duration (sec),Hand Raises,Chat Messages,Status\n';
    const rows = report.attendees
      .map(
        (a) =>
          `"${a.displayName.replace(/"/g, '""')}",${a.userId},${a.durationSec},${a.handRaises},${a.chatCount},${a.status}`,
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${report.meetingId}_attendance_report.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const formatTimer = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  };

  const networkLabel =
    rttMs === null
      ? wsConnected
        ? 'Connected'
        : 'Reconnecting…'
      : rttMs < 80
        ? `Excellent · ${rttMs}ms`
        : rttMs < 180
          ? `Good · ${rttMs}ms`
          : `Fair · ${rttMs}ms`;

  // ============================================================================
  // ACTIVE LIVE VIDEO CLASSROOM VIEW
  // ============================================================================
  if (activeMeeting) {
    const waitingPeers = peers.filter((p) => p.status === 'waiting');
    const admittedInRoom = peers.filter(
      (p) =>
        p.status === 'admitted' &&
        (p.breakoutRoomId || 'main') === currentBreakoutId,
    );
    const remoteAdmitted = admittedInRoom.filter((p) => p.userId !== currentUserId);
    const visibleChat = chatItems.filter(
      (c) => c.isAnnouncement || c.breakoutRoomId === 'all' || c.breakoutRoomId === currentBreakoutId,
    );

    if (selfStatus === 'waiting') {
      return (
        <div className="flex min-h-[540px] flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#181818] p-8 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#292929] bg-[#181818]">
            <Shield className="h-8 w-8 text-[#FFFFFF]" />
          </div>
          <h2 className="mt-5 text-xl font-semibold text-white">Waiting Room</h2>
          <p className="mt-2 max-w-md text-sm text-[#A1A1AA]">
            You have requested to join <strong className="text-white">{activeMeeting.title}</strong> ({activeMeeting.meetingId}). Please wait while the host admits you.
          </p>
          <p className="mt-4 text-xs font-mono text-[#A1A1AA]">
            Connection: {networkLabel}
          </p>
          <button
            type="button"
            onClick={() => leaveClassroom(false)}
            className="mt-6 rounded-xl border border-white/15 bg-[#222222] px-5 py-2.5 text-xs font-medium text-[#FFFFFF] hover:bg-white/10"
          >
            Leave Waiting Room
          </button>
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-3">
        {/* Classroom Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#181818] px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#222222] text-[#FFFFFF]">
              <Radio className="h-4 w-4 animate-pulse" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-sm font-semibold text-white">{activeMeeting.title}</h2>
                {currentBreakoutId !== 'main' && (
                  <span className="text-xs font-mono text-[#FFFFFF]">
                    · {breakoutRooms.find((b) => b.id === currentBreakoutId)?.name || 'Breakout'}
                  </span>
                )}
              </div>
              <p className="text-[11px] font-mono tabular-nums text-[#A1A1AA]">
                {activeMeeting.meetingId} · {formatTimer(elapsedSec)} · {admittedInRoom.length} in room ·{' '}
                <span className={wsConnected ? 'text-[#D0D0D0]' : 'text-[#D0D0D0]'}>
                  {networkLabel}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {recordingActive && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-[#181818] px-2.5 py-1 text-xs font-medium text-[#FFFFFF]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#FFFFFF]" />
                Recording Consent Active
              </span>
            )}
            <button
              type="button"
              onClick={() => copyMeetingLink(activeMeeting.meetingId)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#222222] px-3 py-1.5 text-xs text-[#FFFFFF] hover:border-white/20"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-[#D0D0D0]" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedLink ? 'Invite Link Copied' : activeMeeting.meetingId}
            </button>
            <button
              type="button"
              onClick={() => leaveClassroom(false)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-3.5 py-1.5 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
            >
              <PhoneOff className="h-3.5 w-3.5" />
              Leave
            </button>
            {isHostOrCoHost && (
              <button
                type="button"
                onClick={handleEndMeetingForAll}
                className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] hover:bg-[#222222]"
              >
                End for All
              </button>
            )}
          </div>
        </header>

        {/* Explicit Recording Consent Banner (Triggered only when host enables recording) */}
        {recordingActive && recordingConsented === null && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#292929] bg-[#181818] px-4 py-3 text-xs text-[#FFFFFF]">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[#D0D0D0] shrink-0" />
              <span>
                {recordingNotice ||
                  'Host has requested session recording. Recording is off by default; confirm your consent or keep camera/mic muted.'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setRecordingConsented(true);
                  wsSend({ type: 'recording:consent', consented: true });
                }}
                className="rounded-lg bg-[#FFFFFF] px-3 py-1.5 font-medium text-[#000000] hover:bg-[#E4E4E7]"
              >
                I Consent
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecordingConsented(false);
                  wsSend({ type: 'recording:consent', consented: false });
                  if (audioEnabled) toggleMic();
                  if (videoEnabled) toggleCamera();
                }}
                className="rounded-lg border border-white/20 px-3 py-1.5 text-[#FFFFFF] hover:bg-white/10"
              >
                Decline & Mute Media
              </button>
            </div>
          </div>
        )}

        {mediaNotice && (
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#181818] px-4 py-2 text-xs text-[#D0D0D0]">
            <span>{mediaNotice}</span>
            <button type="button" onClick={() => setMediaNotice(null)} className="text-[#A1A1AA] hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Main Classroom Grid + Sidebar */}
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-[1fr_360px]">
          {/* Left Stage: Video Grid / Presentation / Whiteboard + Controls */}
          <div className="flex flex-col gap-3">
            <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#111111] p-3">
              {/* Floating Emoji Reactions */}
              <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 h-32 overflow-hidden">
                {floatingReactions.map((rx) => (
                  <div
                    key={rx.id}
                    style={{ left: `${rx.leftPct}%` }}
                    className="absolute bottom-2 animate-bounce rounded-xl bg-black/70 px-2.5 py-1 text-sm"
                  >
                    <span>{rx.emoji}</span>{' '}
                    <span className="text-[11px] text-[#FFFFFF]">{rx.displayName.split(' ')[0]}</span>
                  </div>
                ))}
              </div>

              {/* Interactive Whiteboard Overlay */}
              {showWhiteboard ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#181818] px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'pen', icon: PenTool, label: 'Pen' },
                          { id: 'highlighter', icon: Highlighter, label: 'Highlight' },
                          { id: 'eraser', icon: Eraser, label: 'Eraser' },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setWbTool(t.id)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs ${
                            wbTool === t.id
                              ? 'bg-[#FFFFFF] text-[#000000] font-semibold'
                              : 'text-[#A1A1AA] hover:bg-[#222222] hover:text-[#FFFFFF]'
                          }`}
                        >
                          <t.icon className="h-3.5 w-3.5" />
                          {t.label}
                        </button>
                      ))}
                      <div className="mx-1 h-4 w-px bg-[#303030]" />
                      {['#FFFFFF', '#D0D0D0', '#808080', '#303030', '#000000'].map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setWbColor(c)}
                          style={{ backgroundColor: c }}
                          className={`h-5 w-5 rounded-full border-2 ${
                            wbColor === c ? 'border-[#FFFFFF] scale-110' : 'border-[#292929]'
                          }`}
                        />
                      ))}
                      <input
                        type="range"
                        min={2}
                        max={12}
                        value={wbWidth}
                        onChange={(e) => setWbWidth(Number(e.target.value))}
                        className="ml-2 w-16 accent-[#FFFFFF]"
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => wsSend({ type: 'whiteboard:undo' })}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-xs text-[#D0D0D0] hover:bg-white/5"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Undo
                      </button>
                      {isHostOrCoHost && (
                        <button
                          type="button"
                          onClick={() => wsSend({ type: 'whiteboard:clear' })}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#292929] px-2.5 py-1 text-xs text-[#FFFFFF] hover:bg-[#222222]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Clear
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowWhiteboard(false)}
                        className="rounded-lg bg-white/10 px-2.5 py-1 text-xs text-white hover:bg-white/20"
                      >
                        Back to Video
                      </button>
                    </div>
                  </div>
                  <canvas
                    ref={wbCanvasRef}
                    width={1000}
                    height={520}
                    onPointerDown={handleWbPointerDown}
                    onPointerMove={handleWbPointerMove}
                    onPointerUp={handleWbPointerUp}
                    onPointerLeave={handleWbPointerUp}
                    className="h-[380px] sm:h-[440px] w-full cursor-crosshair touch-none rounded-xl border border-white/10"
                  />
                </div>
              ) : presentation.active && presentation.slides.length > 0 ? (
                /* Presentation Slide Stage */
                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#181818] px-4 py-2 text-xs">
                    <span className="font-medium text-white">
                      {presentation.title} · Presented by {presentation.presenterName}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[#A1A1AA]">
                        Slide {presentation.currentSlide + 1} / {presentation.slides.length}
                      </span>
                      {(presentation.presenterId === currentUserId || isHostOrCoHost) && (
                        <>
                          <button
                            type="button"
                            disabled={presentation.currentSlide <= 0}
                            onClick={() =>
                              wsSend({
                                type: 'presentation:update',
                                active: true,
                                title: presentation.title,
                                slides: presentation.slides,
                                currentSlide: Math.max(0, presentation.currentSlide - 1),
                              })
                            }
                            className="rounded-lg border border-white/10 px-2 py-1 text-[#FFFFFF] disabled:opacity-40"
                          >
                            Prev
                          </button>
                          <button
                            type="button"
                            disabled={presentation.currentSlide >= presentation.slides.length - 1}
                            onClick={() =>
                              wsSend({
                                type: 'presentation:update',
                                active: true,
                                title: presentation.title,
                                slides: presentation.slides,
                                currentSlide: Math.min(
                                  presentation.slides.length - 1,
                                  presentation.currentSlide + 1,
                                ),
                              })
                            }
                            className="rounded-lg border border-white/10 px-2 py-1 text-[#FFFFFF] disabled:opacity-40"
                          >
                            Next
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              wsSend({
                                type: 'presentation:update',
                                active: false,
                                slides: [],
                                currentSlide: 0,
                              })
                            }
                            className="rounded-lg bg-[#FFFFFF] px-2.5 py-1 text-[#000000]"
                          >
                            Stop Slides
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex min-h-[300px] items-center justify-center rounded-2xl border border-[#292929] bg-[#181818] p-8">
                    <div className="max-w-2xl whitespace-pre-wrap text-base leading-relaxed text-[#FFFFFF]">
                      {presentation.slides[presentation.currentSlide]}
                    </div>
                  </div>

                  {/* Mini Video Strip beneath Slides */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <VideoTile
                      stream={localStream}
                      muted
                      mirrored={!screenSharing}
                      displayName={myProfile.fullName}
                      avatarUrl={myProfile.avatarUrl}
                      role={selfRole}
                      audioEnabled={audioEnabled}
                      videoEnabled={videoEnabled}
                      handRaised={handRaised}
                      screenSharing={screenSharing}
                      isSelf
                    />
                    {remoteAdmitted.map((peer) => (
                      <VideoTile
                        key={peer.userId}
                        stream={remoteStreams[peer.userId] || null}
                        displayName={peer.displayName}
                        avatarUrl={peer.avatarUrl}
                        role={peer.role}
                        audioEnabled={peer.audioEnabled}
                        videoEnabled={peer.videoEnabled}
                        handRaised={peer.handRaised}
                        screenSharing={peer.screenSharing}
                      />
                    ))}
                  </div>
                </div>
              ) : (() => {
                // Dedicated Shared Screen Spotlight whenever self or any remote peer is sharing screen
                const remoteSharer = remoteAdmitted.find((p) => p.screenSharing) || null;
                const activeSharerIsSelf = screenSharing && !remoteSharer;

                if (remoteSharer || activeSharerIsSelf) {
                  return (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-[#292929] bg-[#181818] px-3.5 py-2 text-xs">
                        <div className="flex items-center gap-2 text-[#FFFFFF]">
                          <MonitorUp className="h-4 w-4 text-[#D0D0D0] shrink-0" />
                          <span className="font-medium">
                            {activeSharerIsSelf
                              ? 'You are sharing your screen with everyone in the room'
                              : `${remoteSharer?.displayName} is sharing their screen`}
                          </span>
                        </div>
                        {activeSharerIsSelf && (
                          <button
                            type="button"
                            onClick={() => void stopActiveScreenShare()}
                            className="rounded-lg bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#000000] hover:bg-[#E4E4E7]"
                          >
                            Stop Sharing
                          </button>
                        )}
                      </div>

                      {activeSharerIsSelf ? (
                        <VideoTile
                          stream={localStream}
                          muted
                          mirrored={false}
                          displayName={myProfile.fullName}
                          avatarUrl={myProfile.avatarUrl}
                          role={selfRole}
                          audioEnabled={audioEnabled}
                          videoEnabled={videoEnabled}
                          handRaised={handRaised}
                          screenSharing
                          isSelf
                          spotlight
                        />
                      ) : remoteSharer ? (
                        <VideoTile
                          key={`spot_${remoteSharer.userId}`}
                          stream={remoteStreams[remoteSharer.userId] || null}
                          displayName={remoteSharer.displayName}
                          avatarUrl={remoteSharer.avatarUrl}
                          role={remoteSharer.role}
                          audioEnabled={remoteSharer.audioEnabled}
                          videoEnabled={remoteSharer.videoEnabled}
                          handRaised={remoteSharer.handRaised}
                          screenSharing
                          spotlight
                        />
                      ) : null}

                      {/* Participant Strip beneath Shared Screen */}
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {!activeSharerIsSelf && (
                          <VideoTile
                            stream={localStream}
                            muted
                            mirrored={!screenSharing}
                            displayName={myProfile.fullName}
                            avatarUrl={myProfile.avatarUrl}
                            role={selfRole}
                            audioEnabled={audioEnabled}
                            videoEnabled={videoEnabled}
                            handRaised={handRaised}
                            screenSharing={screenSharing}
                            isSelf
                          />
                        )}
                        {remoteAdmitted
                          .filter((p) => p.userId !== remoteSharer?.userId)
                          .map((peer) => (
                            <VideoTile
                              key={peer.userId}
                              stream={remoteStreams[peer.userId] || null}
                              displayName={peer.displayName}
                              avatarUrl={peer.avatarUrl}
                              role={peer.role}
                              audioEnabled={peer.audioEnabled}
                              videoEnabled={peer.videoEnabled}
                              handRaised={peer.handRaised}
                              screenSharing={peer.screenSharing}
                            />
                          ))}
                      </div>
                    </div>
                  );
                }

                /* Standard WebRTC Video Grid */
                return (
                  <div
                    className={`grid gap-3 ${
                      remoteAdmitted.length === 0
                        ? 'grid-cols-1'
                        : remoteAdmitted.length === 1
                          ? 'grid-cols-1 md:grid-cols-2'
                          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                    }`}
                  >
                    <VideoTile
                      stream={localStream}
                      muted
                      mirrored={!screenSharing}
                      displayName={myProfile.fullName}
                      avatarUrl={myProfile.avatarUrl}
                      role={selfRole}
                      audioEnabled={audioEnabled}
                      videoEnabled={videoEnabled}
                      handRaised={handRaised}
                      screenSharing={screenSharing}
                      isSelf
                      large={remoteAdmitted.length === 0}
                    />
                    {remoteAdmitted.map((peer) => (
                      <VideoTile
                        key={peer.userId}
                        stream={remoteStreams[peer.userId] || null}
                        displayName={peer.displayName}
                        avatarUrl={peer.avatarUrl}
                        role={peer.role}
                        audioEnabled={peer.audioEnabled}
                        videoEnabled={peer.videoEnabled}
                        handRaised={peer.handRaised}
                        screenSharing={peer.screenSharing}
                      />
                    ))}
                  </div>
                );
              })()}
            </div>

            {/* Bottom Control Bar */}
            <div className="relative flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#181818] px-3 py-3">
              <button
                type="button"
                onClick={toggleMic}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
                  audioEnabled
                    ? 'border border-white/10 bg-[#222222] text-white hover:bg-[#303030]'
                    : 'bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7]'
                }`}
              >
                {audioEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                {audioEnabled ? 'Mute' : 'Unmute'}
              </button>

              <button
                type="button"
                onClick={toggleCamera}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
                  videoEnabled
                    ? 'border border-white/10 bg-[#222222] text-white hover:bg-[#303030]'
                    : 'bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7]'
                }`}
              >
                {videoEnabled ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
                {videoEnabled ? 'Camera' : 'Start Cam'}
              </button>

              <button
                type="button"
                onClick={toggleScreenShare}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
                  screenSharing
                    ? 'bg-[#FFFFFF] text-[#000000]'
                    : 'border border-white/10 bg-[#222222] text-[#FFFFFF] hover:text-white'
                }`}
              >
                <MonitorUp className="h-4 w-4" />
                {screenSharing ? 'Stop Share' : 'Share Screen'}
              </button>

              <button
                type="button"
                onClick={() => setShowSlideModal(true)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
                  presentation.active
                    ? 'bg-[#FFFFFF] text-[#000000]'
                    : 'border border-white/10 bg-[#222222] text-[#FFFFFF] hover:text-white'
                }`}
              >
                <Presentation className="h-4 w-4" />
                Slides
              </button>

              <button
                type="button"
                onClick={() => setShowWhiteboard((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
                  showWhiteboard
                    ? 'bg-[#FFFFFF] text-[#000000]'
                    : 'border border-white/10 bg-[#222222] text-[#FFFFFF] hover:text-white'
                }`}
              >
                <PenTool className="h-4 w-4" />
                Whiteboard
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !handRaised;
                  setHandRaised(next);
                  wsSend({ type: 'room:hand', raised: next });
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
                  handRaised
                    ? 'bg-[#FFFFFF] text-black'
                    : 'border border-white/10 bg-[#222222] text-[#FFFFFF] hover:text-white'
                }`}
              >
                <Hand className="h-4 w-4" />
                {handRaised ? 'Lower Hand' : 'Raise Hand'}
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowReactionTray((s) => !s)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#222222] px-3.5 py-2 text-xs font-medium text-[#FFFFFF] hover:text-white"
                >
                  <Smile className="h-4 w-4" />
                  React
                </button>
                {showReactionTray && (
                  <div className="absolute bottom-12 left-1/2 z-30 flex -translate-x-1/2 gap-1 rounded-xl border border-white/10 bg-[#222222] p-1.5 shadow-xl">
                    {['👍', '👏', '🔥', '💡', '❤️', '🎉'].map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => {
                          wsSend({ type: 'room:reaction', emoji: em });
                          setShowReactionTray(false);
                        }}
                        className="rounded-lg p-1.5 text-base hover:bg-white/10"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {isHostOrCoHost && (
                <button
                  type="button"
                  onClick={() =>
                    wsSend({ type: 'recording:toggle', enable: !recordingActive })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
                    recordingActive
                      ? 'bg-[#222222] border border-[#808080] text-[#FFFFFF]'
                      : 'border border-white/10 bg-[#222222] text-[#D0D0D0] hover:text-white'
                  }`}
                >
                  <Radio className="h-4 w-4" />
                  {recordingActive ? 'Stop Rec Notice' : 'Request Rec'}
                </button>
              )}
            </div>
          </div>

          {/* Right Classroom Sidebar */}
          <aside className="flex h-[560px] xl:h-auto xl:max-h-[680px] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#181818]">
            {/* Tabs */}
            <div className="grid grid-cols-5 border-b border-white/10 bg-[#181818] p-1 text-[11px]">
              {(
                [
                  { id: 'chat', label: 'Chat', icon: MessageSquare },
                  { id: 'participants', label: `People (${peers.length})`, icon: Users },
                  { id: 'polls', label: 'Polls', icon: BarChart3 },
                  { id: 'breakout', label: 'Rooms', icon: Layers },
                  { id: 'notes', label: 'Notes', icon: FileText },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setRightTab(t.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 font-medium transition-colors ${
                    rightTab === t.id
                      ? 'bg-[#FFFFFF] text-[#000000]'
                      : 'text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  <t.icon className="h-3.5 w-3.5" />
                  <span className="truncate text-[10px]">{t.label}</span>
                </button>
              ))}
            </div>

            {/* Tab Content */}
            <div className="flex-1 overflow-y-auto p-3">
              {/* 1. LIVE CHAT & ANNOUNCEMENTS */}
              {rightTab === 'chat' && (
                <div className="flex h-full flex-col">
                  <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
                    {visibleChat.length === 0 ? (
                      <p className="py-8 text-center text-xs text-[#A1A1AA]">
                        Live classroom chat is ready. Ask questions or post teacher announcements.
                      </p>
                    ) : (
                      visibleChat.map((c) => (
                        <div
                          key={c.id}
                          className={`rounded-xl p-2.5 text-xs ${
                            c.isAnnouncement
                              ? 'border border-[#292929] bg-[#181818] text-white'
                              : c.senderId === currentUserId
                                ? 'bg-[#222222] text-[#FFFFFF]'
                                : 'border border-white/10 bg-[#222222] text-[#FFFFFF]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[10px] text-[#A1A1AA]">
                            <span className="font-semibold text-[#FFFFFF]">
                              {c.isAnnouncement && '📣 '}
                              {c.senderName}
                            </span>
                            <span className="font-mono">
                              {new Date(c.createdAtMs).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <p className="mt-1 whitespace-pre-wrap leading-relaxed">{c.text}</p>
                        </div>
                      ))
                    )}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!chatInput.trim()) return;
                      wsSend({
                        type: 'room:chat',
                        text: chatInput.trim(),
                        isAnnouncement: sendAsAnnouncement && isHostOrCoHost,
                      });
                      setChatInput('');
                      setSendAsAnnouncement(false);
                    }}
                    className="mt-3 space-y-2 border-t border-white/10 pt-2.5"
                  >
                    {isHostOrCoHost && (
                      <label className="flex items-center gap-2 text-[11px] text-[#A1A1AA] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sendAsAnnouncement}
                          onChange={(e) => setSendAsAnnouncement(e.target.checked)}
                          className="accent-[#D0D0D0]"
                        />
                        <Megaphone className="h-3 w-3 text-[#FFFFFF]" />
                        Broadcast as Teacher Announcement (all rooms)
                      </label>
                    )}
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="Write a classroom message..."
                        className="flex-1 rounded-xl border border-white/10 bg-[#222222] px-3 py-2 text-xs text-white placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!chatInput.trim()}
                        className="rounded-xl bg-[#FFFFFF] px-3 py-2 text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40"
                      >
                        <Send className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* 2. PARTICIPANTS & WAITING ROOM */}
              {rightTab === 'participants' && (
                <div className="space-y-4">
                  {isHostOrCoHost && (
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-mono uppercase text-[#A1A1AA]">
                        Host Controls
                      </span>
                      <button
                        type="button"
                        onClick={() => wsSend({ type: 'room:mute_all' })}
                        className="rounded-lg border border-white/10 bg-[#222222] px-2.5 py-1 text-[11px] text-[#FFFFFF] hover:border-white/20"
                      >
                        Mute All Students
                      </button>
                    </div>
                  )}

                  {isHostOrCoHost && waitingPeers.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-[#292929] bg-[#181818] p-3">
                      <p className="text-xs font-medium text-[#FFFFFF]">
                        Waiting Room ({waitingPeers.length})
                      </p>
                      {waitingPeers.map((wp) => (
                        <div key={wp.userId} className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate text-white">{wp.displayName}</span>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => wsSend({ type: 'room:admit', targetUserId: wp.userId })}
                              className="rounded-lg bg-[#FFFFFF] px-2 py-1 text-[11px] text-[#000000]"
                            >
                              Admit
                            </button>
                            <button
                              type="button"
                              onClick={() => wsSend({ type: 'room:kick', targetUserId: wp.userId })}
                              className="rounded-lg bg-[#303030] px-2 py-1 text-[11px] text-white"
                            >
                              Deny
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2">
                    {peers
                      .filter((p) => p.status === 'admitted')
                      .map((p) => (
                        <div
                          key={p.userId}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#222222] px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-white">
                              {p.displayName}
                              {p.userId === currentUserId ? ' (You)' : ''}
                            </p>
                            <p className="text-[10px] font-mono text-[#A1A1AA]">
                              {p.role === 'host' ? 'Host' : p.role === 'co_host' ? 'Co-Host' : 'Participant'}
                              {p.handRaised ? ' · ✋ Hand Raised' : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            {isHostOrCoHost && p.userId !== currentUserId && (
                              <>
                                <button
                                  type="button"
                                  title="Mute participant"
                                  onClick={() => wsSend({ type: 'room:mute_peer', targetUserId: p.userId })}
                                  className="rounded p-1 text-[#A1A1AA] hover:bg-white/10 hover:text-white"
                                >
                                  <MicOff className="h-3.5 w-3.5" />
                                </button>
                                {selfRole === 'host' && (
                                  <button
                                    type="button"
                                    title="Toggle Co-Host"
                                    onClick={() =>
                                      wsSend({ type: 'room:promote_cohost', targetUserId: p.userId })
                                    }
                                    className="rounded p-1 text-[#A1A1AA] hover:bg-white/10 hover:text-[#FFFFFF]"
                                  >
                                    <UserCheck className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  title="Remove from class"
                                  onClick={() => wsSend({ type: 'room:kick', targetUserId: p.userId })}
                                  className="rounded p-1 text-[#A1A1AA] hover:bg-white/10 hover:text-[#FFFFFF]"
                                >
                                  <UserMinus className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* 3. POLLS & Q&A */}
              {rightTab === 'polls' && (
                <div className="space-y-4">
                  {isHostOrCoHost && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const opts = pollOptionsText
                          .split('\n')
                          .map((o) => o.trim())
                          .filter(Boolean);
                        if (!pollQuestion.trim() || opts.length < 2) return;
                        wsSend({ type: 'poll:create', question: pollQuestion.trim(), options: opts });
                        setPollQuestion('');
                      }}
                      className="space-y-2 rounded-xl border border-white/10 bg-[#222222] p-3"
                    >
                      <p className="text-xs font-medium text-white">Launch Live Poll</p>
                      <input
                        type="text"
                        value={pollQuestion}
                        onChange={(e) => setPollQuestion(e.target.value)}
                        placeholder="Poll question..."
                        className="w-full rounded-lg border border-white/10 bg-[#111111] px-2.5 py-1.5 text-xs text-white"
                      />
                      <textarea
                        rows={3}
                        value={pollOptionsText}
                        onChange={(e) => setPollOptionsText(e.target.value)}
                        placeholder="One option per line"
                        className="w-full rounded-lg border border-white/10 bg-[#111111] px-2.5 py-1.5 text-xs text-white"
                      />
                      <button
                        type="submit"
                        className="w-full rounded-lg bg-[#FFFFFF] py-1.5 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
                      >
                        Create Poll
                      </button>
                    </form>
                  )}

                  {polls.map((poll) => {
                    const totalVotes = poll.options.reduce((sum, o) => sum + o.votes.length, 0);
                    return (
                      <div key={poll.id} className="space-y-2 rounded-xl border border-white/10 bg-[#222222] p-3">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-white">{poll.question}</p>
                          {isHostOrCoHost && !poll.closed && (
                            <button
                              type="button"
                              onClick={() => wsSend({ type: 'poll:close', pollId: poll.id })}
                              className="text-[10px] text-[#D0D0D0] hover:underline"
                            >
                              Close
                            </button>
                          )}
                        </div>
                        <div className="space-y-1.5">
                          {poll.options.map((opt) => {
                            const pct = totalVotes > 0 ? Math.round((opt.votes.length / totalVotes) * 100) : 0;
                            const voted = opt.votes.includes(currentUserId);
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={poll.closed}
                                onClick={() =>
                                  wsSend({ type: 'poll:vote', pollId: poll.id, optionId: opt.id })
                                }
                                className={`relative w-full overflow-hidden rounded-lg border px-2.5 py-1.5 text-left text-xs ${
                                  voted
                                    ? 'border-[#FFFFFF] bg-[#181818] text-white'
                                    : 'border-white/10 bg-[#111111] text-[#D0D0D0]'
                                }`}
                              >
                                <div
                                  style={{ width: `${pct}%` }}
                                  className="pointer-events-none absolute inset-y-0 left-0 bg-[#222222]"
                                />
                                <div className="relative flex items-center justify-between">
                                  <span>{opt.text}</span>
                                  <span className="font-mono text-[10px] tabular-nums">
                                    {pct}% ({opt.votes.length})
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}

                  {/* Q&A Section */}
                  <div className="border-t border-white/10 pt-3 space-y-2.5">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      <HelpCircle className="h-3.5 w-3.5 text-[#FFFFFF]" />
                      Classroom Q&A
                    </p>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!qaInput.trim()) return;
                        wsSend({ type: 'qa:ask', question: qaInput.trim() });
                        setQaInput('');
                      }}
                      className="flex gap-1.5"
                    >
                      <input
                        type="text"
                        value={qaInput}
                        onChange={(e) => setQaInput(e.target.value)}
                        placeholder="Ask the teacher a question..."
                        className="flex-1 rounded-lg border border-white/10 bg-[#111111] px-2.5 py-1.5 text-xs text-white"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#000000]"
                      >
                        Ask
                      </button>
                    </form>

                    {qaItems.map((qa) => (
                      <div key={qa.id} className="space-y-1.5 rounded-xl border border-white/10 bg-[#222222] p-2.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-medium text-white">{qa.question}</p>
                            <p className="text-[10px] text-[#A1A1AA]">by {qa.authorName}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => wsSend({ type: 'qa:upvote', qaId: qa.id })}
                            className="rounded-lg border border-white/10 px-2 py-0.5 font-mono text-[10px] text-[#D0D0D0] hover:border-[#FFFFFF]"
                          >
                            ▲ {qa.upvotes.length}
                          </button>
                        </div>
                        {qa.answered && qa.answerText ? (
                          <div className="rounded-lg bg-[#181818] px-2.5 py-1.5 text-[11px] text-[#FFFFFF]">
                            <CheckCircle2 className="mr-1 inline h-3 w-3" />
                            {qa.answerText}
                          </div>
                        ) : isHostOrCoHost ? (
                          <div className="flex gap-1">
                            <input
                              type="text"
                              value={qaReplyDrafts[qa.id] || ''}
                              onChange={(e) =>
                                setQaReplyDrafts((prev) => ({ ...prev, [qa.id]: e.target.value }))
                              }
                              placeholder="Write official answer..."
                              className="flex-1 rounded-lg border border-white/10 bg-[#111111] px-2 py-1 text-[11px] text-white"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const ans = (qaReplyDrafts[qa.id] || '').trim();
                                if (!ans) return;
                                wsSend({ type: 'qa:answer', qaId: qa.id, answerText: ans });
                              }}
                              className="rounded-lg bg-[#FFFFFF] px-2 py-1 text-[11px] text-[#000000]"
                            >
                              Answer
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 4. BREAKOUT ROOMS WITH TEACHER SUPERVISION */}
              {rightTab === 'breakout' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#222222] p-3 text-xs">
                    <div>
                      <p className="font-medium text-white">Main Classroom</p>
                      <p className="text-[11px] text-[#A1A1AA]">
                        {currentBreakoutId === 'main' ? 'Currently here' : 'Return to main hall'}
                      </p>
                    </div>
                    {currentBreakoutId !== 'main' && (
                      <button
                        type="button"
                        onClick={() => wsSend({ type: 'breakout:switch', breakoutRoomId: 'main' })}
                        className="rounded-lg bg-[#FFFFFF] px-2.5 py-1 text-[11px] text-[#000000]"
                      >
                        Join Main
                      </button>
                    )}
                  </div>

                  {isHostOrCoHost && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!newBreakoutName.trim()) return;
                        wsSend({
                          type: 'breakout:create',
                          name: newBreakoutName.trim(),
                          topic: newBreakoutTopic.trim() || 'Group Discussion',
                        });
                        setNewBreakoutName('');
                        setNewBreakoutTopic('');
                      }}
                      className="space-y-2 rounded-xl border border-white/10 bg-[#222222] p-3"
                    >
                      <p className="text-xs font-medium text-white">Create Breakout Room</p>
                      <input
                        type="text"
                        value={newBreakoutName}
                        onChange={(e) => setNewBreakoutName(e.target.value)}
                        placeholder="Room name (e.g. Lab Group A)"
                        className="w-full rounded-lg border border-white/10 bg-[#111111] px-2.5 py-1.5 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={newBreakoutTopic}
                        onChange={(e) => setNewBreakoutTopic(e.target.value)}
                        placeholder="Discussion prompt..."
                        className="w-full rounded-lg border border-white/10 bg-[#111111] px-2.5 py-1.5 text-xs text-white"
                      />
                      <div className="flex gap-1.5">
                        <button
                          type="submit"
                          className="flex-1 rounded-lg bg-[#FFFFFF] py-1.5 text-xs font-medium text-[#000000]"
                        >
                          Open Room
                        </button>
                        {breakoutRooms.length > 0 && (
                          <button
                            type="button"
                            onClick={() => wsSend({ type: 'breakout:close_all' })}
                            className="rounded-lg border border-[#292929] px-2.5 py-1.5 text-xs text-[#FFFFFF]"
                          >
                            Close All
                          </button>
                        )}
                      </div>
                    </form>
                  )}

                  {breakoutRooms.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[#A1A1AA]">
                      No breakout rooms open yet. Teachers can create rooms and join any room to supervise.
                    </p>
                  ) : (
                    breakoutRooms.map((br) => {
                      const inHere = currentBreakoutId === br.id;
                      return (
                        <div
                          key={br.id}
                          className="rounded-xl border border-white/10 bg-[#222222] p-3 text-xs space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="font-semibold text-white">{br.name}</p>
                              <p className="text-[11px] text-[#A1A1AA]">{br.topic}</p>
                            </div>
                            <button
                              type="button"
                              disabled={inHere}
                              onClick={() =>
                                wsSend({ type: 'breakout:switch', breakoutRoomId: br.id })
                              }
                              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                                inHere
                                  ? 'bg-[#222222] text-[#FFFFFF]'
                                  : 'bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7]'
                              }`}
                            >
                              {inHere ? 'Joined' : isHostOrCoHost ? 'Supervise' : 'Join'}
                            </button>
                          </div>
                          <p className="text-[10px] font-mono text-[#A1A1AA]">
                            {br.participantIds.length} member(s)
                          </p>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* 5. PERSONAL CLASS NOTES -> SAVE TO SCARVEX NOTES */}
              {rightTab === 'notes' && (
                <div className="flex h-full flex-col space-y-2.5">
                  <p className="text-xs text-[#A1A1AA]">
                    Jot down key takeaways during class and save directly to your SCARVEX Study Notes.
                  </p>
                  <textarea
                    value={classNotes}
                    onChange={(e) => setClassNotes(e.target.value)}
                    placeholder="Write live class notes here..."
                    className="flex-1 resize-none rounded-xl border border-white/10 bg-[#111111] p-3 text-xs leading-relaxed text-white placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
                  />
                  {savedNoteMsg && <p className="text-xs text-[#D0D0D0]">{savedNoteMsg}</p>}
                  <button
                    type="button"
                    disabled={!classNotes.trim()}
                    onClick={() => {
                      saveNote({
                        title: `${activeMeeting.title} — Class Notes`,
                        subject: activeMeeting.subject || 'Live Class',
                        folder: 'Live Classes',
                        content: classNotes.trim(),
                        tags: ['live-class', activeMeeting.meetingId],
                      }).catch(() => {});
                      setSavedNoteMsg('Saved to your SCARVEX Notes workspace!');
                      window.setTimeout(() => setSavedNoteMsg(null), 3000);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FFFFFF] py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Save to SCARVEX Notes
                  </button>
                </div>
              )}
            </div>
          </aside>
        </div>

        {/* Presentation Slide Deck Editor Modal */}
        {showSlideModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Share Presentation Slides</h3>
                <button type="button" onClick={() => setShowSlideModal(false)} className="text-[#A1A1AA] hover:text-white">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <input
                type="text"
                value={slideTitleInput}
                onChange={(e) => setSlideTitleInput(e.target.value)}
                placeholder="Presentation Title"
                className="w-full rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white"
              />
              <div>
                <p className="mb-1 text-[11px] text-[#A1A1AA]">
                  Separate each slide with a line containing <code className="text-[#FFFFFF]">---</code>
                </p>
                <textarea
                  rows={8}
                  value={slideContentInput}
                  onChange={(e) => setSlideContentInput(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#111111] p-3 font-mono text-xs text-white"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSlideModal(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs text-[#D0D0D0]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const slides = slideContentInput
                      .split(/\n---\n/)
                      .map((s) => s.trim())
                      .filter(Boolean);
                    if (slides.length === 0) return;
                    wsSend({
                      type: 'presentation:update',
                      active: true,
                      title: slideTitleInput.trim() || 'Class Presentation',
                      slides,
                      currentSlide: 0,
                    });
                    setShowWhiteboard(false);
                    setShowSlideModal(false);
                  }}
                  className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
                >
                  Present to Class
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // LOBBY & SCHEDULE CLASSES VIEW
  // ============================================================================
  const liveMeetingsNow = meetings.filter((m) => m.status === 'live');
  const upcomingMeetings = meetings.filter((m) => m.status === 'scheduled');
  const pastMeetings = meetings.filter((m) => m.status === 'ended');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-white/10 pb-5">
        <div>
          <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#A1A1AA]">
            SCARVEX CONNECT · {mode === 'schedule' ? 'TIMETABLE & SCHEDULER' : 'LIVE WEBRTC CLASSROOM'}
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-white">
            {mode === 'schedule' ? 'Schedule & Upcoming Classes' : 'Live Video Classrooms'}
          </h2>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            Real WebRTC video & audio classrooms with waiting rooms, synced whiteboard, live polls, breakout rooms, and attendance reports. Recording is always off by default.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono text-[#A1A1AA]">
          <Wifi className={`h-4 w-4 ${wsConnected ? 'text-[#D0D0D0]' : 'text-[#D0D0D0]'}`} />
          <span>{wsConnected ? 'Signaling Ready' : 'Connecting Signaling…'}</span>
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs ${
            banner.kind === 'ok'
              ? 'border-[#292929] bg-[#181818] text-[#FFFFFF]'
              : banner.kind === 'err'
                ? 'border-[#292929] bg-[#181818] text-[#FFFFFF]'
                : 'border-[#292929] bg-[#181818] text-[#FFFFFF]'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            Dismiss
          </button>
        </div>
      )}

      {/* Action Cards Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {mode === 'live' ? (
          /* Instant Live Classroom Creator */
          <form
            onSubmit={handleCreateInstantClass}
            className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-white">Start Instant Classroom</h3>
                <p className="text-xs text-[#A1A1AA]">
                  Launch a live WebRTC video session immediately with a unique Meeting ID.
                </p>
              </div>
              <Video className="h-5 w-5 text-[#FFFFFF]" />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={instantTitle}
                onChange={(e) => setInstantTitle(e.target.value)}
                placeholder="Class title (e.g. Calculus Review)"
                className="rounded-xl border border-white/10 bg-[#111111] px-3.5 py-2.5 text-xs text-white placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
              />
              <input
                type="text"
                value={instantSubject}
                onChange={(e) => setInstantSubject(e.target.value)}
                placeholder="Subject"
                className="rounded-xl border border-white/10 bg-[#111111] px-3.5 py-2.5 text-xs text-white placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-[#D0D0D0]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prejoinAudio}
                  onChange={(e) => setPrejoinAudio(e.target.checked)}
                  className="accent-[#D0D0D0]"
                />
                Mic On
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prejoinVideo}
                  onChange={(e) => setPrejoinVideo(e.target.checked)}
                  className="accent-[#D0D0D0]"
                />
                Camera On
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={instantWaitingRoom}
                  onChange={(e) => setInstantWaitingRoom(e.target.checked)}
                  className="accent-[#D0D0D0]"
                />
                Enable Waiting Room
              </label>
            </div>

            <div className="flex items-center justify-between border-t border-white/10 pt-3">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[#A1A1AA]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#D0D0D0]" />
                Recording OFF by default
              </span>
              <button
                type="submit"
                disabled={creatingMeeting}
                className="inline-flex items-center gap-2 rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                Start Live Class
              </button>
            </div>
          </form>
        ) : (
          /* Schedule a Class Form */
          <form
            onSubmit={handleScheduleClass}
            className="rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-white">Schedule a Live Class</h3>
                <p className="text-xs text-[#A1A1AA]">
                  Creates a timed classroom entry and a secure SCX Meeting ID.
                </p>
              </div>
              <Calendar className="h-5 w-5 text-[#FFFFFF]" />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={schedTitle}
                onChange={(e) => setSchedTitle(e.target.value)}
                placeholder="Lesson Title (e.g. Organic Chemistry Ch. 4)"
                className="rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white placeholder:text-[#A1A1AA]"
              />
              <input
                type="text"
                value={schedSubject}
                onChange={(e) => setSchedSubject(e.target.value)}
                placeholder="Subject"
                className="rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white"
              />
              <input
                type="date"
                value={schedDate}
                onChange={(e) => setSchedDate(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white"
              />
              <div className="flex gap-2">
                <input
                  type="time"
                  value={schedTime}
                  onChange={(e) => setSchedTime(e.target.value)}
                  className="flex-1 rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-white"
                />
                <input
                  type="number"
                  min={15}
                  max={240}
                  value={schedDuration}
                  onChange={(e) => setSchedDuration(Number(e.target.value) || 45)}
                  className="w-20 rounded-xl border border-white/10 bg-[#111111] px-2.5 py-2 text-xs text-white"
                  title="Duration in minutes"
                />
              </div>
            </div>

            {classrooms.length > 0 && (
              <select
                value={schedClassroomId}
                onChange={(e) => setSchedClassroomId(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
              >
                <option value="">Optional: Link to a Classroom</option>
                {classrooms.map((c) => (
                  <option key={c.classroomId} value={c.classroomId}>
                    {c.title} ({c.subject})
                  </option>
                ))}
              </select>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-4 text-xs text-[#D0D0D0]">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={schedRecurring}
                    onChange={(e) => setSchedRecurring(e.target.checked)}
                    className="accent-[#D0D0D0]"
                  />
                  Weekly recurring
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={schedWaitingRoom}
                    onChange={(e) => setSchedWaitingRoom(e.target.checked)}
                    className="accent-[#D0D0D0]"
                  />
                  Waiting Room
                </label>
              </div>
              <button
                type="submit"
                disabled={creatingMeeting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Schedule Class
              </button>
            </div>
          </form>
        )}

        {/* Join by Meeting ID or Link */}
        <form
          onSubmit={handleJoinByCode}
          className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#181818] p-5 space-y-4"
        >
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">Join with Meeting ID or Link</h3>
              <LayoutGrid className="h-5 w-5 text-[#A1A1AA]" />
            </div>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Enter a SCARVEX classroom ID (e.g. <span className="font-mono text-[#FFFFFF]">SCX-4K9M-2P7Q</span>) or paste an invite link.
            </p>
            <input
              type="text"
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value)}
              placeholder="SCX-XXXX-XXXX or https://...?meeting=SCX-..."
              className="mt-4 w-full rounded-xl border border-white/10 bg-[#111111] px-3.5 py-2.5 font-mono text-xs text-white placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between border-t border-white/10 pt-3">
            <div className="flex items-center gap-3 text-xs text-[#A1A1AA]">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prejoinAudio}
                  onChange={(e) => setPrejoinAudio(e.target.checked)}
                  className="accent-[#D0D0D0]"
                />
                Audio
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prejoinVideo}
                  onChange={(e) => setPrejoinVideo(e.target.checked)}
                  className="accent-[#D0D0D0]"
                />
                Video
              </label>
            </div>
            <button
              type="submit"
              className="rounded-xl border border-[#FFFFFF] bg-[#181818] px-4 py-2 text-xs font-medium text-[#FFFFFF] hover:bg-[#E4E4E7] hover:text-white transition-colors"
            >
              Join Classroom
            </button>
          </div>
        </form>
      </div>

      {/* Active Live Now Sessions */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-white">
          Live Now ({liveMeetingsNow.length})
        </h3>
        {liveMeetingsNow.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#181818] p-6 text-xs text-[#A1A1AA]">
            No live sessions active right now. Start an instant classroom above or join a scheduled class below.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {liveMeetingsNow.map((m) => (
              <div
                key={m.meetingId}
                className="flex flex-col justify-between rounded-2xl border border-[#292929] bg-[#181818] p-4 space-y-3"
              >
                <div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[#D0D0D0]">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-[#FFFFFF]" />
                      LIVE
                    </span>
                    <span className="font-mono text-[#A1A1AA]">{m.meetingId}</span>
                  </div>
                  <h4 className="mt-2 text-sm font-semibold text-white">{m.title}</h4>
                  <p className="mt-0.5 text-xs text-[#A1A1AA]">
                    Host: {m.hostName} · {m.subject || 'General'}
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => joinLiveClassroom(m)}
                    className="flex-1 rounded-xl bg-[#FFFFFF] py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
                  >
                    Join Now
                  </button>
                  <button
                    type="button"
                    onClick={() => copyMeetingLink(m.meetingId)}
                    title="Copy invite link"
                    className="rounded-xl border border-white/10 bg-[#222222] p-2 text-[#D0D0D0] hover:text-white"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Scheduled Timetable */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-white">
          Scheduled Classes ({schedules.length + upcomingMeetings.length})
        </h3>
        {schedules.length === 0 && upcomingMeetings.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#181818] p-6 text-xs text-[#A1A1AA]">
            No upcoming classes scheduled yet.
          </div>
        ) : (
          <div className="divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/10 bg-[#181818]">
            {schedules.map((sch) => {
              const linkedMeeting = meetings.find((m) => m.meetingId === sch.meetingId);
              return (
                <div
                  key={sch.scheduleId}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-sm font-medium text-white">{sch.title}</p>
                    <p className="mt-0.5 text-xs font-mono text-[#A1A1AA]">
                      {sch.dayOfWeek} · {sch.dateIso} at {sch.startTime} ({sch.durationMin}m) · {sch.subject} · {sch.teacherName}
                      {sch.recurring ? ' · Weekly' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {sch.meetingId && (
                      <button
                        type="button"
                        onClick={() => copyMeetingLink(sch.meetingId)}
                        className="rounded-lg border border-white/10 bg-[#222222] px-2.5 py-1.5 font-mono text-[11px] text-[#D0D0D0] hover:text-white"
                      >
                        {sch.meetingId}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (linkedMeeting) {
                          joinLiveClassroom(linkedMeeting);
                        } else if (sch.meetingId) {
                          joinLiveClassroom({
                            meetingId: sch.meetingId,
                            classroomId: sch.classroomId,
                            hostId: sch.teacherId,
                            hostName: sch.teacherName,
                            coHostIds: [],
                            title: sch.title,
                            subject: sch.subject,
                            description: '',
                            scheduledStartAtMs: Date.now(),
                            durationMin: sch.durationMin,
                            waitingRoomEnabled: true,
                            recordingEnabled: false,
                            recordingConsentRequired: true,
                            allowStudentVideo: true,
                            allowStudentAudio: true,
                            allowScreenShare: true,
                            status: 'live',
                          });
                        }
                      }}
                      className="rounded-lg bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
                    >
                      Launch / Join
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Completed Sessions & Reports */}
      {pastMeetings.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-white">Recent Completed Sessions</h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {pastMeetings.slice(0, 6).map((m) => (
              <div
                key={m.meetingId}
                className="flex items-center justify-between rounded-xl border border-white/10 bg-[#181818] px-4 py-3 text-xs"
              >
                <div>
                  <p className="font-medium text-[#FFFFFF]">{m.title}</p>
                  <p className="font-mono text-[11px] text-[#A1A1AA]">
                    {m.meetingId} · {m.hostName}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#A1A1AA]">
                  <Clock className="h-3 w-3" />
                  Ended
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Post-Meeting Attendance Report Modal */}
      {reportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-xl rounded-2xl border border-white/10 bg-[#181818] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-white">Meeting Attendance Report</h3>
                <p className="text-xs font-mono text-[#A1A1AA]">
                  {reportModal.title} · {reportModal.meetingId}
                </p>
              </div>
              <button type="button" onClick={() => setReportModal(null)} className="text-[#A1A1AA] hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div className="rounded-xl border border-white/10 bg-[#111111] p-3">
                <p className="text-[#A1A1AA]">Duration</p>
                <p className="mt-1 font-mono text-sm font-semibold text-white">
                  {formatTimer(reportModal.durationSec)}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#111111] p-3">
                <p className="text-[#A1A1AA]">Participants</p>
                <p className="mt-1 font-mono text-sm font-semibold text-white">
                  {reportModal.totalParticipants}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#111111] p-3">
                <p className="text-[#A1A1AA]">Chat Messages</p>
                <p className="mt-1 font-mono text-sm font-semibold text-white">
                  {reportModal.totalChatMessages}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#111111] p-3">
                <p className="text-[#A1A1AA]">Polls / Q&A</p>
                <p className="mt-1 font-mono text-sm font-semibold text-white">
                  {reportModal.totalPolls} / {reportModal.totalQuestions}
                </p>
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto divide-y divide-white/10 rounded-xl border border-white/10 bg-[#111111]">
              {reportModal.attendees.map((a) => (
                <div key={a.userId} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                  <div>
                    <p className="font-medium text-white">{a.displayName}</p>
                    <p className="font-mono text-[10px] text-[#A1A1AA]">
                      {a.handRaises} hand raises · {a.chatCount} messages
                    </p>
                  </div>
                  <span className="font-mono text-[#D0D0D0] tabular-nums">
                    {formatTimer(a.durationSec)} · {a.status}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => exportReportCsv(reportModal)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#000000] hover:bg-[#E4E4E7]"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV Report
              </button>
              <button
                type="button"
                onClick={() => setReportModal(null)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs text-[#D0D0D0]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
