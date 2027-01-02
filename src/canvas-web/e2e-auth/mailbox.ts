import { createServer } from "node:net";

export interface Mailbox {
  /** The first link in the newest mail to the address, once it arrives. */
  linkFor(address: string): Promise<string>;
  /** The newest mail to the address that holds the words, once it arrives. */
  mailFor(address: string, words: string): Promise<string>;
  close(): void;
}

const quotedPrintable = (text: string) => text.replace(/=\r\n/g, "").replace(/=3D/g, "=");

/**
 * Catches mail. Keycloak sends its own to port 1025, the default of the realm file (ADR-0094).
 * In CI, Keycloak runs in a container, so SMTP_BIND opens the port to the Docker bridge.
 */
export function openMailbox(port = 1025): Promise<Mailbox> {
  const mails: string[] = [];
  const server = createServer((socket) => {
    let buffer = "";
    let inMail = false;
    socket.setEncoding("utf8");
    socket.on("error", () => socket.destroy());
    socket.write("220 mailbox\r\n");
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      for (;;) {
        const mark = inMail ? "\r\n.\r\n" : "\r\n";
        const end = buffer.indexOf(mark);
        if (end < 0) return;
        const part = buffer.slice(0, end);
        buffer = buffer.slice(end + mark.length);
        if (inMail) mails.push(quotedPrintable(part));
        const command = inMail ? "" : part.toUpperCase();
        inMail = command === "DATA";
        socket.write(inMail ? "354 go on\r\n" : command === "QUIT" ? "221 bye\r\n" : "250 ok\r\n");
      }
    });
  });
  const waitFor = async <T>(address: string, pick: (mail: string) => T | undefined): Promise<T> => {
    for (let tries = 0; tries < 200; tries += 1) {
      for (const mail of mails.filter((text) => text.includes(`To: ${address}`)).reverse()) {
        const found = pick(mail);
        if (found !== undefined) return found;
      }
      await new Promise((next) => setTimeout(next, 100));
    }
    throw new Error(`no mail for ${address}`);
  };
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, process.env.SMTP_BIND ?? "127.0.0.1", () =>
      resolve({
        linkFor: (address) => waitFor(address, (mail) => /http:\/\/\S+action-token\S+/.exec(mail)?.[0]),
        mailFor: (address, words) => waitFor(address, (mail) => (mail.includes(words) ? mail : undefined)),
        close: () => server.close(),
      }),
    );
  });
}
