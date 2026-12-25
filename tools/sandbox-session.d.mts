import type { LoreScriptApi } from 'lore-game-bot-script-api'
import type { SandboxRun } from './sandbox.mjs'

/** Why there is no answer: the bot would refuse the script, or not match the item */
export interface Problem {
    problem: string
}

/**
 * The arguments in a line typed to the bot: a `/usa` command, or its arguments alone. Gives
 * a `problem` instead if the bot would not match the command to the item.
 */
export declare function parseCommand(line: string, itemName: string): { args: string[], problem?: undefined } | Problem

/** The api as another user would have it; the full name follows from the username, the faction and the level */
export declare function withUser(api: LoreScriptApi, username: string, faction?: string): LoreScriptApi

/** `warnings` are those that no earlier use gave */
export type SessionRun = SandboxRun & { problem?: undefined } | Problem

export interface Session {
    /** What is tested, who uses it (the user's full name by default) and when the clock starts */
    summary(user?: string): string
    /** Gives the user another username, the rest unchanged */
    setUser(username: string): void
    run(args: string[]): SessionRun
    /** Runs the script with a line typed to the bot, as parseCommand reads it */
    use(line: string): SessionRun
}

/** Starts a session; throws an Error if there is no such script */
export declare function createSession(options: { file: string, api: LoreScriptApi, at?: number }): Session
