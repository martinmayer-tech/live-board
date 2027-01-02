---
title: "Scope - canvas-web"
summary: "The requirements canvas-web covers and the work it defers."
---
# Scope

Features: 0000001-shared-canvas-skeleton to 0000026-production-build-hardening.

## In scope

- Board name from the URL hash and the connection banner (REQ-002). The banner names a refusal's cause (0000028).
- Pan and zoom on an unbounded canvas (REQ-003).
- Add, edit, and move notes, and the first-run hint (REQ-004).
- The offline copy in IndexedDB (0000002).
- Sign-in through Keycloak (0000003).
- Live named cursors of other people (0000004 REQ-003).
- Join, mute, and leave voice through the proximity service, who is in voice, and why voice is off (0000121 REQ-002).
- The place that a person speaks and listens from: cursor, last cursor, then the centre of the view (0000006 REQ-001).
- The e2e helper that closes each test's browser contexts (0000006 REQ-003).
- The Content-Security-Policy of the built page, and test hooks on the dev server only (0000026).
- One selected note, and its deletion by key or button (0000027).
- The board start limit, the start and stop messages, and the 2D canvas fallback (0000028).
- Library chunks and a 500 kB limit per chunk (0000029).
- Shapes and text blocks, and a tool rail (0000131 REQ-001).
- A selection of many items with resize, style, align, group, lock, order, copy, and undo (0000131 REQ-002).
- Connectors with labels, routes, and heads, and growth by dot and key (0000132 REQ-001).
- Frames that carry what lies inside them (0000133 REQ-001).
- A gallery of 24 templates (0000133 REQ-002, 0000135, 0000136).
- A pen, a highlighter, an eraser, and stamps (0000134 REQ-001).
- A timer, a shared view, private writing, and votes (0000135 REQ-001, REQ-002).
- A player for frames, and wireframe parts (0000136 REQ-001, REQ-002).
- Comment threads, with a list (0000137 REQ-001).
- Pictures, and files in PNG, SVG, and JSON (0000138 REQ-001, REQ-002).
- The home page, board names, and view-only boards (0000139 REQ-001, REQ-002).
- Flowcharts from text, in a dialog or from a paste (0000140 REQ-002).
- Safer headers, no board copy on a shared computer, and a button for a new owner (0000150).
- The version history of a board, and the way back to a version (0000149 REQ-004).
- Search, a small map, the selections of others, words, and reactions (0000148 REQ-001 to REQ-004).
- Large boards, the keyboard, and axe-core checks (0000141).
- Gestures with two fingers (0000142).
- Delete, leave, forget, and copy a board (0000143 REQ-001, REQ-002).
- Return from registration to the invited board (0000096).
- The member panel, invite links, and the refused page (0000095).
- Bold, italic, lists, links, tags, and writers of notes (0000151 REQ-001 to REQ-003).
- Tables, task cards, and a kanban board that sets the status (0000152 REQ-001 to REQ-003).
- Names in comments, and what is new for a person (0000153 REQ-001 to REQ-003).
- Branches from the keyboard, layouts of joined boxes, and sorted notes (0000154 REQ-001 to REQ-003).
- Own templates, a PDF of frames, and pictures that come along to another board (0000155 REQ-001 to REQ-003).
- A dark page, an app that installs, and a page that opens offline (0000156 REQ-001 to REQ-003).
- An open link with its guests, comments without the right to edit, and boards inside other sites (0000159 REQ-001 to REQ-004).
- Shapes for diagrams, code blocks, icons, any emoji, notes from a list, and a grid to choose (0000160 REQ-001 to REQ-004).
- Polls, estimates, turns, groups, hidden names, music, and high fives (0000161 REQ-001 to REQ-004).
- Slides with notes, a talk for everyone, recorded walks, and a QR code of the open link (0000162 REQ-001 to REQ-004).
- Spaces, stars, an order, small pictures, the bin, and a search inside the boards (0000163 REQ-001 to REQ-004).
- News by mail, names in the text of objects, who did what, and links to objects (0000164 REQ-001 to REQ-004).
- Documents on the board, the wide view to write in, and Markdown files (0000165 REQ-001 to REQ-003).
- The plan of a board as lanes, a table, and a timeline, and estimates in a poll (0000166).
- Handles for bends, panels for lanes and layers, class boxes, and readers for draw.io and Visio files (0000167).
- Rows of a file as notes, tasks, or a table, large PDF pages, replace, the command list, and a backup (0000168).
- Cards of web pages, videos, sounds, voice notes, PDF pages, and the crop of a picture (0000169).

## Out of scope

- A trash bin, and undo of other people's changes.
- Speaking indicators, input device choice, volume per voice, and room reverb.
- Video, and the relay of the media server.
- Text messages of the space. The service offers them, but the board shows none.
- Search in comments.
