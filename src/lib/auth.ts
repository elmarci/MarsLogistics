import { redirect } from "next/navigation";
import { cache } from "react";
import { crearClienteServidor } from "@/lib/supabase/server";
import type { Perfil, Rol } from "@/lib/tipos";

// Una sola lectura por petición aunque la pidan el layout y la página (cache de React).
// getClaims valida el token localmente cuando el proyecto usa claves de firma asimétricas;
// con la clave antigua consulta a Supabase Auth, igual que getUser.
export const obtenerPerfil = cache(async (): Promise<Perfil | null> => {
  const supabase = await crearClienteServidor();
  const { data: claims } = await supabase.auth.getClaims();
  const id = claims?.claims.sub;
  if (!id) return null;
  const { data } = await supabase
    .from("perfil")
    .select("id, nombre, email, rol, cliente_id, activo")
    .eq("id", id)
    .single();
  return (data as Perfil | null) ?? null;
});

// Para pantallas del equipo interno. Un cliente va a su portal; un usuario inactivo, a esperar habilitación.
export async function exigirInterno(roles?: Rol[]): Promise<Perfil> {
  const perfil = await obtenerPerfil();
  if (!perfil) redirect("/login");
  if (!perfil.activo) redirect("/auth/pendiente");
  if (perfil.rol === "cliente") redirect("/portal");
  if (roles && !roles.includes(perfil.rol)) redirect("/");
  return perfil;
}

export async function exigirCliente(): Promise<Perfil> {
  const perfil = await obtenerPerfil();
  if (!perfil) redirect("/login");
  if (!perfil.activo) redirect("/auth/pendiente");
  if (perfil.rol !== "cliente") redirect("/");
  return perfil;
}

export const puedeEscribir = (p: Perfil) => p.rol !== "consulta" && p.rol !== "cliente";
export const puedeVerCostos = (p: Perfil) => ["admin", "finanzas", "operaciones", "aduanas"].includes(p.rol);
