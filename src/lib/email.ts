import { Resend } from 'resend';

// Los templates de acá abajo arman el HTML del mail interpolando texto a
// mano (no hay ningún motor de templates que escape solo) -sin esto,
// alguien podía escribir "nombre" o "mensaje" en /contacto con un
// `<a href="...">` o similar y que se renderizara como HTML real en el
// cliente de mail del ADMIN que lo recibe (phishing/HTML injection), en
// vez de mostrarse como texto plano.
function escapeHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Envío de emails transaccionales (ej: confirmación de vinculación de
// perfil). Usamos Resend porque no había ningún proveedor de mail
// configurado en el proyecto. Si RESEND_API_KEY no está seteada (por
// ejemplo en desarrollo local), no rompemos el flujo que dispara el
// email -sólo lo dejamos anotado en consola- así una demora en configurar
// el proveedor no puede tirar abajo una aprobación de solicitud u otra
// acción de admin.
const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

const FROM = process.env.EMAIL_FROM || 'Orzando <onboarding@resend.dev>';

export async function sendEmail({
  to,
  subject,
  html,
  replyTo,
}: {
  to: string;
  subject: string;
  html: string;
  /** A quién le llega la respuesta (por defecto, al remitente: no-responder@). */
  replyTo?: string;
}) {
  if (!resend) {
    console.warn(
      `[email] RESEND_API_KEY no configurada -no se envió el mail "${subject}" a ${to}. ` +
      'Configurá RESEND_API_KEY (y opcionalmente EMAIL_FROM) para habilitar el envío real.'
    );
    return;
  }

  try {
    // El SDK de Resend NO lanza cuando la API rechaza el envío (dominio sin
    // verificar, destinatario inválido, límite...): devuelve { data, error }.
    // Sin mirar `error`, un mail rechazado pasaba como enviado y no quedaba
    // ningún rastro en los logs.
    const { data, error } = await resend.emails.send({ from: FROM, to, subject, html, ...(replyTo ? { replyTo } : {}) });
    if (error) console.error(`[email] Resend rechazó "${subject}" a ${to}:`, error);
    // Rastro de los envíos aceptados (con el id que muestra el panel de Resend), para poder comprobar después qué pasó con un mail puntual.
    else console.log(`[email] aceptado por Resend: "${subject}" -> ${to} (id ${data?.id})`);
  } catch (error) {
    // Un fallo de envío no debe deshacer la acción que lo disparó (ej. la
    // aprobación de una vinculación ya se confirmó en la base).
    console.error(`[email] Error enviando "${subject}" a ${to}:`, error);
  }
}

export function emailResetPassword(link: string) {
  return {
    subject: 'Recuperá tu contraseña de Orzando',
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #1e293b;">Recuperar contraseña</h2>
        <p>Pediste restablecer tu contraseña en Orzando. Hacé clic en el siguiente botón para elegir una nueva:</p>
        <p style="margin: 24px 0;">
          <a href="${link}" style="background: #3b82f6; color: #fff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: 600;">Restablecer contraseña</a>
        </p>
        <p style="color: #94a3b8; font-size: 13px;">Si no pediste esto, podés ignorar este mail -tu contraseña actual sigue funcionando. El enlace vence en 1 hora.</p>
        <p style="color: #94a3b8; font-size: 12px; margin-top: 32px;">Orzando</p>
      </div>
    `,
  };
}

export function emailVerificacion(link: string) {
  return {
    subject: 'Confirmá tu cuenta de Orzando',
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #1e293b;">Confirmá tu email</h2>
        <p>Gracias por registrarte en Orzando. Hacé clic en el siguiente botón para confirmar que esta dirección de email es tuya:</p>
        <p style="margin: 24px 0;">
          <a href="${link}" style="background: #3b82f6; color: #fff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: 600;">Confirmar email</a>
        </p>
        <p style="color: #94a3b8; font-size: 13px;">Si no creaste esta cuenta, podés ignorar este mail. El enlace vence en 24 horas.</p>
        <p style="color: #94a3b8; font-size: 12px; margin-top: 32px;">Orzando</p>
      </div>
    `,
  };
}

export function emailNuevoMensajeContacto(datos: { nombre: string; email: string; asunto: string; mensaje: string }) {
  return {
    // El subject no se interpola en el HTML, así que no necesita
    // escapeHtml -Resend lo manda como el header Subject real, no como
    // parte del cuerpo del mail.
    subject: `Nuevo mensaje de contacto: ${datos.asunto}`,
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #1e293b;">Nuevo mensaje desde /contacto</h2>
        <p><strong>De:</strong> ${escapeHtml(datos.nombre)} (${escapeHtml(datos.email)})</p>
        <p><strong>Asunto:</strong> ${escapeHtml(datos.asunto)}</p>
        <p style="white-space: pre-wrap; background: #f1f5f9; padding: 12px; border-radius: 8px;">${escapeHtml(datos.mensaje)}</p>
        <p style="color: #94a3b8; font-size: 12px; margin-top: 32px;">Orzando · Ver todos los mensajes en /admin/mensajes</p>
      </div>
    `,
  };
}

export function emailRespuestaContacto(datos: { nombre: string; asunto: string; respuesta: string; urlChat: string }) {
  return {
    subject: `Respuesta a tu mensaje: ${datos.asunto}`,
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #1e293b;">Hola ${escapeHtml(datos.nombre)}, te respondimos</h2>
        <p style="white-space: pre-wrap; background: #eff6ff; padding: 12px; border-radius: 8px;">${escapeHtml(datos.respuesta)}</p>
        <p>Podés seguir la conversación y contestarnos desde acá:</p>
        <p><a href="${datos.urlChat}" style="color: #2563eb;">Abrir la conversación en Orzando</a></p>
        <p style="color: #94a3b8; font-size: 12px; margin-top: 32px;">Orzando · Este link es privado: no lo compartas.</p>
      </div>
    `,
  };
}

// Confirmación a quien escribe por /contacto, con el link privado de su conversación.
export function emailChatAbierto(datos: { nombre: string; asunto: string; urlChat: string }) {
  return {
    subject: `Recibimos tu mensaje: ${datos.asunto}`,
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #1e293b;">Hola ${escapeHtml(datos.nombre)}, recibimos tu mensaje</h2>
        <p>Te vamos a responder lo antes posible. La conversación queda abierta en este link, donde vas a poder ver las respuestas y seguir escribiendo:</p>
        <p><a href="${datos.urlChat}" style="color: #2563eb;">Abrir la conversación en Orzando</a></p>
        <p style="color: #94a3b8; font-size: 12px; margin-top: 32px;">Orzando · Este link es privado: no lo compartas.</p>
      </div>
    `,
  };
}

// Aviso al admin de que la persona contestó dentro de una conversación abierta.
export function emailRespuestaDelUsuario(datos: { nombre: string; email: string; asunto: string; texto: string }) {
  return {
    subject: `Nueva respuesta en "${datos.asunto}"`,
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #1e293b;">${escapeHtml(datos.nombre)} respondió</h2>
        <p><strong>De:</strong> ${escapeHtml(datos.nombre)} (${escapeHtml(datos.email)})</p>
        <p style="white-space: pre-wrap; background: #f1f5f9; padding: 12px; border-radius: 8px;">${escapeHtml(datos.texto)}</p>
        <p style="color: #94a3b8; font-size: 12px; margin-top: 32px;">Orzando · Respondé en /admin/mensajes</p>
      </div>
    `,
  };
}

// Aviso al admin: alguien pidió vincular su cuenta con un perfil y hay que revisarlo.
export function emailSolicitudVinculacion(datos: {
  nombreCuenta: string;
  emailCuenta: string;
  nombreRegatista: string;
  clubRegatista: string | null;
  numeroVela: string;
  club: string;
  ultimoCampeonato: string;
  urlSolicitudes: string;
}) {
  const declarado = [
    ['Número de vela', datos.numeroVela],
    ['Club', datos.club],
    ['Último campeonato', datos.ultimoCampeonato],
  ]
    .filter(([, valor]) => valor)
    .map(([campo, valor]) => `<li><strong>${campo}:</strong> ${escapeHtml(valor)}</li>`)
    .join('');
  const clubPerfil = datos.clubRegatista ? ` (${escapeHtml(datos.clubRegatista)})` : '';
  return {
    subject: `Pedido de vinculación para revisar: ${datos.nombreRegatista}`,
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #1e293b;">Hay un pedido de vinculación</h2>
        <p><strong>Cuenta:</strong> ${escapeHtml(datos.nombreCuenta)} (${escapeHtml(datos.emailCuenta)})</p>
        <p><strong>Perfil que pide:</strong> ${escapeHtml(datos.nombreRegatista)}${clubPerfil}</p>
        <p>Lo que declaró:</p>
        <ul>${declarado}</ul>
        <p style="margin: 24px 0;"><a href="${datos.urlSolicitudes}" style="background: #2563eb; color: white; padding: 10px 20px; border-radius: 8px; text-decoration: none; display: inline-block;">Revisar la solicitud</a></p>
        <p style="color: #94a3b8; font-size: 12px; margin-top: 32px;">Orzando</p>
      </div>
    `,
  };
}

export function emailVinculacionAprobada(nombreRegatista: string, urlPerfil: string) {
  return {
    subject: 'Tu perfil de regatista fue vinculado',
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #1e293b;">¡Cuenta verificada!</h2>
        <p>Tu cuenta de Orzando fue vinculada correctamente al perfil de regatista de <strong>${escapeHtml(nombreRegatista)}</strong>.</p>
        <p>A partir de ahora vas a ver tu historial de resultados y tus logros en tu perfil, y te vamos a avisar por mail cuando se publique un campeonato en el que figures.</p>
        <p style="margin: 24px 0;"><a href="${urlPerfil}" style="background: #2563eb; color: white; padding: 10px 20px; border-radius: 8px; text-decoration: none; display: inline-block;">Ver mi perfil</a></p>
        <p style="color: #94a3b8; font-size: 12px; margin-top: 32px;">Orzando</p>
      </div>
    `,
  };
}

export function emailVinculacionRevocada(nombreRegatista: string) {
  return {
    subject: 'Tu cuenta fue desvinculada de un perfil de regatista',
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #1e293b;">Se desvinculó tu cuenta</h2>
        <p>Un administrador de Orzando desvinculó tu cuenta del perfil de regatista de <strong>${escapeHtml(nombreRegatista)}</strong>, porque no pudimos confirmar que ese perfil te corresponda.</p>
        <p>Tu cuenta sigue activa. Si creés que fue un error o querés pedir la vinculación de nuevo, escribinos a contacto@orzando.com.ar contando quién sos y cuál es tu perfil.</p>
        <p style="color: #94a3b8; font-size: 12px; margin-top: 32px;">Orzando</p>
      </div>
    `,
  };
}

/**
 * Aviso a una persona con la cuenta vinculada a un regatista: se publicaron
 * los resultados de un campeonato en el que figura. `posicion`/`total` pueden
 * ser null si no se pudo calcular (el mail igual sirve para avisar).
 */

// Aviso de que cambió el resultado o la posición de alguien en un campeonato
// que ya estaba publicado (se corrigió una regata, cambiaron los descartes...).
export function emailResultadoActualizado(datos: {
  nombreRegatista: string;
  campeonato: string;
  clase: string;
  anio: number;
  posicion: number | null;
  /** Posición del último aviso, si se sabe. */
  posicionAnterior: number | null;
  totalParticipantes: number;
  urlCampeonato: string;
  urlConfiguracion: string;
  /** true: es por un regatista que la persona tiene en favoritos (no por su propio perfil). */
  favorito?: boolean;
}) {
  const campeonato = `${datos.campeonato} ${datos.anio}`;
  const nombre = escapeHtml(datos.nombreRegatista);
  const ahora = datos.favorito ? 'Ahora terminó' : 'Ahora terminaste';
  const antes =
    datos.posicionAnterior !== null && datos.posicionAnterior !== datos.posicion
      ? ` (antes figuraba en el ${datos.posicionAnterior})`
      : '';
  const lugar =
    datos.posicion !== null
      ? `<p style="font-size: 18px; margin: 16px 0;">${ahora} en el puesto <strong>${datos.posicion}</strong> de ${datos.totalParticipantes}${antes}.</p>`
      : '';
  const motivo = datos.favorito
    ? `Recibís este aviso porque agregaste a ${nombre} a tus favoritos de Orzando.`
    : 'Recibís este aviso porque tu cuenta de Orzando está vinculada a tu perfil de regatista.';
  return {
    subject: datos.favorito
      ? `Se actualizó el resultado de ${datos.nombreRegatista} en ${campeonato}`
      : `Se actualizó tu resultado en ${campeonato}`,
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #1e293b;">Se actualizó ${datos.favorito ? `el resultado de ${nombre}` : 'tu resultado'}</h2>
        <p>Se corrigieron los resultados de <strong>${escapeHtml(campeonato)}</strong> (${escapeHtml(datos.clase)}) y cambió ${datos.favorito ? `el de <strong>${nombre}</strong>` : 'el tuyo'}.</p>
        ${lugar}
        <p style="margin: 24px 0;"><a href="${datos.urlCampeonato}" style="background: #2563eb; color: white; padding: 10px 20px; border-radius: 8px; text-decoration: none; display: inline-block;">Ver la tabla completa</a></p>
        <p style="color: #94a3b8; font-size: 12px; margin-top: 32px;">${motivo} Podés dejar de recibirlos cuando quieras desde <a href="${datos.urlConfiguracion}" style="color: #94a3b8;">la configuración de tu cuenta</a>.</p>
      </div>
    `,
  };
}

export function emailResultadoPublicado(datos: {
  nombreRegatista: string;
  campeonato: string;
  clase: string;
  anio: number;
  posicion: number | null;
  totalParticipantes: number;
  urlCampeonato: string;
  urlConfiguracion: string;
  /** true: el aviso es por un regatista que la persona tiene en favoritos (no por su propio perfil). */
  favorito?: boolean;
}) {
  const campeonato = `${datos.campeonato} ${datos.anio}`;
  if (datos.favorito) {
    const lugarFavorito =
      datos.posicion !== null
        ? `<p style="font-size: 18px; margin: 16px 0;">Terminó en el puesto <strong>${datos.posicion}</strong> de ${datos.totalParticipantes}.</p>`
        : '';
    return {
      subject: `Hay un resultado nuevo de ${datos.nombreRegatista}: ${datos.campeonato} ${datos.anio}`,
      html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #1e293b;">Hay un resultado nuevo de ${escapeHtml(datos.nombreRegatista)}</h2>
        <p>Se publicaron los resultados de <strong>${escapeHtml(campeonato)}</strong> (${escapeHtml(datos.clase)}), y <strong>${escapeHtml(datos.nombreRegatista)}</strong> figura en ellos.</p>
        ${lugarFavorito}
        <p style="margin: 24px 0;"><a href="${datos.urlCampeonato}" style="background: #2563eb; color: white; padding: 10px 20px; border-radius: 8px; text-decoration: none; display: inline-block;">Ver la tabla completa</a></p>
        <p style="color: #94a3b8; font-size: 12px; margin-top: 32px;">Recibís este aviso porque agregaste a ${escapeHtml(datos.nombreRegatista)} a tus favoritos de Orzando. Podés dejar de recibir los avisos de tus favoritos desde <a href="${datos.urlConfiguracion}" style="color: #94a3b8;">la configuración de tu cuenta</a>.</p>
      </div>
    `,
    };
  }
  const lugar =
    datos.posicion !== null
      ? `<p style="font-size: 18px; margin: 16px 0;">Terminaste en el puesto <strong>${datos.posicion}</strong> de ${datos.totalParticipantes}.</p>`
      : '';
  return {
    subject: `Se publicaron los resultados de ${datos.campeonato} ${datos.anio}`,
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #1e293b;">Hay un resultado nuevo con tu nombre</h2>
        <p>Se publicaron los resultados de <strong>${escapeHtml(campeonato)}</strong> (${escapeHtml(datos.clase)}), y figurás como <strong>${escapeHtml(datos.nombreRegatista)}</strong>.</p>
        ${lugar}
        <p style="margin: 24px 0;"><a href="${datos.urlCampeonato}" style="background: #2563eb; color: white; padding: 10px 20px; border-radius: 8px; text-decoration: none; display: inline-block;">Ver la tabla completa</a></p>
        <p style="color: #94a3b8; font-size: 12px; margin-top: 32px;">Recibís este aviso porque tu cuenta de Orzando está vinculada a tu perfil de regatista. Podés dejar de recibirlos cuando quieras desde <a href="${datos.urlConfiguracion}" style="color: #94a3b8;">la configuración de tu cuenta</a>.</p>
      </div>
    `,
  };
}
