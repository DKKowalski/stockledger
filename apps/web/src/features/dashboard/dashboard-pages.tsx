import { InventoryDateRangeFilter } from '../../components/inventory-date-range-filter';
import { ArrowLeftRight, ArrowUpRight, Check, ChevronRight, PackageX, ShoppingBag, TrendingUp, TriangleAlert, Undo2, Warehouse } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useEffect, useState, type ReactNode } from 'react';
import { useInventoryStore } from '../../app/inventory-store';
import { useCompanySettings } from '../../app/company-settings-store';
import { EmptyState, Kpi, LocationFilter, PageHeader, PageState, Panel } from '../../components/inventory-ui';
import { LedgerSyncIcon } from '../../components/ledger-sync-icon';
import { isSaleOrReturn, movementMeta, noSales } from '../../lib/presentation';
import type { CashSummary, Movement, Position, Snapshot, Profitability } from '../../types';
import { OwnerSetupChecklist } from '../onboarding/owner-setup-checklist';
import { DealsAttendantNotice, DealsWhatsNew } from '../../components/deals-tour';
import { useAuth } from '../../auth-context';
import { api } from '../../api';
import { companyDay } from '../../lib/date-range';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { DatePicker } from '../../components/ui/date-picker';

export function OperationsDashboardPage() {
  const { snapshot, refresh, loading } = useInventoryStore();
  return <PageState>{snapshot && <DashboardBody
    title="Inventory"
    accent="overview"
    actions={<><InventoryDateRangeFilter /><LocationFilter /><InventorySyncButton loading={loading} refresh={refresh} /><NavLink className="button" to="/movements">Record movement<ArrowUpRight size={16} /></NavLink></>}
    positions={snapshot.positions}
    movements={snapshot.periodMovements}
    summary={snapshot.summary}
    setup={<OwnerSetupChecklist />}
  />}</PageState>;
}

export function ShopDashboardPage() {
  const { snapshot, refresh, loading } = useInventoryStore();
  const { money, calendarDate, terms } = useCompanySettings();
  if (!snapshot) return <PageState><></></PageState>;
  const shop = snapshot.locations.find((place) => place.id === snapshot.locationId);
  const totals = snapshot.sales ?? noSales;
  const sales = snapshot.periodMovements.filter(isSaleOrReturn);
  const returnNote = totals.unitsReturned ? ` · ${totals.unitsReturned} returned` : '';
  return <PageState>
    <PageHeader title={shop?.name ?? `Your ${terms.shop}`} actions={<><InventoryDateRangeFilter /><InventorySyncButton loading={loading} refresh={refresh} /><NavLink className="button" to="/sell">Sell<ArrowUpRight size={16} /></NavLink></>} />
    <DealsAttendantNotice />
    <ShopTodayCash />
    <section className="kpi-grid">
      <Kpi icon={Warehouse} label="Stock on hand" value={snapshot.summary.closingUnits.toLocaleString()} note={`${snapshot.positions.length} stocked ${terms.item} lines`} />
      <Kpi icon={ShoppingBag} label="Units sold" value={totals.netUnits.toLocaleString()} note={`During the selected period${returnNote}`} tone="success" />
      <Kpi icon={TrendingUp} label="Recorded revenue" value={money(totals.netSalesCents)} note={totals.returnsCents ? `After ${money(totals.returnsCents)} in returns` : 'Sales with recorded prices'} amount />
      <Kpi icon={TriangleAlert} label={`Low stock ${terms.items}`} value={String(snapshot.summary.lowStockItems)} note="At or below reorder level" tone="warning" />
    </section>
    <section className="dashboard-grid">
      <Panel title="Sales in this period" className="movement-panel">
        {sales.length ? <div className="movement-list">{sales.slice(0, 6).map((sale) => { const returned = sale.type === 'return_in'; return <div className="movement-row" key={sale.id}>
          <span className={`movement-icon ${returned ? 'in' : 'out'}`}>{returned ? <Undo2 size={15} /> : <ShoppingBag size={15} />}</span>
          <div><b>{sale.item?.name ?? `Deleted ${terms.item}`}</b><small>{returned && (sale.correctsMovementId ? 'Sale correction · ' : 'Customer return · ')}{calendarDate(sale.movementDate)} · {sale.saleTotalCents == null ? 'Price not recorded' : `${returned ? '−' : ''}${money(sale.saleTotalCents)}`}</small></div>
          <strong className={returned ? 'positive' : 'negative'}>{returned ? '+' : '−'}{sale.quantity}</strong>
        </div>; })}</div> : <EmptyState text="No sales recorded yet." />}
      </Panel>
      <Panel title="Attention needed" subtitle={`${terms.Items} at or below reorder level`}><LowStock positions={snapshot.positions} /></Panel>
    </section>
    <section className="insights-grid"><StockLevels positions={snapshot.positions} /><StockHealth positions={snapshot.positions} /></section>
  </PageState>;
}

