export function sanitizeExternalHttpUrl(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return undefined;
  if (/[\s"'<>\\]/.test(trimmed)) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return undefined;
    }
    return trimmed;
  } catch {
    return undefined;
  }
}

export function sanitizeAssetUrl(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return undefined;
  if (/^\/api\/connect\/uploads\/[^\s"'<>\\]+$/.test(trimmed)) {
    return trimmed;
  }
  return sanitizeExternalHttpUrl(trimmed);
}

export function sanitizeAvatarUrl(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^preset:[a-zA-Z0-9_-]{1,48}$/.test(trimmed)) {
    return trimmed;
  }
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return sanitizeAssetUrl(trimmed);
}

export function sanitizeImageDataUrl(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const compact = raw.trim().replace(/\s+/g, '');
  if (!compact || compact.length > 600_000) return undefined;
  if (/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(compact)) {
    return compact;
  }
  return undefined;
}

export function sanitizeCssBackgroundUrl(raw?: string | null): string | undefined {
  const safe = sanitizeAssetUrl(raw);
  if (!safe) return undefined;
  if (/[()"'\\\s]/.test(safe)) return undefined;
  return `url(${safe})`;
}
