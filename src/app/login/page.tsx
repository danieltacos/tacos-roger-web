"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { mensajeError, supabase } from "@/lib/supabase";
import { useSesion } from "@/lib/sesion";
import { Logo } from "@/components/Logo";
import { Boton, Campo } from "@/components/ui";

export default function Login() {
  const router = useRouter();
  const { sesion, cargando } = useSesion();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!cargando && sesion) router.replace("/inicio/");
  }, [cargando, sesion, router]);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setEnviando(false);
    if (error) {
      setError(
        error.message === "Invalid login credentials" ? "Correo o contraseña incorrectos" : mensajeError(error),
      );
      return;
    }
    router.replace("/inicio/");
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-salsa px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center text-white">
          {/* El logo ya trae el nombre; el alt lo dice a los lectores de pantalla */}
          <h1>
            <Logo alt="Tacos el Roger" className="mx-auto mb-3 size-44 rounded-3xl p-2 shadow-lg" />
          </h1>
          <p className="text-sm text-white/80">Punto de venta</p>
        </div>
        <form onSubmit={entrar} className="space-y-4 rounded-2xl bg-white p-6 shadow-xl">
          <Campo
            etiqueta="Correo"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Campo
            etiqueta="Contraseña"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error && <p className="rounded-lg bg-salsa-suave px-3 py-2 text-sm text-salsa-oscura">{error}</p>}
          <Boton type="submit" tamano="grande" className="w-full" disabled={enviando}>
            {enviando ? "Entrando…" : "Entrar"}
          </Boton>
        </form>
      </div>
    </main>
  );
}
