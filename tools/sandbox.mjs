// Runs a script the way LoreGameBot does: compiled to CommonJS, in a restricted
// sandbox, with 5 s of work and a FormattedString as its only accepted result.
// See SANDBOX.md for what the bot allows; `npm run sandbox` is in sandbox-cli.mjs.

import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import * as parseMode from '@grammyjs/parse-mode'
import ts from 'typescript'

export const LIMITS = {
    scriptBytes: 3_000_000,
    timeoutMs: 5_000,
    textLength: 4096,
}

// The bot's time zone, for Date
export const TIME_ZONE = 'Europe/Rome'

export class SandboxError extends Error {
    name = 'SandboxError'
}

// The grammY names the bot puts in scope as bare globals
const GRAMMY_GLOBALS = [
    'fmt', 'b', 'i', 'u', 's', 'code', 'pre', 'spoiler', 'link',
    'blockquote', 'expandableBlockquote', 'FormattedString',
]

// The only members of the bot's Math
const MATH_MEMBERS = ['abs', 'ceil', 'floor', 'max', 'min', 'pow', 'random', 'round', 'sqrt', 'E', 'PI']

// Globals the bot does not have. A bare vm context has none of them already:
// they are removed anyway, should a Node version start to add one.
const ABSENT_GLOBALS = [
    'setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'clearInterval', 'clearImmediate',
    'queueMicrotask', 'fetch', 'URL', 'URLSearchParams', 'crypto', 'performance',
    'TextEncoder', 'TextDecoder', 'atob', 'btoa', 'structuredClone',
]

const SETUP = `
Math = Object.freeze({ ${MATH_MEMBERS.map((name) => `${name}: Math.${name}`).join(', ')} })
delete JSON.rawJSON
delete JSON.isRawJSON
${ABSENT_GLOBALS.map((name) => `delete ${name}`).join('\n')}
eval = undefined
Function = undefined
globalThis = undefined
`

// Moves the script's clock by `offset` ms. A Proxy, so that Date stays callable without `new`
// and subclassable. The argument-less Intl formats read the engine's clock, not Date's.
const SHIFT_CLOCK = `(function (offset) {
    var RealDate = Date
    var realNow = Date.now
    var now = { now() { return realNow() + offset } }.now
    Object.defineProperty(RealDate, 'now', { value: now })
    Date = new Proxy(RealDate, {
        apply: () => new RealDate(now()).toString(),
        construct: (target, args, newTarget) => Reflect.construct(target, args.length > 0 ? args : [now()], newTarget),
    })
    Object.defineProperty(RealDate.prototype, 'constructor', { value: Date })

    var proto = Intl.DateTimeFormat.prototype
    var { get: getFormat } = Object.getOwnPropertyDescriptor(proto, 'format')
    var { formatToParts } = proto
    Object.defineProperty(proto, 'format', { get() {
        var format = getFormat.call(this)
        return (date) => format(date === undefined ? now() : date)
    } })
    Object.defineProperty(proto, 'formatToParts', { value: { formatToParts(date) {
        return formatToParts.call(this, date === undefined ? now() : date)
    } }.formatToParts })
})`

// Made-up data in the shapes the bot sends
export const defaultApi = {
    item: { name: 'la macchina della fusione' },
    user: {
        info: {
            username: 'alice',
            fullName: 'alice [B5]',
            registeredAt: new Date('2025-03-14T09:26:53Z'),
            bannedUntil: null,
            lastLoreAt: new Date('2025-11-30T18:05:00Z'),
        },
        progression: { level: 5, powerLevel: 1255 },
        faction: { name: 'Bene' },
        travel: { currentSeasonName: `L'inferno 🔥` },
        company: { name: 'la FRODE sviluppata della galassia' },
    },
    args: { content: [] },
}

const DATE_KEYS = ['registeredAt', 'bannedUntil', 'lastLoreAt']

// The bot's api is plain objects built in another realm: its dates are not
// `instanceof Date` in the script's realm. A third vm context reproduces that.
function apiFromAnotherRealm(api) {
    const parse = vm.runInContext(
        `(json, dateKeys) => JSON.parse(json, (key, value) =>
            dateKeys.includes(key) && value !== null ? new Date(value) : value)`,
        vm.createContext({}),
    )
    return parse(JSON.stringify(api), DATE_KEYS)
}

