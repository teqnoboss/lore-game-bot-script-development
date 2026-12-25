// The project has no Node types
// @ts-ignore
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
// @ts-ignore
import { createServer } from 'node:http'
// @ts-ignore
import { tmpdir } from 'node:os'
// @ts-ignore
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, expect, vi } from 'vitest'
import { parseOptions } from './sandbox-cli.mjs'
import { readToken, runTelegram } from './sandbox-telegram.mjs'

const SECRET = 'made-up_SECRET'
const TOKEN = `123456:${SECRET}`

const SCRIPT = `export default async function (api: any) {
    const args = api.args.content
    if (args[0] === 'boom') throw new Error('boom ${TOKEN}')
    return fmt\`🔥 \${b}\${api.user.info.username}\${b}\\n\${blockquote}[\${args.join('+')}]\${blockquote}\`
}`

type Reply = { status?: number, body: object } | 'drop'

let folder: string
let file: string
beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), 'telegram-test-'))
    file = join(folder, 'script.ts')
    writeFileSync(file, SCRIPT)
})
afterAll(() => rmSync(folder, { recursive: true }))

// Telegram's side: the updates waiting, the messages sent, and the replies to give instead
// of the regular ones, once each, by method
class FakeApi {
    updates: any[] = []
    calls: { method: string, params: any }[] = []
    webhookUrl = ''
    replies: Record<string, Reply[]> = {}
    url = ''
    private nextId = 100
    private wake = () => {}
    private server = createServer(async (request: any, response: any) => {
        let body = ''
        for await (const chunk of request) body += chunk
        const [, bot, method] = request.url.split('/')
        const params = JSON.parse(body)
        this.calls.push({ method, params })
        const reply = bot === `bot${TOKEN}` ? this.replies[method]?.shift() ?? await this.answer(method, params) : refusal(401, 'Unauthorized')
        if (reply === 'drop') {
            request.socket.destroy()
            return
        }
        response.writeHead(reply.status ?? 200, { 'content-type': 'application/json' })
        response.end(JSON.stringify(reply.body))
    })

    async start() {
        await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve))
        this.url = `http://127.0.0.1:${this.server.address().port}`
    }

    stop() {
        this.wake()
        this.server.closeAllConnections()
        this.server.close()
    }

    push(message: object) {
        this.updates.push({ update_id: this.nextId++, message })
        this.wake()
    }

    get sent() {
        return this.calls.filter(({ method }) => method === 'sendMessage').map(({ params }) => params)
    }

    private async answer(method: string, params: any): Promise<Reply> {
        const ok = (result: unknown) => ({ body: { ok: true, result } })
        if (method === 'getMe') return ok({ id: 123456, username: 'a_test_bot' })
        if (method === 'getWebhookInfo') return ok({ url: this.webhookUrl })
        if (method === 'sendMessage') return ok({})
        if (method !== 'getUpdates') return refusal(404, 'Not Found')
        if (params.offset < 0) this.updates = this.updates.slice(params.offset)
        else this.updates = this.updates.filter((update) => update.update_id >= params.offset)
        if (this.updates.length === 0 && params.timeout > 0) await new Promise<void>((resolve) => { this.wake = resolve })
        return ok(this.updates)
    }
}

const refusal = (code: number, description: string, parameters?: object): Reply =>
    ({ status: code, body: { ok: false, error_code: code, description, parameters } })

const message = (text: string, id = 7, chat: object = { id, type: 'private' }) =>
    ({ chat, from: { id, first_name: 'Alice', username: 'alice' }, text })

