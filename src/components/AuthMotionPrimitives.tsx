import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Check,
  Eye,
  EyeOff,
  GraduationCap,
  type LucideIcon,
  Phone,
  School,
  Shield,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  DEFAULT_PHONE_COUNTRY_ISO,
  findPhoneCountry,
  PHONE_COUNTRIES,
  validateAndNormalizePhone,
} from '../lib/phoneCountries';

/* ============================================================================
   1. AUTH GEOMETRIC BACKDROP — Subtle Monochrome Floating Geometric Particles
   ============================================================================ */
interface GeometricParticle {
  id: string;
  shape: 'circle' | 'square' | 'diamond' | 'ring' | 'cross';
  left: string;
  top: string;
  size: number;
  dx: string;
  dy: string;
  rot: string;
  dur: string;
  delay: string;
  opacity: number;
}

const GEOMETRIC_PARTICLES: GeometricParticle[] = [
  { id: 'gp-1', shape: 'ring', left: '7%', top: '14%', size: 34, dx: '12px', dy: '-18px', rot: '25deg', dur: '16s', delay: '0s', opacity: 0.1 },
  { id: 'gp-2', shape: 'diamond', left: '16%', top: '76%', size: 18, dx: '-10px', dy: '-22px', rot: '45deg', dur: '14s', delay: '1.2s', opacity: 0.08 },
  { id: 'gp-3', shape: 'circle', left: '84%', top: '18%', size: 12, dx: '-14px', dy: '16px', rot: '0deg', dur: '13s', delay: '0.6s', opacity: 0.11 },
  { id: 'gp-4', shape: 'square', left: '89%', top: '68%', size: 24, dx: '10px', dy: '-16px', rot: '-22deg', dur: '18s', delay: '2.1s', opacity: 0.08 },
  { id: 'gp-5', shape: 'cross', left: '26%', top: '24%', size: 16, dx: '8px', dy: '14px', rot: '30deg', dur: '15s', delay: '1.8s', opacity: 0.09 },
  { id: 'gp-6', shape: 'ring', left: '72%', top: '82%', size: 28, dx: '-12px', dy: '-14px', rot: '-18deg', dur: '19s', delay: '0.4s', opacity: 0.08 },
  { id: 'gp-7', shape: 'diamond', left: '52%', top: '10%', size: 14, dx: '14px', dy: '10px', rot: '35deg', dur: '12s', delay: '2.6s', opacity: 0.09 },
  { id: 'gp-8', shape: 'circle', left: '41%', top: '88%', size: 10, dx: '-9px', dy: '-12px', rot: '0deg', dur: '17s', delay: '1.5s', opacity: 0.1 },
  { id: 'gp-9', shape: 'square', left: '6%', top: '48%', size: 16, dx: '11px', dy: '-11px', rot: '18deg', dur: '15s', delay: '3s', opacity: 0.07 },
  { id: 'gp-10', shape: 'cross', left: '93%', top: '42%', size: 14, dx: '-11px', dy: '13px', rot: '-26deg', dur: '16s', delay: '2.4s', opacity: 0.09 },
];

