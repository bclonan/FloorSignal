# FloorSignal Product Specification

## One-Line Description

FloorSignal is a privacy-preserving pseudonymous social trading network where users subscribe to human, AI, and hybrid strategy/model profiles, then observe, approve, or paper-copy trades using proportional bankroll sizing and strict self-directed risk controls.

## User Roles

### Free User
- Create account
- Browse strategies and leaderboards
- Join free trading floors
- Paper-follow strategies
- Create private agent twin
- Use manual alerts
- Connect broker in read-only or paper mode

### Paid Subscriber
- Subscribe to strategy profiles
- Use alerts, approval mode, or auto-copy mode
- Allocate capital per strategy
- Define personal safety rules
- Access premium floors and analytics
- View attribution by strategy

### Creator / Broker Profile
- Publish strategy profile
- Connect verified brokerage history
- Build AI broker twin
- Set subscription tiers
- Earn creator revenue share
- Launch trading floor
- Version strategies

### Admin / Compliance Operator
- Review strategies and creators
- Review performance claims
- Monitor risk events
- Manage reports and disputes
- Pause/suspend profiles
- Hold or release payouts

## Platform Modes

### Observe Only
User sees strategy activity but no notifications or automation.

### Alerts Only
User receives trade signals but no orders are created.

### Approval Required
System proposes a scaled trade and waits for user approval.

### Auto-Copy With Limits
System creates scaled orders only after risk engine approval. All activity remains reversible only by market action, but automations can be paused instantly.

## Monetization

### Signup
Free.

### Paid Subscription
Users subscribe to strategy profiles or premium floors.

Default split:
- 70% creator
- 20% platform
- 10% reserve/affiliate/compliance/chargeback pool

This should be configurable per strategy, creator tier, and jurisdiction.

## Key Product Areas

### Strategy Marketplace
- Strategy cards
- Verified performance
- Risk badges
- Compatibility score
- Price
- Subscribe / Paper Follow / Compare

### Broker Profile Pages
- Verified P/L
- Risk-adjusted metrics
- Historical trades
- Current strategy version
- Creator disclosures
- Subscription panel

### Trading Floors
- Community rooms organized by industry, asset class, or trading style
- Live feed of public signals
- Strategy leaderboard
- Discussion and pinned risk warnings

### Agent Twin Builder
- User defines strategy policy
- System creates an agent identity and policy file
- Agent may be private, shared, or published after review

### Automation Center
- Subscription rules
- Risk rules
- Trade approval thresholds
- Pause/resume controls
- Audit log

### Portfolio Attribution
- Shows P/L by source strategy
- Separates manual trades from copied trades
- Tracks slippage and fees where possible

## Safety UX Requirement

Every money-related screen must clearly show:
1. Current exposure
2. Source strategy or automation
3. Risk status
4. Pause button
5. Audit/log link

## Required Disclosures

Display in signup, subscribe flow, automation activation, broker connect, and trade approval screens:

- Trading involves risk.
- Past performance does not guarantee future results.
- Copied trades may execute at different prices.
- AI agents can make mistakes.
- Strategy creators may have conflicts of interest.
- Users remain responsible for their own account.
- FloorSignal provides self-directed tools, educational analytics, verified model-profile data, signal feeds, paper trading, and user-configured automation controls.
- Users choose profiles, allocations, risk limits, approval mode, broker, and automation status.

## Non-Negotiable Production Requirements

- Paper trading default
- Feature flags for real broker execution
- Broker adapter abstraction
- Idempotent order workflows
- Atomic event ledger
- Audit logs for every state change
- Disclosure acceptance records
- Session-scoped authorization
- Emergency kill switch
- Admin suspension tools
- Rate limits and abuse detection
