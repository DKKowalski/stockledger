import { useInventoryStore } from '../../app/inventory-store';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { SelectControl } from '../../components/ui/select-control';

export type SaleSearch = { search?: string; from?: string; to?: string; itemId?: string; locationId?: string; offset?: string; limit?: string };

export function SaleSearchFields({ value, onChange, count }: { value: SaleSearch; onChange: (next: SaleSearch) => void; count: number }) {
  const { snapshot } = useInventoryStore();
  const change = (key: keyof SaleSearch, next: string) => onChange({ ...value, [key]: next, offset: '0' });
  const offset = Number(value.offset ?? 0);
  return <div className="col-span-full grid min-w-0 gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-2">
    <Label className="col-span-full min-w-0 leading-snug">
      Find sale by reference, full ID or item name
      <Input className="h-11 transition-none" value={value.search ?? ''} onChange={(event) => change('search', event.target.value)} />
    </Label>
    <Label className="min-w-0 leading-snug">
      Sales from
      <Input className="h-11 transition-none" type="date" value={value.from ?? ''} onChange={(event) => change('from', event.target.value)} />
    </Label>
    <Label className="min-w-0 leading-snug">
      Sales to
      <Input className="h-11 transition-none" type="date" value={value.to ?? ''} onChange={(event) => change('to', event.target.value)} />
    </Label>
    <Label className="min-w-0 leading-snug">
      Sale item
      <SelectControl
        aria-label="Sale item"
        value={value.itemId ?? ''}
        onValueChange={(v) => change('itemId', v)}
        options={[{ value: '', label: 'All items' }, ...(snapshot?.items ?? []).map((item) => ({ value: item.id, label: item.name }))]}
      />
    </Label>
    <Label className="min-w-0 leading-snug">
      Sale shop
      <SelectControl
        aria-label="Sale shop"
        value={value.locationId ?? ''}
        onValueChange={(v) => change('locationId', v)}
        options={[{ value: '', label: 'All places' }, ...(snapshot?.locations ?? []).map((place) => ({ value: place.id, label: place.name }))]}
      />
    </Label>
    <div className="col-span-full flex flex-wrap gap-2">
      <Button type="button" variant="outline" className="h-11 px-4 transition-none scale-none!" disabled={!offset} onClick={() => onChange({ ...value, offset: String(Math.max(0, offset - 50)) })}>Newer sales</Button>
      <Button type="button" variant="outline" className="h-11 px-4 transition-none scale-none!" disabled={count < 50} onClick={() => onChange({ ...value, offset: String(offset + 50) })}>Older sales</Button>
    </div>
    <p className="col-span-full text-sm text-muted-foreground" role="status">{count} matching sales on this page. Search any sale date; there is no return-age limit.</p>
  </div>;
}
