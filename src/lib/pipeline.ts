/** The item lanes on the pipeline board, in order. Items in other statuses (in stock, sold, parted out…) stay off the board. */
export const ITEM_LANES = ["received", "testing"] as const;
export type ItemLane = (typeof ITEM_LANES)[number];

/** Where an item goes when it leaves the board. Shown as drop targets with a count, never as lanes of cards. */
export const DONE_TARGETS = ["in_stock", "for_parts"] as const;
export type DoneTarget = (typeof DONE_TARGETS)[number];

/** Every status the board can move an item to. */
export const MOVE_TARGETS = [...ITEM_LANES, ...DONE_TARGETS] as const;
export type MoveTarget = (typeof MOVE_TARGETS)[number];
