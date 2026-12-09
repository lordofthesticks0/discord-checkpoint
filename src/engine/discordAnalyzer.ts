import type { CheckpointData } from '../types';

export type TimeframeMode = 'last-365' | 'all-time';

export interface LiveProgress {
  phase: 'reading-index' | 'account' | 'messages' | 'activity' | 'finalizing';
  detail: string;
  /** 0..100 overall estimated progress */
  percent: number;
  bytesProcessed: number;
  totalBytes: number;
  messagesFound: number;
  emojisFound: number;
  voiceMinutesFound: number;
  activityEventsMatched: number;
  activityFilesDone: number;
  activityFilesTotal: number;
}

export interface AnalysisResult {
  data: CheckpointData;
  /** Raw bytes + mime for locally embedded images extracted from the archive */
  embeddedBlobs: {
    userAvatar?: { bytes: Uint8Array; mime: string };
    guildIcons: Record<string, { bytes: Uint8Array; mime: string }>;
  };
  meta: {
    hasActivity: boolean;
    elapsedMs: number;
    archiveFormat: string;
  };
}

const TARGET_EVENTS = new Set<string>([
  'voice_disconnect',
  'leave_voice_channel',
  'voice_user_leave_channel',
  'join_call',
  'start_call',
  'launch_game',
  'slayer_launch_game',
  'running_game_heartbeat',
  'application_closed',
  'add_reaction',
  'guild_viewed',
  'channel_opened',
  'send_message',
]);

const CUSTOM_EMOJI_RE = /<(a?):([a-zA-Z0-9_~]+):(\d+)>/g;
const MENTION_RE = /<@!?(\d+)>/g;
const UNICODE_EMOJI_RE =
  /(?:\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D(?:\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?))*)/gu;

// Popular Steam AppIDs for games whose Discord activity events omit steam distributor metadata
const KNOWN_STEAM_IDS: Record<string, string> = {
  'TEKKEN 8': '1778820',
  'GUILTY GEAR -STRIVE-': '1384160',
  'Guilty Gear: Strive': '1384160',
  'Cyberpunk 2077': '1091500',
  'Kerbal Space Program': '220200',
  'Cities: Skylines': '255710',
  'Subnautica 2': '1962700',
  Subnautica: '264710',
  'Red Dead Redemption 2': '1174180',
  DELTARUNE: '1671210',
  UNDERTALE: '391540',
  'Bloons TD 6': '960090',
  'Left 4 Dead 2': '550',
  'Outer Wilds': '753640',
  'Far Cry 4': '298110',
  Brawlhalla: '291550',
  "Assassin's Creed IV Black Flag": '242050',
  'Portal 2': '620',
  "Don't Starve Together": '322330',
  'Counter-Strike 2': '730',
  'Counter-Strike: Global Offensive': '730',
  'Dota 2': '570',
  'Apex Legends': '1172470',
  'ELDEN RING': '1245620',
  "Baldur's Gate 3": '1086940',
  'Lethal Company': '1966720',
  'HELLDIVERS 2': '553850',
  'Marvel Rivals': '2767030',
  'Grand Theft Auto V': '271590',
  'Stardew Valley': '413150',
  Terraria: '105600',
  'Hollow Knight': '367520',
  'Team Fortress 2': '440',
  'Rocket League': '252950',
  'Overwatch 2': '2357570',
  'Destiny 2': '1085660',
  'Dead by Daylight': '381210',
  'Rust': '252490',
  'Rainbow Six Siege': '359550',
  "Tom Clancy's Rainbow Six Siege": '359550',
  'Warframe': '230410',
  'VRChat': '438100',
  'Palworld': '1623730',
  'Among Us': '945360',
  'Phasmophobia': '739630',
  'Valheim': '892970',
  'Factorio': '427520',
  'RimWorld': '294100',
  'Hades': '1145360',
  'Hades II': '1145350',
  'Monster Hunter: World': '582010',
  'Monster Hunter Wilds': '2246340',
  'Street Fighter 6': '1364780',
  'Ready or Not': '1144200',
  'Yakuza 4 Remastered': '1105500',
  'Yakuza 0': '638970',
  'Persona 5 Royal': '1687950',
  'Persona 3 Reload': '2161700',
  'Risk of Rain 2': '632360',
  'Deep Rock Galactic': '548430',
  'Project Zomboid': '108600',
  'Geometry Dash': '322170',
  'Celeste': '504230',
  'Slay the Spire': '646570',
  'The Binding of Isaac: Rebirth': '250900',
  'Garry\'s Mod': '4000',
  'Content Warning': '2881650',
  'R.E.P.O.': '3241660',
  'Schedule I': '3164500',
  'Balatro': '2379780',
  'PUBG: BATTLEGROUNDS': '578080',
  'Call of Duty': '1938090',
  'War Thunder': '236390',
  'Black Myth: Wukong': '2358720',
  'Satisfactory': '526870',
  'Civilization VI': '289070',
  'Hearts of Iron IV': '394360',
};

const KNOWN_COVER_URLS: Record<string, string> = {
  Minecraft: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co8fu7.jpg',
  'Minecraft: Java Edition': 'https://images.igdb.com/igdb/image/upload/t_cover_big/co8fu7.jpg',
  VALORANT: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co8ok7.jpg',
  Valorant: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co8ok7.jpg',
  'League of Legends': 'https://images.igdb.com/igdb/image/upload/t_cover_big/co49wj.jpg',
  Fortnite: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co3wk8.jpg',
  'Genshin Impact': 'https://images.igdb.com/igdb/image/upload/t_cover_big/co48z1.jpg',
  'Honkai: Star Rail': 'https://images.igdb.com/igdb/image/upload/t_cover_big/co670h.jpg',
  Roblox: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co8a2r.jpg',
  'osu!': 'https://images.igdb.com/igdb/image/upload/t_cover_big/co20b7.jpg',
  'World of Warcraft': 'https://images.igdb.com/igdb/image/upload/t_cover_big/co2l7z.jpg',
};

function extToMime(ext: string): string {
  switch (ext.toLowerCase()) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    default:
      return 'application/octet-stream';
  }
}

/** Complementary error function (Abramowitz & Stegun 7.1.26, max error < 1.5e-7) */
function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const ans =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t *
                                  (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? ans : 2 - ans;
}

