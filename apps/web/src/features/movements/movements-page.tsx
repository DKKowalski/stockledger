import { SaleSearchFields, type SaleSearch } from './sale-search';
import { ProductPicker } from '../../components/ui/product-picker';
import { DatePicker } from '../../components/ui/date-picker';
import { DateRangePicker } from '../../components/ui/date-range-picker';
import { companyDay, rangeQuery, type DateRangeValue } from '../../lib/date-range';
import { HybridOperationsPanels } from './hybrid-operations-panels';
import { Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { NavLink, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { api } from '../../api';
import { useInventoryStore } from '../../app/inventory-store';
import { useCompanySettings } from '../../app/company-settings-store';
import { useAuth } from '../../auth-context';
import { PageHeader, PageState } from '../../components/inventory-ui';
import { Alert, AlertDescription } from '../../components/ui/alert';
import { Button, buttonVariants } from '../../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { InfoTooltip } from '../../components/ui/info-tooltip';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { SelectControl } from '../../components/ui/select-control';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import { AsyncActionButton } from '../../components/ui/async-action-button';
import { useAsyncActionState } from '../../components/ui/use-async-action-state';
import { safeErrorMessage } from '../../lib/user-facing-error';
import { movementMeta, parseMoneyCents } from '../../lib/presentation';
import type { Movement, MovementType, ReturnableSale, Supplier } from '../../types';

const LEDGER_PAGE = 50;
const fieldClass = 'min-w-0 content-end leading-snug';
const inputClass = 'h-11 transition-none';
const formGridClass = 'grid min-w-0 items-end gap-4 sm:grid-cols-2 lg:grid-cols-3';
const numericClass = 'text-right! tabular-nums';
const toastClass = 'transition-none! [&_*]:animate-none! [&_button]:transition-none!';

export function MovementsPage() {
  const { accessToken } = useAuth();
  const { snapshot, mutate, busy } = useInventoryStore();
  const { money, calendarDate, settings, terms } = useCompanySettings();
  const saveAction = useAsyncActionState();
  const [range, setRange] = useState<DateRangeValue>({ days: null });
  const [filter, setFilter] = useState<'all' | MovementType>('all');
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  // Items can link here with ?item= to record a purchase for that item.
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState({
    itemId: searchParams.get('item') ?? '',
    locationId: searchParams.get('place') ?? '',
    destinationLocationId: searchParams.get('destination') ?? '',
    type: (searchParams.get('type') === 'transfer' ? 'transfer' : 'purchase') as MovementType,
    quantity: '',
    movementDate: companyDay(settings?.timeZone),
    reference: '',
    note: '',
    unitCost: '',
    supplierId: '',
    relatedMovementId: '',
  });
  const items = snapshot?.items.filter((item) => item.isActive) ?? [];
  const places = snapshot?.locations ?? [];
  const selectedItem = items.find(item => item.id === form.itemId);
  const selectedPlace = places.find(place => place.id === form.locationId);
  const currentStock = snapshot?.positions.find(position => position.item.id === form.itemId && position.location.id === form.locationId)?.closing ?? 0;
  const receiptQuantity = Number(form.quantity);
  const receiptUnitCost = parseMoneyCents(form.unitCost);
  const receiptTotal = Number.isSafeInteger(receiptQuantity) && receiptQuantity > 0 && receiptUnitCost !== null ? receiptQuantity * receiptUnitCost : null;
  const receiptReady = Boolean(selectedItem && selectedPlace && receiptTotal !== null && Number.isSafeInteger(receiptTotal));
  const [ledger, setLedger] = useState<{ rows: Movement[]; total: number } | null>(null);
  const [deleting, setDeleting] = useState<Movement | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteTrigger = useRef<HTMLButtonElement | null>(null);
  const cancelDelete = useRef<HTMLButtonElement | null>(null);
  const ledgerFocus = useRef<HTMLHeadingElement | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [saleSearch, setSaleSearch] = useState<SaleSearch>({});
  const [sales, setSales] = useState<ReturnableSale[]>([]);
  const rows = ledger?.rows ?? [];
  const selectedSale = sales.find((sale) => sale.id === form.relatedMovementId);
  const returnableQuantity = selectedSale?.returnableQuantity;
  const generatedAt = snapshot?.generatedAt;

  useEffect(() => {
    if (!accessToken) return;
    void api.suppliers(accessToken).then(setSuppliers).catch(() => toast.error('Could not load suppliers', { className: toastClass }));
  }, [accessToken]);

  // Reload the first ledger page whenever the filter changes or a mutation refreshes the snapshot.
  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    void api.movementLedger(accessToken, { ...rangeQuery(range, settings?.timeZone), type: filter === 'all' ? undefined : filter, offset: 0, limit: LEDGER_PAGE })
      .then((page) => { if (active) setLedger({ rows: page.movements, total: page.total }); })
      .catch(() => { if (active) toast.error('Could not load the movement ledger', { className: toastClass }); });
    void api.returnableSales(accessToken, saleSearch)
      .then((next) => { if (active) setSales(next); })
      .catch(() => { if (active) setSales([]); });
    return () => { active = false; };
  }, [accessToken, filter, generatedAt, range, settings?.timeZone, saleSearch]);

  const loadMore = async () => {
    if (!accessToken || !ledger) return;
    setLoadingMore(true);
    try {
      const page = await api.movementLedger(accessToken, { ...rangeQuery(range, settings?.timeZone), type: filter === 'all' ? undefined : filter, offset: ledger.rows.length, limit: LEDGER_PAGE });
      setLedger((current) => current && { rows: [...current.rows, ...page.movements], total: page.total });
    } catch {
      toast.error('Could not load more movements', { className: toastClass });
    } finally {
      setLoadingMore(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!accessToken) return;
    await saveAction.run(() => mutate(() => api.addMovement(accessToken, {
      itemId: form.itemId,
      locationId: form.locationId,
      destinationLocationId: form.type === 'transfer' ? form.destinationLocationId : undefined,
      type: form.type,
      quantity: Number(form.quantity),
      movementDate: form.movementDate,
      reference: form.reference,
      note: form.note,
      unitCostCents: form.type === 'purchase' ? Math.round(Number(form.unitCost) * 100) : undefined,
      supplierId: form.type === 'purchase' && form.supplierId ? form.supplierId : undefined,
      relatedMovementId: form.type === 'return_in' ? form.relatedMovementId : undefined,
    }), `${movementMeta[form.type].label} was recorded.`, toastClass));
    setForm((current) => ({ ...current, quantity: '', reference: '', note: '', unitCost: '', relatedMovementId: '' }));
  };

  return <PageState>
    <PageHeader title="Stock movements" actions={<>
      <NavLink className={buttonVariants({ variant: 'outline', className: 'h-11 px-4 motion-reduce:transition-none motion-reduce:scale-none!' })} to="/stock-counts">Count stock</NavLink>
      <NavLink className={buttonVariants({ variant: 'outline', className: 'h-11 px-4 motion-reduce:transition-none motion-reduce:scale-none!' })} to="/suppliers">Suppliers</NavLink>
    </>} />
    {/* The everyday form stays first; flagged workflows load afterwards without pushing it down. */}
    <div className="grid min-w-0 gap-5 [&_.select-trigger]:transition-none! motion-reduce:[&_.select-icon]:transition-none!">
      <Card className="min-w-0 overflow-visible">
        <CardHeader><CardTitle><h2 className="text-base font-semibold">{form.type === 'purchase' ? 'Receive stock' : 'Record movement'}</h2></CardTitle></CardHeader>
        <CardContent>
          <form className={`movement-form ${formGridClass}`} onSubmit={(event) => void submit(event).catch(() => {})}>
            <Label className={fieldClass}>
              {terms.Item}
              <ProductPicker items={items} locationId={form.locationId} required value={form.itemId} disabled={form.type === 'return_in'} onValueChange={(itemId) => setForm({ ...form, itemId })} />
            </Label>
            <div className="grid min-w-0 gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">Movement type</span>
                <InfoTooltip label="About movement type">{movementMeta[form.type].hint}</InfoTooltip>
              </div>
              <SelectControl
                aria-label="Movement type"
                value={form.type}
                onValueChange={(value) => setForm({
                  ...form,
                  type: value as MovementType,
                  destinationLocationId: '',
                  relatedMovementId: '',
                  itemId: value === 'return_in' ? '' : form.itemId,
                  locationId: value === 'return_in' ? '' : form.locationId,
                })}
                options={(Object.entries(movementMeta) as [MovementType, { label: string; hint: string }][])
                  .filter(([value]) => value !== 'sale' && value !== 'adjustment_in' && value !== 'adjustment_out')
                  .map(([value, meta]) => ({ value, label: value === 'purchase' ? 'Receive stock' : meta.label }))}
              />
            </div>
            {form.type === 'return_in' && <SaleSearchFields value={saleSearch} onChange={setSaleSearch} count={sales.length} />}
            {form.type === 'return_in' && <Label className={fieldClass}>
              Original sale
              <SelectControl
                aria-label="Original sale"
                required
                value={form.relatedMovementId}
                onValueChange={(relatedMovementId) => {
                  const sale = sales.find((candidate) => candidate.id === relatedMovementId);
                  setForm({ ...form, relatedMovementId, itemId: sale?.itemId ?? '', locationId: sale?.locationId ?? '', quantity: '' });
                }}
                options={[
                  { value: '', label: 'Select sale' },
                  ...sales.map((sale) => ({ value: sale.id, label: `${sale.item?.name ?? 'Deleted item'} · ${sale.returnableQuantity} returnable · ${sale.movementDate}` })),
                ]}
              />
            </Label>}
            <Label className={fieldClass}>
              {form.type === 'transfer' ? 'From' : 'Place'}
              <SelectControl
                aria-label={form.type === 'transfer' ? 'From' : 'Place'}
                required
                value={form.locationId}
                disabled={form.type === 'return_in'}
                onValueChange={(locationId) => setForm({ ...form, locationId })}
                options={[{ value: '', label: 'Select place' }, ...places.map((place) => ({ value: place.id, label: place.name }))]}
              />
            </Label>
            {form.type === 'transfer' && <Label className={fieldClass}>
              To
              <SelectControl
                aria-label="To"
                required
                value={form.destinationLocationId}
                onValueChange={(destinationLocationId) => setForm({ ...form, destinationLocationId })}
                options={[
                  { value: '', label: 'Select place' },
                  ...places.filter((place) => place.id !== form.locationId).map((place) => ({ value: place.id, label: place.name })),
                ]}
              />
            </Label>}
            <Label className={fieldClass}>
              {form.type === 'purchase' ? `Quantity received${selectedItem ? ` (${selectedItem.unit})` : ''}` : 'Quantity'}
              <Input className={inputClass} type="number" min="1" max={returnableQuantity} required value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} />
            </Label>
            {form.type === 'purchase' && <Label className={fieldClass}>
              {selectedItem ? `Cost per ${selectedItem.unit} (${settings?.currency ?? 'GHS'})` : 'Unit cost'}
              <Input className={inputClass} type="number" min="0" step="0.01" required value={form.unitCost} onChange={(event) => setForm({ ...form, unitCost: event.target.value })} />
            </Label>}
            <Label className={fieldClass}>
              Date
              <DatePicker label="Date" required value={form.movementDate} onValueChange={(movementDate) => setForm({ ...form, movementDate })} />
            </Label>
            {form.type === 'purchase' ? <>
              <div className="sticky bottom-0 z-2 col-span-full flex min-w-0 flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
                <div className="grid min-w-0 gap-1.5 wrap-anywhere" role="status" aria-label="Receipt preview">
                  {receiptReady ? <>
                    <b className="font-mono text-base font-semibold tabular-nums">{receiptQuantity} {selectedItem!.unit} × {money(receiptUnitCost!)} = {money(receiptTotal!)}</b>
                    <p>{selectedPlace!.name}: {currentStock} → {currentStock + receiptQuantity} {selectedItem!.unit}</p>
                    <small className="text-xs text-muted-foreground">Current stock preview. The receipt is recorded on the selected date.</small>
                  </> : <p className="text-muted-foreground">Choose an item and place, then enter quantity and cost to preview this receipt.</p>}
                </div>
                <AsyncActionButton motion={false} className="h-11 px-4" disabled={busy || !items.length} idleLabel="Save receipt" pendingLabel="Saving receipt" state={saveAction.state} successLabel="Saved" />
              </div>
              <details className="col-span-full min-w-0" open={settings?.requirePurchaseSource || undefined}>
                <summary className="min-h-11 cursor-pointer py-2 font-semibold text-accent-foreground">
                  {settings?.requirePurchaseSource ? 'Delivery details — supplier or reference required' : 'Optional delivery details'}
                </summary>
                <div className={formGridClass}>
                  <Label className={fieldClass}>
                    Supplier
                    <SelectControl
                      aria-label="Supplier"
                      value={form.supplierId}
                      onValueChange={(supplierId) => setForm({ ...form, supplierId })}
                      options={[{ value: '', label: 'No supplier' }, ...suppliers.filter((supplier) => supplier.isActive).map((supplier) => ({ value: supplier.id, label: supplier.name }))]}
                    />
                  </Label>
                  <Label className={fieldClass}>
                    Reference
                    <Input className={inputClass} required={Boolean(settings?.requirePurchaseSource && !form.supplierId)} value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} />
                  </Label>
                  <Label className={fieldClass}>
                    Note
                    <Input className={inputClass} value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} />
                  </Label>
                </div>
              </details>
            </> : <>
              <Label className={fieldClass}>
                Reference
                <Input className={inputClass} value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} />
              </Label>
              <Label className={fieldClass}>
                Note
                <Input className={inputClass} required={Boolean(form.type === 'damage' && settings?.requireAdjustmentReason)} value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} />
              </Label>
              <AsyncActionButton motion={false} className="h-11 px-4" disabled={busy || !items.length} idleLabel="Save movement" pendingLabel="Saving" state={saveAction.state} successLabel="Saved" />
            </>}
          </form>
        </CardContent>
      </Card>
      <HybridOperationsPanels />
      <Card className="min-w-0">
        <CardHeader><CardTitle><h2 className="text-base font-semibold" ref={ledgerFocus} tabIndex={-1}>Movement ledger ({ledger?.total ?? 0})</h2></CardTitle></CardHeader>
        <CardContent className="grid min-w-0 gap-4">
          <div className="flex min-w-0 flex-wrap items-end gap-3">
            <DateRangePicker allowAll value={range} onChange={setRange} />
            <SelectControl
              aria-label="Filter movement type"
              className="sm:w-55!"
              value={filter}
              onValueChange={(value) => setFilter(value as typeof filter)}
              options={[{ value: 'all', label: 'All movement types' }, ...Object.entries(movementMeta).map(([value, meta]) => ({ value, label: meta.label }))]}
            />
          </div>
          {rows.length ? <Table containerProps={{ tabIndex: 0, role: 'region', 'aria-label': 'Scrollable table', className: 'rounded-lg border border-border focus-visible:outline-2 focus-visible:outline-ring' }}>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Date</TableHead>
                <TableHead>Item</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Place</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead className={numericClass}>Qty</TableHead>
                <TableHead className={numericClass}>Unit cost</TableHead>
                <TableHead className={numericClass}>Sale total</TableHead>
                <TableHead><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((movement) => <TableRow key={movement.id} className="transition-none!">
                <TableCell>{calendarDate(movement.movementDate)}</TableCell>
                <TableCell><b>{movement.item?.name ?? 'Deleted item'}</b>{movement.note && <span className="mt-1 block max-w-56 text-xs wrap-anywhere whitespace-normal text-muted-foreground">{movement.note}</span>}</TableCell>
                <TableCell>{movement.correctsMovementId ? 'Purchase correction' : movementMeta[movement.type].label}</TableCell>
                <TableCell>{movement.destination ? `${movement.location?.name ?? 'Unknown'} → ${movement.destination.name}` : movement.location?.name ?? 'Unknown'}</TableCell>
                <TableCell>{movement.reference || suppliers.find((supplier) => supplier.id === movement.supplierId)?.name || '—'}</TableCell>
                <TableCell className={`${numericClass} ${movement.sign === 1 ? 'text-success' : 'text-destructive'}`}>{movement.sign === 1 ? '+' : '−'}{movement.quantity}</TableCell>
                <TableCell className={numericClass}>{movement.unitCostCents == null ? '—' : money(movement.unitCostCents)}</TableCell>
                <TableCell className={numericClass}>{movement.saleTotalCents == null ? '—' : money(movement.saleTotalCents)}</TableCell>
                <TableCell className={`${numericClass} text-xs text-muted-foreground`}>
                  {movement.correctsMovementId || movement.correctedByMovementId ? (movement.correctsMovementId ? 'Correction' : 'Corrected')
                    : movement.saleId ? 'Reversal required'
                    : movement.stockCountId ? 'Counted'
                    : <Button
                        type="button"
                        variant="destructive"
                        size="icon"
                        className="size-11 transition-none scale-none! hover:bg-destructive hover:text-primary-foreground"
                        aria-label={`Correct movement for ${movement.item?.name ?? 'deleted item'}`}
                        disabled={busy}
                        onClick={(event) => {
                          deleteTrigger.current = event.currentTarget;
                          setDeleteError(null);
                          setDeleting(movement);
                        }}
                      ><Trash2 /></Button>}
                </TableCell>
              </TableRow>)}
            </TableBody>
          </Table> : <p className="rounded-lg border border-dashed border-border p-6 text-center text-muted-foreground">
            {ledger ? 'No movements match this filter.' : 'Loading movements'}
          </p>}
          {ledger && rows.length < ledger.total && <Button className="h-11 justify-self-center px-4 transition-none scale-none!" variant="outline" disabled={loadingMore} onClick={() => void loadMore()} type="button">
            {loadingMore ? 'Loading' : `Show more (${ledger.total - rows.length} left)`}
          </Button>}
        </CardContent>
      </Card>
    </div>
    <Dialog open={Boolean(deleting)} onOpenChange={(open) => { if (!open && !busy) setDeleting(null); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto wrap-anywhere sm:max-w-lg" showCloseButton={false} initialFocus={cancelDelete} finalFocus={() => deleteTrigger.current?.isConnected ? deleteTrigger.current : ledgerFocus.current}>
        {deleting && <>
          <DialogHeader>
            <DialogTitle>Remove this {deleting.type === 'purchase' ? 'receipt' : 'movement'}?</DialogTitle>
            <DialogDescription>{deleting.type === 'purchase'
              ? 'This adds a correction today that removes the receipt’s quantity and recorded value. The original receipt stays in history. This cannot be undone here.'
              : deleting.type === 'sale'
                ? 'This records a return today at the original sale cost for its remaining returnable units. The original sale stays in history.'
                : 'Check this record before removing it. This cannot be undone here.'}</DialogDescription>
          </DialogHeader>
          <dl className="m-0 grid gap-3 [&>div]:grid [&>div]:grid-cols-[7rem_minmax(0,1fr)] [&>div]:gap-3 [&_dd]:m-0 [&_dd]:wrap-anywhere [&_dt]:text-muted-foreground">
            <div><dt>Item</dt><dd>{deleting.item?.name ?? 'Deleted item'} · {deleting.item?.sku}</dd></div>
            <div><dt>Record</dt><dd>{movementMeta[deleting.type].label} · {calendarDate(deleting.movementDate)} · {deleting.quantity} {deleting.item?.unit ?? 'units'}</dd></div>
            <div><dt>Place</dt><dd>{deleting.location?.name ?? 'Unknown'}{deleting.destination && ` → ${deleting.destination.name}`}</dd></div>
            {deleting.reference && <div><dt>Reference</dt><dd>{deleting.reference}</dd></div>}
            {deleting.note && <div><dt>Note</dt><dd>{deleting.note}</dd></div>}
            {deleting.unitCostCents !== null && <div><dt>Recorded unit cost</dt><dd>{money(deleting.unitCostCents)}</dd></div>}
            {deleting.type === 'purchase' && deleting.unitCostCents !== null && <div><dt>Receipt amount to remove</dt><dd>{money(deleting.costTotalCents ?? deleting.unitCostCents * deleting.quantity)}</dd></div>}
            {deleting.saleTotalCents !== null && <div><dt>Recorded sale total to remove</dt><dd>{money(deleting.saleTotalCents)}</dd></div>}
          </dl>
          <Alert role="note" className="border-transparent bg-accent">
            <AlertDescription className="text-accent-foreground">
              {deleting.type === 'transfer'
                ? `Stock increases by ${deleting.quantity} at ${deleting.location?.name ?? 'the source'} and decreases by ${deleting.quantity} at ${deleting.destination?.name ?? 'the destination'}.`
                : `Stock ${['purchase', 'return_in', 'adjustment_in'].includes(deleting.type) ? 'decreases' : 'increases'} by ${deleting.quantity} at ${deleting.location?.name ?? 'this place'}.`} {deleting.type === 'purchase'
                ? 'The remaining stock value and future sale costs will use the corrected balance. Past sales and reports keep their recorded costs. Receipts needed by later movements or whose value has been consumed cannot be corrected.'
                : 'Records needed by later stock movements cannot be removed.'}
            </AlertDescription>
          </Alert>
          {deleteError && <Alert variant="destructive"><AlertDescription>{deleteError}</AlertDescription></Alert>}
          <DialogFooter>
            <DialogClose render={<Button ref={cancelDelete} variant="outline" className="h-11 px-4 motion-reduce:transition-none motion-reduce:scale-none!" />} disabled={busy}>Cancel</DialogClose>
            <Button variant="destructive" className="h-11 px-4 hover:bg-destructive hover:text-primary-foreground motion-reduce:transition-none motion-reduce:scale-none!" disabled={busy} onClick={() => {
              if (!accessToken) return;
              setDeleteError(null);
              const message = deleting.type === 'purchase'
                ? 'Purchase correction recorded. The original receipt stays in history.'
                : deleting.type === 'sale' ? 'Sale correction recorded. The original sale stays in history.' : 'The stock movement was removed.';
              void mutate(() => api.deleteMovement(accessToken, deleting.id), message, toastClass)
                .then(() => { deleteTrigger.current = null; setDeleting(null); })
                .catch(caught => setDeleteError(safeErrorMessage(caught, 'Could not remove this movement. Try again.')));
            }}>{busy ? 'Removing…' : deleting.type === 'purchase' ? 'Remove this receipt' : 'Remove this movement'}</Button>
          </DialogFooter>
        </>}
      </DialogContent>
    </Dialog>
  </PageState>;
}
