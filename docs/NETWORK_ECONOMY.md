# Network economy bridge

This development bridge uses the existing signed Discord Worker and finalized D1 fight records. It starts disabled. A verified account-link service must populate the new `network_economy_subjects` table after authenticated Network ownership proof. The corresponding account must also be bound to Guest Łist's OAuth client at the Network gateway. An old chat ID is not a Network account.

The scheduled relay requires `NETWORK_ECONOMY_ENABLED=true`, an approved ISO timestamp in `NETWORK_ECONOMY_CUTOVER_AT`, the trusted HTTPS gateway URL, and an experience-specific server credential. It sends `match_completed` for mapped participants in completed zero-wager fights with persisted combat rounds. Each event preserves the fight ID, winner outcome, mode, and persisted finish time. The D1 outbox stores retry state, and the Network supplies independent event deduplication. Unlinked accounts do not participate until onboarding is verified.

The server helper `readNetworkEntitlements` accepts a Discord identity obtained from a verified interaction and retrieves the corresponding Network snapshot. Only known compatible assets with supported versions can be applied. The helper exposes no new browser or Discord route in this branch.

A later cutover must reconcile the existing D1 wallet, purchases, ownership, and any outstanding wager settlement before retiring local spending. This branch changes no wallet values, game mechanics, or payout rules.
