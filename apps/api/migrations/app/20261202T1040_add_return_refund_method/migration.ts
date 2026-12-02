#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/c4fbc1e8ae687b0617957d10d53f7becb388b82717d37defd372239deb414597/contract';
import startContract from '../../snapshots/c4fbc1e8ae687b0617957d10d53f7becb388b82717d37defd372239deb414597/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/ca86f1ce05821a04955d8125a604830944354d5e39249b4d2f604c6f613896bb/contract';
import endContract from '../../snapshots/ca86f1ce05821a04955d8125a604830944354d5e39249b4d2f604c6f613896bb/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'sale_returns',
        column: col('refund_method', 'character varying(12)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 12 } },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'sale_returns',
        constraint: 'sale_return_refund_method_valid_96d8125b',
        expression:
          "refund_method IS NULL OR refund_method IN ('cash','momo','store_credit','none')",
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
