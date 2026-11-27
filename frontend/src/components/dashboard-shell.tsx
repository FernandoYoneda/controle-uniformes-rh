"use client";

import Image from "next/image";
import ProductsView from "@/components/products-view";
import StockView from "@/components/stock-view";
import EmployeesView from "@/components/employees-view";
import StoresView from "@/components/stores-view";
import UniformWorkflowView from "@/components/uniform-workflow-view";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppIcon, type IconName } from "@/components/app-icon";
import type { AuthenticatedUser } from "@/lib/auth-config";
import {
  EMPTY_FILTERS,
  isValidCalendarDate,
  parseDashboardData,
  type DashboardData,
  type DashboardFilter,
  type FilterOption,
  type RecentMovement,
} from "@/lib/dashboard-data";

type View =
  | "Dashboard"
  | "Produtos"
  | "Estoque"
  | "Colaboradores"
  | "Lojas"
  | "Entregas"
  | "Devoluções"
  | "Relatórios"
  | "Configurações";

type Theme = "dark" | "light";
type ReportId = "stock" | "purchases" | "deliveries" | "returns" | "discards";

const navigation: { label: View; icon: IconName }[] = [
  { label: "Dashboard", icon: "dashboard" },
  { label: "Produtos", icon: "shirt" },
  { label: "Estoque", icon: "layers" },
  { label: "Colaboradores", icon: "users" },
  { label: "Lojas", icon: "pin" },
  { label: "Entregas", icon: "truck" },
  { label: "Devoluções", icon: "return" },
  { label: "Relatórios", icon: "chart" },
  { label: "Configurações", icon: "settings" },
];

const reportCards: { id: ReportId; name: string; detail: string; icon: IconName; filters: string }[] = [
  { id: "stock", name: "Estoque", detail: "Saldos por produto, tamanho e valor financeiro", icon: "box", filters: "Produto" },
  { id: "purchases", name: "Compras", detail: "Compras aprovadas, rejeitadas e custos", icon: "cart", filters: "Período e produto" },
  { id: "deliveries", name: "Entregas", detail: "Entregas por período, produto e loja histórica", icon: "truck", filters: "Período, loja e produto" },
  { id: "returns", name: "Devoluções", detail: "Itens usados, devolvidos e descartados", icon: "return", filters: "Período, loja e produto" },
  { id: "discards", name: "Descartes", detail: "Descartes diretos e devoluções descartadas", icon: "trash", filters: "Período, loja e produto" },
];

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const percentFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit",
  year: "numeric", hour: "2-digit", minute: "2-digit",
});

function recentLabel(movement: RecentMovement): {
  label: string; icon: IconName; status: string; tone: "teal" | "coral";
} {
  const mapping: Record<RecentMovement["type"], { label: string; icon: IconName }> = {
    PURCHASE: { label: "Compra", icon: "cart" },
    DELIVERY: { label: "Entrega", icon: "truck" },
    RETURN: { label: "Devolução", icon: "return" },
    DISCARD: { label: "Descarte", icon: "trash" },
    ADJUSTMENT: { label: "Ajuste", icon: "layers" },
  };
  const status = movement.status === "REJECTED" ? "Rejeitada" :
    movement.status === "PENDING" ? "Pendente" :
    movement.status === "APPROVED" && movement.returnCondition === "DISCARDED" ? "Descartado" :
    movement.status === "APPROVED" ? "Aprovada" : "Outros";
  return { ...mapping[movement.type], status,
    tone: movement.status === "REJECTED" || movement.returnCondition === "DISCARDED" ? "coral" : "teal" };
}

function readableDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Data não registrada" : dateFormat.format(date);
}

function SectionHeading({ icon, title, subtitle }: { icon: IconName; title: string; subtitle: string }) {
  return (
    <div className="section-heading">
      <span className="section-icon"><AppIcon name={icon} size={20} /></span>
      <div>
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>
    </div>
  );
}

