// `npm run sandbox`: tests an item's script from the command line, before it is uploaded.
// Usage: npm run sandbox -- [file] [args...] [options]; see --help

import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { parseRomeTime } from './rome-time.mjs'
import { createSession, withUser } from './sandbox-session.mjs'
import { readToken, runTelegram } from './sandbox-telegram.mjs'
import { showNote, showProblem, showRun } from './sandbox-terminal.mjs'
import { TIME_ZONE, defaultApi } from './sandbox.mjs'

const FACTIONS = ['Bene', 'Male', 'Neutrale']

const HELP = `Usage: npm run sandbox -- [file] [args...] [options]

Tests an item's script, src/script.ts by default, by running it as the bot does.

With args..., runs it once with them. Without, runs it once without arguments, as the
bot's trial at upload does, then on a terminal asks for more uses:
  /usa <words of the item's name> # <arguments>
  <arguments>                the same, without naming the item
  (an empty line)            uses the item without arguments
  /exit, Ctrl+C or Ctrl+D    ends the test
The file is read again at each use, so your edits need no restart. The same lines can be
piped in; the exit code is then 1 if any use fails.

Options:
  --item "<name>"            the item's name (${defaultApi.item.name})
  --user <username>          the player's username (${defaultApi.user.info.username}; with --telegram, yours there)
  --faction <faction>        ${FACTIONS.join(', ')} (${defaultApi.user.faction.name})
  --at "<YYYY-MM-DD HH:MM>"  when the script's clock starts, in ${TIME_ZONE} time (now)
  --telegram                 test it in Telegram, through a bot of yours: see "Test in
                             Telegram" in README.md
  --help                     show this help
  --                         what follows goes to the script, even if it starts with --`

// Only what starts with two dashes is an option: a script may take a -5. parseArgs would
// take it as options too, unless it is marked.
const MARK = '\0'
const mark = (word) => /^-[^-]/.test(word) ? MARK + word : word
const unmark = (word) => word?.replace(MARK, '')

/** The command line as the test's settings; throws an Error on a bad one */
export function parseOptions(argv) {
    const { values, positionals } = parseArgs({
        args: argv.map(mark),
        allowPositionals: true,
        options: {
            item: { type: 'string', default: defaultApi.item.name },
            user: { type: 'string' },
            faction: { type: 'string', default: defaultApi.user.faction.name },
            at: { type: 'string' },
            telegram: { type: 'boolean', default: false },
            help: { type: 'boolean', default: false },
        },
    })
    const [file = 'src/script.ts', ...args] = positionals.map(unmark)
    const { telegram, help } = values
    const { faction } = values
    if (!FACTIONS.includes(faction)) throw new Error(`--faction is one of ${FACTIONS.join(', ')}, not "${unmark(faction)}"`)
    if (telegram && args.length > 0) throw new Error('--telegram takes no arguments for the script: send them in the chat')
    const item = { name: unmark(values.item) }
    return {
        file,
        args,
        api: withUser({ ...defaultApi, item }, unmark(values.user) ?? defaultApi.user.info.username, faction),
        userGiven: values.user !== undefined,
        at: values.at === undefined ? undefined : parseRomeTime(unmark(values.at)),
        telegram,
        help,
    }
}

/** Shows a session's run, and returns whether the bot would accept it */
function show(run) {
    if (run.problem === undefined) showRun(run)
    else showProblem(run.problem)
    return run.problem === undefined
}

function prompt(session) {
    showNote('\nMore uses: /usa <words of the item\'s name> # <arguments>, or just the arguments; an empty line for none; /exit to end')
    const lines = createInterface({ input: process.stdin, output: process.stdout, prompt: '> ' })
    lines.on('line', (line) => {
        if (line.trim() === '/exit') {
            lines.off('close', endLine)
            lines.close()
            return
        }
        show(session.use(line))
        console.log()
        lines.prompt()
    })
    // Ctrl+C and Ctrl+D leave the cursor on the prompt's line
    const endLine = () => console.log()
    lines.on('close', endLine)
    lines.prompt()
}

// Not every stdin that is no terminal comes to an end: some programs leave theirs open
// without ever writing to it. If nothing comes in time, there are no commands.
const FIRST_COMMAND_MS = 3000

function runPiped(session) {
    const { stdin } = process
    const lines = createInterface({ input: stdin, crlfDelay: Infinity })
    let ended = false
    const end = () => {
        ended = true
        clearTimeout(timer)
        lines.close()
        // An open pipe would keep the process running
        stdin.destroy()
    }
    const timer = setTimeout(end, FIRST_COMMAND_MS)
    stdin.once('data', () => clearTimeout(timer))
    // A stdin that cannot be read has no commands
    stdin.on('error', end)
    lines.on('close', end)
    lines.on('line', (line) => {
        // Lines already read keep coming after close()
        if (ended) return
        if (line.trim() === '/exit') {
            end()
            return
        }
        console.log(`\n> ${line}`)
        if (!show(session.use(line))) process.exitCode = 1
    })
}

async function testInTelegram(options) {
    const stop = new AbortController()
    process.once('SIGINT', () => stop.abort())
    await runTelegram({
        token: readToken(),
        options,
        say: (text, { problem = false } = {}) => problem ? showProblem(text) : showNote(text),
        signal: stop.signal,
    })
}

async function main(argv) {
    try {
        const options = parseOptions(argv)
        if (options.help) {
            console.log(HELP)
            return
        }
        if (options.telegram) {
            await testInTelegram(options)
            return
        }
        const session = createSession(options)
        const withArguments = options.args.length > 0
        const interactive = !withArguments && process.stdin.isTTY && process.stdout.isTTY
        if (interactive) showNote(`${session.summary()}\n`)
        const accepted = show(session.run(options.args))
        if (interactive) {
            prompt(session)
            return
        }
        if (!accepted) process.exitCode = 1
        if (!withArguments && !process.stdin.isTTY) runPiped(session)
    } catch (error) {
        showProblem(`${error.message}\nSee npm run sandbox -- --help`)
        process.exitCode = 1
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    await main(process.argv.slice(2))
}