function useCashSummary(date: string, locationId?: string) {
  const { accessToken } = useAuth();
  const { settings, error: settingsError } = useCompanySettings();
  const { snapshot } = useInventoryStore();
  const generatedAt = snapshot?.generatedAt;
  const scope = `${date}:${locationId ?? ''}`;
  const [answer, setAnswer] = useState<{ scope: string; report: CashSummary | null }>();
  useEffect(() => {
    if (!accessToken || !settings) return;
    let active = true;
    void api.cashSummary(accessToken, { date, ...(locationId ? { locationId } : {}) })
      .then(report => { if (active) setAnswer({ scope, report }); })
      .catch(() => { if (active) setAnswer({ scope, report: null }); });
    return () => { active = false; };
  }, [accessToken, date, generatedAt, locationId, scope, settings]);

  const report = answer?.scope === scope ? answer.report : undefined;
  return {
    locations: report?.locations,
    status: report === null || (!settings && settingsError) ? 'Cash summary could not load.' : 'Loading cash summary…',
  };
}

function ShopTodayCash() {
  const { settings, money } = useCompanySettings();
  const today = companyDay(settings?.timeZone);
  const [selectedDate, setSelectedDate] = useState<string>();
  const date = selectedDate ?? today;
  const { locations, status } = useCashSummary(date);
  const shop = locations?.[0];
  return <section aria-labelledby="shop-cash-title" className="mb-5">
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle><h2 id="shop-cash-title">{date === today ? 'Today’s cash' : 'Daily cash'}</h2></CardTitle>
        <DatePicker label="Cash summary date" value={date} onValueChange={setSelectedDate} required />
      </CardHeader>
      <CardContent className="space-y-4">
        {shop ? <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
          <div className="col-span-full border-b border-border pb-3">
            <dt className="text-sm text-muted-foreground">Expected cash in the drawer</dt>
            <dd className="mt-1 text-3xl font-bold tabular-nums wrap-anywhere">{money(shop.expectedCashCents)}</dd>
          </div>
          <MoneyFigure label="Cash sales" value={money(shop.sales.cash)} />
          <MoneyFigure label="Cash refunds" value={money(shop.refunds.cash)} />
          <MoneyFigure label="MoMo in" value={money(shop.sales.momo)} />
          <MoneyFigure label="MoMo out" value={money(shop.refunds.momo)} />
          <MoneyFigure label="Unpaid sales" value={money(shop.sales.unpaid)} />
          <MoneyFigure label="Sales with no payment note" value={money(shop.sales.notRecorded)} />
        </dl> : <p role="status" className="text-muted-foreground">{locations ? 'No cash summary for your shop.' : status}</p>}
        <p className="text-sm text-muted-foreground">These are the payment notes recorded at the till. StockLedger does not hold money.</p>
      </CardContent>
    </Card>
  </section>;
}

function MoneyFigure({ label, value }: { label: string; value: string }) {
  return <div>
    <dt className="text-sm text-muted-foreground">{label}</dt>
    <dd className="mt-1 text-base font-semibold tabular-nums wrap-anywhere">{value}</dd>
  </div>;
}

