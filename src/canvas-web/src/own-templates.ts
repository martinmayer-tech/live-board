import { createApiCall, TokenApiError, type FetchFn } from "./agent-tokens.ts";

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
}

const PATH = "/api/v1/templates";
const WHY_NOT: Readonly<Record<string, string>> = {
  "too-many-templates": "You have 30 templates. Delete one of them first.",
  "body-too-large": "This is too large for a template. Choose fewer objects or smaller pictures.",
  "invalid-request": "This is too large for a template. Choose fewer objects or smaller pictures.",
};

/** What went wrong with a new template, in words for the person. */
export const whyNotKept = (error: unknown): string => (error instanceof TokenApiError && WHY_NOT[error.code]) || "That didn't work. Try again soon.";

export function createTemplateClient(base: string, accessToken: () => Promise<string>, fetchFn?: FetchFn): TemplateClient {
  const call = createApiCall(base, accessToken, fetchFn);
  return {
    async list() {
      return ((await (await call(PATH, "GET")).json()) as { templates: OwnTemplate[] }).templates;
    },
    async add(name, file) {
      await call(PATH, "POST", { name, file });
    },
    async file(id) {
      return ((await (await call(`${PATH}/${id}`, "GET")).json()) as { file: string }).file;
    },
    async remove(id) {
      await call(`${PATH}/${id}`, "DELETE");
    },
  };
}
