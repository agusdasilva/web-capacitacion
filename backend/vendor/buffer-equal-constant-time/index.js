'use strict';

// Local replacement for buffer-equal-constant-time@1.0.1.
//
// Why: the original reads SlowBuffer.prototype.equal at load time, and
// SlowBuffer was removed in Node 26, so requiring jsonwebtoken (jws -> jwa ->
// this module) crashed. This version uses crypto.timingSafeEqual instead and
// never references SlowBuffer.
//
// Remove when jwa stops depending on buffer-equal-constant-time, or when the
// upstream package supports Node 26 (then drop the npm "overrides" entry).

const crypto = require('crypto');

function bufferEq(a, b) {
  if (!Buffer.isBuffer(a) || !Buffer.isBuffer(b)) {
    return false;
  }
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

module.exports = bufferEq;

const origBufEqual = Buffer.prototype.equal;

bufferEq.install = function install() {
  Buffer.prototype.equal = function equal(that) {
    return bufferEq(this, that);
  };
};

bufferEq.restore = function restore() {
  Buffer.prototype.equal = origBufEqual;
};
