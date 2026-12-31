const fs = require("fs");
const path = require("path");
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion
} = require("@whiskeysockets/baileys");
const pino = require("pino");
const config = require("./config");
const { downloadSessionFromMega } = require("./mega");
const {
  loadGreetingConfig,
  saveGreetingConfig,
  hasSentToChat,
  markSentToChat,
  clearSentChat,
  loadStats,
  incrementWishReceived,
  incrementGreetingSent,
  setLiveTracker
} = require("./store");

const processingChats = new Set();
let activeSock = null;
let reconnectTimer = null;

function formatStatsMessage(stats, statusText = "Active") {
  const sentChatsPath = path.join(config.dataDir, "sent_chats.json");
  let uniqueChats = 0;
  try {
    if (fs.existsSync(sentChatsPath)) {
      const parsed = JSON.parse(fs.readFileSync(sentChatsPath, "utf8"));
      uniqueChats = Array.isArray(parsed) ? parsed.length : 0;
    }
  } catch {
    uniqueChats = 0;
  }

  const now = new Date().toLocaleString("en-GB", {
    timeZone: "Asia/Colombo",
    hour12: true
  });

  return [
    "📊 *2027 New Year Greeting Live Stats*",
    "",
    `📥 *Wish Messages Received:* ${stats.wishesReceived}`,
    `📤 *Greetings Sent:* ${stats.greetingsSent}`,
    `👥 *Unique Inbox Chats:* ${uniqueChats}`,
    `🔄 *Status:* ${statusText}`,
    `🕒 *Updated:* ${now}`,
    "",
    "> © ᴩᴏᴡᴇʀᴇᴅ ʙʏ ɴᴇᴛʜᴍɪɴᴀ ᴏꜰᴄ ᴄᴏᴍᴍᴜɴɪᴛʏ 👨🏻‍💻 ||"
  ].join("\n");
}

async function syncLiveStatsMessage(sock, statusText = "Active") {
  const stats = loadStats();
  if (!stats.liveTracker?.chatJid || !stats.liveTracker?.messageId) return;

  const text = formatStatsMessage(stats, statusText);
  await sock
    .sendMessage(stats.liveTracker.chatJid, {
      text,
      edit: {
        remoteJid: stats.liveTracker.chatJid,
        fromMe: true,
        id: stats.liveTracker.messageId
      }
    })
    .catch(() => {});
}

function extractText(msg) {
  const m = msg.message;
  if (!m) return "";
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    ""
  ).trim();
}

function normalizeDigits(jid = "") {
  return jid.split("@")[0].split(":")[0].replace(/\D/g, "");
}

function isOwnerMessage(sock, msg, remoteJid) {
  if (msg.key.fromMe) return true;
  const sender = msg.key.participant || remoteJid || "";
  const senderDigits = normalizeDigits(sender);
  const botDigits = normalizeDigits(sock.user?.id || "");
  if (botDigits && senderDigits === botDigits) return true;

  const allowedOwners = (config.ownerNumbers || []).map((n) => normalizeDigits(String(n)));
  return allowedOwners.includes(senderDigits);
}

function matchesWishKeyword(text) {
  const lower = text.toLowerCase();
  return config.keywords.some((kw) => lower.includes(kw.toLowerCase()));
}

function formatGreeting(template, senderName) {
  const safeName = (senderName || "Friend").trim();
  return template
    .replace(/\{name\}/gi, safeName)
    .replace(/\{sendername\}/gi, safeName);
}

function toInboxJid(input) {
  const trimmed = input.trim();
  if (trimmed.endsWith("@s.whatsapp.net") || trimmed.endsWith("@lid")) return trimmed;
  const digits = trimmed.replace(/\D/g, "");
  return digits ? `${digits}@s.whatsapp.net` : null;
}

async function prepareSession() {
  const credsPath = path.join(config.authDir, "creds.json");
  if (config.sessionId) {
    console.log("Downloading session from MEGA SESSION_ID...");
    await downloadSessionFromMega(config.sessionId, credsPath);
    console.log("Session ready (no QR needed).");
  } else if (!fs.existsSync(credsPath)) {
    throw new Error("SESSION_ID is not set and auth_info/creds.json was not found.");
  }
}

function scheduleReconnect(delayMs = 3000) {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    startBot().catch((err) => {
      console.error("Reconnect failed:", err);
      scheduleReconnect(10000);
    });
  }, delayMs);
}

