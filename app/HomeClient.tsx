'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { calcularPrecios, fmt, precioFinal, ARANCELES } from '@/lib/precios'
import { useAuth } from '@/lib/useAuth'
import { T, CAT_NAMES, type Lang } from '@/lib/translations'
import { useCarritoStore } from '@/src/store/carritoStore'
import { Icon, type IconName } from '@/lib/icons'
import { DEPARTAMENTOS_PERU } from '@/lib/peru-geo'
import TrackPageView from '@/components/TrackPageView'
import { CursoIaBanner } from '@/components/CursoIaBanner'
import MerkaoLogo from '@/components/MerkaoLogo'
import { esNavidadLima, diasParaNochebuena } from '@/lib/temporada'

/* ─────────────────────────── CONSTANTES ─────────────────────────── */

type CatDef = { id: number; icon: IconName; accent?: boolean }

const CATEGORIAS: CatDef[] = [
  { id: 1, icon: 'shirt' },
  { id: 2, icon: 'smartphone' },
  { id: 3, icon: 'food' },
  { id: 4, icon: 'palette' },
  { id: 5, icon: 'home' },
  { id: 6, icon: 'car' },
  { id: 7, icon: 'sprout' },
  { id: 8, icon: 'box' },
]

const CAT_SLUG: Record<number, string> = {
  1: 'ropa-y-moda',
  2: 'electronicos',
  3: 'alimentos',
  4: 'artesanias',
  5: 'hogar',
  6: 'autos-y-motos',
  7: 'agricola',
  8: 'otros',
}

type HeroTheme = 'terra' | 'stone' | 'jungle' | 'gold' | 'desert' | 'peru' | 'morado'
type Slide = {
  id: string
  theme: HeroTheme
  tag: Record<Lang, string>
  region: string
  title: Record<Lang, string[]> // líneas
  sub: Record<Lang, string>
  body: Record<Lang, string>
  cta: Record<Lang, string>
  ctaHref?: string // si está presente, el CTA navega a esta URL en vez de hacer scroll al shop
  img: string
  imgContain?: boolean // true → object-fit: contain (fotos de producto cuadradas)
  categoriaId: number // para filtrar productos cuando el usuario hace click en el CTA
  precioBase?: number // slides de producto: el subtítulo muestra el precio final (con IGV y tarifa)
}

// ══════════════════════════════════════════════════════════════════════
// CARRUSEL DEL HERO
// ──────────────────────────────────────────────────────────────────────
// Orden: productos reales (Supabase, con foto) → SANA PRODUCTS → un slide
// para vendedores que rota cada día:
//   indice = diasTranscurridos % SLIDES_VENDE.length
// Determinístico: misma fecha → mismo slide, sin cron ni DB.
//
// ══════════════════════════════════════════════════════════════════════

// UTC para evitar que SSR (Vercel UTC) y cliente (timezone local) difieran.
const FECHA_BASE   = new Date('2026-06-24T00:00:00Z')
const DIAS_POR_SET = 1
const MS_POR_DIA   = 1000 * 60 * 60 * 24

type Fase = 'feriado6ago' | 'rosa' | 'primavera' | 'default'
function getFase(): Fase {
  const mes = new Date().getUTCMonth() + 1  // 1-12
  const dia = new Date().getUTCDate()
  if (mes < 8 || (mes === 8 && dia <= 6)) return 'feriado6ago'
  if (mes === 8) return 'rosa'
  if (mes === 9) return 'primavera'
  return 'default'
}
const FASE = getFase()

// Navidad: filtro por presupuesto sobre el precio final (con IGV y tarifa)
type RangoPrecio = 'hasta50' | '50a150' | 'mas150'
const RANGOS: { id: RangoPrecio; min: number; max: number }[] = [
  { id: 'hasta50', min: 0, max: 50 },
  { id: '50a150', min: 50, max: 150 },
  { id: 'mas150', min: 150, max: Infinity },
]

function isMesOctubreLima(): boolean {
  // Lima = UTC-5 (sin horario de verano)
  const ahora = new Date(Date.now() - 5 * 60 * 60 * 1000)
  return ahora.getUTCMonth() + 1 === 10 // octubre
}

const MODO_APERTURA = true // plataforma en apertura — quitar cuando haya vendedores reales
const DEMO_VENDOR_ID = '00000000-0000-0000-0000-000000000001' // vendedor_id de productos de muestra

// ══════════════════════════════════════════════════════════════════════
// SLIDES PARA VENDEDORES — invitan a registrarse (no muestran productos).
// El carrusel solo muestra productos y tiendas reales de Merkao; los slides
// genéricos de categorías con fotos de stock (café, cacao, superalimentos…)
// se quitaron porque esos productos no existen en la plataforma.
// ══════════════════════════════════════════════════════════════════════

