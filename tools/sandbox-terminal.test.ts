import { describe, it, expect } from 'vitest'
import { renderAnsi } from './sandbox-terminal.mjs'

describe('renderAnsi', () => {
    const entity = (type: string, offset: number, length: number, url?: string) => ({ type, offset, length, url })
    const plain = (text: string, ...entities: ReturnType<typeof entity>[]) => renderAnsi(text, entities).replace(/\x1b\[[\d;]*m/g, '')
    // ANSI sequences as `{1;3}`, for legibility
    const styled = (text: string, ...entities: ReturnType<typeof entity>[]) =>
        renderAnsi(text, entities).replace(/\x1b\[([\d;]*)m/g, '{$1}')

    it('styles each kind of entity', () => {
        const codes = { bold: 1, italic: 3, underline: 4, strikethrough: 9, spoiler: 7, code: 36, pre: 36 }
        for (const [type, code] of Object.entries(codes)) {
            expect(styled('a b', entity(type, 0, 1))).toBe(`{${code}}a{0} b`)
        }
    })

    it('combines nested and overlapping entities', () => {
        expect(styled('abc', entity('bold', 0, 3), entity('italic', 1, 1))).toBe('{1}a{0}{1;3}b{0}{1}c{0}')
        expect(styled('abc', entity('bold', 0, 2), entity('italic', 1, 2))).toBe('{1}a{0}{1;3}b{0}{3}c{0}')
    })

    it('counts offsets in UTF-16 units, and never splits a surrogate pair', () => {
        expect(styled('🔥ab', entity('bold', 2, 1))).toBe('🔥{1}a{0}b')
        expect(styled('🔥a', entity('bold', 1, 1))).toBe('{1}🔥{0}a')
        expect(styled('a🔥', entity('bold', 0, 2))).toBe('{1}a🔥{0}')
    })

    it('shows the links\' URLs', () => {
        expect(plain('see it now', entity('text_link', 4, 2, 'https://a.b'))).toBe('see it (https://a.b) now')
        expect(styled('it', entity('text_link', 0, 2, 'https://a.b'), entity('bold', 0, 2))).toBe('{34;1}it{0}{2} (https://a.b){0}')
    })

    it('puts a bar at each line of a quote', () => {
        expect(plain('a\nb\n\nc\nd', entity('blockquote', 2, 4))).toBe('a\n┃ b\n┃ \n┃ c\nd')
        expect(plain('a\nb\nc', entity('blockquote', 2, 2))).toBe('a\n┃ b\nc')
        expect(styled('a\nb', entity('blockquote', 0, 3), entity('bold', 0, 3))).toBe('{2}┃ {0}{1}a{0}\n{2}┃ {0}{1}b{0}')
    })

    it('gives a quote its own lines', () => {
        expect(plain('abc', entity('blockquote', 1, 1))).toBe('a\n┃ b\nc')
        expect(plain('ab', entity('text_link', 0, 1, 'u:'), entity('blockquote', 0, 1))).toBe('┃ a (u:)\nb')
    })

    it('shows an expandable quote in full, and says it is collapsed in the chat', () => {
        expect(plain('a\nb', entity('expandable_blockquote', 0, 3))).toBe('┃ [collapsed in the chat]\n┃ a\n┃ b')
    })
})
