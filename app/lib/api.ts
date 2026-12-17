// Cliente da API SIPSA — https://github.com/SIPSA-PFC/sipsa_backend
// Tipos espelham src/api/models/schemas.py do backend; rotas em docs/API.md.
const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// ── Tipos ───────────────────────────────────────────────────────────────────

export type InputType = "dengue" | "edi";
export type Lag = 1 | 3 | 4 | 5 | 6;
export type RiskLevel = "high" | "moderate" | "low";
export type RiskSource = "observed" | "forecast";

/** Semanas à frente que cada lag alcança só com dados observados (docs/API.md). */
export const MAX_HORIZON: Record<Lag, number> = { 1: 1, 3: 1, 4: 2, 5: 3, 6: 4 };
export const LAGS: Lag[] = [1, 3, 4, 5, 6];

export interface NeighborhoodOut {
  id: number;
  name: string;
  code: string | null;
  district_id: number | null;
  district_name: string | null;
  latitude: number | null;
  longitude: number | null;
  population: number | null;
}

export interface AreaWeekCasesOut {
  week_start: string;
  epi_year: number;
  epi_week: number;
  cases: number;
  neighborhoods_reporting: number;
  mean_per_neighborhood: number;
  incidence_per_100k: number | null;
}

export interface AreaCasesOut {
  scope: string;
  area_id: number | null;
  area_name: string;
  population: number | null;
  series: AreaWeekCasesOut[];
}

export interface AreaWeekOvitrapOut {
  week_start: string;
  epi_year: number;
  epi_week: number;
  opi: number | null;
  edi: number | null;
  neighborhoods_reporting: number;
}

export interface AreaOvitrapOut {
  scope: string;
  area_id: number | null;
  area_name: string;
  series: AreaWeekOvitrapOut[];
}

export interface WeekOut {
  epi_year: number;
  epi_week: number;
  week_start: string;
}

export interface ForecastPointOut {
  horizon: number;
  week_start: string;
  epi_year: number;
  epi_week: number;
  predicted_cases: number;
  /** Média − 1 desvio-padrão entre as repetições do modelo; não é intervalo de confiança. */
  lower_bound: number | null;
  /** Média + 1 desvio-padrão entre as repetições do modelo; não é intervalo de confiança. */
  upper_bound: number | null;
  mean_per_neighborhood: number | null;
  actual_cases: number | null;
}

export interface RiskThresholdsOut {
  moderate_from: number;
  high_from: number;
  percentiles: number[];
  history_weeks: number;
}

export interface ForecastOut {
  scope: string;
  area_id: number | null;
  area_name: string;
  input_type: InputType;
  lag: Lag;
  max_horizon: number;
  model_version: string;
  method: "model" | "split";
  as_of: WeekOut;
  generated_at: string;
  in_sample: boolean;
  risk_level: RiskLevel;
  risk_source: RiskSource;
  risk_thresholds: RiskThresholdsOut | null;
  series: ForecastPointOut[];
}

export interface MapBubbleOut {
  neighborhood_id: number;
  name: string;
  latitude: number;
  longitude: number;
  total_cases_this_week: number;
  predicted_next_week: number | null;
  predicted_peak: number | null;
  risk_level: RiskLevel;
}

export interface AlertOut {
  neighborhood_id: number;
  name: string;
  risk_level: RiskLevel;
  message: string;
  week_start: string;
}

export interface DashboardOut {
  as_of: WeekOut;
  model_version: string;
  input_type: InputType;
  lag: Lag;
  total_cases_this_week: number;
  neighborhoods_on_alert: number;
  mean_predicted_next_weeks: number;
  in_sample: boolean;
  risk_source: RiskSource;
  city_forecast: ForecastPointOut[];
  alerts: AlertOut[];
  map: MapBubbleOut[];
}

export interface ModelMetricsOut {
  model_index: number;
  input_type: string;
  lag_label: string;
  mean_rmse: number;
  std_err_rmse: number;
  mean_r: number;
  std_err_r: number;
  risk_level: string;
}

export interface TimeSeriesPointOut {
  week_start: string;
  actual: number;
  predicted_mean: number;
  lower_bound: number;
  upper_bound: number;
}

export interface BestModelSeriesOut {
  model_index: number;
  input_type: string;
  lag_label: string;
  mean_r: number;
  mean_rmse: number;
  series: TimeSeriesPointOut[];
}

export interface ResultadosOut {
  metrics: ModelMetricsOut[];
  best_models: BestModelSeriesOut[];
  best_r: number;
  best_rmse: number;
  test_period_start: string;
  test_period_end: string;
  n_reps: number;
}

export interface DistrictOut {
  id: number;
  name: string;
  neighborhood_ids: number[];
  population: number | null;
}

export interface UserOut {
  username: string;
  role: string;
}

/** Área consultada: a cidade inteira, um distrito sanitário ou um bairro. */
export type Area = { scope: "cidade" } | { scope: "distrito"; id: number } | { scope: "bairro"; id: number };

function areaPath(a: Area): string {
  if (a.scope === "cidade") return "/cidade";
  return a.scope === "distrito" ? `/distritos/${a.id}` : `/bairros/${a.id}`;
}

