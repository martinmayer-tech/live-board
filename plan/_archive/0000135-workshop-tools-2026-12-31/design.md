# Design - 0000135-workshop-tools

## Feature

- Problem: a group needs more than a canvas to work through a session.
- Version: 0.96.0 (minor)

## Product Layer

- US-001: As a facilitator, I want a timer and one shared view, so that the group stays together.
- US-002: As a participant, I want to write and vote without a look at others, so that my view is my own.

## Architecture Layer

- `board-model` gains the session, the ballots, and the view in the presence (ADR-0117).
- `canvas-web` gains the session bar, the vote badges, and the cover on private notes.
- `sync-server` stamps the view through `board-model`. `agent-mcp` doesn't change.

## Scope

- In: a timer, private writing, votes with dots, a leader, following one person, and an agreement scale.
- Out: roles for facilitators, sounds, and secrecy against a person who reads the data.

## Risks

- People take private writing for a secret. Likelihood medium, impact low. The record of the decision says that it isn't.
