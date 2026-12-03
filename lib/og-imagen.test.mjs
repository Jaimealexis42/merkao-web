// Ejecutar: node --test lib/og-imagen.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { hashFoto, esFotoDeMerkao, rutaOgImagen, decidirOg } from './og-imagen.ts'
import { reducirFoto, MAX_BYTES_SALIDA } from './og-reducir.ts'

const SB = 'https://mlpsewryuaoklvokhejd.supabase.co'
const FOTO = `${SB}/storage/v1/object/public/productos/tienda-1/123-abc.png`

test('hashFoto es estable, corto y cambia con la URL', () => {
  assert.equal(hashFoto(FOTO), hashFoto(FOTO))
  assert.match(hashFoto(FOTO), /^[0-9a-f]{16}$/)
  assert.notEqual(hashFoto(FOTO), hashFoto(FOTO + 'x'))
})

test('esFotoDeMerkao solo acepta el bucket productos del Supabase de Merkao', () => {
  assert.equal(esFotoDeMerkao(FOTO, SB), true)
  assert.equal(esFotoDeMerkao(`${SB}/`.slice(0, -1) + '/storage/v1/object/public/otro/x.png', SB), false)
  assert.equal(esFotoDeMerkao('https://evil.com/storage/v1/object/public/productos/x.png', SB), false)
  assert.equal(esFotoDeMerkao(`http://mlpsewryuaoklvokhejd.supabase.co/storage/v1/object/public/productos/x.png`, SB), false)
  assert.equal(esFotoDeMerkao(`${SB}/storage/v1/object/public/productos/../privado/x.png`, SB), false)
  assert.equal(esFotoDeMerkao(`https://mlpsewryuaoklvokhejd.supabase.co.evil.com/storage/v1/object/public/productos/x.png`, SB), false)
  assert.equal(esFotoDeMerkao('no es url', SB), false)
  assert.equal(esFotoDeMerkao(FOTO, undefined), false)
})

test('rutaOgImagen lleva el hash de la foto en ?v=', () => {
  assert.equal(rutaOgImagen('abc-1', FOTO), `/productos/abc-1/og.jpg?v=${hashFoto(FOTO)}`)
})

test('decidirOg: sin producto o sin foto válida -> logo', () => {
  assert.deepEqual(decidirOg({ id: 'a', imagenes: null, v: 'x', supabaseOrigin: SB }), { tipo: 'logo' })
  assert.deepEqual(decidirOg({ id: 'a', imagenes: [], v: 'x', supabaseOrigin: SB }), { tipo: 'logo' })
  assert.deepEqual(decidirOg({ id: 'a', imagenes: ['https://evil.com/x.png'], v: 'x', supabaseOrigin: SB }), { tipo: 'logo' })
})

test('decidirOg: ?v= ausente o distinto -> redirige a la URL correcta sin procesar', () => {
  const correcta = rutaOgImagen('a', FOTO)
  assert.deepEqual(decidirOg({ id: 'a', imagenes: [FOTO], v: null, supabaseOrigin: SB }), { tipo: 'redirigir', ruta: correcta })
  assert.deepEqual(decidirOg({ id: 'a', imagenes: [FOTO], v: 'otro', supabaseOrigin: SB }), { tipo: 'redirigir', ruta: correcta })
})

test('decidirOg: ?v= correcto -> procesar la primera foto', () => {
  assert.deepEqual(
    decidirOg({ id: 'a', imagenes: [` ${FOTO} `, 'otra'], v: hashFoto(FOTO), supabaseOrigin: SB }),
    { tipo: 'procesar', foto: FOTO },
  )
})

async function pngRuidoso(ancho, alto, conAlfa) {
  const canales = conAlfa ? 4 : 3
  const raw = Buffer.alloc(ancho * alto * canales)
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 2654435761) >>> 24
  return sharp(raw, { raw: { width: ancho, height: alto, channels: canales } }).png().toBuffer()
}

test('reducirFoto: PNG grande -> JPEG de máx 1200 px y menos de 300 KB', async () => {
  const entrada = await pngRuidoso(2400, 1800, true)
  assert.ok(entrada.length > MAX_BYTES_SALIDA, 'la entrada de prueba debe ser pesada')
  const salida = await reducirFoto(entrada)
  const meta = await sharp(salida).metadata()
  assert.equal(meta.format, 'jpeg')
  assert.ok(meta.width <= 1200 && meta.height <= 1200, `${meta.width}x${meta.height}`)
  assert.ok(salida.length <= MAX_BYTES_SALIDA, `${salida.length} bytes`)
})

test('reducirFoto no agranda fotos chicas', async () => {
  const salida = await reducirFoto(await pngRuidoso(400, 300, false))
  const meta = await sharp(salida).metadata()
  assert.deepEqual([meta.width, meta.height], [400, 300])
})

test('reducirFoto rechaza datos que no son imagen', async () => {
  await assert.rejects(reducirFoto(Buffer.from('no soy una imagen')))
})
