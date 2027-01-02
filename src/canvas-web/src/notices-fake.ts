import type { NoticeClient } from "./board-notices.ts";

/** A server with no news, for tests. */
export const fakeNotices = (own: Partial<NoticeClient> = {}): NoticeClient => ({
  list: () => Promise.resolve([]),
  clear: () => Promise.resolve(),
  mail: () => Promise.resolve({ on: false }),
  chooseMail: () => Promise.resolve(),
  follows: () => Promise.resolve(false),
  follow: () => Promise.resolve(),
  work: () => Promise.resolve([]),
  ...own,
});
