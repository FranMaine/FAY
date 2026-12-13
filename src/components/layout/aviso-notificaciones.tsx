"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { BellIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { activarPush, pushSoportado } from "@/lib/push-cliente";
import { mensajeDeError } from "@/lib/utils";

const DESCARTADO = "orzando-aviso-notificaciones";

// La primera vez que se abre la app instalada (con sesión iniciada) se ofrece
// activar las notificaciones. El permiso del sistema no puede salir solo: tiene
// que pedirse desde el toque en "Activar". Se muestra una sola vez; después se
// manejan desde la configuración de la cuenta.
export function AvisoNotificaciones() {
  const { status } = useSession();
  const [clave, setClave] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (status !== "authenticated") return;
    const instalada =
      window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    if (!instalada || !pushSoportado() || Notification.permission !== "default" || localStorage.getItem(DESCARTADO)) return;
    fetch("/api/push")
      .then((res) => res.json())
      .then((data) => setClave(data.clave))
      .catch(() => {});
  }, [status]);

  if (!clave || status !== "authenticated") return null;

  function cerrar() {
    localStorage.setItem(DESCARTADO, "1");
    setClave(null);
  }

  async function activar() {
    setOcupado(true);
    try {
      if (await activarPush(clave!)) toast.success("Notificaciones activadas");
      cerrar();
    } catch (err) {
      toast.error(mensajeDeError(err));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div role="region" aria-label="Activar notificaciones" className="pointer-events-auto border-t border-border bg-surface px-4 py-4 fade-in-up">
      <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center gap-3">
        <p className="flex flex-1 items-center gap-3 text-sm text-foreground/90">
          <BellIcon className="h-5 w-5 shrink-0 text-primary" />
          ¿Querés que te avisemos cuando haya resultados nuevos o novedades de tu cuenta?
        </p>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          <Button variant="outline" onClick={cerrar} className="min-h-11 rounded-full">Ahora no</Button>
          <Button onClick={activar} disabled={ocupado} className="min-h-11 rounded-full gap-2">
            {ocupado && <Loader2Icon className="h-4 w-4 animate-spin" />}
            Activar
          </Button>
        </div>
      </div>
    </div>
  );
}
