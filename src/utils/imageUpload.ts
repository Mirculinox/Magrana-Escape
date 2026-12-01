import { supabase } from './supabase';

/**
 * Redimensiona y comprime una imagen en el navegador a WebP (máx. 1280x720, ~120-180 KB)
 * antes de subirla a Supabase Storage (0 ms de CPU en Vercel).
 */
export async function compressImageToWebp(
  file: File,
  maxWidth = 1280,
  maxHeight = 720,
  quality = 0.82
): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const ratio = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height);
  const targetW = Math.max(1, Math.round(bitmap.width * ratio));
  const targetH = Math.max(1, Math.round(bitmap.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo inicializar el lienzo de compresión');

  ctx.drawImage(bitmap, 0, 0, targetW, targetH);
  bitmap.close();

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error('No se pudo comprimir la imagen a WebP'));
        resolve(blob);
      },
      'image/webp',
      quality
    );
  });
}

export async function uploadSceneImage(
  file: File,
  teacherId: string,
  roomId: string,
  sceneId: string
): Promise<string> {
  const webpBlob = await compressImageToWebp(file);
  const storagePath = `${teacherId}/${roomId}/${sceneId}_${Date.now()}.webp`;

  const { error } = await supabase.storage
    .from('escape-assets')
    .upload(storagePath, webpBlob, {
      contentType: 'image/webp',
      upsert: true,
    });

  if (error) {
    throw new Error(`Error al subir imagen: ${error.message}`);
  }

  const { data } = supabase.storage.from('escape-assets').getPublicUrl(storagePath);
  return data.publicUrl;
}