export function AuthGeometricBackdrop({ className = '' }: { className?: string }) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`}
    >
      {/* Faint architectural grid lines */}
      <div
        className="absolute inset-0 opacity-[0.045]"
        style={{
          backgroundImage:
            'linear-gradient(to right, var(--text) 1px, transparent 1px), linear-gradient(to bottom, var(--text) 1px, transparent 1px)',
          backgroundSize: '56px 56px',
        }}
      />

      {/* Concentric hairline orbit rings centered softly behind card */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[560px] sm:w-[760px] sm:h-[760px] rounded-full border border-[var(--accent-border)]/45" />
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[380px] h-[380px] sm:w-[500px] sm:h-[500px] rounded-full border border-[var(--border-strong)]/40" />

      {/* Floating vector geometric particles (disabled under reduced-motion) */}
      {!prefersReducedMotion &&
        GEOMETRIC_PARTICLES.map((p) => (
          <div
            key={p.id}
            className="scarvex-auth-particle absolute"
            style={
              {
                left: p.left,
                top: p.top,
                width: p.size,
                height: p.size,
                '--p-dx': p.dx,
                '--p-dy': p.dy,
                '--p-rot': p.rot,
                '--p-dur': p.dur,
                '--p-delay': p.delay,
                '--p-op': p.opacity,
              } as React.CSSProperties
            }
          >
            {p.shape === 'circle' && (
              <div className="w-full h-full rounded-full bg-[var(--accent)]" />
            )}
            {p.shape === 'ring' && (
              <div className="w-full h-full rounded-full border border-[var(--accent)]" />
            )}
            {p.shape === 'square' && (
              <div className="w-full h-full rounded-md border border-[var(--text)]" />
            )}
            {p.shape === 'diamond' && (
              <div className="w-full h-full rounded-sm border border-[var(--accent)] rotate-45" />
            )}
            {p.shape === 'cross' && (
              <svg viewBox="0 0 16 16" className="w-full h-full text-[var(--accent)]">
                <path
                  d="M8 2V14M2 8H14"
                  stroke="currentColor"
                  strokeWidth="1.25"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </div>
        ))}
    </div>
  );
}

/* ============================================================================
   2. AUTH LOGO REVEAL — Orbital Emblem + Sheen + Portal Role Badge
   ============================================================================ */
interface AuthLogoRevealProps {
  logoSrc: string;
  role?: 'student' | 'teacher';
  compact?: boolean;
  showRoleBadge?: boolean;
}

export function AuthLogoReveal({
  logoSrc,
  role = 'student',
  compact = false,
  showRoleBadge = true,
}: AuthLogoRevealProps) {
  const prefersReducedMotion = useReducedMotion();
  const isTeacher = role === 'teacher';
  const sizeClass = compact ? 'w-10 h-10 rounded-xl' : 'w-12 h-12 rounded-2xl';

  return (
    <motion.div
      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.86, y: 6 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 320, damping: 24 }}
      className="relative inline-flex items-center justify-center gap-2.5"
    >
      <div className="relative flex items-center justify-center">
        {/* Dual monochrome orbital rings */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-1.5 rounded-2xl border border-[#292929] ${
            prefersReducedMotion ? '' : 'scarvex-auth-orbit'
          }`}
        />
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-2.5 rounded-full border border-dashed border-[#292929]/80 ${
            prefersReducedMotion ? '' : 'scarvex-auth-orbit-rev'
          }`}
        />

        <div
          className={`relative overflow-hidden border border-[#52525B] bg-[#111111] ${sizeClass}`}
        >
          <img
            src={logoSrc}
            alt="SCARVEX EDU AI logo"
            className="w-full h-full object-cover"
          />
          {!prefersReducedMotion && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 w-1/2 bg-[#FFFFFF]/40 scarvex-auth-logo-sweep"
            />
          )}
        </div>
      </div>

      {showRoleBadge && (
        <motion.div
          key={role}
          initial={prefersReducedMotion ? { opacity: 1 } : { scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 420, damping: 22 }}
          className={`${
            compact ? 'w-8 h-8 rounded-lg' : 'w-9 h-9 rounded-xl'
          } bg-[#FFFFFF] text-[#000000] flex items-center justify-center shrink-0 border border-[#FFFFFF]`}
          aria-hidden="true"
        >
          {isTeacher ? <School className="w-4 h-4" /> : <GraduationCap className="w-4 h-4" />}
        </motion.div>
      )}
    </motion.div>
  );
}

/* ============================================================================
   3. AUTH RIPPLE BUTTON — Tactile Click Ripples + Hover Lift + Press Feedback
   ============================================================================ */
interface RipplePoint {
  id: number;
  x: number;
  y: number;
  size: number;
}

interface AuthRippleButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  rippleColor?: string;
  children: React.ReactNode;
}

