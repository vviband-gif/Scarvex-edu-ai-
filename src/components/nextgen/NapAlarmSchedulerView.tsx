import React, { useEffect, useRef, useState } from 'react';
import {
  AlarmClock,
  AlertTriangle,
  Bell,
  Calendar,
  Download,
  Moon,
  Play,
  Plus,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';

interface CustomAlarm {
  id: string;
  time: string; // HH:MM
  label: string;
  days: string[];
  tone: 'gentle' | 'chime' | 'pulse';
  enabled: boolean;
}

const ALARMS_KEY = 'scarvex_custom_alarms_v1';
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function NapAlarmSchedulerView() {
  const { examCountdown, homeworkTasks, reminders, addReminder, toggleReminder, deleteReminder } = useStudy();

  // Nap Timer State
  const [napMinutes, setNapMinutes] = useState(20);
  const [napRemainingSec, setNapRemainingSec] = useState(0);
  const [napRunning, setNapRunning] = useState(false);
  const [alarmRingingLabel, setAlarmRingingLabel] = useState<string | null>(null);

  // Multiple Alarms State
  const [alarms, setAlarms] = useState<CustomAlarm[]>(() => {
    try {
      const raw = localStorage.getItem(ALARMS_KEY);
      return raw
        ? (JSON.parse(raw) as CustomAlarm[])
        : [
            {
              id: 'al_morning',
              time: '06:30',
              label: 'Morning Formula Revision',
              days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
              tone: 'gentle',
              enabled: false,
            },
          ];
    } catch {
      return [];
    }
  });
  const [newAlarmTime, setNewAlarmTime] = useState('07:00');
  const [newAlarmLabel, setNewAlarmLabel] = useState('Study Block Wake-Up');
  const [newAlarmTone, setNewAlarmTone] = useState<'gentle' | 'chime' | 'pulse'>('gentle');
  const [newAlarmDays, setNewAlarmDays] = useState<string[]>(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);

  // Study Scheduler quick reminder add
  const [remTitle, setRemTitle] = useState('');
  const [remTime, setRemTime] = useState('18:00');
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );

  const audioCtxRef = useRef<AudioContext | null>(null);
  const beepIntervalRef = useRef<number | null>(null);
  const lastFiredMinuteRef = useRef<string>('');

  useEffect(() => {
    try {
      localStorage.setItem(ALARMS_KEY, JSON.stringify(alarms));
    } catch {
      // ignore
    }
  }, [alarms]);

  const stopRinging = () => {
    setAlarmRingingLabel(null);
    if (beepIntervalRef.current) {
      window.clearInterval(beepIntervalRef.current);
      beepIntervalRef.current = null;
    }
    try {
      void audioCtxRef.current?.close();
    } catch {
      // ignore
    }
    audioCtxRef.current = null;
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(0);
    }
  };

  const triggerWakeUpTone = (label: string, tone: 'gentle' | 'chime' | 'pulse' = 'gentle') => {
    stopRinging();
    setAlarmRingingLabel(label);

    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification('SCARVEX EDU AI Alarm', { body: label });
      } catch {
        // ignore
      }
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([300, 200, 300, 200, 300]);
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      let step = 0;
      const playChime = () => {
        if (!audioCtxRef.current) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = tone === 'pulse' ? 'triangle' : 'sine';
        const baseFreq = tone === 'chime' ? 528 : tone === 'pulse' ? 440 : 396;
        osc.frequency.value = baseFreq + (step % 3) * 44;
        const vol = Math.min(0.28, 0.06 + step * 0.025); // Gradual wake-up ramp
        gain.gain.setValueAtTime(0.001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(vol, ctx.currentTime + 0.2);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.9);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.95);
        step += 1;
      };
      playChime();
      beepIntervalRef.current = window.setInterval(playChime, 1400);
    } catch {
      // ignore if browser blocks autoplay
    }
  };

  useEffect(() => {
    return () => stopRinging();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Nap Countdown Tick
  useEffect(() => {
    if (!napRunning) return;
    const id = window.setInterval(() => {
      setNapRemainingSec((prev) => {
        if (prev <= 1) {
          setNapRunning(false);
          triggerWakeUpTone(`Nap Timer Complete (${napMinutes} min)`, 'gentle');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [napRunning, napMinutes]);

  // Multi-Alarm Wall-Clock Check
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const dayShort = now.toLocaleDateString('en-US', { weekday: 'short' });
      const fireKey = `${now.toISOString().slice(0, 10)}_${hhmm}`;
      if (lastFiredMinuteRef.current === fireKey) return;

      const match = alarms.find(
        (a) => a.enabled && a.time === hhmm && (a.days.length === 0 || a.days.includes(dayShort)),
      );
      if (match) {
        lastFiredMinuteRef.current = fireKey;
        triggerWakeUpTone(match.label, match.tone);
      }
    }, 5000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alarms]);

  const requestNotifPermission = async () => {
    if (typeof Notification === 'undefined') return;
    const res = await Notification.requestPermission();
    setNotifPerm(res);
  };

  const handleExportIcs = () => {
    const dtStamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SCARVEX EDU AI//Study Scheduler//EN'];

    if (examCountdown?.date) {
      const d = examCountdown.date.replace(/-/g, '');
      lines.push(
        'BEGIN:VEVENT',
        `UID:exam_${d}@scarvex.edu`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${d}`,
        `SUMMARY:Exam: ${examCountdown.title}`,
        'END:VEVENT',
      );
    }

    homeworkTasks.forEach((t) => {
      const d = (t.dueDate || new Date().toISOString().slice(0, 10)).replace(/-/g, '');
      lines.push(
        'BEGIN:VEVENT',
        `UID:${t.id}@scarvex.edu`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${d}`,
        `SUMMARY:${t.subject}: ${t.title}`,
        'END:VEVENT',
      );
    });

    lines.push('END:VCALENDAR');
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'scarvex_study_schedule.ics';
    a.click();
    URL.revokeObjectURL(url);
  };

  const formatTimer = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return h > 0
      ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="rounded-2xl bg-[#111111] border border-[#292929] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#FFFFFF] flex items-center gap-2">
            <AlarmClock className="w-5 h-5" />
            Nap Time, Alarms &amp; Smart Scheduler
          </h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Science-backed rest timers, gradual wake-up chimes, multi-day study alarms, and calendar-exportable study schedules.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
            <button
              type="button"
              onClick={() => void requestNotifPermission()}
              className="px-3 py-2 rounded-xl bg-[#181818] border border-[#292929] hover:border-[#FFFFFF] text-xs text-[#FFFFFF] inline-flex items-center gap-1.5"
            >
              <Bell className="w-3.5 h-3.5" /> Enable Notifications
            </button>
          )}
          <button
            type="button"
            onClick={handleExportIcs}
            className="px-3 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#E4E4E7]"
          >
            <Download className="w-3.5 h-3.5" /> Export Schedule (.ics)
          </button>
        </div>
      </div>

      {/* Honest Browser Alarm Limitation Notice */}
      <div className="rounded-xl bg-[#181818] border border-[#292929] px-4 py-3 text-xs text-[#A1A1AA] flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#FFFFFF]" />
        <span>
          <strong className="text-[#FFFFFF]">Browser Alarm Limitation:</strong> Web-based timers and wake-up sounds require this browser tab to remain open and unmuted. For overnight or locked-phone wake alarms, export your schedule (<code>.ics</code>) to your device&apos;s native clock/calendar app.
        </span>
      </div>

      {/* Active Ringing Banner */}
      {alarmRingingLabel && (
        <div className="rounded-2xl bg-[#FFFFFF] text-[#000000] p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase">Wake-Up Alert Active</p>
            <h2 className="text-lg font-bold">{alarmRingingLabel}</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                stopRinging();
                setNapRemainingSec(5 * 60);
                setNapRunning(true);
              }}
              className="px-4 py-2 rounded-xl bg-[#181818] text-[#FFFFFF] text-xs font-bold"
            >
              Snooze (+5 min)
            </button>
            <button
              type="button"
              onClick={stopRinging}
              className="px-4 py-2 rounded-xl bg-[#000000] text-[#FFFFFF] text-xs font-bold"
            >
              Stop Alarm
            </button>
          </div>
        </div>
      )}

      {/* Nap Timer & Multi-Alarm Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Nap Timer Card */}
        <div className="rounded-2xl bg-[#111111] border border-[#292929] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#FFFFFF] flex items-center gap-2">
              <Moon className="w-4 h-4" /> Power Nap Timer
            </h2>
            <button
              type="button"
              onClick={() => triggerWakeUpTone('Wake-Up Chime Test', 'gentle')}
              className="px-2.5 py-1 rounded-lg bg-[#181818] border border-[#292929] text-[11px] text-[#E4E4E7] inline-flex items-center gap-1"
            >
              <Volume2 className="w-3 h-3" /> Test Chime
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { min: 10, label: '10m Micro' },
              { min: 20, label: '20m Power Nap' },
              { min: 30, label: '30m Recharge' },
              { min: 45, label: '45m Rest' },
              { min: 90, label: '90m Full Cycle' },
            ].map((p) => (
              <button
                key={p.min}
                type="button"
                onClick={() => {
                  setNapMinutes(p.min);
                  if (!napRunning) setNapRemainingSec(p.min * 60);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs border ${
                  napMinutes === p.min
                    ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF] font-semibold'
                    : 'bg-[#181818] text-[#A1A1AA] border-[#292929]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="rounded-2xl bg-[#000000] border border-[#292929] py-8 text-center">
            <p className="text-5xl font-bold font-mono text-[#FFFFFF] tabular-nums">
              {formatTimer(napRunning || napRemainingSec > 0 ? napRemainingSec : napMinutes * 60)}
            </p>
            <p className="text-xs text-[#71717A] mt-2">
              {napRunning ? 'Resting — gradual wake-up chime armed' : 'Select a nap preset or custom duration'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min={1}
              max={180}
              value={napMinutes}
              onChange={(e) => {
                const v = Math.max(1, Math.min(180, Number(e.target.value) || 10));
                setNapMinutes(v);
                if (!napRunning) setNapRemainingSec(v * 60);
              }}
              className="w-24 rounded-xl bg-[#000000] border border-[#292929] px-3 py-2 text-xs font-mono text-[#FFFFFF]"
            />
            {!napRunning ? (
              <button
                type="button"
                onClick={() => {
                  setNapRemainingSec(napRemainingSec > 0 ? napRemainingSec : napMinutes * 60);
                  setNapRunning(true);
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#E4E4E7]"
              >
                <Play className="w-4 h-4" /> Start Nap Timer
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setNapRunning(false);
                  setNapRemainingSec(0);
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#181818] border border-[#52525B] text-[#FFFFFF] text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Square className="w-4 h-4" /> Cancel Nap
              </button>
            )}
          </div>
        </div>

        {/* Multi-Alarm Manager */}
        <div className="rounded-2xl bg-[#111111] border border-[#292929] p-5 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF] flex items-center gap-2">
            <AlarmClock className="w-4 h-4" /> Study Alarms ({alarms.length})
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="time"
              value={newAlarmTime}
              onChange={(e) => setNewAlarmTime(e.target.value)}
              className="rounded-xl bg-[#000000] border border-[#292929] px-3 py-2 text-xs font-mono text-[#FFFFFF]"
            />
            <input
              type="text"
              value={newAlarmLabel}
              onChange={(e) => setNewAlarmLabel(e.target.value)}
              placeholder="Alarm label"
              className="rounded-xl bg-[#000000] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <select
              value={newAlarmTone}
              onChange={(e) => setNewAlarmTone(e.target.value as 'gentle' | 'chime' | 'pulse')}
              className="rounded-xl bg-[#000000] border border-[#292929] px-2.5 py-2 text-xs text-[#FFFFFF]"
            >
              <option value="gentle">Gentle Rise</option>
              <option value="chime">Clear Chime</option>
              <option value="pulse">Focus Pulse</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              {WEEKDAYS.map((d) => {
                const on = newAlarmDays.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() =>
                      setNewAlarmDays((prev) =>
                        prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d],
                      )
                    }
                    className={`px-2 py-1 rounded-md text-[11px] border ${
                      on ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]' : 'bg-[#181818] text-[#A1A1AA] border-[#292929]'
                    }`}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                setAlarms((prev) => [
                  {
                    id: `al_${Date.now()}`,
                    time: newAlarmTime,
                    label: newAlarmLabel.trim() || 'Study Alarm',
                    days: newAlarmDays,
                    tone: newAlarmTone,
                    enabled: true,
                  },
                  ...prev,
                ]);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-bold inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add Alarm
            </button>
          </div>

          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {alarms.map((al) => (
              <div
                key={al.id}
                className="p-3 rounded-xl bg-[#181818] border border-[#292929] flex items-center justify-between gap-2"
              >
                <div>
                  <p className="text-sm font-bold font-mono text-[#FFFFFF]">{al.time}</p>
                  <p className="text-xs text-[#E4E4E7]">{al.label}</p>
                  <p className="text-[10px] font-mono text-[#71717A]">
                    {al.days.length > 0 ? al.days.join(', ') : 'Every day'} · {al.tone}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={al.enabled}
                    onChange={() =>
                      setAlarms((prev) =>
                        prev.map((x) => (x.id === al.id ? { ...x, enabled: !x.enabled } : x)),
                      )
                    }
                  />
                  <button
                    type="button"
                    onClick={() => setAlarms((prev) => prev.filter((x) => x.id !== al.id))}
                    className="p-1.5 text-[#71717A] hover:text-[#FFFFFF]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Smart Study Scheduler (Exam Countdown + Daily Revision Reminders) */}
      <div className="rounded-2xl bg-[#111111] border border-[#292929] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#FFFFFF] flex items-center gap-2">
            <Calendar className="w-4 h-4" /> Smart Study Timetable &amp; Revision Reminders
          </h2>
          {examCountdown?.date && (
            <span className="px-3 py-1 rounded-lg bg-[#181818] border border-[#292929] text-xs font-mono text-[#FFFFFF]">
              Next Exam: {examCountdown.title} ({examCountdown.date})
            </span>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={remTitle}
            onChange={(e) => setRemTitle(e.target.value)}
            placeholder="Add revision block, break reminder, or homework check-in..."
            className="flex-1 rounded-xl bg-[#000000] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
          />
          <input
            type="time"
            value={remTime}
            onChange={(e) => setRemTime(e.target.value)}
            className="rounded-xl bg-[#000000] border border-[#292929] px-3 py-2 text-xs font-mono text-[#FFFFFF]"
          />
          <button
            type="button"
            onClick={() => {
              if (!remTitle.trim()) return;
              addReminder({ title: remTitle.trim(), time: remTime, enabled: true });
              setRemTitle('');
            }}
            className="px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-bold"
          >
            Schedule Reminder
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {reminders.map((r) => (
            <div
              key={r.id}
              className="p-3 rounded-xl bg-[#181818] border border-[#292929] flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#FFFFFF] truncate">{r.title}</p>
                <p className="text-[11px] font-mono text-[#A1A1AA]">{r.time}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input type="checkbox" checked={r.enabled} onChange={() => toggleReminder(r.id)} />
                <button
                  type="button"
                  onClick={() => deleteReminder(r.id)}
                  className="text-[#71717A] hover:text-[#FFFFFF]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default NapAlarmSchedulerView;
