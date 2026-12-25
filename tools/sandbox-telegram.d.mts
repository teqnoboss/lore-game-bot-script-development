import type { CliOptions } from './sandbox-cli.mjs'

/** The bot's token, from the environment or else from a .env file; throws an Error if there is none */
export declare function readToken(env?: Record<string, string | undefined>, envFile?: string): string

export interface TelegramOptions {
    token: string
    options: Pick<CliOptions, 'file' | 'api' | 'userGiven' | 'at'>
    /** Prints a line in the terminal */
    say: (text: string, options?: { problem?: boolean }) => void
    signal: AbortSignal
    apiUrl?: string
    /** The first wait after a network failure, doubled at each one */
    retryMs?: number
}

/** Pairs with one person and answers them until `signal` aborts. Throws an Error if the bot cannot be used */
export declare function runTelegram(options: TelegramOptions): Promise<void>
