// `npm run sandbox -- --telegram`: tests an item's script in Telegram itself, through a bot
// of the author's, to see what a terminal cannot show: wrapping, quotes, spoilers, link
// previews, tap-to-copy.
//
// Rules:
// - It answers one person only, paired at each start with a random code, in their private
//   chat. The sandbox imitates the bot's limits and is no security barrier, and others may
//   know the bot: nobody else gets to run the script. Until someone is paired, whoever writes
//   is told how to, once; after that, nobody else gets an answer.
// - The token gives control of the bot, and is part of the API's URLs: every text that is
//   printed, thrown or sent as the tool's own passes through `redact` first.
// - The bot may serve something else too: its webhook, commands and profile are left alone.
// - The script's answers are sent exactly as they are.

import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { createSession } from './sandbox-session.mjs'
import { statusOf } from './sandbox-terminal.mjs'
import { LIMITS } from './sandbox.mjs'

const API_URL = 'https://api.telegram.org'
const ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url))

const POLL_SECONDS = 50
// How long an answer may take, beyond the wait a request asks for
const ANSWER_SECONDS = 20
const MAX_RETRY_MS = 30_000

/** The bot's token, from the environment or else from a .env file; throws an Error if there is none */
export function readToken(env = process.env, envFile = ENV_FILE) {
    let token = env.TELEGRAM_BOT_TOKEN?.trim()
    if (!token) {
        let text = ''
        try {
            text = readFileSync(envFile, 'utf8')
        } catch (error) {
            if (error.code !== 'ENOENT') throw error
        }
        token = /^\s*(?:export[ \t]+)?TELEGRAM_BOT_TOKEN[ \t]*=[ \t]*["']?([^"'\s#]*)/m.exec(text)?.[1]
    }
    if (!token) {
        throw new Error('There is no bot token. Create a bot with @BotFather in Telegram (/newbot), which gives you one,\n'
            + 'and put it in the .env file at the root of the project: TELEGRAM_BOT_TOKEN=<token>')
    }
    if (!/^\d+:[\w-]+$/.test(token)) throw new Error('TELEGRAM_BOT_TOKEN is not a bot token: @BotFather gives them as <digits>:<letters and digits>')
    return token
}

/** Telegram's refusal of a request */
class ApiError extends Error {}

const WEBHOOK_SET = 'This bot has a webhook: another program receives its messages, and this one cannot. Use another bot, or remove the webhook yourself if nothing needs it.'
const TOKEN_IN_USE = 'Another program is reading this bot\'s messages with the same token, and only one at a time can. Stop it, or use another bot.'

// The API's methods, repeated until Telegram answers
function connect({ token, apiUrl, retryMs, signal, tell }) {
    const post = async (method, params) => {
        const timeout = AbortSignal.timeout(((params.timeout ?? 0) + ANSWER_SECONDS) * 1000)
        const response = await fetch(`${apiUrl}/bot${token}/${method}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(params),
            signal: AbortSignal.any([signal, timeout]),
        })
        if (response.status >= 500) throw new Error(`HTTP ${response.status}`)
        return response.json()
    }

    return async (method, params = {}) => {
        let failures = 0
        for (;;) {
            let answer
            try {
                answer = await post(method, params)
            } catch (error) {
                if (signal.aborted) throw error
                const wait = Math.min(retryMs * 2 ** failures, MAX_RETRY_MS)
                failures++
                tell(`Telegram does not answer (${error.cause?.code ?? error.message}): trying again in ${wait / 1000} s`, { problem: true })
                await sleep(wait, undefined, { signal })
                continue
            }
            if (failures > 0) tell('Telegram answers again')
            if (answer.ok) return answer.result

            const { error_code: code, description = `error ${code}`, parameters } = answer
            if (code === 429) {
                const seconds = parameters?.retry_after ?? 1
                tell(`Telegram asks to slow down: waiting ${seconds} s`, { problem: true })
                await sleep(seconds * 1000, undefined, { signal })
                failures = 0
                continue
            }
            if (code === 409) throw new Error(/webhook/i.test(description) ? WEBHOOK_SET : TOKEN_IN_USE)
            // The API answers 404 to a token it cannot read
            if (code === 401 || code === 404) throw new Error('Telegram does not know this token: check TELEGRAM_BOT_TOKEN, or ask @BotFather for a new one')
            throw new ApiError(description)
        }
    }
}

/**
 * Pairs with one person and answers them until `signal` aborts. Throws an Error if the bot
 * cannot be used. `retryMs` is the first wait after a network failure, doubled at each one.
 */
export async function runTelegram({ token, options, say, signal, apiUrl = API_URL, retryMs = 1000 }) {
    // The number before the colon is the bot's public id
    const secret = token.slice(token.indexOf(':') + 1)
    const redact = (text) => String(text).replaceAll(secret, '<secret>')
    const tell = (text, style) => say(redact(text), style)
    try {
        await answerOnePerson({ session: createSession(options), userGiven: options.userGiven, call: connect({ token, apiUrl, retryMs, signal, tell }), redact, tell })
    } catch (error) {
        if (!signal.aborted) throw new Error(redact(error.message))
    }
}

async function answerOnePerson({ session, userGiven, call, redact, tell }) {
    const bot = await call('getMe')
    // Its URL often contains a secret: not to be shown
    if ((await call('getWebhookInfo')).url) throw new Error(WEBHOOK_SET)

    // Without allowed_updates: Telegram remembers it for the bot, whose other programs would inherit it
    const getUpdates = (params) => call('getUpdates', params)
    // An offset of -1 gives the last update waiting, and forgets those before it
    const [last] = await getUpdates({ offset: -1, timeout: 0 })
    let offset = last ? last.update_id + 1 : 0

    const code = randomBytes(16).toString('base64url')
    tell(session.summary(userGiven ? undefined : 'you, under your Telegram username,'))
    tell(`Open this link and press Start, or send it to @${bot.username} as a message: the bot will answer you alone, until Ctrl+C\n\n    https://t.me/${bot.username}?start=${code}\n`)

    // Returns the reason if Telegram refuses the message
    const send = async (chat, text, entities) => {
        try {
            await call('sendMessage', { chat_id: chat, text, entities })
        } catch (error) {
            if (!(error instanceof ApiError)) throw error
            const refusal = `Telegram refuses the message: ${error.message}`
            tell(refusal, { problem: true })
            return refusal
        }
    }
    const sendOwn = (chat, text) => send(chat, redact(`[test] ${text}`).slice(0, LIMITS.textLength))

    const nameOf = ({ username, first_name }) => username ? `@${username}` : first_name
    const told = new Set()
    let tester
    const receive = async ({ chat, from, text }) => {
        if (chat.type !== 'private' || !from || text === undefined) return
        if (tester === undefined) {
            // The code alone, the link that holds it, or the /start that opening it sends
            if (!text.includes(code)) {
                if (told.has(from.id)) return
                told.add(from.id)
                tell(`${nameOf(from)} wrote to the bot without the link above: not paired`, { problem: true })
                await sendOwn(chat.id, 'Not paired yet. Open the link shown in the terminal where npm run sandbox is running, or copy it and send it here.')
                return
            }
            tester = from.id
            if (!userGiven && from.username) session.setUser(from.username)
            const summary = session.summary()
            tell(`Paired with ${nameOf(from)}: ${summary}`)
            await sendOwn(chat.id, `${summary}\n\nSend /usa <words of the item's name> # <arguments>, or just the arguments; /start for no arguments`)
            return
        }
        if (from.id !== tester) return

        tell(`> ${text}`)
        // Opening the link again sends /start with the code
        const run = session.use(/^\/start(\s|$)/.test(text) ? '' : text)
        if (run.problem !== undefined) {
            tell(run.problem, { problem: true })
            await sendOwn(chat.id, run.problem)
            return
        }
        for (const warning of run.warnings) tell(`warning: ${warning}`, { problem: true })
        tell(statusOf(run, { time: true }))
        const refusal = await send(chat.id, run.result.text, run.result.entities)
        if (refusal !== undefined) await sendOwn(chat.id, refusal)
    }

    for (;;) {
        for (const update of await getUpdates({ offset, timeout: POLL_SECONDS })) {
            offset = update.update_id + 1
            if (update.message) await receive(update.message)
        }
    }
}
