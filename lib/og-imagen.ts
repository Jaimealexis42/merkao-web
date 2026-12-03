import { createHash } from 'node:crypto'

/** Bucket público donde los vendedores suben las fotos de producto. */
const PREFIJO_FOTOS = '/storage/v1/object/public/productos/'

/** Hash corto de la URL de la foto: versiona /og.jpg?v= para que el caché se renueve si cambia la foto. */
export function hashFoto(url: string): string {
  return createHash('sha256').update(url).digest('hex').slice(0, 16)
}

/**
 * Solo procesamos fotos del bucket `productos` del Supabase de Merkao, por https.
 * Evita que la ruta /og.jpg descargue URLs arbitrarias.
 */
export function esFotoDeMerkao(url: string, supabaseOrigin: string | undefined): boolean {
  if (!supabaseOrigin) return false
  try {
    const foto = new URL(url)
    const origen = new URL(supabaseOrigin)
    return (
      foto.protocol === 'https:' &&
      foto.host === origen.host &&
      foto.pathname.startsWith(PREFIJO_FOTOS) &&
      !url.includes('..')
    )
  } catch {
    return false
  }
}

export function rutaOgImagen(id: string, foto: string): string {
  return `/productos/${encodeURIComponent(id)}/og.jpg?v=${hashFoto(foto)}`
}

export function primeraFoto(imagenes: readonly string[] | null | undefined): string | null {
  const primera = Array.isArray(imagenes) ? imagenes[0]?.trim() : undefined
  return primera || null
}

export type DecisionOg =
  | { tipo: 'logo' }
  | { tipo: 'redirigir'; ruta: string }
  | { tipo: 'procesar'; foto: string }

type EntradaOg = {
  id: string
  imagenes: readonly string[] | null | undefined
  v: string | null
  supabaseOrigin: string | undefined
}

/** Decide qué hace /productos/[id]/og.jpg sin tocar la imagen: así un ?v= inventado nunca la reprocesa. */
export function decidirOg({ id, imagenes, v, supabaseOrigin }: EntradaOg): DecisionOg {
  const foto = primeraFoto(imagenes)
  if (!foto || !esFotoDeMerkao(foto, supabaseOrigin)) return { tipo: 'logo' }
  if (v !== hashFoto(foto)) return { tipo: 'redirigir', ruta: rutaOgImagen(id, foto) }
  return { tipo: 'procesar', foto }
}
