// What `npm run sandbox` prints: on a terminal, texts formatted as in the chat and the tool's
// own lines dimmed or red, to tell them from a script's; elsewhere plain text, with the
// entities as tags, for programs to read.

import { LIMITS, renderEntities } from './sandbox.mjs'

// SGR parameters
const DIM = '2'
const RED = '31'
const STYLES = {
    bold: '1',
    italic: '3',
    underline: '4',
    strikethrough: '9',
    spoiler: '7',
    code: '36',
    pre: '36',
    text_link: '34',
    url: '34',
}

const paint = (text, style) => style !== '' && text !== '' ? `\x1b[${style}m${text}\x1b[0m` : text

/**
 * A text as a terminal shows it, its entities as ANSI styles. As in the chat, a quote is a
 * block of its own: it starts and ends a line even where the text has no newline.
 */
export function renderAnsi(text, entities) {
    let out = ''
    let run = ''
    let runStyle = ''
    let lineStart = true
    const put = (piece, style = '') => {
        if (style !== runStyle) {
            out += paint(run, runStyle)
            run = ''
            runStyle = style
        }
        run += piece
        lineStart = piece.endsWith('\n')
    }

    let active = []
    const moveTo = (next) => {
        for (const entity of active) {
            if (entity.type === 'text_link' && !next.includes(entity)) put(` (${entity.url})`, DIM)
        }
        active = next
    }
    const quoteIn = (list) => list.find(({ type }) => type === 'blockquote' || type === 'expandable_blockquote')

    let at = 0
    // By code point: an entity that covers half of a surrogate pair styles all of it
    for (const char of text) {
        const next = entities.filter(({ offset, length }) => offset < at + char.length && offset + length > at)
        const left = quoteIn(active)
        const quote = quoteIn(next)
        moveTo(next)
        if (quote !== left) {
            if (!lineStart && (quote || char !== '\n')) put('\n')
            if (quote?.type === 'expandable_blockquote') {
                put('┃ [collapsed in the chat]', DIM)
                put('\n')
            }
        }
        if (quote && lineStart) put('┃ ', DIM)
        // An unstyled newline keeps inverse and underline off the rest of the line
        if (char === '\n') put(char)
        else put(char, [...new Set(next.map(({ type }) => STYLES[type]).filter(Boolean))].join(';'))
        at += char.length
    }
    moveTo([])
    return out + paint(run, runStyle)
}

const isStyled = (stream) => Boolean(stream.isTTY) && !process.env.NO_COLOR

/** Prints a line of the tool's own */
export function showNote(text) {
    console.log(isStyled(process.stdout) ? paint(text, DIM) : text)
}

/** Prints what went wrong, on stderr */
export function showProblem(text) {
    console.error(isStyled(process.stderr) ? paint(text, RED) : text)
}

/** A line on a run: its text's length against the limit, its entities and, if asked, its time */
export function statusOf({ result: { text, entities }, elapsedMs }, { time }) {
    const status = `OK: ${text.length}/${LIMITS.textLength} characters, ${entities.length} entities`
    return time ? `${status}, ${Math.round(elapsedMs)} ms` : status
}

/** Prints a script's answer, after its warnings */
export function showRun(run) {
    const { result: { text, entities }, warnings } = run
    const styled = isStyled(process.stdout)
    for (const warning of warnings) showProblem(`warning: ${warning}`)
    console.log(styled ? renderAnsi(text, entities) : renderEntities(text, entities))
    showNote(`\n${statusOf(run, { time: styled })}`)
}
