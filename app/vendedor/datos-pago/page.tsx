'use client'
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/useAuth'
import { Icon } from '@/lib/icons'
import { errorCci, normalizarCci } from '@/lib/cci'

const BANCOS = ['BCP', 'Interbank', 'BBVA', 'Scotiabank', 'BanBif', 'Caja Cusco', 'Otro']

type DatosPago = {
  nombre_titular: string
  banco: string
  num_cuenta: string
  cci: string
}

const EMPTY: DatosPago = {
  nombre_titular: '',
  banco: '',
  num_cuenta: '',
  cci: '',
}

export default function DatosPagoPage() {
  const { user } = useAuth()

  const [form, setForm]           = useState<DatosPago>(EMPTY)
  const [loading, setLoading]     = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [exito, setExito]         = useState(false)
  const [error, setError]         = useState('')
  // Merkao paga solo a una cuenta a nombre del vendedor (Términos §7).
  const [cuentaPropia, setCuentaPropia] = useState(false)

  useEffect(() => {
    if (!user) return
    supabase
      .from('perfiles')
      .select('nombre_titular, banco, num_cuenta, cci')
      .eq('id', user.id)
      .single()
      .then(({ data }) => {
        if (data) {
          setForm({
            nombre_titular: data.nombre_titular ?? '',
            banco:          data.banco          ?? '',
            num_cuenta:     data.num_cuenta     ?? '',
            cci:            data.cci            ?? '',
          })
          // Si ya guardó un CCI antes, ya confirmó que la cuenta es suya.
          setCuentaPropia(!!data.cci)
        }
        setLoading(false)
      })
  }, [user])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm({ ...form, [e.target.name]: e.target.value })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return
    setError('')
    setExito(false)

    const cci = normalizarCci(form.cci)
    const errCci = errorCci(cci)
    if (errCci) {
      setError(errCci)
      return
    }
    if (!cuentaPropia) {
      setError('Confirma que la cuenta está a tu nombre: Merkao solo paga a cuentas del propio vendedor.')
      return
    }
    setGuardando(true)

    // update (no upsert): el perfil se crea al registrarse
    // (supabase/perfiles_backfill_y_registro.sql). Un upsert con solo estos
    // campos falla porque Postgres exige nombre y email aunque la fila exista.
    const { data: filas, error: sbError } = await supabase
      .from('perfiles')
      .update({
        nombre_titular: form.nombre_titular.trim() || null,
        banco:          form.banco          || null,
        num_cuenta:     form.num_cuenta.trim() || null,
        cci,
        updated_at:     new Date().toISOString(),
      })
      .eq('id', user.id)
      .select('id')

    if (sbError) {
      console.error('[datos-pago] no se pudo guardar:', sbError.message)
      setError('No se pudieron guardar los datos: ' + sbError.message)
    } else if (!filas || filas.length === 0) {
      console.error('[datos-pago] el usuario no tiene fila en perfiles:', user.id)
      setError('No encontramos tu perfil para guardar los datos. Escríbenos desde Contacto y lo resolvemos.')
    } else {
      setExito(true)
      setTimeout(() => setExito(false), 4000)
    }
    setGuardando(false)
  }

  if (loading) {
    return <div className="mk-vempty"><p style={{ color: 'var(--muted-2)' }}>Cargando datos de pago…</p></div>
  }

  return (
    <>
      <div className="mk-vmain-head">
        <div>
          <h1>Datos de pago</h1>
          <p>Merkao te paga solo por transferencia a una cuenta bancaria a tu nombre, registrada con su CCI.</p>
        </div>
      </div>

      {/* Aviso escrow */}
      <div className="mk-vpanel" style={{ background: 'var(--navy-tint)', borderColor: 'rgba(43,108,176,.3)' }}>
        <div style={{ display: 'flex', gap: 12 }}>
          <Icon name="lock" size={22} stroke={1.8} style={{ color: 'var(--navy)', flexShrink: 0 }} />
          <div>
            <p style={{ fontSize: 14, fontWeight: 800, color: 'var(--navy)' }}>¿Cómo funciona el pago?</p>
            <p style={{ fontSize: 13, color: 'var(--ink)', margin: '4px 0 0', lineHeight: 1.5 }}>
              Cuando el comprador confirma la recepción de su pedido, el monto en escrow se libera y Merkao
              lo transfiere a la cuenta bancaria que registras aquí en un plazo de 1–2 días hábiles. No pagamos
              por Yape, Plin ni en efectivo.
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 720 }}>

        {/* Titular */}
        <div className="mk-vpanel">
          <div className="mk-vpanel-head"><div><h3>Titular de la cuenta</h3></div></div>
          <div className="mk-vfield">
            <label>Nombre completo del titular (tú) <span className="req">*</span></label>
            <input
              type="text"
              name="nombre_titular"
              value={form.nombre_titular}
              onChange={handleChange}
              placeholder="Ej. Juan Pérez García"
              required
            />
          </div>
        </div>

        {/* Bancaria */}
        <div className="mk-vpanel">
          <div className="mk-vpanel-head"><div><h3>Cuenta bancaria</h3></div></div>
          <div className="mk-vform">
            <div className="mk-vfield">
              <label>Banco</label>
              <select name="banco" value={form.banco} onChange={handleChange}>
                <option value="">— Selecciona tu banco —</option>
                {BANCOS.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
            <div className="mk-vfield">
              <label>Número de cuenta</label>
              <input
                type="text"
                name="num_cuenta"
                value={form.num_cuenta}
                onChange={handleChange}
                placeholder="Ej. 191-12345678-0-12"
                inputMode="numeric"
                style={{ fontFamily: 'ui-monospace, Menlo, monospace' }}
              />
            </div>
            <div className="mk-vfield">
              <label>CCI — Código de Cuenta Interbancario <span className="req">*</span></label>
              <input
                type="text"
                name="cci"
                value={form.cci}
                onChange={handleChange}
                placeholder="20 dígitos — Ej. 00219100123456780112"
                inputMode="numeric"
                maxLength={26}
                required
                style={{ fontFamily: 'ui-monospace, Menlo, monospace' }}
              />
              <span className="mk-vfield-hint">Puedes ver tu CCI en la app de tu banco o en &ldquo;Mis cuentas&rdquo;.</span>
            </div>
          </div>
        </div>

        {/* Cuenta a nombre del vendedor */}
        <div className="mk-vpanel">
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13.5, color: 'var(--ink)', lineHeight: 1.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={cuentaPropia}
              onChange={(e) => setCuentaPropia(e.target.checked)}
              required
              style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0 }}
            />
            <span>
              Confirmo que esta cuenta bancaria está <strong>a mi nombre</strong>. Merkao no transfiere a
              cuentas de terceros.
            </span>
          </label>
        </div>

        {/* Mensajes */}
        {error && (
          <div className="mk-vpanel" style={{ background: '#FEF2F2', borderColor: '#FECACA', color: '#B91C1C' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 700 }}>
              <Icon name="lock" size={18} /> {error}
            </div>
          </div>
        )}
        {exito && (
          <div className="mk-vpanel" style={{ background: 'var(--green-tint)', borderColor: 'var(--green)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--green)' }}>
              <Icon name="checkCircle" size={18} />
              <span style={{ fontWeight: 700, fontSize: 14 }}>Datos de pago guardados correctamente.</span>
            </div>
          </div>
        )}

        {/* Submit */}
        <button type="submit" disabled={guardando} className="mk-btn mk-btn-primary" style={{ padding: '13px 22px', fontSize: 15 }}>
          {guardando ? 'Guardando…' : <><Icon name="check" size={17} /> Guardar datos de pago</>}
        </button>
        <p style={{ fontSize: 12, color: 'var(--muted-2)', textAlign: 'center', margin: 0 }}>
          Tu información bancaria está protegida y solo se usa para realizar pagos a tu cuenta.
        </p>
      </form>
    </>
  )
}
