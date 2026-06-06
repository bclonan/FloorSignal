# Recommended Monorepo Structure

```txt
floorsignal/
  README.md
  docker-compose.yml
  pnpm-workspace.yaml
  package.json
  .env.example

  apps/
    web/
      src/
        app/
        components/
        layouts/
        pages/
        stores/
        services/
        routes/
        styles/
        tests/
      package.json
      vite.config.ts

    api/
      src/
        main.ts
        config/
        auth/
        session/
        users/
        brokers/
        strategies/
        subscriptions/
        signals/
        orders/
        risk/
        workflows/
        performance/
        leaderboards/
        floors/
        creator/
        admin/
        audit/
        payouts/
        notifications/
        shared/
        tests/
      package.json or pyproject.toml

    worker/
      src/
        main.ts

    admin/
      src/
        app/
        stores/
        styles/

  packages/
    domain/
    machines/
    adapters/
    db/
    risk/
    observability/
    security/
    config/
    contracts/
    privacy/
    payments/
    shared-types/
      src/
        domain.ts
        dto.ts
        events.ts

    ui/
      src/
        AppShell.vue
        SidebarNav.vue
        TopBar.vue
        StatusPill.vue
        RiskBadge.vue
        VerifiedBadge.vue
        StrategyCard.vue
        TradeApprovalCard.vue
        RiskRuleEditor.vue
        EmergencyPauseModal.vue

  database/
    migrations/
    seeds/
    schema.sql

  docs/
    architecture.md
    security.md
    product.md
    design.md
```

## Frontend Routes

```txt
/
/login
/signup
/onboarding
/setup
/dashboard
/strategies
/strategies/:slug
/strategies/:slug/subscribe
/floors
/floors/:slug
/leaderboards
/automations
/trade-approvals
/portfolio
/agent-twin
/creator
/creator/strategies/new
/creator/revenue
/admin
/settings
/settings/brokers
/settings/disclosures
```

## Backend API Routes

```txt
/auth/*
/users/me
/risk-profile
/brokers
/brokers/:id/connect
/brokers/:id/disconnect
/strategies
/strategies/:id
/strategies/:id/versions
/subscriptions
/subscriptions/:id/rules
/subscriptions/:id/pause
/subscriptions/:id/resume
/signals
/orders
/orders/:id/approve
/orders/:id/reject
/orders/:id/modify
/portfolio
/portfolio/attribution
/floors
/floors/:id
/leaderboards
/agent-twins
/creator/revenue
/admin/reviews
/admin/audit-logs
/emergency/pause-all
```
