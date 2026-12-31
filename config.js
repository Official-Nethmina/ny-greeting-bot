module.exports = {
  prefix: "!",
  // GitHub Actions Secret (SESSION_ID) use karanawa; local test walata fallback
  sessionId: process.env.SESSION_ID || "",
  // Owner numbers (digits only)
  ownerNumbers: (process.env.OWNER_NUMBERS || "94760860835")
    .split(",")
    .map((s) => s.replace(/\D/g, ""))
    .filter(Boolean),
  authDir: "./auth_info",
  dataDir: "./data",
  keywords: ["happy", "new", "year", "සුභ", "සුබ", "වේවා"],
  defaultImageUrl: "https://pomf2.lain.la/f/edkkpe65.jpg",
  defaultGreeting: [
    "✨🎆 *සුභ නව වසරක් වේවා 2027!* 🎆✨",
    "🎉 *Happy New Year 2027, \u200e{name}!* 🎉",
    "",
    "ලැබුවා වූ 2027 නව වසර ඔබටත් ඔබේ පවුලේ සැමටත් නිරෝගී සුවය, සතුට, සාමය සහ සියලු පැතුම් ඉටුවන සුබම සුබ නව වසරක් වේවා! 🌟💖",
    "",
    "Wishing you and your loved ones joy, good health, peace, and endless success throughout 2027! 🥂✨",
    "",
    "> © ᴩᴏᴡᴇʀᴇᴅ ʙʏ ɴᴇᴛʜᴍɪɴᴀ ᴏꜰᴄ ᴄᴏᴍᴍᴜɴɪᴛʏ 👨🏻‍💻 ||"
  ].join("\n")
};
