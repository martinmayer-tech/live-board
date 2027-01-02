---
title: "Risk: sync-server"
summary: "Lists the risks in the feature risk register that touch sync-server, with their mitigations."
---
# Risk

Rows come from the risk registers of 0000001-shared-canvas-skeleton and later features. The 0000002 rows carry the prefix P2-, the 0000004 rows carry P4-, and the 0000005 rows carry P5-.

| ID | Category | Description | Likelihood | Impact | Mitigation | Status |
|----|----------|-------------|------------|--------|------------|--------|
| R-003 | security | Any client can open any valid board name with no sign-in | high | medium | 0000003 checks an access token on each connection | mitigated |
| R-005 | security | A client writes malformed notes into the shared map | medium | low | `listNotes` validates each note and skips malformed ones | open |
| P2-R-002 | technical | Two servers start at once and race on migrations | low | medium | `pg_advisory_lock` around the runner | open |
| P2-R-003 | technical | A crash drops edits that the debounce has not stored | medium | low | `maxDebounce` 10 s bounds the loss | accepted |
| P2-R-004 | security | A client grows a stored board without limit | medium | medium | An 8 MiB cap per board (ADR-0016, ADR-0139) | mitigated |
| P25-R-001 | security | Many boards each up to the cap still fill the disk | low | medium | Sign-in limits who can open boards. A quota stays out of scope | open |
| P2-R-005 | security | A database password lands in the repo | low | high | `trust` auth on a private network with no host port | open |
| P3-R-001 | technical | The browser and the container see different Keycloak URLs | medium | high | `KC_HOSTNAME` fixes the issuer. `OIDC_JWKS_URL` names the internal host | open |
| P3-R-004 | security | `AUTH_DISABLED` stays on in a shared stack | low | high | Only an explicit `true` turns it on, with a warning line | open |
| P30-R-001 | security | A leaked `AGENT_TOKEN_SECRET` lets someone sign tokens | low | high | Each token also needs a live record with its id. A new secret voids every token | open |
| P30-R-002 | security | A read token edits a board | low | high | `connectionConfig.readOnly`, checked by a test that sends an edit | mitigated |
| P30-R-003 | security | A token outlives its owner's account | medium | medium | Every token expires within 90 days, and its owner can revoke it | open |
| P30-R-004 | operational | An open agent connection stays past its token's expiry | medium | low | A revoke closes it | open |
| P31-R-001 | security | A REST edit passes the size cap | low | high | The same `createSizeCap` check on a copy, and a test with a small cap | mitigated |
| P31-R-002 | operational | Copies of a large board per edit load the server | low | medium | 20 requests per second per token, 60 requests and 8 MiB per second per owner (ADR-0096), one working copy per board (ADR-0129), and the 8 MiB cap | mitigated |
| P31-R-003 | operational | Open streams keep boards in memory | medium | low | Revocation closes them. Each stream holds one board | open |
| P3-R-005 | security | A token stays valid on an open socket after sign-out | medium | low | Tokens expire after 5 minutes. A new socket needs a new token | accepted |
| P4-R-001 | security | A client claims another person's name on its cursor | medium | high | `beforeHandleAwareness` replaces `user` from the connection context | open |
| P4-R-002 | security | A client floods peers with large or many awareness updates | medium | medium | The 1024-byte cap and a cap of 30 updates per second per connection | mitigated |
| P5-R-002 | security | A client floods a peer or the server with messages | medium | medium | A cap of 30 awareness updates per second | open |
| P74-R-001 | security | A stranger opens an existing board first and owns it | low | high | An operator lists owners and frees a board with SQL (ADR-0093) | open |
| P74-R-002 | security | Someone forwards an invite link | medium | medium | One use, 7 days, and a cancel button. The owner sees and removes members | accepted |
| P74-R-003 | security | A removed person keeps a socket on another server instance | low | medium | A PostgreSQL notice closes it on every instance (ADR-0099) | mitigated |
| P90-R-001 | security | The server stops or crashes before a removal reaches the voice service, so the person stays in voice while their sign-in lasts | low | medium | Tries until one works, and once more at a clean stop. A crash during the tries loses them, which is a known limit. The owner can repeat the removal. The page of a removed person leaves by itself | open |
| P90-R-002 | security | A leaked backend secret lets someone issue tickets for any board space | low | high | It reaches only this server and Keycloak, and no log holds it. The service still needs a person's own token for a join | open |
| P149-R-001 | operational | Versions fill the disk of a server with many large boards | medium | medium | At most 62 versions of up to 8 MiB per board, 60 requests a minute per person, and an erase 30 days after a board is deleted (ADR-0133) | open |
| P155-R-001 | operational | Templates fill the disk | low | medium | 30 templates of up to 5 MiB per person, and 120 requests a minute (ADR-0139) | mitigated |
| P155-R-002 | operational | A size check near the 8 MiB cap holds up other boards for a moment | low | medium | The server measures only a board near its cap. A higher cap needs a new measure first (ADR-0139) | open |
| P159-R-001 | security | A leaked open link lets strangers in | medium | medium | The link ends after 30 days unless the owner picks another end. One click closes it and every visit. Guests share one budget of changes (ADR-0143) | accepted |
| P159-R-002 | security | Someone guesses the password of a link | low | medium | 60 tries a minute per link, and scrypt for each try | mitigated |
| P150-R-001 | operational | A server is lost with every board on it | low | high | `deploy/production/backup.sh` saves both databases. Only the operator can copy them to another computer (ADR-0134) | open |
| P150-R-002 | security | A person on a shared computer unticks the choice, and enters with the Keycloak session of the last person | low | medium | The page asks people to sign out. The session ends when the browser closes | accepted |
| P162-R-001 | operational | Recorded voices fill the disk, or stay longer than the speaker wants | medium | medium | At most 20 walks of 8 MiB per board, a delete by the author or the owner, and an erase 30 days after a board is deleted (ADR-0146) | open |
| P163-R-001 | security | A space opens a board to more people than its owner had in mind | medium | medium | Only the owner of the board puts it there. The list of people names everyone who comes through the space, and each change closes open pages at once (ADR-0147) | open |
| P163-R-002 | security | The words of boards stand in a column of their own, so a backup holds them in clear text | low | medium | The stored board holds the same words. The erase after 30 days takes the row along | accepted |
| P164-R-001 | security | A mail shows words of a board to someone who reads the mailbox of a member | low | medium | At most 200 characters of each object or comment. A person chooses no mail, and the server mails checked addresses only (ADR-0148) | accepted |
| P164-R-002 | security | Someone uses names to flood a person with mail | low | medium | One mail holds all that waits, after 10 minutes. A link in each mail stops them | mitigated |
| P169-R-001 | security | A link leads the server into its own network | medium | high | The server connects to public addresses on ports 80 and 443 only. It checks the address of the connection itself, after each redirect (ADR-0153) | mitigated |
| P169-R-002 | operational | Videos fill the disk and each backup | medium | medium | At most 50 MiB a file and 500 MiB a board, and the erase of a deleted board takes them (ADR-0153) | open |

The server admits a client only with a valid access token and a board membership, unless `AUTH_DISABLED=true`. The 0000003 rows carry the prefix P3-.
