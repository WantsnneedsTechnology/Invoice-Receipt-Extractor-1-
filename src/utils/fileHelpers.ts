export function generateSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '');
  const rand = Math.random().toString(36).slice(2, 9);
  return `${cleanPrefix}_${Date.now()}_${rand}`;
}

export function slugifyFieldKey(label: string): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return slug || `field_${Date.now()}`;
}

export function isSafeDocumentDataUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  return (
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=\s]+$/i.test(url) ||
    /^data:application\/pdf;base64,[a-zA-Z0-9+/=\s]+$/i.test(url)
  );
}

export function safeGoogleSheetsUrl(
  url: string | null | undefined,
  spreadsheetId: string
): string {
  const cleanId = encodeURIComponent(spreadsheetId.replace(/[^a-zA-Z0-9_-]/g, ''));
  const fallback = `https://docs.google.com/spreadsheets/d/${cleanId}/edit`;
  if (!url || typeof url !== 'string') return fallback;
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'docs.google.com' &&
      parsed.pathname.startsWith('/spreadsheets/')
    ) {
      return parsed.toString();
    }
  } catch {
    // fallback below
  }
  return fallback;
}

export async function fileToOptimizedPayload(file: File): Promise<{
  dataUrl: string;
  base64Data: string;
  mimeType: string;
}> {
  const mimeType = file.type || 'image/png';

  // Keep PDFs and small animated GIFs untouched
  if (
    mimeType === 'application/pdf' ||
    mimeType === 'image/gif' ||
    !mimeType.startsWith('image/')
  ) {
    const dataUrl = await readFileAsDataUrl(file);
    const base64Data = dataUrl.split(',')[1] || '';
    return { dataUrl, base64Data, mimeType };
  }

  // Keep very small images untouched; optimize larger scans to <=1400px JPEG for fast OCR upload
  const rawDataUrl = await readFileAsDataUrl(file);
  if (file.size <= 220_000 && mimeType === 'image/jpeg') {
    const base64Data = rawDataUrl.split(',')[1] || '';
    return { dataUrl: rawDataUrl, base64Data, mimeType };
  }

  try {
    const img = await loadImage(rawDataUrl);
    const maxDim = 1400;
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;

    if (width <= maxDim && height <= maxDim && file.size <= 280_000) {
      return {
        dataUrl: rawDataUrl,
        base64Data: rawDataUrl.split(',')[1] || '',
        mimeType,
      };
    }

    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.round(width * ratio);
      height = Math.round(height * ratio);
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        dataUrl: rawDataUrl,
        base64Data: rawDataUrl.split(',')[1] || '',
        mimeType,
      };
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const outMime = 'image/jpeg';
    const compressedUrl = canvas.toDataURL(outMime, 0.85);
    return {
      dataUrl: compressedUrl,
      base64Data: compressedUrl.split(',')[1] || '',
      mimeType: outMime,
    };
  } catch {
    return {
      dataUrl: rawDataUrl,
      base64Data: rawDataUrl.split(',')[1] || '',
      mimeType,
    };
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

export function splitIntoChunks(str: string, chunkSize = 700_000): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < str.length; i += chunkSize) {
    chunks.push(str.slice(i, i + chunkSize));
  }
  return chunks.length > 0 ? chunks : [''];
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTimestamp(ts: unknown): string {
  if (!ts) return 'Just now';
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts) {
    const d = (ts as { toDate: () => Date }).toDate();
    return d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return 'Just now';
}
