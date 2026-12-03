// Ejecutar: node --test meta-api/textos.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { captionPost, captionReel, bloqueProducto, nombreHablado, IMAGEN_MARCA } from './textos.mjs'

const producto = { id: 'abc', nombre: 'Alfombra de Yute – 120 cm', ciudad: 'Lima', precio: 67, costoEnvio: 0 }
const variante = { texto: '¿Tienes un negocio? Abre tu tienda gratis en merkao.org/vende' }

test('bloqueProducto lleva nombre, ciudad, precio real con IGV y tarifa, y el link del producto', () => {
  const b = bloqueProducto(producto)
  assert.match(b, /🛍️ Alfombra de Yute – 120 cm · Lima/)
  assert.match(b, /S\/ 81\.43 \(incluye IGV y tarifa de servicio de 3%\) · envío aparte/)
  assert.match(b, /https:\/\/merkao\.org\/productos\/abc/)
})

test('captionPost sin producto no menciona ningún producto ni precio', () => {
  const c = captionPost({ variante, producto: null, hashtags: false })
  assert.equal(c, variante.texto)
  assert.doesNotMatch(c, /🛍️|productos\/|S\/ \d/)
})

test('captionPost con producto agrega el bloque; hashtags solo si se piden', () => {
  const fb = captionPost({ variante, producto, hashtags: false })
  const ig = captionPost({ variante, producto, hashtags: true })
  assert.ok(fb.startsWith(variante.texto))
  assert.match(fb, /productos\/abc/)
  assert.doesNotMatch(fb, /#merkao/)
  assert.match(ig, /#merkao/)
})

test('captionReel = producto + pie de temporada', () => {
  const c = captionReel({ producto, pie: '✨ Descúbrelo en merkao.org', hashtags: false })
  assert.match(c, /^🛍️ Alfombra/)
  assert.match(c, /Descúbrelo en merkao\.org$/)
})

test('nombreHablado: corta a 40 entre palabras y no termina en conector', () => {
  assert.equal(nombreHablado('PANETON & PANETON PERSONALIZADO PARA EMPRESAS '), 'PANETON & PANETON PERSONALIZADO')
  assert.equal(nombreHablado('Alfombra de Yute Redondo – 120 cm'), 'Alfombra de Yute Redondo – 120 cm')
  assert.equal(nombreHablado('Nacimiento estilo Pop hecho a mano – 5 piezas y más cosas'), 'Nacimiento estilo Pop hecho a mano')
  assert.equal(nombreHablado('CAMARA PARA AUTO'), 'CAMARA PARA AUTO')
  assert.ok(nombreHablado('x'.repeat(10) + ' ' + 'y'.repeat(50)).length <= 40)
})

test('la imagen de marca es un JPEG de merkao.org', () => {
  assert.equal(IMAGEN_MARCA, 'https://merkao.org/marca/merkao-post.jpg')
})
