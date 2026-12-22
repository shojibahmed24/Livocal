'use strict';

/**
 * Serialize a value for embedding inside an inline <script> block.
 * Escapes characters that can terminate or confuse script/data contexts so
 * attacker-controlled profile names or ids cannot break out of JavaScript.
 */
export function scriptJson(value) {
  return (JSON.stringify(value) ?? 'null')
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
