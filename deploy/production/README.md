# Run Live Board on a server

These files put Live Board on one server with its own address, HTTPS, accounts, voice, and backups (ADR-0134).

## What you need

- A Linux server with a public IPv4 address, 4 GB of memory or more, and Docker Compose 2.24 or later.
- A domain name, such as `board.example.com`.
- A mail server that accepts mail from you. New accounts and lost passwords need it.

## Before you start

1. Point five names at the server, each with an `A` record:

   | Name | What answers |
   |------|--------------|
   | `board.example.com` | The page |
   | `sync.board.example.com` | The boards |
   | `auth.board.example.com` | Sign-in |
   | `chat.board.example.com` | Voice, who is where |
   | `media.board.example.com` | Voice, the audio |

2. Open these ports, and no others apart from your SSH port:

   | Port | Use |
   |------|-----|
   | 80 and 443, TCP | The five names. Caddy gets their certificates by itself |
   | 443, UDP | HTTP/3 |
   | 7881, TCP and 7882, UDP | The audio |

## Install

1. Get the code on the server, and go to its folder.
2. Write the settings, with your own name, address, and email. The script makes new random secrets.

   ```sh
   deploy/production/setup.sh board.example.com 203.0.113.10 you@example.com
   ```

3. Open `deploy/production/.env`, and fill in the `SMTP_` lines. For port 465, or a server without a password, see [Mail](#mail).

   If another program uses port 80 or 443 on one address of the server, add a line `LISTEN_ADDRESS=` with a free one. The five names then answer there only.

4. Start everything. The first start builds the images.

   ```sh
   deploy/production/compose.sh up --build --detach --wait
   ```

5. Check it.

   ```sh
   deploy/production/check.sh
   ```

## Accounts

With `OPEN_SIGN_UP=false`, only you add accounts. The admin console never faces the internet, so reach it through SSH.

1. On your own computer, run this command and leave it open:

   ```sh
   ssh -L 8081:127.0.0.1:8081 you@board.example.com
   ```

2. Open `http://localhost:8081/admin`. Sign in as `admin` with the value of `KEYCLOAK_ADMIN_PASSWORD` in `.env`.
3. Choose the realm **live-board**, then **Users**, then **Add user**.
4. Under **Credentials**, choose **Credential Reset** with **Update Password**. The person gets a mail and sets their own password.

To let everyone with an email address register, switch on **User registration** under **Realm settings**, **Login**. The value in `.env` counts for the first start only.

## Guests and other sites

The owner of a board opens it to people without an account. They press **Share**, then **Create a link**.

To show boards inside another site, add its address to `.env`, such as `EMBED_ORIGINS=https://wiki.example.com`. Put spaces between several. Start again with the command from step 4 of **Install**. The owner then gets **Copy the embed code** beside the link.

## Links and media

- The server reads the title and the picture of each page that a person links to. It reads public addresses only. To stop that, set `LINK_PREVIEWS=off` in `.env`.
- People play YouTube, Vimeo, Loom, and Spotify beside the board. Each player loads after a press, and then its site sees the person. To stop that, set `WEB_PLAYERS=off`.
- A board holds at most 500 MiB of videos and sounds. They stand in the database, so each backup holds them.

Start again with the command from step 4 of **Install** after a change.

## Mail

The first start copies the mail settings into Keycloak. Later, change them under **Realm settings**, **Email**. For a server that needs no password, add `SMTP_AUTH=false` before the first start. For a server that offers no STARTTLS, add `SMTP_STARTTLS=false`. For port 465, add `SMTP_SSL=true` and `SMTP_STARTTLS=false`.

The board server reads the same lines at each start. It mails people the news that they didn't read for 10 minutes. To change that time, add `MAIL_AFTER_MINUTES` to `.env`. Each person chooses on their home page how often the mail comes.

## Backups

This command saves every board and account to `deploy/production/backups/`, and keeps the newest 14:

```sh
deploy/production/backup.sh
```

Run it each night with cron, and copy the folder to another computer. Keep a copy of `.env` there too, because a restore on a new server needs the same secrets. Both hold private data.

To go back to a backup, run the next command. It replaces every board and account on the server:

```sh
deploy/production/restore.sh deploy/production/backups/2026-12-31T020000Z --replace-everything
```

## Update

1. Save a backup.
2. Get the new code with `git pull`.
3. Start again with the command from step 4 of **Install**. Open pages connect again by themselves.

To go back to an older version, check out its code, restore the backup from before the update, and start again.

## Known limits

- One server runs everything, so an update or a restart is a short break.
- A network that blocks the two audio ports gets no voice. The boards still work there. The file `deploy/livekit/livekit.yaml` shows how to add a TURN relay.
- A board without an owner, whose account no longer exists, needs a new owner through SQL (ADR-0093).
