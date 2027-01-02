import { useEffect, useState } from "react";
import { whyNot, type HomeClient } from "./home-client.ts";

interface JoinSpaceProps {
  client: Pick<HomeClient, "join">;
  space: string;
  code: string;
  /** Goes to the home page, with the space open after a good join. */
  onDone: (space?: string) => void;
}

/** Joins the space of an invite link (ADR-0147). */
export function JoinSpace({ client, space, code, onDone }: JoinSpaceProps) {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    client.join(space, code).then(() => active && onDone(space), (e: unknown) => active && setError(whyNot(e)));
    return () => void (active = false);
  }, [client, space, code, onDone]);
  if (!error) return null;
  return (
    <main className="signed-out" data-testid="space-refused">
      <p role="alert">{error}</p>
      <button type="button" onClick={() => onDone()}>See your boards</button>
    </main>
  );
}
