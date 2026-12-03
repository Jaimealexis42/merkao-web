// Ejecutar: node --test lib/seo.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recortar, imagenAbsoluta, metadataProducto, SITE_URL, OG_LOGO } from './seo.ts'
import { hashFoto } from './og-imagen.ts'

test('recortar deja intacto un texto corto y normaliza espacios', () => {
  assert.equal(recortar('  Hola   mundo\n ', 150), 'Hola mundo')
})

test('recortar corta en palabra y no pasa de 150 caracteres', () => {
  const largo = 'palabra '.repeat(40)
  const r = recortar(largo, 150)
  assert.ok(r.length <= 150, `largo ${r.length}`)
  assert.ok(r.endsWith('…'))
  assert.ok(!r.includes('palabr…'), 'no corta a mitad de palabra')
})

test('recortar sin espacios corta duro', () => {
  const r = recortar('x'.repeat(300), 150)
  assert.equal(r.length, 150)
})

test('imagenAbsoluta respeta URLs https y resuelve rutas relativas', () => {
  const sb = 'https://mlpsewryuaoklvokhejd.supabase.co/storage/v1/object/public/productos/a.jpg'
  assert.equal(imagenAbsoluta([sb, 'otra']), sb)
  assert.equal(imagenAbsoluta(['/img/a.jpg']), `${SITE_URL}/img/a.jpg`)
})

test('imagenAbsoluta usa el logo si no hay foto válida', () => {
  assert.equal(imagenAbsoluta(null), OG_LOGO)
  assert.equal(imagenAbsoluta([]), OG_LOGO)
  assert.equal(imagenAbsoluta(['  ']), OG_LOGO)
  assert.equal(imagenAbsoluta(['javascript:alert(1)']), OG_LOGO)
  assert.equal(imagenAbsoluta(['sin-barra.jpg']), OG_LOGO)
  assert.equal(imagenAbsoluta(['//evil.com/x.jpg']), OG_LOGO)
})

test('metadataProducto arma title, description y Open Graph completo', () => {
  const desc = 'Alfombra tejida a mano en Cusco con lana de alpaca. '.repeat(5)
  const m = metadataProducto('abc-123', {
    nombre: ' Alfombra andina ',
    descripcion: desc,
    imagenes: ['https://cdn.example.com/a.jpg'],
  })
  assert.equal(m.title, 'Alfombra andina | Merkao')
  assert.deepEqual(m.alternates, { canonical: '/productos/abc-123' })
  assert.equal(m.openGraph.title, 'Alfombra andina')
  assert.ok(m.openGraph.description.length <= 150)
  assert.equal(m.openGraph.url, `${SITE_URL}/productos/abc-123`)
  assert.equal(m.openGraph.images[0].url, 'https://cdn.example.com/a.jpg')
  assert.equal(m.openGraph.images[0].alt, 'Alfombra andina')
})

test('metadataProducto con foto de Supabase usa la versión reducida /og.jpg?v=hash', () => {
  const sb = 'https://mlpsewryuaoklvokhejd.supabase.co'
  const foto = `${sb}/storage/v1/object/public/productos/t1/foto.png`
  const m = metadataProducto('abc-123', { nombre: 'Panetón', descripcion: 'Rico', imagenes: [foto] }, sb)
  assert.equal(m.openGraph.images[0].url, `${SITE_URL}/productos/abc-123/og.jpg?v=${hashFoto(foto)}`)
  assert.equal(m.openGraph.images[0].type, 'image/jpeg')
})

test('metadataProducto sin descripción ni fotos usa texto por defecto y logo', () => {
  const m = metadataProducto('x1', { nombre: 'Café', descripcion: null, imagenes: null })
  assert.equal(m.openGraph.description, 'Compra Café en Merkao con Pago Escrow.')
  assert.equal(m.openGraph.images[0].url, OG_LOGO)
  assert.equal(m.openGraph.images[0].width, 1000)
})
