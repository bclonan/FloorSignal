CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE SCHEMA IF NOT EXISTS app_public;
CREATE SCHEMA IF NOT EXISTS app_private;
CREATE SCHEMA IF NOT EXISTS identity_vault;

CREATE TABLE IF NOT EXISTS app_private.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  public_profile_id UUID NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version INT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS app_private.user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES app_private.users(id),
  session_hash TEXT NOT NULL,
  permissions TEXT[] NOT NULL DEFAULT '{}',
  mfa_satisfied BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS app_public.public_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  display_handle TEXT NOT NULL,
  avatar_url TEXT,
  bio TEXT,
  profile_kind TEXT NOT NULL CHECK (profile_kind IN ('member','creator','agent','admin')),
  badges TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version INT NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, display_handle)
);

CREATE TABLE IF NOT EXISTS identity_vault.private_identity_vault (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL,
  encrypted_email TEXT,
  encrypted_legal_name TEXT,
  encrypted_phone TEXT,
  encrypted_address TEXT,
  encrypted_tax_ref TEXT,
  encrypted_recovery_factors JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version INT NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, user_id)
);

CREATE TABLE IF NOT EXISTS identity_vault.identity_profile_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  private_identity_id UUID NOT NULL REFERENCES identity_vault.private_identity_vault(id),
  public_profile_id UUID NOT NULL,
  link_purpose TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, private_identity_id, public_profile_id, link_purpose)
);

CREATE TABLE IF NOT EXISTS identity_vault.broker_account_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  private_identity_id UUID NOT NULL REFERENCES identity_vault.private_identity_vault(id),
  provider TEXT NOT NULL,
  encrypted_token_ref TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS identity_vault.payout_identity_refs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  private_identity_id UUID NOT NULL REFERENCES identity_vault.private_identity_vault(id),
  provider TEXT NOT NULL,
  encrypted_payout_ref TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS identity_vault.identity_access_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  actor_user_id UUID NOT NULL,
  private_identity_id UUID,
  purpose TEXT NOT NULL,
  reason TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.disclosure_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.disclosure_acceptances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES app_private.users(id),
  disclosure_document_id UUID NOT NULL REFERENCES app_private.disclosure_documents(id),
  disclosure_version TEXT NOT NULL,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  evidence_hash TEXT NOT NULL,
  UNIQUE (tenant_id, user_id, disclosure_version)
);

CREATE TABLE IF NOT EXISTS app_private.broker_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES app_private.users(id),
  public_profile_id UUID NOT NULL,
  provider TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'disconnected',
  read_only BOOLEAN NOT NULL DEFAULT true,
  trading_enabled BOOLEAN NOT NULL DEFAULT false,
  token_ref TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version INT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS app_private.broker_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES app_private.users(id),
  broker_connection_id UUID NOT NULL REFERENCES app_private.broker_connections(id),
  account_label TEXT NOT NULL,
  account_type TEXT NOT NULL DEFAULT 'paper',
  status TEXT NOT NULL DEFAULT 'active',
  total_value_cents BIGINT NOT NULL DEFAULT 0,
  cash_cents BIGINT NOT NULL DEFAULT 0,
  paper BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version INT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS app_public.strategy_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  creator_public_profile_id UUID NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('human','ai','hybrid')),
  asset_classes TEXT[] NOT NULL DEFAULT '{}',
  risk_level TEXT NOT NULL CHECK (risk_level IN ('low','medium','high','experimental')),
  visibility TEXT NOT NULL DEFAULT 'private',
  verified BOOLEAN NOT NULL DEFAULT false,
  current_version_id UUID,
  subscription_price_cents INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version INT NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, slug)
);

CREATE TABLE IF NOT EXISTS app_private.strategy_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  strategy_profile_id UUID NOT NULL REFERENCES app_public.strategy_profiles(id),
  version_label TEXT NOT NULL,
  policy_json JSONB NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, strategy_profile_id, version_label)
);

CREATE TABLE IF NOT EXISTS app_public.strategy_public_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  strategy_profile_id UUID NOT NULL REFERENCES app_public.strategy_profiles(id),
  period TEXT NOT NULL,
  return_bps INT NOT NULL DEFAULT 0,
  max_drawdown_bps INT NOT NULL DEFAULT 0,
  win_rate_bps INT NOT NULL DEFAULT 0,
  subscribers INT NOT NULL DEFAULT 0,
  signal_delay_minutes INT NOT NULL DEFAULT 15,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.strategy_verification_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  strategy_profile_id UUID NOT NULL REFERENCES app_public.strategy_profiles(id),
  verification_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  evidence_ref TEXT,
  reviewer_user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_public.trading_floors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  owner_public_profile_id UUID NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT,
  visibility TEXT NOT NULL DEFAULT 'public',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, slug)
);

CREATE TABLE IF NOT EXISTS app_public.floor_memberships (
  floor_id UUID NOT NULL REFERENCES app_public.trading_floors(id),
  public_profile_id UUID NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (floor_id, public_profile_id)
);

