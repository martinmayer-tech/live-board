import type { WalkTrack } from "board-model";
import { createApiCall, type FetchFn } from "./agent-tokens.ts";
import { boardIdOf } from "./board-name.ts";

/** A recorded walk, as the list of a board names it (ADR-0146). */
export interface Walk {
  id: string;
  title: string;
  author: string;
  ms: number;
  hasSound: boolean;
  createdAt: string;
  mayDelete: boolean;
}

/** Calls the routes for the recorded walks of one board. */
export function createWalkClient(base: string, boardName: string, accessToken: (() => Promise<string>) | undefined, fetchFn: FetchFn = (url, init) => fetch(url, init)) {
  const call = createApiCall(base, accessToken, fetchFn);
  const walks = `/api/v1/boards/${boardIdOf(boardName)}/walks`;
  return {
    async list(): Promise<Walk[]> {
      return ((await (await call(walks, "GET")).json()) as { walks: Walk[] }).walks;
    },
    /** Keeps a walk, and returns its id. */
    async add(title: string, track: WalkTrack): Promise<string> {
      return ((await (await call(walks, "POST", { title, track })).json()) as { id: string }).id;
    },
    async addSound(id: string, sound: Blob): Promise<void> {
      const response = await fetchFn(`${base}${walks}/${id}/sound`, { method: "POST", headers: accessToken ? { Authorization: `Bearer ${await accessToken()}` } : {}, body: sound });
      if (!response.ok) throw new Error(`The server refused the sound with ${response.status}`);
    },
    async track(id: string): Promise<unknown> {
      return ((await (await call(`${walks}/${id}`, "GET")).json()) as { track: unknown }).track;
    },
    async sound(id: string): Promise<ArrayBuffer> {
      return (await call(`${walks}/${id}/sound`, "GET")).arrayBuffer();
    },
    async remove(id: string): Promise<void> {
      await call(`${walks}/${id}`, "DELETE");
    },
  };
}

export type WalkClient = ReturnType<typeof createWalkClient>;
