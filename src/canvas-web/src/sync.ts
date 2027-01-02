import { HocuspocusProvider, WebSocketStatus } from "@hocuspocus/provider";
import { useSyncExternalStore } from "react";
import { IndexeddbPersistence } from "y-indexeddb";
import { listElements, listNotes, reapplyNotes, type BoardElement, type Note } from "board-model";
import { offlineCopyName } from "./offline-copy.ts";
import * as Y from "yjs";
import { BOARD_RESET, createRefusal, ROLE_CHANGED, signsOut, TOKEN_EXPIRED, type Refusal } from "./notices.ts";
import { restorePresenceOnReturn } from "./presence-return.ts";
import { syncUrlFrom } from "./settings.ts";
import { createViewOnlyMark } from "./view-only.ts";

export interface Sync {
  doc: Y.Doc;
  provider: HocuspocusProvider;
  /** The server's refusal of this board, if any (ADR-0020). */
  refusal: Refusal;
  /** True while the person may only look at this board (ADR-0121). */
  viewOnly: () => boolean;
  subscribeViewOnly: (listener: () => void) => () => void;
  /** Notes reapplied after a history reset, or null until they are applied (req-002 stale-client recovery). */
  reapplied: () => number | null;
  subscribeReapplied: (listener: () => void) => () => void;
  /** Runs `flush` before the document closes, so pending local edits land first (ADR-0055). Returns a remover. */
  beforeDestroy: (flush: () => void) => () => void;
  destroy: () => void;
}

function syncUrl(): string {
  return syncUrlFrom(import.meta.env.VITE_SYNC_URL, location.hostname);
}

/**
 * Creates the replica Y.Doc, keeps its offline copy in IndexedDB, and connects it
 * to the sync server under the Board name (ADR-0006).
 */
export interface SyncAuth {
  /** Returns the current access token. */
  token: () => Promise<string>;
  /** Runs when sync-server refuses the token. */
  onRefused: () => void;
  /** Runs `listener` after each token renewal, and returns a remover (ADR-0092). */
  onRenewed?: (listener: () => void) => () => void;
  /** The signed-in account's subject, which names its offline copy (ADR-0049). */
  subject: string;
  /** True on a shared computer, where no board may stay behind (ADR-0134). */
  keepsNoCopy?: boolean;
  /** The name that others read on a comment. */
  name?: string;
  /** True for a person who came through an open link, with no account (ADR-0143). */
  guest?: boolean;
}

/** An item as it was before a reset, which the page writes back. */
export type PendingItem = Note | BoardElement;

/** Every note and element of the board. */
function allItems(doc: Y.Doc): PendingItem[] {
  return [...listNotes(doc), ...listElements(doc)];
}

/** The items this browser still has to send: all of them when the copy is unsynced, none otherwise. */
export function pendingNotes(doc: Y.Doc, state: { isSynced: boolean; unsyncedChanges: number }): PendingItem[] {
  if (state.isSynced && state.unsyncedChanges === 0) return [];
  return allItems(doc);
}

/** Writes the pending items back into the board, and returns how many changed. The origin keeps them out of undo. */
export function applyPending(doc: Y.Doc, pending: PendingItem[]): number {
  return doc.transact(() => reapplyNotes(doc, pending), "reapply");
}

// The wait before a page asks again for a board that is mid-reset.
const RESET_RETRY_MS = 1000;

/**
 * Sends each renewed token over the open socket, so the server moves its expiry and the board stays (ADR-0092).
 * A renewal before the server accepts the socket waits for that. Returns a remover.
 */
function sendRenewedTokens(provider: HocuspocusProvider, auth: SyncAuth): () => void {
  let stopped = false;
  let due = false;
  const send = async () => {
    due = !provider.isAuthenticated;
    if (due) return;
    // The provider would send an empty token, and the server would close the socket.
    const token = await auth.token().catch(() => "");
    if (token && !stopped && provider.isAuthenticated) await provider.sendToken();
  };
  provider.on("authenticated", () => {
    if (due) void send();
  });
  const unsubscribe = auth.onRenewed?.(() => void send());
  return () => {
    stopped = true;
    unsubscribe?.();
  };
}

