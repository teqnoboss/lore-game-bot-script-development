/** An epoch time as `YYYY-MM-DD HH:MM` on the clocks of Rome */
export declare function formatRomeTime(time: number): string

/**
 * The epoch time of a `YYYY-MM-DD HH:MM` on the clocks of Rome, or an Error if they never
 * show it. An hour that comes twice, when summer time ends, is the first of the two.
 */
export declare function parseRomeTime(text: string): number
