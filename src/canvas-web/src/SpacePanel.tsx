import { useCallback, useEffect, useState } from "react";
import type { BoardMember, GivenRole } from "./board-members.ts";
import { MemberList } from "./MembersPanel.tsx";
import { RoleChoice } from "./RoleChoice.tsx";
import { spaceInviteLink, whyNot, type HomeClient, type SpaceEntry } from "./home-client.ts";

interface SpacePanelProps {
  client: HomeClient;
  space: SpaceEntry;
  /** The space got another name or role, or it is gone for this person. */
  onChange: (next: SpaceEntry | null) => void;
}

/** The people of a space, and what its owner does with it (ADR-0147). */
export function SpacePanel({ client, space, onChange }: SpacePanelProps) {
  const [people, setPeople] = useState<BoardMember[] | null>(null);
  const [role, setRole] = useState<GivenRole>("member");
  const [link, setLink] = useState<string | null>(null);
  const [name, setName] = useState(space.name);
  const [sure, setSure] = useState<{ ask: string; act: string; run: () => void } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const owns = space.role === "owner";
  const load = useCallback(() => client.people(space.id).then(setPeople, (e: unknown) => setError(whyNot(e))), [client, space.id]);
  useEffect(() => void load(), [load]);

  const run = (work: Promise<unknown>, after?: () => void) => {
    setError(null);
    setSure(null);
    work.then(() => (after ? after() : void load()), (e: unknown) => setError(whyNot(e)));
  };
  // A removal voids every open invite, so the shown link goes too.
  const unlink = () => {
    setLink(null);
    void load();
  };
  const rename = () => {
    const next = name.trim();
    if (next && next !== space.name) run(client.renameSpace(space.id, next), () => onChange({ ...space, name: next }));
  };
  const handOver = (member: BoardMember) =>
    setSure({
      ask: `${member.name || member.userId} then invites and removes people, and only they can delete the space. You stay as a member.`,
      act: "Hand the space on",
      run: () => run(client.setRole(space.id, member.userId, "owner"), () => onChange({ ...space, role: "member" })),
    });
  return (
    <section className="space-panel" data-testid="space-panel" aria-label={`The space ${space.name}`}>
      {error && <p role="alert">{error}</p>}
      <h3>People</h3>
      <p>Everyone here opens each board of this space, with the role that the list shows.</p>
      {people && <MemberList role={space.role} members={people} onRemove={(id) => run(client.leave(space.id, id), unlink)} onRole={(id, next) => run(client.setRole(space.id, id, next))} onHandOver={handOver} />}
      {owns && (
        <p>
          <RoleChoice label="Role of the next invite" value={role} onChange={setRole} />{" "}
          <button type="button" className="text-button strong" data-testid="space-invite" onClick={() => run(client.invite(space.id, role).then((code) => setLink(spaceInviteLink(location.href, space.id, code))))}>Create invite link</button>{" "}
          <button type="button" className="text-button" onClick={() => run(client.cancelInvites(space.id), unlink)}>Cancel open invites</button>
        </p>
      )}
      {link && (
        <div data-testid="space-link">
          <p>Send this link to one person. It works once, for 7 days, and won&apos;t show again.</p>
          <code>{link}</code>{" "}
          <button type="button" className="text-button strong" onClick={() => void navigator.clipboard?.writeText(link)}>Copy</button>
        </div>
      )}
      <h3>This space</h3>
      {owns ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            rename();
          }}
        >
          <label>Name <input data-testid="space-rename" maxLength={64} value={name} onChange={(e) => setName(e.target.value)} /></label>{" "}
          <button type="submit" className="text-button strong">Rename</button>{" "}
          <button type="button" className="text-button danger" data-testid="space-delete" onClick={() => setSure({ ask: "Delete this space? Its templates go too. Each board stays with its owner.", act: "Delete the space", run: () => run(client.deleteSpace(space.id), () => onChange(null)) })}>Delete this space</button>
        </form>
      ) : (
        <button type="button" className="text-button danger" data-testid="space-leave" onClick={() => setSure({ ask: "Leave this space? You need a new invite to come back.", act: "Leave the space", run: () => run(client.leave(space.id), () => onChange(null)) })}>Leave this space</button>
      )}
      {sure && (
        <div role="group" aria-label={sure.act}>
          <p>{sure.ask}</p>
          <button type="button" className="text-button danger" data-testid="space-sure" onClick={sure.run}>{sure.act}</button>{" "}
          <button type="button" className="text-button" autoFocus onClick={() => setSure(null)}>Not now</button>
        </div>
      )}
    </section>
  );
}
