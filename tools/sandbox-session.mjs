// A test session: one item used again and again by one player. The script is read anew at
// each use, so that edits need no restart, and its clock runs from the session's start.

import { existsSync } from 'node:fs'
import { formatRomeTime } from './rome-time.mjs'
import { TIME_ZONE, runFileInSandbox } from './sandbox.mjs'

const splitOnSpaces = (text) => text.split(' ').filter((word) => word !== '')

/**
 * The arguments in a line typed to the bot: a `/usa` command, or its arguments alone. Gives
 * a `problem` instead if the bot would not match the command to the item.
 */
export function parseCommand(line, itemName) {
    const text = line.trim()
    const usa = /^\/usa(?:@LoreGameBot)?(?![\w@])([^#]*)(?:#(.*))?$/is.exec(text)
    if (!usa) return { args: splitOnSpaces(text) }
    const typed = usa[1].trim()
    if (typed === '') return { problem: 'Name the item: /usa <words of its name> # <arguments>' }
    const name = itemName.toLowerCase()
    if (!splitOnSpaces(typed).every((word) => name.includes(word.toLowerCase()))) {
        return { problem: `"${typed}" does not match the item, "${itemName}"` }
    }
    return { args: splitOnSpaces(usa[2] ?? '') }
}

/** The api as another user would have it; the full name follows from the username, the faction and the level */
export function withUser(api, username, faction = api.user.faction.name) {
    const { user } = api
    return {
        ...api,
        user: {
            ...user,
            info: { ...user.info, username, fullName: `${username} [${faction[0]}${user.progression.level}]` },
            faction: { name: faction },
        },
    }
}

/** Starts a session; throws an Error if there is no such script */
export function createSession({ file, api, at }) {
    if (!existsSync(file)) throw new Error(`There is no file ${file}`)
    const startedAt = Date.now()
    const warned = new Set()

    const run = (args) => {
        try {
            const now = at === undefined ? undefined : at + Date.now() - startedAt
            const { warnings, ...rest } = runFileInSandbox(file, { api, args, now })
            const newWarnings = warnings.filter((warning) => !warned.has(warning))
            for (const warning of newWarnings) warned.add(warning)
            return { ...rest, warnings: newWarnings }
        } catch (error) {
            return { problem: error.message }
        }
    }

    return {
        summary: (user = api.user.info.fullName) =>
            `${file} as "${api.item.name}", used by ${user} at ${formatRomeTime(at ?? startedAt)} (${TIME_ZONE})`,
        setUser(username) {
            api = withUser(api, username)
        },
        run,
        use(line) {
            const { args, problem } = parseCommand(line, api.item.name)
            return problem === undefined ? run(args) : { problem }
        },
    }
}
