export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
}

export function downloadFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load image'));
    };

    img.src = url;
  });
}

export async function getImageDimensions(file: File): Promise<{ width: number; height: number }> {
  const img = await loadImage(file);
  return { width: img.width, height: img.height };
}

export async function stripMetadata(file: File): Promise<Blob> {
  const img = await loadImage(file);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('Failed to get canvas context');
  }

  canvas.width = img.width;
  canvas.height = img.height;

  ctx.drawImage(img, 0, 0);

  const type = file.type === 'image/png' || file.type === 'image/webp' ? file.type : 'image/jpeg';

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Failed to create blob'));
        }
      },
      type,
      0.95
    );
  });
}

function drawToCanvas(
  img: HTMLImageElement,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  mimeType: string
): void {
  canvas.width = width;
  canvas.height = height;
  // JPEG has no alpha channel, so transparent pixels would encode as black
  if (mimeType === 'image/jpeg') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);
}

export function getResizeOutputType(file: File): { mimeType: string; extension: string } {
  if (file.type === 'image/png') return { mimeType: 'image/png', extension: 'png' };
  if (file.type === 'image/webp') return { mimeType: 'image/webp', extension: 'webp' };
  return { mimeType: 'image/jpeg', extension: 'jpg' };
}

export async function compressImage(
  file: File,
  quality: number,
  format: 'jpeg' | 'webp' | 'png'
): Promise<{ blob: Blob; width: number; height: number }> {
  const img = await loadImage(file);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('Failed to get canvas context');
  }

  const mimeType = format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
  drawToCanvas(img, canvas, ctx, img.width, img.height, mimeType);
  const qualityValue = format === 'png' ? 1 : quality / 100;

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve({ blob, width: img.width, height: img.height });
        } else {
          reject(new Error('Failed to create blob'));
        }
      },
      mimeType,
      qualityValue
    );
  });
}

export interface DownsizeSettings {
  maxWidth: number;
  maxHeight: number;
  quality: number; // 0–1
  format: 'image/jpeg' | 'image/png' | 'image/webp';
}

export interface DownsizeResult {
  blob: Blob;
  originalWidth: number;
  originalHeight: number;
  newWidth: number;
  newHeight: number;
  originalSize: number;
  newSize: number;
  fileName: string;
}

export async function downsizeImage(file: File, settings: DownsizeSettings): Promise<DownsizeResult> {
  const img = await loadImage(file);

  const originalWidth = img.width;
  const originalHeight = img.height;

  let newWidth = originalWidth;
  let newHeight = originalHeight;

  if (newWidth > settings.maxWidth) {
    newHeight = Math.round(newHeight * (settings.maxWidth / newWidth));
    newWidth = settings.maxWidth;
  }
  if (newHeight > settings.maxHeight) {
    newWidth = Math.round(newWidth * (settings.maxHeight / newHeight));
    newHeight = settings.maxHeight;
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  drawToCanvas(img, canvas, ctx, newWidth, newHeight, settings.format);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode image'));
          return;
        }

        const ext = settings.format === 'image/png' ? '.png' : settings.format === 'image/webp' ? '.webp' : '.jpg';
        const baseName = file.name.replace(/\.[^.]+$/, '');
        const fileName = `${baseName}-resized${ext}`;

        resolve({
          blob,
          originalWidth,
          originalHeight,
          newWidth,
          newHeight,
          originalSize: file.size,
          newSize: blob.size,
          fileName,
        });
      },
      settings.format,
      settings.format !== 'image/png' ? settings.quality : undefined
    );
  });
}

export async function resizeImage(
  file: File,
  maxWidth: number,
  maxHeight: number,
  maintainAspect: boolean
): Promise<Blob> {
  const img = await loadImage(file);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('Failed to get canvas context');
  }

  let { width, height } = img;

  if (maintainAspect) {
    const aspectRatio = width / height;

    if (width > maxWidth) {
      width = maxWidth;
      height = width / aspectRatio;
    }

    if (height > maxHeight) {
      height = maxHeight;
      width = height * aspectRatio;
    }
  } else {
    width = maxWidth;
    height = maxHeight;
  }

  const { mimeType } = getResizeOutputType(file);
  drawToCanvas(img, canvas, ctx, width, height, mimeType);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Failed to create blob'));
        }
      },
      mimeType,
      0.92
    );
  });
}
