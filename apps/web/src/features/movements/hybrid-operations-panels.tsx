import { SaleSearchFields, type SaleSearch } from './sale-search';
import { ProductPicker } from '../../components/ui/product-picker';
import { DatePicker } from '../../components/ui/date-picker';
import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../../api';
import { useAuth } from '../../auth-context';
import { useCompanySettings } from '../../app/company-settings-store';
import { useInventoryStore } from '../../app/inventory-store';
import { Alert, AlertDescription } from '../../components/ui/alert';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Checkbox } from '../../components/ui/checkbox';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { SelectControl } from '../../components/ui/select-control';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import { companyDay } from '../../lib/date-range';
import { formatMoney } from '../../lib/presentation';
import { safeErrorMessage } from '../../lib/user-facing-error';
import type { Currency, ExactCostState } from '../../types';
import { OperationButtons, useDurableOperation } from './durable-operation';

const fieldClass = 'min-w-0 leading-snug';
const fieldsetClass = 'm-0 grid min-w-0 gap-4 border-0 p-0';
const inputClass = 'h-11 transition-none';

type RefundMethod = 'cash' | 'momo' | 'store_credit' | 'none';
const refundMethodLabels: Record<RefundMethod, string> = {
  cash: 'Cash',
  momo: 'MoMo',
  store_credit: 'Store credit',
  none: 'Not refunded',
};
export type ReturnSource = {
  sourceType: 'grouped' | 'legacy';
  sourceId: string;
  revision: string;
  tender?: { method: string; amountReceivedCents: number; unpaid: boolean } | null;
  currency: Currency;
  lines: Array<{ itemId: string; name: string; unit: string; remainingQuantity: number; costKnown: boolean }>;
};
export type StockState = Omit<ExactCostState, 'costReview'> & {
  receipts: Array<{
    id: string;
    quantity: number;
    locationId: string;
    reference: string | null;
    date: string;
    unitCostCents: number | null;
  }>;
};
export function HybridOperationsPanels() {
  const { user, accessToken } = useAuth();
  const [returns, setReturns] = useState(false),
    [stock, setStock] = useState(false);
  useEffect(() => {
    let active = true;
    if (accessToken && user?.role !== 'shop_attendant') {
      if (user?.role === 'administrator')
        void api
          .returnSources(accessToken)
          .then((r) => {
            if (active)
              setReturns(
                r.available ||
                  !!localStorage.getItem(`stockledger:return-request:${user.companyId}:${user.id}`),
              );
          })
          .catch(() => {});
      void api
        .stockOperationStatus(accessToken)
        .then((r) => {
          if (active)
            // Exact stock changes only matter for items already enrolled in exact costs.
            setStock(
              (r.available && r.hasEnrolledItems) ||
                !!localStorage.getItem(`stockledger:exact-cost-request:${user!.companyId}:${user!.id}`),
            );
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [accessToken, user]);
  return (
    <>
      {returns && <CustomerReturns key={`returns:${user!.id}`} />}
      {stock && <StockOperations key={`stock:${user!.id}`} />}
    </>
  );
}
function checkedMoney(value: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) throw new Error('Enter an amount with at most two decimal places.');
  const [whole, fraction = ''] = value.split('.');
  const amount = BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (amount > 2147483647n) throw new Error('This amount exceeds the supported limit.');
  return Number(amount);
}
function CustomerReturns() {
  const [saleSearch, setSaleSearch] = useState<SaleSearch>({});
  const { accessToken } = useAuth();
  const { settings } = useCompanySettings();
  const { snapshot } = useInventoryStore();
  const operation = useDurableOperation('return');
  const [sources, setSources] = useState<
      Array<{ id: string; type: 'grouped' | 'legacy'; date: string; reference: string }>
    >([]),
    [selected, setSelected] = useState(''),
    [source, setSource] = useState<ReturnSource | null>(null),
    [choices, setChoices] = useState<
      Record<string, { quantity: string; disposition: 'resellable' | 'damaged' }>
    >({}),
    [mode, setMode] = useState<'return' | 'reversal'>('return'),
    [refundMethod, setRefundMethod] = useState<RefundMethod | ''>(''),
    [reference, setReference] = useState(''),
    [reason, setReason] = useState(''),
    [date, setDate] = useState(companyDay(settings?.timeZone)),
    [confirmed, setConfirmed] = useState(false),
    [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    if (accessToken)
      void api
        .returnSources(accessToken, saleSearch)
        .then((r) => {
          if (active) setSources(r.sources);
        })
        .catch((e) => {
          if (active) setError(safeErrorMessage(e, 'Could not load original sales.'));
        });
    return () => {
      active = false;
    };
  }, [accessToken, operation.generation, saleSearch]);
  useEffect(() => {
    let active = true;
    if (accessToken && selected && !operation.key) {
      const [type, id] = selected.split(':');
      void api
        .returnSource(accessToken, type!, id!)
        .then((r) => {
          if (active) {
            setSource(r);
            setChoices({});
            setConfirmed(false);
            setReference('');
            setReason('');
          }
        })
        .catch((e) => {
          if (active) setError(safeErrorMessage(e, 'Could not load original allocations.'));
        });
    }
    return () => {
      active = false;
    };
  }, [accessToken, selected, operation.key, operation.generation]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!source || !confirmed || !refundMethod) return;
    const lines = source.lines
      .filter((l) => l.remainingQuantity > 0)
      .map((l) => ({
        itemId: l.itemId,
        quantity: mode === 'reversal' ? l.remainingQuantity : Number(choices[l.itemId]?.quantity ?? 0),
        disposition: choices[l.itemId]?.disposition ?? 'resellable',
      }))
      .filter((l) => l.quantity > 0);
    if (!lines.length) {
      setError('Choose at least one whole return quantity.');
      return;
    }
    setError(null);
    void operation.start({
      sourceType: source.sourceType,
      sourceId: source.sourceId,
      kind: mode,
      expectedRevision: source.revision,
      movementDate: date,
      reference,
      reason,
      refundMethod,
      confirmed: true,
      lines,
    });
  };
  const record = operation.record?.request,
    preview = record?.preview;
  const grouped = new Map<
    string,
    { itemId: string; quantity: number; refundCents: number; disposition: string }
  >();
  for (const allocation of preview?.allocations ?? []) {
    const key = `${allocation.itemId}:${allocation.disposition}`,
      previous = grouped.get(key);
    grouped.set(
      key,
      previous
        ? {
            ...previous,
            quantity: previous.quantity + allocation.quantity,
            refundCents: previous.refundCents + allocation.refundCents,
          }
        : allocation,
    );
  }
  const previewRows = [...grouped.values()];
  return (
    <Card className="customer-returns-panel min-w-0">
      <CardHeader>
        <CardTitle><h2 className="text-base font-semibold">Customer returns</h2></CardTitle>
        <CardDescription>Use the original sale’s prices and costs. Recording a return does not send the refund.</CardDescription>
      </CardHeader>
      <CardContent className="grid min-w-0 gap-4 wrap-anywhere">
        {(operation.error || error) && (
          <Alert variant="destructive"><AlertDescription>{operation.error || error}</AlertDescription></Alert>
        )}
        {operation.key ? (
          <>
            <p role="status">
              {record?.status === 'applied'
                ? `Return recorded. Refund noted as ${refundMethodLabels[record.input?.refundMethod as RefundMethod]?.toLowerCase() ?? 'not recorded'}; StockLedger has not processed a refund payment.`
                : record?.status === 'cancelled'
                  ? 'Request cancelled.'
                  : 'Review the original refund amount before confirming.'}
            </p>
            {record?.input && (
              <p>
                Reference: {String(record.input.reference)} · {String(record.input.movementDate)}
                <br />
                Reason: {String(record.input.reason)}
                {typeof record.input.refundMethod === 'string' && (
                  <>
                    <br />
                    Refund given: {refundMethodLabels[record.input.refundMethod as RefundMethod]}
                  </>
                )}
              </p>
            )}
            {preview && (
              <>
                <p>
                  Refund amount:{' '}
                  <strong>{formatMoney(preview.refundCents, preview.currency as Currency)}</strong>
                </p>
                <Table className="min-w-100" containerProps={{ tabIndex: 0, role: 'region', 'aria-label': 'Scrollable table', className: 'rounded-lg border border-border focus-visible:outline-2 focus-visible:outline-ring' }}>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead>Item</TableHead>
                      <TableHead>Qty</TableHead>
                      <TableHead>Stock outcome</TableHead>
                      <TableHead className="text-right!">Refund</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {previewRows.map((a, i) => (
                      <TableRow key={i} className="transition-none!">
                        <TableCell>
                          {snapshot?.items.find((item) => item.id === a.itemId)?.name ?? 'Original item'}
                        </TableCell>
                        <TableCell>{a.quantity}</TableCell>
                        <TableCell>
                          {a.disposition === 'resellable'
                            ? 'Return to stock'
                            : 'Damaged — no sellable stock'}
                        </TableCell>
                        <TableCell className="text-right! tabular-nums">{formatMoney(a.refundCents, preview.currency as Currency)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </>
            )}
            <OperationButtons operation={operation} />
          </>
        ) : (
          <>
            <SaleSearchFields value={saleSearch} onChange={setSaleSearch} count={sources.length} />
            <Label className={fieldClass}>
              Original sale
              <SelectControl
                aria-label="Return original sale"
                disabled={operation.busy}
                value={selected}
                onValueChange={(id) => {
                  setSelected(id);
                  setSource(null);
                  setRefundMethod('');
                  setError(null);
                }}
                options={[
                  { value: '', label: 'Choose original sale' },
                  ...sources.map((s) => ({
                    value: `${s.type}:${s.id}`,
                    label: `${s.reference} · ${s.date}`,
                  })),
                ]}
              />
            </Label>
            {source && (
              <form onSubmit={submit}>
                <fieldset className={fieldsetClass} disabled={operation.busy}>
                  <Label className={fieldClass}>
                    Action
                    <SelectControl
                      aria-label="Return action"
                      value={mode}
                      onValueChange={(value) => {
                        setMode(value as typeof mode);
                        setConfirmed(false);
                      }}
                      options={[
                        { value: 'return', label: 'Return selected units' },
                        { value: 'reversal', label: 'Reverse remaining sale' },
                      ]}
                    />
                  </Label>
                  {source.lines
                    .filter((l) => l.remainingQuantity > 0)
                    .map((line) => (
                      <div className="grid min-w-0 gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-2" key={line.itemId}>
                        <p className="col-span-full">
                          <strong>{line.name}</strong> · {line.remainingQuantity} {line.unit} returnable
                        </p>
                        {!line.costKnown ? (
                          <p className="col-span-full text-muted-foreground">Original cost or price is missing. This workflow cannot invent it.</p>
                        ) : (
                          <>
                            <Label className={fieldClass}>
                              Return quantity — {line.name}
                              <Input
                                className={inputClass}
                                inputMode="numeric"
                                min={0}
                                max={line.remainingQuantity}
                                type="number"
                                step={1}
                                value={
                                  mode === 'reversal'
                                    ? String(line.remainingQuantity)
                                    : (choices[line.itemId]?.quantity ?? '')
                                }
                                disabled={mode === 'reversal'}
                                onChange={(event) =>
                                  setChoices({
                                    ...choices,
                                    [line.itemId]: {
                                      quantity: event.target.value,
                                      disposition: choices[line.itemId]?.disposition ?? 'resellable',
                                    },
                                  })
                                }
                              />
                            </Label>
                            <Label className={fieldClass}>
                              Condition — {line.name}
                              <SelectControl
                                aria-label={`Return condition ${line.name}`}
                                value={choices[line.itemId]?.disposition ?? 'resellable'}
                                onValueChange={(value) =>
                                  setChoices({
                                    ...choices,
                                    [line.itemId]: {
                                      quantity: choices[line.itemId]?.quantity ?? '',
                                      disposition: value as 'resellable' | 'damaged',
                                    },
                                  })
                                }
                                options={[
                                  { value: 'resellable', label: 'Can be resold' },
                                  { value: 'damaged', label: 'Damaged — do not restock' },
                                ]}
                              />
                            </Label>
                          </>
                        )}
                      </div>
                    ))}
                  <Label className={fieldClass}>
                    Return date
                    <DatePicker label="Return date" required value={date} onValueChange={setDate} />
                  </Label>
                  <Label className={fieldClass}>
                    Return reference
                    <Input className={inputClass} required maxLength={200} value={reference} onChange={(event) => setReference(event.target.value)} />
                  </Label>
                  <Label className={fieldClass}>
                    Return reason
                    <Input className={inputClass} required maxLength={200} value={reason} onChange={(event) => setReason(event.target.value)} />
                  </Label>
                  <Label className={fieldClass}>
                    Refund given (manual note)
                    <SelectControl
                      aria-label="Refund given"
                      required
                      value={refundMethod}
                      onValueChange={(value) => setRefundMethod(value as RefundMethod | '')}
                      options={[
                        { value: '', label: 'Choose how the customer was refunded' },
                        // A sale recorded as unpaid has nothing to hand back.
                        ...(source.tender?.method === 'unpaid'
                          ? (['none'] as const)
                          : (['cash', 'momo', 'store_credit', 'none'] as const)
                        ).map((value) => ({ value, label: refundMethodLabels[value] })),
                      ]}
                    />
                  </Label>
                  {source.tender?.unpaid && (
                    <Alert variant="destructive" role="status">
                      <AlertDescription>{source.tender.amountReceivedCents > 0
                        ? 'This sale was recorded as part-paid.'
                        : 'This sale was recorded as unpaid.'}{' '}
                      Finance will still count this return as a refund — don&apos;t hand back cash the customer
                      never paid.</AlertDescription>
                    </Alert>
                  )}
                  <div className="flex min-h-11 items-center gap-3 pl-2">
                    <Checkbox id="return-checked" aria-labelledby="return-checked-label" className="size-5 transition-none" required disabled={operation.busy} checked={confirmed} onCheckedChange={setConfirmed} />
                    <Label id="return-checked-label" htmlFor="return-checked" className="cursor-pointer leading-snug">I checked the returned quantity and condition.</Label>
                  </div>
                  <Button
                    className="h-11 justify-self-start px-4 transition-none scale-none! hover:bg-accent-foreground"
                    disabled={!confirmed || !refundMethod || !reference.trim() || !reason.trim()}
                    type="submit"
                  >
                    Review return
                  </Button>
                </fieldset>
              </form>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
function StockOperations() {
  const { accessToken } = useAuth();
  const { settings } = useCompanySettings();
  const { snapshot } = useInventoryStore();
  const pending = useDurableOperation('stock');
  const [itemId, setItemId] = useState(''),
    [current, setCurrent] = useState<StockState | null>(null),
    [action, setAction] = useState('transfer'),
    [place, setPlace] = useState(''),
    [destination, setDestination] = useState(''),
    [quantity, setQuantity] = useState(''),
    [unitCost, setUnitCost] = useState(''),
    [original, setOriginal] = useState(''),
    [credit, setCredit] = useState(''),
    [free, setFree] = useState(false),
    [reference, setReference] = useState(''),
    [reason, setReason] = useState(''),
    [date, setDate] = useState(companyDay(settings?.timeZone)),
    [confirmed, setConfirmed] = useState(false),
    [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    if (accessToken && itemId && !pending.key)
      void api
        .stockOperationItem(accessToken, itemId)
        .then((c) => {
          if (active) {
            setCurrent(c);
            setPlace((c.positions.find((p) => p.quantity > 0) ?? c.positions[0])?.locationId ?? '');
            setDestination('');
            setQuantity('');
            setUnitCost('');
            setOriginal('');
            setConfirmed(false);
            setReference('');
            setReason('');
          }
        })
        .catch((e) => {
          if (active) setError(safeErrorMessage(e, 'Could not load exact stock.'));
        });
    return () => {
      active = false;
    };
  }, [accessToken, itemId, pending.key, pending.generation]);
  const atPlace = current?.positions.find((p) => p.locationId === place)?.quantity ?? 0,
    gain = action === 'count' && Number(quantity) > atPlace,
    needsReceipt = action === 'supplier_return' || action === 'receipt_reversal';
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!current || !confirmed) return;
    try {
      if (!/^\d+$/.test(quantity) || Number(quantity) > 2147483647)
        throw new Error('Enter a whole quantity.');
      const input = {
        kind: 'stock_operation',
        itemId,
        operation: action,
        expectedItemUpdatedAt: current.item.updatedAt,
        expectedUnit: current.item.unit,
        expectedCurrency: current.currency,
        expectedQuantity: current.quantity,
        expectedSequence: current.sequence,
        expectedLocationQuantity: atPlace,
        locationId: place,
        destinationLocationId: action === 'transfer' ? destination : null,
        quantity: Number(quantity),
        unitCostCents: gain ? checkedMoney(unitCost) : null,
        freeStockConfirmed: free,
        originalMovementId: needsReceipt ? original : null,
        supplierCreditCents: needsReceipt && credit ? checkedMoney(credit) : null,
        reference,
        reason,
        movementDate: date,
        confirmed: true,
      };
      setError(null);
      void pending.start(input);
    } catch (e) {
      setError(safeErrorMessage(e, 'Check the stock details.'));
    }
  };
  const request = pending.record?.request,
    input = request?.input,
    preview = input?.preparedPreview as
      { quantityAfter: number; valueAfterCents: number; valueDeltaCents: number } | undefined;
  const items = snapshot?.items.filter((i) => i.isActive && i.preciseCosting) ?? [];
  const formDisabled = pending.busy || !current?.available || !current.checkpoint;
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle><h2 className="text-base font-semibold">Exact stock changes</h2></CardTitle>
        <CardDescription>Transfers, losses and counts preserve the item’s exact carrying value.</CardDescription>
      </CardHeader>
      <CardContent className="grid min-w-0 gap-4 wrap-anywhere">
        {(pending.error || error) && (
          <Alert variant="destructive"><AlertDescription>{pending.error || error}</AlertDescription></Alert>
        )}
        {pending.key ? (
          <>
            <p role="status">
              {request?.status === 'applied'
                ? 'Stock change recorded.'
                : request?.status === 'cancelled'
                  ? 'Request cancelled.'
                  : 'Review the stock change before confirming.'}
            </p>
            {input?.kind !== 'stock_operation' && request ? (
              <p>Resolve this purchase or cost correction under Items → Exact stock costs.</p>
            ) : (
              input && (
                <>
                  <p>
                    {String(input.operation).replaceAll('_', ' ')} ·{' '}
                    {snapshot?.items.find((i) => i.id === input.itemId)?.name ?? 'Selected item'}
                  </p>
                  <p>
                    Quantity: {String(input.quantity)} · Reference: {String(input.reference)}
                  </p>
                  <p>
                    Place:{' '}
                    {snapshot?.locations.find((p) => p.id === input.locationId)?.name ?? 'Selected place'}
                    {!!input.destinationLocationId && (
                      <>
                        {' '}
                        →{' '}
                        {snapshot?.locations.find((p) => p.id === input.destinationLocationId)?.name ??
                          'Selected destination'}
                      </>
                    )}{' '}
                    · {String(input.movementDate)}
                  </p>
                  <p>Reason: {String(input.reason)}</p>
                  {preview && (
                    <p>
                      Stock after: <strong>{preview.quantityAfter}</strong> · Total value after:{' '}
                      <strong>
                        {formatMoney(preview.valueAfterCents, input.expectedCurrency as Currency)}
                      </strong>
                    </p>
                  )}
                  {input.supplierCreditCents != null && (
                    <p>
                      Supplier credit noted:{' '}
                      {formatMoney(Number(input.supplierCreditCents), input.expectedCurrency as Currency)}. No
                      credit payment is processed.
                    </p>
                  )}
                </>
              )
            )}
            <OperationButtons operation={pending} canApply={input?.kind === 'stock_operation'} />
          </>
        ) : (
          <>
            <Label className={fieldClass}>
              Item
              <ProductPicker items={items} locationId={place} label="Exact stock item" value={itemId} disabled={pending.busy} onValueChange={id => { setItemId(id); setCurrent(null); setError(null); }} />
            </Label>
            {current && (
              <form onSubmit={submit}>
                <fieldset className={fieldsetClass} disabled={formDisabled}>
                  <Label className={fieldClass}>
                    Change
                    <SelectControl
                      aria-label="Exact stock change"
                      value={action}
                      onValueChange={(next) => {
                        setAction(next);
                        setDestination('');
                        setConfirmed(false);
                        setQuantity('');
                        setUnitCost('');
                        setOriginal('');
                        setCredit('');
                        setFree(false);
                      }}
                      options={[
                        { value: 'transfer', label: 'Transfer stock' },
                        { value: 'damage', label: 'Record damaged stock' },
                        { value: 'count', label: 'Record a stock count' },
                        { value: 'supplier_return', label: 'Return to supplier' },
                        { value: 'receipt_reversal', label: 'Reverse an untouched receipt' },
                      ]}
                    />
                  </Label>
                  <Label className={fieldClass}>
                    {action === 'transfer' ? 'From' : 'Place'}
                    <SelectControl
                      aria-label="Exact stock place"
                      value={place}
                      onValueChange={(next) => {
                        setPlace(next);
                        setDestination('');
                        setConfirmed(false);
                        setOriginal('');
                      }}
                      options={current.positions.map((p) => ({
                        value: p.locationId,
                        label: `${p.name} · ${p.quantity} ${current.item.unit}`,
                      }))}
                    />
                  </Label>
                  {action === 'transfer' && (
                    <Label className={fieldClass}>
                      Destination
                      <SelectControl
                        aria-label="Exact stock destination"
                        required
                        value={destination}
                        onValueChange={setDestination}
                        options={[
                          { value: '', label: 'Choose destination' },
                          ...current.positions
                            .filter((p) => p.locationId !== place)
                            .map((p) => ({ value: p.locationId, label: p.name })),
                        ]}
                      />
                    </Label>
                  )}
                  {needsReceipt && (
                    <Label className={fieldClass}>
                      Original purchase
                      <SelectControl
                        aria-label="Exact stock purchase"
                        required
                        value={original}
                        onValueChange={setOriginal}
                        options={[
                          { value: '', label: 'Choose purchase' },
                          ...current.receipts
                            .filter((r) => action === 'supplier_return' || r.locationId === place)
                            .map((r) => ({
                              value: r.id,
                              label: `${r.reference ?? r.id.slice(0, 8)} · ${r.quantity} units · ${r.date}`,
                            })),
                        ]}
                      />
                    </Label>
                  )}
                  <Label className={fieldClass}>
                    {action === 'count' ? 'Counted quantity' : 'Change quantity'}
                    <Input className={inputClass} inputMode="numeric" required value={quantity} onChange={(event) => setQuantity(event.target.value)} />
                  </Label>
                  {gain && (
                    <Label className={fieldClass}>
                      Documented unit cost of added stock ({current.currency})
                      <Input
                        className={inputClass}
                        inputMode="decimal"
                        required
                        value={unitCost}
                        onChange={(event) => setUnitCost(event.target.value)}
                      />
                    </Label>
                  )}
                  {gain && /^0+(\.0{1,2})?$/.test(unitCost) && (
                    <div className="flex min-h-11 items-center gap-3 pl-2">
                      <Checkbox id="stock-free" aria-labelledby="stock-free-label" className="size-5 transition-none" required disabled={formDisabled} checked={free} onCheckedChange={setFree} />
                      <Label id="stock-free-label" htmlFor="stock-free" className="cursor-pointer leading-snug">The added stock was acquired free of charge.</Label>
                    </div>
                  )}
                  {needsReceipt && (
                    <Label className={fieldClass}>
                      Supplier credit amount ({current.currency}, optional)
                      <Input className={inputClass} inputMode="decimal" value={credit} onChange={(event) => setCredit(event.target.value)} />
                    </Label>
                  )}
                  <Label className={fieldClass}>
                    Change date
                    <DatePicker label="Change date" required value={date} onValueChange={setDate} />
                  </Label>
                  <Label className={fieldClass}>
                    Stock change reference
                    <Input className={inputClass} required maxLength={200} value={reference} onChange={(event) => setReference(event.target.value)} />
                  </Label>
                  <Label className={fieldClass}>
                    Stock change reason
                    <Input className={inputClass} required maxLength={200} value={reason} onChange={(event) => setReason(event.target.value)} />
                  </Label>
                  <div className="flex min-h-11 items-center gap-3 pl-2">
                    <Checkbox id="stock-checked" aria-labelledby="stock-checked-label" className="size-5 transition-none" required disabled={formDisabled} checked={confirmed} onCheckedChange={setConfirmed} />
                    <Label id="stock-checked-label" htmlFor="stock-checked" className="cursor-pointer leading-snug">I checked the quantity and supporting records.</Label>
                  </div>
                  <Button
                    className="h-11 justify-self-start px-4 transition-none scale-none! hover:bg-accent-foreground"
                    type="submit"
                    disabled={!confirmed || !reference.trim() || !reason.trim()}
                  >
                    Review stock change
                  </Button>
                </fieldset>
              </form>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
