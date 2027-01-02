import { useEffect, useState } from "react";
import type { MailState, NoticeClient } from "./board-notices.ts";

const CHOICES = { soon: "Soon, when it waited 10 minutes", daily: "Once a day", never: "Never" } as const;

/** Lets a person choose when news reaches them by mail (ADR-0148). It shows nothing when the server sends no mail. */
export function MailChoice({ client }: { client: NoticeClient }) {
  const [mail, setMail] = useState<MailState>({ on: false });
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    // The rest of the page works without this choice.
    client.mail().then((found) => active && setMail(found), () => undefined);
    return () => void (active = false);
  }, [client]);
  if (!mail.on) return null;
  const choose = (choice: keyof typeof CHOICES) => {
    setMail({ ...mail, choice });
    setFailed(false);
    client.chooseMail(choice).catch(() => {
      setMail(mail);
      setFailed(true);
    });
  };
  return (
    <section aria-label="Mail">
      <h2>Mail</h2>
      <div className="app-settings">
        <label>
          Mail me what I haven&apos;t read
          <select data-testid="mail-choice" value={mail.choice} onChange={(e) => choose(e.target.value as keyof typeof CHOICES)}>
            {Object.entries(CHOICES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <span data-testid="mail-address">{mail.address ? `to ${mail.address}` : "Your account has no confirmed address, so no mail comes."}</span>
        {failed && <span role="alert">That didn&apos;t work. Try again soon.</span>}
      </div>
    </section>
  );
}
