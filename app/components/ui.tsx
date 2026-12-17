"use client";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useLogout } from "../lib/hooks";
import { riskColor, riskLabel, type RiskSource } from "../lib/api";

export function Spinner() {
  return (
    <div className="flex items-center justify-center h-full w-full py-8">
      <div className="w-8 h-8 border-4 border-blue-400 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

export function ErrorBadge({ msg }: { msg: string }) {
  return <p className="text-xs text-red-500 bg-red-50 rounded px-2 py-1 mt-2">Erro: {msg}</p>;
}

export function RiskBadge({ level, source }: { level: string; source?: RiskSource }) {
  return (
    <span
      className="text-xs font-semibold px-3 py-1 rounded-full text-white"
      style={{ background: riskColor(level) }}
      title={source === "forecast" ? "Calculado pela previsão" : "Calculado pelos casos observados na semana de referência"}
    >
      Risco: {riskLabel(level)}
      {source && <span className="font-normal opacity-80"> ({source === "forecast" ? "previsão" : "observado"})</span>}
    </span>
  );
}

/** Avisos que acompanham toda previsão: experimental (risco não vem dela) e dentro do treino. */
export function ForecastNotice({ riskSource, inSample }: { riskSource?: RiskSource; inSample?: boolean }) {
  if (riskSource !== "observed" && !inSample) return null;
  return (
    <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 space-y-1">
      {riskSource === "observed" && (
        <p>
          <strong>Previsão experimental.</strong> Nenhuma configuração do modelo passou ainda na validação
          (backtest contra persistência); o nível de risco usa os casos observados na semana de referência.
        </p>
      )}
      {inSample && (
        <p>
          <strong>Dentro do período de treino.</strong> O modelo já viu essas semanas no treino; a comparação com o
          observado não é um teste justo.
        </p>
      )}
    </div>
  );
}

type Page = "dashboard" | "relatorios";

export function TopNav({ active }: { active: Page }) {
  const router = useRouter();
  const logout = useLogout();
  const link = (page: Page, label: string) => (
    <li>
      <button
        type="button"
        onClick={() => router.push(`/${page}`)}
        className={
          active === page
            ? "text-blue-600 font-semibold border-b-2 border-blue-600 pb-1"
            : "hover:text-blue-600 cursor-pointer"
        }
      >
        {label}
      </button>
    </li>
  );
  return (
    <div className="w-full bg-white rounded-t-3xl flex items-center justify-between px-10 py-8 gap-x-16">
      <Image src="/login/logo.png" alt="Logo" width={100} height={80} />
      <nav className="w-full">
        <ul className="flex space-x-8 text-gray-500">
          {link("dashboard", "Início")}
          <li className="opacity-50" title="Em breve">Mapas</li>
          <li className="opacity-50" title="Em breve">Meteorologia</li>
          {link("relatorios", "Relatórios")}
        </ul>
      </nav>
      <button onClick={logout} className="bg-blue-600 cursor-pointer text-white px-4 py-2 rounded">
        Sair
      </button>
    </div>
  );
}

export const selectClass =
  "bg-[#F3F6FF] rounded-lg px-3 py-2 text-sm text-gray-700 border-none outline-none cursor-pointer";

export function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="text-xs text-gray-400 font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}
