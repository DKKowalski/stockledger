#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/ca86f1ce05821a04955d8125a604830944354d5e39249b4d2f604c6f613896bb/contract';
import startContract from '../../snapshots/ca86f1ce05821a04955d8125a604830944354d5e39249b4d2f604c6f613896bb/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/e5e128d6de21467c4fe83fac34d9bd374beea5134dd4b3ecd6b65983a34c4d7b/contract';
import endContract from '../../snapshots/e5e128d6de21467c4fe83fac34d9bd374beea5134dd4b3ecd6b65983a34c4d7b/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'stock_movements',
        constraint: 'stock_movement_correction_valid_9a8aae7f',
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'stock_movements',
        constraint: 'stock_movement_correction_valid_9f5f6f2f',
        expression:
          "corrects_movement_id IS NULL OR (corrects_movement_id <> id AND ((type = 'return_out' AND unit_price_cents IS NULL AND unit_cost_cents IS NOT NULL) OR (type = 'return_in' AND related_movement_id = corrects_movement_id)))",
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
