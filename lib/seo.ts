import type { Metadata } from 'next'
import { esFotoDeMerkao, primeraFoto, rutaOgImagen } from './og-imagen.ts'

export const SITE_URL = 'https://merkao.org'
/** Logo de Merkao (1000×1000, fondo opaco) para compartir productos sin foto. */
export const OG_LOGO = `${SITE_URL}/og-merkao.png`

const MAX_DESCRIPCION = 160
const MAX_OG_DESCRIPCION = 150

/** Normaliza espacios y recorta en palabra a `max` caracteres (incluida la elipsis). */
export function recortar(texto: string, max: number): string {
  const limpio = texto.replace(/\s+/g, ' ').trim()
  if (limpio.length <= max) return limpio
  const corte = limpio.slice(0, max - 1)
  const espacio = corte.lastIndexOf(' ')
  const base = espacio > 0 ? corte.slice(0, espacio) : corte
  return `${base.trimEnd()}…`
}

/** Primera foto del producto como URL absoluta; si no hay una válida, el logo. */
export function imagenAbsoluta(imagenes: readonly string[] | null | undefined): string {
  const primera = Array.isArray(imagenes) ? imagenes[0]?.trim() : undefined
  if (!primera) return OG_LOGO
  if (/^https?:\/\//i.test(primera)) return primera
  if (primera.startsWith('/') && !primera.startsWith('//')) return new URL(primera, SITE_URL).toString()
  return OG_LOGO
}

export function metadataPagina(ruta: string, nombre: string, descripcion: string): Metadata {
  return {
    title: `${nombre.trim()} | Merkao`,
    description: recortar(descripcion, MAX_DESCRIPCION),
    alternates: { canonical: ruta },
  }
}

type ProductoSeo = {
  nombre: string
  descripcion: string | null
  imagenes: readonly string[] | null
}

type ImagenOg = { url: string; alt: string; width?: number; height?: number; type?: string }

/** Foto del bucket de Merkao -> versión reducida /og.jpg; otra URL -> tal cual; sin foto -> logo. */
function imagenOg(id: string, nombre: string, imagenes: ProductoSeo['imagenes'], supabaseOrigin: string | undefined): ImagenOg {
  const foto = primeraFoto(imagenes)
  if (foto && esFotoDeMerkao(foto, supabaseOrigin)) {
    return { url: `${SITE_URL}${rutaOgImagen(id, foto)}`, alt: nombre, type: 'image/jpeg' }
  }
  const imagen = imagenAbsoluta(imagenes)
  return imagen === OG_LOGO
    ? { url: imagen, width: 1000, height: 1000, alt: 'Merkao' }
    : { url: imagen, alt: nombre }
}

export function metadataProducto(
  id: string,
  producto: ProductoSeo,
  supabaseOrigin: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_URL,
) {
  const ruta = `/productos/${id}`
  const nombre = producto.nombre.trim()
  const descripcion = producto.descripcion?.trim() || `Compra ${nombre} en Merkao con Pago Escrow.`

  return {
    ...metadataPagina(ruta, nombre, descripcion),
    openGraph: {
      type: 'website',
      siteName: 'Merkao',
      locale: 'es_PE',
      title: nombre,
      description: recortar(descripcion, MAX_OG_DESCRIPCION),
      url: `${SITE_URL}${ruta}`,
      images: [imagenOg(id, nombre, producto.imagenes, supabaseOrigin)],
    },
  } satisfies Metadata
}
