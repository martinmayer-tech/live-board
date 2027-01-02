import { createServer, type AddressInfo } from "node:net";

export interface MailStub {
  port: number;
  /** The raw mails, the newest last. */
  mails: string[];
  /** Answers the next commands with this name, such as `RCPT`, with a refusal. Null takes them again. */
  refuse(command: string, answer: string | null): void;
  close(): Promise<void>;
}

/** An SMTP server that keeps each mail. */
export async function startMailStub(): Promise<MailStub> {
  const mails: string[] = [];
  const refusals = new Map([["STARTTLS", "502 not here"]]);
  const server = createServer((socket) => {
    let [buffer, inMail] = ["", false];
    socket.setEncoding("utf8");
    socket.on("error", () => socket.destroy());
    socket.write("220 stub\r\n");
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      for (;;) {
        const mark = inMail ? "\r\n.\r\n" : "\r\n";
        const end = buffer.indexOf(mark);
        if (end < 0) return;
        const part = buffer.slice(0, end);
        buffer = buffer.slice(end + mark.length);
        if (inMail) {
          mails.push(part);
          inMail = false;
          socket.write("250 ok\r\n");
          continue;
        }
        const name = part.split(/[ :]/)[0]?.toUpperCase() ?? "";
        const refusal = refusals.get(name);
        inMail = name === "DATA" && !refusal;
        socket.write(`${refusal ?? (inMail ? "354 go on" : name === "QUIT" ? "221 bye" : "250 ok")}\r\n`);
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    port: (server.address() as AddressInfo).port,
    mails,
    refuse: (command, answer) => void (answer === null ? refusals.delete(command) : refusals.set(command, answer)),
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
