// Ejecutar: node --test meta-api/catalogo.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  claveDuplicado,
  productosPublicables,
  agruparDuplicados,
  publicadosRecientes,
  elegirProductoDelDia,
  linkProducto,
  productoDelDia,
  historialComun,
  DIAS_SIN_REPETIR,
} from './catalogo.mjs'

const SB = 'https://mlpsewryuaoklvokhejd.supabase.co'
const foto = (n) => `${SB}/storage/v1/object/public/productos/v/${n}.jpg`

function prod(over) {
  return {
    id: 'id-' + Math.random().toString(36).slice(2, 8),
    nombre: 'Producto',
    estado: 'activo',
    vendedor_id: 'v1',
    precio: 10,
    costo_envio: 0,
    ciudad: 'Lima',
    imagenes: [foto('a')],
    created_at: '2026-11-01T00:00:00Z',
    ...over,
  }
}

test('claveDuplicado: mismo vendedor y mismas palabras (sin importar orden, género ni signos) = misma clave', () => {
  const a = prod({ nombre: 'Alfombra Redonda de Yute – 120 cm' })
  const b = prod({ nombre: 'Alfombra de Yute Redondo – 120 cm ' })
  assert.equal(claveDuplicado(a), claveDuplicado(b))
  assert.equal(
    claveDuplicado(prod({ nombre: 'PANETON & PANETON PERSONALIZADO PARA EMPRESAS' })),
    claveDuplicado(prod({ nombre: 'Panetón & panetón personalizado para empresas ' })),
  )
})

test('claveDuplicado: colores distintos u otro vendedor = productos distintos', () => {
  assert.notEqual(
    claveDuplicado(prod({ nombre: 'Billetera Tommy Beige' })),
    claveDuplicado(prod({ nombre: 'Billetera Tommy azul' })),
  )
  assert.notEqual(
    claveDuplicado(prod({ nombre: 'Panetón', vendedor_id: 'v1' })),
    claveDuplicado(prod({ nombre: 'Panetón', vendedor_id: 'v2' })),
  )
})

test('productosPublicables: solo activos, con vendedor y con foto real del bucket de Merkao', () => {
  const ok = prod({ nombre: 'OK' })
  const filas = [
    ok,
    prod({ nombre: 'inactivo', estado: 'pausado' }),
    prod({ nombre: 'sin vendedor', vendedor_id: null }),
    prod({ nombre: 'sin fotos', imagenes: [] }),
    prod({ nombre: 'fotos null', imagenes: null }),
    prod({ nombre: 'placeholder', imagenes: ['https://picsum.photos/400'] }),
    prod({ nombre: 'unsplash', imagenes: ['https://images.unsplash.com/x.jpg'] }),
    prod({ nombre: 'sin precio', precio: null }),
  ]
  assert.deepEqual(productosPublicables(filas, SB).map((p) => p.nombre), ['OK'])
})

test('productosPublicables: solo conserva las fotos del bucket, en su orden', () => {
  const p = prod({ imagenes: [foto('x'), 'https://picsum.photos/1', foto('y')] })
  assert.deepEqual(productosPublicables([p], SB)[0].fotos, [foto('x'), foto('y')])
})

test('productosPublicables: la primera foto tiene que ser real (es la de la página y de og.jpg)', () => {
  const p = prod({ imagenes: ['https://picsum.photos/1', foto('x')] })
  assert.deepEqual(productosPublicables([p], SB), [])
})

test('agruparDuplicados: una entrada por producto; representante = más fotos y luego el más nuevo', () => {
  const a = prod({ id: 'a', nombre: 'Panetón', imagenes: [foto(1), foto(2), foto(3)], created_at: '2026-12-01T00:00:00Z' })
  const b = prod({ id: 'b', nombre: 'Panetón', imagenes: [foto(1), foto(2), foto(3), foto(4)], created_at: '2026-11-01T00:00:00Z' })
  const c = prod({ id: 'c', nombre: 'Trimoto' })
  const grupos = agruparDuplicados(productosPublicables([a, b, c], SB))
  assert.equal(grupos.length, 2)
  const paneton = grupos.find((g) => g.ids.includes('a'))
  assert.equal(paneton.producto.id, 'b')
  assert.deepEqual([...paneton.ids].sort(), ['a', 'b'])
})

test('publicadosRecientes: solo cuenta publicaciones con al menos un canal OK y dentro de 7 días', () => {
  const hist = [
    { fechaPeru: '2026-12-01', product: { id: 'x' }, fb: { videoId: '1' }, ig: { error: 'token' } },
    { fechaPeru: '2026-12-02', product: { id: 'y' }, fb: { error: 'f' }, ig: { error: 'i' } },
    { fechaPeru: '2026-11-25', product: { id: 'z' }, fb: { videoId: '2' } },
    { fechaPeru: '2026-11-26', product: { id: 'w' }, fb: { videoId: '3' } },
  ]
  const r = publicadosRecientes(hist, '2026-12-02')
  assert.equal(r.get('x'), '2026-12-01')
  assert.equal(r.has('y'), false, 'falló en todos los canales: no cuenta')
  assert.equal(r.has('z'), false, 'hace 7 días: ya se puede repetir')
  assert.equal(r.get('w'), '2026-11-26', 'hace 6 días: todavía no')
  assert.equal(DIAS_SIN_REPETIR, 7)
})

