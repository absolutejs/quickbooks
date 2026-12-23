# Changelog

## 0.3.0

Add `@absolutejs/quickbooks/health`: a `quickbooks_api` check for `@absolutejs/health`, recorded per client operation with no wiring. A refused token or permission fails at once; the caller's own input mistakes and aborts are not counted. `TRANSPORT_FAILED` errors now carry the underlying failure as `cause`, so a timeout is told apart from an unreachable host. Codes and outcomes are unchanged.

## 0.2.0

Add read-only `getBillState` with exact balance, expense-line details, and linked transaction references. Missing or invalid balances fail closed instead of appearing paid.

## 0.1.0

Initial company/catalog/reference reads and USD expense bill create/read adapter, with bounded transport, explicit sandbox selection, stable request IDs, and uncertain-write classification.
