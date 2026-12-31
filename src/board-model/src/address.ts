/** The text of a board id in a pattern, for a path or a name that holds one. */
export const BOARD_ID = "[a-z0-9-]{1,64}";
export const BOARD_ID_PATTERN = new RegExp(`^${BOARD_ID}$`);
/** The text of the id of an object or a comment in a pattern. */
export const ITEM_ID = "[A-Za-z0-9_-]{1,64}";
export const ID_PATTERN = new RegExp(`^${ITEM_ID}$`);
/** How many objects one call of an agent can add or change (ADR-0122). */
export const MAX_ITEMS_PER_CALL = 1000;
/** How many it can delete. The ids travel in the address, which Node caps at 16 KiB with the headers. */
export const MAX_DELETES_PER_CALL = 200;
/** Largest absolute world coordinate a cursor or note may hold (ADR-0084). */
export const POSITION_LIMIT = 1e9;
