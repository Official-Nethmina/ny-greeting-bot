const fs = require("fs");
const path = require("path");
const config = require("./config");

const configPath = path.join(config.dataDir, "greeting_config.json");
const sentChatsPath = path.join(config.dataDir, "sent_chats.json");
const statsPath = path.join(config.dataDir, "stats.json");

function ensureDirs() {
  fs.mkdirSync(config.dataDir, { recursive: true });

  if (!fs.existsSync(configPath)) {
    fs.writeFileSync(
      configPath,
      JSON.stringify(
        {
          greeting: config.defaultGreeting,
          imageUrl: config.defaultImageUrl
        },
        null,
        2
      )
    );
  }

  if (!fs.existsSync(sentChatsPath)) {
    fs.writeFileSync(sentChatsPath, JSON.stringify([], null, 2));
  }

  if (!fs.existsSync(statsPath)) {
    fs.writeFileSync(
      statsPath,
      JSON.stringify(
        {
          wishesReceived: 0,
          greetingsSent: 0,
          liveTracker: null // { chatJid, messageId }
        },
        null,
        2
      )
    );
  }
}

function loadGreetingConfig() {
  ensureDirs();
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, "utf8"));
    return {
      greeting:
        typeof parsed.greeting === "string" && parsed.greeting.trim()
          ? parsed.greeting
          : config.defaultGreeting,
      imageUrl:
        typeof parsed.imageUrl === "string" && parsed.imageUrl.trim()
          ? parsed.imageUrl.trim()
          : config.defaultImageUrl
    };
  } catch {
    return {
      greeting: config.defaultGreeting,
      imageUrl: config.defaultImageUrl
    };
  }
}

function saveGreetingConfig(next) {
  ensureDirs();
  const current = loadGreetingConfig();
  const updated = {
    greeting: next.greeting ?? current.greeting,
    imageUrl: next.imageUrl ?? current.imageUrl
  };
  fs.writeFileSync(configPath, JSON.stringify(updated, null, 2));
  return updated;
}

function loadSentChats() {
  ensureDirs();
  try {
    const arr = JSON.parse(fs.readFileSync(sentChatsPath, "utf8"));
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function hasSentToChat(jid) {
  return loadSentChats().has(jid);
}

function markSentToChat(jid) {
  const set = loadSentChats();
  set.add(jid);
  fs.writeFileSync(sentChatsPath, JSON.stringify([...set], null, 2));
}

function clearSentChat(jid) {
  const set = loadSentChats();
  const existed = set.delete(jid);
  fs.writeFileSync(sentChatsPath, JSON.stringify([...set], null, 2));
  return existed;
}

function loadStats() {
  ensureDirs();
  try {
    const parsed = JSON.parse(fs.readFileSync(statsPath, "utf8"));
    return {
      wishesReceived: Number(parsed.wishesReceived) || 0,
      greetingsSent: Number(parsed.greetingsSent) || 0,
      liveTracker: parsed.liveTracker || null
    };
  } catch {
    return { wishesReceived: 0, greetingsSent: 0, liveTracker: null };
  }
}

function saveStats(next) {
  ensureDirs();
  fs.writeFileSync(statsPath, JSON.stringify(next, null, 2));
  return next;
}

function incrementWishReceived() {
  const s = loadStats();
  s.wishesReceived += 1;
  return saveStats(s);
}

function incrementGreetingSent() {
  const s = loadStats();
  s.greetingsSent += 1;
  return saveStats(s);
}

function setLiveTracker(chatJid, messageId) {
  const s = loadStats();
  s.liveTracker = { chatJid, messageId };
  return saveStats(s);
}

module.exports = {
  loadGreetingConfig,
  saveGreetingConfig,
  hasSentToChat,
  markSentToChat,
  clearSentChat,
  loadStats,
  incrementWishReceived,
  incrementGreetingSent,
  setLiveTracker
};
