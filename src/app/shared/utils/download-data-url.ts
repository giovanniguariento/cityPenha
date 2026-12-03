/**
 * Saves a data-URL image. Prefers Web Share with File on mobile (iOS/Android),
 * then `<a download>`, then opening the image in a new tab.
 */
export async function downloadDataUrlImage(
  dataUrl: string,
  filename: string
): Promise<'shared' | 'downloaded' | 'opened'> {
  const file = await dataUrlToFile(dataUrl, filename);

  if (
    file &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] }))
  ) {
    try {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    } catch (err) {
      // User cancel — don't fall through to forced download.
      if (isAbortError(err)) throw err;
    }
  }

  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();

  // iOS Safari often ignores download on data: URLs — open as fallback so the user can save.
  if (looksLikeIos()) {
    window.open(dataUrl, '_blank', 'noopener');
    return 'opened';
  }
  return 'downloaded';
}

async function dataUrlToFile(dataUrl: string, filename: string): Promise<File | null> {
  try {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return new File([blob], filename, { type: blob.type || 'image/png' });
  } catch {
    return null;
  }
}

function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: string }).name === 'AbortError'
  );
}

function looksLikeIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}
