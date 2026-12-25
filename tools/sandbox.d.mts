import type { FormattedString } from '@grammyjs/parse-mode'
import type { LoreScriptApi } from 'lore-game-bot-script-api'

export declare const LIMITS: {
    readonly scriptBytes: number
    readonly timeoutMs: number
    readonly textLength: number
}

/** The bot's time zone, for Date */
export declare const TIME_ZONE: string

/** The reason the bot would refuse a script */
export declare class SandboxError extends Error {}

/** Made-up data in the shapes the bot sends */
export declare const defaultApi: LoreScriptApi

export interface SandboxOptions {
    /** The api to pass, `defaultApi` if omitted; it reaches the script as plain objects from another realm */
    api?: LoreScriptApi
    /** Replaces `api.args.content` */
    args?: string[]
    /** When the script's clock starts, as a Date or epoch ms; it advances normally from there. The real time if omitted */
    now?: Date | number
}

export interface SandboxRun {
    result: FormattedString
    /** One per top-level import removed */
    warnings: string[]
    /** The script's run time, which the bot limits to `LIMITS.timeoutMs` */
    elapsedMs: number
}

/** Runs a script's source as the bot does, or throws a SandboxError with the reason it would refuse it */
export declare function runInSandbox(source: string, options?: SandboxOptions): SandboxRun

/** Runs a script file as the bot does: `runInSandbox` on its contents */
export declare function runFileInSandbox(file: string | URL, options?: SandboxOptions): SandboxRun

/** The text with its entities shown as tags, as in `<bold>bold</bold>` */
export declare function renderEntities(text: string, entities: readonly { type: string, offset: number, length: number }[]): string
