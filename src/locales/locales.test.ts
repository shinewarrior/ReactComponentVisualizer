import { expect, it } from 'vitest'
import en from './en.json'
import tr from './tr.json'

/** Flat key → placeholder list, in the form { "source.file": ["{{path}}"] }. */
function flatten(value: object, prefix = ''): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, v]) =>
      typeof v === 'string'
        ? [[prefix + key, (v.match(/{{\w+}}/g) ?? []).sort()]]
        : Object.entries(flatten(v, `${prefix}${key}.`)),
    ),
  )
}

it('Turkish and English have the same keys and placeholders', () => {
  expect(flatten(en)).toEqual(flatten(tr))
})