export function createSync(
  boardName: string,
  auth?: SyncAuth,
  recovery?: { pending?: PendingItem[]; onReset?: (pending: PendingItem[]) => void; onRenew?: (pending: PendingItem[]) => void },
): Sync {
  const doc = new Y.Doc();
  const copyName = offlineCopyName(boardName, auth?.subject);
  const shared = auth?.keepsNoCopy === true;
  const offlineCopy = shared ? null : new IndexeddbPersistence(copyName, doc);
  const clearCopy = () => offlineCopy?.clearData() ?? Promise.resolve();
  const mark = createViewOnlyMark(() => (shared ? sessionStorage : localStorage), copyName);
  let viewOnly = mark.get();
  const viewListeners = new Set<() => void>();
  const refusal = createRefusal();
  let resetHandled = false;
  let resetRetry: ReturnType<typeof setTimeout> | undefined;
  let reappliedCount: number | null = recovery?.pending?.length ? null : 0;
  const reappliedListeners = new Set<() => void>();
  const setReapplied = (count: number) => {
    reappliedCount = count;
    for (const listener of reappliedListeners) listener();
  };
  const provider = new HocuspocusProvider({
    url: syncUrl(),
    name: boardName,
    document: doc,
    onClose: (data) => {
      refusal.onClose(data);
      const action = closeRecovery(data.event.reason);
      if (action && !resetHandled) {
        resetHandled = true;
        // A change of role drops what the server didn't take, since a viewer may not send it.
        const pending = action.kind === "role" ? [] : pendingNotes(doc, { isSynced: provider.isSynced, unsyncedChanges: provider.unsyncedChanges });
        const next = action.kind === "reset" ? recovery?.onReset : recovery?.onRenew;
        if (action.clearOfflineCopy) void clearCopy().finally(() => next?.(pending));
        else next?.(pending);
      }
    },
    onAuthenticationFailed: (data) => {
      if (data.reason === BOARD_RESET) {
        // The server refuses the board until its old history unloads, so the page tries again soon.
        if (!resetHandled) {
          resetHandled = true;
          const pending = recovery?.pending?.length ? recovery.pending : allItems(doc);
          resetRetry = setTimeout(() => void clearCopy().finally(() => recovery?.onReset?.(pending)), RESET_RETRY_MS);
        }
        return;
      }
      refusal.onAuthenticationFailed(data);
      if (signsOut(data.reason)) auth?.onRefused();
    },
    ...(auth ? { token: auth.token } : {}),
  });
  if (recovery?.pending?.length) {
    const pending = recovery.pending;
    let applied = false;
    provider.on("synced", () => {
      if (applied) return;
      applied = true;
      setReapplied(applyPending(doc, pending));
    });
  }
  provider.on("authenticated", () => {
    const next = provider.authorizedScope === "readonly";
    if (next === viewOnly) return;
    viewOnly = next;
    const kept = mark.set(next);
    for (const listener of viewListeners) listener();
    // The page of a new viewer can hold what they wrote while away, which nobody else will ever see.
    if (!next || !kept || resetHandled || allItems(doc).length === 0) return;
    resetHandled = true;
    void clearCopy().finally(() => recovery?.onRenew?.([]));
  });
  const stopRenewals = auth ? sendRenewedTokens(provider, auth) : () => {};
  // The provider's pagehide removes the own presence, so a return from the cache restores it (ADR-0032).
  const stopReturn = provider.awareness && typeof window !== "undefined" ? restorePresenceOnReturn(provider.awareness, window) : () => {};
  // With no copy here, what the server doesn't have yet goes with the page, so the browser asks first.
  const askBeforeClose = (event: Event) => {
    if (provider.unsyncedChanges > 0) event.preventDefault();
  };
  if (shared) window.addEventListener("beforeunload", askBeforeClose);
  const flushes = new Set<() => void>();
  return {
    doc,
    provider,
    refusal,
    viewOnly: () => viewOnly,
    subscribeViewOnly: (listener) => {
      viewListeners.add(listener);
      return () => viewListeners.delete(listener);
    },
    reapplied: () => reappliedCount,
    subscribeReapplied: (listener) => {
      reappliedListeners.add(listener);
      return () => reappliedListeners.delete(listener);
    },
    beforeDestroy: (flush) => {
      flushes.add(flush);
      return () => flushes.delete(flush);
    },
    destroy: () => {
      for (const flush of flushes) {
        try {
          flush();
        } catch {
          // One failing flush must not keep the board open.
        }
      }
      flushes.clear();
      clearTimeout(resetRetry);
      stopRenewals();
      stopReturn();
      if (shared) window.removeEventListener("beforeunload", askBeforeClose);
      provider.destroy();
      void offlineCopy?.destroy();
      doc.destroy();
    },
  };
}

/** The refusal reason of this board page, updated when the server refuses it. */
export function useRefusal(refusal: Refusal): string | null {
  return useSyncExternalStore(refusal.subscribe, refusal.reason);
}

/** Connection status of the provider, updated on every status event. */
export function useConnectionStatus(provider: HocuspocusProvider): WebSocketStatus {
  const socket = provider.configuration.websocketProvider;
  return useSyncExternalStore(
    (onChange) => {
      provider.on("status", onChange);
      return () => provider.off("status", onChange);
    },
    () => socket.status,
  );
}

/**
 * What the page does when the server closes its board (ADR-0078, ADR-0083).
 * A reset clears the offline copy, because its history is gone. An expired token keeps it.
 * A new role clears it too, because a viewer may not send what it still holds (ADR-0121).
 * Each builds a new provider, which asks for a fresh token.
 */
export function closeRecovery(reason: string | undefined): { clearOfflineCopy: boolean; kind: "reset" | "renew" | "role" } | null {
  if (reason === BOARD_RESET) return { clearOfflineCopy: true, kind: "reset" };
  if (reason === ROLE_CHANGED) return { clearOfflineCopy: true, kind: "role" };
  if (reason === TOKEN_EXPIRED) return { clearOfflineCopy: false, kind: "renew" };
  return null;
}