function normTopPct(value: number, mean: number, std: number): number {
  const z = (value - mean) / std;
  const sf = 0.5 * erfc(z / Math.SQRT2);
  return Math.max(1, Math.min(99, Math.round(sf * 100)));
}

export function unicodeToTwemojiUrl(char: string): string {
  const cps: number[] = [];
  for (const sym of char) {
    const cp = sym.codePointAt(0);
    if (cp !== undefined) cps.push(cp);
  }
  const hasZwj = cps.includes(0x200d);
  const filtered = hasZwj ? cps : cps.filter((cp) => cp !== 0xfe0f);
  const code = filtered.map((cp) => cp.toString(16)).join('-');
  return `https://cdn.jsdelivr.net/gh/jdecked/twemoji@latest/assets/svg/${code}.svg`;
}

function discordAvatarUrl(uid: string, avatarHash: string | null | undefined): string | null {
  if (!avatarHash) return null;
  const ext = avatarHash.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/avatars/${uid}/${avatarHash}.${ext}?size=256`;
}

function parseTs19(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length < 19) return null;
  let start = 0;
  let end = raw.length;
  while (start < end && (raw[start] === '"' || raw[start] === ' ')) start++;
  while (end > start && (raw[end - 1] === '"' || raw[end - 1] === ' ')) end--;
  if (end - start < 19) return null;
  const s = raw.slice(start, start + 19);
  if (s[4] !== '-' || s[7] !== '-') return null;
  return s;
}

function parseTsMs(ts19: string): number {
  // Fast ISO "YYYY-MM-DDTHH:MM:SS" -> UTC ms
  const y = +ts19.slice(0, 4);
  const mo = +ts19.slice(5, 7) - 1;
  const d = +ts19.slice(8, 10);
  const h = +ts19.slice(11, 13);
  const mi = +ts19.slice(14, 16);
  const s = +ts19.slice(17, 19);
  return Date.UTC(y, mo, d, h, mi, s);
}

function subtractDaysIso(endDay: string, days: number): string {
  const [y, m, d] = endDay.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - days);
  return dt.toISOString().slice(0, 10);
}

function daysBetweenIso(startDay: string, endDay: string): number {
  const a = Date.UTC(+startDay.slice(0, 4), +startDay.slice(5, 7) - 1, +startDay.slice(8, 10));
  const b = Date.UTC(+endDay.slice(0, 4), +endDay.slice(5, 7) - 1, +endDay.slice(8, 10));
  return Math.max(1, Math.round((b - a) / 86400000) + 1);
}

function incMap(map: Map<string, number>, key: string, by = 1): void {
  map.set(key, (map.get(key) || 0) + by);
}

function addToSetMap(map: Map<string, Set<string>>, key: string, val: string): void {
  let s = map.get(key);
  if (!s) {
    s = new Set();
    map.set(key, s);
  }
  s.add(val);
}

/** RFC 4180 CSV parser for older Discord Data Packages that contain messages.csv */
function parseMessagesCsvRecords(text: string): { Timestamp: string; Contents: string; Attachments: string }[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const tsIdx = header.indexOf('timestamp');
  const contentIdx = header.indexOf('contents');
  const attIdx = header.indexOf('attachments');
  if (tsIdx === -1) return [];

  const out: { Timestamp: string; Contents: string; Attachments: string }[] = [];
  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    out.push({
      Timestamp: cols[tsIdx] || '',
      Contents: contentIdx >= 0 ? cols[contentIdx] || '' : '',
      Attachments: attIdx >= 0 ? cols[attIdx] || '' : '',
    });
  }
  return out;
}

interface UserRec {
  id: string;
  username: string;
  global_name: string;
  avatar: string | null;
  avatar_url: string | null;
}

interface GuildRec {
  id: string;
  name: string;
  icon_url: string | null;
}

interface ChannelMeta {
  id: string;
  type: string;
  name: string | null;
  guildId: string | null;
  recipients: string[];
}

interface ChannelMsgStats {
  count: number;
  attachments: number;
  activeDays: Set<string>;
}

interface VoiceSession {
  durationMs: number;
  mutedMs: number;
  speakingMs: number;
  guildId: string | null;
  channelId: string | null;
  channelType: string;
  tsMs: number;
  day: string;
}

interface EmojiEntry {
  kind: 'unicode' | 'custom';
  key: string;
  name: string;
  animated: boolean;
  count: number;
}

interface RawMessageSlim {
  day: string;
  month: string;
  content: string;
  hasAttachment: boolean;
}

export class DiscordAnalyzer {
  private timeframe: TimeframeMode;
  private windowStart: string | null = null;
  private windowEnd: string | null = null;
  private windowLocked = false;

  // Account & Relationships
  private meId = '';
  private meUsername = 'user';
  private meDisplayName = 'Discord User';
  private meAvatarHash: string | null = null;
  private userAvatarBlob?: { bytes: Uint8Array; mime: string };
  private users = new Map<string, UserRec>();

  // Servers
  private guilds = new Map<string, GuildRec>();
  private guildIconBlobs: Record<string, { bytes: Uint8Array; mime: string }> = {};

  // Channels
  private channels = new Map<string, ChannelMeta>();

  // Messages (buffered per channel ONLY when window isn't locked yet; once locked, streamed directly)
  private deferredMessages = new Map<string, RawMessageSlim[]>();
  private minMsgDay: string | null = null;
  private maxMsgDay: string | null = null;

  private totalMessages = 0;
  private monthlyMessages = new Map<string, number>();
  private channelMsgStats = new Map<string, ChannelMsgStats>();
  private mentionsByUser = new Map<string, number>();

  // Emojis
  private emojiMap = new Map<string, EmojiEntry>();
  private totalEmojisInMessages = 0;
  private totalReactions = 0;

  // Activity
  private hasActivity = false;
  private seenEventIds = new Set<string>();
  private seenCallParticipantEvents = new Set<string>();
  private activityGuildMsgCounts = new Map<string, number>();
  private guildActiveDays = new Map<string, Set<string>>();

  // Voice
  private vdSessions = new Map<string, VoiceSession>();
  private lvcSessions = new Map<string, VoiceSession>();
  private vulcSessions: VoiceSession[] = [];
  private callJoinsByUser = new Map<string, number>();

  // Games
  private gameNamesById = new Map<string, string>();
  private gameSteamById = new Map<string, string>();
  private hbSessions = new Map<
    string,
    { gameId: string; gameName: string; steamId: string | null; durationMs: number; day: string }
  >();
  private launchEvents: { gameId: string; gameName: string; day: string; source: string }[] = [];
  private appClosedEvents: { gameId: string; gameName: string; durationS: number; day: string }[] = [];

  // Live counters for progress reporting
  public activityEventsMatched = 0;
  private runningVoiceMs = 0;

  // Date filter years for fast Activity pre-filter
  private allowedYears: string[] | null = null;

  // Activity NDJSON stream decoder state
  private lineDecoder = new TextDecoder('utf-8');
  private leftoverLine = '';

  constructor(timeframe: TimeframeMode = 'last-365') {
    this.timeframe = timeframe;
  }

  public getLiveCounts() {
    return {
      messagesFound: this.totalMessages,
      emojisFound: this.totalEmojisInMessages + this.totalReactions,
      voiceMinutesFound: Math.round(this.runningVoiceMs / 60000),
      activityEventsMatched: this.activityEventsMatched,
    };
  }

  /**
   * Sets and locks the date window (e.g. after scanning Messages/ or from TAR mtime).
   * Flushes any messages that were buffered before the window was known.
   */
  public lockWindow(endDayHint?: string | null): void {
    if (this.windowLocked) return;

    if (this.timeframe === 'all-time') {
      this.windowStart = '2015-01-01';
      this.windowEnd = this.maxMsgDay || endDayHint || new Date().toISOString().slice(0, 10);
      this.allowedYears = null;
    } else {
      const endDay = this.maxMsgDay || endDayHint || new Date().toISOString().slice(0, 10);
      this.windowEnd = endDay;
      this.windowStart = subtractDaysIso(endDay, 364);
      const y1 = this.windowStart.slice(0, 4);
      const y2 = this.windowEnd.slice(0, 4);
      this.allowedYears = y1 === y2 ? [`${y1}-`] : [`${y1}-`, `${y2}-`];
    }

    this.windowLocked = true;

    // Flush deferred messages into filtered counters
    if (this.deferredMessages.size > 0) {
      for (const [cid, list] of this.deferredMessages) {
        for (let i = 0; i < list.length; i++) {
          this.ingestFilteredMessage(cid, list[i]);
        }
      }
      this.deferredMessages.clear();
    }
  }

  public processUserJson(text: string): void {
    try {
      const userData = JSON.parse(text);
      this.meId = String(userData.id || '');
      this.meUsername = userData.username || 'user';
      this.meDisplayName = userData.global_name || this.meUsername;
      this.meAvatarHash = userData.avatar_hash || null;

      if (this.meId) {
        this.users.set(this.meId, {
          id: this.meId,
          username: this.meUsername,
          global_name: this.meDisplayName,
          avatar: this.meAvatarHash,
          avatar_url: discordAvatarUrl(this.meId, this.meAvatarHash),
        });
      }

      const rels = Array.isArray(userData.relationships) ? userData.relationships : [];
      for (const rel of rels) {
        const u = rel.user || {};
        const uid = String(rel.id || u.id || '');
        if (!uid) continue;
        const av = u.avatar || null;
        this.users.set(uid, {
          id: uid,
          username: u.username || `user_${uid.slice(-4)}`,
          global_name: rel.nickname || u.global_name || u.username || `User ${uid.slice(-4)}`,
          avatar: av,
          avatar_url: discordAvatarUrl(uid, av),
        });
      }
    } catch {
      // Ignore malformed user.json
    }
  }

  public processUserAvatar(bytes: Uint8Array, ext: string): void {
    this.userAvatarBlob = { bytes, mime: extToMime(ext) };
  }

  public processServersIndex(text: string): void {
    try {
      const idx = JSON.parse(text) as Record<string, string>;
      for (const [gid, gname] of Object.entries(idx)) {
        const id = String(gid);
        const existing = this.guilds.get(id);
        if (!existing) {
          this.guilds.set(id, { id, name: String(gname || `Server ${id.slice(-4)}`), icon_url: null });
        } else if (gname && !existing.name) {
          existing.name = String(gname);
        }
      }
    } catch {
      // Ignore
    }
  }

  public processGuildJson(guildId: string, text: string): void {
    try {
      const g = JSON.parse(text);
      const id = String(g.id || guildId);
      let entry = this.guilds.get(id);
      if (!entry) {
        entry = { id, name: g.name || `Server ${id.slice(-4)}`, icon_url: null };
        this.guilds.set(id, entry);
      } else if (g.name) {
        entry.name = g.name;
      }

      const iconHash = g.icon_hash || g.icon;
      if (iconHash && !entry.icon_url) {
        const ext = String(iconHash).startsWith('a_') ? 'gif' : 'png';
        entry.icon_url = `https://cdn.discordapp.com/icons/${id}/${iconHash}.${ext}?size=256`;
      }
    } catch {
      // Ignore
    }
  }

  public processGuildIcon(guildId: string, bytes: Uint8Array, ext: string): void {
    this.guildIconBlobs[guildId] = { bytes, mime: extToMime(ext) };
  }

  public processChannelJson(fallbackCid: string, text: string): void {
    try {
      const ch = JSON.parse(text);
      const cid = String(ch.id || fallbackCid);
      const ginfo = ch.guild;
      const gid = ginfo && typeof ginfo === 'object' && ginfo.id ? String(ginfo.id) : null;
      if (gid) {
        const gname = ginfo.name || `Server ${gid.slice(-4)}`;
        const existing = this.guilds.get(gid);
        if (!existing) {
          this.guilds.set(gid, { id: gid, name: gname, icon_url: null });
        } else if (!existing.name) {
          existing.name = gname;
        }
      }
      const recipients = Array.isArray(ch.recipients) ? ch.recipients.map((r: unknown) => String(r)) : [];
      this.channels.set(cid, {
        id: cid,
        type: String(ch.type || ''),
        name: ch.name ? String(ch.name) : null,
        guildId: gid,
        recipients,
      });
    } catch {
      // Ignore
    }
  }

  public processMessagesJson(cid: string, text: string): void {
    try {
      const msgs = JSON.parse(text);
      if (!Array.isArray(msgs)) return;
      for (let i = 0; i < msgs.length; i++) {
        const m = msgs[i];
        const ts = typeof m.Timestamp === 'string' ? m.Timestamp : '';
        if (ts.length < 10) continue;
        const day = ts.slice(0, 10);
        const rec: RawMessageSlim = {
          day,
          month: ts.slice(0, 7),
          content: typeof m.Contents === 'string' ? m.Contents : '',
          hasAttachment: Boolean(m.Attachments && String(m.Attachments).trim().length > 0),
        };
        this.recordRawMessage(cid, rec);
      }
    } catch {
      // Ignore
    }
  }

  public processMessagesCsv(cid: string, text: string): void {
    try {
      const msgs = parseMessagesCsvRecords(text);
      for (let i = 0; i < msgs.length; i++) {
        const m = msgs[i];
        const ts = m.Timestamp;
        if (ts.length < 10) continue;
        const day = ts.slice(0, 10);
        const rec: RawMessageSlim = {
          day,
          month: ts.slice(0, 7),
          content: m.Contents,
          hasAttachment: m.Attachments.trim().length > 0,
        };
        this.recordRawMessage(cid, rec);
      }
    } catch {
      // Ignore
    }
  }

  private recordRawMessage(cid: string, rec: RawMessageSlim): void {
    if (!this.minMsgDay || rec.day < this.minMsgDay) this.minMsgDay = rec.day;
    if (!this.maxMsgDay || rec.day > this.maxMsgDay) this.maxMsgDay = rec.day;

    if (!this.windowLocked) {
      let arr = this.deferredMessages.get(cid);
      if (!arr) {
        arr = [];
        this.deferredMessages.set(cid, arr);
      }
      arr.push(rec);
    } else {
      this.ingestFilteredMessage(cid, rec);
    }
  }

  private ingestFilteredMessage(cid: string, rec: RawMessageSlim): void {
    if (this.windowStart && rec.day < this.windowStart) return;
    if (this.windowEnd && rec.day > this.windowEnd) return;

    this.totalMessages++;
    incMap(this.monthlyMessages, rec.month);

    let st = this.channelMsgStats.get(cid);
    if (!st) {
      st = { count: 0, attachments: 0, activeDays: new Set() };
      this.channelMsgStats.set(cid, st);
    }
    st.count++;
    st.activeDays.add(rec.day);
    if (rec.hasAttachment) st.attachments++;

    const content = rec.content;
    if (!content) return;

    if (content.includes('<@')) {
      MENTION_RE.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = MENTION_RE.exec(content)) !== null) {
        const uid = match[1];
        if (uid !== this.meId) {
          incMap(this.mentionsByUser, uid);
        }
      }
    }

    let cleanText = content;
    if (content.includes('<:') || content.includes('<a:')) {
      CUSTOM_EMOJI_RE.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = CUSTOM_EMOJI_RE.exec(content)) !== null) {
        const animated = match[1] === 'a';
        const ename = match[2];
        const eid = match[3];
        this.recordEmoji('custom', eid, ename, animated);
        this.totalEmojisInMessages++;
      }
      cleanText = content.replace(CUSTOM_EMOJI_RE, '');
    }

    // Fast ASCII skip: if every char code < 128 and no keycap, no Unicode emoji possible
    let hasHighOrKeycap = false;
    for (let i = 0; i < cleanText.length; i++) {
      const cc = cleanText.charCodeAt(i);
      if (cc > 127) {
        hasHighOrKeycap = true;
        break;
      }
    }
    if (hasHighOrKeycap) {
      UNICODE_EMOJI_RE.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = UNICODE_EMOJI_RE.exec(cleanText)) !== null) {
        const ch = match[0];
        this.recordEmoji('unicode', ch, ch, false);
        this.totalEmojisInMessages++;
      }
    }
  }

  private recordEmoji(kind: 'unicode' | 'custom', key: string, name: string, animated: boolean): void {
    const mapKey = kind === 'custom' ? `c:${key}` : `u:${key}`;
    const existing = this.emojiMap.get(mapKey);
    if (existing) {
      existing.count++;
    } else {
      this.emojiMap.set(mapKey, { kind, key, name, animated, count: 1 });
    }
  }

  /** Begin streaming a new Activity NDJSON file */
  public startActivityFile(): void {
    this.hasActivity = true;
    this.leftoverLine = '';
    // Flush decoder state cleanly
    this.lineDecoder = new TextDecoder('utf-8');
  }

  /**
   * Ultra-fast streaming chunk processor for multi-GB Activity NDJSON files.
   * Pre-filters every line using native SIMD String.indexOf BEFORE calling JSON.parse().
   */
  public feedActivityChunk(chunk: Uint8Array): void {
    const decoded = this.lineDecoder.decode(chunk, { stream: true });
    const text = this.leftoverLine.length > 0 ? this.leftoverLine + decoded : decoded;

    let pos = 0;
    const len = text.length;
    while (pos < len) {
      const nl = text.indexOf('\n', pos);
      if (nl === -1) {
        this.leftoverLine = text.slice(pos);
        return;
      }
      if (nl > pos) {
        // Slice strictly to line bounds so indexOf NEVER scans past this line into the rest of the 256KB chunk
        this.processActivityLine(text.slice(pos, nl));
      }
      pos = nl + 1;
    }
    this.leftoverLine = '';
  }

  public endActivityFile(): void {
    const tail = this.leftoverLine + this.lineDecoder.decode();
    this.leftoverLine = '';
    if (tail.length > 2) {
      this.processActivityLine(tail);
    }
  }

  private extractFastStringField(line: string, needle: string): string | null {
    const idx = line.indexOf(needle);
    if (idx === -1) return null;
    let vStart = idx + needle.length;
    // Handle Discord's escaped-quote timestamps like "\"2026-04-25T12:01:05Z\""
    if (line.charCodeAt(vStart) === 92 && line.charCodeAt(vStart + 1) === 34) {
      vStart += 2;
    }
    const vEnd = line.indexOf('"', vStart);
    if (vEnd === -1) return null;
    return line.slice(vStart, vEnd);
  }

  private processActivityLine(line: string): void {
    // 1. Ultra-fast event_type extraction bounded strictly to this line
    const etKeyIdx = line.indexOf('"event_type":"');
    if (etKeyIdx === -1) return;
    const etValStart = etKeyIdx + 14;
    const etValEnd = line.indexOf('"', etValStart);
    if (etValEnd === -1) return;

    const eventType = line.slice(etValStart, etValEnd);
    if (!TARGET_EVENTS.has(eventType)) return;

    // 2. Fast year pre-filter before any JSON.parse
    if (this.allowedYears) {
      let yearHit = false;
      for (let i = 0; i < this.allowedYears.length; i++) {
        if (line.indexOf(this.allowedYears[i]) !== -1) {
          yearHit = true;
          break;
        }
      }
      if (!yearHit) return;
    }

    // 3. Zero-parse, zero-dedup-memory fast path for high-volume idempotent guild visit events
    if (eventType === 'guild_viewed' || eventType === 'channel_opened') {
      const gid = this.extractFastStringField(line, '"guild_id":"');
      if (!gid) return;
      const rawTs = this.extractFastStringField(line, '"timestamp":"');
      if (!rawTs || rawTs.length < 10) return;
      const day = rawTs.slice(0, 10);
      if (this.windowStart && day < this.windowStart) return;
      if (this.windowEnd && day > this.windowEnd) return;
      addToSetMap(this.guildActiveDays, gid, day);
      this.activityEventsMatched++;
      return;
    }

    // 4. Pre-check event_id BEFORE JSON.parse so duplicate events across tns/analytics/reporting cost ~0ms
    const isCallEvent = eventType === 'join_call' || eventType === 'start_call';
    const fastEid = this.extractFastStringField(line, '"event_id":"');
    if (fastEid && this.seenEventIds.has(fastEid)) {
      if (!(isCallEvent && !this.seenCallParticipantEvents.has(fastEid))) {
        return;
      }
    }

    // 5. Only now JSON.parse the matched non-duplicate line
    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(line);
    } catch {
      return;
    }

    const eid = typeof obj.event_id === 'string' ? obj.event_id : fastEid || '';
    if (eid) {
      if (this.seenEventIds.has(eid)) {
        // Order-independence: if analytics arrived before tns, still allow tns to supply real participant_ids!
        if (isCallEvent && !this.seenCallParticipantEvents.has(eid)) {
          this.extractCallParticipants(obj, eid);
        }
        return;
      }
      this.seenEventIds.add(eid);
    }

    const ts = parseTs19(obj.timestamp);
    if (!ts) return;
    const day = ts.slice(0, 10);
    if (this.windowStart && day < this.windowStart) return;
    if (this.windowEnd && day > this.windowEnd) return;

    this.activityEventsMatched++;

    if (eventType === 'send_message') {
      const gid = obj.server || obj.guild_id;
      if (gid) {
        const s = String(gid);
        incMap(this.activityGuildMsgCounts, s);
        addToSetMap(this.guildActiveDays, s, day);
      }
      return;
    }

    if (eventType === 'add_reaction') {
      this.totalReactions++;
      const isCustom = Boolean(obj.emoji_custom);
      const ename = typeof obj.emoji_name === 'string' ? obj.emoji_name : '';
      const emId = obj.emoji_id;
      if (isCustom && emId) {
        this.recordEmoji('custom', String(emId), ename || 'custom', Boolean(obj.emoji_animated));
      } else if (ename) {
        this.recordEmoji('unicode', ename, ename, false);
      }
      return;
    }

    if (eventType === 'voice_disconnect') {
      if (obj.context && obj.context !== 'default') return;
      const rtcId = String(obj.rtc_connection_id || eid || `${ts}_${Math.random()}`);
      const durMs = Math.trunc(Number(obj.duration_connected_ms || obj.duration || 0));
      if (!Number.isFinite(durMs) || durMs <= 0 || durMs > 48 * 3600 * 1000) return;
      const gid = obj.guild_id ? String(obj.guild_id) : null;
      const cid = obj.channel_id ? String(obj.channel_id) : null;
      if (gid) addToSetMap(this.guildActiveDays, gid, day);
      const prev = this.vdSessions.get(rtcId);
      if (!prev || durMs > prev.durationMs) {
        this.runningVoiceMs += durMs - (prev ? prev.durationMs : 0);
        this.vdSessions.set(rtcId, {
          durationMs: durMs,
          mutedMs: Math.trunc(Number(obj.duration_muted_ms || 0)) || 0,
          speakingMs: Math.trunc(Number(obj.duration_speaking_ms || 0)) || 0,
          guildId: gid,
          channelId: cid,
          channelType: String(obj.channel_type || ''),
          tsMs: parseTsMs(ts),
          day,
        });
      }
      return;
    }

    if (eventType === 'leave_voice_channel') {
      const rtcId = String(obj.rtc_connection_id || eid || `${ts}_${Math.random()}`);
      const durMs = Math.trunc(Number(obj.duration || 0));
      if (!Number.isFinite(durMs) || durMs <= 0 || durMs > 48 * 3600 * 1000) return;
      const gid = obj.guild_id ? String(obj.guild_id) : null;
      const cid = obj.channel_id ? String(obj.channel_id) : null;
      if (gid) addToSetMap(this.guildActiveDays, gid, day);
      const prev = this.lvcSessions.get(rtcId);
      if (!prev || durMs > prev.durationMs) {
        this.lvcSessions.set(rtcId, {
          durationMs: durMs,
          mutedMs: 0,
          speakingMs: 0,
          guildId: gid,
          channelId: cid,
          channelType: String(obj.channel_type || ''),
          tsMs: parseTsMs(ts),
          day,
        });
      }
      return;
    }

    if (eventType === 'voice_user_leave_channel') {
      const durS = Math.trunc(Number(obj.duration || 0));
      if (!Number.isFinite(durS) || durS <= 0 || durS > 48 * 3600) return;
      const gid = obj.guild_id ? String(obj.guild_id) : null;
      const cid = obj.channel_id ? String(obj.channel_id) : null;
      if (gid) addToSetMap(this.guildActiveDays, gid, day);
      this.runningVoiceMs += durS * 1000;
      this.vulcSessions.push({
        durationMs: durS * 1000,
        mutedMs: 0,
        speakingMs: 0,
        guildId: gid,
        channelId: cid,
        channelType: gid ? '2' : '',
        tsMs: parseTsMs(ts),
        day,
      });
      return;
    }

    if (isCallEvent) {
      this.extractCallParticipants(obj, eid);
      return;
    }

    if (eventType === 'running_game_heartbeat') {
      const gidApp = obj.game_id ? String(obj.game_id) : '';
      const gname = typeof obj.game_name === 'string' ? obj.game_name : '';
      const gsid = obj.game_session_id ? String(obj.game_session_id) : '';
      const dist = typeof obj.game_distributor === 'string' ? obj.game_distributor : '';
      const distId = obj.game_distributor_game_id ? String(obj.game_distributor_game_id) : '';
      const durMs = Math.trunc(Number(obj.duration_tracked_ms || 0)) || 0;
      if (gidApp && gname) this.gameNamesById.set(gidApp, gname);
      if (gidApp && dist === 'steam' && distId) this.gameSteamById.set(gidApp, distId);
      if (gsid && gname) {
        const rec = this.hbSessions.get(gsid);
        if (!rec) {
          this.hbSessions.set(gsid, {
            gameId: gidApp,
            gameName: gname,
            steamId: dist === 'steam' && distId ? distId : null,
            durationMs: durMs,
            day,
          });
        } else {
          rec.durationMs += durMs;
          if (dist === 'steam' && distId) rec.steamId = distId;
        }
      }
      return;
    }

    if (eventType === 'launch_game' || eventType === 'slayer_launch_game') {
      const gidApp = obj.game_id ? String(obj.game_id) : '';
      const gname = typeof obj.game === 'string' ? obj.game : '';
      if (gidApp && gname) this.gameNamesById.set(gidApp, gname);
      if (gname) {
        this.launchEvents.push({ gameId: gidApp, gameName: gname, day, source: eventType });
      }
      return;
    }

    if (eventType === 'application_closed') {
      const aid = obj.application_id ? String(obj.application_id) : '';
      const aname = typeof obj.application_name === 'string' ? obj.application_name : '';
      const durS = Math.trunc(Number(obj.activity_duration_s || 0)) || 0;
      if (aid && aname) this.gameNamesById.set(aid, aname);
      if (aid || aname) {
        this.appClosedEvents.push({ gameId: aid, gameName: aname, durationS: durS, day });
      }
    }
  }

  private extractCallParticipants(obj: Record<string, unknown>, eid: string): void {
    const gmeta = obj._governance_meta as Record<string, unknown> | undefined;
    const safety = gmeta?.safety as Record<string, unknown> | undefined;
    const pids = safety?.participant_ids;
    if (!Array.isArray(pids) || pids.length === 0) return;

    // Verify at least one real numeric snowflake ID (tns has real IDs; analytics obfuscates)
    const numericIds = pids.map((p) => String(p)).filter((p) => /^\d{15,22}$/.test(p));
    if (numericIds.length === 0) return;

    if (eid) this.seenCallParticipantEvents.add(eid);
    for (const pid of numericIds) {
      if (pid !== this.meId) {
        incMap(this.callJoinsByUser, pid);
      }
    }
  }

  public finalize(archiveFormat: string, startTimeMs: number): AnalysisResult {
    // Ensure window is locked & deferred messages are flushed (e.g. packages with no Activity/)
    this.lockWindow(this.maxMsgDay);

    const startStr = this.windowStart || this.minMsgDay || new Date().toISOString().slice(0, 10);
    const endStr = this.windowEnd || this.maxMsgDay || new Date().toISOString().slice(0, 10);
    const periodDays =
      this.timeframe === 'all-time' && this.minMsgDay ? daysBetweenIso(this.minMsgDay, endStr) : 365;
    const yearLabel = this.timeframe === 'all-time' ? 'ALL TIME' : endStr.slice(0, 4);

    // Resolve channel stats -> guilds, 1-on-1 DMs, Group DMs
    const guildMsgCounts = new Map<string, number>();
    const dmMsgCountsByUser = new Map<string, number>();
    const dmChannelToFriend = new Map<string, string>();
    const gdmRecipients = new Map<string, string[]>();
    const gdmStats = new Map<string, { messages: number; attachments: number; activeDays: Set<string> }>();

    for (const [cid, ch] of this.channels) {
      const others = ch.recipients.filter((r) => r !== this.meId);
      if (ch.type === 'DM' && others.length === 1) {
        dmChannelToFriend.set(cid, others[0]);
      } else if (ch.type === 'GROUP_DM') {
        gdmRecipients.set(cid, others);
      }
    }

    for (const [cid, st] of this.channelMsgStats) {
      const ch = this.channels.get(cid);
      if (!ch) continue;
      if (ch.guildId) {
        incMap(guildMsgCounts, ch.guildId, st.count);
        for (const d of st.activeDays) {
          addToSetMap(this.guildActiveDays, ch.guildId, d);
        }
      } else if (ch.type === 'DM') {
        const friend = dmChannelToFriend.get(cid);
        if (friend) incMap(dmMsgCountsByUser, friend, st.count);
      } else if (ch.type === 'GROUP_DM') {
        gdmStats.set(cid, {
          messages: st.count,
          attachments: st.attachments,
          activeDays: st.activeDays,
        });
      }
    }

    // Merge & deduplicate voice sessions
    const clientVoice: VoiceSession[] = [];
    const seenRtcs = new Set<string>();
    for (const [rtcId, rec] of this.vdSessions) {
      seenRtcs.add(rtcId);
      clientVoice.push(rec);
    }
    for (const [rtcId, rec] of this.lvcSessions) {
      if (!seenRtcs.has(rtcId)) {
        seenRtcs.add(rtcId);
        clientVoice.push(rec);
      }
    }

    const allVoice: VoiceSession[] = [...clientVoice];
    for (const v of this.vulcSessions) {
      let isDup = false;
      for (let i = 0; i < clientVoice.length; i++) {
        const c = clientVoice[i];
        if (c.channelId === v.channelId && Math.abs(c.tsMs - v.tsMs) <= 45000) {
          isDup = true;
          break;
        }
      }
      if (!isDup) allVoice.push(v);
    }

    const totalVoiceMs = allVoice.reduce((acc, r) => acc + r.durationMs, 0);
    const totalVoiceMinutes = Math.round(totalVoiceMs / 60000);
    const totalMutedMs = clientVoice.reduce((acc, r) => acc + r.mutedMs, 0);
    const clientVoiceMs = clientVoice.reduce((acc, r) => acc + r.durationMs, 0);
    const mutedPct = clientVoiceMs > 0 ? Math.round((100 * totalMutedMs) / clientVoiceMs) : 0;

    const guildVoiceMs = new Map<string, number>();
    const dmVoiceMsByUser = new Map<string, number>();
    const gdmVoiceMsByChannel = new Map<string, number>();

    for (const r of allVoice) {
      if (r.guildId) {
        incMap(guildVoiceMs, r.guildId, r.durationMs);
      } else if (r.channelId) {
        const dmFriend = dmChannelToFriend.get(r.channelId);
        if (dmFriend) {
          incMap(dmVoiceMsByUser, dmFriend, r.durationMs);
        } else if (gdmRecipients.has(r.channelId) || r.channelType === '3') {
          incMap(gdmVoiceMsByChannel, r.channelId, r.durationMs);
        }
      }
    }

    // Rank Servers
    const allGids = new Set<string>([
      ...this.guildActiveDays.keys(),
      ...guildMsgCounts.keys(),
      ...guildVoiceMs.keys(),
    ]);
    const serverRows: {
      id: string;
      name: string;
      days: number;
      messages: number;
      voice_minutes: number;
      icon_url: string | null;
      score: number;
    }[] = [];

    for (const gid of allGids) {
      const ginfo = this.guilds.get(gid);
      if (!ginfo) continue;
      const days = this.guildActiveDays.get(gid)?.size || 0;
      const msgs = Math.max(guildMsgCounts.get(gid) || 0, this.activityGuildMsgCounts.get(gid) || 0);
      const vmins = Math.round((guildVoiceMs.get(gid) || 0) / 60000);
      if (msgs === 0 && vmins === 0 && days < 2) continue;
      const score = msgs + vmins * 5 + days * 8;
      serverRows.push({
        id: gid,
        name: ginfo.name,
        days,
        messages: msgs,
        voice_minutes: vmins,
        icon_url: ginfo.icon_url,
        score,
      });
    }
    serverRows.sort((a, b) => b.score - a.score);

    // Top Group DM
    let topGdmCid: string | null = null;
    let topGdmScore = -1;
    const allGdmIds = new Set<string>([...gdmStats.keys(), ...gdmVoiceMsByChannel.keys()]);
    for (const cid of allGdmIds) {
      const st = gdmStats.get(cid);
      const msgs = st?.messages || 0;
      const vmins = Math.round((gdmVoiceMsByChannel.get(cid) || 0) / 60000);
      const sc = msgs + vmins * 4;
      if (sc > topGdmScore && (msgs > 0 || vmins > 0)) {
        topGdmScore = sc;
        topGdmCid = cid;
      }
    }

    let groupDmBlock: CheckpointData['group_dm'] = null;
    const topGdmMembers = new Set<string>();
    let topGdmVoiceMins = 0;

    if (topGdmCid) {
      const st = gdmStats.get(topGdmCid);
      const msgs = st?.messages || 0;
      topGdmVoiceMins = Math.round((gdmVoiceMsByChannel.get(topGdmCid) || 0) / 60000);
      const others = gdmRecipients.get(topGdmCid) || [];
      others.forEach((u) => topGdmMembers.add(u));
      const chName =
        this.channels.get(topGdmCid)?.name ||
        others
          .slice(0, 3)
          .map((uid) => this.users.get(uid)?.global_name || `User ${uid.slice(-4)}`)
          .join(', ') ||
        'Group Chat';

      groupDmBlock = {
        id: topGdmCid,
        name: chName,
        icon_url: null,
        messages: msgs,
        voice_minutes: topGdmVoiceMins,
        active_days: st?.activeDays.size || 0,
        member_count: others.length + 1,
        attachments: st?.attachments || 0,
        message_share_pct: this.totalMessages > 0 ? Math.round((100 * msgs) / this.totalMessages) : 0,
        voice_share_pct:
          totalVoiceMinutes > 0 ? Math.round((100 * topGdmVoiceMins) / totalVoiceMinutes) : 0,
      };
    }

    // Merge Games by canonical game_id
    const idNameFreq = new Map<string, Map<string, number>>();
    for (const ev of this.appClosedEvents) {
      if (ev.gameId && ev.gameName) {
        let m = idNameFreq.get(ev.gameId);
        if (!m) {
          m = new Map();
          idNameFreq.set(ev.gameId, m);
        }
        incMap(m, ev.gameName);
      }
    }
    for (const ev of this.launchEvents) {
      if (ev.gameId && ev.gameName) {
        let m = idNameFreq.get(ev.gameId);
        if (!m) {
          m = new Map();
          idNameFreq.set(ev.gameId, m);
        }
        incMap(m, ev.gameName);
      }
    }

    const canonicalName = new Map<string, string>();
    for (const [gidApp, freq] of idNameFreq) {
      let bestName = '';
      let bestCnt = -1;
      for (const [nm, cnt] of freq) {
        if (cnt > bestCnt) {
          bestCnt = cnt;
          bestName = nm;
        }
      }
      if (bestName) canonicalName.set(gidApp, bestName);
    }

    const gameSessions = new Map<string, number>();
    const gameDurationS = new Map<string, number>();
    const gameSteam = new Map<string, string>();
    const closedDaysByKey = new Map<string, Set<string>>();

    for (const ev of this.appClosedEvents) {
      const gname = canonicalName.get(ev.gameId) || ev.gameName || this.gameNamesById.get(ev.gameId);
      if (!gname) continue;
      const key = ev.gameId || gname.toLowerCase();
      if (!canonicalName.has(key)) canonicalName.set(key, gname);
      incMap(gameSessions, key);
      incMap(gameDurationS, key, ev.durationS);
      addToSetMap(closedDaysByKey, key, ev.day);
      const stId = this.gameSteamById.get(ev.gameId);
      if (stId) gameSteam.set(key, stId);
    }

    for (const rec of this.hbSessions.values()) {
      const gname = canonicalName.get(rec.gameId) || rec.gameName;
      if (!gname) continue;
      const key = rec.gameId || gname.toLowerCase();
      if (!canonicalName.has(key)) canonicalName.set(key, gname);
      if (rec.steamId) gameSteam.set(key, rec.steamId);
      if (!gameSessions.has(key)) {
        incMap(gameSessions, key);
        incMap(gameDurationS, key, Math.round(rec.durationMs / 1000));
      }
    }

    for (const ev of this.launchEvents) {
      const gname = canonicalName.get(ev.gameId) || ev.gameName;
      if (!gname) continue;
      const key = ev.gameId || gname.toLowerCase();
      if (!canonicalName.has(key)) canonicalName.set(key, gname);
      if (ev.source === 'slayer_launch_game' || !gameSessions.has(key)) {
        if (!closedDaysByKey.get(key)?.has(ev.day)) {
          incMap(gameSessions, key);
        }
      }
    }

    const sortedGames = [...gameSessions.entries()].sort((a, b) => b[1] - a[1]);
    const topGames = sortedGames.slice(0, 5).map(([key, sessions]) => {
      const gname = canonicalName.get(key) || key;
      const steamId = gameSteam.get(key) || KNOWN_STEAM_IDS[gname] || null;
      const coverUrl = steamId
        ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamId}/library_600x900_2x.jpg`
        : KNOWN_COVER_URLS[gname] || null;
      return {
        id: key,
        name: gname,
        sessions,
        hours: Math.round(((gameDurationS.get(key) || 0) / 3600) * 10) / 10,
        steam_id: steamId,
        cover_url: coverUrl,
      };
    });

    // Top Emojis
    const totalEmojis = this.totalEmojisInMessages + this.totalReactions;
    const topEmojis = [...this.emojiMap.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)
      .map((em) => ({
        kind: em.kind,
        char: em.kind === 'unicode' ? em.key : `:${em.name}:`,
        name: em.name,
        count: em.count,
        image_url:
          em.kind === 'custom'
            ? `https://cdn.discordapp.com/emojis/${em.key}.${em.animated ? 'gif' : 'webp'}?size=128`
            : unicodeToTwemojiUrl(em.key),
      }));

    // Sidekick & Squad
    const maxCallJoins = Math.max(1, ...this.callJoinsByUser.values(), 0);
    const friendScores: CheckpointData['squad'] = [];

    // Include any users mentioned or DM'd even if not in current relationships list
    const candidateFriendIds = new Set<string>([
      ...this.users.keys(),
      ...dmMsgCountsByUser.keys(),
      ...dmVoiceMsByUser.keys(),
      ...this.mentionsByUser.keys(),
      ...this.callJoinsByUser.keys(),
    ]);

    for (const uid of candidateFriendIds) {
      if (!uid || uid === this.meId) continue;
      const uinfo = this.users.get(uid);
      const dmM = dmMsgCountsByUser.get(uid) || 0;
      const dmV = Math.round((dmVoiceMsByUser.get(uid) || 0) / 60000);
      const ment = this.mentionsByUser.get(uid) || 0;
      const calls = this.callJoinsByUser.get(uid) || 0;
      const inTopGdm = topGdmMembers.has(uid);

      // Prefer known relationships slightly so random @mentioned strangers don't beat actual friends
      if (!uinfo && dmM === 0 && dmV === 0 && calls === 0) continue;

      const score = dmM * 1.5 + dmV * 4 + ment * 18 + calls * 140 + (inTopGdm ? 200 : 0);
      if (score <= 0) continue;

      let estVoice = dmV;
      if (estVoice === 0 && calls > 0 && topGdmVoiceMins > 0) {
        estVoice = Math.round(topGdmVoiceMins * (calls / maxCallJoins));
      }

      friendScores.push({
        id: uid,
        display_name: uinfo?.global_name || `User ${uid.slice(-4)}`,
        username: uinfo?.username || `user_${uid.slice(-4)}`,
        avatar_url: uinfo?.avatar_url || null,
        dm_messages: dmM,
        mentions: ment,
        shared_calls: calls,
        voice_minutes: estVoice,
        in_top_gdm: inTopGdm,
        score,
      });
    }

    friendScores.sort((a, b) => b.score - a.score);
    const sidekick = friendScores[0] || null;
    const squad = friendScores.slice(0, 3);

    // Top Server fallback if user has 0 server activity
    const topServer = serverRows[0] || null;

    // Normal distribution Top N% parameters (calibrated to Discord Checkpoint anchors)
    const params = {
      messages: { mean: 8000, std: 22000 },
      voice_minutes: { mean: 1500, std: 33430 },
      top_server_days: { mean: 45, std: 78.3 },
      emojis: { mean: 1200, std: 3000 },
      games: { mean: 9.5, std: 9.2 },
    };

    const monthlySorted = [...this.monthlyMessages.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, count]) => ({ month, count }));

    const data: CheckpointData = {
      period: {
        start: this.timeframe === 'all-time' && this.minMsgDay ? this.minMsgDay : startStr,
        end: endStr,
        year_label: yearLabel,
        days: periodDays,
      },
      user: {
        id: this.meId,
        username: this.meUsername,
        display_name: this.meDisplayName,
        avatar_url: discordAvatarUrl(this.meId, this.meAvatarHash),
      },
      messages: {
        total: this.totalMessages,
        top_pct: normTopPct(this.totalMessages, params.messages.mean, params.messages.std),
        monthly: monthlySorted,
        top_group_dm: {
          name: groupDmBlock?.name || null,
          messages: groupDmBlock?.messages || 0,
          voice_minutes: groupDmBlock?.voice_minutes || 0,
        },
      },
      voice: {
        minutes: totalVoiceMinutes,
        hours: Math.round((totalVoiceMinutes / 60) * 10) / 10,
        sessions: allVoice.length,
        muted_pct: mutedPct,
        top_pct: normTopPct(totalVoiceMinutes, params.voice_minutes.mean, params.voice_minutes.std),
      },
      top_server: topServer
        ? {
            id: topServer.id,
            name: topServer.name,
            days: topServer.days,
            messages: topServer.messages,
            voice_minutes: topServer.voice_minutes,
            icon_url: topServer.icon_url,
            top_pct: normTopPct(
              topServer.days,
              params.top_server_days.mean,
              params.top_server_days.std,
            ),
          }
        : null,
      favorite_servers: serverRows.slice(0, 3).map((s, idx) => ({
        rank: idx + 1,
        id: s.id,
        name: s.name,
        days: s.days,
        messages: s.messages,
        voice_minutes: s.voice_minutes,
        icon_url: s.icon_url,
      })),
      group_dm: groupDmBlock,
      emojis: {
        total: totalEmojis,
        in_messages: this.totalEmojisInMessages,
        reactions: this.totalReactions,
        top_pct: normTopPct(totalEmojis, params.emojis.mean, params.emojis.std),
        top5: topEmojis,
      },
      games: {
        unique_count: sortedGames.length,
        top_pct: normTopPct(sortedGames.length, params.games.mean, params.games.std),
        top5: topGames,
      },
      sidekick,
      squad,
      normal_distribution_params: params,
      has_activity_data: this.hasActivity,
    };

    return {
      data,
      embeddedBlobs: {
        userAvatar: this.userAvatarBlob,
        guildIcons: this.guildIconBlobs,
      },
      meta: {
        hasActivity: this.hasActivity,
        elapsedMs: Math.round(performance.now() - startTimeMs),
        archiveFormat,
      },
    };
  }
}
