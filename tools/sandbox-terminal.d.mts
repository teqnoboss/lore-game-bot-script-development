import type { SandboxRun } from './sandbox.mjs'

/**
 * A text as a terminal shows it, its entities as ANSI styles. As in the chat, a quote is a
 * block of its own: it starts and ends a line even where the text has no newline.
 */
export declare function renderAnsi(
    text: string,
    entities: readonly { type: string, offset: number, length: number, url?: string }[],
): string

/** Prints a line of the tool's own */
export declare function showNote(text: string): void

/** Prints what went wrong, on stderr */
export declare function showProblem(text: string): void

/** A line on a run: its text's length against the limit, its entities and, if asked, its time */
export declare function statusOf(run: SandboxRun, options: { time: boolean }): string

/** Prints a script's answer, after its warnings */
export declare function showRun(run: SandboxRun): void
