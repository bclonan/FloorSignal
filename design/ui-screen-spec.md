# UI Screen Specification

## Global App Shell

### Sidebar
- Dashboard
- Trading Floors
- Leaderboards
- Strategies
- My Automations
- Trade Approvals
- Portfolio
- Agent Twin
- Creator Studio
- Settings

### Top Bar
- Search input
- Broker status pill
- Automation status pill
- Notifications
- Help
- Profile menu
- Pause All Automations button

## Landing Page

Sections:
- Hero with platform statement
- Leaderboard preview
- Verified profile explanation
- Agent twin explanation
- Risk-controlled automation explanation
- Creator revenue explanation
- Footer disclosure

Actions:
- Create Free Account
- Explore Leaderboards
- Become a Strategy Creator

## Signup and Onboarding

### Step 1 Account Basics
Fields:
- Name
- Email
- Password

Actions:
- Continue
- Sign In

### Step 2 Experience Choice
Cards:
- Follow Strategies
- Publish Strategy
- Build AI Twin
- Explore First

Actions:
- Continue
- Back

### Step 3 Risk Profile
Fields:
- Experience level
- Account size range
- Max loss comfort
- Automation comfort
- Preferred trading style

Actions:
- Save Risk Profile
- Skip for Now

## Guided Setup Wizard

### Step 1 Broker Connection
Cards:
- Robinhood Agentic
- Paper Trading
- Alpaca
- Interactive Brokers

Actions:
- Connect
- Use Paper Account
- Skip

### Step 2 Automation Mode
Options:
- Observe Only
- Alerts Only
- Approval Required
- Auto-Copy With Limits

Action:
- Save Default Mode

### Step 3 Safety Rules
Controls:
- Max daily loss
- Max position size
- Max trades per day
- Require approval above amount
- Excluded tickers
- Excluded sectors

Actions:
- Use Recommended Defaults
- Save Safety Rules

### Step 4 Disclosures
Checkboxes:
- I understand trading risk
- I understand copied trades can differ
- I understand AI can make mistakes
- I understand I am responsible

Action:
- Accept and Continue

## Dashboard

Cards:
- Setup checklist
- Portfolio summary
- Active automations
- Pending approvals
- Risk status
- Recent activity

Actions:
- Start Guided Setup
- Connect Broker
- New Automation
- View Queue
- Pause Automations

## Strategy Marketplace

Filters:
- Asset class
- Risk level
- Timeframe
- Minimum history
- Max drawdown
- Price
- Automation compatible
- Human/AI/Hybrid

Strategy Card Elements:
- Name
- Creator
- Verified badge
- Risk badge
- Return metrics
- Drawdown
- Subscribers
- Price
- Compatibility score

Actions:
- View
- Compare
- Subscribe
- Paper Follow

## Strategy Profile

Tabs:
- Overview
- Performance
- Trades
- Risk
- Reviews
- Disclosures

Header actions:
- Subscribe
- Paper Follow
- Compare
- Share
- Report

Key cards:
- Return
- Drawdown
- Win rate
- Average hold
- Asset mix
- Strategy age

## Subscribe Flow

### Step 1 Plan
Cards:
- Watch Only
- Alerts Only
- Approval Mode
- Auto Copy

### Step 2 Allocation
Inputs:
- Dollar allocation
- Percent of portfolio
- Max single trade
- Max daily loss

### Step 3 Rules
Toggles:
- Copy entries
- Copy exits
- Require approval for new tickers
- Pause after loss limit
- Pause during earnings
- Avoid low liquidity

### Step 4 Preview
Shows:
- Creator trade example
- User scaled trade
- Worst-case warning
- Monthly cost
- Revenue split

Actions:
- Activate Subscription
- Back

## Trade Approval Queue

Card Elements:
- Source strategy
- Symbol
- Buy/Sell
- Creator size
- User scaled size
- Estimated cost
- Risk impact
- Agent rationale

Actions:
- Approve
- Reject
- Modify
- Pause Strategy
- View Details

## Trading Floors

List Card:
- Name
- Category
- Members
- Top strategy
- Activity level
- Risk level

Actions:
- Enter Floor
- Follow
- Create Floor

Floor Detail:
- Live feed
- Top strategies
- Active signals
- Members
- Leaderboard
- Discussion
- Pinned disclosures

Actions:
- Join Floor
- Subscribe to Top Strategy
- Create Signal
- Mute Floor
- Report

## Leaderboards

Filters:
- Time period
- Asset class
- Risk level
- Account size
- Human/AI/Hybrid
- Verified only

Row Actions:
- View
- Compare
- Subscribe
- Paper Follow

## Portfolio

Tabs:
- Overview
- Positions
- Attribution
- History
- Risk

Actions:
- Refresh
- Export
- Pause Automations
- Manage Source

## Agent Twin Builder

Steps:
1. Identity
2. Strategy Behavior
3. Rules
4. Review Policy

Actions:
- Continue
- Generate Agent Policy
- Activate Privately
- Publish as Strategy
- Save Draft

## Creator Studio

Cards:
- Subscribers
- Monthly revenue
- Strategy performance
- Pending reviews
- Reports/issues

Actions:
- Create Strategy
- Create Agent Twin
- View Revenue
- Compliance Review

## Admin Console

Sections:
- Users
- Strategies
- Signals
- Compliance
- Reports
- Payouts
- Risk events
- Audit logs

Actions:
- Approve
- Request Changes
- Reject
- Suspend
- Flag for Legal Review