test('elegirProductoDelDia: salta lo publicado hace menos de 7 días, aunque haya sido con el id duplicado', () => {
  const a = prod({ id: 'a', nombre: 'Panetón', created_at: '2026-12-02T00:00:00Z' })
  const a2 = prod({ id: 'a2', nombre: 'Panetón', created_at: '2026-12-01T00:00:00Z' })
  const b = prod({ id: 'b', nombre: 'Trimoto', created_at: '2026-10-01T00:00:00Z' })
  const grupos = agruparDuplicados(productosPublicables([a, a2, b], SB))
  const hist = [{ fechaPeru: '2026-12-01', product: { id: 'a2' }, fb: { videoId: '1' } }]
  assert.equal(elegirProductoDelDia(grupos, hist, '2026-12-02').id, 'b')
})

test('elegirProductoDelDia: prioriza lo nunca publicado, luego lo publicado hace más tiempo', () => {
  const viejo = prod({ id: 'viejo', nombre: 'Cámara' })
  const nunca = prod({ id: 'nunca', nombre: 'Alfombra', created_at: '2026-01-01T00:00:00Z' })
  const grupos = agruparDuplicados(productosPublicables([viejo, nunca], SB))
  const hist = [{ fechaPeru: '2026-11-01', product: { id: 'viejo' }, fb: { videoId: '1' } }]
  assert.equal(elegirProductoDelDia(grupos, hist, '2026-12-02').id, 'nunca')
  const soloViejos = agruparDuplicados(productosPublicables([viejo], SB))
  assert.equal(elegirProductoDelDia(soloViejos, hist, '2026-12-02').id, 'viejo')
})

test('elegirProductoDelDia: si todo se publicó hace menos de 7 días, ese día no hay producto', () => {
  const a = prod({ id: 'a', nombre: 'Panetón' })
  const grupos = agruparDuplicados(productosPublicables([a], SB))
  const hist = [{ fechaPeru: '2026-11-30', product: { id: 'a' }, fb: { videoId: '1' } }]
  assert.equal(elegirProductoDelDia(grupos, hist, '2026-12-02'), null)
  assert.equal(elegirProductoDelDia([], [], '2026-12-02'), null)
})

test('productoDelDia: si hoy ya salió un producto (en el post), el reel usa el mismo', () => {
  const a = prod({ id: 'a', nombre: 'Panetón' })
  const b = prod({ id: 'b', nombre: 'Trimoto' })
  const grupos = agruparDuplicados(productosPublicables([a, b], SB))
  const hist = [{ fechaPeru: '2026-12-02', product: { id: 'b' }, fb: { postId: '1' } }]
  assert.equal(productoDelDia(grupos, hist, '2026-12-02').id, 'b')
  assert.equal(productoDelDia(grupos, hist, '2026-12-03').id, 'a')
})

test('productoDelDia: si el producto de hoy ya no está activo, no se reemplaza por otro', () => {
  const a = prod({ id: 'a', nombre: 'Panetón' })
  const grupos = agruparDuplicados(productosPublicables([a], SB))
  const hist = [{ fechaPeru: '2026-12-02', product: { id: 'borrado' }, fb: { postId: '1' } }]
  assert.equal(productoDelDia(grupos, hist, '2026-12-02'), null)
})

test('historialComun junta posts y reels en un mismo formato', () => {
  const posts = {
    history: [
      { fechaPeru: '2026-11-30', image: { source: 'unsplash' }, fbPostId: 'p0' },
      { fechaPeru: '2026-12-01', image: { source: 'merkao_product', product_id: 'x' }, fbPostId: 'p1', ig: { error: 'token' } },
      { fechaPeru: '2026-12-02', product: { id: 'y' }, fb: { postId: 'p2' }, ig: null },
    ],
  }
  const reels = { history: [{ fechaPeru: '2026-12-02', product: { id: 'z' }, fb: { videoId: 'v' }, ig: { error: 'e' } }] }
  const h = historialComun(posts, reels)
  assert.deepEqual(
    h.map((e) => [e.fechaPeru, e.product.id, !!e.fb && !e.fb.error]),
    [['2026-12-01', 'x', true], ['2026-12-02', 'y', true], ['2026-12-02', 'z', true]],
  )
})

test('linkProducto apunta a la página real del producto', () => {
  assert.equal(linkProducto({ id: 'abc' }), 'https://merkao.org/productos/abc')
})
