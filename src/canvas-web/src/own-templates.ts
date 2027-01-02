import { createApiCall, TokenApiError, type FetchFn } from "./agent-tokens.ts";
import type { SpaceEntry } from "./home-client.ts";

/** A template that the person kept, as `GET /api/v1/templates` lists it (ADR-0139). */
export interface OwnTemplate {
  id: string;
  name: string;
  createdAt: string;
}

export interface TemplateClient {
  list(): Promise<OwnTemplate[]>;
  add(name: string, file: string): Promise<void>;
  /** The board file of a template. */
  file(id: string): Promise<string>;
  remove(id: string): Promise<void>;
  /** The same calls for the templates of a space (ADR-0147). */
  ofSpace(space: string): TemplateClient;
  /** The spaces that the person is in. */
  spaces(): Promise<SpaceEntry[]>;
}

const WHY_NOT: Readonly<Record<string, string>> = {
  "too-many-templates": "There are 30 templates here. Delete one of them first.",
  "read-only": "Your role in this space doesn't allow it.",
  "body-too-large": "This is too large for a template. Choose fewer objects or smaller pictures.",
  "invalid-request": "This is too large for a template. Choose fewer objects or smaller pictures.",
};

/** What went wrong with a new template, in words for the person. */
export const whyNotKept = (error: unknown): string => (error instanceof TokenApiError && WHY_NOT[error.code]) || "That didn't work. Try again soon.";

export function createTemplateClient(base: string, accessToken: () => Promise<string>, fetchFn?: FetchFn): TemplateClient {
  return clientAt("/api/v1/templates", createApiCall(base, accessToken, fetchFn));
}

function clientAt(path: string, call: ReturnType<typeof createApiCall>): TemplateClient {
  return {
    async list() {
      return ((await (await call(path, "GET")).json()) as { templates: OwnTemplate[] }).templates;
    },
    async add(name, file) {
      await call(path, "POST", { name, file });
    },
    async file(id) {
      return ((await (await call(`${path}/${id}`, "GET")).json()) as { file: string }).file;
    },
    async remove(id) {
      await call(`${path}/${id}`, "DELETE");
    },
    ofSpace: (space) => clientAt(`/api/v1/spaces/${space}/templates`, call),
    async spaces() {
      return ((await (await call("/api/v1/spaces", "GET")).json()) as { spaces: SpaceEntry[] }).spaces;
    },
  };
}
