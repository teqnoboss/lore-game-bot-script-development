import { describe, it, expect } from 'vitest'
import { FormattedString } from '@grammyjs/parse-mode'
import { renderEntities, runInSandbox } from './sandbox.mjs'

// A script whose default export returns fmt`<body>`
const returning = (body: string) => `export default async function (api: any) {\n    return fmt\`${body}\`\n}\n`

const textOf = (source: string, args?: string[]) => runInSandbox(source, args ? { args } : {}).result.text

describe('sandbox', () => {
    it('runs a good script and returns its FormattedString', () => {
        const { result, warnings } = runInSandbox(returning('${b}${api.user.info.fullName}${b} ${api.args.content.length}'))

        expect(result).toBeInstanceOf(FormattedString)
        expect(result.text).toBe('alice [B5] 0')
        expect(renderEntities(result.text, result.entities)).toBe('<bold>alice [B5]</bold> 0')
        expect(warnings).toEqual([])
    })

    it('passes the arguments as args.content', () => {
        expect(textOf(returning(`\${api.args.content.join('+')}`), ['a', 'b'])).toBe('a+b')
    })

    it('removes top-level imports with a warning, the globals serving instead', () => {
        const source = `import { fmt, b } from '@grammyjs/parse-mode'\n${returning('${b}ok${b}')}`
        const { result, warnings } = runInSandbox(source)

        expect(result.text).toBe('ok')
        expect(warnings).toHaveLength(1)
        expect(warnings[0]).toMatch(/line 1: .*require is not a function/)
    })

    it('has a trimmed, frozen Math', () => {
        expect(textOf(returning('${Object.keys(Math).join(" ")} ${Object.isFrozen(Math)}')))
            .toBe('abs ceil floor max min pow random round sqrt E PI true')
        expect(() => runInSandbox(returning('${Math.log(2)}'))).toThrow('Math.log is not a function')
    })

    it('has no timers, fetch, URL and the like', () => {
        const names = ['setTimeout', 'queueMicrotask', 'fetch', 'URL', 'crypto', 'performance', 'TextEncoder', 'TextDecoder', 'atob', 'btoa', 'structuredClone']
        const source = returning(`\${[${names.map((name) => `typeof ${name}`).join(', ')}].join(' ')}`)

        expect(textOf(source)).toBe(names.map(() => 'undefined').join(' '))
        expect(() => runInSandbox(returning('${setTimeout(() => {}, 1)}'))).toThrow('setTimeout is not defined')
    })

    it('hides globalThis, eval and Function', () => {
        expect(textOf(returning('${typeof globalThis}'))).toBe('undefined')
        expect(() => runInSandbox(returning('${eval("1")}'))).toThrow('eval is not a function')
        expect(() => runInSandbox(returning('${new Function("return 1")()}'))).toThrow('Function is not a constructor')
        expect(textOf(returning('${typeof JSON.rawJSON} ${typeof Intl.DateTimeFormat} ${typeof WebAssembly}'))).toBe('undefined function object')
    })

    it('passes the api as plain objects from another realm', () => {
        const source = returning('${api.user.info.registeredAt instanceof Date} ${api.user.info.registeredAt.getTime() > 0} ${Array.isArray(api.args.content)}')

        expect(textOf(source)).toBe('false true true')
    })

    it('starts the clock at now, and lets it advance', () => {
        const now = new Date('2026-07-01T10:00:00Z')
        const source = returning('${Date.now()} ${new Date().getTime()} ${Date.parse(Date())}')

        for (const start of [now, now.getTime()]) {
            const times = runInSandbox(source, { now: start }).result.text.split(' ').map(Number)
            for (const time of times) {
                expect(time).toBeGreaterThanOrEqual(now.getTime())
                expect(time).toBeLessThan(now.getTime() + 5_000)
            }
        }

        const waiting = returning('${(() => { const start = Date.now(); while (Date.now() < start + 20); return new Date().getTime() - start })()}')
        expect(Number(runInSandbox(waiting, { now }).result.text)).toBeGreaterThanOrEqual(20)
    })

    it('starts the argument-less Intl formats at now too', () => {
        const source = returning('${new Intl.DateTimeFormat("sv-SE").format()} ${new Intl.DateTimeFormat("sv-SE").formatToParts().map((part) => part.value).join("")}')

        expect(runInSandbox(source, { now: new Date('2026-07-01T10:00:00Z') }).result.text).toBe('2026-07-01 2026-07-01')
    })

    it('leaves the rest of Date as it is when given now', () => {
        const source = `export default async function (api: any) {
            class Day extends Date {}
            const at = new Date(Date.UTC(2026, 6, 1, 10))
            return fmt\`\${JSON.stringify([
                at.toISOString(),
                new Date(0).getTime(), new Date(at).getTime() === at.getTime(), Date.UTC(1970, 0, 2), Date.parse('1970-01-01T00:00:01Z'),
                new Date() instanceof Date, new Date().constructor === Date, new Day() instanceof Day, new Day(7).getTime(),
                Date.name, Date.length, typeof Date(), Date.now.name,
                new Intl.DateTimeFormat('it-IT', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Rome' }).format(at),
                api.user.info.registeredAt instanceof Date, api.user.info.registeredAt.toISOString(),
            ])}\`
        }`
        const plain = runInSandbox(source).result.text

        expect(runInSandbox(source, { now: 0 }).result.text).toBe(plain)
        expect(JSON.parse(plain)).toEqual([
            '2026-07-01T10:00:00.000Z',
            0, true, 86_400_000, 1000,
            true, true, true, 7,
            'Date', 7, 'string', 'now',
            '01/07/26, 12:00',
            false, '2025-03-14T09:26:53.000Z',
        ])
    })

    it('refuses a plain string', () => {
        expect(() => runInSandbox('export default async function () { return "hello" }'))
            .toThrow(/plain string, not a FormattedString/)
    })

    it('refuses a text over 4096 characters', () => {
        expect(textOf(returning('${"x".repeat(4096)}'))).toHaveLength(4096)
        expect(() => runInSandbox(returning('${"x".repeat(4097)}'))).toThrow(/4097 characters, over Telegram's 4096/)
    })

    it('refuses a script over 3,000,000 bytes', () => {
        expect(() => runInSandbox(`// ${'x'.repeat(3_000_000)}\n${returning('ok')}`)).toThrow(/over the bot's 3,000,000/)
    })

    it('reports a script that throws', () => {
        expect(() => runInSandbox('export default async function () { throw new RangeError("boom") }'))
            .toThrow('The script failed: RangeError: boom')
    })

    // Costs the full 5 s: the work after an await counts too
    it('stops a script after 5 s of work', () => {
        expect(() => runInSandbox('export default async function () { await null; for (;;) {} }'))
            .toThrow('Script timeout (5s)')
    }, 15_000)
})