const S2_REGISTRO: Slide = {
  id: 's2-registro', theme: 'gold',
  tag:    { es: '¿VENDES PRODUCTOS?', en: 'DO YOU SELL PRODUCTS?', pt: 'VOCÊ VENDE PRODUTOS?' },
  region: 'Regístrate gratis',
  title:  { es: ['Regístrate', 'en Merkao', '¡Es gratis!'], en: ['Sign up', 'on Merkao', "It's free!"], pt: ['Cadastre-se', 'no Merkao', 'É grátis!'] },
  sub:    { es: 'Vende tus productos a todo el Perú, 12 meses sin comisión', en: 'Sell your products across Peru, commission-free for 12 months', pt: 'Venda seus produtos em todo o Peru, 12 meses sem comissão' },
  body:   { es: 'Crea tu tienda gratis hoy y empieza a vender mañana.', en: 'Create your free store today and start selling tomorrow.', pt: 'Crie sua loja grátis hoje e comece a vender amanhã.' },
  cta:    { es: 'Registrarme', en: 'Sign me up', pt: 'Cadastrar-me' },
  ctaHref: '/register',
  img:    'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=1600&q=80&auto=format&fit=crop',
  categoriaId: 0,
}
const S4_REGISTRO: Slide = {
  id: 's4-registro', theme: 'gold',
  tag:    { es: 'MERKAO NECESITA VENDEDORES', en: 'MERKAO NEEDS SELLERS', pt: 'MERKAO PRECISA DE VENDEDORES' },
  region: 'Gratis por 1 año',
  title:  { es: ['Vende en Merkao', 'gratis', '1 año entero'], en: ['Sell on Merkao', 'free for', 'a full year'], pt: ['Venda no Merkao', 'grátis', '1 ano inteiro'] },
  sub:    { es: '0% comisión por 12 meses · Sin mensualidad · Sin contrato', en: '0% commission for 12 months · No monthly fee · No contract', pt: '0% comissão por 12 meses · Sem mensalidade · Sem contrato' },
  body:   { es: 'Publica tus productos hoy y empieza a recibir pedidos de todo el Perú.', en: 'List your products today and start receiving orders from all over Peru.', pt: 'Publique seus produtos hoje e comece a receber pedidos de todo o Peru.' },
  cta:    { es: 'Registrarme', en: 'Sign me up', pt: 'Cadastrar-me' },
  ctaHref: '/register',
  img:    'https://images.unsplash.com/photo-1521737604893-d14cc237f11d?w=1600&q=80&auto=format&fit=crop',
  categoriaId: 0,
}
const S5_PROV: Slide = {
  id: 's5-proveedores', theme: 'gold',
  tag:    { es: 'VENDE 12 MESES SIN COMISIÓN', en: 'SELL COMMISSION-FREE FOR 12 MONTHS', pt: 'VENDA 12 MESES SEM COMISSÃO' },
  region: 'Para productores y agricultores',
  title:  { es: ['Vende 12 meses', 'sin comisión'], en: ['Sell 12 months', 'commission-free'], pt: ['Venda 12 meses', 'sem comissão'] },
  sub:    { es: 'Ideal para productores agrícolas y proveedores de alimentos', en: 'Ideal for agricultural producers and food suppliers', pt: 'Ideal para produtores agrícolas e fornecedores de alimentos' },
  body:   { es: 'Publica tus cosechas y productos en Merkao — gratis el primer año.', en: 'List your harvests and products on Merkao — free for the first year.', pt: 'Publique suas colheitas e produtos no Merkao — grátis no primeiro ano.' },
  cta:    { es: 'Quiero vender', en: 'I want to sell', pt: 'Quero vender' },
  ctaHref: '/register?role=vendedor',
  img:    'https://images.unsplash.com/photo-1471193945509-9ad0617afabf?w=1600&q=80&auto=format&fit=crop',
  categoriaId: 0,
}
const S6_REGISTRO: Slide = {
  id: 's6-registro', theme: 'gold',
  tag:    { es: 'REGÍSTRATE COMO VENDEDOR', en: 'REGISTER AS A SELLER', pt: 'CADASTRE-SE COMO VENDEDOR' },
  region: 'Panel de vendedor gratis',
  title:  { es: ['Regístrate', 'como vendedor', 'gratis'], en: ['Register', 'as a seller', 'for free'], pt: ['Cadastre-se', 'como vendedor', 'grátis'] },
  sub:    { es: 'Panel completo · Pedidos · Estadísticas · Sin costo', en: 'Full dashboard · Orders · Stats · No cost', pt: 'Painel completo · Pedidos · Estatísticas · Sem custo' },
  body:   { es: 'Abre tu tienda en minutos y llega a compradores de todo el Perú.', en: 'Open your store in minutes and reach buyers from all over Peru.', pt: 'Abra sua loja em minutos e alcance compradores de todo o Peru.' },
  cta:    { es: 'Registrarme', en: 'Sign me up', pt: 'Cadastrar-me' },
  ctaHref: '/register',
  img:    'https://images.unsplash.com/photo-1556761175-4b46a572b786?w=1600&q=80&auto=format&fit=crop',
  categoriaId: 0,
}
const S7_PROV: Slide = {
  id: 's7-proveedores', theme: 'gold',
  tag:    { es: 'MERKAO BUSCA PROVEEDORES', en: 'MERKAO SEEKS SUPPLIERS', pt: 'MERKAO BUSCA FORNECEDORES' },
  region: 'Únete hoy',
  title:  { es: ['Merkao busca', 'proveedores', '· Únete hoy'], en: ['Merkao seeks', 'suppliers', '· Join today'], pt: ['Merkao busca', 'fornecedores', '· Junte-se hoje'] },
  sub:    { es: 'Vende desde cualquier rincón del Perú, sin comisión los primeros 12 meses', en: 'Sell from any corner of Peru, commission-free for the first 12 months', pt: 'Venda de qualquer canto do Peru, sem comissão nos primeiros 12 meses' },
  body:   { es: 'Registra tu tienda gratis y empieza a recibir pedidos de todo el país.', en: 'Register your store for free and start receiving orders from all over the country.', pt: 'Registre sua loja gratuitamente e comece a receber pedidos de todo o país.' },
  cta:    { es: 'Quiero vender', en: 'I want to sell', pt: 'Quero vender' },
  ctaHref: '/register?role=vendedor',
  img:    'https://images.unsplash.com/photo-1560472355-536de3962603?w=1600&q=80&auto=format&fit=crop',
  categoriaId: 0,
}

const SLIDES_VENDE: Slide[] = [S2_REGISTRO, S4_REGISTRO, S5_PROV, S6_REGISTRO, S7_PROV]

// Slide dedicado a SANA PRODUCTS
const SLIDE_SANA: Slide = {
  id: 'sana-products', theme: 'gold',
  tag:    { es: '🌿 VENDEDOR EN MERKAO', en: '🌿 SELLER ON MERKAO', pt: '🌿 VENDEDOR NO MERKAO' },
  region: 'Lima, Perú',
  title:  { es: ['SANA PRODUCTS', 'suplementos', 'naturales'], en: ['SANA PRODUCTS', 'natural', 'supplements'], pt: ['SANA PRODUCTS', 'suplementos', 'naturais'] },
  sub:    { es: 'Vitafer-L · Colágeno Renova Plus · Uro Probiotic', en: 'Vitafer-L · Renova Plus Collagen · Uro Probiotic', pt: 'Vitafer-L · Colágeno Renova Plus · Uro Probiotic' },
  body:   { es: 'Suplementos naturales de calidad para tu bienestar. Compra con Pago Escrow protegido en Merkao.', en: 'Quality natural supplements for your wellbeing — shop with protected Escrow Payment on Merkao.', pt: 'Suplementos naturais de qualidade para o seu bem-estar — compre com Pagamento Escrow no Merkao.' },
  cta:    { es: 'Ver productos', en: 'See products', pt: 'Ver produtos' },
  img:    'https://images.unsplash.com/photo-1556228578-0d85b1a4d571?w=1600&q=80&auto=format&fit=crop',
  categoriaId: 0,
}

// ── Slides de producto — vendedores reales con foto real, del más nuevo al más antiguo ─
function nombresALineas(nombre: string): string[] {
  const palabras = nombre.split(/\s+/)
  const lineas: string[] = []
  let actual = ''
  for (let i = 0; i < palabras.length; i++) {
    const prueba = actual ? `${actual} ${palabras[i]}` : palabras[i]
    if (prueba.length > 20 && actual) {
      lineas.push(actual)
      actual = palabras[i]
      if (lineas.length >= 2) {
        actual = palabras.slice(i).join(' ')
        break
      }
    } else {
      actual = prueba
    }
  }
  if (actual) lineas.push(actual)
  return lineas.slice(0, 3)
}

function productoToSlide(
  p: Pick<Producto, 'id' | 'nombre' | 'precio' | 'imagenes' | 'vendedor_id'>,
  tMap: Map<string, string>
): Slide {
  const tag    = (p.vendedor_id && tMap.get(p.vendedor_id)) ?? 'Merkao'
  const lines  = nombresALineas(p.nombre)
  // Respaldo para Perú; al pintar el slide se recalcula con el país del comprador.
  const precio = fmt(precioFinal(p.precio))
  return {
    id:         `producto-${p.id}`,
    theme:      'stone',
    tag:        { es: tag,      en: tag,               pt: tag },
    region:     'Lima, Perú',
    title:      { es: lines,    en: lines,              pt: lines },
    sub:        { es: precio,   en: precio,              pt: precio },
    body:       { es: p.nombre, en: p.nombre,           pt: p.nombre },
    cta:        { es: 'Ver producto', en: 'See product', pt: 'Ver produto' },
    ctaHref:    `/productos/${p.id}`,
    img:        p.imagenes[0] ?? '',
    imgContain: true,
    categoriaId: 0,
    precioBase: p.precio,
  }
}

// ── Slide Mes Morado (visible solo en octubre, hora Lima) ────────────────────
const SLIDE_MES_MORADO: Slide = {
  id: 'mes-morado', theme: 'morado',
  tag:    { es: 'OCTUBRE · MES MORADO', en: 'OCTOBER · PURPLE MONTH', pt: 'OUTUBRO · MÊS ROXO' },
  region: 'Lima, Perú',
  title:  { es: ['Octubre,', 'mes morado'], en: ['October,', 'purple month'], pt: ['Outubro,', 'mês roxo'] },
  sub:    { es: 'Celebra nuestras tradiciones', en: 'Celebrate our traditions', pt: 'Celebre nossas tradições' },
  body:   { es: 'Celebra nuestras tradiciones y apoya a emprendedores peruanos.', en: 'Celebrate our traditions and support Peruvian entrepreneurs.', pt: 'Celebre nossas tradições e apoie empreendedores peruanos.' },
  cta:    { es: 'Ver productos', en: 'See products', pt: 'Ver produtos' },
  img:    'https://images.unsplash.com/photo-1508739773434-c26b3d09e071?w=1600&q=80&auto=format&fit=crop',
  categoriaId: 0,
}

