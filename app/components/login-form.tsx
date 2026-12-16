"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { login } from "../lib/api";

export default function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError(null);
    setSubmitting(true);
    try {
      await login(String(formData.get("username") ?? ""), String(formData.get("password") ?? ""));
      router.push("/dashboard");
    } catch (e) {
      setError(e instanceof TypeError ? "Não foi possível conectar à API." : (e as Error).message);
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center w-full h-full p-8">
      <Image src="/login/logo.png" alt="SIPSA Logo" width={150} height={50} />
      <h2 className="text-xl text-gray-500 mt-4 font-medium">Tecnologia a serviço da vida</h2>
      <form className="w-full max-w-sm mt-8" onSubmit={onSubmit}>
        <div className="mb-4">
          <label className="block text-gray-500 text-sm font-bold mb-2" htmlFor="username">
            Usuário
          </label>
          <input
            className="bg-[#F3F6FF] appearance-none rounded-lg w-full py-4 px-4 text-gray-700 leading-tight focus:outline-none focus:shadow-outline"
            id="username"
            type="text"
            name="username"
            autoComplete="username"
            required
          />
        </div>
        <div className="mb-6">
          <label className="block text-gray-500 text-sm font-bold mb-2" htmlFor="password">
            Senha
          </label>
          <input
            className="bg-[#F3F6FF] appearance-none rounded-lg w-full py-4 px-4 text-gray-700 mb-3 leading-tight focus:outline-none focus:shadow-outline"
            id="password"
            type="password"
            name="password"
            autoComplete="current-password"
            required
          />
          {/* Contas são criadas e redefinidas pelo administrador (python -m src.cli no backend). */}
          <p className="text-xs text-gray-400">Esqueceu a senha? Fale com o administrador do SIPSA.</p>
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-500 bg-red-50 rounded-lg px-3 py-2 mb-4">
            {error}
          </p>
        )}
        <button
          className="bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white font-bold py-4 px-4 rounded-lg focus:outline-none focus:shadow-outline w-full"
          type="submit"
          disabled={submitting}
        >
          {submitting ? "Entrando…" : "Acessar"}
        </button>
      </form>
    </div>
  );
}
