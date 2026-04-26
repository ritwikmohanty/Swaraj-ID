/**
 * Shared menu message builder (used by message.js and agent5 to avoid circular dependency).
 */

function buildMenuMessage(worker) {
  let msg = '';
  if (worker) {
    msg += `Namaste ${worker.name}! 🙏 (ID: ${worker.workerId})\n\n`;
  } else {
    msg += `Namaste! Swaraj-ID mein aapka swagat hai. 🙏\n\n`;
  }

  msg += '📋 Kya karna hai? Number bhejein:\n\n';
  msg += '1️⃣  Kaam Dhundo (Job Finder)\n';
  msg += '2️⃣  Paisa Suraksha (Wage Protector)\n';
  msg += '3️⃣  Suraksha & Swasthya (Safety Guardian)\n';
  msg += '4️⃣  Haq & Shikayat (Rights Advocate)\n';
  msg += '5️⃣  Skill & Score (Skill Builder)\n\n';
  msg += '🎤 Ya voice note bhejein — AI samajh lega!';

  return msg;
}

module.exports = { buildMenuMessage };
