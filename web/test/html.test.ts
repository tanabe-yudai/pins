import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { html, isSafeHtml, legacyPluginHtml, markupOf } from '../src/lib/html.ts';

describe('html', () => {
  it('shows each value as text, between tags and in quoted attributes', () => {
    const cases: [string | number, string][] = [
      ['A & B <b>C</b>', 'A &amp; B &lt;b&gt;C&lt;/b&gt;'],
      [`"double" 'single'`, '&quot;double&quot; &#39;single&#39;'],
      ['&amp; as typed', '&amp;amp; as typed'],
      ['東京都渋谷区', '東京都渋谷区'],
      [1500, '1500'],
    ];
    for (const [value, text] of cases) {
      assert.equal(markupOf(html`<p>${value}</p>`), `<p>${text}</p>`);
      assert.equal(markupOf(html`<p title="${value}">`), `<p title="${text}">`);
      assert.equal(markupOf(html`<p title='${value}'>`), `<p title='${text}'>`);
    }
  });

  it('puts in templates and arrays of them as HTML, without escaping them again', () => {
    const inner = html`<b>${'A & B'}</b>`;
    const list = [html`<li>&amp;</li>`, html`<li>${inner}</li>`];
    assert.equal(
      markupOf(html`<p>${inner}</p><ul>${list}</ul>`),
      '<p><b>A &amp; B</b></p><ul><li>&amp;</li><li><b>A &amp; B</b></li></ul>'
    );
  });

  it('shows nothing for null and undefined', () => {
    assert.equal(markupOf(html`<p>${null}${undefined}</p>`), '<p></p>');
  });
});

describe('isSafeHtml', () => {
  it('is true only for what html`` makes', () => {
    const cases: [unknown, boolean][] = [
      [html`<b></b>`, true],
      ['<b></b>', false],
      [{ markup: '<b></b>' }, false],
      [null, false],
    ];
    for (const [value, expected] of cases) assert.equal(isSafeHtml(value), expected);
  });
});

describe('legacyPluginHtml', () => {
  it('takes a string as HTML', () => {
    assert.equal(markupOf(html`<div>${legacyPluginHtml('<b>1</b>')}</div>`), '<div><b>1</b></div>');
  });
});
