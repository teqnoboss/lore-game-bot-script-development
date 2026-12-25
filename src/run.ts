import { FormattedString } from '@grammyjs/parse-mode'
import script from './script'
import { LoreScriptApi, LoreScriptArgs, LoreScriptItem, LoreScriptUser } from 'lore-game-bot-script-api'

// The bot passes plain objects, not the package's classes, in these shapes (see SANDBOX.md)
const item: LoreScriptItem = {
    name: 'la macchina della fusione',
}
const args: LoreScriptArgs = {
    content: ['patata', '&', 'pomodoro'],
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

const api: LoreScriptApi = { item, user, args }
const result: FormattedString = await script(api)

console.log(result)
