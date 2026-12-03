// catalogo.mjs — Qué productos se pueden publicar en Facebook/Instagram y cuál toca hoy.
//
// Reglas (decididas por el dueño de Merkao, dic 2026):
//   - Solo productos reales de merkao.org: estado 'activo', con vendedor y con al
//     menos una foto subida al bucket `productos` del Supabase de Merkao.
//     Las mismas condiciones con las que /productos/[id] muestra la página.
//   - Nunca se inventan productos, precios ni imágenes (nada de Unsplash ni placeholders).
//   - Un producto publicado dos veces por el mismo vendedor cuenta como uno.
//   - Un producto no se repite antes de 7 días. Si no hay ninguno disponible,
//     ese día no se publica producto.

import { esFotoDeMerkao, rutaOgImagen } from '../lib/og-imagen.ts'

export const SITE_URL = 'https://merkao.org'
export const DIAS_SIN_REPETIR = 7

const PALABRAS_VACIAS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'con', 'para', 'en', 'un', 'una', 'por', 'a'])

/** Forma básica de una palabra: sin plural ni género (redonda/redondo/redondas -> redond). */
function raiz(palabra) {
  if (palabra.length <= 3) return palabra
  return palabra.replace(/s$/, '').replace(/[ao]$/, '')
}

/**
 * Mismo vendedor + mismas palabras del nombre (sin importar orden, tildes, signos,
 * mayúsculas, plural ni género) = el mismo producto publicado dos veces.
 */
export function claveDuplicado(p) {
  const palabras = String(p.nombre ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w && !PALABRAS_VACIAS.has(w))
    .map(raiz)
  return `${p.vendedor_id}|${[...new Set(palabras)].sort().join(' ')}`
}

/** Filas de Supabase -> productos publicables, con `fotos` = solo las del bucket de Merkao. */
export function productosPublicables(filas, supabaseOrigin) {
  const salida = []
  for (const p of Array.isArray(filas) ? filas : []) {
    if (p?.estado !== 'activo' || !p.vendedor_id || !p.id || !String(p.nombre ?? '').trim()) continue
    const precio = Number(p.precio)
    if (p.precio == null || !Number.isFinite(precio) || precio <= 0) continue
    const imagenes = (Array.isArray(p.imagenes) ? p.imagenes : []).map((u) => String(u ?? '').trim())
    // La primera foto es la que muestra la página y la que sirve /og.jpg: tiene que ser real.
    if (!esFotoDeMerkao(imagenes[0], supabaseOrigin)) continue
    const fotos = imagenes.filter((u) => esFotoDeMerkao(u, supabaseOrigin))
    salida.push({
      id: p.id,
      nombre: String(p.nombre).trim(),
      vendedor_id: p.vendedor_id,
      ciudad: p.ciudad ? String(p.ciudad).trim() : null,
      precio,
      costoEnvio: Number(p.costo_envio) || 0,
      fotos,
      created_at: p.created_at ?? null,
    })
  }
  return salida
}

/** Agrupa duplicados. Representante: el que tiene más fotos; si empatan, el más nuevo. */
export function agruparDuplicados(productos) {
  const grupos = new Map()
  for (const p of productos) {
    const clave = claveDuplicado(p)
    const g = grupos.get(clave)
    if (!g) {
      grupos.set(clave, { clave, producto: p, ids: [p.id] })
      continue
    }
    const mejor =
      p.fotos.length > g.producto.fotos.length ||
      (p.fotos.length === g.producto.fotos.length && String(p.created_at) > String(g.producto.created_at))
    grupos.set(clave, { clave, producto: mejor ? p : g.producto, ids: [...g.ids, p.id] })
  }
  return [...grupos.values()]
}

function diasEntre(desde, hasta) {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000)
}

function salioEnAlgunCanal(h) {
  const canales = [h.fb, h.ig].filter(Boolean)
  return canales.some((c) => !c.error)
}

/** id de producto -> última fecha (Lima) en que se publicó de verdad, dentro de los últimos 7 días. */
export function publicadosRecientes(historial, hoyLima) {
  const recientes = new Map()
  for (const h of Array.isArray(historial) ? historial : []) {
    const id = h?.product?.id
    if (!id || !h.fechaPeru || !salioEnAlgunCanal(h)) continue
    const dias = diasEntre(h.fechaPeru, hoyLima)
    if (dias < 0 || dias >= DIAS_SIN_REPETIR) continue
    if (!recientes.has(id) || recientes.get(id) < h.fechaPeru) recientes.set(id, h.fechaPeru)
  }
  return recientes
}

