# Simple shop mode for sole proprietors (proposal)

Status: **partly superseded** (proposed 2026-10-23, reviewed 2026-12-02).

- **Done since:** owners can record sales and complete checkouts on `/sell`, so "The main gap today" below is closed and most of API change 3 is built. One difference: owners always choose the shop explicitly. A sale does not default to the company's default place; that default would be a separate change if the simple layout is built.
- **Still open:** the simple menu layout (Overview, Sell, Items, Profit, plus More), the `operating_mode` setting, the onboarding question and the "switch layout" prompt.
- **Recommendation:** keep this for later. Build the simple layout only if customers still ask for a smaller menu.

## Why

A customer asked for only Overview, Items and Profit. Movements, Reports, Places and Team still matter,
and a sole proprietor may later grow a team. A sole proprietor also does their own selling.

## The main gap today

The owner (administrator) cannot record a sale anywhere. The API allows only shop attendants:

- `apps/api/src/modules/inventory/inventory.service.ts` (around line 475): "Only a shop attendant can record a sale".
- `apps/api/src/modules/inventory/sale-completion.service.ts` (around line 45): "Only a shop attendant can complete a sale".

Sales always use the attendant's own shop (`user.locationId`), and the owner has no shop assigned.
Today a sole proprietor would need a second account just to sell.

## The idea

Simple shop is a **layout choice, not a different app**. Everything is still recorded the same way
(movements, places, reports, audit trail). Only the owner's menu and where actions live change.
Switching back to the full layout loses nothing.

| | Simple shop | Full (today) |
|---|---|---|
| Menu | Overview, **Sell**, Items, Profit, plus **More** | Overview, Items, Movements, Reports, Profit, Places, Team |
| Restocking | **Add stock** on the item (the duplicate-item "Add stock to X" link opens it) | Movements page |
| Damage / write-off | **Record damage** on the item | Movements page |
| Movements, Reports, Places, Team | Under **More**, still reachable | Main menu |

Sell is added beyond the customer's list: without it the Profit page has no data.

## Changes

1. **Database:** migration adding the company setting `operating_mode` (`simple` | `full`). Existing businesses default to `full`.
2. **Onboarding:** new question "Who will use StockLedger?", with the answers **Just me** (simple) or **Me and my team** (full).
3. **API:**
   - Administrators may record sales and complete checkouts.
   - The sale names its shop. It defaults to the company's default place and is validated as a shop.
   - Attendants keep the own-shop rule.
   - The owner is recorded as the seller.
4. **Web:**
   - The menu is chosen by role plus mode in `apps/web/src/app/role-workspace.tsx`.
   - The app shell gets a **More** menu.
   - The item panel gets Add stock and Record damage, reusing the movement logic.
   - Business settings get the switch.
5. **Unchanged:** roles, permissions, row-level security, the manager and attendant workspaces, and existing data.

## Growth

- Inviting the first team member or adding a second place prompts "Your business is growing. Switch to the team layout?"
- Switching is instant and also available in Business settings.
- Invited attendants get the normal attendant workspace whatever layout the owner uses.

## Open decisions

1. Should owners also sell in the full layout? (Recommended: yes. It is the same API change.)
2. Naming: "Simple shop" / "Team", or "Just me" / "With a team"?
3. Scope: build it all at once, or ship "owners can sell" first, then the simple layout?