function getSetActivo(): Slide[] {
  const diasTranscurridos = Math.floor((Date.now() - FECHA_BASE.getTime()) / MS_POR_DIA)
  const crudo = Math.floor(diasTranscurridos / DIAS_POR_SET)
  const indice = ((crudo % SLIDES_VENDE.length) + SLIDES_VENDE.length) % SLIDES_VENDE.length
  return [SLIDE_SANA, SLIDES_VENDE[indice]]
}

const BASE_SLIDES: Slide[] = getSetActivo()

type EscrowStep = { icon: IconName; labelKey: 'step_pays' | 'step_hold' | 'step_ships' | 'step_confirm' | 'step_release' }
const ESCROW_STEPS: EscrowStep[] = [
  { icon: 'card',        labelKey: 'step_pays' },
  { icon: 'lock',        labelKey: 'step_hold' },
  { icon: 'truck',       labelKey: 'step_ships' },
  { icon: 'checkCircle', labelKey: 'step_confirm' },
  { icon: 'wallet',      labelKey: 'step_release' },
]

/* ─────────────────────────── TIPOS ─────────────────────────── */

type Producto = {
  id: string
  nombre: string
  descripcion: string
  precio: number
  precio_mayoreo?: number
  cantidad_minima_mayoreo?: number
  costo_envio?: number
  stock: number
  categoria_id: number
  imagenes: string[]
  estado: string
  ciudad: string
  vistas: number
  vendedor_id: string | null
}

function esMuestra(prod: Producto): boolean {
  return !prod.vendedor_id || prod.vendedor_id === DEMO_VENDOR_ID
}

// Vendedor real si tiene tienda registrada O si su vendedor_id es distinto del demo.
// Cualquiera de las dos condiciones es suficiente.
function esVendedorReal(vendedorId: string | number | null | undefined, tMap: Map<string, string>): boolean {
  if (!vendedorId) return false
  const sid = String(vendedorId)
  return tMap.has(sid) || sid !== DEMO_VENDOR_ID
}

/* ─────────────────────────── HELPERS ─────────────────────────── */


function Stars({ value, count }: { value: number; count?: number }) {
  const full = Math.round(value)
  return (
    <div className="mk-stars" aria-label={`${value} de 5`}>
      <div className="mk-stars-track">
        {[0, 1, 2, 3, 4].map((i) => (
          <Icon key={i} name="star" size={14} stroke={1.5} className={i < full ? 'mk-star on' : 'mk-star off'} />
        ))}
      </div>
      {count != null && <span className="mk-stars-count">({count})</span>}
    </div>
  )
}

function SkeletonCard() {
  return (
    <div className="mk-skel">
      <div className="mk-skel-img" />
      <div className="mk-skel-body">
        <div className="mk-skel-line w50" />
        <div className="mk-skel-line w90" />
        <div className="mk-skel-line w70" />
      </div>
    </div>
  )
}

/* ─────────────────────────── PÁGINA ─────────────────────────── */

interface HomeProps {
  /** false si la persona cerró el banner del curso (cookie leída en el servidor). */
  mostrarCursoIa: boolean
  /** true si se llegó con /?orden=nuevos (link "Lo más nuevo" del pie). */
  ordenNuevosInicial: boolean
}