export function AuthRippleButton({
  rippleColor = 'rgba(0, 0, 0, 0.22)',
  className = '',
  onPointerDown,
  disabled,
  children,
  ...rest
}: AuthRippleButtonProps) {
  const prefersReducedMotion = useReducedMotion();
  const [ripples, setRipples] = useState<RipplePoint[]>([]);
  const nextIdRef = useRef(0);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    onPointerDown?.(e);
    if (disabled || prefersReducedMotion) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) * 2.1;
    const x = e.clientX ? e.clientX - rect.left : rect.width / 2;
    const y = e.clientY ? e.clientY - rect.top : rect.height / 2;
    const id = ++nextIdRef.current;

    setRipples((prev) => [...prev.slice(-3), { id, x, y, size }]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 580);
  };

  return (
    <button
      {...rest}
      disabled={disabled}
      onPointerDown={handlePointerDown}
      className={`relative overflow-hidden transition-transform duration-150 ease-out active:scale-[0.975] hover:enabled:-translate-y-[0.5px] ${className}`}
    >
      {ripples.map((r) => (
        <span
          key={r.id}
          aria-hidden="true"
          className="scarvex-auth-ripple"
          style={{
            left: r.x,
            top: r.y,
            width: r.size,
            height: r.size,
            backgroundColor: rippleColor,
          }}
        />
      ))}
      <span className="relative z-10 inline-flex items-center justify-center gap-2 w-full">
        {children}
      </span>
    </button>
  );
}

/* ============================================================================
   4. AUTH ANIMATED FIELD — Focus/Border Transitions + Animated Icon + Eye Toggle
   ============================================================================ */
interface AuthAnimatedFieldProps {
  icon: LucideIcon;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  ariaLabel: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  autoComplete?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  heightClass?: string;
  textSizeClass?: string;
  enablePasswordToggle?: boolean;
  disabled?: boolean;
}

