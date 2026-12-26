export interface ValidationResult<T = string> {
  ok: boolean;
  value?: T;
  error?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(raw: string): ValidationResult<string> {
  const value = String(raw || '').trim().toLowerCase();
  if (!value) return { ok: false, error: 'Email address is required.' };
  if (value.length > 254 || !EMAIL_RE.test(value)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  return { ok: true, value };
}

export function validateTextLength(
  raw: string,
  options: { label: string; min?: number; max: number },
): ValidationResult<string> {
  const value = String(raw || '').trim();
  const min = options.min ?? 0;
  if (value.length < min) {
    return {
      ok: false,
      error: `${options.label} must be at least ${min} character${min === 1 ? '' : 's'}.`,
    };
  }
  if (value.length > options.max) {
    return {
      ok: false,
      error: `${options.label} cannot exceed ${options.max} characters.`,
    };
  }
  return { ok: true, value };
}

export function validateHttpsUrl(raw: string): ValidationResult<string> {
  const value = String(raw || '').trim();
  if (!value) return { ok: false, error: 'URL is required.' };
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'Only secure HTTPS URLs are allowed.' };
    }
    if (parsed.username || parsed.password) {
      return { ok: false, error: 'URLs cannot contain embedded credentials.' };
    }
    return { ok: true, value: parsed.toString() };
  } catch {
    return { ok: false, error: 'Please enter a valid URL.' };
  }
}

export interface FileUploadPolicy {
  allowedExtensions: readonly string[];
  allowedMimeTypes?: readonly string[];
  maxBytes: number;
  label?: string;
}

export const UPLOAD_POLICIES = {
  model3d: {
    label: '3D model',
    allowedExtensions: ['.glb', '.gltf', '.obj'],
    allowedMimeTypes: [
      '',
      'application/octet-stream',
      'model/gltf-binary',
      'model/gltf+json',
      'application/json',
      'text/plain',
    ],
    maxBytes: 15 * 1024 * 1024,
  },
  image: {
    label: 'image',
    allowedExtensions: ['.png', '.jpg', '.jpeg', '.webp'],
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 10 * 1024 * 1024,
  },
  pdf: {
    label: 'PDF document',
    allowedExtensions: ['.pdf'],
    allowedMimeTypes: ['application/pdf'],
    maxBytes: 25 * 1024 * 1024,
  },
} as const satisfies Record<string, FileUploadPolicy>;

export function validateFileUpload(
  file: { name: string; size: number; type?: string },
  policy: FileUploadPolicy,
): ValidationResult<{ name: string; size: number; extension: string }> {
  const label = policy.label ?? 'file';
  const name = String(file?.name || '').trim();
  if (!name) return { ok: false, error: `Please select a ${label}.` };

  const dotIdx = name.lastIndexOf('.');
  const extension = dotIdx >= 0 ? name.slice(dotIdx).toLowerCase() : '';
  const allowedExts = policy.allowedExtensions.map((ext) => ext.toLowerCase());
  if (!allowedExts.includes(extension)) {
    return {
      ok: false,
      error: `Unsupported ${label} format. Allowed: ${allowedExts.join(', ')}.`,
    };
  }

  if (policy.allowedMimeTypes && policy.allowedMimeTypes.length > 0) {
    const mime = String(file.type || '').toLowerCase().trim();
    if (mime && !policy.allowedMimeTypes.includes(mime)) {
      return {
        ok: false,
        error: `Unexpected ${label} MIME type (${mime}).`,
      };
    }
  }

  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: `Selected ${label} appears to be empty.` };
  }

  if (file.size > policy.maxBytes) {
    const maxMb = (policy.maxBytes / (1024 * 1024)).toFixed(0);
    return {
      ok: false,
      error: `${label[0].toUpperCase()}${label.slice(1)} exceeds the ${maxMb} MB limit.`,
    };
  }

  return { ok: true, value: { name, size: file.size, extension } };
}
