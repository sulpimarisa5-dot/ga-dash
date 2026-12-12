export interface CompressedCameraPhoto {
  dataUrl: string;
  base64: string;
  mimeType: 'image/jpeg';
  fileName: string;
  sizeBytes: number;
  width: number;
  height: number;
}

function estimateBase64Bytes(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function encodeCanvasAutoCompress(
  canvas: HTMLCanvasElement,
  filePrefix: string,
  maxBytes = 320_000,
): CompressedCameraPhoto {
  let quality = 0.78;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  let base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  let sizeBytes = estimateBase64Bytes(base64);

  while (sizeBytes > maxBytes && quality > 0.36) {
    quality = Math.max(0.35, Number((quality - 0.1).toFixed(2)));
    dataUrl = canvas.toDataURL('image/jpeg', quality);
    base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
    sizeBytes = estimateBase64Bytes(base64);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const cleanPrefix = filePrefix.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'temuan';
  return {
    dataUrl,
    base64,
    mimeType: 'image/jpeg',
    fileName: `${cleanPrefix}_${stamp}.jpg`,
    sizeBytes,
    width: canvas.width,
    height: canvas.height,
  };
}

export function compressVideoFrameToJpeg(
  video: HTMLVideoElement,
  filePrefix = 'temuan',
  maxDimension = 1280,
): CompressedCameraPhoto {
  const srcW = video.videoWidth || 1280;
  const srcH = video.videoHeight || 720;
  const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas tidak tersedia untuk kompresi foto.');
  }
  ctx.drawImage(video, 0, 0, targetW, targetH);
  return encodeCanvasAutoCompress(canvas, filePrefix);
}

export function compressImageFileToJpeg(
  file: File,
  filePrefix = 'temuan',
  maxDimension = 1280,
): Promise<CompressedCameraPhoto> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || 1280;
        const srcH = img.naturalHeight || 720;
        const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas tidak tersedia untuk kompresi foto.'));
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        URL.revokeObjectURL(objectUrl);
        resolve(encodeCanvasAutoCompress(canvas, filePrefix));
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err instanceof Error ? err : new Error('Gagal mengompresi foto kamera.'));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('File foto kamera tidak dapat dibaca.'));
    };
    img.src = objectUrl;
  });
}
