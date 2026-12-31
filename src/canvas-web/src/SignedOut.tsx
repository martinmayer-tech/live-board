import { useState } from "react";
import { isShared, setShared } from "./shared-computer.ts";

/** The page before a sign-in. */
export function SignedOut({ startedElsewhere, signIn }: { startedElsewhere: boolean; signIn: () => void }) {
  const [shared, setChoice] = useState(() => isShared(() => localStorage));
  const choose = (next: boolean) => {
    // A browser that can't keep the choice shows it as it still is.
    if (setShared(() => localStorage, next)) setChoice(next);
  };
  return (
    <div className="signed-out">
      <h1>Live Board</h1>
      {startedElsewhere && (
        <p data-testid="started-elsewhere" role="status">
          You started to sign in from another tab. Go back to that tab to open your board, or sign in here.
        </p>
      )}
      <button type="button" data-testid="sign-in" onClick={signIn}>
        Sign in
      </button>
      <label className="shared-computer">
        <input type="checkbox" data-testid="shared-computer" checked={shared} onChange={(e) => choose(e.target.checked)} />
        <span>
          Other people use this computer too
          <small>Your boards stay on the server only, and each sign-in asks for a password. Sign out when you finish.</small>
        </span>
      </label>
    </div>
  );
}