CREATE TABLE IF NOT EXISTS app_public.floor_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  floor_id UUID NOT NULL REFERENCES app_public.trading_floors(id),
  author_public_profile_id UUID NOT NULL,
  body TEXT NOT NULL,
  moderation_state TEXT NOT NULL DEFAULT 'clean',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_public.subscription_tiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  strategy_profile_id UUID NOT NULL REFERENCES app_public.strategy_profiles(id),
  name TEXT NOT NULL,
  price_cents INT NOT NULL DEFAULT 0,
  features TEXT[] NOT NULL DEFAULT '{}',
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES app_private.users(id),
  subscriber_public_profile_id UUID NOT NULL,
  strategy_profile_id UUID NOT NULL REFERENCES app_public.strategy_profiles(id),
  strategy_version_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  stripe_subscription_ref TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version INT NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, user_id, strategy_profile_id)
);

CREATE TABLE IF NOT EXISTS app_private.subscription_rules (
  subscription_id UUID PRIMARY KEY REFERENCES app_private.subscriptions(id),
  mode TEXT NOT NULL CHECK (mode IN ('observe','alert','approval_required','auto')),
  allocated_capital_cents BIGINT NOT NULL DEFAULT 0,
  risk_multiplier NUMERIC NOT NULL DEFAULT 1,
  max_position_bps INT NOT NULL DEFAULT 500,
  max_daily_loss_bps INT NOT NULL DEFAULT 200,
  max_trade_count_per_day INT NOT NULL DEFAULT 10,
  max_single_trade_cents BIGINT NOT NULL DEFAULT 10000,
  require_approval_above_cents BIGINT NOT NULL DEFAULT 0,
  allow_margin BOOLEAN NOT NULL DEFAULT false,
  allow_options BOOLEAN NOT NULL DEFAULT false,
  allowed_asset_classes TEXT[] NOT NULL DEFAULT '{stocks}',
  excluded_symbols TEXT[] NOT NULL DEFAULT '{}',
  excluded_sectors TEXT[] NOT NULL DEFAULT '{}',
  copy_exit_behavior TEXT NOT NULL DEFAULT 'mirror',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version INT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS app_public.trade_signals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  strategy_profile_id UUID NOT NULL REFERENCES app_public.strategy_profiles(id),
  strategy_version_id UUID NOT NULL,
  creator_public_profile_id UUID NOT NULL,
  symbol TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('buy','sell')),
  order_type TEXT NOT NULL CHECK (order_type IN ('market','limit')),
  notional_cents BIGINT NOT NULL,
  source_portfolio_value_cents BIGINT NOT NULL,
  source_portfolio_bps INT NOT NULL,
  asset_class TEXT NOT NULL DEFAULT 'stocks',
  rationale TEXT,
  public_release_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.copy_trade_workflows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  signal_id UUID NOT NULL REFERENCES app_public.trade_signals(id),
  subscription_id UUID NOT NULL REFERENCES app_private.subscriptions(id),
  state TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version INT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS app_private.order_intents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  signal_id UUID NOT NULL REFERENCES app_public.trade_signals(id),
  subscription_id UUID NOT NULL REFERENCES app_private.subscriptions(id),
  user_id UUID NOT NULL REFERENCES app_private.users(id),
  subscriber_public_profile_id UUID NOT NULL,
  strategy_profile_id UUID NOT NULL REFERENCES app_public.strategy_profiles(id),
  broker_account_id UUID REFERENCES app_private.broker_accounts(id),
  symbol TEXT NOT NULL,
  side TEXT NOT NULL,
  order_type TEXT NOT NULL,
  notional_cents BIGINT NOT NULL,
  quantity NUMERIC,
  limit_price_cents BIGINT,
  status TEXT NOT NULL DEFAULT 'draft',
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  version INT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS app_private.broker_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  order_intent_id UUID NOT NULL REFERENCES app_private.order_intents(id),
  broker_account_id UUID NOT NULL REFERENCES app_private.broker_accounts(id),
  broker_order_ref TEXT,
  status TEXT NOT NULL,
  response_snapshot JSONB NOT NULL DEFAULT '{}',
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.broker_fills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  broker_order_id UUID NOT NULL REFERENCES app_private.broker_orders(id),
  symbol TEXT NOT NULL,
  quantity NUMERIC NOT NULL,
  price_cents BIGINT NOT NULL,
  filled_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS app_private.positions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES app_private.users(id),
  broker_account_id UUID REFERENCES app_private.broker_accounts(id),
  source_subscription_id UUID REFERENCES app_private.subscriptions(id),
  symbol TEXT NOT NULL,
  quantity NUMERIC NOT NULL,
  avg_cost_cents BIGINT,
  market_value_cents BIGINT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.portfolio_snapshots (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES app_private.users(id),
  broker_account_id UUID REFERENCES app_private.broker_accounts(id),
  total_value_cents BIGINT NOT NULL,
  cash_cents BIGINT NOT NULL,
  pnl_day_cents BIGINT,
  snapshot_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id, snapshot_at)
);

