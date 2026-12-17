"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  api,
  getToken,
  logout,
  Area,
  AreaCasesOut,
  AreaOvitrapOut,
  DashboardOut,
  DistrictOut,
  ForecastOut,
  ForecastParams,
  HistoryParams,
  NeighborhoodOut,
  ResultadosOut,
} from "./api";

export interface ApiState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

/**
 * Busca `fetcher` sempre que `key` muda. A requisição anterior é cancelada,
 * então uma resposta atrasada nunca sobrescreve a do filtro atual.
 * `key = null` não busca nada (ex.: parâmetros ainda indisponíveis).
 */
function useApi<T>(fetcher: (signal: AbortSignal) => Promise<T>, key: string | null): ApiState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(key !== null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (key === null) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetcher(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch((e: Error) => {
        if (controller.signal.aborted) return;
        setData(null);
        setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
    // `key` resume os parâmetros de `fetcher`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce]);

  const refetch = useCallback(() => setNonce((n) => n + 1), []);
  return { data, loading, error, refetch };
}

const k = (...parts: unknown[]) => JSON.stringify(parts);

// `enabled = false` (ex.: antes de confirmar o login) não busca nada.

export function useBairros(enabled = true): ApiState<NeighborhoodOut[]> {
  return useApi((s) => api.bairros(s), enabled ? k("bairros") : null);
}

export function useCidadeCasos(p: HistoryParams = {}, enabled = true): ApiState<AreaCasesOut> {
  return useApi((s) => api.cidadeCasos(p, s), enabled ? k("cidade-casos", p) : null);
}

export function useDistritos(enabled = true): ApiState<DistrictOut[]> {
  return useApi((s) => api.distritos(s), enabled ? k("distritos") : null);
}

// Histórico e previsão de uma área (cidade, distrito ou bairro). `area = null` não busca nada.

export function useAreaCasos(area: Area | null, p: HistoryParams = {}): ApiState<AreaCasesOut> {
  return useApi((s) => api.casos(area!, p, s), area === null ? null : k("casos", area, p));
}

export function useAreaOvitrampas(area: Area | null, p: HistoryParams = {}): ApiState<AreaOvitrapOut> {
  return useApi((s) => api.ovitrampas(area!, p, s), area === null ? null : k("ovitrampas", area, p));
}

export function useAreaPrevisao(area: Area | null, p: ForecastParams = {}): ApiState<ForecastOut> {
  return useApi((s) => api.previsao(area!, p, s), area === null ? null : k("previsao", area, p));
}

const bairro = (id: number | null): Area | null => (id === null ? null : { scope: "bairro", id });

export function useCasos(id: number | null, p: HistoryParams = {}): ApiState<AreaCasesOut> {
  return useAreaCasos(bairro(id), p);
}

export function useOvitrampas(id: number | null, p: HistoryParams = {}): ApiState<AreaOvitrapOut> {
  return useAreaOvitrampas(bairro(id), p);
}

export function usePrevisao(id: number | null, p: ForecastParams = {}): ApiState<ForecastOut> {
  return useAreaPrevisao(bairro(id), p);
}

export function useDashboard(p: Omit<ForecastParams, "nWeeks"> = {}, enabled = true): ApiState<DashboardOut> {
  return useApi((s) => api.dashboard(p, s), enabled ? k("dashboard", p) : null);
}

export function useResultados(enabled = true): ApiState<ResultadosOut> {
  return useApi((s) => api.resultados(s), enabled ? k("resultados") : null);
}

const noSubscribe = () => () => {};

/** Páginas internas: sem token, volta para o login. Devolve `true` quando pode renderizar. */
export function useRequireAuth(): boolean {
  const router = useRouter();
  // No servidor não há sessionStorage: renderiza vazio e decide no navegador.
  const ok = useSyncExternalStore(noSubscribe, () => getToken() !== null, () => false);
  useEffect(() => {
    if (getToken() === null) router.replace("/");
  }, [router]);
  return ok;
}

/** Botão "Sair": apaga o token e volta para o login. */
export function useLogout(): () => void {
  const router = useRouter();
  return useCallback(() => {
    logout();
    router.push("/");
  }, [router]);
}
