"use client";

import { useEffect, useState } from "react";
import { BellIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { desactivarPush, pushSoportado, suscripcionActual } from "@/lib/push-cliente";
import { mensajeDeError } from "@/lib/utils";

type Estado = "cargando" | "sin-configurar" | "no-soportado" | "instalar" | "bloqueado" | "apagado" | "activo";

async function pedir(metodo: "POST" | "PUT", cuerpo?: unknown) {
  const res = await fetch("/api/push", {
    method: metodo,
    headers: { "Content-Type": "application/json" },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "No se pudo completar");
  return data;
}

export function NotificacionesPush() {
  const [estado, setEstado] = useState<Estado>("cargando");
  const [clave, setClave] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    (async () => {
      const { clave } = await (await fetch("/api/push")).json();
      if (!clave) return setEstado("sin-configurar");
      setClave(clave);
      if (!pushSoportado()) {
        // Safari en iPhone solo ofrece push a la web abierta desde la pantalla de inicio.
        const esIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
        return setEstado(esIOS && !window.matchMedia("(display-mode: standalone)").matches ? "instalar" : "no-soportado");
      }
      if (Notification.permission === "denied") return setEstado("bloqueado");
      const suscripcion = await suscripcionActual();
      // Si ya estaba activado, se vuelve a registrar a nombre de la cuenta actual.
      if (suscripcion) await pedir("POST", suscripcion.toJSON());
      setEstado(suscripcion ? "activo" : "apagado");
    })().catch(() => setEstado("apagado"));
  }, []);

  async function activar() {
    setOcupado(true);
    try {
      // El permiso se pide antes que nada: iOS solo lo acepta si sale directo del toque.
      if ((await Notification.requestPermission()) !== "granted") {
        setEstado(Notification.permission === "denied" ? "bloqueado" : "apagado");
        return;
      }
      await navigator.serviceWorker.register("/sw.js");
      const registro = await navigator.serviceWorker.ready;
      const suscripcion = await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave });
      await pedir("POST", suscripcion.toJSON());
      setEstado("activo");
      toast.success("Notificaciones activadas en este dispositivo");
    } catch (err) {
      toast.error(mensajeDeError(err));
    } finally {
      setOcupado(false);
    }
  }

  async function desactivar() {
    setOcupado(true);
    try {
      await desactivarPush();
      setEstado("apagado");
      toast("Notificaciones desactivadas en este dispositivo");
    } catch (err) {
      toast.error(mensajeDeError(err));
    } finally {
      setOcupado(false);
    }
  }

  async function probar() {
    try {
      const { enviados } = await pedir("PUT");
      if (enviados > 0) toast.success("Notificación de prueba enviada");
      else toast.error("No se pudo mandar. Probá desactivar y volver a activar.");
    } catch (err) {
      toast.error(mensajeDeError(err));
    }
  }

  if (estado === "cargando" || estado === "sin-configurar") return null;

  const explicacion: Partial<Record<Estado, string>> = {
    instalar: "En iPhone primero agregá Orzando a tu pantalla de inicio (botón Compartir → Agregar a inicio), abrilo desde ese ícono y volvé acá.",
    "no-soportado": "Este navegador no admite notificaciones.",
    bloqueado: "Las notificaciones están bloqueadas. Habilitalas desde los ajustes del teléfono o del navegador.",
  };

  return (
    <Card className="bg-surface border-border">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><BellIcon className="h-5 w-5" /> Notificaciones en este dispositivo</CardTitle>
        <CardDescription>Te avisamos al instante de resultados nuevos, tu vinculación y las respuestas a tus mensajes.</CardDescription>
      </CardHeader>
      <CardContent>
        {explicacion[estado] ? (
          <p className="text-sm text-muted-foreground">{explicacion[estado]}</p>
        ) : estado === "activo" ? (
          <div className="flex flex-wrap gap-3">
            <Button type="button" onClick={probar}>Enviar una de prueba</Button>
            <Button type="button" variant="ghost" onClick={desactivar} disabled={ocupado}>Desactivar</Button>
          </div>
        ) : (
          <Button type="button" onClick={activar} disabled={ocupado} className="gap-2">
            {ocupado && <Loader2Icon className="h-4 w-4 animate-spin" />}
            Activar notificaciones
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
