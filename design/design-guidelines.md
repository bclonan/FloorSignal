# FloorSignal Design Guidelines

These guidelines are inspired by enterprise consulting design principles such as guided progress, limited actions, clarity, consistency, trust, and user control.

## Design Principles

### 1. Always Moving Forward
Every screen should guide the user to the next safe action.

Examples:
- Dashboard shows setup checklist until complete.
- Strategy page shows Subscribe, Paper Follow, Compare.
- Trade approval card shows Approve, Reject, Modify.

### 2. Limited Actions
Avoid overwhelming users. Most screens should expose 1 primary action, 1 secondary action, and optional overflow actions.

### 3. Clarity Over Complexity
Use plain language instead of trading jargon where possible.

Examples:
- “Your scaled trade” instead of “normalized notional allocation.”
- “Pause strategy” instead of “disable source automation.”

### 4. Trust and Transparency
Always show source, risk, and audit context.

### 5. Human Control
Users should always be able to pause, reject, modify, disconnect, or downgrade automation.

### 6. Progressive Disclosure
Advanced controls should be collapsed under “Advanced Rules” by default.

## Visual Identity

### Layout
- Clean white workspace
- Dark left navigation
- Orange primary action color
- Green for positive/pass
- Yellow for warning
- Red for blocked/risk
- Muted gray for secondary content

### Typography
- Modern sans-serif
- Large readable headings
- Data tables should prioritize scanability

### Buttons

Primary:
- Orange filled
- Used for one main action only

Secondary:
- White/outlined
- Used for safe alternatives

Danger:
- Red outline or red filled
- Used for pause all, reject all, disconnect, suspend

Tertiary:
- Text link
- Used for Learn More, View Details, Audit Log

## Core UI Components

- AppShell
- SidebarNav
- TopBar
- StatusPill
- RiskBadge
- VerifiedBadge
- StrategyCard
- BrokerProfileCard
- LeaderboardTable
- TradeSignalCard
- TradeApprovalCard
- RiskRuleEditor
- AllocationSlider
- DisclosureChecklist
- BrokerConnectionCard
- AutomationModeSelector
- RevenueSplitPreview
- PerformanceChart
- PortfolioAttributionTable
- AgentPolicyPreview
- EmergencyPauseModal
- EmptyStateCard
- GuidedSetupWizard

## Empty States

Every empty state should have:
- Simple explanation
- One recommended action
- One optional secondary action

Example:
No active strategies.
Primary: Explore Strategies
Secondary: Create Agent Twin

## Accessibility

- WCAG 2.1 AA target
- Keyboard navigable controls
- Visible focus states
- Non-color-only status indicators
- Screen reader labels for all trading/risk actions

## Responsive Behavior

### Desktop
Sidebar + content grid.

### Tablet
Collapsible sidebar, 2-column cards.

### Mobile
Bottom nav, single-column cards, sticky emergency pause on trading screens.
