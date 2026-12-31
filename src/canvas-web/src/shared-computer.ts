const KEY = "live-board:shared-computer";
type Keep = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * Whether other people use this browser too (ADR-0134). It lasts past the tab, so the next person finds it on.
 * The page then keeps no board here, and each sign-in asks for a password.
 */
export function isShared(open: () => Keep): boolean {
  try {
    return open().getItem(KEY) !== null;
  } catch {
    return false;
  }
}

/** Returns whether the browser kept the choice. */
export function setShared(open: () => Keep, shared: boolean): boolean {
  try {
    if (shared) open().setItem(KEY, "1");
    else open().removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}
