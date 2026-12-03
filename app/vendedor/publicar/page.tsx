'use client'
import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/useAuth'
import { comisionEfectiva, getPct, mesesCalendario, MESES_GRATIS, recibeVendedor } from '@/lib/comisiones'
import { calcularPrecios, fmt, precioFinal } from '@/lib/precios'
import { Icon } from '@/lib/icons'

const CATEGORIAS_MAP: { nombre: string; id: number }[] = [
  { nombre: 'Ropa y Moda',    id: 1 },
  { nombre: 'Electrónicos',   id: 2 },
  { nombre: 'Alimentos',      id: 3 },
  { nombre: 'Artesanías',     id: 4 },
  { nombre: 'Hogar',          id: 5 },
  { nombre: 'Autos y Motos',  id: 6 },
  { nombre: 'Agrícola',       id: 7 },
  { nombre: 'Otros',          id: 8 },
  { nombre: 'Salud y Belleza', id: 9 },
  { nombre: 'Deportes',       id: 10 },
  { nombre: 'Juguetes',       id: 11 },
  { nombre: 'Libros',         id: 12 },
]

const CIUDADES_PERU = [
  'Lima', 'Arequipa', 'Trujillo', 'Chiclayo', 'Piura', 'Iquitos',
  'Cusco', 'Huancayo', 'Tacna', 'Pucallpa', 'Cajamarca', 'Chimbote',
  'Ayacucho', 'Juliaca', 'Ica', 'Puno', 'Huánuco', 'Tarapoto',
]

const MAX_FOTOS = 4
const MAX_MB = 5

