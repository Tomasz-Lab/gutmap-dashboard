# 0001. Record architecture decisions

- Status: accepted
- Date: 2026-12-18

## Context

The project is built in phases, partly by AI coding sessions that start without memory. Decisions and their reasons must live in the repo.

## Decision

Record every significant architectural or process decision as an ADR in `docs/adr/`, using `0000-template.md` (a light MADR variant). ADRs are numbered sequentially and never rewritten once accepted; a changed decision gets a new ADR that marks the old one "superseded". `CLAUDE.md` points to this folder.

## Consequences

- A PR that changes architecture, stack, data rules or the delivery process must include an ADR.
- Reviewers can reject such PRs without one.