// Removes the top-level imports, which the bot cannot run, keeping line numbers
function removeImports(source, warnings) {
    const file = ts.createSourceFile('script.ts', source, ts.ScriptTarget.ES2022)
    let result = ''
    let last = 0
    for (const statement of file.statements) {
        if (!ts.isImportDeclaration(statement) && !ts.isImportEqualsDeclaration(statement)) continue
        const start = statement.getStart(file)
        const text = source.slice(start, statement.end)
        const { line } = file.getLineAndCharacterOfPosition(start)
        warnings.push(`line ${line + 1}: removed \`${text.replace(/\s+/g, ' ')}\`; remove it before uploading, or the bot fails with \`require is not a function\``)
        result += source.slice(last, start) + text.replace(/[^\n]/g, '')
        last = statement.end
    }
    return result + source.slice(last)
}

function compile(source) {
    const output = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
        reportDiagnostics: true,
    })
    const errors = output.diagnostics ?? []
    if (errors.length > 0) {
        const message = errors.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('\n')
        throw new SandboxError(`The script does not compile: ${message}`)
    }
    return output.outputText
}

function describe(error) {
    if (error !== null && typeof error === 'object' && 'message' in error) {
        return `${error.name ?? 'Error'}: ${error.message}`
    }
    return String(error)
}

/**
 * Runs a script's source as the bot does. Returns its result, the warnings and its
 * run time, or throws a SandboxError with the reason the bot would refuse it.
 */
export function runInSandbox(source, { api = defaultApi, args, now } = {}) {
    const bytes = Buffer.byteLength(source, 'utf8')
    if (bytes > LIMITS.scriptBytes) {
        throw new SandboxError(`The script is ${bytes} bytes, over the bot's 3,000,000`)
    }
    const warnings = []
    const code = compile(removeImports(source, warnings))

    process.env.TZ = TIME_ZONE
    const globals = { console }
    for (const name of GRAMMY_GLOBALS) globals[name] = parseMode[name]
    // afterEvaluate: the script's promise jobs run inside the time limit too
    const context = vm.createContext(globals, { microtaskMode: 'afterEvaluate' })
    if (now !== undefined) vm.runInContext(SHIFT_CLOCK, context)(Number(now) - Date.now())
    vm.runInContext(SETUP, context)

    const load = vm.runInContext(`(function (exports, module, require) {\n${code}\n})`, context, { filename: 'script.js', lineOffset: -1 })
    const state = { settled: false }
    context.__sandbox = { load, api: apiFromAnotherRealm({ ...api, args: { content: args ?? api.args.content } }), state }
    const startedAt = performance.now()
    try {
        vm.runInContext(`(function (s) {
            delete __sandbox
            var module = { exports: {} }
            s.load(module.exports, module, undefined)
            var main = module.exports.default
            if (typeof main !== 'function') throw new TypeError('the script has no default export function')
            Promise.resolve(main(s.api)).then(
                function (value) { s.state.settled = true; s.state.value = value },
                function (error) { s.state.settled = true; s.state.error = error })
        })(__sandbox)`, context, { timeout: LIMITS.timeoutMs })
    } catch (error) {
        if (error?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw new SandboxError('Script timeout (5s)')
        throw new SandboxError(`The script failed: ${describe(error)}`)
    }

    const elapsedMs = performance.now() - startedAt
    if (!state.settled) throw new SandboxError(`The script's promise never settled (there are no timers)`)
    if ('error' in state) throw new SandboxError(`The script failed: ${describe(state.error)}`)
    const result = state.value
    if (!(result instanceof parseMode.FormattedString)) {
        throw new SandboxError(`The script returned ${typeof result === 'string' ? 'a plain string' : String(result)}, not a FormattedString: the bot refuses it`)
    }
    if (result.text.length > LIMITS.textLength) {
        throw new SandboxError(`The result's text is ${result.text.length} characters, over Telegram's ${LIMITS.textLength}`)
    }
    return { result, warnings, elapsedMs }
}

/** Runs a script file as the bot does: `runInSandbox` on its contents */
export function runFileInSandbox(file, options) {
    return runInSandbox(readFileSync(file, 'utf8'), options)
}

/** The text with its entities shown as tags, as in `<bold>bold</bold>` */
export function renderEntities(text, entities) {
    const opens = new Map()
    const closes = new Map()
    const add = (map, at, tag, first) => {
        const tags = map.get(at) ?? []
        if (first) tags.unshift(tag)
        else tags.push(tag)
        map.set(at, tags)
    }
    const sorted = [...entities].sort((x, y) => x.offset - y.offset || y.length - x.length)
    for (const entity of sorted) {
        add(opens, entity.offset, `<${entity.type}>`, false)
        add(closes, entity.offset + entity.length, `</${entity.type}>`, true)
    }
    let out = ''
    for (let at = 0; at <= text.length; at++) {
        out += (closes.get(at) ?? []).join('') + (opens.get(at) ?? []).join('')
        if (at < text.length) out += text[at]
    }
    return out
}