function InventorySyncButton({ loading, refresh }: { loading: boolean; refresh: () => Promise<void> }) {
  return <button
    aria-busy={loading}
    className={`button inventory-sync-button ${loading ? 'is-loading' : ''}`}
    disabled={loading}
    onClick={() => void refresh()}
    type="button"
  >
    <LedgerSyncIcon active={loading} />
    <span className="inventory-sync-label" aria-live="polite">{loading ? 'Syncing' : 'Sync stock'}</span>
  </button>;
}

function DashboardBody({ title, accent, actions, positions, movements, summary, setup }: {
  title: string;
  accent?: string;
  actions: ReactNode;
  positions: Position[];
  movements: Movement[];
  summary: Snapshot['summary'];
  setup?: ReactNode;
}) {
  const { money, calendarDate, terms } = useCompanySettings();
  const { user } = useAuth();
  const owner = user?.role === 'administrator';
  return <>
    <PageHeader title={title} accent={accent} actions={owner ? undefined : actions} />
    {setup}
    {owner && <><OwnerTodayMoney /><div className="actions dashboard-controls">{actions}</div></>}
    {owner && positions.some(position => position.closing > 0 && position.item.isActive && (position.item.sellingPriceCents ?? 0) > 0) && <DealsWhatsNew />}
    <section className="kpi-grid">
      <Kpi icon={Warehouse} label="Closing stock" value={summary.closingUnits.toLocaleString()} note={`${money(summary.stockValueCents)} at cost`} />
      <Kpi icon={TriangleAlert} label={`Low stock ${terms.items}`} value={String(summary.lowStockItems)} note="At or below reorder level" tone="warning" />
      <Kpi icon={PackageX} label="Damaged units" value={summary.damagedUnits.toLocaleString()} note="Written off to date" tone="danger" />
      <Kpi icon={TrendingUp} label="Dead stock lines" value={String(summary.deadStockLines)} note="No sale or transfer out in the selected period" tone="success" />
    </section>
    <section className="insights-grid"><StockLevels positions={positions} /><StockHealth positions={positions} /></section>
    <section className="dashboard-grid">
      <Panel title="Movements in this period" className="movement-panel">
        {movements.length ? <div className="movement-list">{movements.slice(0, 6).map((movement) => <div className="movement-row" key={movement.id}>
          <span className={`movement-icon ${movement.sign === 1 ? 'in' : 'out'}`}><ArrowLeftRight size={15} /></span>
          <div><b>{movement.item?.name ?? `Deleted ${terms.item}`}</b><small>{movementMeta[movement.type].label} · {calendarDate(movement.movementDate)}</small></div>
          <strong className={movement.sign === 1 ? 'positive' : 'negative'}>{movement.sign === 1 ? '+' : '−'}{movement.quantity}</strong>
        </div>)}</div> : <EmptyState text="No movements recorded yet." />}
      </Panel>
      <Panel title="Attention needed" subtitle={`${terms.Items} at or below reorder level`}><LowStock positions={positions} /></Panel>
    </section>
  </>;
}

