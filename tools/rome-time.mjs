// The bot's clock: times as the clocks of Rome show them, `YYYY-MM-DD HH:MM`, whatever the
// time zone of the computer.

import { TIME_ZONE } from './sandbox.mjs'

const romeFormat = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
})

/** An epoch time as `YYYY-MM-DD HH:MM` on the clocks of Rome */
export function formatRomeTime(time) {
    const parts = Object.fromEntries(romeFormat.formatToParts(time).map(({ type, value }) => [type, value]))
    return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`
}

/**
 * The epoch time of a `YYYY-MM-DD HH:MM` on the clocks of Rome, or an Error if they never
 * show it. An hour that comes twice, when summer time ends, is the first of the two.
 */
export function parseRomeTime(text) {
    const match = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)$/.exec(text)
    if (match) {
        const [year, month, day, hour, minute] = match.slice(1).map(Number)
        for (const hoursFromUtc of [2, 1]) {
            const time = Date.UTC(year, month - 1, day, hour - hoursFromUtc, minute)
            if (formatRomeTime(time) === text) return time
        }
    }
    throw new Error(`"${text}" is not a time in ${TIME_ZONE}, written as YYYY-MM-DD HH:MM`)
}
