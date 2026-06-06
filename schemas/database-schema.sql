-- FloorSignal canonical schema
--
-- The implemented migration is maintained in:
--   database/migrations/001_initial_privacy_first.sql
--
-- Critical privacy boundary:
-- - app_public contains pseudonymous public profiles, public strategy profiles, delayed public signals, and public stats.
-- - app_private contains user-owned operational records, orders, risk events, audit logs, workflows, outbox events, and sessions.
-- - identity_vault contains encrypted identity records, private-to-public profile links, broker token refs, payout refs, and identity access audit logs.
--
-- Normal public queries must never join app_public data to identity_vault tables.
-- Application services must expose allowlisted DTOs from packages/contracts and validate public responses with privacy helpers.

\i ../database/migrations/001_initial_privacy_first.sql
