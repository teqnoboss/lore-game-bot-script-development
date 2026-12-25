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

/** `warnings` are those that no earlier use gave */
export type SessionRun = SandboxRun & { problem?: undefined } | Problem

export interface Session {
    /** What is tested, who uses it and when the clock starts */
    summary: string
    run(args: string[]): SessionRun
    /** Runs the script with a line typed to the bot, as parseCommand reads it */
    use(line: string): SessionRun
}

/** Starts a session; throws an Error if there is no such script */
export declare function createSession(options: { file: string, api: LoreScriptApi, at?: number }): Session
