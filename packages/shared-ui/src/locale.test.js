import test from 'node:test'
import assert from 'node:assert/strict'
import { createFormatters, createMessages, html, toHtml } from './index.js'
const date = '2026-01-01T01:30:00Z'

test('Intl formats respect locale, zone, currencies, lists and relative time', () => {
  for (const locale of ['en-US', 'es-US', 'ar-SA']) {
    const f = createFormatters({ locale, timeZone: 'America/Los_Angeles' })
    assert.equal(toHtml(f.date(date)), new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: f.timeZone }).format(new Date(date)))
    assert.equal(toHtml(f.time(date)), new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: f.timeZone }).format(new Date(date)))
    assert.equal(toHtml(f.number(1234.5)), new Intl.NumberFormat(locale).format(1234.5))
    for (const currency of ['USD','EUR','JPY']) assert.equal(toHtml(f.currency(1234.5, currency)), new Intl.NumberFormat(locale, { style: 'currency', currency }).format(1234.5))
    assert.equal(toHtml(f.list(['A','B'])), new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(['A','B']))
    assert.equal(toHtml(f.relativeTime(-1,'day')), new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-1,'day'))
  }
  assert.match(toHtml(createFormatters({ locale: 'en-US', timeZone: 'America/Los_Angeles' }).date(date)), /Dec 31, 2025/)
  assert.match(toHtml(createFormatters({ locale: 'en-US', timeZone: 'UTC' }).date(date)), /Jan 1, 2026/)
  assert.match(toHtml(createFormatters({ locale: 'en-US', timeZone: 'America/Los_Angeles' }).date('2026-01-01')), /Jan 1, 2026/, 'calendar dates never shift to the prior day')
  assert.equal(createFormatters({ locale: '<script>', timeZone: '../bad' }).timeZone, 'UTC')
})

test('person names honor a preferred display name and bounded structured ordering', () => {
  const en=createFormatters({locale:'en-US'}), ja=createFormatters({locale:'ja-JP'})
  assert.equal(toHtml(en.personName({ givenName:'Ada',familyName:'Lovelace' })), 'Ada Lovelace')
  assert.equal(toHtml(ja.personName({ givenName:'太郎',familyName:'山田' })), '山田太郎')
  assert.equal(toHtml(ja.personName({ displayName:'Taro Yamada' })), 'Taro Yamada')
  assert.equal(toHtml(en.personName({givenName:'Ada',familyName:'Lovelace'},{order:'family-first'})), 'Lovelace Ada')
})
const catalogs={
 'en-US': { pending:'{name}, {count, plural, =0 {nothing is waiting} one {# request is waiting} other {# requests are waiting}}.', sourceOnly:'{count, plural, one {One item} other {# items}}', nested:'{groups, plural, one {{people, plural, one {# person} other {# people}} in one group} other {# groups}}', place:'{rank, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}' },
 'es-US': { pending:'{name}, {count, plural, =0 {no hay solicitudes pendientes} one {hay # solicitud pendiente} other {hay # solicitudes pendientes}}.' },
}
test('whole messages have named values, exact/cardinal/ordinal/nested plurals and source fallback', () => {
 const en=createMessages(catalogs,{language:'en-US'}), es=createMessages(catalogs,{language:'es-MX',locale:'es-US'})
 assert.equal(toHtml(en.message('pending',{name:'Ada',count:1})), 'Ada, 1 request is waiting.')
 assert.equal(toHtml(es.message('pending',{name:'Ada',count:2})), 'Ada, hay 2 solicitudes pendientes.')
 assert.equal(toHtml(es.message('pending',{name:'Ada',count:0})), 'Ada, no hay solicitudes pendientes.')
 assert.equal(toHtml(es.message('sourceOnly',{count:1})), 'One item')
 assert.equal(toHtml(createMessages(catalogs,{language:'ar-SA',locale:'ar-SA'}).message('sourceOnly',{count:2})), `${new Intl.NumberFormat('ar-SA').format(2)} items`)
 assert.equal(toHtml(en.message('nested',{groups:1,people:2})), '2 people in one group')
 assert.equal(toHtml(en.message('place',{rank:22})), '22nd')
 assert.equal(toHtml(es.message('unknown')), 'unknown')
})

test('every helper returns safely composable markup, including adversarial interpolation and catalog text', () => {
 const attack='<img src=x onerror=alert(1)>', f=createFormatters(), m=createMessages({'en-US':{greeting:'Hello {name}; <b>literal</b>'}})
 for(const fragment of [f.personName({displayName:attack}),f.list([attack,'B']),m.message('greeting',{name:attack}),m.message(attack)]) {
   const out=toHtml(html`<div>${fragment}</div>`)
   assert.ok(!out.includes('<img')&&!out.includes('<b>literal'))
   assert.ok(out.includes('&lt;'))
   assert.ok(!out.includes('&amp;lt;'),'escaped exactly once')
 }
 assert.throws(()=>m.message('greeting',{name:{toString:()=>attack}}),TypeError)
 assert.throws(()=>f.number('1'),TypeError);assert.throws(()=>f.date('not a date'))
 assert.throws(()=>f.currency(1,'<USD>'));assert.throws(()=>f.relativeTime(Infinity))
})

test('malformed or overbounded message catalogs fail closed without execution', () => {
 for(const source of ['{x, plural, one {one}}','{x, select, other {no}}','{x','extra }','{x, plural, other {a} other {b}}','x'.repeat(20001)]) assert.throws(()=>createMessages({'en-US':{bad:source}}))
 const m=createMessages(catalogs)
 assert.throws(()=>m.message('pending',{count:1}),/Missing message value/)
 assert.throws(()=>m.message('pending',{name:'Ada',count:NaN}),TypeError)
 assert.throws(()=>createMessages({'en-US':{huge:'{name}'.repeat(20)}}).message('huge',{name:'x'.repeat(10000)}),/output limit/)
})

test('plain message text preserves literal entities through nested translation and final rendering', () => {
  const copy = createMessages({ 'en-US': { inner: '{value}', label: 'Review {name}' } })
  const value = 'A &lt; B & "C"'
  const name = copy.messageText('inner', { value })
  assert.equal(name, value)
  assert.equal(toHtml(copy.message('label', { name })), 'Review A &amp;lt; B &amp; &quot;C&quot;')
})
