import { expect, it } from 'vitest'
import en from './en.json'
import tr from './tr.json'

/** { "source.file": ["{{path}}"] } biçiminde düz anahtar → yer tutucu listesi. */
function flatten(value: object, prefix = ''): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, v]) =>
      typeof v === 'string'
        ? [[prefix + key, (v.match(/{{\w+}}/g) ?? []).sort()]]
        : Object.entries(flatten(v, `${prefix}${key}.`)),
    ),
  )
}

it('Türkçe ve İngilizce aynı anahtarlara ve yer tutuculara sahip', () => {
  expect(flatten(en)).toEqual(flatten(tr))
})