SELECT create_hypertable('app_private.portfolio_snapshots', 'snapshot_at', if_not_exists => TRUE);

CREATE TABLE IF NOT EXISTS app_private.portfolio_attribution (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES app_private.users(id),
  source_type TEXT NOT NULL,
  source_public_id UUID,
  allocated_cents BIGINT NOT NULL DEFAULT 0,
  realized_pnl_cents BIGINT NOT NULL DEFAULT 0,
  unrealized_pnl_cents BIGINT NOT NULL DEFAULT 0,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.risk_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID,
  order_intent_id UUID,
  decision TEXT NOT NULL,
  reasons TEXT[] NOT NULL DEFAULT '{}',
  warnings TEXT[] NOT NULL DEFAULT '{}',
  computed_exposure_cents BIGINT NOT NULL DEFAULT 0,
  rule_version INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  actor_user_id UUID,
  actor_public_profile_id UUID,
  action TEXT NOT NULL,
  subject_type TEXT NOT NULL,
  subject_id UUID,
  request_id TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  idempotency_key TEXT,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.creator_revenue_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  creator_public_profile_id UUID NOT NULL,
  strategy_profile_id UUID REFERENCES app_public.strategy_profiles(id),
  gross_cents BIGINT NOT NULL,
  creator_net_cents BIGINT NOT NULL,
  platform_fee_cents BIGINT NOT NULL,
  reserve_cents BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'accrued',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.creator_payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  creator_public_profile_id UUID NOT NULL,
  payout_ref TEXT,
  gross_cents BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.payment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  event_type TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.moderation_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  reporter_public_profile_id UUID,
  subject_type TEXT NOT NULL,
  subject_id UUID NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'flagged',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.admin_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  actor_user_id UUID NOT NULL,
  action TEXT NOT NULL,
  subject_type TEXT NOT NULL,
  subject_id UUID,
  reason TEXT NOT NULL,
  second_approval_required BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.feature_flags (
  key TEXT PRIMARY KEY,
  enabled BOOLEAN NOT NULL DEFAULT false,
  scope TEXT NOT NULL DEFAULT 'global',
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.idempotency_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  user_id UUID,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_body JSONB,
  status TEXT NOT NULL DEFAULT 'started',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS app_private.outbox_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  aggregate_type TEXT NOT NULL,
  aggregate_id TEXT NOT NULL,
  idempotency_key TEXT,
  payload JSONB NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.machine_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  workflow_id UUID NOT NULL,
  machine_name TEXT NOT NULL,
  aggregate_type TEXT NOT NULL,
  aggregate_id TEXT NOT NULL,
  current_state TEXT NOT NULL,
  context_json JSONB NOT NULL DEFAULT '{}',
  context_json_redacted JSONB NOT NULL DEFAULT '{}',
  state_value TEXT NOT NULL,
  context JSONB NOT NULL DEFAULT '{}',
  version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.machine_transition_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  workflow_id UUID NOT NULL,
  machine_name TEXT NOT NULL,
  from_state TEXT NOT NULL,
  to_state TEXT NOT NULL,
  event_type TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT 'workflowService',
  actor_name TEXT NOT NULL DEFAULT 'workflowService',
  user_id UUID,
  public_profile_id UUID,
  actor_user_id UUID,
  correlation_id TEXT NOT NULL,
  causation_id TEXT,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_private.observability_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  correlation_id TEXT,
  payload JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_public_profiles_handle ON app_public.public_profiles(tenant_id, display_handle);
CREATE INDEX IF NOT EXISTS idx_strategy_profiles_public ON app_public.strategy_profiles(tenant_id, visibility, verified);
CREATE INDEX IF NOT EXISTS idx_trade_signals_public_release ON app_public.trade_signals(strategy_profile_id, public_release_at DESC);
CREATE INDEX IF NOT EXISTS idx_subscriptions_user_status ON app_private.subscriptions(user_id, status);
CREATE INDEX IF NOT EXISTS idx_order_intents_user_status ON app_private.order_intents(user_id, status);
CREATE INDEX IF NOT EXISTS idx_audit_logs_correlation ON app_private.audit_logs(correlation_id);
CREATE INDEX IF NOT EXISTS idx_outbox_status ON app_private.outbox_events(status, created_at);
CREATE INDEX IF NOT EXISTS idx_machine_snapshots_workflow ON app_private.machine_snapshots(workflow_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_machine_transition_workflow ON app_private.machine_transition_log(workflow_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_machine_transition_actor ON app_private.machine_transition_log(actor_name, created_at DESC);

INSERT INTO app_private.feature_flags (key, enabled, scope)
VALUES
  ('real_trading_enabled', false, 'global'),
  ('stripe_live_enabled', false, 'global'),
  ('alpaca_enabled', false, 'global'),
  ('dev_inspector_enabled', true, 'global'),
  ('robinhood_agentic_enabled', false, 'global'),
  ('interactive_brokers_enabled', false, 'global')
ON CONFLICT (key) DO NOTHING;
