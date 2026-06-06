# Architecture Diagrams

## System Context

```mermaid
flowchart LR
  User[User] --> Web[Vue Web App]
  Web --> API[API Gateway]
  API --> Auth[Auth/Session Scope]
  API --> Strategy[Strategy Service]
  API --> Sub[Subscription Service]
  API --> Risk[Risk Engine]
  API --> Broker[Broker Adapter Layer]
  Broker --> Paper[Paper Trading]
  Broker --> RH[Robinhood MCP Adapter]
  Broker --> Alpaca[Alpaca Adapter]
  API --> Events[Event Ledger]
  API --> Metrics[Metrics/Leaderboard]
  API --> Stripe[Stripe Connect]
  Events --> Workflows[Temporal Workflows]
  Workflows --> Notifications[Notifications]
```

## Copy Trade Flow

```mermaid
sequenceDiagram
  participant Creator
  participant SignalSvc
  participant CopyEngine
  participant Risk
  participant Workflow
  participant Broker
  participant Subscriber

  Creator->>SignalSvc: Create trade signal
  SignalSvc->>CopyEngine: Broadcast signal event
  CopyEngine->>CopyEngine: Calculate relative size
  CopyEngine->>Risk: Run risk checks
  alt Approval Required
    Risk-->>Subscriber: Send approval request
    Subscriber->>Workflow: Approve trade
    Workflow->>Risk: Recheck risk
    Risk->>Broker: Preview order
    Broker-->>Workflow: Preview result
    Workflow->>Broker: Submit order
  else Auto Allowed
    Risk->>Workflow: Start order workflow
    Workflow->>Broker: Preview + submit
  else Rejected
    Risk-->>CopyEngine: Risk failed
  end
```

## Automation FSM

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Configured
  Configured --> DisclosureRequired
  DisclosureRequired --> Ready
  Ready --> Active
  Active --> Paused
  Active --> RiskLocked
  Active --> Disconnected
  Paused --> Active
  RiskLocked --> Paused
  Disconnected --> Ready
  Active --> Cancelled
  Paused --> Cancelled
  Cancelled --> [*]
```

## Order FSM

```mermaid
stateDiagram-v2
  [*] --> Proposed
  Proposed --> AwaitingApproval
  Proposed --> RiskRejected
  AwaitingApproval --> Approved
  AwaitingApproval --> UserRejected
  Approved --> RiskRecheck
  RiskRecheck --> Previewed
  RiskRecheck --> RiskRejected
  Previewed --> Submitted
  Submitted --> Filled
  Submitted --> PartiallyFilled
  Submitted --> BrokerRejected
  PartiallyFilled --> Filled
  PartiallyFilled --> Cancelled
  Filled --> [*]
  UserRejected --> [*]
  RiskRejected --> [*]
  BrokerRejected --> [*]
  Cancelled --> [*]
```

## Data Boundary

```mermaid
flowchart TB
  UI[UI Layer] --> DTO[Typed DTOs]
  DTO --> API[Application Services]
  API --> Domain[Domain Services]
  Domain --> DB[(PostgreSQL)]
  Domain --> TS[(TimescaleDB)]
  Domain --> Cache[(Redis)]
  Domain --> Broker[Broker Adapter]
  Domain --> Ledger[(Append-only Event Ledger)]
```
