'use strict';
// Keep the last `limit` UTF-16 code units of a text and say how much was left out.
// A cut that lands inside a surrogate pair drops the orphaned half instead of handing on a broken character.
function keepTail(text, limit) {
  text = String(text ?? '');
  if (text.length <= limit) return { text, omitted: 0, total: text.length };
  let start = text.length - limit;
  const first = text.charCodeAt(start);
  if (first >= 0xDC00 && first <= 0xDFFF) start++;
  return { text: text.slice(start), omitted: start, total: text.length };
}
module.exports = { keepTail };
