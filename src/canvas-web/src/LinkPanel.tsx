import { encode } from "uqr";
import { useEffect, useState } from "react";
import type { BoardLink, GivenRole, MemberClient } from "./board-members.ts";
import { embedCode, openLink } from "./board-name.ts";
import { RoleChoice } from "./RoleChoice.tsx";

const ENDS: [string, string][] = [["1", "1 day"], ["7", "7 days"], ["30", "30 days"], ["", "No end"]];

/** What the password field asks of the server. Undefined keeps the password that the link has. */
export function passwordWish(wanted: boolean, typed: string, had: boolean): { password?: string | null } {
  if (!wanted) return had ? { password: null } : {};
  return typed ? { password: typed } : {};
}

const copy = (text: string) => void navigator.clipboard?.writeText(text);

interface LinkPanelProps {
  client: Pick<MemberClient, "link" | "saveLink" | "closeLink">;
  boardName: string;
  /** True when other sites may show this page. */
  canEmbed: boolean;
}

/** Opens the board to everyone with a link, for its owner (ADR-0143). */
/** The address as a code that a phone reads from a screen. The page draws it, so no other service learns the link (ADR-0146). */
export function LinkCode({ address }: { address: string }) {
  const { size, data } = encode(address, { ecc: "M", border: 4 });
  const path = data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
  return (
    <details className="link-code" data-testid="link-code">
      <summary>Show a QR code</summary>
      <svg role="img" aria-label="QR code of the link" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges">
        <rect width={size} height={size} fill="#fff" />
        <path d={path} fill="#000" />
      </svg>
    </details>
  );
}

export function LinkPanel({ client, boardName, canEmbed }: LinkPanelProps) {
  const [link, setLink] = useState<BoardLink | null | undefined>(undefined);
  const [role, setRole] = useState<GivenRole>("viewer");
  const [days, setDays] = useState("30");
  const [locked, setLocked] = useState(false);
  const [password, setPassword] = useState("");
  const [failed, setFailed] = useState(false);

  const show = (next: BoardLink | null) => {
    setLink(next);
    setPassword("");
    setLocked(next?.hasPassword ?? false);
    if (next) setRole(next.role);
  };
  useEffect(() => {
    let active = true;
    // A server without links answers with a refusal, and the panel then offers none.
    client.link().then((found) => active && show(found), () => undefined);
    return () => void (active = false);
  }, [client]);
  if (link === undefined) return null;

  const run = (work: Promise<BoardLink | null>) => {
    setFailed(false);
    work.then(show, () => setFailed(true));
  };
  const save = () => run(client.saveLink({ role, expiresInDays: days ? Number(days) : null, ...passwordWish(locked, password, link?.hasPassword ?? false) }));
  const address = link && openLink(location.href, boardName, link.code);
  return (
    <section className="link-panel" data-testid="link-panel" aria-label="Link for anyone">
      <h3>Link for anyone</h3>
      <p>{link ? `Everyone with this link can open the board, with no account. ${link.expiresAt ? `It ends on ${new Date(link.expiresAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}.` : "It has no end."}` : "Let people open this board with no account."}</p>
      {failed && <p className="token-error" role="alert">The server didn't take the change. Try again.</p>}
      {address && (
        <>
          <code data-testid="open-link">{address}</code>
          <LinkCode address={address} />
          <button type="button" data-testid="copy-link" onClick={() => copy(address)}>Copy the link</button>{" "}
          {canEmbed && <button type="button" data-testid="copy-embed" title="HTML that shows this board on another site" onClick={() => copy(embedCode(address))}>Copy the embed code</button>}
        </>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <span>People with the link <RoleChoice label="What people with the link can do" value={role} onChange={setRole} /></span>
        <label>
          Ends after{" "}
          <select data-testid="link-days" value={days} onChange={(e) => setDays(e.target.value)}>
            {ENDS.map(([value, label]) => <option key={label} value={value}>{label}</option>)}
          </select>
        </label>
        <label><input type="checkbox" data-testid="link-locked" checked={locked} onChange={(e) => setLocked(e.target.checked)} /> Ask for a password</label>
        {locked && <input data-testid="link-password" type="password" aria-label="Password of the link" autoComplete="new-password" minLength={4} maxLength={128} required={!link?.hasPassword} placeholder={link?.hasPassword ? "Keep the password" : "At least 4 letters"} value={password} onChange={(e) => setPassword(e.target.value)} />}
        <span>
          <button type="submit" data-testid="save-link">{link ? "Save the changes" : "Create a link"}</button>{" "}
          {link && <button type="button" data-testid="close-link" onClick={() => run(client.closeLink().then(() => null))}>Close the link</button>}
        </span>
      </form>
    </section>
  );
}
