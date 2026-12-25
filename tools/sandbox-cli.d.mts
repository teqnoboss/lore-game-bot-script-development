import type { LoreScriptApi } from 'lore-game-bot-script-api'

export interface CliOptions {
    file: string
    /** The script's arguments */
    args: string[]
    api: LoreScriptApi
    /** Whether --user chose the player, rather than the default */
    userGiven: boolean
    /** When the script's clock starts, as epoch ms; the real time if undefined */
    at: number | undefined
    telegram: boolean
    help: boolean
}

/** The command line as the test's settings; throws an Error on a bad one */
export declare function parseOptions(argv: string[]): CliOptions
