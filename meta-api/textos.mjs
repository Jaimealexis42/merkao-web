// textos.mjs — Captions de los posts y reels de Merkao. Solo datos reales del producto.
import { precioReel } from './precio.mjs'
import { linkProducto, SITE_URL } from './catalogo.mjs'

export const IG_HASHTAGS = '#merkao #marketplaceperuano #emprendedoresperuanos #peruano'
/** Imagen de marca (logo Merkao, JPEG 1080×1080) para los posts sin producto. Instagram solo acepta JPEG. */
export const IMAGEN_MARCA = `${SITE_URL}/marca/merkao-post.jpg`

/** Bloque con los datos reales del producto: nombre, ciudad, precio y link. */
export function bloqueProducto(p) {
  const precio = precioReel(p)
  return [
    `🛍️ ${p.nombre}${p.ciudad ? ` · ${p.ciudad}` : ''}`,
    precio.caption,
    `👉 Cómpralo con Pago Escrow: ${linkProducto(p)}`,
  ].join('\n')
}

/** Post de foto: texto de marca del día + (si hay) el producto del día. */
export function captionPost({ variante, producto, hashtags }) {
  const partes = [variante.texto]
  if (producto) partes.push(bloqueProducto(producto))
  if (hashtags) partes.push(IG_HASHTAGS)
  return partes.join('\n\n')
}

const CONECTORES_FINALES = /(?:\s+(?:de|del|la|las|el|los|y|e|o|con|para|en|por|a|al|un|una|&|[-–,]))+$/i

/**
 * Nombre del producto para la voz del reel: máx. 40 caracteres, cortado entre palabras.
 * Si es largo, primero se quita lo que va tras un guion; nunca termina en "para", "de", "&"…
 */
export function nombreHablado(nombre) {
  const limpio = String(nombre)
    .replace(/—/g, ',')
    .replace(/\//g, ' ')
    .replace(/"/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  const sinGuion = limpio.length > 40 ? limpio.replace(/^(.+?)\s[–-]\s.*$/, '$1') : limpio
  const corto = sinGuion.length > 40 ? sinGuion.slice(0, 41).replace(/\s+\S*$/, '') : sinGuion
  return corto.replace(CONECTORES_FINALES, '').trim()
}

/** Reel: siempre de un producto real. */
export function captionReel({ producto, pie, hashtags }) {
  const partes = [bloqueProducto(producto), pie]
  if (hashtags) partes.push(IG_HASHTAGS)
  return partes.join('\n\n')
}