function KpiCard({
  icon, title, value, detail, variant,
}: {
  icon: IconName;
  title: string;
  value: string;
  detail: string;
  variant: "teal" | "neutral" | "coral" | "emphasis";
}) {
  return (
    <article className={`kpi-card kpi-${variant}`}>
      <span className="kpi-icon"><AppIcon name={icon} size={25} /></span>
      <div className="kpi-copy">
        <p>{title}</p>
        <strong>{value}</strong>
        <small>{detail}</small>
      </div>
    </article>
  );
}

export default function DashboardShell({
  user, initialDashboard,
}: { user: AuthenticatedUser; initialDashboard: DashboardData }) {
  const [active, setActive] = useState<View>("Dashboard");
  const [theme, setTheme] = useState<Theme>("dark");
  const [search, setSearch] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [dashboard, setDashboard] = useState(initialDashboard);
  const [filters, setFilters] = useState<DashboardFilter>({ ...EMPTY_FILTERS });
  const [appliedFilters, setAppliedFilters] = useState<DashboardFilter>({ ...EMPTY_FILTERS });
  const [filterOptions, setFilterOptions] = useState<{ stores: FilterOption[]; products: FilterOption[] }>({ stores: [], products: [] });
  const [optionsWarning, setOptionsWarning] = useState("");
  const [dashboardError, setDashboardError] = useState("");
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [recentMovements, setRecentMovements] = useState<RecentMovement[]>([]);
  const [recentLoading, setRecentLoading] = useState(true);
  const [recentError, setRecentError] = useState("");
  const [reportFilters, setReportFilters] = useState<DashboardFilter>({ ...EMPTY_FILTERS });
  const [downloadingReport, setDownloadingReport] = useState<ReportId | null>(null);
  const [reportError, setReportError] = useState("");
  const [reportSuccess, setReportSuccess] = useState("");
  const dashboardRequest = useRef(0);

  useEffect(() => {
    const stored = window.localStorage.getItem("casabella-uniformes-theme");
    const selected: Theme = stored === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = selected;
    // Read persisted preference only after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTheme(selected);
  }, []);

  useEffect(() => {
    let mounted = true;
    async function loadOptions() {
      try {
        const response = await fetch("/api/dashboard/options", { credentials: "same-origin", cache: "no-store" });
        if (response.status === 401) { window.location.replace("/login"); return; }
        if (!response.ok) throw new Error("Não foi possível consultar as lojas e produtos.");
        const result: {
          stores?: FilterOption[]; products?: FilterOption[];
          storesAvailable?: boolean; productsAvailable?: boolean;
        } = await response.json();
        if (!mounted) return;
        setFilterOptions({
          stores: Array.isArray(result.stores) ? result.stores : [],
          products: Array.isArray(result.products) ? result.products : [],
        });
        if (!result.storesAvailable || !result.productsAvailable) {
          setOptionsWarning("Alguns cadastros não puderam ser consultados. Os filtros de data continuam disponíveis.");
        }
      } catch {
        if (mounted) setOptionsWarning("Filtros de loja/produto indisponíveis no momento.");
      }
    }
    async function loadRecent() {
      try {
        const response = await fetch("/api/dashboard/recent", { credentials: "same-origin", cache: "no-store" });
        if (response.status === 401) { window.location.replace("/login"); return; }
        if (!response.ok) throw new Error("Falha no histórico");
        const result: { data?: RecentMovement[] } = await response.json();
        if (mounted) setRecentMovements(Array.isArray(result.data) ? result.data : []);
      } catch {
        if (mounted) setRecentError("Não foi possível carregar as movimentações recentes.");
      } finally {
        if (mounted) setRecentLoading(false);
      }
    }
    void loadOptions();
    void loadRecent();
    return () => { mounted = false; };
  }, []);

  async function applyFilters(nextFilters: DashboardFilter) {
    if (nextFilters.startDate && !isValidCalendarDate(nextFilters.startDate)) {
      setDashboardError("Data inicial inválida."); return;
    }
    if (nextFilters.endDate && !isValidCalendarDate(nextFilters.endDate)) {
      setDashboardError("Data final inválida."); return;
    }
    if (nextFilters.startDate && nextFilters.endDate && nextFilters.startDate > nextFilters.endDate) {
      setDashboardError("A data inicial não pode ser posterior à data final."); return;
    }
    const requestId = ++dashboardRequest.current;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(nextFilters)) {
      if (value) params.set(key, value);
    }
    setDashboardLoading(true);
    setDashboardError("");
    try {
      const response = await fetch(`/api/dashboard${params.size ? `?${params.toString()}` : ""}`, {
        credentials: "same-origin", cache: "no-store",
      });
      if (response.status === 401) { window.location.replace("/login"); return; }
      const result: { data?: unknown; error?: string } = await response.json();
      if (!response.ok) throw new Error(result.error || "Falha ao consultar o dashboard.");
      const parsed = parseDashboardData(result.data);
      if (!parsed) throw new Error("Resposta inválida da API de indicadores.");
      if (dashboardRequest.current !== requestId) return;
      setDashboard(parsed);
      setAppliedFilters({ ...nextFilters });
    } catch (error) {
      if (dashboardRequest.current === requestId) {
        setDashboardError(error instanceof Error ? error.message : "Falha ao consultar os indicadores.");
      }
    } finally {
      if (dashboardRequest.current === requestId) setDashboardLoading(false);
    }
  }

  async function downloadReport(id: ReportId, name: string) {
    if (downloadingReport !== null) return;
    setReportError("");
    setReportSuccess("");

    if ((reportFilters.startDate && !isValidCalendarDate(reportFilters.startDate)) ||
        (reportFilters.endDate && !isValidCalendarDate(reportFilters.endDate))) {
      setReportError("Data inválida. Confira o período selecionado.");
      return;
    }
    if (reportFilters.startDate && reportFilters.endDate && reportFilters.startDate > reportFilters.endDate) {
      setReportError("A data inicial não pode ser posterior à data final.");
      return;
    }

    const params = new URLSearchParams();
    if (reportFilters.productId) params.set("productId", reportFilters.productId);
    if (id !== "stock") {
      if (reportFilters.startDate) params.set("startDate", reportFilters.startDate);
      if (reportFilters.endDate) params.set("endDate", reportFilters.endDate);
      if (id !== "purchases" && reportFilters.storeId) params.set("storeId", reportFilters.storeId);
    }

    setDownloadingReport(id);
    try {
      const response = await fetch(`/api/reports/${id}${params.size ? `?${params.toString()}` : ""}`, {
        method: "GET", credentials: "same-origin", cache: "no-store",
      });
      if (response.status === 401) { window.location.replace("/login"); return; }
      if (!response.ok) {
        const result: { error?: string } = await response.json().catch(() => ({}));
        throw new Error(result.error || `Não foi possível gerar o relatório de ${name.toLocaleLowerCase("pt-BR")}.`);
      }
      if (!(response.headers.get("content-type") || "").includes("spreadsheetml.sheet")) {
        throw new Error("O servidor não retornou um arquivo Excel.");
      }
      const blob = await response.blob();
      if (!blob.size) throw new Error("O relatório retornou vazio.");
      const disposition = response.headers.get("content-disposition") || "";
      const filename = disposition.match(/filename="(relatorio-[a-z-]+-\d{4}-\d{2}-\d{2}\.xlsx)"/i)?.[1]
        || `relatorio-${id}.xlsx`;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      setReportSuccess(`Relatório de ${name.toLocaleLowerCase("pt-BR")} preparado. Verifique os downloads do navegador.`);
    } catch (error) {
      setReportError(error instanceof Error ? error.message : "Falha ao preparar o relatório Excel.");
    } finally {
      setDownloadingReport(null);
    }
  }

  function clearFilters() {
    const empty = { ...EMPTY_FILTERS };
    setFilters(empty);
    void applyFilters(empty);
  }

  function toggleTheme() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    window.localStorage.setItem("casabella-uniformes-theme", next);
    setTheme(next);
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError("");
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Nao foi possivel encerrar a sessao.");
      window.location.replace("/login");
    } catch {
      setLogoutError("Não foi possível sair. Verifique a conexão e tente novamente.");
      setLoggingOut(false);
    }
  }

  function navigate(view: View) {
    setActive(view);
    setMenuOpen(false);
    setSearch("");
  }

  const filteredMovements = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("pt-BR");
    if (!term) return recentMovements;
    return recentMovements.filter((movement) =>
      [movement.type, movement.product, movement.store, movement.status, readableDate(movement.date)]
        .join(" ")
        .toLocaleLowerCase("pt-BR")
        .includes(term),
    );
  }, [recentMovements, search]);

  const movementBars: { label: string; value: number; color: string }[] = [
    { label: "Compras", value: dashboard.movements.purchases, color: "teal" },
    { label: "Entregas", value: dashboard.movements.deliveries, color: "mint" },
    { label: "Devoluções", value: dashboard.movements.returns, color: "sand" },
    { label: "Descartes", value: dashboard.movements.discards, color: "coral" },
  ];
  const chartMax = Math.max(1, ...movementBars.map((item) => item.value));
  const chartStep = Math.ceil(chartMax / 3);
  const chartTop = chartStep * 3;
  const newPercent = dashboard.totalAvailable > 0
    ? (dashboard.totalNew / dashboard.totalAvailable) * 100 : 0;
  const usedPercent = dashboard.totalAvailable > 0
    ? (dashboard.totalUsed / dashboard.totalAvailable) * 100 : 0;
  const hasFilters = Object.values(appliedFilters).some(Boolean);

  return (
    <div className="app-layout">
      {menuOpen && <button className="mobile-backdrop" type="button" aria-label="Fechar menu" onClick={() => setMenuOpen(false)} />}

      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <button className="sidebar-brand" type="button" onClick={() => navigate("Dashboard")} aria-label="Ir para o dashboard">
          <Image src="/branding/casabella-horizontal-escuro.png" alt="Grupo CASABELLA Fragrâncias" width={216} height={64} priority />
          <span>Controle de Uniformes <b>RH</b></span>
        </button>

        <div className="sidebar-divider" />
        <span className="nav-caption">MENU PRINCIPAL</span>
        <nav className="sidebar-navigation" aria-label="Navegação principal">
          {navigation.map((item) => (
            <button
              key={item.label}
              type="button"
              className={`nav-item ${active === item.label ? "nav-active" : ""}`}
              onClick={() => navigate(item.label)}
              aria-current={active === item.label ? "page" : undefined}
            >
              <AppIcon name={item.icon} size={20} />
              <span>{item.label}</span>
              {active === item.label && <span className="nav-active-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-bottom-icon"><AppIcon name="shield" size={20} /></div>
          <div><strong>Ambiente interno</strong><span>Grupo CASABELLA</span></div>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="topbar-title">
            <button className="icon-button mobile-menu-button" type="button" onClick={() => setMenuOpen(true)} aria-label="Abrir menu">
              <AppIcon name="menu" size={23} />
            </button>
            <span className="topbar-title-mark" />
            <div><strong>Controle de Uniformes RH</strong><small>Grupo CASABELLA Fragrâncias</small></div>
          </div>
          <div className="topbar-actions">
            {active === "Dashboard" && (
              <label className="search-field">
                <AppIcon name="search" size={19} />
                <input
                  aria-label="Buscar nas movimentações recentes"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar movimentações..."
                />
              </label>
            )}
            <button className="icon-button theme-button" type="button" onClick={toggleTheme} title={`Ativar tema ${theme === "dark" ? "claro" : "escuro"}`} aria-label={`Ativar tema ${theme === "dark" ? "claro" : "escuro"}`}>
              <AppIcon name={theme === "dark" ? "sun" : "moon"} size={20} />
            </button>
            <span className="topbar-separator" />
            <div className="profile"><span className="avatar">{user.role === "ADMIN" ? "AD" : "RH"}</span><span className="profile-copy"><strong title={user.email}>{user.email}</strong><small>{user.role === "ADMIN" ? "Administrador" : "Recursos Humanos"}</small></span></div>
            <button className="logout-button" type="button" onClick={handleLogout} disabled={loggingOut} title="Encerrar sessão">{loggingOut ? "Saindo..." : "Sair"}</button>
          </div>
        </header>

        <main className="main-content">
          {logoutError && <div className="logout-error" role="alert">{logoutError}</div>}
          <div className="page-intro">
            <div>
              <div className="eyebrow"><span /> PLATAFORMA DE GESTÃO</div>
              <h1>{active}</h1>
              <p>{active === "Dashboard" ? "Visão geral do estoque, movimentações e indicadores financeiros." : active === "Relatórios" ? "Exporte planilhas Excel com os filtros compatíveis com cada relatório." : active === "Produtos" ? "Cadastro e gestão de produtos, numerações e variantes de uniformes." : active === "Estoque" ? "Saldos por numeração, compras pendentes e custo médio atualizado." : active === "Colaboradores" ? "Cadastro de funcionários, matrículas, lojas, admissões e desligamentos." : active === "Lojas" ? "Cadastro de lojas e importação de unidades por Excel." : active === "Entregas" ? "Entregas de uniformes, controle por matrícula e comprovantes PDF." : active === "Devoluções" ? "Devoluções parciais, reaproveitamento e descarte com rastreabilidade." : "Interface em construção com a identidade visual do Grupo CASABELLA."}</p>
            </div>
            <span className="preview-pill"><AppIcon name="check" size={15} /> Dados reais · API autenticada</span>
          </div>

          {active === "Dashboard" && (
            <div className="dashboard-sections">
              <section className="panel dashboard-filter-panel" aria-label="Filtros do dashboard">
                <div className="dashboard-filter-top">
                  <div className="dashboard-filter-title"><AppIcon name="filter" size={18} /><strong>Filtros de movimentações</strong></div>
                  <span>{hasFilters ? "Visualizando período/loja/produto selecionado" : "Todo o histórico de movimentações"}</span>
                </div>
                <form className="dashboard-filter-grid" onSubmit={(event) => { event.preventDefault(); void applyFilters(filters); }}>
                  <label>Data inicial
                    <input aria-label="Data inicial" type="date" value={filters.startDate} max={filters.endDate || undefined}
                      onChange={(event) => setFilters((current) => ({ ...current, startDate: event.target.value }))} />
                  </label>
                  <label>Data final
                    <input aria-label="Data final" type="date" value={filters.endDate} min={filters.startDate || undefined}
                      onChange={(event) => setFilters((current) => ({ ...current, endDate: event.target.value }))} />
                  </label>
                  <label>Loja histórica
                    <select aria-label="Filtrar por loja histórica" value={filters.storeId}
                      onChange={(event) => setFilters((current) => ({ ...current, storeId: event.target.value }))}>
                      <option value="">Todas as lojas</option>
                      {filterOptions.stores.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                    </select>
                  </label>
                  <label>Produto
                    <select aria-label="Filtrar por produto" value={filters.productId}
                      onChange={(event) => setFilters((current) => ({ ...current, productId: event.target.value }))}>
                      <option value="">Todos os produtos</option>
                      {filterOptions.products.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                    </select>
                  </label>
                  <div className="dashboard-filter-actions">
                    <button className="filter-apply" type="submit" disabled={dashboardLoading}>
                      <AppIcon name="filter" size={15} /> {dashboardLoading ? "Consultando..." : "Aplicar"}
                    </button>
                    <button className="filter-clear" type="button" disabled={dashboardLoading} onClick={clearFilters}>Limpar</button>
                  </div>
                </form>
                {optionsWarning && <p className="filter-help" role="status">{optionsWarning}</p>}
                {dashboardError && <p className="filter-error" role="alert">{dashboardError} Os valores anteriores foram mantidos.</p>}
                <p className="filter-help">Os saldos de estoque refletem a posição atual (filtrada somente por produto). Período e loja histórica filtram as movimentações financeiras. Registros antigos sem loja histórica não são atribuídos à loja atual.</p>
              </section>

              <div className="kpi-grid">
                <KpiCard icon="box" title="Estoque novo" value={number.format(dashboard.totalNew)} detail="unidades disponíveis" variant="teal" />
                <KpiCard icon="shirt" title="Estoque usado" value={number.format(dashboard.totalUsed)} detail="unidades disponíveis" variant="neutral" />
                <KpiCard icon="trash" title="Descartados" value={number.format(dashboard.totalDiscarded)} detail="unidades acumuladas no estoque" variant="coral" />
                <KpiCard icon="coins" title="Valor em estoque" value={currency.format(dashboard.totalValue)} detail={`${number.format(dashboard.totalAvailable)} unidades disponíveis`} variant="emphasis" />
              </div>

              <div className="metrics-strip" aria-label="Indicadores financeiros">
                <div><AppIcon name="cart" size={22} /><span><small>Compras aprovadas</small><strong>{currency.format(dashboard.movements.purchaseValue)}</strong></span><em>{number.format(dashboard.movements.purchases)} un.</em></div>
                <div><AppIcon name="truck" size={22} /><span><small>Entregas</small><strong>{currency.format(dashboard.movements.deliveryValue)}</strong></span><em>{number.format(dashboard.movements.deliveries)} un.</em></div>
                <div><AppIcon name="return" size={22} /><span><small>Devoluções</small><strong>{currency.format(dashboard.movements.returnValue)}</strong></span><em>{number.format(dashboard.movements.returns)} un.</em></div>
              </div>

              <div className="financial-detail-row" aria-label="Outros indicadores financeiros">
                <span><AppIcon name="return" size={16} /> Retorno ao estoque usado <strong>{currency.format(dashboard.movements.returnedToStockValue)}</strong></span>
                <span><AppIcon name="trash" size={16} /> Valor descartado <strong>{currency.format(dashboard.movements.discardValue)}</strong></span>
                <span><AppIcon name="shield" size={16} /> Movimentações sem custo <strong>{number.format(dashboard.movements.movementsWithoutCost)}</strong></span>
              </div>

              <div className="analytics-grid">
                <section className="panel movements-panel">
                  <SectionHeading icon="chart" title="Movimentações de uniformes" subtitle="Quantidades aprovadas conforme os filtros" />
                  <div className="bar-chart" role="img" aria-label={movementBars.map((item) => `${item.label}: ${item.value} unidades`).join(", ")}>
                    <div className="chart-grid-lines"><span>{number.format(chartTop)}</span><span>{number.format(chartStep * 2)}</span><span>{number.format(chartStep)}</span><span>0</span></div>
                    <div className="chart-bars">
                      {movementBars.map((item) => (
                        <div className="bar-item" key={item.label}>
                          <div className="bar-column">
                            <div className={`bar-fill bar-${item.color}`} style={{ height: `${(item.value / chartTop) * 100}%` }}>
                              <span className="bar-value">{item.value}</span>
                            </div>
                          </div>
                          <span className="bar-label">{item.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>

                <section className="panel composition-panel">
                  <SectionHeading icon="layers" title="Composição do estoque" subtitle="Distribuição do saldo atual por condição" />
                  <div className="composition-content">
                    <div className="donut" style={{ background: `conic-gradient(#098e87 0% ${newPercent}%, #e3cda8 ${newPercent}% 100%)` }}><div><strong>{number.format(dashboard.totalAvailable)}</strong><span>unidades</span><small>disponíveis</small></div></div>
                    <div className="legend">
                      <div><span><i className="legend-dot dot-teal" />Estoque novo</span><strong>{number.format(dashboard.totalNew)} un.</strong><small>{percentFormat.format(newPercent)}%</small></div>
                      <div><span><i className="legend-dot dot-sand" />Estoque usado</span><strong>{number.format(dashboard.totalUsed)} un.</strong><small>{percentFormat.format(usedPercent)}%</small></div>
                      <div><span><i className="legend-dot dot-coral" />Descartados*</span><strong>{number.format(dashboard.totalDiscarded)} un.</strong><small>fora do saldo</small></div>
                    </div>
                  </div>
                  <p className="panel-footnote">* Descartes não compõem o estoque disponível. Variantes cadastradas: {number.format(dashboard.totalVariants)}.</p>
                </section>
              </div>

              <div className="bottom-grid">
                <section className="panel table-panel">
                  <div className="panel-title-row">
                    <SectionHeading icon="clock" title="Movimentações recentes" subtitle="Últimos registros consultados na API (independentes dos filtros acima)" />
                    <button className="small-outline-button" type="button" onClick={() => navigate("Relatórios")}>Ver relatórios <AppIcon name="arrow" size={16} /></button>
                  </div>
                  <div className="table-scroller">
                    <table className="movement-table">
                      <thead><tr><th>Tipo</th><th>Produto</th><th>Quantidade</th><th>Loja</th><th>Data</th><th>Situação</th></tr></thead>
                      <tbody>
                        {filteredMovements.length ? filteredMovements.map((movement) => {
                          const label = recentLabel(movement);
                          return (
                            <tr key={movement.id}>
                              <td><span className={`type-chip chip-${movement.type === "PURCHASE" ? "teal" : "sand"}`}><AppIcon name={label.icon} size={14} />{label.label}</span></td>
                              <td className="product-cell">{movement.product}</td>
                              <td>{number.format(movement.quantity)} un.</td>
                              <td className="muted-cell">{movement.store}</td>
                              <td className="muted-cell">{readableDate(movement.date)}</td>
                              <td><span className={`status-chip status-${label.tone}`}>{label.status}</span></td>
                            </tr>
                          );
                        }) : (
                          <tr><td colSpan={6} className="empty-table">{recentLoading ? "Carregando histórico..." : recentError || "Nenhuma movimentação encontrada."}</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
                <section className="panel actions-panel">
                  <SectionHeading icon="sparkles" title="Acesso rápido" subtitle="Navegação entre os módulos" />
                  <div className="action-list">
                    <button type="button" className="action-card primary-action" onClick={() => navigate("Entregas")}><span><AppIcon name="truck" size={21} /></span><div><strong>Nova entrega</strong><small>Registrar entrega e emitir comprovante</small></div><AppIcon name="chevron" size={18} /></button>
                    <button type="button" className="action-card" onClick={() => navigate("Devoluções")}><span><AppIcon name="return" size={21} /></span><div><strong>Nova devolução</strong><small>Devolver uniformes vinculados à matrícula</small></div><AppIcon name="chevron" size={18} /></button>
                    <button type="button" className="action-card" onClick={() => navigate("Produtos")}><span><AppIcon name="shirt" size={21} /></span><div><strong>Gerenciar produtos</strong><small>Cadastro de produtos e numerações</small></div><AppIcon name="chevron" size={18} /></button>
                    <button type="button" className="action-card" onClick={() => navigate("Relatórios")}><span><AppIcon name="file" size={21} /></span><div><strong>Relatórios Excel</strong><small>Baixar cinco tipos de relatório</small></div><AppIcon name="chevron" size={18} /></button>
                  </div>
                </section>
              </div>
            </div>
          )}

          {active === "Relatórios" && (
            <div className="reports-layout">
              <section className="panel reports-intro">
                <span className="intro-graphic"><AppIcon name="file" size={26} /></span>
                <div>
                  <h2>Central de relatórios Excel</h2>
                  <p>Selecione os filtros e baixe o arquivo .xlsx. Os dados são consultados diretamente no NestJS, com acesso restrito a ADMIN e RH.</p>
                </div>
              </section>
              <section className="panel report-filter-panel" aria-label="Filtros de exportação">
                <div className="dashboard-filter-top">
                  <div className="dashboard-filter-title"><AppIcon name="filter" size={18} /><strong>Filtros para os downloads</strong></div>
                  <span>Os campos são aplicados conforme o tipo de relatório</span>
                </div>
                <div className="dashboard-filter-grid reports-filter-grid">
                  <label>Data inicial
                    <input aria-label="Data inicial do relatório" type="date" value={reportFilters.startDate} max={reportFilters.endDate || undefined}
                      onChange={(event) => setReportFilters((current) => ({ ...current, startDate: event.target.value }))} />
                  </label>
                  <label>Data final
                    <input aria-label="Data final do relatório" type="date" value={reportFilters.endDate} min={reportFilters.startDate || undefined}
                      onChange={(event) => setReportFilters((current) => ({ ...current, endDate: event.target.value }))} />
                  </label>
                  <label>Loja histórica
                    <select aria-label="Loja histórica do relatório" value={reportFilters.storeId}
                      onChange={(event) => setReportFilters((current) => ({ ...current, storeId: event.target.value }))}>
                      <option value="">Todas as lojas</option>
                      {filterOptions.stores.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                    </select>
                  </label>
                  <label>Produto
                    <select aria-label="Produto do relatório" value={reportFilters.productId}
                      onChange={(event) => setReportFilters((current) => ({ ...current, productId: event.target.value }))}>
                      <option value="">Todos os produtos</option>
                      {filterOptions.products.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                    </select>
                  </label>
                  <div className="dashboard-filter-actions">
                    <button className="filter-clear" type="button" disabled={downloadingReport !== null}
                      onClick={() => { setReportFilters({ ...EMPTY_FILTERS }); setReportError(""); setReportSuccess(""); }}>Limpar filtros</button>
                  </div>
                </div>
                {optionsWarning && <p className="filter-help" role="status">{optionsWarning}</p>}
                <p className="filter-help">Estoque: apenas produto. Compras: período e produto. Entregas, devoluções e descartes: período, loja histórica e produto. Campos não aceitos pelo relatório são ignorados no respectivo download.</p>
              </section>
              {reportError && <div className="report-feedback report-feedback-error" role="alert">{reportError}</div>}
              {reportSuccess && <div className="report-feedback report-feedback-success" role="status">{reportSuccess}</div>}
              <div className="reports-grid">
                {reportCards.map((report) => (
                  <article className="panel report-card" key={report.id}>
                    <div className="report-icon"><AppIcon name={report.icon} size={25} /></div>
                    <h3>{report.name}</h3><p>{report.detail}</p>
                    <span className="report-filter-label">Filtros: {report.filters}</span>
                    <code>Arquivo Excel (.xlsx)</code>
                    <button type="button" disabled={downloadingReport !== null}
                      onClick={() => { void downloadReport(report.id, report.name); }}
                      aria-label={`Baixar relatório de ${report.name}`}>
                      <AppIcon name="download" size={17} /> {downloadingReport === report.id ? "Gerando arquivo..." : "Baixar Excel"}
                    </button>
                  </article>
                ))}
              </div>
            </div>
          )}

          {active === "Produtos" && <ProductsView isAdmin={user.role === "ADMIN"} onChanged={() => { void applyFilters(appliedFilters); }} />}
          {active === "Estoque" && <StockView isAdmin={user.role === "ADMIN"} onChanged={() => { void applyFilters(appliedFilters); }} />}
          {active === "Colaboradores" && <EmployeesView />}
          {active === "Lojas" && <StoresView isAdmin={user.role === "ADMIN"} />}
          {active === "Entregas" && <UniformWorkflowView mode="delivery" onChanged={() => { void applyFilters(appliedFilters); }} />}
          {active === "Devoluções" && <UniformWorkflowView mode="return" onChanged={() => { void applyFilters(appliedFilters); }} />}

          {active !== "Dashboard" && active !== "Relatórios" && active !== "Produtos" && active !== "Estoque" && active !== "Colaboradores" && active !== "Lojas" && active !== "Entregas" && active !== "Devoluções" && (
            <section className="panel coming-soon">
              <span className="coming-icon"><AppIcon name={navigation.find((item) => item.label === active)?.icon ?? "package"} size={33} /></span>
              <div className="eyebrow"><span /> IDENTIDADE VISUAL IMPLEMENTADA</div>
              <h2>Módulo de {active.toLocaleLowerCase("pt-BR")}</h2>
              <p>Esta área está preparada na navegação. As operações serão conectadas aos endpoints existentes do backend em uma próxima etapa, com as permissões ADMIN e RH.</p>
              <button type="button" className="small-outline-button" onClick={() => navigate("Dashboard")}><AppIcon name="arrow" size={17} /> Voltar ao dashboard</button>
            </section>
          )}

          <footer className="page-footer"><span>Grupo CASABELLA Fragrâncias · Controle de Uniformes RH</span><span>Sessão autenticada • Indicadores reais da API NestJS • Consultas sem cache</span></footer>
        </main>
      </div>
    </div>
  );
}
