import { FormattedString, fmt, b, code } from '@grammyjs/parse-mode'
import { LoreScriptApi } from 'lore-game-bot-script-api'

export default async function (api: LoreScriptApi): Promise<FormattedString> {
    // The bot splits the arguments on spaces: "patata & pomodoro" arrives in three pieces
    const words = api.args.content.join(' ').toLowerCase().split('&').map((word) => word.trim())

    if (words.length !== 2 || words.includes('')) {
        return fmt`Sintassi: ${code}/usa ${api.item.name} # nome1 & nome2${code}`
    }
    const [first, second] = words

    // patat|a
    const start = first.replace(/[aeiouàèéìòù]+$/, '')
    // p|ane, or pom|odoro if there are three groups of vowels or more
    const pieces = second.split(/([aeiouàèéìòù]+)/)
    const end = pieces.slice(pieces.length >= 7 ? 3 : 1).join('')
    // Telegram refuses an empty message
    const fused = start + end || first + second

    return fmt`${b}${fused[0].toUpperCase()}${fused.slice(1)}${b}`
}