export function AuthAnimatedField({
  icon: Icon,
  value,
  onChange,
  type = 'text',
  placeholder,
  ariaLabel,
  required,
  minLength,
  maxLength,
  autoComplete,
  inputMode,
  heightClass = 'min-h-[42px]',
  textSizeClass = 'text-sm',
  enablePasswordToggle = false,
  disabled = false,
}: AuthAnimatedFieldProps) {
  const prefersReducedMotion = useReducedMotion();
  const [focused, setFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const hasValue = value.length > 0;
  const effectiveType = enablePasswordToggle ? (showPassword ? 'text' : 'password') : type;

  return (
    <div
      className={`scarvex-input-shell relative flex items-center rounded-xl bg-[var(--bg-canvas)] border ${
        focused
          ? 'border-[#FFFFFF]'
          : hasValue
            ? 'border-[#52525B]'
            : 'border-[var(--border-hairline)]'
      } ${heightClass}`}
    >
      <motion.span
        aria-hidden="true"
        animate={
          prefersReducedMotion
            ? undefined
            : {
                scale: focused ? 1.12 : 1,
                color: focused || hasValue ? '#FFFFFF' : '#71717A',
              }
        }
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        className="pl-3.5 pr-2 flex items-center justify-center pointer-events-none shrink-0 text-[#71717A]"
      >
        <Icon className="w-4 h-4" />
      </motion.span>

      <input
        type={effectiveType}
        required={required}
        minLength={minLength}
        maxLength={maxLength}
        aria-label={ariaLabel}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        inputMode={inputMode}
        className={`w-full bg-transparent ${textSizeClass} text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none py-2 ${
          enablePasswordToggle ? 'pr-1' : 'pr-3.5'
        }`}
      />

      {enablePasswordToggle && (
        <button
          type="button"
          aria-label={showPassword ? 'Hide password' : 'Show password'}
          aria-pressed={showPassword}
          onClick={() => setShowPassword((v) => !v)}
          className="mr-1.5 w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF]"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={showPassword ? 'eye-off' : 'eye-on'}
              initial={prefersReducedMotion ? { opacity: 1 } : { scale: 0.72, opacity: 0, rotate: -15 }}
              animate={{ scale: 1, opacity: 1, rotate: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { scale: 0.72, opacity: 0, rotate: 15 }}
              transition={{ duration: 0.14 }}
              className="flex items-center justify-center"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </motion.span>
          </AnimatePresence>
        </button>
      )}
    </div>
  );
}

/* ============================================================================
   5. PASSWORD STRENGTH METER — Animated Monochrome Strength + Checklist
   ============================================================================ */
export function evaluatePasswordStrength(password: string) {
  const hasMinLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);
  const hasLong = password.length >= 12;

  let score = 0;
  if (password.length >= 6) score += 1;
  if (hasMinLength && (hasLower || hasUpper)) score += 1;
  if (hasUpper && hasLower && hasDigit) score += 1;
  if ((hasSpecial && hasMinLength) || (hasLong && hasDigit && hasUpper)) score += 1;

  const clamped = Math.max(password.length > 0 ? 1 : 0, Math.min(4, score));
  const labels = ['Empty', 'Weak', 'Fair', 'Good', 'Strong'] as const;

  return {
    score: clamped,
    label: labels[clamped],
    checks: [
      { key: 'len', label: '8+ chars', met: hasMinLength },
      { key: 'case', label: 'Upper & lower', met: hasUpper && hasLower },
      { key: 'num', label: 'Number', met: hasDigit },
      { key: 'sym', label: 'Symbol', met: hasSpecial },
    ],
  };
}

export function PasswordStrengthMeter({ password }: { password: string }) {
  const prefersReducedMotion = useReducedMotion();
  const analysis = useMemo(() => evaluatePasswordStrength(password), [password]);

  if (!password) return null;

  const StatusIcon =
    analysis.score >= 4 ? ShieldCheck : analysis.score >= 2 ? Shield : ShieldAlert;

  return (
    <motion.div
      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 space-y-1.5"
    >
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1.5 font-medium text-[#FFFFFF]">
          <StatusIcon className="w-3.5 h-3.5 shrink-0" />
          <span>Password strength: {analysis.label}</span>
        </span>
        <span className="font-mono text-[10px] text-[#A1A1AA] tabular-nums">
          {analysis.score}/4
        </span>
      </div>

      {/* 4 Animated Monochrome Bars */}
      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((step) => {
          const active = step <= analysis.score;
          return (
            <div key={step} className="h-1 rounded-full bg-[#222222] overflow-hidden">
              <motion.div
                initial={false}
                animate={{
                  scaleX: active ? 1 : 0,
                  opacity: active ? (analysis.score >= 3 ? 1 : 0.72) : 0,
                }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                style={{ transformOrigin: '0% 50%' }}
                className="h-full w-full rounded-full bg-[#FFFFFF]"
              />
            </div>
          );
        })}
      </div>

      {/* Explicit Criteria Indicators (icon + label, zero color-only state) */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
        {analysis.checks.map((item) => (
          <span
            key={item.key}
            className={`inline-flex items-center gap-1 text-[10px] transition-colors ${
              item.met ? 'text-[#FFFFFF]' : 'text-[#71717A]'
            }`}
          >
            <span
              className={`w-3 h-3 rounded-full border flex items-center justify-center ${
                item.met
                  ? 'bg-[#FFFFFF] border-[#FFFFFF] text-[#000000]'
                  : 'border-[#3F3F46] text-transparent'
              }`}
            >
              <Check className="w-2 h-2 stroke-[3]" />
            </span>
            <span>{item.label}</span>
          </span>
        ))}
      </div>
    </motion.div>
  );
}

/* ============================================================================
   6. PROFILE SETUP PREVIEW — Live Signup Identity Card Animation
   ============================================================================ */
interface ProfileSetupPreviewProps {
  name: string;
  role: 'student' | 'teacher';
  institutionName?: string;
  subjectSpecialty?: string;
  compact?: boolean;
}

export function ProfileSetupPreview({
  name,
  role,
  institutionName,
  subjectSpecialty,
  compact = false,
}: ProfileSetupPreviewProps) {
  const prefersReducedMotion = useReducedMotion();
  const trimmed = name.trim();
  const initials = useMemo(() => {
    if (!trimmed) return role === 'teacher' ? 'ED' : 'SC';
    const parts = trimmed.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }, [trimmed, role]);

  const subtitle =
    role === 'teacher'
      ? [institutionName?.trim(), subjectSpecialty?.trim()].filter(Boolean).join(' · ') ||
        'Educator Workspace Setup'
      : 'Student Profile · Cloud Sync Ready';

  return (
    <motion.div
      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className={`flex items-center gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] ${
        compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
      }`}
    >
      <motion.div
        key={initials}
        initial={prefersReducedMotion ? { opacity: 1 } : { scale: 0.85 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 22 }}
        className={`${
          compact ? 'w-8 h-8 text-xs' : 'w-9 h-9 text-xs'
        } rounded-lg bg-[#FFFFFF] text-[#000000] font-display font-bold flex items-center justify-center shrink-0 tracking-tight`}
      >
        {initials}
      </motion.div>
      <div className="min-w-0 flex-1 text-left">
        <p className="text-xs font-semibold text-[#FFFFFF] truncate">
          {trimmed || (role === 'teacher' ? 'New Educator Profile' : 'New Scholar Profile')}
        </p>
        <p className="text-[10px] text-[#A1A1AA] truncate">{subtitle}</p>
      </div>
      <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-[#A1A1AA] border border-[#292929] px-1.5 py-0.5 rounded-md shrink-0">
        {role === 'teacher' ? 'Educator' : 'Student'}
      </span>
    </motion.div>
  );
}

/* ============================================================================
   7. OTP CODE BOXES — Smooth 6-Cell Verification Code Input Animations
   ============================================================================ */
interface OtpCodeBoxesProps {
  value: string;
  onChange: (nextCode: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
}

export function OtpCodeBoxes({
  value,
  onChange,
  disabled = false,
  autoFocus = true,
}: OtpCodeBoxesProps) {
  const prefersReducedMotion = useReducedMotion();
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const digits = useMemo(() => {
    const clean = value.replace(/\D/g, '').slice(0, 6);
    return Array.from({ length: 6 }, (_, i) => clean[i] ?? '');
  }, [value]);

  useEffect(() => {
    if (!autoFocus || disabled) return;
    const id = window.setTimeout(() => {
      inputsRef.current[0]?.focus();
    }, 80);
    return () => window.clearTimeout(id);
  }, [autoFocus, disabled]);

  const setDigitAt = useCallback(
    (idx: number, char: string) => {
      const clean = char.replace(/\D/g, '');
      const next = [...digits];
      if (!clean) {
        next[idx] = '';
        onChange(next.join(''));
        return;
      }
      if (clean.length > 1) {
        // Multi-character input / autofill
        const chars = clean.slice(0, 6).split('');
        const merged = Array.from({ length: 6 }, (_, i) => chars[i] ?? '');
        onChange(merged.join(''));
        const focusTarget = Math.min(5, chars.length);
        inputsRef.current[focusTarget]?.focus();
        return;
      }
      next[idx] = clean;
      onChange(next.join(''));
      if (idx < 5) {
        inputsRef.current[idx + 1]?.focus();
      }
    },
    [digits, onChange],
  );

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (!digits[idx] && idx > 0) {
        e.preventDefault();
        const next = [...digits];
        next[idx - 1] = '';
        onChange(next.join(''));
        inputsRef.current[idx - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      e.preventDefault();
      inputsRef.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < 5) {
      e.preventDefault();
      inputsRef.current[idx + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    const focusTarget = Math.min(5, Math.max(0, pasted.length - 1));
    inputsRef.current[focusTarget]?.focus();
  };

  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-6 gap-1.5 sm:gap-2" role="group" aria-label="6-digit verification code">
        {digits.map((digit, idx) => (
          <motion.div
            key={idx}
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: prefersReducedMotion ? 0 : idx * 0.035, duration: 0.16 }}
            className="relative"
          >
            <input
              ref={(el) => {
                inputsRef.current[idx] = el;
              }}
              type="text"
              inputMode="numeric"
              autoComplete={idx === 0 ? 'one-time-code' : 'off'}
              maxLength={6}
              disabled={disabled}
              aria-label={`Verification digit ${idx + 1} of 6`}
              value={digit}
              onChange={(e) => setDigitAt(idx, e.target.value)}
              onKeyDown={(e) => handleKeyDown(idx, e)}
              onPaste={handlePaste}
              className={`w-full h-11 rounded-xl bg-[var(--bg-canvas)] border text-center font-mono text-base font-semibold text-[#FFFFFF] focus:outline-none transition-all ${
                digit
                  ? 'border-[#FFFFFF] bg-[#181818]'
                  : 'border-[var(--border-hairline)] focus:border-[#FFFFFF]'
              }`}
            />
          </motion.div>
        ))}
      </div>
    </div>
  );
}

/* ============================================================================
   8. SCARVEX AUTH LOADER — Custom Orbital Loader + Progress Feedback
   ============================================================================ */
interface ScarvexAuthLoaderProps {
  label: string;
  sublabel?: string;
  confirmed?: boolean;
  progress?: number;
  logoSrc?: string;
}

export function ScarvexAuthLoader({
  label,
  sublabel,
  confirmed = false,
  progress,
  logoSrc,
}: ScarvexAuthLoaderProps) {
  const prefersReducedMotion = useReducedMotion();
  const [pulsePct, setPulsePct] = useState(28);

  useEffect(() => {
    if (confirmed || typeof progress === 'number') return;
    const id = window.setInterval(() => {
      setPulsePct((prev) => (prev >= 88 ? 42 : prev + 14));
    }, 360);
    return () => window.clearInterval(id);
  }, [confirmed, progress]);

  const effectiveProgress = confirmed ? 100 : (progress ?? pulsePct);

  return (
    <motion.div
      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
      transition={{ duration: 0.18 }}
      className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 space-y-2"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3">
        <div className="relative w-8 h-8 flex items-center justify-center shrink-0">
          {!confirmed && (
            <>
              <span
                aria-hidden="true"
                className={`absolute inset-0 rounded-full border border-[#FFFFFF]/70 border-t-transparent ${
                  prefersReducedMotion ? '' : 'scarvex-auth-orbit'
                }`}
              />
              <span
                aria-hidden="true"
                className={`absolute inset-1 rounded-full border border-[#71717A] border-b-transparent ${
                  prefersReducedMotion ? '' : 'scarvex-auth-orbit-rev'
                }`}
              />
            </>
          )}

          {confirmed ? (
            <motion.span
              initial={prefersReducedMotion ? { scale: 1 } : { scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 460, damping: 18 }}
              className="w-7 h-7 rounded-full bg-[#FFFFFF] text-[#000000] flex items-center justify-center"
            >
              <Check className="w-4 h-4 stroke-[2.6]" />
            </motion.span>
          ) : logoSrc ? (
            <img
              src={logoSrc}
              alt=""
              className="w-4 h-4 rounded object-cover"
            />
          ) : (
            <span className="w-2 h-2 rounded-full bg-[#FFFFFF]" />
          )}
        </div>

        <div className="min-w-0 flex-1 text-left">
          <p className="text-xs font-semibold text-[#FFFFFF] truncate">{label}</p>
          {sublabel && (
            <p className="text-[10px] text-[#A1A1AA] truncate">{sublabel}</p>
          )}
        </div>

        <span className="font-mono text-[10px] text-[#A1A1AA] tabular-nums shrink-0">
          {effectiveProgress}%
        </span>
      </div>

      <div className="h-1 w-full rounded-full bg-[#222222] overflow-hidden">
        <motion.div
          animate={{ scaleX: Math.max(0.08, Math.min(1, effectiveProgress / 100)) }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          style={{ transformOrigin: '0% 50%' }}
          className="h-full w-full rounded-full bg-[#FFFFFF]"
        />
      </div>
    </motion.div>
  );
}

/* ============================================================================
   9. PHONE INPUT WITH COUNTRY CODE SELECTOR — Default India (+91)
   ============================================================================ */
interface PhoneInputWithCountryProps {
  countryIso: string;
  onCountryChange: (iso2: string) => void;
  phoneInput: string;
  onPhoneInputChange: (val: string) => void;
  disabled?: boolean;
  required?: boolean;
  heightClass?: string;
  ariaLabel?: string;
}

export function PhoneInputWithCountry({
  countryIso,
  onCountryChange,
  phoneInput,
  onPhoneInputChange,
  disabled = false,
  required = false,
  heightClass = 'min-h-[42px]',
  ariaLabel = 'Mobile number',
}: PhoneInputWithCountryProps) {
  const prefersReducedMotion = useReducedMotion();
  const [focused, setFocused] = useState(false);
  const selectedCountry = useMemo(
    () => findPhoneCountry(countryIso || DEFAULT_PHONE_COUNTRY_ISO),
    [countryIso],
  );
  const validation = useMemo(
    () => (phoneInput.trim() ? validateAndNormalizePhone(phoneInput, selectedCountry.iso2) : null),
    [phoneInput, selectedCountry.iso2],
  );

  return (
    <div className="space-y-1">
      <div
        className={`scarvex-input-shell relative flex items-center rounded-xl bg-[var(--bg-canvas)] border ${
          focused
            ? 'border-[#FFFFFF]'
            : validation?.valid
              ? 'border-[#FFFFFF]/65'
              : phoneInput.length > 0
                ? 'border-[#52525B]'
                : 'border-[var(--border-hairline)]'
        } ${heightClass}`}
      >
        <div className="relative flex items-center pl-2.5 pr-1 border-r border-[var(--border-hairline)] shrink-0">
          <select
            aria-label="Country dial code"
            value={selectedCountry.iso2}
            disabled={disabled}
            onChange={(e) => onCountryChange(e.target.value)}
            className="bg-transparent text-xs font-mono font-semibold text-[#FFFFFF] pr-1 py-1.5 focus:outline-none cursor-pointer max-w-[96px]"
          >
            {PHONE_COUNTRIES.map((c) => (
              <option key={c.iso2} value={c.iso2} className="bg-[#111111] text-[#FFFFFF]">
                {c.iso2} {c.dialCode}
              </option>
            ))}
          </select>
        </div>

        <motion.span
          aria-hidden="true"
          animate={
            prefersReducedMotion
              ? undefined
              : {
                  scale: focused ? 1.1 : 1,
                  color: focused || phoneInput.length > 0 ? '#FFFFFF' : '#71717A',
                }
          }
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          className="pl-2.5 pr-1.5 flex items-center justify-center pointer-events-none shrink-0 text-[#71717A]"
        >
          <Phone className="w-3.5 h-3.5" />
        </motion.span>

        <input
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          required={required}
          disabled={disabled}
          aria-label={ariaLabel}
          value={phoneInput}
          onChange={(e) => onPhoneInputChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={selectedCountry.example}
          className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none py-2 pr-2 font-mono tracking-tight"
        />

        {validation?.valid && (
          <span
            title={`Valid ${selectedCountry.name} mobile number`}
            className="mr-2.5 w-5 h-5 rounded-full bg-[#FFFFFF] text-[#000000] flex items-center justify-center shrink-0"
          >
            <Check className="w-3 h-3 stroke-[2.75]" />
          </span>
        )}
      </div>

      {phoneInput.trim().length > 0 && validation && !validation.valid && (
        <p className="text-[10px] text-[#A1A1AA] px-1">{validation.error}</p>
      )}
      {validation?.valid && (
        <p className="text-[10px] font-mono text-[#A1A1AA] px-1">
          E.164: {validation.e164} · {selectedCountry.name}
        </p>
      )}
    </div>
  );
}
