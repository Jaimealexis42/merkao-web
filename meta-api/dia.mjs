#!/usr/bin/env node
// dia.mjs — ¿Ya salió lo de hoy (día de Lima)? Lo usa el workflow, que corre a las
// 12:43, 14:43 y 16:43 UTC: el primer horario publica y los otros dos solo actúan si
// el anterior no llegó a publicar (GitHub retrasa o se salta crons).
//
// Cada script además tiene su propia guarda (state.json / reel-state.json), así que
// esto solo evita instalar ffmpeg y armar el job cuando no hay nada que hacer.
//
//   node meta-api/dia.mjs   → escribe completo=true|false en $GITHUB_OUTPUT

import { readFileSync, existsSync, appendFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

export function estadoDelDia(statePost, stateReel, hoyLima) {
  const postListo = statePost?.lastPostedDate === hoyLima
  const reelListo = stateReel?.lastReelDate === hoyLima
  const postDeHoy = (statePost?.history ?? []).findLast?.((h) => h.fechaPeru === hoyLima)
  // Si el post de hoy salió solo de marca, ese día no hubo producto: no hay reel que hacer.
  const sinProductoHoy = postListo && postDeHoy != null && !postDeHoy.product
  return { postListo, reelListo, completo: postListo && (reelListo || sinProductoHoy) }
}

export function hoyEnLima(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(d)
}

const esCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (esCli) {
  const dir = dirname(fileURLToPath(import.meta.url))
  const leer = (n) => (existsSync(resolve(dir, n)) ? JSON.parse(readFileSync(resolve(dir, n), 'utf8')) : null)
  const hoy = hoyEnLima()
  const e = estadoDelDia(leer('state.json'), leer('reel-state.json'), hoy)
  console.log(`[dia] ${hoy} Lima · post: ${e.postListo ? 'ya salió' : 'pendiente'} · reel: ${e.reelListo ? 'ya salió' : 'pendiente'} → ${e.completo ? 'nada que hacer' : 'publicar'}`)
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `completo=${e.completo}\n`)
}
