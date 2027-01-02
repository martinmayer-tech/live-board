import type { GivenRole } from "./board-members.ts";

const GIVEN: [GivenRole, string][] = [["member", "Can edit"], ["commenter", "Can comment"], ["viewer", "View only"]];

export const roleLabel = (role: GivenRole): string => GIVEN.find(([own]) => own === role)?.[1] ?? "";

/** Picks what another person may do on a board. */
export function RoleChoice({ label, value, onChange }: { label: string; value: GivenRole; onChange: (role: GivenRole) => void }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as GivenRole)}>
      {GIVEN.map(([role, name]) => <option key={role} value={role}>{name}</option>)}
    </select>
  );
}
