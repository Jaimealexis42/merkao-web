// Banner del curso "Automatiza tu trabajo con IA" en la portada.
// Compartido entre el servidor (app/page.tsx lee la cookie) y el cliente
// (components/CursoIaBanner.tsx la escribe al cerrar).

export const CURSO_IA_COOKIE = 'mk_curso_ia_cerrado'
export const CURSO_IA_DIAS_OCULTO = 7
export const CURSO_IA_MAX_AGE_SECONDS = CURSO_IA_DIAS_OCULTO * 24 * 60 * 60
