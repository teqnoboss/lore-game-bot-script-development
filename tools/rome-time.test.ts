import { describe, it, expect } from 'vitest'
import { formatRomeTime, parseRomeTime } from './rome-time.mjs'

describe('parseRomeTime', () => {
    const utc = (text: string) => new Date(parseRomeTime(text)).toISOString()

    it('follows winter and summer time', () => {
        expect(utc('2026-01-15 12:00')).toBe('2026-01-15T11:00:00.000Z')
        expect(utc('2026-07-15 12:00')).toBe('2026-07-15T10:00:00.000Z')
        expect(utc('2026-07-15 00:30')).toBe('2026-07-14T22:30:00.000Z')
    })

    it('is right on both sides of the changes', () => {
        expect(utc('2026-03-29 01:59')).toBe('2026-03-29T00:59:00.000Z')
        expect(utc('2026-03-29 03:00')).toBe('2026-03-29T01:00:00.000Z')
        expect(utc('2026-10-25 01:59')).toBe('2026-10-24T23:59:00.000Z')
        expect(utc('2026-10-25 02:30')).toBe('2026-10-25T00:30:00.000Z')
        expect(utc('2026-10-25 03:00')).toBe('2026-10-25T02:00:00.000Z')
    })

    it('refuses what the clocks never show', () => {
        for (const text of ['2026-03-29 02:30', '2026-02-30 12:00', '2026-01-15 24:00', '2026-01-15', 'tomorrow']) {
            expect(() => parseRomeTime(text)).toThrow(`"${text}" is not a time in Europe/Rome`)
        }
    })

    it('is undone by formatRomeTime', () => {
        expect(formatRomeTime(parseRomeTime('2026-07-15 00:05'))).toBe('2026-07-15 00:05')
    })
})
