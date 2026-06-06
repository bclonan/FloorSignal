# Security, Compliance, and Risk Controls

## Legal Warning

FloorSignal likely touches regulated areas: securities advice, broker-dealer activities, copy trading, performance advertising, creator compensation, and automated trade execution. 

## Security Principles

- Zero direct broker calls from the frontend
- Least-privilege scoped sessions
- Encrypted broker credential references
- Idempotent broker actions
- Append-only audit logs
- Immutable disclosure acceptance records
- Feature flags for real execution
- Paper trading default
- Pseudonymous public profiles by default
- Segregated encrypted identity vault for broker connection, payout, tax, fraud, recovery, compliance, legal requests, and security
- No public/private identity joins in public queries, leaderboards, strategy pages, creator dashboards, analytics exports, or normal logs
- Self-directed product framing: users choose profiles, allocations, risk rules, approval mode, broker, and automation status

## Session Scoping

Every request carries:
- user id
- session id
- request id
- correlation id
- permissions
- account id when relevant
- disclosure version

Services must reject mutations without valid scope.

## Authentication

Recommended:
- OAuth/passwordless or passkeys
- MFA for creator/admin accounts
- MFA before enabling real trading
- Session rotation on broker connect

## Authorization

Use policy-based authorization:
- user: own resources only
- creator: own strategies and revenue
- admin: compliance tools
- support: read-only limited access

## Data Protection

- Encrypt sensitive credential references
- Never store raw broker passwords
- Hash IP/user agent in disclosure records if needed
- Use row-level access checks
- Store audit metadata carefully
- Keep identity-vault access behind service-role-only paths
- Audit every identity-vault access with purpose and reason

## Risk Controls

Mandatory:
- Emergency pause all
- Per-strategy pause
- Per-symbol block
- Max daily loss
- Max position size
- Max orders per day
- Disallow margin by default
- Approval required for options by default
- Real trading disabled until disclosures accepted

## Disclosures

Screens requiring disclosure gate:
- Broker connect
- Automation activation
- Strategy subscription
- Creator publishing
- Trade approval
- Auto-copy enablement

Required language:
- Trading involves risk.
- Past performance does not guarantee future results.
- Copied trades may execute differently.
- AI systems can make mistakes.
- Strategy creators may have conflicts.
- You are responsible for your account.
- FloorSignal provides self-directed tools, educational analytics, model-profile data, signal feeds, paper trading, and user-configured automation controls.

## Creator Compliance

Creators cannot claim:
- Guaranteed returns
- Risk-free trading
- Insider information
- Unrealistic results
- Screenshotted performance as verified proof

Creator profile must show:
- Verification status
- Strategy age
- Drawdown
- Risk level
- Disclosures
- Conflicts

## Admin Controls

- Suspend user
- Suspend strategy
- Pause floor
- Hold payout
- Request disclosure changes
- Flag legal review
- View audit trail
- Recompute metrics

## Audit Log Requirements

Log:
- actor
- subject
- action
- timestamp
- request id
- correlation id
- old/new state where safe
- risk result
- broker preview reference

## Testing Requirements

Security tests:
- Auth bypass tests
- Cross-user access tests
- Idempotency duplicate tests
- Broker retry duplicate tests
- Risk rule bypass tests
- Disclosure bypass tests

Workflow tests:
- Subscription FSM transitions
- Order FSM transitions
- Emergency pause
- Broker disconnect
- Partial fill
- Risk lock