// ── Sessão ──────────────────────────────────────────────────────────────────
// O token fica no sessionStorage: some ao fechar a aba e expira no backend
// (ACCESS_TOKEN_EXPIRE_MINUTES, padrão 60 min).

const TOKEN_KEY = "sipsa_token";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.sessionStorage.getItem(TOKEN_KEY);
}

export function logout(): void {
  if (typeof window !== "undefined") window.sessionStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Mensagem do backend (`detail`) ou, sem ela, o código HTTP. */
async function errorFrom(res: Response): Promise<ApiError> {
  let message = `Erro ${res.status}`;
  try {
    const body = await res.json();
    if (typeof body?.detail === "string") message = body.detail;
    else if (Array.isArray(body?.detail)) message = body.detail.map((d: { msg?: string }) => d.msg).join("; ");
  } catch {
    /* corpo sem JSON */
  }
  return new ApiError(res.status, message);
}

/** POST /auth/token (formulário OAuth2). Guarda o token em caso de sucesso. */
export async function login(username: string, password: string): Promise<void> {
  const res = await fetch(`${API_BASE}/auth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ username, password }),
  });
  if (!res.ok) {
    throw res.status === 401 ? new ApiError(401, "Usuário ou senha incorretos.") : await errorFrom(res);
  }
  const { access_token } = (await res.json()) as { access_token: string };
  window.sessionStorage.setItem(TOKEN_KEY, access_token);
}

// ── Requisições ─────────────────────────────────────────────────────────────

type Query = Record<string, string | number | undefined | null>;

async function apiFetch<T>(path: string, query: Query = {}, signal?: AbortSignal): Promise<T> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
  const qs = params.toString() ? `?${params}` : "";
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}${qs}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal,
  });
  if (res.status === 401) {
    // Token ausente, expirado ou conta desativada: volta para o login.
    logout();
    if (typeof window !== "undefined") window.location.assign("/");
  }
  if (!res.ok) throw await errorFrom(res);
  return res.json() as Promise<T>;
}

/** Semana epidemiológica no formato dos parâmetros: AAAA-SS. */
export function weekLabel(w: { epi_year: number; epi_week: number }): string {
  return `${w.epi_year}-${String(w.epi_week).padStart(2, "0")}`;
}

/** Rótulo curto para eixos: S07/19. */
export function shortWeek(w: { epi_year: number; epi_week: number }): string {
  return `S${String(w.epi_week).padStart(2, "0")}/${String(w.epi_year).slice(2)}`;
}

export interface HistoryParams {
  yearFrom?: number;
  yearTo?: number;
  /** AAAA-SS: o histórico termina nesta semana (replay). */
  asOf?: string;
}

export interface ForecastParams {
  inputType?: InputType;
  lag?: Lag;
  nWeeks?: number;
  asOf?: string;
}

const historyQuery = (p: HistoryParams): Query => ({ year_from: p.yearFrom, year_to: p.yearTo, as_of: p.asOf });

export const api = {
  me: (signal?: AbortSignal) => apiFetch<UserOut>("/auth/me", {}, signal),

  bairros: (signal?: AbortSignal) => apiFetch<NeighborhoodOut[]>("/bairros", {}, signal),

  distritos: (signal?: AbortSignal) => apiFetch<DistrictOut[]>("/distritos", {}, signal),

  cidadeCasos: (p: HistoryParams = {}, signal?: AbortSignal) =>
    apiFetch<AreaCasesOut>("/cidade/casos", historyQuery(p), signal),

  casos: (a: Area, p: HistoryParams = {}, signal?: AbortSignal) =>
    apiFetch<AreaCasesOut>(`${areaPath(a)}/casos`, historyQuery(p), signal),

  ovitrampas: (a: Area, p: HistoryParams = {}, signal?: AbortSignal) =>
    apiFetch<AreaOvitrapOut>(`${areaPath(a)}/ovitrampas`, historyQuery(p), signal),

  previsao: (a: Area, p: ForecastParams = {}, signal?: AbortSignal) =>
    apiFetch<ForecastOut>(
      `${areaPath(a)}/previsao`,
      { input_type: p.inputType, lag: p.lag, n_weeks: p.nWeeks, as_of: p.asOf },
      signal
    ),

  dashboard: (p: Omit<ForecastParams, "nWeeks"> = {}, signal?: AbortSignal) =>
    apiFetch<DashboardOut>("/dashboard", { input_type: p.inputType, lag: p.lag, as_of: p.asOf }, signal),

  resultados: (signal?: AbortSignal) => apiFetch<ResultadosOut>("/resultados", {}, signal),
};

// ── Rótulos ─────────────────────────────────────────────────────────────────

export const RISK_LABEL: Record<RiskLevel, string> = { high: "Alto", moderate: "Moderado", low: "Baixo" };
export const RISK_COLOR: Record<RiskLevel, string> = { high: "#EF4444", moderate: "#F59E0B", low: "#22C55E" };

export function riskLabel(level: string | undefined): string {
  return RISK_LABEL[level as RiskLevel] ?? "—";
}

export function riskColor(level: string | undefined): string {
  return RISK_COLOR[level as RiskLevel] ?? "#94A3B8";
}

export const INPUT_LABEL: Record<InputType, string> = { edi: "Ovitrampas (IDE)", dengue: "Casos de dengue" };
