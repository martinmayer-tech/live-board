---
title: "Board model scope"
summary: "The work board-model covers, and the work it defers or excludes."
---
# Scope

## In scope

- Define the `notes` root and the note shape.
- Define the `elements` root, with one table of field rules per kind (0000131).
- Read and write notes and elements as one list of items (0000131).
- Turn items into JSON and back (0000131).
- Resolve connectors, and work out their lines (0000132).
- Turn strokes into stored points and back (0000134).
- Hold the session of a group: timer, private writing, votes, and leader (0000135).
- Link shapes and text to frames (0000136).
- Hold the comment threads of a board (0000137).
- Hold the hash, place, and words of a picture, and carry pictures in a board file (0000138).
- Hold the title of a board (0000139).
- Give agents objects as plain facts, and turn Mermaid flowcharts into objects (0000140).
- Read only the objects that changed since the last read (0000141).
- Validate note input and reject invalid values.
- List notes and skip malformed entries.
- Delete a note (0000027 REQ-001).
- Define the presence schema, the cursor checks, and the user colour rule.
- Clean a name for display (0000121).
- Marks in text, tags, and writers of notes (0000151).
- Tables, their rows, columns, and cells, and tasks (0000152).
- The people whom a comment names (0000153).
- The layout of boxes and links, for flowcharts and for any board (0000154).
- Code blocks, icons, and the rule for their path data (0000160).
- Polls, turns, groups, music, and work without names (0000161).
- Slides with notes, a talk for everyone, and the rules of a recorded walk (0000162).

## Out of scope

- Sign-in.
- Sending or storing presence.
- Audio and voice states.
- Storing or transmitting documents.
- Rendering.
- The sketch and the words of a board, for lists and a search (0000163).
- The accounts that an object names (0000164).
- Documents of Markdown, and the reader of their blocks (0000165).
- Tasks with steps, effort, and an order from connectors (0000166).
- Bends, jumps, lanes, layers, and readers for Mermaid and PlantUML (0000167).
- A reader and a writer of CSV (0000168).
- Web pages, videos, sounds, and the crop of a picture (0000169).

## Deferred

- Nothing.
