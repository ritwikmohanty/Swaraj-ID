/**
 * VerificationCode Mongoose Model
 * 8-character codes for contractor lookup
 */

const mongoose = require('mongoose');
const crypto = require('crypto');

const verificationCodeSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true },
  workerId: { type: String, required: true },
  expiresAt: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now }
}, { timestamps: true });

verificationCodeSchema.index({ expiresAt: 1 }); // For TTL cleanup

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Avoid 0,O,1,I
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += chars.charAt(crypto.randomInt(0, chars.length));
  }
  return code;
}

module.exports = mongoose.model('VerificationCode', verificationCodeSchema);
module.exports.generateCode = generateCode;