async function startBot() {
  if (activeSock) {
    try {
      activeSock.ev.removeAllListeners("creds.update");
      activeSock.ev.removeAllListeners("connection.update");
      activeSock.ev.removeAllListeners("messages.upsert");
      activeSock.ws?.close();
    } catch (_) {}
    activeSock = null;
  }

  await prepareSession();

  const { state, saveCreds } = await useMultiFileAuthState(config.authDir);
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: "silent" }),
    printQRInTerminal: false,
    markOnlineOnConnect: false,
    syncFullHistory: false
  });
  activeSock = sock;

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", async ({ connection, lastDisconnect }) => {
    if (connection === "open") {
      await sock.sendPresenceUpdate("unavailable").catch(() => {});
      await syncLiveStatsMessage(sock, "Online & Watching");
      console.log("Bot connected via SESSION_ID.");
    }

    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code !== DisconnectReason.loggedOut) {
        console.log(`Connection closed (${code}). Reconnecting...`);
        scheduleReconnect(3000);
      } else {
        console.error("Session logged out (401). Generate a new SESSION_ID via pair.js.");
        process.exit(1);
      }
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;

    for (const msg of messages) {
      if (!msg.message) continue;
      const remoteJid = msg.key.remoteJid;
      if (!remoteJid || remoteJid === "status@broadcast") continue;

      const isGroup = remoteJid.endsWith("@g.us");
      const text = extractText(msg);
      if (!text) continue;

      // Owner commands
      if (text.startsWith(config.prefix) && isOwnerMessage(sock, msg, remoteJid)) {
        const [rawCmd, ...rest] = text.slice(config.prefix.length).trim().split(/\s+/);
        const cmdName = (rawCmd || "").toLowerCase();
        const argText = text.slice(config.prefix.length + rawCmd.length).trim();

        if (cmdName === "stats") {
          const stats = loadStats();
          const sent = await sock.sendMessage(remoteJid, {
            text: formatStatsMessage(stats, "Live Tracking Active")
          });
          if (sent?.key?.id) {
            setLiveTracker(remoteJid, sent.key.id);
          }
          continue;
        }

        if (cmdName === "setwish") {
          if (!argText) {
            await sock.sendMessage(remoteJid, {
              text: "Usage: !setwish <message>\nUse {name} where sender's name should appear."
            });
            continue;
          }
          saveGreetingConfig({ greeting: argText });
          await sock.sendMessage(remoteJid, { text: "Greeting template updated." });
          continue;
        }

        if (cmdName === "setimg") {
          const url = rest[0];
          if (!url || !/^https?:\/\//i.test(url)) {
            await sock.sendMessage(remoteJid, { text: "Usage: !setimg <https://image-url>" });
            continue;
          }
          saveGreetingConfig({ imageUrl: url });
          await sock.sendMessage(remoteJid, { text: "Greeting image URL updated." });
          continue;
        }

        if (cmdName === "getwish") {
          const current = loadGreetingConfig();
          await sock.sendMessage(remoteJid, {
            text: `Image: ${current.imageUrl}\n\nTemplate:\n${current.greeting}`
          });
          continue;
        }

        if (cmdName === "resetwish") {
          const target = rest[0] ? toInboxJid(rest[0]) : (!isGroup ? remoteJid : null);
          if (!target) {
            await sock.sendMessage(remoteJid, { text: "Usage: !resetwish <number|jid>" });
            continue;
          }
          const cleared = clearSentChat(target);
          await sock.sendMessage(remoteJid, {
            text: cleared ? `Reset greeting lock for ${target}.` : `No record for ${target}.`
          });
          continue;
        }
      }

      // Inbox-only auto-greeting
      if (isGroup || msg.key.fromMe) continue;
      if (!matchesWishKeyword(text)) continue;
      if (hasSentToChat(remoteJid) || processingChats.has(remoteJid)) continue;

      processingChats.add(remoteJid);
      incrementWishReceived();
      await syncLiveStatsMessage(sock, "Wish Received");

      try {
        await sock.sendPresenceUpdate("available", remoteJid).catch(() => {});

        await sock.sendMessage(remoteJid, {
          react: { text: "🎉", key: msg.key }
        });

        const { greeting, imageUrl } = loadGreetingConfig();
        const senderName = msg.pushName || normalizeDigits(remoteJid) || "Friend";
        const caption = formatGreeting(greeting, senderName);

        const sentGreeting = await sock.sendMessage(remoteJid, {
          image: { url: imageUrl },
          caption
        });

        if (sentGreeting?.key) {
          await sock.sendMessage(remoteJid, {
            react: { text: "🎉", key: sentGreeting.key }
          });
        }

        markSentToChat(remoteJid);
        incrementGreetingSent();
        await syncLiveStatsMessage(sock, "Greeting Sent");
      } catch (err) {
        console.error("Failed to send greeting:", err);
      } finally {
        await sock.sendPresenceUpdate("unavailable", remoteJid).catch(() => {});
        processingChats.delete(remoteJid);
      }
    }
  });
}

startBot().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
