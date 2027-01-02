---
title: "ADR 0151: Lines bend, frames have lanes, boards have layers, and diagrams come from other tools"
summary: "Bends, jumps, lanes, class boxes, and layers are plain fields. The page reads Mermaid, PlantUML, draw.io, and Visio itself."
status: "accepted"
component: "board-model, canvas-web, agent-mcp"
version: "0.125.0"
---
# ADR-0151 - Lines bend, frames have lanes, boards have layers, and diagrams come from other tools

**Feature:** 0000167-diagrams-pro
**Decided by:** agent
**Date:** 2027-01-02T10:42:22Z

## Context

Large diagrams need control over lines, lanes, and layers. Teams also bring diagrams from other tools.

## Decision

- A connector stores its bends as places on the board. One function makes the line for the board and its files.
- Jumps come from the lines each time and nobody stores them. Of two lines that both jump, the front one does.
- Lanes are names and shares on a frame, so a frame with lanes stays one object.
- A class box is a shape whose text has parts, split by `--`.
- A layer is an entry of a new root, and each object names its layer. Everyone sees the same layers.
- Each diagram language has a small reader of our own. Boxes and links use the layout that flowcharts had.
- The page reads draw.io and Visio files itself, and sends none to the server. Each page becomes a frame.
- The XML reader refuses document types, and the unpacker stops at 50 MB.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| The `mermaid` package | It knows all of the language | Over 1 MB, and it draws pictures | People edit the objects |
| A conversion service | It reads more formats | Files leave the page | Drawings are often private |
| Lanes as one frame each | No new fields | Resizing breaks the set | One object stays whole |
| Layers for each person | No surprise for others | Two people see different boards | A board is shared |

## Consequences

**Positive:** teams bring their diagrams along. Agents draw in six kinds of diagrams.

**Negative:** groups in text give no box, and looks in the text count for nothing. Rotated Visio shapes stand upright.

**Risks:** a hidden layer hides objects on the page, not in the data. It keeps no secret.
