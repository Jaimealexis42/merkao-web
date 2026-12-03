import sharp from 'sharp'

/** WhatsApp corta en 600 KB; apuntamos a 300 KB para ir sobrados. */
export const MAX_BYTES_SALIDA = 300 * 1024
/** Límite de descarga de la foto original. */
export const MAX_BYTES_ENTRADA = 20 * 1024 * 1024
/** Evita bombas de descompresión (≈ 8000×6000). */
const MAX_PIXELES_ENTRADA = 50_000_000

/** Escalones de lado máximo y calidad: se usa el primero que quede bajo MAX_BYTES_SALIDA. */
const ESCALONES = [
  { lado: 1200, calidad: 75 },
  { lado: 1200, calidad: 60 },
  { lado: 1000, calidad: 55 },
  { lado: 800, calidad: 50 },
  { lado: 600, calidad: 45 },
] as const

/** Convierte la foto a JPEG (máx 1200 px, fondo blanco si tenía transparencia) bajo 300 KB. */
export async function reducirFoto(original: Buffer): Promise<Buffer> {
  for (const { lado, calidad } of ESCALONES) {
    const salida = await sharp(original, { limitInputPixels: MAX_PIXELES_ENTRADA })
      .rotate()
      .resize({ width: lado, height: lado, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: calidad, mozjpeg: true })
      .toBuffer()
    if (salida.length <= MAX_BYTES_SALIDA) return salida
  }
  throw new Error('no se pudo reducir la foto bajo el límite de og:image')
}
