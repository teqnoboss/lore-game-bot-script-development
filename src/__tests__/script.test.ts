import { describe, it, expect } from 'vitest'
import script from '../script'
import { FormattedString } from '@grammyjs/parse-mode'
import { LoreScriptApi, LoreScriptItem, LoreScriptUser } from 'lore-game-bot-script-api'
import { LIMITS, renderEntities, runFileInSandbox } from '../../tools/sandbox.mjs'

const scriptFile = new URL('../script.ts', import.meta.url)

// The bot passes plain objects, not the package's classes, in these shapes (see SANDBOX.md)
const item: LoreScriptItem = {
    name: 'la macchina della fusione',
}

const user: LoreScriptUser = {
    info: {
        username: 'alice',
        fullName: 'alice [B5]',
        registeredAt: new Date('2025-03-14T09:26:53Z'),
        bannedUntil: null,
        lastLoreAt: new Date('2025-11-30T18:05:00Z')
    },
    progression: {
        level: 5,
        powerLevel: 1255
    },
    faction: {
        name: 'Bene',
    },
    travel: {
        currentSeasonName: `L'inferno 🔥`,
    },
    company: {
        name: 'la FRODE sviluppata della galassia',
    }
}

const companylessUser: LoreScriptUser = {
    info: {
        username: 'bob',
        fullName: 'bob [N12]',
        registeredAt: new Date('2024-10-02T21:40:11Z'),
        bannedUntil: null,
        lastLoreAt: new Date('2025-12-01T07:12:30Z')
    },
    progression: {
        level: 12,
        powerLevel: 8730
    },
    faction: {
        name: 'Neutrale',
    },
    travel: {
        currentSeasonName: `L'inferno 🔥`,
    },
    company: {}
}

const makeApi = (user: LoreScriptUser, content: (string | undefined)[]): LoreScriptApi => ({
    item,
    user,
    args: { content },
})

const expectFormattedString = (result: FormattedString) => {
    expect(result).toBeInstanceOf(FormattedString)
    expect(result.text).toBeDefined()
    expect(result.entities).toBeDefined()
}

describe('script', () => {
    it('exports a default function', () => {
        expect(script).toBeDefined()
        expect(typeof script).toBe('function')
    })

    it('runs with no arguments', async () => {
        expectFormattedString(await script(makeApi(user, [])))
    })

    it('runs with arguments', async () => {
        expectFormattedString(await script(makeApi(user, ['arg1', 'arg2'])))
    })

    it('runs with undefined arguments', async () => {
        expectFormattedString(await script(makeApi(user, [undefined, undefined, undefined, undefined, undefined, undefined])))
    })

    it('runs for companyless user', async () => {
        expectFormattedString(await script(makeApi(companylessUser, ['arg1', 'arg2'])))
    })

    it('runs for banned user', async () => {
        const banned: LoreScriptUser = { ...user, info: { ...user.info, bannedUntil: new Date('2026-01-01T00:00:00Z') } }

        expectFormattedString(await script(makeApi(banned, ['arg1', 'arg2'])))
    })

    it('runs for user with no lore history', async () => {
        const newcomer: LoreScriptUser = {
            ...user,
            info: { ...user.info, fullName: 'alice [M1]', lastLoreAt: null },
            progression: { level: 1, powerLevel: 1000 },
            faction: { name: 'Male' },
        }

        expectFormattedString(await script(makeApi(newcomer, ['arg1', 'arg2'])))
    })
})

describe('fusion', () => {
    // As typed after the #, split on spaces as the bot does
    const answerTo = async (typed: string) => {
        const { text, entities } = await script(makeApi(user, typed.split(' ')))
        return renderEntities(text, entities)
    }

    it('fuses two words, with or without spaces around the &, in any case', async () => {
        for (const typed of ['patata & pomodoro', 'patata&pomodoro', 'patata &pomodoro', ' PATATA  & Pomodoro']) {
            expect(await answerTo(typed)).toBe('<bold>Patatodoro</bold>')
        }
        expect(await answerTo('cane & gatto')).toBe('<bold>Canatto</bold>')
        expect(await answerTo('bar & cane')).toBe('<bold>Barane</bold>')
    })

    it('answers something even when nothing is left of the words', async () => {
        expect(await answerTo('io & x')).toBe('<bold>Iox</bold>')
    })

    it('gives the syntax without two words', async () => {
        for (const typed of ['', 'patata', 'patata &', '& pomodoro', 'patata & pomodoro & cane']) {
            expect(await answerTo(typed)).toBe('Sintassi: <code>/usa la macchina della fusione # nome1 & nome2</code>')
        }
    })
})

// Plain Node runs scripts the bot refuses: these run the script as the bot does (see SANDBOX.md)
describe("script in the bot's sandbox", () => {
    it('runs with no arguments', () => {
        const { result } = runFileInSandbox(scriptFile, { api: makeApi(user, []) })

        expect(result).toBeInstanceOf(FormattedString)
        expect(result.text.length).toBeLessThanOrEqual(LIMITS.textLength)
    })

    it('runs with arguments', () => {
        const { result } = runFileInSandbox(scriptFile, { api: makeApi(user, ['patata', '&', 'pomodoro']) })

        expect(result).toBeInstanceOf(FormattedString)
        expect(result.text).toBe('Patatodoro')
        expect(result.text.length).toBeLessThanOrEqual(LIMITS.textLength)
    })

    it('runs for companyless user', () => {
        const { result } = runFileInSandbox(scriptFile, { api: makeApi(companylessUser, ['arg1', 'arg2']) })

        expect(result).toBeInstanceOf(FormattedString)
        expect(result.text.length).toBeLessThanOrEqual(LIMITS.textLength)
    })
})
