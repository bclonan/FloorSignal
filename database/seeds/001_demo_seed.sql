INSERT INTO app_private.disclosure_documents (version, title, body, active)
VALUES (
  'v1',
  'FloorSignal self-directed controls disclosure',
  'Trading involves risk. You can lose money. Past results do not predict future results. FloorSignal provides self-directed tools, educational analytics, model-profile data, signal feeds, paper trading, and user-configured automation controls. Users remain responsible for their account choices.',
  true
)
ON CONFLICT (version) DO NOTHING;

INSERT INTO app_public.public_profiles (id, tenant_id, display_handle, bio, profile_kind, badges)
VALUES (
  '00000000-0000-4000-8000-000000000101',
  'tenant_demo',
  'alpha_growth_twin',
  'Pseudonymous model profile with verified paper-performance data.',
  'creator',
  ARRAY['verified_metrics','privacy_shield']
)
ON CONFLICT (tenant_id, display_handle) DO NOTHING;

INSERT INTO app_public.strategy_profiles (
  id,
  tenant_id,
  creator_public_profile_id,
  name,
  slug,
  description,
  kind,
  asset_classes,
  risk_level,
  visibility,
  verified,
  current_version_id,
  subscription_price_cents
)
VALUES (
  '00000000-0000-4000-8000-000000000201',
  'tenant_demo',
  '00000000-0000-4000-8000-000000000101',
  'Alpha Growth Twin',
  'alpha_growth_twin',
  'Public model profile for educational data, signal feeds, paper follow, and self-directed controls.',
  'hybrid',
  ARRAY['stocks'],
  'medium',
  'public',
  true,
  '00000000-0000-4000-8000-000000000301',
  2900
)
ON CONFLICT (tenant_id, slug) DO NOTHING;

INSERT INTO app_private.strategy_versions (id, tenant_id, strategy_profile_id, version_label, policy_json, status)
VALUES (
  '00000000-0000-4000-8000-000000000301',
  'tenant_demo',
  '00000000-0000-4000-8000-000000000201',
  'v1',
  '{"mode":"paper","positioning":"educational_signal_feed"}',
  'active'
)
ON CONFLICT (tenant_id, strategy_profile_id, version_label) DO NOTHING;

INSERT INTO app_public.strategy_public_stats (
  id,
  tenant_id,
  strategy_profile_id,
  period,
  return_bps,
  max_drawdown_bps,
  win_rate_bps,
  subscribers,
  signal_delay_minutes
)
VALUES (
  '00000000-0000-4000-8000-000000000401',
  'tenant_demo',
  '00000000-0000-4000-8000-000000000201',
  '90d',
  1873,
  820,
  5612,
  2400,
  15
)
ON CONFLICT DO NOTHING;
