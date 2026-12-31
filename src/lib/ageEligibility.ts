export type AgeEligibilityBand = 'under_13' | '13_to_17' | '18_plus';

export interface AgeCalculationResult {
  valid: boolean;
  error?: string;
  exactAge?: number;
  birthYear?: number;
  birthMonth?: number;
  ageBand?: AgeEligibilityBand;
  isMinor?: boolean;
  isAdult?: boolean;
}

export interface PendingDobPayload {
  dateOfBirth: string;
  guardianName?: string;
  guardianEmail?: string;
  guardianRelationship?: 'Parent' | 'Legal Guardian';
  createdAtIso: string;
}

const PENDING_DOB_KEY = 'scarvex_pending_dob_v1';

/**
 * Computes age deterministically in UTC across Web, Android, and Windows
 * using the exact same rules as serverParentalConsent.ts.
 */
export function calculateAgeFromDob(dobIso: string, nowMs = Date.now()): AgeCalculationResult {
  const cleaned = typeof dobIso === 'string' ? dobIso.trim().slice(0, 20) : '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleaned);
  if (!match) {
    return { valid: false, error: 'Please select a valid date of birth (YYYY-MM-DD).' };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return { valid: false, error: 'Date of birth contains an invalid month or day.' };
  }

  const dobDate = new Date(Date.UTC(year, month - 1, day));
  if (
    dobDate.getUTCFullYear() !== year ||
    dobDate.getUTCMonth() !== month - 1 ||
    dobDate.getUTCDate() !== day
  ) {
    return { valid: false, error: 'Date of birth is not a valid calendar date.' };
  }

  if (dobDate.getTime() > nowMs) {
    return { valid: false, error: 'Date of birth cannot be in the future.' };
  }

  const now = new Date(nowMs);
  let age = now.getUTCFullYear() - year;
  const curMonth = now.getUTCMonth() + 1;
  const curDay = now.getUTCDate();
  if (curMonth < month || (curMonth === month && curDay < day)) {
    age -= 1;
  }

  if (age < 3 || age > 120) {
    return { valid: false, error: 'Please enter a valid learner date of birth.' };
  }

  const ageBand: AgeEligibilityBand = age < 13 ? 'under_13' : age < 18 ? '13_to_17' : '18_plus';
  const isMinor = age < 18;
  return {
    valid: true,
    exactAge: age,
    birthYear: year,
    birthMonth: month,
    ageBand,
    isMinor,
    isAdult: !isMinor,
  };
}

/**
 * Stores pending DOB in a dedicated key so LegalContext clearing its own consent
 * payload cannot wipe the DOB before ConsentContext submits it to the server.
 */
export function savePendingDobForServer(payload: PendingDobPayload): void {
  try {
    localStorage.setItem(PENDING_DOB_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export function readPendingDobForServer(): PendingDobPayload | null {
  try {
    const raw = localStorage.getItem(PENDING_DOB_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingDobPayload>;
    if (!parsed || typeof parsed.dateOfBirth !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(parsed.dateOfBirth)) {
      return null;
    }
    return {
      dateOfBirth: parsed.dateOfBirth,
      guardianName: typeof parsed.guardianName === 'string' ? parsed.guardianName : undefined,
      guardianEmail: typeof parsed.guardianEmail === 'string' ? parsed.guardianEmail : undefined,
      guardianRelationship:
        parsed.guardianRelationship === 'Legal Guardian' ? 'Legal Guardian' : 'Parent',
      createdAtIso: typeof parsed.createdAtIso === 'string' ? parsed.createdAtIso : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function clearPendingDobForServer(): void {
  try {
    localStorage.removeItem(PENDING_DOB_KEY);
  } catch {
    // ignore
  }
}