function OwnerTodayMoney() {
  const { accessToken } = useAuth();
  const { snapshot, locationId } = useInventoryStore();
  const { settings, money, calendarDate } = useCompanySettings();
  const today = companyDay(settings?.timeZone);
  const cash = useCashSummary(today, locationId ?? undefined);
  const [answer, setAnswer] = useState<{ scope: string; report: Profitability } | null>(null);
  const [failed, setFailed] = useState(false);
  const scope = `${today}:${locationId ?? ''}`;
  const generatedAt = snapshot?.generatedAt;
  useEffect(() => {
    if (!accessToken || !settings) return;
    let active = true;
    void api.profitability(accessToken, { days: 30, from: today, to: today, ...(locationId ? { locationId } : {}) })
      .then(report => { if (active) { setAnswer({ scope, report }); setFailed(false); } })
      .catch(() => { if (active) { setAnswer(null); setFailed(true); } });
    return () => { active = false; };
  }, [accessToken, settings, today, locationId, scope, generatedAt]);
  const summary = answer?.scope === scope ? answer.report.summary : null;
  const place = snapshot?.locations.find(location => location.id === locationId);
  return <section aria-labelledby="owner-money-title" className="mb-5">
    <Card>
      <CardHeader>
        <CardTitle><h2 id="owner-money-title">Today’s money</h2></CardTitle>
        <CardDescription>{calendarDate(today)} · {place?.name ?? 'All places'}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {summary ? <div className="space-y-2">
          <dl className="grid grid-cols-2 gap-4">
            <MoneyFigure label="Recorded net sales" value={money(summary.netSalesCents)} />
            <MoneyFigure label="Gross profit" value={money(summary.grossProfitCents)} />
          </dl>
          <p className="text-sm text-muted-foreground">Sales after discounts and returns. Gross profit excludes expenses and sales without a known cost. Net sales are not cash collected; see each shop’s expected cash below.{summary.costCoveragePercent < 100 && ` Cost coverage: ${summary.costCoveragePercent}%.`}</p>
        </div> : <p role="status" className="text-muted-foreground">{failed ? 'Today’s money could not load.' : 'Loading today’s money…'}</p>}
        <div className="border-t border-border pt-4">
          {cash.locations ? cash.locations.length > 0 ? <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
            {cash.locations.map(shop => <li key={shop.locationId} className="rounded-lg border border-border p-3">
              <h3 className="mb-2 font-semibold wrap-anywhere">{shop.locationName}</h3>
              <dl className="grid grid-cols-2 gap-3">
                <MoneyFigure label="Expected cash" value={money(shop.expectedCashCents)} />
                <MoneyFigure label="Expected MoMo" value={money(shop.expectedMomoCents)} />
              </dl>
            </li>)}
          </ul> : <p className="text-muted-foreground">{place ? 'Cash summaries are available for shops.' : 'No shops to show.'}</p>
            : <p role="status" className="text-muted-foreground">{cash.status}</p>}
        </div>
        <NavLink className="inline-flex items-center gap-1 font-semibold text-primary" to="/profitability">Open Profit<ChevronRight size={15} /></NavLink>
      </CardContent>
    </Card>
  </section>;
}

function StockLevels({ positions }: { positions: Position[] }) {
  const { terms } = useCompanySettings();
  const rows = [...positions].sort((a, b) => b.closing - a.closing).slice(0, 5);
  const series = rows.map((position) => ({ position, values: [
    { key: 'opening', label: 'Opening', value: position.opening },
    { key: 'in', label: 'Stock in', value: position.purchases + position.returnsIn + position.transferredIn + position.adjustmentsIn },
    { key: 'out', label: 'Stock out', value: position.transferredOut + position.returnsOut + position.damaged + position.sales + position.adjustmentsOut },
    { key: 'closing', label: 'Closing', value: position.closing },
  ] }));
  const max = Math.max(...series.flatMap(({ values }) => values.map(({ value }) => value)), 1);
  return <Panel title="Most stock held, by item and place" className="stock-chart-panel">
    {rows.length ? <><ol className="stock-ranked-list" aria-label="Stock held and movement details">{series.map(({ position, values }) => <li key={`${position.location.id}-${position.item.id}`}><details><summary><span><b>{position.item.name}</b><small>{position.location.name} · {position.item.sku}</small></span><strong>{position.closing} {position.item.unit}</strong></summary><dl>{values.map(value => <div key={value.key}><dt>{value.label}</dt><dd>{value.value} {position.item.unit}</dd></div>)}</dl></details></li>)}</ol><div className="stock-chart" aria-hidden="true"><div className="chart-toolbar"><div className="chart-legend"><span><i className="opening" />Opening</span><span><i className="in" />In</span><span><i className="out" />Out</span><span><i className="closing" />Closing</span></div></div><div className="chart-grid-lines"><i /><i /><i /><i /></div><div className="chart-bars">{series.map(({ position, values }) => <div className="chart-group" key={`${position.location.id}-${position.item.id}`}><div className="chart-group-bars">{values.map(({ key, label, value }) => <span className={`chart-bar ${key}`} key={key} title={`${label}: ${value}`} style={{ height: `${(value / max) * 100}%` }}>{key === 'closing' && value !== 0 && <b>{value}</b>}</span>)}</div><small title={`${position.item.name} · ${position.location.name}`}><span>{position.item.name}</span><span>{position.location.name}</span></small></div>)}</div></div></> : <EmptyState text={`Add ${terms.items} to see stock levels.`} />}
  </Panel>;
}