describe('runTelegram', () => {
    let api: FakeApi
    let output: string
    let stop: AbortController
    let running: Promise<void>

    beforeEach(async () => {
        api = new FakeApi()
        await api.start()
        output = ''
        stop = new AbortController()
    })

    // Every test's output and messages are checked for the token
    afterEach(async () => {
        stop.abort()
        const error = await running.then(() => '', (error) => `${error.stack} ${error.cause}`)
        api.stop()
        expect(output + error + JSON.stringify(api.sent)).not.toContain(SECRET)
    })

    const run = (token = TOKEN, user = ['--user', 'bob']) => {
        running = runTelegram({
            token,
            options: parseOptions([file, ...user, '--at', '2026-07-01 12:00']),
            say: (text) => { output += `${text}\n` },
            signal: stop.signal,
            apiUrl: api.url,
            retryMs: 5,
        })
        running.catch(() => {})
        return running
    }

    const printed = (text: string) => vi.waitFor(() => expect(output).toContain(text), { interval: 5 })
    const sentCount = (count: number) => vi.waitFor(() => expect(api.sent).toHaveLength(count), { interval: 5 })
    const linkCode = async () => {
        await printed('?start=')
        return /https:\/\/t\.me\/a_test_bot\?start=([\w-]{1,64})\n/.exec(output)![1]
    }
    // Leaves one message sent: the greeting
    const pair = async () => {
        run()
        api.push(message(`/start ${await linkCode()}`))
        await sentCount(1)
    }
    const answerTo = async (text: string) => {
        const before = api.sent.length
        api.push(message(text))
        await sentCount(before + 1)
        return api.sent[before]
    }

    it('pairs with who opens the link', async () => {
        await pair()

        expect(output).toContain('Paired with @alice')
        expect(api.sent[0].text).toMatch(/^\[test\] .*script\.ts as "la macchina della fusione", used by bob \[B5\] at 2026-07-01 12:00/)
    })

    it('gives the script the Telegram username of who pairs', async () => {
        run(TOKEN, ['--faction', 'Male'])
        const carol = (text: string) => ({ ...message(text), from: { id: 7, first_name: 'Carol', username: 'carol_c' } })
        const code = await linkCode()
        expect(output).toContain('used by you, under your Telegram username, at 2026-07-01 12:00')
        expect(output).not.toContain('alice')
        api.push(carol(`/start ${code}`))
        await sentCount(1)
        api.push(carol('a'))
        await sentCount(2)

        expect(output).toMatch(/Paired with @carol_c: .*used by carol_c \[M5\]/)
        expect(api.sent[0].text).toContain('used by carol_c [M5]')
        expect(api.sent[1].text).toBe('🔥 carol_c\n[a]')
    })

    it('gives it the --user instead, if there is one', async () => {
        await pair()

        expect(output).toMatch(/Paired with @alice: .*used by bob \[B5\]/)
        expect((await answerTo('a')).text).toBe('🔥 bob\n[a]')
    })

    it('gives it the default username if who pairs has no username', async () => {
        run(TOKEN, [])
        const nameless = (text: string) => ({ ...message(text), from: { id: 7, first_name: 'Dan' } })
        api.push(nameless(`/start ${await linkCode()}`))
        await sentCount(1)
        api.push(nameless('a'))
        await sentCount(2)

        expect(output).toMatch(/Paired with Dan: .*used by alice \[B5\]/)
        expect(api.sent[1].text).toBe('🔥 alice\n[a]')
    })

    it('pairs with who sends the link, or its code, as a message', async () => {
        run()
        api.push(message(`https://t.me/a_test_bot?start=${await linkCode()}`))
        await printed('Paired with @alice')
        stop.abort()
        await running

        stop = new AbortController()
        output = ''
        run()
        api.push(message(await linkCode()))
        await printed('Paired with @alice')
    })

    it('tells how to pair, once, there and here', async () => {
        run()
        const code = await linkCode()
        api.push(message('/start'))
        api.push(message('a'))
        api.push(message('/start wrong'))
        api.push(message(`/start ${code}`))
        await sentCount(2)

        expect(api.sent[0].text).toMatch(/^\[test\] Not paired yet\. Open the link/)
        expect(api.sent[0].text).not.toContain(code)
        expect(api.sent[1].text).toContain('used by bob')
        expect(output.match(/@alice wrote to the bot without the link/g)).toHaveLength(1)
    })

    it('answers nobody else, nor in a group', async () => {
        run()
        const code = await linkCode()
        const group = { id: -5, type: 'supergroup' }
        api.push(message('a', 7, group))
        api.push(message(`/start ${code}`, 7, group))
        api.push(message(`/start ${code}`))
        await sentCount(1)
        api.push(message(`/start ${code}`, 8))
        api.push(message('b', 8))
        api.push(message('c', 7, group))
        api.push(message('d'))
        await sentCount(2)

        expect(api.sent.map((sent) => sent.chat_id)).toEqual([7, 7])
        expect(api.sent[1].text).toContain('[d]')
        expect(output.match(/> /g)).toHaveLength(1)
    })

    it('answers /usa with the text and the entities as they are', async () => {
        await pair()

        expect(await answerTo('/usa fusione # uno due')).toEqual({
            chat_id: 7,
            text: '🔥 bob\n[uno+due]',
            entities: [{ type: 'bold', offset: 3, length: 3 }, { type: 'blockquote', offset: 7, length: 9 }],
        })
        expect(output).toMatch(/> \/usa fusione # uno due\nOK: 16\/4096 characters, 2 entities, \d+ ms\n/)
    })

    it('takes any other text as the arguments, and /start as none', async () => {
        await pair()

        expect((await answerTo('uno due')).text).toContain('[uno+due]')
        expect((await answerTo('/start')).text).toContain('[]')
        expect((await answerTo(`/start ${await linkCode()}`)).text).toContain('[]')
    })

    it('says what gives no answer, there and here', async () => {
        await pair()

        expect((await answerTo('boom')).text).toBe('[test] The script failed: Error: boom 123456:<secret>')
        expect((await answerTo('/usa spada')).text).toBe('[test] "spada" does not match the item, "la macchina della fusione"')
        expect(output).toContain('The script failed: Error: boom')
        expect(output).toContain('"spada" does not match the item')
    })

    it('says when Telegram refuses the message', async () => {
        await pair()
        api.replies.sendMessage = [refusal(400, 'Bad Request: message text is empty')]
        api.push(message('a'))
        await sentCount(3)

        expect(api.sent[2].text).toBe('[test] Telegram refuses the message: Bad Request: message text is empty')
        expect(output).toContain('Telegram refuses the message: Bad Request: message text is empty')
        expect((await answerTo('b')).text).toContain('[b]')
    })

    it('goes on when the bot is blocked', async () => {
        await pair()
        api.replies.sendMessage = [refusal(403, 'Forbidden: bot was blocked by the user'), refusal(403, 'Forbidden: bot was blocked by the user')]
        api.push(message('a'))
        await sentCount(3)

        expect((await answerTo('b')).text).toContain('[b]')
    })

    it('stops if the bot has a webhook, leaving it there', async () => {
        api.webhookUrl = `https://example.org/${TOKEN}`

        await expect(run()).rejects.toThrow('This bot has a webhook')
        expect(api.calls.map(({ method }) => method)).toEqual(['getMe', 'getWebhookInfo'])
    })

    it('stops if another program uses the token', async () => {
        api.replies.getUpdates = [refusal(409, 'Conflict: terminated by other getUpdates request; make sure that only one bot instance is running')]

        await expect(run()).rejects.toThrow('Another program is reading this bot\'s messages')
    })

    it('stops if Telegram does not know the token', async () => {
        await expect(run(`999:${SECRET}`)).rejects.toThrow('Telegram does not know this token')
    })

    it('waits as long as Telegram asks', async () => {
        await pair()
        api.replies.sendMessage = [refusal(429, 'Too Many Requests: retry after 0.1', { retry_after: 0.1 })]
        const start = Date.now()
        api.push(message('a'))
        await sentCount(3)

        expect(Date.now() - start).toBeGreaterThanOrEqual(95)
        expect(api.sent[2]).toEqual(api.sent[1])
        expect(output).toContain('Telegram asks to slow down: waiting 0.1 s')
    })

    it('tries again after network failures', async () => {
        api.replies.getMe = ['drop', { status: 502, body: {} }]
        await pair()

        expect(output).toMatch(/Telegram does not answer \(.+\): trying again in 0\.005 s\nTelegram does not answer \(HTTP 502\): trying again in 0\.01 s\nTelegram answers again\n/)
        api.replies.sendMessage = ['drop']
        api.push(message('a'))
        await sentCount(3)
        expect(api.sent[2].text).toContain('[a]')
    })

    it('skips what was sent before the start', async () => {
        api.push(message('old'))
        api.push(message('older'))
        run()
        await linkCode()
        await vi.waitFor(() => expect(api.calls.at(-1)!.params.timeout).toBeGreaterThan(0), { interval: 5 })

        const [first, second] = api.calls.filter(({ method }) => method === 'getUpdates').map(({ params }) => params)
        expect(first.offset).toBe(-1)
        expect(second).toMatchObject({ offset: 102 })
        expect(second).not.toHaveProperty('allowed_updates')
    })

    it('stops at once when told, even while waiting', async () => {
        await pair()
        const start = Date.now()
        stop.abort()

        await expect(running).resolves.toBeUndefined()
        expect(Date.now() - start).toBeLessThan(500)
    })

    it('changes nothing of the bot', async () => {
        await pair()
        await answerTo('a')

        expect(new Set(api.calls.map(({ method }) => method))).toEqual(new Set(['getMe', 'getWebhookInfo', 'getUpdates', 'sendMessage']))
    })
})

describe('readToken', () => {
    const fromFile = (text: string, env = {}) => {
        const envFile = join(folder, 'test.env')
        writeFileSync(envFile, text)
        return readToken(env, envFile)
    }

    it('prefers the environment to the file', () => {
        expect(fromFile('TELEGRAM_BOT_TOKEN=1:file', { TELEGRAM_BOT_TOKEN: TOKEN })).toBe(TOKEN)
        expect(fromFile(`TELEGRAM_BOT_TOKEN=${TOKEN}`)).toBe(TOKEN)
    })

    it('reads the usual ways of writing the file', () => {
        expect(fromFile(`\ufeffTELEGRAM_BOT_TOKEN = "${TOKEN}"\r\nOTHER=1\r\n`)).toBe(TOKEN)
        expect(fromFile(`# a bot\nOTHER=1\nexport TELEGRAM_BOT_TOKEN='${TOKEN}' # mine\n`)).toBe(TOKEN)
    })

    it('explains how to get one', () => {
        for (const text of ['', 'TELEGRAM_BOT_TOKEN=\nOTHER=1:a', '#TELEGRAM_BOT_TOKEN=1:a']) {
            expect(() => fromFile(text)).toThrow(/@BotFather.*\n.*\.env/)
        }
        expect(() => readToken({}, join(folder, 'missing.env'))).toThrow('There is no bot token')
    })

    it('refuses what is no token, without showing it', () => {
        expect(() => fromFile(`TELEGRAM_BOT_TOKEN=${SECRET}`)).toThrow(/^(?!.*SECRET).*is not a bot token/)
    })
})
