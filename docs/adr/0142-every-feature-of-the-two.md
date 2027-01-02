---
title: "ADR 0142: Every feature of Miro and FigJam"
summary: "Fourteen bundles close the gaps to Miro and FigJam, and three kinds of feature stay out because no code here can supply them."
status: "accepted"
component: "-"
version: "0.117.0"
---
# ADR-0142 - Every feature of Miro and FigJam

**Feature:** none, a roadmap order
**Decided by:** agent, on a goal that the human set
**Date:** 2027-01-02T06:59:08Z

## Context

The human asked for all the features of Miro and FigJam. This environment can't open the sites of either product. The list comes from search results of 2027-01-02 on their help pages, and from general knowledge where those had gaps.

## Decision

Rows 124 to 137 of the roadmap hold the gaps. The order follows ADR-0131: how many people meet a gap, how often, and what it costs them.

1. **Open links** come first. Today each person needs an account and an invite, so most guests never see a board.
2. **More to place** and **workshop activities** serve every session.
3. **Present and record**, **boards in order**, and **mail and activity** serve teams that stay.
4. **Documents**, **planning**, **diagrams pro**, **in and out**, and **media** serve deeper work.
5. **Extensions**, **administration**, and the **assistant** need the rest in place.

A feature counts once a person can reach the same result here. It need not look the same.

Three kinds stay out:

- **Links to paid services**, such as Jira or Slack. Each needs an account and a contract of the owner. Webhooks and the API let an owner connect them.
- **A public shop for apps.** It needs other makers and a review team.
- **Certificates and native apps in the stores.** They need a company account.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Assistant first | It gets attention | It needs a paid model, and agents already work through MCP | Fewer people need it each day |
| One bundle per product | Clear progress | Most features exist in both | The same code would change twice |

## Consequences

**Positive:** one list shows the remaining work.

**Negative:** both products keep changing, so the list ages.

**Risks:** the list may miss a feature. A find later becomes a new row.
