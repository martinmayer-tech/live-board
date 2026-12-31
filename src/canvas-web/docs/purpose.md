---
title: "Purpose - canvas-web"
summary: "What canvas-web does for people and what it does not own."
---
# Purpose

canvas-web is the browser app that people use to work on a board. It renders one board with PixiJS and edits its notes.

canvas-web does these things:

- Signs people in and out through Keycloak, and shows the user's name.
- Shows a board's members, lets its owner invite and remove people, and joins a board through an invite link (ADR-0093).
- Renders the board with pan and zoom on one full-window canvas.
- Adds, edits, and moves notes, shapes, and text blocks.
- Selects many items at once, and resizes, styles, lines up, groups, locks, orders, and copies them.
- Draws by hand, and puts stamps on objects.
- Runs a session with a timer, private writing, and votes.
- Plays linked frames as a prototype.
- Pins comment threads to the board.
- Shows pictures, and saves a board as a file.
- Lists the boards of a person on a home page, and names each board.
- Turns a flowchart in text into boxes and links.
- Stays smooth with 2,000 objects, and works from the keyboard.
- Follows two fingers on a touch screen and a trackpad.
- Deletes, leaves, forgets, and copies boards.
- Fills a board from a template, and divides it into frames.
- Joins objects with connectors that follow them.
- Undoes and redoes the person's own changes.
- Shows a banner while the sync connection is down.
- Keeps an offline copy of each board in IndexedDB.
- Sends the local cursor and draws the others' cursors with their names and colours.
- Lets people join, mute, and leave voice on a board through the proximity service (ADR-0103).
- Lists who is in voice to everyone on the board, and says why voice is off when it is.
- Sends the place that each voice plays from. The SDK plays it from the direction of the cursor, quieter with distance.

canvas-web opens each board through a sync connection to sync-server. It keeps a local Yjs replica of the board. It writes note data only through board-model.

canvas-web owns no board data. sync-server hosts the data, and board-model defines its shape and rules.