/** Última fecha (Lima) en que salió cualquier id del grupo, en todo el historial; null si nunca. */
function ultimaPublicacion(grupo, historial) {
  let ultima = null
  for (const h of historial) {
    if (!grupo.ids.includes(h?.product?.id) || !salioEnAlgunCanal(h)) continue
    if (!ultima || h.fechaPeru > ultima) ultima = h.fechaPeru
  }
  return ultima
}

/**
 * Producto del día o null. Primero los nunca publicados, luego los publicados hace más
 * tiempo; si empatan, el más nuevo en Merkao. Determinista: la vista previa coincide.
 */
export function elegirProductoDelDia(grupos, historial, hoyLima) {
  const hist = Array.isArray(historial) ? historial : []
  const recientes = publicadosRecientes(hist, hoyLima)
  const disponibles = grupos
    .filter((g) => !g.ids.some((id) => recientes.has(id)))
    .map((g) => ({ g, ultima: ultimaPublicacion(g, hist) }))
  if (disponibles.length === 0) return null
  disponibles.sort((a, b) => {
    if (a.ultima !== b.ultima) {
      if (a.ultima === null) return -1
      if (b.ultima === null) return 1
      return a.ultima < b.ultima ? -1 : 1
    }
    return String(b.g.producto.created_at).localeCompare(String(a.g.producto.created_at))
  })
  return disponibles[0].g.producto
}

/**
 * El producto del día es uno solo para el post y el reel: si hoy ya salió uno, se reutiliza
 * (si sigue activo; si no, ese día no hay producto). Si no, se elige con las reglas de arriba.
 */
export function productoDelDia(grupos, historial, hoyLima) {
  const hist = Array.isArray(historial) ? historial : []
  const deHoy = hist.find((h) => h?.fechaPeru === hoyLima && h.product?.id && salioEnAlgunCanal(h))
  if (deHoy) {
    const grupo = grupos.find((g) => g.ids.includes(deHoy.product.id))
    return grupo ? grupo.producto : null
  }
  return elegirProductoDelDia(grupos, hist, hoyLima)
}

/**
 * Historial de state.json (posts) + reel-state.json (reels) en un formato común:
 * { fechaPeru, product: { id }, fb, ig }. Solo entradas que mostraron un producto.
 * Los posts viejos guardaban el producto en image.product_id y el id de FB en fbPostId.
 */
export function historialComun(statePosts, stateReels) {
  const comun = []
  for (const h of statePosts?.history ?? []) {
    const id = h.product?.id ?? (h.image?.source === 'merkao_product' ? h.image.product_id : null)
    if (!id) continue
    comun.push({ fechaPeru: h.fechaPeru, product: { id }, fb: h.fb ?? (h.fbPostId ? { postId: h.fbPostId } : null), ig: h.ig ?? null })
  }
  for (const h of stateReels?.history ?? []) {
    if (!h.product?.id) continue
    comun.push({ fechaPeru: h.fechaPeru, product: { id: h.product.id }, fb: h.fb ?? null, ig: h.ig ?? null })
  }
  return comun.sort((a, b) => a.fechaPeru.localeCompare(b.fechaPeru))
}

export function linkProducto(p) {
  return `${SITE_URL}/productos/${p.id}`
}

/** Primera foto real del producto, reducida a JPEG ≤ 300 KB por merkao.org (Instagram exige JPEG). */
export function imagenProducto(p) {
  return `${SITE_URL}${rutaOgImagen(p.id, p.fotos[0])}`
}

/** Descarga los productos activos desde Supabase REST. Throws si la API falla. */
export async function fetchCatalogo(supabaseUrlCrudo, anonKeyCrudo) {
  // Por si llega un secret con espacios o salto de línea: fetch rechaza headers con \n.
  const supabaseUrl = String(supabaseUrlCrudo ?? '').replace(/\s+/g, '')
  const anonKey = String(anonKeyCrudo ?? '').replace(/\s+/g, '')
  if (!supabaseUrl || !anonKey) throw new Error('faltan SUPABASE_URL o SUPABASE_ANON_KEY')
  const url = new URL(supabaseUrl.replace(/\/+$/, '') + '/rest/v1/productos')
  url.searchParams.set('select', 'id,nombre,estado,vendedor_id,ciudad,precio,costo_envio,imagenes,created_at')
  url.searchParams.set('estado', 'eq.activo')
  url.searchParams.set('vendedor_id', 'not.is.null')
  url.searchParams.set('limit', '1000')
  const r = await fetch(url, {
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
    signal: AbortSignal.timeout(20_000),
  })
  if (!r.ok) {
    const body = await r.text().catch(() => '')
    throw new Error(`supabase productos ${r.status}: ${body.slice(0, 200)}`)
  }
  const filas = await r.json()
  return agruparDuplicados(productosPublicables(filas, supabaseUrl))
}
