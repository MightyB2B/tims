/** Kinds of location. Kept free of imports so client forms can use them too. */

/** Places stay put (rooms, shelving); boxes move and can sit anywhere, including inside another box. */
export const PLACE_KINDS = ["room", "shelving", "shelf", "drawer", "other"] as const;
export const BOX_KINDS = ["box", "bin", "tote", "bag"] as const;
export const LOCATION_KINDS = [...PLACE_KINDS, ...BOX_KINDS] as const;
/** rows: drawn as a shelving unit, N to a row with a board under each. loose: a simple pile of cards. */
export const LOCATION_LAYOUTS = ["loose", "rows"] as const;

export type LocationKind = (typeof LOCATION_KINDS)[number];
export type LocationLayout = (typeof LOCATION_LAYOUTS)[number];