export default function Home({ mostrarCursoIa, ordenNuevosInicial }: HomeProps) {
  const [slideIdx, setSlideIdx]               = useState(0)
  const [slideLocked, setSlideLocked]         = useState(false)
  const [busqueda, setBusqueda]               = useState('')
  const [categoriaSearch, setCategoriaSearch] = useState(0)
  const [categoriaFiltro, setCategoriaFiltro] = useState(0)
  // 'Lo más nuevo' ordena por fecha de publicación; por defecto, por más vistos.
  const [ordenNuevos, setOrdenNuevos]         = useState(ordenNuevosInicial)
  const [ciudadFiltro, setCiudadFiltro]       = useState('')
  const [rangoPrecio, setRangoPrecio]         = useState<RangoPrecio | null>(null)
  const totalItems = useCarritoStore((s) => s.totalItems)
  const [agregarAnim, setAgregarAnim]         = useState<string | null>(null)
  const [productos, setProductos]             = useState<Producto[]>([])
  const [loading, setLoading]                 = useState(true)
  const [error, setError]                     = useState('')
  const [pais, setPais]                       = useState('PE')
  const [lang, setLang]                       = useState<Lang>('es')
  const [favoritos, setFavoritos]             = useState<Set<string>>(new Set())
  const [toast, setToast]                     = useState('')
  const toastRef       = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const accountMenuRef = useRef<HTMLDivElement>(null)
  const [muestraModal, setMuestraModal]       = useState(false)
  const [tiendasMap, setTiendasMap]           = useState<Map<string, string>>(new Map())
  // Tiendas con verificado = true (solo service_role/postgres pueden marcarlo).
  const [tiendasVerificadas, setTiendasVerificadas] = useState<Set<string>>(new Set())
  const [productSlides, setProductSlides]     = useState<Slide[]>([])

  const { user }  = useAuth()
  const tr        = T[lang]
  const catNames  = CAT_NAMES[lang]
  const slides    = [
    ...(isMesOctubreLima() ? [SLIDE_MES_MORADO] : []),
    ...productSlides,
    ...BASE_SLIDES,
  ]

  // ── Slides de productos reales con foto Supabase, más recientes primero ──
  useEffect(() => {
    async function cargarProductSlides() {
      const { data } = await supabase
        .from('productos')
        .select('id, nombre, precio, imagenes, vendedor_id')
        .eq('estado', 'activo')
        .not('vendedor_id', 'is', null)
        .neq('vendedor_id', DEMO_VENDOR_ID)
        .order('created_at', { ascending: false })
      if (!data || data.length === 0) return
      const rows = data as Array<Pick<Producto, 'id' | 'nombre' | 'precio' | 'imagenes' | 'vendedor_id'>>
      const conFotoReal = rows.filter(
        p => Array.isArray(p.imagenes) &&
             p.imagenes.length > 0 &&
             p.imagenes[0].includes('supabase.co/storage')
      )
      if (conFotoReal.length === 0) return
      const vids = [...new Set(conFotoReal.map(p => p.vendedor_id as string))]
      const { data: tiendas } = await supabase
        .from('tiendas')
        .select('id, nombre')
        .in('id', vids)
      const tMap = new Map<string, string>((tiendas ?? []).map(t => [t.id as string, t.nombre as string]))
      setProductSlides(conFotoReal.map(p => productoToSlide(p, tMap)))
    }
    cargarProductSlides()
  }, [])

  // ── Idioma persistido ──
  useEffect(() => {
    const saved = localStorage.getItem('merkao_lang') as Lang | null
    if (saved && ['es', 'en', 'pt'].includes(saved)) setLang(saved)
  }, [])

  const cambiarIdioma = (l: Lang) => {
    setLang(l)
    localStorage.setItem('merkao_lang', l)
  }

  // ── País por IP ──
  useEffect(() => {
    fetch('https://ipapi.co/json/')
      .then((r) => r.json())
      .then((d) => { if (d?.country_code) setPais(d.country_code) })
      .catch(() => {})
  }, [])

  // ── Carousel ──
  const siguiente = useCallback(() => setSlideIdx((p) => (p + 1) % slides.length), [slides.length])
  const anterior  = useCallback(() => setSlideIdx((p) => (p - 1 + slides.length) % slides.length), [slides.length])
  useEffect(() => {
    if (slideLocked) return
    const t = setInterval(siguiente, 6500)
    return () => clearInterval(t)
  }, [siguiente, slideLocked])

  // ── Auto-lock hero en slide cuya categoría sea la dominante ──
  useEffect(() => {
    let cancel = false
    async function detectar() {
      const { data, error } = await supabase
        .from('productos')
        .select('categoria_id')
        .eq('estado', 'activo')
        .gt('stock', 0)
      if (cancel || error || !data || data.length === 0) return
      const counts = new Map<number, number>()
      for (const row of data) counts.set(row.categoria_id, (counts.get(row.categoria_id) || 0) + 1)
      let topCat = 0, topCount = 0
      for (const [cat, n] of counts) if (n > topCount) { topCount = n; topCat = cat }
      const idx = slides.findIndex((s) => s.categoriaId === topCat)
      if (idx >= 0) {
        setSlideIdx(idx)
        setSlideLocked(true)
      }
    }
    detectar()
    return () => { cancel = true }
  }, [])

  // ── Cargar productos + tiendas en paralelo ──
  // Las tiendas se cargan junto con los productos para que el sort use
  // la fuente de verdad real (membresía en tiendas) sin race condition.
  useEffect(() => {
    async function cargar() {
      setLoading(true)
      setError('')
      let q = supabase
        .from('productos')
        .select('id, nombre, descripcion, precio, precio_mayoreo, cantidad_minima_mayoreo, costo_envio, stock, categoria_id, imagenes, estado, ciudad, vistas, vendedor_id')
        .eq('estado', 'activo')
        .not('vendedor_id', 'is', null)   // excluir productos de demo (sin vendedor real)
        .order(ordenNuevos ? 'created_at' : 'vistas', { ascending: false })
      if (categoriaFiltro !== 0) q = q.eq('categoria_id', categoriaFiltro)
      if (ciudadFiltro)          q = q.eq('ciudad', ciudadFiltro)

      const [{ data, error: e }, { data: tiendasData }] = await Promise.all([
        q,
        supabase.from('tiendas').select('id, nombre, verificado'),
      ])

      const tMap = new Map<string, string>()
      for (const t of tiendasData ?? []) tMap.set(String(t.id), t.nombre ?? '')
      setTiendasMap(tMap)
      setTiendasVerificadas(new Set((tiendasData ?? []).filter(t => t.verificado === true).map(t => String(t.id))))

      if (e) {
        setError(lang === 'en' ? 'Could not load products.' : lang === 'pt' ? 'Não foi possível carregar os produtos.' : 'No se pudieron cargar los productos.')
      } else {
        // Vendedor real = tiene tienda registrada, O su vendedor_id es distinto del demo.
        // Ambas condiciones son suficientes (OR), no se requieren las dos.
        const sorted = (data || []).slice().sort((a, b) => {
          const aReal = esVendedorReal(a.vendedor_id, tMap)
          const bReal = esVendedorReal(b.vendedor_id, tMap)
          if (aReal && !bReal) return -1
          if (!aReal && bReal) return 1
          return (b.vistas ?? 0) - (a.vistas ?? 0)
        })
        setProductos(sorted)
      }
      setLoading(false)
    }
    cargar()
  }, [categoriaFiltro, ciudadFiltro, lang, ordenNuevos])

  const showToast = (msg: string) => {
    setToast(msg)
    if (toastRef.current) clearTimeout(toastRef.current)
    toastRef.current = setTimeout(() => setToast(''), 1900)
  }

  const agregarAlCarrito = (id: string) => {
    setAgregarAnim(id)
    setTimeout(() => setAgregarAnim(null), 700)
    showToast(lang === 'en' ? 'Added to cart' : lang === 'pt' ? 'Adicionado ao carrinho' : 'Producto agregado al carrito')
  }

  const abrirMuestra = () => setMuestraModal(true)

  const toggleFav = (id: string) => {
    setFavoritos((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    window.location.reload()
  }

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false)
      }
    }
    if (accountMenuOpen) document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [accountMenuOpen])

  const goToShop = (catId: number, nuevos = false) => {
    setCategoriaFiltro(catId)
    setOrdenNuevos(nuevos)
    setSlideLocked(true)
    setTimeout(() => {
      const el = document.getElementById('mk-shop')
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 50)
  }

  const rango = RANGOS.find((r) => r.id === rangoPrecio)
  const productosFiltrados = (busqueda.trim()
    ? productos.filter((p) => p.nombre.toLowerCase().includes(busqueda.toLowerCase()))
    : productos
  ).filter((p) => {
    if (!rango) return true
    const total = precioFinal(p.precio, pais) // mismo total que muestra la tarjeta
    return total > rango.min && total <= rango.max
  })

  // Navidad (1–25 de diciembre, hora de Lima)
  const navidad = esNavidadLima()
  const diasNochebuena = diasParaNochebuena()
  const L = (es: string, en: string, pt: string) => (lang === 'en' ? en : lang === 'pt' ? pt : es)
  const tituloRango = (id: RangoPrecio) =>
    id === 'hasta50' ? L('Hasta S/ 50', 'Up to S/ 50', 'Até S/ 50')
    : id === '50a150' ? L('S/ 50 a S/ 150', 'S/ 50 to S/ 150', 'S/ 50 a S/ 150')
    : L('Más de S/ 150', 'Over S/ 150', 'Acima de S/ 150')
  const verRango = (id: RangoPrecio) => { setBusqueda(''); setRangoPrecio(id); goToShop(0) }
  const verPanetones = () => { setRangoPrecio(null); setBusqueda('paneton'); goToShop(0) }

  const arancelInfo = ARANCELES[pais]
  const userLabel   = user?.email ? user.email.split('@')[0] : null
  const esVendedor  = ((user?.user_metadata?.tipo as string | undefined) ?? '').toLowerCase() === 'vendedor'
  const cartCount   = totalItems()

  return (
    <>
      <TrackPageView />
      {navidad && (
        <div className="mk-xmas-strip">
          {diasNochebuena > 1
            ? L(`Navidad en Merkao: faltan ${diasNochebuena} días para Nochebuena`, `Christmas at Merkao: ${diasNochebuena} days to Christmas Eve`, `Natal no Merkao: faltam ${diasNochebuena} dias para a véspera de Natal`)
            : diasNochebuena === 1
              ? L('Navidad en Merkao: mañana es Nochebuena', 'Christmas at Merkao: Christmas Eve is tomorrow', 'Natal no Merkao: amanhã é véspera de Natal')
              : diasNochebuena === 0
                ? L('¡Hoy es Nochebuena!', 'It is Christmas Eve!', 'Hoje é véspera de Natal!')
                : L('¡Feliz Navidad!', 'Merry Christmas!', 'Feliz Natal!')}
          <a href="#mk-navidad">{L('Ver regalos', 'See gifts', 'Ver presentes')}</a>
        </div>
      )}
      {/* ══════════════════ HEADER ══════════════════ */}
      <header className="mk-hdr">
        <div className="mk-hdr-top">
          <div className="mk-hdr-inner">
            <MerkaoLogo />
            {FASE === 'feriado6ago' && (
              <span className="mk-fiestas" aria-label="Batalla de Junín 6 de Agosto">
                <span className="mk-fiestas-red">¡Batalla de Junín!</span>
                <span className="mk-fiestas-white">6 de Agosto</span>
              </span>
            )}
            {FASE === 'rosa' && (
              <span className="mk-fiestas" aria-label="Santa Rosa de Lima 30 de agosto">
                <span className="mk-fiestas-red">¡Santa Rosa</span>
                <span className="mk-fiestas-white">de Lima!</span>
              </span>
            )}

            <div className="mk-ship-from">
              <span className="mk-ship-label">{tr.delivering_from}</span>
              <span className="mk-ship-where">
                {arancelInfo ? `${arancelInfo.bandera} ${arancelInfo.pais}` : '🇵🇪 Perú'}
              </span>
            </div>

            <div className="mk-searchbar">
              <select
                className="mk-search-cat"
                value={categoriaSearch}
                onChange={(e) => setCategoriaSearch(Number(e.target.value))}
                aria-label="Categoría"
              >
                <option value={0}>{catNames[0]}</option>
                {CATEGORIAS.map((c) => (
                  <option key={c.id} value={c.id}>{catNames[c.id]}</option>
                ))}
              </select>
              <input
                className="mk-search-input"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder={tr.search_placeholder}
              />
              <button className="mk-search-btn" aria-label="Buscar">
                <Icon name="search" size={20} />
              </button>
            </div>

            <div className="mk-lang">
              {(['es', 'en', 'pt'] as Lang[]).map((l) => (
                <button
                  key={l}
                  className={'mk-lang-btn' + (lang === l ? ' on' : '')}
                  onClick={() => cambiarIdioma(l)}
                >
                  {l.toUpperCase()}
                </button>
              ))}
            </div>

            {userLabel ? (
              <div className="mk-account-wrap" ref={accountMenuRef}>
                <button
                  type="button"
                  className={'mk-hdr-link mk-account' + (accountMenuOpen ? ' open' : '')}
                  onClick={() => setAccountMenuOpen((v) => !v)}
                  aria-haspopup="true"
                  aria-expanded={accountMenuOpen}
                >
                  <Icon name="user" size={22} stroke={1.8} />
                  <span className="mk-hdr-link-txt">
                    <small>{tr.hello_user} {userLabel}</small>
                    <strong>
                      {tr.account.replace('▾', '').trim()}
                      <Icon name="chevronDown" size={13} className={'mk-acct-chevron' + (accountMenuOpen ? ' up' : '')} />
                    </strong>
                  </span>
                </button>
                {accountMenuOpen && (
                  <div className="mk-account-menu" role="menu">
                    <a href="/perfil" className="mk-account-item" role="menuitem" onClick={() => setAccountMenuOpen(false)}>
                      <Icon name="user" size={15} stroke={2} /> {lang === 'en' ? 'My profile' : lang === 'pt' ? 'Meu perfil' : 'Mi perfil'}
                    </a>
                    <a href="/mis-pedidos" className="mk-account-item" role="menuitem" onClick={() => setAccountMenuOpen(false)}>
                      <Icon name="box" size={15} stroke={2} /> {lang === 'en' ? 'My orders' : lang === 'pt' ? 'Meus pedidos' : 'Mis pedidos'}
                    </a>
                    {esVendedor && (
                      <a href="/vendedor" className="mk-account-item" role="menuitem" onClick={() => setAccountMenuOpen(false)}>
                        <Icon name="store" size={15} stroke={2} /> {lang === 'en' ? 'Seller panel' : lang === 'pt' ? 'Painel vendedor' : 'Panel vendedor'}
                      </a>
                    )}
                    <div className="mk-account-divider" />
                    <button
                      type="button"
                      className="mk-account-item mk-account-signout"
                      role="menuitem"
                      onClick={() => { setAccountMenuOpen(false); handleSignOut() }}
                    >
                      <Icon name="logout" size={15} stroke={2} /> {tr.sign_out}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <a className="mk-hdr-link mk-account" href="/login">
                <Icon name="user" size={22} stroke={1.8} />
                <span className="mk-hdr-link-txt">
                  <small>{tr.hello_sign_in}</small>
                  <strong>{tr.account.replace('▾', '').trim()} <Icon name="chevronDown" size={13} /></strong>
                </span>
              </a>
            )}

            <a className="mk-hdr-link" href="/pedidos">
              <span className="mk-hdr-link-txt right">
                <small>{tr.my_orders_label}</small>
                <strong>{tr.my_orders}</strong>
              </span>
            </a>

            <a className="mk-cart-btn" href="/carrito">
              <span className="mk-cart-ico">
                <Icon name="cart" size={24} stroke={1.8} />
                {cartCount > 0 && <span className="mk-cart-badge">{cartCount > 99 ? '99+' : cartCount}</span>}
              </span>
              <strong>{tr.cart}</strong>
            </a>
          </div>
        </div>

        {arancelInfo && (
          <div className="mk-arancel">
            {arancelInfo.bandera} {tr.delivering_from} <strong>{arancelInfo.pais}</strong> —{' '}
            {lang === 'en' ? 'import duty' : lang === 'pt' ? 'tarifa de importação' : 'arancel de importación'}: <strong>{Math.round(arancelInfo.tasa * 100)}%</strong>
            <button onClick={() => setPais('PE')}>{tr.change_to_peru}</button>
          </div>
        )}

        <nav className="mk-hdr-nav">
          <div className="mk-hdr-inner">
            <a className="mk-nav-all" href="/categorias">
              <Icon name="menu" size={18} />
              {lang === 'en' ? 'All categories' : lang === 'pt' ? 'Todas as categorias' : 'Todas las categorías'}
            </a>
            <div className="mk-nav-cats">
              {navidad && (
                <a href="#mk-navidad" className="mk-nav-cat xmas">
                  <Icon name="star" size={16} stroke={1.8} /> {L('Navidad', 'Christmas', 'Natal')}
                </a>
              )}
              <button onClick={() => goToShop(0, true)} className="mk-nav-cat accent">
                <Icon name="flame" size={16} stroke={1.8} />
                {lang === 'en' ? 'Newest' : lang === 'pt' ? 'Novidades' : 'Lo más nuevo'}
              </button>
              {CATEGORIAS.map((c) => (
                <a key={c.id} href={`/categorias/${CAT_SLUG[c.id]}`} className="mk-nav-cat">
                  <Icon name={c.icon} size={16} stroke={1.8} /> {catNames[c.id]}
                </a>
              ))}
            </div>
            <a className="mk-nav-sell" href="/register?role=vendedor">
              <Icon name="store" size={17} stroke={1.8} />
              {lang === 'en' ? 'Sell on Merkao' : lang === 'pt' ? 'Vender no Merkao' : 'Vende en Merkao'}
            </a>
          </div>
        </nav>
      </header>

      {/* Banner del curso de IA — debajo del encabezado, se puede cerrar por 7 días */}
      <CursoIaBanner inicialVisible={mostrarCursoIa} />

      {/* ══════════════════ MAIN ══════════════════ */}
      <main className="mk-main">

        {/* HERO carousel */}
        <section
          className="mk-hero"
          onMouseEnter={() => setSlideLocked(true)}
          onMouseLeave={() => setSlideLocked(false)}
        >
          {slides.map((sl, k) => (
            <div key={sl.id} className={`mk-hslide mk-theme-${sl.theme}${k === slideIdx ? ' on' : ''}`}>
              <div className="mk-hslide-copy">
                <span className="mk-hero-tag"><Icon name="zap" size={13} /> {sl.tag[lang]}</span>
                <h1 className="mk-hero-title">
                  {sl.title[lang].map((line, j) => <span key={j}>{line}</span>)}
                </h1>
                <p className="mk-hero-sub">{sl.precioBase != null ? fmt(precioFinal(sl.precioBase, pais)) : sl.sub[lang]}</p>
                <p className="mk-hero-body">{sl.body[lang]}</p>
                {sl.ctaHref ? (
                  <a className="mk-hero-cta" href={sl.ctaHref}>
                    {sl.cta[lang]} <Icon name="arrowRight" size={18} />
                  </a>
                ) : (
                  <button className="mk-hero-cta" onClick={() => goToShop(sl.categoriaId)}>
                    {sl.cta[lang]} <Icon name="arrowRight" size={18} />
                  </button>
                )}
              </div>
              <div className="mk-hslide-media">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={sl.img} alt={sl.region} loading={k <= 2 ? 'eager' : 'lazy'} style={sl.imgContain ? { objectFit: 'contain' } : undefined} />
                <span className="mk-hslide-region">
                  <Icon name="mapPin" size={13} stroke={2} /> {sl.region}
                </span>
              </div>
            </div>
          ))}
          <button className="mk-hero-arrow left" onClick={anterior} aria-label="Anterior"><Icon name="chevronLeft" size={26} /></button>
          <button className="mk-hero-arrow right" onClick={siguiente} aria-label="Siguiente"><Icon name="chevronRight" size={26} /></button>
          <div className="mk-hero-dots">
            {slides.map((s, k) => (
              <button
                key={s.id}
                className={'mk-dot' + (k === slideIdx ? ' on' : '')}
                onClick={() => setSlideIdx(k)}
                aria-label={`Slide ${k + 1}`}
              />
            ))}
          </div>
        </section>

        {/* NAVIDAD (1–25 de diciembre) */}
        {navidad && (
          <section id="mk-navidad" className="mk-xmas" aria-labelledby="mk-navidad-titulo">
            <span className="mk-xmas-eyebrow">{L('NAVIDAD EN MERKAO', 'CHRISTMAS AT MERKAO', 'NATAL NO MERKAO')}</span>
            <h2 id="mk-navidad-titulo">{L('Regala algo hecho en el Perú', 'Give something made in Peru', 'Presenteie algo feito no Peru')}</h2>
            <p className="mk-xmas-sub">
              {L(
                'Panetones, artesanías, decoración y juguetes de emprendedores peruanos. Pagas con tarjeta y tu dinero queda retenido hasta que confirmes que recibiste tu pedido.',
                'Panettones, crafts, decorations and toys from Peruvian entrepreneurs. You pay by card and your money is held until you confirm you received your order.',
                'Panetones, artesanato, decoração e brinquedos de empreendedores peruanos. Você paga com cartão e seu dinheiro fica retido até você confirmar o recebimento.',
              )}
            </p>
            <div className="mk-xmas-rangos">
              {RANGOS.map((r) => (
                <button key={r.id} type="button" className="mk-xmas-rango" onClick={() => verRango(r.id)}>
                  <strong>{tituloRango(r.id)}</strong>
                  <span>{L('Ver regalos →', 'See gifts →', 'Ver presentes →')}</span>
                </button>
              ))}
            </div>
            <div className="mk-xmas-chips">
              <b>{L('Ideas por categoría:', 'Ideas by category:', 'Ideias por categoria:')}</b>
              {[3, 5, 4, 1, 2, 6].map((id) => (
                <a key={id} href={`/categorias/${CAT_SLUG[id]}`} className="mk-xmas-chip">{catNames[id]}</a>
              ))}
            </div>
            <div className="mk-xmas-empresas">
              <p>
                <strong>{L('Regalos para tu empresa:', 'Gifts for your company:', 'Presentes para sua empresa:')}</strong>{' '}
                {L('panetones personalizados para tu equipo y tus clientes.', 'custom panettones for your team and clients.', 'panetones personalizados para sua equipe e clientes.')}
              </p>
              <button type="button" onClick={verPanetones}>{L('Ver panetones', 'See panettones', 'Ver panetones')}</button>
            </div>
          </section>
        )}

        {/* ESCROW strip */}
        <a className="mk-escrow" href="#escrow-info">
          <div className="mk-escrow-lead">
            <span className="mk-escrow-ico"><Icon name="shield" size={26} stroke={1.7} /></span>
            <div>
              <h3>{tr.escrow_title}</h3>
              <p>{tr.escrow_desc}</p>
            </div>
          </div>
          <div className="mk-escrow-steps">
            {ESCROW_STEPS.map((s, k) => (
              <span key={s.labelKey} style={{ display: 'contents' }}>
                <div className="mk-escrow-step">
                  <span className="mk-escrow-step-ico"><Icon name={s.icon} size={20} stroke={1.8} /></span>
                  <span className="mk-escrow-step-label">{tr[s.labelKey]}</span>
                </div>
                {k < ESCROW_STEPS.length - 1 && (
                  <span className="mk-escrow-sep"><Icon name="chevronRight" size={14} /></span>
                )}
              </span>
            ))}
          </div>
        </a>

        {/* CONVOCATORIA DE VENDEDORES */}
        <div className="mk-vendor-strip">
          <div className="mk-vendor-strip-copy">
            <span className="mk-vendor-strip-ico"><Icon name="store" size={22} stroke={1.8} /></span>
            <div>
              <strong>Estamos sumando vendedores</strong>
              <span>Si tienes un negocio y quieres vender en Merkao, regístrate — sin comisión los primeros 12 meses.</span>
            </div>
          </div>
          <a href="/register?role=vendedor" className="mk-vendor-strip-cta">
            Registrarme como vendedor <Icon name="arrowRight" size={16} />
          </a>
        </div>

        {/* CATEGORÍAS */}
        <section className="mk-block">
          <div className="mk-block-head">
            <h2>{tr.buy_by_category}</h2>
          </div>
          <div className="mk-cat-grid">
            {CATEGORIAS.map((c) => (
              <a key={c.id} href={`/categorias/${CAT_SLUG[c.id]}`} className="mk-cat-tile">
                <span className="mk-cat-tile-ico"><Icon name={c.icon} size={26} stroke={1.6} /></span>
                <span className="mk-cat-tile-label">{catNames[c.id]}</span>
              </a>
            ))}
          </div>
        </section>

        {/* FILTROS DE CIUDAD */}
        <div className="mk-city-row" role="tablist" aria-label={tr.filter_by_city}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700, color: 'var(--muted)', flexShrink: 0 }}>
            <Icon name="mapPin" size={14} stroke={2} /> {tr.filter_by_city}:
          </span>
          <button
            onClick={() => setCiudadFiltro('')}
            className={'mk-city-chip' + (!ciudadFiltro ? ' on' : '')}
          >
            {tr.all_cities}
          </button>
          {DEPARTAMENTOS_PERU.map((dep) => (
            <button
              key={dep}
              onClick={() => setCiudadFiltro(dep === ciudadFiltro ? '' : dep)}
              className={'mk-city-chip' + (ciudadFiltro === dep ? ' on' : '')}
            >
              {dep}
            </button>
          ))}
        </div>

        {/* SHOP: products grid + AdRail */}
        <section id="mk-shop" className="mk-shop">
          <div className="mk-shop-main">
            <div className="mk-block-head">
              <h2>
                {categoriaFiltro === 0
                  ? tr.all_products
                  : catNames[categoriaFiltro]}
                {ciudadFiltro && (
                  <span style={{ marginLeft: 12, fontSize: 14, fontWeight: 600, color: 'var(--brand-700)' }}>
                    · {ciudadFiltro}
                  </span>
                )}
                {rangoPrecio && (
                  <span style={{ marginLeft: 12, fontSize: 14, fontWeight: 600, color: 'var(--brand-700)' }}>
                    · {tituloRango(rangoPrecio)}
                  </span>
                )}
              </h2>
              {(categoriaFiltro !== 0 || ciudadFiltro || busqueda || rangoPrecio) && (
                <button
                  className="mk-block-link"
                  onClick={() => { setCategoriaFiltro(0); setCiudadFiltro(''); setBusqueda(''); setRangoPrecio(null) }}
                >
                  {tr.see_all}
                </button>
              )}
            </div>

            {busqueda && (
              <p style={{ fontSize: 13, color: 'var(--muted)', margin: 0 }}>
                {productosFiltrados.length} {tr.results_for} &ldquo;<strong>{busqueda}</strong>&rdquo;
              </p>
            )}

            {error && (
              <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 12, padding: 14, color: '#B91C1C', fontSize: 14 }}>
                ⚠️ {error}
              </div>
            )}

            <div className="mk-prod-grid">
              {loading && Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}

              {!loading && productosFiltrados.filter(prod => prod.imagenes?.[0]).map((prod) => {
                const imagen  = prod.imagenes![0]
                const enCarrito = agregarAnim === prod.id
                const p = calcularPrecios(prod.precio, pais)
                const tieneMayoreo = prod.precio_mayoreo && prod.cantidad_minima_mayoreo
                const fav = favoritos.has(prod.id)
                const esReal = esVendedorReal(prod.vendedor_id, tiendasMap)
                const esDemo = !esReal
                const nombreTienda = esReal && prod.vendedor_id
                  ? (tiendasMap.get(String(prod.vendedor_id)) || null)
                  : null
                const esVerificada = esReal && !!prod.vendedor_id && tiendasVerificadas.has(String(prod.vendedor_id))

                return (
                  <article key={prod.id} className="mk-card">
                    <a href={`/productos/${prod.id}`} className="mk-card-media">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={imagen} alt={prod.nombre} loading="lazy" />
                      {esDemo
                        ? <span className="mk-card-muestra">MUESTRA</span>
                        : nombreTienda
                          ? <span className="mk-card-tienda">🏪 {nombreTienda}</span>
                          : esVerificada
                            ? <span className="mk-card-tienda">✔ Vendedor verificado</span>
                            : <span className="mk-card-tienda">Vendedor en Merkao</span>
                      }
                      {prod.stock > 0 && prod.stock <= 5 && (
                        <span className="mk-card-stock">
                          {lang === 'en' ? `Only ${prod.stock} left` : lang === 'pt' ? `Restam ${prod.stock}` : `¡Últimas ${prod.stock}!`}
                        </span>
                      )}
                      {prod.ciudad && (
                        <span className="mk-card-loc">
                          <Icon name="mapPin" size={12} stroke={2} /> {prod.ciudad}
                        </span>
                      )}
                      <button
                        className={'mk-card-fav' + (fav ? ' on' : '')}
                        onClick={(e) => { e.preventDefault(); toggleFav(prod.id) }}
                        aria-label="Guardar"
                        aria-pressed={fav}
                      >
                        <Icon name="heart" size={17} stroke={2} />
                      </button>
                    </a>

                    <div className="mk-card-body">
                      <span className="mk-card-cat">{catNames[prod.categoria_id] ?? ''}</span>
                      <a href={`/productos/${prod.id}`} className="mk-card-title-link">
                        <h3 className="mk-card-title">{prod.nombre}</h3>
                      </a>
                      <div className="mk-card-price">{fmt(p.total)}</div>
                      <div className="mk-card-breakdown">
                        <div className="mk-bd-row"><span>{lang === 'en' ? 'Base price' : lang === 'pt' ? 'Preço base' : 'Base'}</span><span>{fmt(p.base)}</span></div>
                        <div className="mk-bd-row"><span>+ IGV 18%</span><span>{fmt(p.igv)}</span></div>
                        {p.arancel > 0 && p.paisInfo && (
                          <div className="mk-bd-row amber">
                            <span>+ {p.paisInfo.bandera} {Math.round(p.tasaArancel * 100)}%</span>
                            <span>{fmt(p.arancel)}</span>
                          </div>
                        )}
                        <div className="mk-bd-row">
                          <span>+ {lang === 'en' ? 'Merkao service 3%' : lang === 'pt' ? 'Taxa Merkao 3%' : 'Tarifa Merkao 3%'}</span>
                          <span>{fmt(p.tarifaServicio)}</span>
                        </div>
                      </div>
                      <div className="mk-card-ship">
                        <Icon name="truck" size={14} stroke={1.8} />
                        {prod.costo_envio === 0 || prod.costo_envio == null
                          ? tr.agree_shipping
                          : `${tr.shipping_prefix}${fmt(prod.costo_envio)}`}
                      </div>
                      {tieneMayoreo && (
                        <div style={{ fontSize: 11.5, color: 'var(--green)', background: 'var(--green-tint)', borderRadius: 8, padding: '6px 10px', fontWeight: 700 }}>
                          {tr.wholesale_from} {prod.cantidad_minima_mayoreo} {tr.units}: {fmt(precioFinal(prod.precio_mayoreo!, pais))}
                        </div>
                      )}
                      <div className="mk-card-actions">
                        <button
                          onClick={MODO_APERTURA && esDemo ? abrirMuestra : () => { window.location.href = `/checkout?id=${prod.id}` }}
                          className="mk-btn mk-btn-primary"
                        >
                          {tr.buy_now}
                        </button>
                        <button
                          onClick={MODO_APERTURA && esDemo ? abrirMuestra : () => agregarAlCarrito(prod.id)}
                          className="mk-btn mk-btn-ghost"
                          style={enCarrito ? { background: 'var(--green-tint)', borderColor: 'var(--green)', color: 'var(--green)' } : undefined}
                        >
                          <Icon name="plus" size={16} /> {enCarrito ? tr.added : tr.add_to_cart}
                        </button>
                      </div>
                    </div>
                  </article>
                )
              })}

              {!loading && !error && productosFiltrados.length === 0 && (
                <div style={{ gridColumn: '1/-1', padding: '64px 16px', textAlign: 'center', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14 }}>
                  <Icon name="search" size={40} stroke={1.5} style={{ color: 'var(--muted-2)', margin: '0 auto 12px' }} />
                  <p style={{ fontSize: 16, fontWeight: 700, color: 'var(--ink)' }}>{tr.no_products}</p>
                  <button
                    onClick={() => { setBusqueda(''); setCategoriaFiltro(0); setCiudadFiltro(''); setRangoPrecio(null) }}
                    className="mk-btn mk-btn-ghost"
                    style={{ marginTop: 16 }}
                  >
                    {tr.see_all}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* AdRail: PresupIA Web + DevNova + Vende en Merkao */}
          <aside className="mk-ad-rail">
            <a href="https://presupia-web.vercel.app" target="_blank" rel="noopener noreferrer" className="mk-ad mk-ad-presupia">
              <span className="mk-ad-label">Ad</span>
              <span className="mk-ad-pill"><Icon name="zap" size={12} stroke={2} /> PresupIA</span>
              <h3 className="mk-ad-head">
                {lang === 'en' ? 'Build in Peru? Generate your budget with AI' : lang === 'pt' ? 'Constrói no Peru? Gere seu orçamento com IA' : '¿Construyes en Perú? Genera tu presupuesto con IA'}
              </h3>
              <p className="mk-ad-sub">
                {lang === 'en' ? 'Upload your plan and get a budget in seconds.' : lang === 'pt' ? 'Envie seu projeto e obtenha um orçamento em segundos.' : 'Sube tu plano y obtén presupuesto en segundos.'}
              </p>
              <span className="mk-ad-cta mk-ad-cta-blue">
                {lang === 'en' ? 'Try free' : lang === 'pt' ? 'Testar grátis' : 'Probar gratis'} <Icon name="arrowRight" size={14} />
              </span>
            </a>

            <a href="https://devnovaai.com" target="_blank" rel="noopener noreferrer" className="mk-ad mk-ad-devnova">
              <span className="mk-ad-label">Ad</span>
              <span className="mk-ad-pill"><Icon name="zap" size={12} stroke={2} /> DevNova AI</span>
              <h3 className="mk-ad-head">
                {lang === 'en' ? 'Got an app or web idea? We build it' : lang === 'pt' ? 'Tem uma ideia de app ou web? A gente faz' : '¿Tienes una idea de app o web? Te la construimos'}
              </h3>
              <p className="mk-ad-sub">
                {lang === 'en' ? 'Mobile apps, websites and software with AI · devnovaai.com' : lang === 'pt' ? 'Apps, sites e software com IA · devnovaai.com' : 'Apps móviles, webs y software con IA · devnovaai.com'}
              </p>
              <span className="mk-ad-cta mk-ad-cta-mint">
                {lang === 'en' ? 'Get a quote' : lang === 'pt' ? 'Solicitar orçamento' : 'Cotizar proyecto'} <Icon name="arrowRight" size={14} />
              </span>
            </a>

            <a href="/register?role=vendedor" className="mk-ad mk-ad-sell">
              <span className="mk-ad-pill"><Icon name="store" size={12} stroke={2} /> {tr.want_to_sell.replace('¿', '').replace('?', '').replace('¡', '')}</span>
              <h3 className="mk-ad-head">{tr.start_store}</h3>
              <p className="mk-ad-sub">
                {lang === 'en'
                  ? 'Seller keeps 100% of the price. Merkao charges 3% to the buyer.'
                  : lang === 'pt'
                  ? 'O vendedor recebe 100%. Merkao cobra 3% ao comprador.'
                  : 'El vendedor recibe el 100% de su precio. Merkao cobra 3% al comprador.'}
              </p>
              <span className="mk-ad-cta mk-ad-cta-orange">
                {tr.create_store} <Icon name="arrowRight" size={14} />
              </span>
            </a>
          </aside>
        </section>
      </main>

      {/* ══════════════════ FOOTER ══════════════════ */}
      <footer className="mk-footer">
        <div className="mk-footer-inner">
          <div className="mk-footer-brand">
            <MerkaoLogo footer />
            <p>
              {lang === 'en'
                ? 'The Peruvian marketplace. Buy and sell across Peru with protected payment.'
                : lang === 'pt'
                ? 'O marketplace peruano. Compre e venda em todo o Peru com pagamento protegido.'
                : 'El marketplace peruano. Compra y vende en todo el Perú con pago protegido.'}
            </p>
            <span className="mk-footer-trust"><Icon name="shield" size={16} /> {tr.escrow_title}</span>
          </div>

          {([
            {
              h: lang === 'en' ? 'Buy' : lang === 'pt' ? 'Comprar' : 'Comprar',
              items: [
                { label: lang === 'en' ? 'Newest' : lang === 'pt' ? 'Novidades' : 'Lo más nuevo', href: '/?orden=nuevos#mk-shop' },
                { label: tr.buy_by_category, href: '/categorias' },
                { label: lang === 'en' ? 'How to buy' : lang === 'pt' ? 'Como comprar' : 'Cómo comprar', href: '/como-funciona-escrow' },
                { label: tr.escrow_title, href: '/como-funciona-escrow' },
              ],
            },
            {
              h: lang === 'en' ? 'Sell' : lang === 'pt' ? 'Vender' : 'Vender',
              items: [
                { label: lang === 'en' ? 'Sell on Merkao' : lang === 'pt' ? 'Vender no Merkao' : 'Vende en Merkao', href: '/vendedor' },
                { label: lang === 'en' ? 'Publish product' : lang === 'pt' ? 'Publicar produto' : 'Publicar producto', href: '/vendedor/publicar' },
                { label: lang === 'en' ? 'Fees & commissions' : lang === 'pt' ? 'Tarifas e comissões' : 'Tarifas y comisiones', href: '/vende#tarifas' },
                { label: lang === 'en' ? 'Seller center' : lang === 'pt' ? 'Centro de vendedores' : 'Centro de vendedores', href: '/vendedor' },
              ],
            },
            {
              h: lang === 'en' ? 'Help' : lang === 'pt' ? 'Ajuda' : 'Ayuda',
              items: [
                { label: lang === 'en' ? 'Help center' : lang === 'pt' ? 'Central de ajuda' : 'Centro de ayuda', href: '/contacto' },
                { label: lang === 'en' ? 'Shipping & delivery' : lang === 'pt' ? 'Envios e entregas' : 'Envíos y entregas', href: '/terminos#envios' },
                { label: lang === 'en' ? 'Returns' : lang === 'pt' ? 'Devoluções' : 'Devoluciones', href: '/terminos#devoluciones' },
                { label: lang === 'en' ? 'Contact' : lang === 'pt' ? 'Contato' : 'Contacto', href: '/contacto' },
                { label: lang === 'en' ? 'Complaints Book' : lang === 'pt' ? 'Livro de Reclamações' : 'Libro de Reclamaciones', href: '/libro-de-reclamaciones' },
              ],
            },
            {
              h: 'Merkao',
              items: [
                { label: lang === 'en' ? 'Terms' : lang === 'pt' ? 'Termos' : 'Términos', href: '/terminos' },
                { label: lang === 'en' ? 'Privacy' : lang === 'pt' ? 'Privacidade' : 'Privacidad', href: '/privacidad' },
              ],
            },
          ] as const).map((col) => (
            <div key={col.h} className="mk-footer-col">
              <h4>{col.h}</h4>
              <ul>
                {col.items.map((it) => (
                  <li key={it.label}><a href={it.href}>{it.label}</a></li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mk-footer-bar">
          <span>© 2026 Merkao · {lang === 'en' ? 'Made in Peru' : lang === 'pt' ? 'Feito no Peru' : 'Hecho en Perú'}</span>
          <span>
            {lang === 'en' ? 'We accept' : lang === 'pt' ? 'Aceitamos' : 'Aceptamos'}: Visa · Mastercard · American Express
          </span>
        </div>
      </footer>

      {/* TOAST */}
      {toast && (
        <div className="mk-toast">
          <Icon name="checkCircle" size={18} /> {toast}
        </div>
      )}

      {/* signOut helper invisible para no romper hooks anteriores */}
      <button onClick={handleSignOut} style={{ display: 'none' }} aria-hidden tabIndex={-1} />

      {/* MODAL APERTURA */}
      {muestraModal && (
        <div className="mk-muestra-overlay" onClick={() => setMuestraModal(false)}>
          <div className="mk-muestra-modal" onClick={(e) => e.stopPropagation()}>
            <button className="mk-muestra-close" onClick={() => setMuestraModal(false)} aria-label="Cerrar">×</button>
            <div className="mk-muestra-emoji">🚀</div>
            <h2 className="mk-muestra-title">Merkao está en apertura</h2>
            <p className="mk-muestra-body">
              Los productos que ves son de muestra. Estamos sumando vendedores para que muy pronto puedas comprar productos reales.
            </p>
            <a href="/register?role=vendedor" className="mk-btn mk-btn-primary mk-muestra-cta">
              ¿Tienes un negocio? Regístrate como vendedor →
            </a>
            <button className="mk-muestra-dismiss" onClick={() => setMuestraModal(false)}>
              Volver al catálogo
            </button>
          </div>
        </div>
      )}
    </>
  )
}
