// URL pública y absoluta del sitio, usada donde hace falta una URL
// completa (no relativa): sitemap.xml, robots.txt, JSON-LD, links dentro
// de emails. Toma NEXT_PUBLIC_SITE_URL si está seteada (hay que
// configurarla en las variables de entorno de producción con el dominio
// real, ej: "https://orzando.com.ar") y si no cae a un valor de
// desarrollo -así todo esto sigue andando en local sin configurar nada,
// pero en producción hay que definir la variable para que apunten al
// dominio correcto en vez de a localhost.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '');

export const SITE_NAME = 'Orzando';

// Casilla de la web: a donde llegan los avisos de mensajes de /contacto.
// Dirección pública de contacto: reenvía a la casilla de la web (ver más abajo).
export const EMAIL_PUBLICO = 'contacto@orzando.com.ar';

export const EMAIL_AVISOS = 'orzandovela@gmail.com';
// Casilla personal del administrador: pedidos de vinculación de perfil para revisar.
export const EMAIL_REVISIONES = 'franmaine1@gmail.com';
export const SITE_DESCRIPTION =
  'Resultados, rankings y estadísticas de regatas de vela de Argentina.';