export default function PublicarProducto() {
  const { user } = useAuth()
  const fileRef = useRef<HTMLInputElement>(null)

  const [form, setForm] = useState({
    nombre: '',
    descripcion: '',
    precio: '',
    precio_mayoreo: '',
    cantidad_minima_mayoreo: '',
    costo_envio: '0',
    ciudad: '',
    categoria_id: '',
    stock: '1',
  })
  const [imageFiles, setImageFiles]       = useState<File[]>([])
  const [imagePreviews, setImagePreviews] = useState<string[]>([])
  const [loading, setLoading]             = useState(false)
  const [exito, setExito]                 = useState(false)
  const [error, setError]                 = useState('')
  const [sinTienda, setSinTienda]         = useState(false)
  // Fecha de creación de la tienda: de ahí se cuentan los 12 meses sin comisión.
  const [tiendaCreada, setTiendaCreada]   = useState<Date | null>(null)

  useEffect(() => {
    if (!user?.id) return
    let vigente = true
    supabase
      .from('tiendas')
      .select('created_at')
      .eq('id', user.id)
      .maybeSingle()
      .then(({ data, error: e }) => {
        if (!vigente) return
        if (e) {
          console.error('[publicar] no se pudo leer la fecha de la tienda:', e.message)
          return
        }
        if (data?.created_at) setTiendaCreada(new Date(data.created_at as string))
      })
    return () => { vigente = false }
  }, [user?.id])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setForm({ ...form, [e.target.name]: e.target.value })
  }

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? [])
    if (!picked.length) return
    const combined = [...imageFiles, ...picked].slice(0, MAX_FOTOS)
    const valid = combined.filter((f) => f.size <= MAX_MB * 1024 * 1024)
    if (valid.length < combined.length) {
      setError(`Algunas fotos superan ${MAX_MB} MB y se ignoraron.`)
    } else {
      setError('')
    }
    const previews = valid.map((f) => URL.createObjectURL(f))
    setImageFiles(valid)
    setImagePreviews(previews)
    if (fileRef.current) fileRef.current.value = ''
  }

  const removeImage = (idx: number) => {
    URL.revokeObjectURL(imagePreviews[idx])
    setImageFiles((prev) => prev.filter((_, i) => i !== idx))
    setImagePreviews((prev) => prev.filter((_, i) => i !== idx))
  }

  const uploadImages = async (): Promise<string[]> => {
    if (!user || imageFiles.length === 0) return []
    const urls: string[] = []
    for (const file of imageFiles) {
      const ext  = file.name.split('.').pop()?.toLowerCase() ?? 'jpg'
      const path = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
      const { error: upErr } = await supabase.storage
        .from('productos')
        .upload(path, file, { contentType: file.type })
      if (upErr) {
        console.error('[publicar] upload error:', upErr)
        continue
      }
      const { data } = supabase.storage.from('productos').getPublicUrl(path)
      urls.push(data.publicUrl)
    }
    return urls
  }

  const PROHIBIDO_DESCRIPCION = [
    /9\d{8}/,                                               // teléfono PE: 9XXXXXXXX
    /whatsapp|wsp\b/i,
    /\byape\b|\bplin\b/i,
    /transferencia|dep[oó]sito|cuenta bancaria/i,
    /\b(bcp|interbank|bbva|scotiabank)\b/i,
  ]

  const validarDescripcion = (texto: string): string | null => {
    for (const re of PROHIBIDO_DESCRIPCION) {
      if (re.test(texto)) return 'La descripción no puede incluir teléfonos, Yape/Plin, WhatsApp ni datos bancarios. Todos los pagos y contactos deben hacerse a través de Merkao.'
    }
    return null
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    setSinTienda(false)
    setExito(false)

    const descErr = validarDescripcion(form.descripcion)
    if (descErr) {
      setError(descErr)
      setLoading(false)
      return
    }

    const { data: tienda } = await supabase
      .from('tiendas')
      .select('id')
      .eq('id', user?.id ?? '')
      .maybeSingle()

    if (!tienda) {
      setSinTienda(true)
      setLoading(false)
      return
    }

    const imagenes = await uploadImages()
    const catId    = form.categoria_id ? parseInt(form.categoria_id, 10) : null

    const { error: sbError } = await supabase.from('productos').insert([{
      nombre:                    form.nombre,
      descripcion:               form.descripcion,
      precio:                    parseFloat(form.precio),
      precio_mayoreo:            form.precio_mayoreo ? parseFloat(form.precio_mayoreo) : null,
      cantidad_minima_mayoreo:   form.cantidad_minima_mayoreo ? parseInt(form.cantidad_minima_mayoreo) : null,
      costo_envio:               parseFloat(form.costo_envio || '0'),
      ciudad:                    form.ciudad || null,
      categoria_id:              catId,
      stock:                     parseInt(form.stock),
      estado:                    'activo',
      vendedor_id:               user?.id ?? null,
      imagenes,
    }])

    setLoading(false)

    if (sbError) {
      console.error('[vendedor/publicar] insert error:', sbError)
      setError(`No se pudo publicar: [${sbError.code ?? '?'}] ${sbError.message}`)
    } else {
      setExito(true)
      imagePreviews.forEach((u) => URL.revokeObjectURL(u))
      setImageFiles([])
      setImagePreviews([])
      setForm({
        nombre: '', descripcion: '', precio: '',
        precio_mayoreo: '', cantidad_minima_mayoreo: '', costo_envio: '0',
        ciudad: '', categoria_id: '', stock: '1',
      })
    }
  }

  const base    = parseFloat(form.precio) || 0
  const precios = calcularPrecios(base)
  const categoriaId = form.categoria_id ? parseInt(form.categoria_id, 10) : null
  // Sin tienda todavía = vendedor nuevo: está en sus 12 meses gratis.
  const enMesesGratis = !tiendaCreada || mesesCalendario(tiendaCreada, new Date()) < MESES_GRATIS
  const tasa = enMesesGratis
    ? 0
    : categoriaId !== null && tiendaCreada
      ? comisionEfectiva(categoriaId, mesesCalendario(tiendaCreada, new Date()))
      : null // ya paga comisión pero aún no eligió categoría
  const recibe = tasa === null ? null : recibeVendedor(base, tasa)

  return (
    <>
      <div className="mk-vmain-head">
        <div>
          <h1>Publicar producto</h1>
          <p>Completa los datos para poner tu producto a la venta en Merkao.</p>
        </div>
        <a href="/vendedor/mis-productos" className="mk-btn mk-btn-ghost">
          <Icon name="chevronLeft" size={14} /> Cancelar
        </a>
      </div>

      {exito && (
        <div className="mk-vpanel" style={{ background: 'var(--green-tint)', borderColor: 'var(--green)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Icon name="checkCircle" size={22} style={{ color: 'var(--green)' }} />
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: 14, fontWeight: 800, color: 'var(--green)' }}>¡Producto publicado con éxito!</p>
              <p style={{ fontSize: 12, color: 'var(--muted)' }}>Ya está visible en el marketplace.</p>
            </div>
            <a href="/vendedor/mis-productos" className="mk-btn mk-btn-ghost">Ver mis productos</a>
          </div>
        </div>
      )}

      {sinTienda && (
        <div className="mk-vpanel" style={{ background: '#FEF9EC', borderColor: '#F59E0B', color: '#92400E' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            <Icon name="store" size={20} stroke={1.8} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <p style={{ fontWeight: 800, fontSize: 14, margin: '0 0 4px' }}>Primero crea tu perfil de tienda</p>
              <p style={{ fontSize: 13, margin: '0 0 10px' }}>
                Para que los compradores sepan a quién le están comprando, necesitas tener un perfil de tienda activo antes de publicar productos.
              </p>
              <a href="/vendedor/mi-tienda" className="mk-btn mk-btn-primary" style={{ fontSize: 13 }}>
                Crear mi tienda ahora →
              </a>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="mk-vpanel" style={{ background: '#FEF2F2', borderColor: '#FECACA', color: '#B91C1C' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 700 }}>
            <Icon name="lock" size={18} /> {error}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>

        {/* Información básica */}
        <div className="mk-vpanel">
          <div className="mk-vpanel-head"><div><h3>Información básica</h3></div></div>

          <div className="mk-vform">
            <div className="mk-vfield">
              <label>Nombre del producto <span className="req">*</span></label>
              <input
                type="text"
                name="nombre"
                value={form.nombre}
                onChange={handleChange}
                placeholder="Ej: Chompa de alpaca hecha a mano"
                required
                maxLength={120}
              />
              <span className="mk-vfield-counter">{form.nombre.length}/120</span>
            </div>

            <div className="mk-vfield">
              <label>Descripción <span className="req">*</span></label>
              <textarea
                name="descripcion"
                value={form.descripcion}
                onChange={handleChange}
                placeholder="Describe materiales, medidas, colores, historia del producto…"
                required
                rows={4}
                maxLength={1000}
              />
              <span className="mk-vfield-counter">{form.descripcion.length}/1000</span>
            </div>

            <div className="mk-vfield-row three">
              <div className="mk-vfield">
                <label>Categoría <span className="req">*</span></label>
                <select name="categoria_id" value={form.categoria_id} onChange={handleChange} required>
                  <option value="">Selecciona una categoría</option>
                  {CATEGORIAS_MAP.map((c) => (
                    <option key={c.id} value={c.id}>{c.nombre}</option>
                  ))}
                </select>
                {form.categoria_id && (() => {
                  const pct = getPct(parseInt(form.categoria_id, 10))
                  return (
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4 }}>
                      <span className="mk-vbadge green">0% los primeros 12 meses</span>
                      <span style={{ fontSize: 11, color: 'var(--muted-2)' }}>después {pct}%</span>
                    </div>
                  )
                })()}
              </div>

              <div className="mk-vfield">
                <label>Ciudad</label>
                <select name="ciudad" value={form.ciudad} onChange={handleChange}>
                  <option value="">Selecciona ciudad</option>
                  {CIUDADES_PERU.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

            </div>
          </div>
        </div>

        {/* Precio y stock */}
        <div className="mk-vpanel">
          <div className="mk-vpanel-head"><div><h3>Precio y stock</h3></div></div>

          <div className="mk-vform">
            <div className="mk-vfield-row">
              <div className="mk-vfield">
                <label>Precio unitario <span className="req">*</span></label>
                <div className="mk-vfield-money">
                  <span className="mk-vfield-cur">S/</span>
                  <input type="number" name="precio" value={form.precio} onChange={handleChange} placeholder="0.00" required min="0.01" step="0.01" />
                </div>
              </div>
              <div className="mk-vfield">
                <label>Stock disponible <span className="req">*</span></label>
                <input type="number" name="stock" value={form.stock} onChange={handleChange} required min="0" />
              </div>
            </div>

            {base > 0 && (
              <div style={{ background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 11, padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--muted)', padding: '4px 0' }}>
                  <span>Tu precio (sin IGV)</span><span>{fmt(precios.base)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--muted)', padding: '4px 0' }}>
                  <span>+ IGV 18%</span><span>{fmt(precios.igv)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--muted)', padding: '4px 0' }}>
                  <span>+ Tarifa Merkao 3% (la paga el comprador)</span><span>{fmt(precios.tarifaServicio)}</span>
                </div>
                <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--ink)', padding: '8px 0 4px', borderTop: '1px dashed var(--line)', marginTop: 4 }}>
                  El comprador verá {fmt(precios.total)} · tú recibes {recibe === null ? 'el precio con IGV menos la comisión de tu categoría' : fmt(recibe)}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--muted-2)', paddingTop: 2 }}>
                  {enMesesGratis
                    ? 'Sin comisión durante tus primeros 12 meses. El envío que cobres va completo para ti.'
                    : `Incluye la comisión de tu categoría (${categoriaId !== null ? getPct(categoriaId) : '3% a 7'}%). El envío que cobres va completo para ti.`}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Mayoreo */}
        <div className="mk-vpanel">
          <div className="mk-vpanel-head">
            <div>
              <h3>Venta al por mayor</h3>
              <span className="mk-vpanel-sub">Opcional. Si el comprador pide la cantidad mínima o más, se aplica el precio mayoreo automáticamente.</span>
            </div>
          </div>

          <div className="mk-vfield-row">
            <div className="mk-vfield">
              <label>Precio mayoreo <span style={{ color: 'var(--muted-2)', fontWeight: 500 }}>opcional</span></label>
              <div className="mk-vfield-money">
                <span className="mk-vfield-cur">S/</span>
                <input type="number" name="precio_mayoreo" value={form.precio_mayoreo} onChange={handleChange} placeholder="0.00" min="0.01" step="0.01" />
              </div>
            </div>
            <div className="mk-vfield">
              <label>Cantidad mínima <span style={{ color: 'var(--muted-2)', fontWeight: 500 }}>unidades</span></label>
              <input type="number" name="cantidad_minima_mayoreo" value={form.cantidad_minima_mayoreo} onChange={handleChange} placeholder="Ej: 10" min="2" />
            </div>
          </div>

          {form.precio && form.precio_mayoreo && (
            <div style={{ background: 'var(--green-tint)', border: '1px solid #BFE0CD', borderRadius: 10, padding: '10px 13px', fontSize: 12.5, color: 'var(--green)', fontWeight: 600 }}>
              Comprando {form.cantidad_minima_mayoreo || '?'}+ unidades pagarán <strong>{fmt(precioFinal(parseFloat(form.precio_mayoreo) || 0))}</strong> c/u en vez de <strong>{fmt(precioFinal(base))}</strong> (precio final, con IGV y tarifa)
            </div>
          )}
        </div>

        {/* Envío */}
        <div className="mk-vpanel">
          <div className="mk-vpanel-head">
            <div>
              <h3>Costo de envío</h3>
              <span className="mk-vpanel-sub">Costo fijo de flete. Déjalo en 0 si prefieres acordarlo con el comprador.</span>
            </div>
          </div>

          <div className="mk-vfield" style={{ maxWidth: 280 }}>
            <div className="mk-vfield-money">
              <span className="mk-vfield-cur">S/</span>
              <input type="number" name="costo_envio" value={form.costo_envio} onChange={handleChange} placeholder="0.00" min="0" step="0.01" />
            </div>
            <span className="mk-vfield-hint">
              <Icon name="truck" size={12} stroke={1.8} />{' '}
              {parseFloat(form.costo_envio || '0') === 0
                ? 'Se mostrará como "Flete a acordar con comprador"'
                : `El comprador verá flete S/ ${form.costo_envio}`}
            </span>
          </div>
        </div>

        {/* Fotos */}
        <div className="mk-vpanel">
          <div className="mk-vpanel-head">
            <div>
              <h3>Fotos del producto</h3>
              <span className="mk-vpanel-sub">Hasta {MAX_FOTOS} fotos · JPG, PNG o WEBP · máx. {MAX_MB} MB c/u</span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            {imagePreviews.map((src, i) => (
              <div
                key={i}
                style={{ position: 'relative', width: 100, height: 100, borderRadius: 10, overflow: 'hidden', border: '2px solid var(--line)', flexShrink: 0 }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                <button
                  type="button"
                  onClick={() => removeImage(i)}
                  style={{
                    position: 'absolute', top: 4, right: 4,
                    background: 'rgba(0,0,0,.55)', border: 'none', borderRadius: '50%',
                    width: 22, height: 22, cursor: 'pointer', display: 'grid', placeItems: 'center',
                    color: '#fff', fontSize: 13, lineHeight: 1,
                  }}
                  aria-label="Quitar foto"
                >
                  ×
                </button>
                {i === 0 && (
                  <span style={{
                    position: 'absolute', bottom: 4, left: 4,
                    background: 'rgba(0,0,0,.55)', color: '#fff',
                    fontSize: 9, fontWeight: 800, padding: '2px 5px', borderRadius: 4,
                  }}>
                    PRINCIPAL
                  </span>
                )}
              </div>
            ))}

            {imagePreviews.length < MAX_FOTOS && (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                style={{
                  width: 100, height: 100, borderRadius: 10,
                  border: '2px dashed var(--line-2)', background: 'var(--bg)',
                  cursor: 'pointer', display: 'flex', flexDirection: 'column',
                  alignItems: 'center', justifyContent: 'center', gap: 4,
                  color: 'var(--muted-2)', flexShrink: 0,
                }}
              >
                <Icon name="plus" size={22} stroke={1.7} />
                <span style={{ fontSize: 11 }}>Agregar foto</span>
              </button>
            )}
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/jpg,image/png,image/webp"
            multiple
            onChange={handleImagePick}
            style={{ display: 'none' }}
          />

          {imagePreviews.length === 0 && (
            <p style={{ fontSize: 12, color: 'var(--muted-2)', marginTop: 10 }}>
              La primera foto será la imagen principal del producto. Los compradores ven hasta 4 fotos.
            </p>
          )}
        </div>

        {/* Submit */}
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <button type="submit" disabled={loading} className="mk-btn mk-btn-primary" style={{ padding: '13px 22px', fontSize: 15 }}>
            {loading
              ? (imageFiles.length > 0 ? 'Subiendo fotos…' : 'Publicando…')
              : <><Icon name="check" size={17} /> Publicar producto</>
            }
          </button>
          <a href="/vendedor" className="mk-btn mk-btn-ghost">Cancelar</a>
        </div>
      </form>
    </>
  )
}
