import { useCallback, useEffect, useRef, useState } from "react";
import type { BoardMember, BoardRole, GivenRole, MemberClient } from "./board-members.ts";
import { inviteLink } from "./board-name.ts";
import { refusalText } from "./TokenPanel.tsx";

/** The sentence the panel shows for each server refusal. */
const REFUSALS: Record<string, string> = {
  "not-a-member": "You are not a member of this board.",
  "not-owner": "Only the owner can do this.",
  "too-many-invites": "This board has 20 open invites. Cancel them first.",
  "too-many-boards": "This person owns 200 boards, which is the limit.",
  "not-found": "This person is no longer a member.",
  "auth-unavailable": "The membership check is unavailable. Try again soon.",
  unauthorised: "Your sign-in has expired. Sign in again.",
};

const GIVEN: [GivenRole, string][] = [["member", "Can edit"], ["viewer", "View only"]];

function RoleChoice({ label, value, onChange }: { label: string; value: GivenRole; onChange: (role: GivenRole) => void }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as GivenRole)}>
      {GIVEN.map(([role, name]) => <option key={role} value={role}>{name}</option>)}
    </select>
  );
}

interface MemberListProps {
  role: BoardRole;
  members: BoardMember[];
  onRemove: (userId: string) => void;
  onRole: (userId: string, role: GivenRole) => void;
  onHandOver: (member: BoardMember) => void;
}

/** Lists the members. The owner also sets the role of each other person, or removes them. React escapes each name. */
export function MemberList({ role, members, onRemove, onRole, onHandOver }: MemberListProps) {
  return (
    <ul>
      {members.map((member) => (
        <li key={member.userId}>
          {member.name || member.userId}
          {member.role === "owner" && " (owner)"}
          {role !== "owner" && member.role === "viewer" && " (view only)"}{" "}
          {role === "owner" && member.role !== "owner" && (
            <>
              <RoleChoice label={`Role of ${member.name || member.userId}`} value={member.role} onChange={(next) => onRole(member.userId, next)} />{" "}
              <button type="button" onClick={() => onRemove(member.userId)}>
                Remove
              </button>{" "}
              <button type="button" aria-label={`Make ${member.name || member.userId} the owner`} onClick={() => onHandOver(member)}>
                Make owner
              </button>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Shows who can open the board. The owner invites and removes people here (ADR-0093). */
export function MembersPanel({ client, boardName }: { client: MemberClient; boardName: string }) {
  const [board, setBoard] = useState<{ role: BoardRole; members: BoardMember[] } | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [inviteRole, setInviteRole] = useState<GivenRole>("member");
  const [next, setNext] = useState<BoardMember | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Only the newest list request may write, so a slow older one changes nothing (ADR-0092).
  const newest = useRef(0);
  const refresh = useCallback(() => {
    const request = ++newest.current;
    client.list().then(
      (list) => {
        if (request === newest.current) setBoard(list);
      },
      (e: unknown) => {
        if (request === newest.current) setError(refusalText(e, REFUSALS));
      },
    );
  }, [client]);
  useEffect(refresh, [refresh]);

  const run = (work: Promise<void>) => {
    setError(null);
    work.then(refresh, (e: unknown) => setError(refusalText(e, REFUSALS)));
  };
  // A cancel or a removal voids every open invite, so the shown link goes too.
  const cancel = () => run(client.cancelInvites().then(() => setLink(null)));
  const remove = (userId: string) => run(client.remove(userId).then(() => setLink(null)));
  const changeRole = (userId: string, role: GivenRole) => run(client.setRole(userId, role));
  const handOver = (userId: string) => {
    setNext(null);
    run(client.setRole(userId, "owner").then(() => setLink(null)));
  };
  const invite = () => run(client.invite(inviteRole).then((code) => setLink(inviteLink(location.href, boardName, code))));

  return (
    <section className="token-panel" data-testid="members-panel" aria-label="Members">
      <h2>Members</h2>
      {error && (
        <p className="token-error" role="alert">
          {error}
        </p>
      )}
      {board && <MemberList role={board.role} members={board.members} onRemove={remove} onRole={changeRole} onHandOver={setNext} />}
      {next && (
        <div role="group" aria-label="Hand the board on" data-testid="hand-over">
          <p>
            {next.name || next.userId} then invites and removes people, and only they can delete the board. You keep it as a member who can edit.
          </p>
          <button type="button" onClick={() => handOver(next.userId)}>
            Make {next.name || next.userId} the owner
          </button>{" "}
          <button type="button" autoFocus onClick={() => setNext(null)}>
            Stay the owner
          </button>
        </div>
      )}
      {board?.role === "owner" && (
        <>
          <RoleChoice label="Role of the next invite" value={inviteRole} onChange={setInviteRole} />{" "}
          <button type="button" onClick={invite}>
            Create invite link
          </button>{" "}
          <button type="button" onClick={cancel}>
            Cancel open invites
          </button>
          <p>Removing a person also cancels every open invite.</p>
        </>
      )}
      {link && (
        <div data-testid="invite-link">
          <p>Send this link to one person. It works once, for 7 days, and won't show again.</p>
          <code>{link}</code>
          <button type="button" onClick={() => void navigator.clipboard?.writeText(link)}>
            Copy
          </button>
        </div>
      )}
    </section>
  );
}
