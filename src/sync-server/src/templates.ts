/** The most templates of one person. */
export const MAX_TEMPLATES = 30;
/** The most characters in the board file of one template, with its pictures. */
export const MAX_TEMPLATE_LENGTH = 5 * 1024 * 1024;

export interface TemplateEntry {
  id: string;
  name: string;
  createdAt: Date;
}

/** The templates that each person keeps for themselves. `sync-server` alone reads and writes them (ADR-0139). */
export interface TemplateStore {
  /** The templates of a person, by name, without their files. */
  list(userId: string): Promise<TemplateEntry[]>;
  /** Keeps a template. False means that the person has too many. */
  add(userId: string, id: string, name: string, file: string): Promise<boolean>;
  file(userId: string, id: string): Promise<string | undefined>;
  /** False means that the person has no such template. */
  remove(userId: string, id: string): Promise<boolean>;
}

/** The templates of a server without a database. A restart loses them, as it loses the boards. */
export function createMemoryTemplates(): TemplateStore {
  const all = new Map<string, TemplateEntry & { userId: string; file: string }>();
  const own = (userId: string, id: string) => {
    const found = all.get(id);
    return found?.userId === userId ? found : undefined;
  };
  const of = (userId: string) => [...all.values()].filter((template) => template.userId === userId);
  return {
    list: (userId) => Promise.resolve(of(userId).sort((a, b) => a.name.localeCompare(b.name)).map(({ id, name, createdAt }) => ({ id, name, createdAt }))),
    add(userId, id, name, file) {
      if (of(userId).length >= MAX_TEMPLATES) return Promise.resolve(false);
      all.set(id, { id, userId, name, file, createdAt: new Date() });
      return Promise.resolve(true);
    },
    file: (userId, id) => Promise.resolve(own(userId, id)?.file),
    remove: (userId, id) => Promise.resolve(own(userId, id) !== undefined && all.delete(id)),
  };
}
