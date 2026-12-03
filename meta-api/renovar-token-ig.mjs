#!/usr/bin/env node
// renovar-token-ig.mjs — Renueva el token de Instagram (META_IG_ACCESS_TOKEN) por otros 60 días.
//
// Lo corre .github/workflows/merkao-ig-token-refresh.yml una vez por semana. Meta solo
// renueva tokens que tienen al menos 24 h y que todavía NO vencieron: un token vencido
// ya no se puede renovar y hay que generarlo de nuevo en el panel de Meta.
//
// Antes de devolver el token nuevo comprueba con /me que es de @merkao_marketplace.
// Nunca imprime el token: lo escribe en el archivo indicado por --salida=RUTA y el
// workflow lo guarda en el secret con `gh secret set`.
//
// Docs: https://developers.facebook.com/docs/instagram-platform/reference/refresh_access_token

import { writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cargarEnvMeta } from './env.mjs'

export const CUENTA_IG = 'merkao_marketplace'
const BASE = 'https://graph.instagram.com'
const MIN_DIAS = 30 // un token renovado dura ~60 días; menos que esto es raro

async function leerJson(res) {
  return res.json().catch(() => ({}))
}

/** Renueva y verifica. Devuelve { token, dias }. Los errores nunca incluyen tokens. */
export async function renovarTokenIg({ token, igUserId, fetch: f = globalThis.fetch }) {
  if (!token) throw new Error('falta META_IG_ACCESS_TOKEN')
  if (!igUserId) throw new Error('falta META_IG_USER_ID')

  const url = new URL(`${BASE}/refresh_access_token`)
  url.searchParams.set('grant_type', 'ig_refresh_token')
  url.searchParams.set('access_token', token)
  const res = await f(url, { signal: AbortSignal.timeout(20_000) })
  const j = await leerJson(res)
  if (!res.ok) {
    // El mensaje de Meta puede repetir el token: solo se informan status y código.
    throw new Error(`renovación rechazada (HTTP ${res.status}, code ${j?.error?.code ?? '?'})`)
  }
  if (typeof j.access_token !== 'string' || !j.access_token) throw new Error('respuesta sin access_token')
  const dias = Math.floor(Number(j.expires_in) / 86_400)
  if (!Number.isFinite(dias) || dias < MIN_DIAS) throw new Error(`vigencia inesperada (${j.expires_in} s)`)

  const me = new URL(`${BASE}/me`)
  me.searchParams.set('fields', 'user_id,username')
  me.searchParams.set('access_token', j.access_token)
  const rMe = await f(me, { signal: AbortSignal.timeout(20_000) })
  const jMe = await leerJson(rMe)
  const cuenta = Array.isArray(jMe?.data) ? jMe.data[0] : jMe
  if (!rMe.ok || String(cuenta?.user_id) !== String(igUserId) || cuenta?.username !== CUENTA_IG) {
    throw new Error(`el token renovado no es de @${CUENTA_IG} (HTTP ${rMe.status}); no se guarda`)
  }
  return { token: j.access_token, dias }
}

// ── CLI ───────────────────────────────────────────────────────
const esCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (esCli) {
  const salida = process.argv.find((a) => a.startsWith('--salida='))?.split('=')[1]
  if (!salida) {
    console.error('Uso: node renovar-token-ig.mjs --salida=RUTA')
    process.exit(1)
  }
  cargarEnvMeta({ envPath: resolve(dirname(fileURLToPath(import.meta.url)), '.env') })
  try {
    const { token, dias } = await renovarTokenIg({
      token: process.env.META_IG_ACCESS_TOKEN,
      igUserId: process.env.META_IG_USER_ID,
    })
    // GitHub Actions: oculta el token en cualquier log posterior.
    if (process.env.GITHUB_ACTIONS) console.log(`::add-mask::${token}`)
    writeFileSync(salida, token, { encoding: 'utf8', mode: 0o600 })
    console.log(`[ig-token] ✓ renovado y verificado (@${CUENTA_IG}); vence en ${dias} días`)
  } catch (e) {
    console.error(`[ig-token] ✗ ${e.message}`)
    console.log(`::error title=Token de Instagram::${e.message}`)
    process.exit(1)
  }
}
