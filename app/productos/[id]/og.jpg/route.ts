import type { NextRequest } from 'next/server'
import { supabase } from '@/lib/supabase'
import { OG_LOGO, SITE_URL } from '@/lib/seo'
import { decidirOg } from '@/lib/og-imagen'
import { MAX_BYTES_ENTRADA, reducirFoto } from '@/lib/og-reducir'

/**
 * Versión reducida (JPEG ≤ 300 KB) de la primera foto del producto, para og:image.
 * WhatsApp no muestra imágenes de más de 600 KB y muchas fotos subidas pesan varios MB.
 *
 * - ?v= es el hash de la foto actual. Si no coincide, redirige a la URL correcta SIN procesar:
 *   cambiar ?v= no fuerza a reprocesar la imagen.
 * - Con ?v= correcto la respuesta es inmutable y queda en la CDN de Vercel.
 * - Cualquier fallo redirige al logo de Merkao.
 */

const CACHE_IMAGEN = 'public, max-age=86400, s-maxage=31536000, immutable'
const CACHE_REDIRECCION = 'public, max-age=300, s-maxage=300'
const TIMEOUT_DESCARGA_MS = 10_000

function redirigir(destino: string): Response {
  return new Response(null, {
    status: 307,
    headers: { Location: destino, 'Cache-Control': CACHE_REDIRECCION },
  })
}

async function descargar(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_DESCARGA_MS) })
  if (!res.ok) throw new Error(`descarga HTTP ${res.status}`)
  const declarado = Number(res.headers.get('content-length') ?? 0)
  if (declarado > MAX_BYTES_ENTRADA) throw new Error(`foto demasiado grande (${declarado} bytes)`)
  const datos = Buffer.from(await res.arrayBuffer())
  if (datos.length > MAX_BYTES_ENTRADA) throw new Error(`foto demasiado grande (${datos.length} bytes)`)
  return datos
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  const { data, error } = await supabase
    .from('productos')
    .select('imagenes')
    .eq('id', id)
    .eq('estado', 'activo')
    .not('vendedor_id', 'is', null)
    .maybeSingle()
  if (error) console.error('[og/producto]', id, error.message)

  const decision = decidirOg({
    id,
    imagenes: data?.imagenes ?? null,
    v: request.nextUrl.searchParams.get('v'),
    supabaseOrigin: process.env.NEXT_PUBLIC_SUPABASE_URL,
  })

  if (decision.tipo === 'logo') return redirigir(OG_LOGO)
  if (decision.tipo === 'redirigir') return redirigir(`${SITE_URL}${decision.ruta}`)

  try {
    const jpeg = await reducirFoto(await descargar(decision.foto))
    return new Response(new Uint8Array(jpeg), {
      headers: {
        'Content-Type': 'image/jpeg',
        'Content-Length': String(jpeg.length),
        'Cache-Control': CACHE_IMAGEN,
      },
    })
  } catch (e) {
    console.error('[og/producto]', id, e instanceof Error ? e.message : e)
    return redirigir(OG_LOGO)
  }
}
