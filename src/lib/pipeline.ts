/** The item lanes on the pipeline board, in order. Items in other statuses (sold, parted out…) stay off the board. */
export const ITEM_LANES = ["received", "testing", "in_stock", "for_parts"] as const;
export type ItemLane = (typeof ITEM_LANES)[number];
