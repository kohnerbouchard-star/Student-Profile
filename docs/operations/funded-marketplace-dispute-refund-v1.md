# Funded Marketplace dispute refunds

The existing Admin refund command validates the active game owner and Marketplace moderation permission before using its game-scoped idempotency receipt. The funded refund reverses the original distribution and funding journals. In the same database transaction it returns the item through one canonical Inventory transfer between the original buyer and seller accounts. The refund's evidence and audit event identify that Inventory transaction.

The inverse transfer resolves the game item, accounts and quantity from the immutable funded sale and purchase evidence. Funded orders created before the canonical sale transfer use the original compatibility events. For a canonical sale, both events must identify the same committed transfer and its exact custody legs. The buyer must still have sufficient unreserved stock. Current Store and holding bindings must agree with that evidence.

The transfer records the existing `MARKETPLACE_REFUNDED` and `MARKETPLACE_RETURNED` compatibility outcomes and preserves the recorded holding cost bases and currency. A repeated refund returns the same receipt before checking current stock. Changes to the refund intent under the same key remain conflicts. The game-and-item lock also belongs to the funded settlement path, so overlapping funded commands serialize before taking inventory holdings.
