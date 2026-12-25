// The project has no Node types
// @ts-ignore
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
// @ts-ignore
import { tmpdir } from 'node:os'
// @ts-ignore
import { join } from 'node:path'
import { afterAll, beforeAll, describe, it, expect } from 'vitest'
import { defaultApi } from './sandbox.mjs'
import { createSession, parseCommand } from './sandbox-session.mjs'

const ITEM = 'La Macchina della Fusione 🥔'

describe('parseCommand', () => {
    it('reads /usa as the bot does', () => {
        expect(parseCommand('/usa fusione # a  b 🔥', ITEM)).toEqual({ args: ['a', 'b', '🔥'] })
        expect(parseCommand('/usa@LoreGameBot fusione #a', ITEM)).toEqual({ args: ['a'] })
        expect(parseCommand('/usa fusione # a # b', ITEM)).toEqual({ args: ['a', '#', 'b'] })
    })

    it('takes no # and an empty one as no arguments', () => {
        expect(parseCommand('/usa fusione', ITEM)).toEqual({ args: [] })
        expect(parseCommand('/usa fusione #  ', ITEM)).toEqual({ args: [] })
    })

    it('matches the item by parts of its name, in any case and order', () => {
        expect(parseCommand('/usa FUS macc 🥔', ITEM)).toEqual({ args: [] })
        expect(parseCommand('/usa fusione fredda # a', ITEM)).toEqual({ problem: `"fusione fredda" does not match the item, "${ITEM}"` })
        expect(parseCommand('/usa # a', ITEM).problem).toContain('Name the item')
    })

    it('takes any other line as the arguments', () => {
        expect(parseCommand('a b', ITEM)).toEqual({ args: ['a', 'b'] })
        expect(parseCommand('', ITEM)).toEqual({ args: [] })
        expect(parseCommand('/usare', ITEM)).toEqual({ args: ['/usare'] })
    })
})

describe('createSession', () => {
    let folder: string
    let file: string
    beforeAll(() => {
        folder = mkdtempSync(join(tmpdir(), 'sandbox-session-test-'))
        file = join(folder, 'script.ts')
    })
    afterAll(() => rmSync(folder, { recursive: true }))

    const returning = (body: string) => `import { fmt } from '@grammyjs/parse-mode'\nexport default async function (api: any) { return fmt\`${body}\` }`
    const textOf = (run: ReturnType<ReturnType<typeof createSession>['run']>) => run.problem ?? run.result.text

    it('reads the script anew at each use, and gives each warning once', () => {
        writeFileSync(file, returning('one ${api.args.content.join("+")}'))
        const session = createSession({ file, api: defaultApi })
        const first = session.run(['a'])
        const second = session.use('/usa fusione # a b')
        expect([textOf(first), textOf(second)]).toEqual(['one a', 'one a+b'])
        expect(first).toHaveProperty('warnings.length', 1)
        expect(second).toHaveProperty('warnings.length', 0)

        writeFileSync(file, returning('two'))
        expect(textOf(session.use(''))).toBe('two')
        writeFileSync(file, returning('${nothing}'))
        expect(textOf(session.use(''))).toBe('The script failed: ReferenceError: nothing is not defined')
    })

    it('keeps the clock running between uses', async () => {
        writeFileSync(file, returning('${Date.now()}'))
        const at = Date.UTC(2026, 6, 1, 10)
        const session = createSession({ file, api: defaultApi, at })
        await new Promise((resolve) => setTimeout(resolve, 30))

        expect(session.summary()).toContain('used by alice [B5] at 2026-07-01 12:00 (Europe/Rome)')
        expect(Number(textOf(session.run([]))) - at).toBeGreaterThanOrEqual(25)
    })

    it('can change the user', () => {
        writeFileSync(file, returning('${api.user.info.username} ${api.user.info.fullName}'))
        const session = createSession({ file, api: defaultApi })
        session.setUser('bob')

        expect(textOf(session.run([]))).toBe('bob bob [B5]')
        expect(session.summary()).toContain('used by bob [B5] at')
        expect(session.summary('nobody')).toContain('used by nobody at')
    })

    it('needs a script', () => {
        expect(() => createSession({ file: join(folder, 'none.ts'), api: defaultApi })).toThrow(/^There is no file .*none\.ts$/)
    })
})
