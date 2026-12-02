# StockLedger

Stock and sales records for small shops and their warehouses: what is held where, what was sold, and what the business made.

## Sales and money

**Sale**:
Goods leaving a shop to a customer at a recorded price, either one item at a time on the Sell page or as a checkout with several lines.
_Avoid_: Order, transaction

**Customer return**:
Goods a customer brings back from an earlier sale, taken back at that sale's recorded price on the day the return is recorded.
_Avoid_: Refund (that is the money side), reversal

**Sale correction**:
Undoing a sale that was recorded by mistake: its goods go back into stock and its price comes off sales on the day the correction is recorded. It is not a customer return and has no refund.
_Avoid_: Deleting a sale, reversal, void

**Net sales**:
Sales minus sale corrections and customer returns, at their recorded prices, for a set of places and days. Every sales figure in the app (Profit, Finance, a shop's totals, the cash summary) is net sales.
_Avoid_: Revenue, takings, turnover

**Payment note**:
A manual record of how a sale was paid: cash, MoMo, unpaid, or not recorded. No money moves through the app.
_Avoid_: Payment, tender (in UI copy)

**Refund note**:
A manual record of how a customer return was refunded: cash, MoMo, store credit, not refunded, or not recorded.
_Avoid_: Refund payment

**Daily cash summary**:
One shop's net sales for one business day, split by payment and refund note, giving the expected cash and expected MoMo.
_Avoid_: Till report, cash-up
