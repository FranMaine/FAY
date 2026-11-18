"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchIcon, PlusIcon, EditIcon, Loader2Icon, MergeIcon, LinkIcon } from "lucide-react";
import { ConfirmDeleteButton } from "@/components/ui/confirm-delete-button";
import { mensajeDeError } from "@/lib/utils";
import { RegatistaModal } from "@/components/admin/regatista-modal";
import { FusionarModal, type ItemFusion } from "@/components/admin/fusionar-modal";

interface Regatista {
  id: string;
  nombre: string;
  pais: string | null;
  club: { id: string; nombre: string } | null;
  otrosClubes: { id: string; nombre: string }[];
  /** Cuenta vinculada a esta ficha (solo la ve un administrador). */
  user?: { id: string; name: string | null; email: string } | null;
}

const PAGE_SIZE = 20;

export default function AdminRegatistasPage() {
  const [regatistas, setRegatistas] = useState<Regatista[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [fusionando, setFusionandoRaw] = useState(false);
  const [llaveFusion, setLlaveFusion] = useState(0);
  const setFusionando = (abierto: boolean) => {
    if (abierto) setLlaveFusion((k) => k + 1);
    setFusionandoRaw(abierto);
  };
  const [editing, setEditing] = useState<Regatista | null>(null);

  const buscarRegatistas = useCallback(async (texto: string): Promise<ItemFusion[]> => {
    const params = new URLSearchParams({ page: "1", pageSize: "10" });
    if (texto) params.set("q", texto);
    const res = await fetch(`/api/regatistas?${params.toString()}`);
    const data = await res.json();
    return (data.regatistas || []).map((r: Regatista) => ({ id: r.id, titulo: r.nombre, detalle: r.club?.nombre || "Sin club" }));
  }, []);

  const fetchRegatistas = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (search.trim()) params.set("q", search.trim());
      const res = await fetch(`/api/regatistas?${params.toString()}`);
      if (!res.ok) throw new Error("Respuesta no exitosa");
      const data = await res.json();
      setRegatistas(data.regatistas || []);
      setTotal(data.total || 0);
    } catch (error) {
      console.error(error);
      // id fijo: esta carga se dispara al tipear en el buscador, y sin él
      // un fallo sostenido apilaría un toast por cada tecla.
      toast.error("No se pudieron cargar los regatistas. Probá de nuevo.", { id: "cargar-regatistas" });
    } finally {
      setIsLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchRegatistas();
  }, [fetchRegatistas]);

  // Al buscar, volvemos siempre a la primera página.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPage(1);
  }, [search]);

  // Corta el vínculo entre la cuenta y la ficha (la ficha y sus resultados no
  // se tocan; la cuenta recibe un mail). Ver DELETE /api/admin/vinculaciones/[userId].
  const desvincular = async (r: Regatista) => {
    if (!r.user) return;
    try {
      const res = await fetch(`/api/admin/vinculaciones/${r.user.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo desvincular");
      toast.success(`Se desvinculó la cuenta de ${r.nombre}`);
      await fetchRegatistas();
    } catch (err) {
      toast.error(mensajeDeError(err));
    }
  };

  const eliminar = async (r: Regatista) => {
    try {
      const res = await fetch(`/api/admin/regatistas/${r.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo eliminar");
      toast.success(`Se eliminó a ${r.nombre}`);
      await fetchRegatistas();
    } catch (err) {
      toast.error(mensajeDeError(err));
    }
  };

  const abrirNuevo = () => {
    setEditing(null);
    setIsModalOpen(true);
  };

  const abrirEditar = (r: Regatista) => {
    setEditing(r);
    setIsModalOpen(true);
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <main className="min-h-dvh bg-background text-foreground p-6 md:p-10">
      <div className="max-w-7xl mx-auto space-y-8">
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight mb-2">Gestión de Regatistas</h1>
            <p className="text-muted-foreground text-lg">Administración de la base de datos central de regatistas</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" className="flex items-center gap-2" onClick={() => setFusionando(true)}>
              <MergeIcon className="w-4 h-4" /> Fusionar regatistas
            </Button>
            <Link href="/admin/regatistas/duplicados">
              <Button variant="secondary" className="flex items-center gap-2">
                <MergeIcon className="w-4 h-4" /> Ver duplicados
              </Button>
            </Link>
            <Button className="flex items-center gap-2" onClick={abrirNuevo}>
              <PlusIcon className="w-4 h-4" /> Nuevo Regatista
            </Button>
          </div>
        </header>

        <div className="flex flex-col md:flex-row gap-4 mb-4">
          <div className="relative flex-1">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por nombre…"
              className="pl-9 bg-surface border-border"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="bg-surface border border-border rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="tabla-tarjetas w-full text-sm text-left">
              <thead className="text-xs text-muted-foreground uppercase bg-background/50 border-b border-border">
                <tr>
                  <th scope="col" className="px-3 py-3 sm:px-6 sm:py-4 font-medium">Nombre</th>
                  <th scope="col" className="px-3 py-3 sm:px-6 sm:py-4 font-medium">Club</th>
                  <th scope="col" className="px-3 py-3 sm:px-6 sm:py-4 font-medium">País</th>
                  <th scope="col" className="px-3 py-3 sm:px-6 sm:py-4 font-medium">Cuenta vinculada</th>
                  <th scope="col" className="px-3 py-3 sm:px-6 sm:py-4 font-medium text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="fila-completa px-6 py-10 text-center">
                      <Loader2Icon className="w-6 h-6 animate-spin text-primary mx-auto" />
                    </td>
                  </tr>
                ) : regatistas.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="fila-completa px-6 py-10 text-center text-muted-foreground">
                      No se encontraron regatistas.
                    </td>
                  </tr>
                ) : (
                  regatistas.map((r) => (
                    <tr key={r.id} className="hover:bg-background/50 transition-colors">
                      <td className="fila-completa px-3 py-3 sm:px-6 sm:py-4 font-medium">{r.nombre}</td>
                      <td data-label="Club" className="px-3 py-3 sm:px-6 sm:py-4">{r.club?.nombre || "-"}</td>
                      <td data-label="País" className="px-3 py-3 sm:px-6 sm:py-4">{r.pais || "-"}</td>
                      <td data-label="Cuenta vinculada" className="fila-completa px-3 py-3 sm:px-6 sm:py-4">
                        {r.user ? (
                          <div className="flex items-center gap-2">
                            <LinkIcon className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                            <div className="min-w-0">
                              <p className="font-medium truncate">{r.user.name || r.user.email}</p>
                              {r.user.name && <p className="text-xs text-muted-foreground truncate">{r.user.email}</p>}
                            </div>
                            <ConfirmDeleteButton
                              label={`Quitar la vinculación de ${r.nombre}`}
                              confirmLabel="¿Desvincular?"
                              onConfirm={() => desvincular(r)}
                            />
                          </div>
                        ) : (
                          <span className="text-muted-foreground">Sin vincular</span>
                        )}
                      </td>
                      <td className="fila-acciones px-3 py-3 sm:px-6 sm:py-4 text-right space-x-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-accent"
                          aria-label={`Editar a ${r.nombre}`}
                          onClick={() => abrirEditar(r)}
                        >
                          <EditIcon className="w-4 h-4" />
                        </Button>
                        {/* El servidor rechaza borrar uno con resultados o cuenta vinculada. */}
                        <ConfirmDeleteButton
                          label={`Eliminar a ${r.nombre}`}
                          confirmLabel="¿Eliminar?"
                          onConfirm={() => eliminar(r)}
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="p-4 border-t border-border bg-background/50 flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center text-sm text-muted-foreground">
            <span>
              {total === 0
                ? "0 regatistas"
                : `Mostrando ${(page - 1) * PAGE_SIZE + 1}-${Math.min(page * PAGE_SIZE, total)} de ${total} regatistas`}
            </span>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Anterior
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="text-foreground"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Siguiente
              </Button>
            </div>
          </div>
        </div>
      </div>

      <RegatistaModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSaved={fetchRegatistas}
        regatista={editing}
      />

      <FusionarModal key={llaveFusion}
        isOpen={fusionando}
        onClose={() => setFusionando(false)}
        tipo="regatista"
        buscar={buscarRegatistas}
        onFusionado={fetchRegatistas}
      />
    </main>
  );
}
