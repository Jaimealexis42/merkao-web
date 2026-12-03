#!/usr/bin/env node
// vista-previa.mjs — Muestra qué se publicaría los próximos N días, SIN publicar nada
// y sin tocar state.json ni reel-state.json. Usa las mismas reglas que el workflow.
//
//   node meta-api/vista-previa.mjs [--dias=3] [--desde=YYYY-MM-DD] [--json]
//
// Env: SUPABASE_URL y SUPABASE_ANON_KEY (o meta-api/.env).

import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { textosDeTemporada } from './temporada.mjs'
import { fetchCatalogo, historialComun, productoDelDia, imagenProducto, linkProducto } from './catalogo.mjs'
import { captionPost, captionReel, IMAGEN_MARCA } from './textos.mjs'
import { cargarEnvMeta } from './env.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const leer = (p, fallback) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fallback)
const arg = (nombre) => process.argv.find((a) => a.startsWith(`--${nombre}=`))?.split('=')[1]

cargarEnvMeta({ envPath: resolve(__dirname, '.env') })
const SUPABASE_URL = process.env.SUPABASE_URL
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY
if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Faltan SUPABASE_URL y SUPABASE_ANON_KEY.')
  process.exit(1)
}

function sumarDias(fecha, n) {
  return new Date(Date.parse(`${fecha}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
}
const hoyLima = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
const desde = arg('desde') ?? sumarDias(hoyLima, 1)
const dias = Number(arg('dias') ?? 3)

const statePosts = leer(resolve(__dirname, 'state.json'), { lastIndex: -1, history: [] })
const stateReels = leer(resolve(__dirname, 'reel-state.json'), { history: [] })
const archivo = leer(resolve(__dirname, '..', 'posts', 'variants.json'), null)
const grupos = await fetchCatalogo(SUPABASE_URL, SUPABASE_KEY)
const historial = historialComun(statePosts, stateReels)

const plan = []
let indice = statePosts.lastIndex ?? -1
for (let i = 0; i < dias; i++) {
  const fecha = sumarDias(desde, i)
  const { temporada, variantes, pieReel } = textosDeTemporada(archivo, fecha)
  indice = (indice + 1) % variantes.length
  const variante = variantes[indice]
  const producto = productoDelDia(grupos, historial, fecha)
  plan.push({
    fecha,
    temporada,
    variante: `#${indice + 1} ${variante.enfoque}`,
    producto: producto ? { id: producto.id, nombre: producto.nombre, link: linkProducto(producto), fotos: producto.fotos.length } : null,
    post: {
      imagen: producto ? imagenProducto(producto) : IMAGEN_MARCA,
      captionFacebook: captionPost({ variante, producto, hashtags: false }),
      captionInstagram: captionPost({ variante, producto, hashtags: true }),
    },
    reel: producto ? { caption: captionReel({ producto, pie: pieReel, hashtags: false }) } : null,
  })
  // Simula que ese día salió bien, para que el día siguiente respete los 7 días.
  if (producto) historial.push({ fechaPeru: fecha, product: { id: producto.id }, fb: { postId: 'simulado' } })
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ catalogo: grupos.map((g) => ({ ...g.producto, duplicados: g.ids })), plan }, null, 2))
} else {
  console.log(`Catálogo publicable: ${grupos.length} producto(s) (duplicados agrupados)`)
  for (const d of plan) {
    console.log(`\n══════ ${d.fecha} · ${d.temporada} · ${d.variante}`)
    console.log(`Producto del día: ${d.producto ? `${d.producto.nombre} (${d.producto.link})` : 'NINGUNO → post solo de marca, sin reel'}`)
    console.log(`Imagen del post: ${d.post.imagen}`)
    console.log('── Post (Facebook):\n' + d.post.captionFacebook)
    if (d.reel) console.log('── Reel (Facebook):\n' + d.reel.caption)
  }
}
