#!/usr/bin/env node
// post-facebook.mjs — Publica 1 post de foto por día en la Page de Merkao (Facebook)
// y en @merkao_marketplace (Instagram).
//
// Qué publica (reglas de dic 2026, ver catalogo.mjs):
//   - Texto de marca del día (posts/variants.json, rota 1→7, con temporada).
//   - Si hay "producto del día" (producto real de merkao.org, activo, con foto, que
//     no salió en los últimos 7 días): la imagen es SU foto real y se agrega su nombre,
//     precio y link https://merkao.org/productos/<id>. El reel del día usa el mismo.
//   - Si no hay producto disponible: solo el texto de marca con el logo de Merkao.
//   - Nunca se inventan productos, precios ni imágenes (sin Unsplash ni placeholders).
//
// Idempotente por día (America/Lima). Log append-only en fb-posts.log.
//
// Flags:
//   --dry-run        muestra qué publicaría, sin llamar a Meta ni tocar state.json
//   --force          ignora la guarda de "ya posteó hoy"
//   --index=N        fuerza una variante de texto (0-based)
//   --no-instagram   no publica en Instagram

import { readFileSync, writeFileSync, existsSync, appendFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { textosDeTemporada } from './temporada.mjs'
import { fetchCatalogo, historialComun, productoDelDia, imagenProducto, linkProducto } from './catalogo.mjs'
import { captionPost, IMAGEN_MARCA } from './textos.mjs'
import { cargarEnvMeta } from './env.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ENV_PATH = resolve(__dirname, '.env')
const STATE_PATH = resolve(__dirname, 'state.json')
const REEL_STATE_PATH = resolve(__dirname, 'reel-state.json')
const LOG_PATH = resolve(__dirname, 'fb-posts.log')
const VARIANTS_PATH = resolve(__dirname, '..', 'posts', 'variants.json')

const API_VERSION = 'v21.0'
const IG_API_VERSION = 'v22.0'
const TIMEZONE = 'America/Lima'

// ── 1. Args + env ─────────────────────────────────────────────
const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const force = args.includes('--force')
const noInstagram = args.includes('--no-instagram')
const forcedIndexArg = args.find((a) => a.startsWith('--index='))
const forcedIndex = forcedIndexArg ? parseInt(forcedIndexArg.split('=')[1], 10) : null

// Carga .env (local) y limpia espacios/saltos de línea de todas las variables (env.mjs):
// un secret con salto de línea rompía los headers de fetch y el post caía a Unsplash.
cargarEnvMeta({ envPath: ENV_PATH })
const PAGE_ID = process.env.META_PAGE_ID
const PAGE_TOKEN = process.env.META_PAGE_ACCESS_TOKEN
const IG_USER_ID = process.env.META_IG_USER_ID || null
const IG_ACCESS_TOKEN = process.env.META_IG_ACCESS_TOKEN || null
const SUPABASE_URL = process.env.SUPABASE_URL
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY
if (!dryRun && (!PAGE_ID || !PAGE_TOKEN)) bail('Faltan META_PAGE_ID o META_PAGE_ACCESS_TOKEN.')
if (!SUPABASE_URL || !SUPABASE_KEY) bail('Faltan SUPABASE_URL o SUPABASE_ANON_KEY (necesarias para elegir el producto del día).')

// ── 2. Textos de marca ────────────────────────────────────────
if (!existsSync(VARIANTS_PATH)) bail(`No existe ${VARIANTS_PATH}.`)
const hoyLima = dateInTz(new Date(), TIMEZONE)
const { temporada, variantes = [] } = textosDeTemporada(JSON.parse(readFileSync(VARIANTS_PATH, 'utf8')), hoyLima)
if (variantes.length === 0) bail('variants.json no tiene variantes válidas.')

// ── 3. State + idempotencia ───────────────────────────────────
const state = readJson(STATE_PATH, { lastIndex: -1, lastPostedDate: null, totalPosts: 0, history: [] })
if (state.lastPostedDate === hoyLima && !force && forcedIndex == null && !dryRun) {
  console.log(`[fb] ya se posteó hoy (${hoyLima} Lima). Saliendo. Usa --force para forzar.`)
  log(`SKIP today_already_posted date=${hoyLima}`)
  process.exit(0)
}
const nextIndex =
  forcedIndex != null
    ? ((forcedIndex % variantes.length) + variantes.length) % variantes.length
    : (state.lastIndex + 1) % variantes.length
const variante = variantes[nextIndex]
if (!variante || typeof variante.texto !== 'string') bail(`Variante en índice ${nextIndex} es inválida.`)

// ── 4. Producto del día (o ninguno) ───────────────────────────
// Si Supabase falla no se adivina nada: se publica solo el texto de marca con el logo.
let producto = null
try {
  const grupos = await fetchCatalogo(SUPABASE_URL, SUPABASE_KEY)
  const historial = historialComun(state, readJson(REEL_STATE_PATH, { history: [] }))
  producto = productoDelDia(grupos, historial, hoyLima)
  console.log(`[fb] catálogo: ${grupos.length} producto(s) publicable(s) → ${producto ? `producto del día "${producto.nombre}"` : 'ninguno disponible hoy'}`)
} catch (e) {
  console.warn(`[fb] ⚠ no se pudo leer el catálogo (${e.message}) → post de marca sin producto`)
  log(`WARN catalogo_failed msg="${e.message}"`)
}

let imagenUrl = producto ? imagenProducto(producto) : IMAGEN_MARCA
if (producto && !dryRun && !(await esJpegAccesible(imagenUrl))) {
  console.warn(`[fb] ⚠ la foto del producto no respondió como JPEG (${imagenUrl}) → post de marca sin producto`)
  log(`WARN product_image_unavailable product=${producto.id}`)
  producto = null
  imagenUrl = IMAGEN_MARCA
}

const fbCaption = captionPost({ variante, producto, hashtags: false })
const igCaption = captionPost({ variante, producto, hashtags: true })

console.log(`[fb] ${hoyLima} · temporada ${temporada} · variante #${nextIndex + 1}/${variantes.length} "${variante.enfoque}"`)
console.log(`[fb] imagen: ${imagenUrl}`)
console.log('───────────────────────────────────────')
console.log(fbCaption)
console.log('───────────────────────────────────────')

if (dryRun) {
  console.log('[fb] --dry-run: no se publica nada.')
  process.exit(0)
}

// ── 5. Facebook (/photos con la URL de la imagen) ─────────────
const fbUrl = new URL(`https://graph.facebook.com/${API_VERSION}/${PAGE_ID}/photos`)
const t0 = Date.now()
let data = {}
let res
try {
  const body = new URLSearchParams({ url: imagenUrl, caption: fbCaption, access_token: PAGE_TOKEN })
  res = await fetch(fbUrl, { method: 'POST', body })
  data = await res.json().catch(() => ({}))
} catch (e) {
  log(`ERROR network index=${nextIndex} msg="${e.message}"`)
  bail(`Error de red con Graph API: ${e.message}`)
}
const postIdRaw = data.post_id || data.id
if (!res.ok || !postIdRaw) {
  const errMsg = data?.error?.message || JSON.stringify(data).slice(0, 300)
  log(`ERROR api status=${res.status} index=${nextIndex} msg="${errMsg}"`)
  console.error(`[fb] ✗ Graph API ${res.status}:`, errMsg)
  console.log(`::error title=Facebook (post)::${res.status} ${errMsg}`)
  process.exit(1)
}
const postIdOnly = postIdRaw.includes('_') ? postIdRaw.split('_')[1] : postIdRaw
const postUrl = `https://www.facebook.com/${PAGE_ID}/posts/${postIdOnly}`
console.log(`[fb] ✓ publicado en ${Date.now() - t0}ms · ${postUrl}`)

// ── 6. Instagram ──────────────────────────────────────────────
let igResult = null
if (noInstagram) {
  console.log('[ig] --no-instagram → skip')
} else if (!IG_USER_ID || !IG_ACCESS_TOKEN) {
  console.log('[ig] META_IG_USER_ID o META_IG_ACCESS_TOKEN no seteadas → skip')
} else {
  try {
    igResult = await postToInstagram({ igUserId: IG_USER_ID, accessToken: IG_ACCESS_TOKEN, imageUrl: imagenUrl, caption: igCaption })
    console.log(`[ig] ✓ publicado · ${igResult.permalink || igResult.mediaId}`)
    log(`OK_IG media_id=${igResult.mediaId} ms=${igResult.elapsedMs}`)
  } catch (e) {
    igResult = { error: e.message }
    console.warn(`[ig] ✗ falló: ${e.message}`)
    log(`ERROR_IG msg="${e.message}"`)
    console.log(`::error title=Instagram (post)::${e.message}`)
    process.exitCode = 1 // FB ya salió: igual se guarda el estado
  }
}

// ── 7. State + log ────────────────────────────────────────────
const entrada = {
  fecha: new Date().toISOString(),
  fechaPeru: hoyLima,
  temporada,
  variantIndex: nextIndex,
  variantId: variante.id,
  enfoque: variante.enfoque,
  imagen: imagenUrl,
  product: producto ? { id: producto.id, nombre: producto.nombre, link: linkProducto(producto) } : null,
  fb: { postId: postIdRaw, photoId: data.id ?? null, url: postUrl },
  ig: igResult,
}
const newState = {
  lastIndex: nextIndex,
  lastPostedDate: hoyLima,
  totalPosts: (state.totalPosts || 0) + 1,
  history: [...(state.history || []), entrada].slice(-50),
}
writeFileSync(STATE_PATH, JSON.stringify(newState, null, 2), 'utf8')
log(`OK index=${nextIndex} product=${producto?.id ?? 'none'} fb_id=${postIdRaw} url=${postUrl}`)
console.log(`[fb] state.json actualizado. Total publicaciones: ${newState.totalPosts}`)

// ══════════════════════════════════════════════════════════════
//                       HELPERS
// ══════════════════════════════════════════════════════════════

function readJson(path, fallback) {
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback
}

/** La imagen tiene que responder 200 como JPEG (si /og.jpg redirige al logo, no se usa). */
async function esJpegAccesible(url) {
  try {
    const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20_000) })
    await r.arrayBuffer().catch(() => null)
    return r.status === 200 && (r.headers.get('content-type') || '').startsWith('image/jpeg')
  } catch {
    return false
  }
}