function hasStockActivity(positions: Position[]) {
  return positions.some(position => [position.closing, position.opening, position.purchases, position.returnsIn, position.transferredIn, position.transferredOut, position.returnsOut, position.damaged, position.sales, position.adjustmentsIn, position.adjustmentsOut].some(quantity => quantity !== 0));
}

function StockHealth({ positions }: { positions: Position[] }) {
  const { terms } = useCompanySettings();
  const total = positions.length;
  if (!hasStockActivity(positions)) return <Panel title="Inventory health" className="health-panel"><div className="health-empty">Stock health will appear after you add stock.</div></Panel>;
  const low = positions.filter((position) => position.isLowStock).length;
  const healthy = Math.max(total - low, 0);
  const healthPercent = total ? Math.round((healthy / total) * 100) : 0;
  const lowPercent = total ? 100 - healthPercent : 0;
  return <Panel title="Inventory health" className="health-panel"><div className="health-body"><div className="health-metric"><strong>{healthy} of {total}</strong><span>stock lines above reorder level</span><small>{healthPercent}% of tracked lines</small></div><div className="health-chart-row"><div className="health-gauge" role="img" aria-label={`${healthy} of ${total} stock lines above reorder level (${healthPercent}%)`}><svg key={`${healthPercent}-${lowPercent}`} viewBox="0 0 240 126" aria-hidden="true"><path className="gauge-track" d="M 16 116 A 104 104 0 0 1 224 116" pathLength="100" /><path className="gauge-healthy" d="M 16 116 A 104 104 0 0 1 224 116" pathLength="100" strokeDasharray={`${healthPercent} ${100 - healthPercent}`} />{lowPercent > 0 && <path className="gauge-low" d="M 16 116 A 104 104 0 0 1 224 116" pathLength="100" strokeDasharray={`${lowPercent} ${100 - lowPercent}`} strokeDashoffset={-healthPercent} />}</svg><span>Stock health</span></div><div className="health-legend"><div><span className="legend-dot healthy" /><p><b>Above reorder level</b><small>{healthy} {terms.item} lines</small></p></div><div><span className="legend-dot low" /><p><b>Low stock</b><small>{low} {terms.item} lines</small></p></div></div></div></div><NavLink className="panel-link" to="/reports">View stock report <ChevronRight size={15} /></NavLink></Panel>;
}

function LowStock({ positions }: { positions: Position[] }) {
  const { terms } = useCompanySettings();
  if (!hasStockActivity(positions)) return <EmptyState text="Add stock to see which lines need attention." />;
  const rows = positions.filter((position) => position.isLowStock).slice(0, 5);
  if (!rows.length) return <div className="all-clear"><span><Check size={17} /></span><div><b>All levels look good</b><small>No {terms.items} need reordering.</small></div></div>;
  return <div className="low-stock-list">{rows.map((position) => { const percent = Math.min((position.closing / Math.max(position.item.reorderLevel, 1)) * 100, 100); return <div className="low-stock-row" key={`${position.location.id}-${position.item.id}`}><div><b>{position.item.name}</b><small>{position.location.name} · {position.closing} of {position.item.reorderLevel} {position.item.unit}</small></div><span className="stock-progress"><i style={{ width: `${percent}%` }} /></span></div>; })}</div>;
}