// Token de página de Facebook (EAA…) → graph.facebook.com.
// Token de "Instagram Login" (IG…) → graph.instagram.com.
function igApiBase(token) {
  const host = token.startsWith('IG') ? 'graph.instagram.com' : 'graph.facebook.com'
  return `https://${host}/${IG_API_VERSION}`
}

function dateInTz(d, tz) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

function log(msg) {
  try {
    appendFileSync(LOG_PATH, `${new Date().toISOString()}  ${msg}\n`, 'utf8')
  } catch (e) {
    console.warn('[fb] no se pudo escribir fb-posts.log:', e.message)
  }
}

function bail(msg) {
  console.error('ERROR:', msg)
  log(`ERROR_BAIL msg="${msg}"`)
  process.exit(1)
}

// Instagram API with Instagram Login: container → esperar FINISHED → media_publish.
// Docs: https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/content-publishing
async function postToInstagram({ igUserId, accessToken, imageUrl, caption }) {
  const t0 = Date.now()
  const IG_BASE = igApiBase(accessToken)

  const containerUrl = new URL(`${IG_BASE}/${igUserId}/media`)
  containerUrl.searchParams.set('image_url', imageUrl)
  containerUrl.searchParams.set('caption', caption)
  containerUrl.searchParams.set('access_token', accessToken)
  const containerRes = await fetch(containerUrl, { method: 'POST' })
  const containerData = await containerRes.json().catch(() => ({}))
  if (!containerRes.ok || !containerData.id) {
    const m = containerData?.error?.message || JSON.stringify(containerData).slice(0, 300)
    throw new Error(`container ${containerRes.status}: ${m}`)
  }
  const containerId = containerData.id

  await waitForIgContainerReady(containerId, accessToken)

  const publishUrl = new URL(`${IG_BASE}/${igUserId}/media_publish`)
  publishUrl.searchParams.set('creation_id', containerId)
  publishUrl.searchParams.set('access_token', accessToken)
  const publishRes = await fetch(publishUrl, { method: 'POST' })
  const publishData = await publishRes.json().catch(() => ({}))
  if (!publishRes.ok || !publishData.id) {
    const m = publishData?.error?.message || JSON.stringify(publishData).slice(0, 300)
    throw new Error(`publish ${publishRes.status}: ${m}`)
  }
  const mediaId = publishData.id

  let permalink = null
  try {
    const permUrl = new URL(`${IG_BASE}/${mediaId}`)
    permUrl.searchParams.set('fields', 'permalink')
    permUrl.searchParams.set('access_token', accessToken)
    const r = await fetch(permUrl)
    const j = await r.json()
    if (r.ok && j.permalink) permalink = j.permalink
  } catch {
    // el permalink es opcional
  }
  return { mediaId, containerId, permalink, elapsedMs: Date.now() - t0 }
}

// Máx. 5 consultas con espera creciente (1..5 s), como recomiendan los docs.
async function waitForIgContainerReady(containerId, accessToken, maxAttempts = 5) {
  const IG_BASE = igApiBase(accessToken)
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const u = new URL(`${IG_BASE}/${containerId}`)
    u.searchParams.set('fields', 'status_code,status')
    u.searchParams.set('access_token', accessToken)
    const r = await fetch(u)
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(`status check ${r.status}: ${j?.error?.message || JSON.stringify(j).slice(0, 200)}`)
    if (j.status_code === 'FINISHED') return
    if (j.status_code === 'ERROR' || j.status_code === 'EXPIRED') {
      throw new Error(`container status=${j.status_code} status="${j.status || ''}"`)
    }
    await new Promise((res) => setTimeout(res, attempt * 1000))
  }
  throw new Error('container no llegó a FINISHED en 5 intentos (~15s)')
}
