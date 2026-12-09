import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CheckpointData } from './types';
import { DEMO_CHECKPOINT } from './data/demoData';
import type { LiveProgress, TimeframeMode } from './engine/discordAnalyzer';
import {
  startArchiveAnalysis,
  startFolderAnalysis,
  type HydratedCheckpoint,
  type RunningAnalysis,
} from './engine/runAnalysis';
import { DitherBackground } from './components/DitherBackground';
import { WireframeClyde } from './components/WireframeClyde';
import { PixelNumber } from './components/PixelNumber';
import { MessageSculpture3D, EmojiCube3D } from './components/ThreeVisuals';
import { ServerEmblem } from './components/ServerEmblem';
import { AvatarImg } from './components/AvatarImg';
import { GameCover } from './components/GameCover';
import { UploadScreen } from './components/UploadScreen';
import { ProcessingScreen } from './components/ProcessingScreen';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  AtIcon,
  CardIcon,
  ChatIcon,
  CloseIcon,
  DownloadIcon,
  FriendWaveIcon,
  GamepadIcon,
  GiftIcon,
  GitHubIcon,
  GridIcon,
  GroupChatIcon,
  MicIcon,
  SendIcon,
  ServerIcon,
  SmileyIcon,
  SparkIcon,
  UploadIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from './components/Icons';
import { sound } from './utils/sound';

interface SlideDef {
  id: string;
  label: string;
  icon: React.ReactNode;
}

type AppMode = 'upload' | 'processing' | 'viewer';

const INITIAL_PROGRESS: LiveProgress = {
  phase: 'reading-index',
  detail: 'Initializing local Web Worker…',
  percent: 1,
  bytesProcessed: 0,
  totalBytes: 0,
  messagesFound: 0,
  emojisFound: 0,
  voiceMinutesFound: 0,
  activityEventsMatched: 0,
  activityFilesDone: 0,
  activityFilesTotal: 0,
};

function buildSlides(data: CheckpointData): SlideDef[] {
  const list: SlideDef[] = [
    { id: 'intro', label: 'Checkpoint', icon: <SparkIcon size={15} /> },
    { id: 'messages', label: 'Messages Sent', icon: <ChatIcon size={15} /> },
  ];

  if (data.voice.minutes > 0 || data.has_activity_data) {
    list.push({ id: 'voice', label: 'Voice Minutes', icon: <MicIcon size={15} /> });
  }
  if (data.top_server) {
    list.push({ id: 'top-server', label: 'Days in Top Server', icon: <ServerIcon size={15} /> });
  }
  if (data.favorite_servers.length > 0) {
    list.push({ id: 'servers', label: 'Favorite Servers', icon: <ServerIcon size={15} /> });
  }
  if (data.group_dm && (data.group_dm.messages > 0 || data.group_dm.voice_minutes > 0)) {
    list.push({ id: 'group-dm', label: 'Top Group DM', icon: <GroupChatIcon size={15} /> });
  }
  if (data.emojis.top5.length > 0) {
    list.push({ id: 'emoji', label: 'Emoji Used', icon: <SmileyIcon size={15} /> });
  }
  if (data.games.top5.length > 0) {
    list.push({ id: 'games', label: 'Games Played', icon: <GamepadIcon size={15} /> });
  }
  if (data.sidekick) {
    list.push({ id: 'sidekick', label: 'Your Sidekick', icon: <FriendWaveIcon size={15} /> });
  }
  if (data.squad.length > 0) {
    list.push({ id: 'squad', label: 'Your Squad', icon: <FriendWaveIcon size={15} /> });
  }

  list.push({ id: 'summary', label: 'Summary Card', icon: <CardIcon size={15} /> });
  return list;
}

function formatPeriodRange(start: string, end: string): string {
  const fmt = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    if (!y || !m || !d) return iso;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
  };
  return `${fmt(start)} — ${fmt(end)}`;
}

function getAvatarSrc(person: { local_avatar_url?: string | null; avatar_url?: string | null }): string | null {
  return person.local_avatar_url || person.avatar_url || null;
}

export function App() {
  const [mode, setMode] = useState<AppMode>('upload');
  const [timeframe, setTimeframe] = useState<TimeframeMode>('last-365');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [processingSource, setProcessingSource] = useState('');
  const [progress, setProgress] = useState<LiveProgress>(INITIAL_PROGRESS);

  const [checkpoint, setCheckpoint] = useState<HydratedCheckpoint | null>(null);
  const [isDemo, setIsDemo] = useState(false);

  const [slideIdx, setSlideIdx] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [selectedEmojiIdx, setSelectedEmojiIdx] = useState(0);
  const [draftMsg, setDraftMsg] = useState('');
  const [sentToast, setSentToast] = useState('');

  const runningRef = useRef<RunningAnalysis | null>(null);
  const prevRevokeRef = useRef<(() => void) | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const data = checkpoint?.data ?? null;
  const slides = useMemo(() => (data ? buildSlides(data) : []), [data]);

  // Keep document title synchronized
  useEffect(() => {
    if (mode === 'viewer' && data) {
      document.title = `Discord Checkpoint — ${data.user.display_name}`;
    } else if (mode === 'processing') {
      document.title = `Analyzing (${progress.percent}%) — Discord Checkpoint`;
    } else {
      document.title = 'Discord Checkpoint — Local Recap Analyzer';
    }
  }, [mode, data, progress.percent]);

  // Cleanup blob URLs on unmount
  useEffect(() => {
    return () => {
      runningRef.current?.cancel();
      prevRevokeRef.current?.();
    };
  }, []);

  const installCheckpoint = useCallback((next: HydratedCheckpoint, demoFlag: boolean) => {
    prevRevokeRef.current?.();
    prevRevokeRef.current = next.revokeUrls;
    setCheckpoint(next);
    setIsDemo(demoFlag);
    setSlideIdx(0);
    setHasNavigated(false);
    setSelectedEmojiIdx(0);
    setOverviewOpen(false);
    setErrorMessage(null);
    setMode('viewer');
    sound.playPing();
  }, []);

  const runJob = useCallback(
    (sourceName: string, job: RunningAnalysis) => {
      runningRef.current?.cancel();
      runningRef.current = job;
      setProcessingSource(sourceName);
      setProgress(INITIAL_PROGRESS);
      setErrorMessage(null);
      setMode('processing');

      job.promise
        .then((hydrated) => {
          if (runningRef.current !== job) {
            hydrated.revokeUrls();
            return;
          }
          runningRef.current = null;
          installCheckpoint(hydrated, false);
        })
        .catch((err) => {
          if (runningRef.current !== job) return;
          runningRef.current = null;
          if (err instanceof DOMException && err.name === 'AbortError') {
            setMode('upload');
            return;
          }
          const msg = err instanceof Error ? err.message : String(err);
          setErrorMessage(msg);
          setMode('upload');
        });
    },
    [installCheckpoint],
  );

  const handleSelectArchive = useCallback(
    (file: File) => {
      const job = startArchiveAnalysis(file, timeframe, {
        onProgress: (p) => setProgress(p),
      });
      runJob(file.name, job);
    },
    [timeframe, runJob],
  );

  const handleSelectFolder = useCallback(
    (files: { file: File; path: string }[], folderName: string) => {
      const job = startFolderAnalysis(files, folderName, timeframe, {
        onProgress: (p) => setProgress(p),
      });
      runJob(folderName, job);
    },
    [timeframe, runJob],
  );

  const handleLoadDemo = useCallback(() => {
    installCheckpoint(
      {
        data: DEMO_CHECKPOINT,
        meta: {
          hasActivity: true,
          elapsedMs: 0,
          archiveFormat: 'DEMO',
          sourceName: 'Interactive Demo',
          warnings: [],
        },
        revokeUrls: () => {},
      },
      true,
    );
  }, [installCheckpoint]);

  const handleCancelProcessing = useCallback(() => {
    runningRef.current?.cancel();
    runningRef.current = null;
    setMode('upload');
  }, []);

  const handleReturnToUpload = useCallback(() => {
    runningRef.current?.cancel();
    runningRef.current = null;
    setOverviewOpen(false);
    setMode('upload');
  }, []);

  const handleExportJson = useCallback(() => {
    if (!data) return;
    // Strip ephemeral blob: URLs so exported JSON stays portable
    const clean = structuredClone(data);
    if (clean.user.avatar_url?.startsWith('blob:')) clean.user.avatar_url = null;
    if (clean.top_server?.icon_url?.startsWith('blob:')) clean.top_server.icon_url = null;
    for (const s of clean.favorite_servers) {
      if (s.icon_url?.startsWith('blob:')) s.icon_url = null;
    }
    const blob = new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `discord-checkpoint-${clean.user.username}-${clean.period.year_label.toLowerCase().replace(/\s+/g, '-')}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    sound.playPing();
  }, [data]);

  const goTo = useCallback(
    (next: number) => {
      if (slides.length === 0) return;
      const clamped = Math.max(0, Math.min(slides.length - 1, next));
      if (clamped !== slideIdx) {
        sound.playStep(clamped > slideIdx);
        setSlideIdx(clamped);
        setHasNavigated(true);
      }
      setOverviewOpen(false);
    },
    [slideIdx, slides.length],
  );

  const goNext = useCallback(() => goTo(slideIdx + 1), [goTo, slideIdx]);
  const goPrev = useCallback(() => goTo(slideIdx - 1), [goTo, slideIdx]);

  // Reset vertical scroll position when changing views or slides
  useEffect(() => {
    if (stageRef.current) {
      stageRef.current.scrollTop = 0;
    }
  }, [mode, slideIdx]);

  // Touch swipe navigation on slides (avoids hijacking 3D cube drag or scrollable rows)
  const handleStageTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (mode !== 'viewer' || overviewOpen || e.touches.length !== 1) {
      swipeStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target?.closest('.emoji-cube-host, .emoji-faves-row, input, textarea')) {
      swipeStartRef.current = null;
      return;
    }
    const t = e.touches[0];
    swipeStartRef.current = { x: t.clientX, y: t.clientY, time: performance.now() };
  };

  const handleStageTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || mode !== 'viewer' || overviewOpen || e.changedTouches.length === 0) return;

    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = performance.now() - start.time;

    if (dt < 700 && Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      if (dx < 0) goNext();
      else goPrev();
    }
  };

  // Keyboard navigation when viewing slides
  useEffect(() => {
    if (mode !== 'viewer') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'Escape') {
        setOverviewOpen((v) => !v);
      } else if (e.key.toLowerCase() === 'm') {
        setSoundOn((prev) => {
          sound.enabled = !prev;
          return !prev;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, goNext, goPrev]);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    sound.enabled = next;
    if (next) sound.playPing();
  };

  const handleSendDraft = () => {
    if (!data?.sidekick) return;
    const text = draftMsg.trim();
    sound.playPing();
    setSentToast(
      text
        ? `Drafted "${text.slice(0, 28)}${text.length > 28 ? '…' : ''}"`
        : `Wave sent to @${data.sidekick.username}!`,
    );
    setDraftMsg('');
    window.setTimeout(() => setSentToast(''), 2800);
  };

  const renderSlide = () => {
    if (!data || slides.length === 0) return null;
    const activeSlide = slides[Math.min(slideIdx, slides.length - 1)];

    switch (activeSlide.id) {
      case 'intro':
        return (
          <section className="slide-frame slide-intro" key="intro">
            <div className="intro-avatar-wrap">
              <div className="intro-avatar-shadow" />
              <AvatarImg src={data.user.avatar_url} name={data.user.display_name} className="intro-avatar" />
            </div>
            <div className="eyebrow">
              <SparkIcon size={16} />
              <span>{isDemo ? 'INTERACTIVE DEMO' : 'YOUR DISCORD'}</span>
            </div>
            <h1 className="display-wide intro-title">CHECKPOINT</h1>
            <p className="body-copy">
              A look back at <span className="intro-handle">{data.user.display_name}</span>&apos;s{' '}
              {data.period.year_label === 'ALL TIME' ? 'history' : 'year'} across servers, chats, voice calls, and
              games.
            </p>
            <div className="intro-meta">
              @{data.user.username} &middot; {formatPeriodRange(data.period.start, data.period.end)}
              {checkpoint?.meta.elapsedMs ? ` · ${(checkpoint.meta.elapsedMs / 1000).toFixed(1)}s local` : ''}
            </div>
            {checkpoint && checkpoint.meta.warnings.length > 0 && (
              <div className="intro-warning">{checkpoint.meta.warnings[0]}</div>
            )}
            <button type="button" className="cta-btn" onClick={goNext}>
              <span>START</span>
              <ArrowRightIcon size={16} />
            </button>
          </section>
        );

      case 'messages':
        return (
          <section className="slide-frame slide-split" key="messages">
            <MessageSculpture3D />
            <div className="stat-col">
              <div className="eyebrow">
                <ChatIcon size={16} />
                <span>MESSAGES SENT</span>
              </div>
              <PixelNumber value={data.messages.total} height={112} />
              <p className="body-copy stat-copy-narrow">
                You&apos;re in the <span className="top-pill">TOP {data.messages.top_pct}%</span> of chatters. Not
                counted: number of messages that were ghosted.
              </p>
            </div>
          </section>
        );

      case 'voice':
        return (
          <section className="slide-frame slide-voice" key="voice">
            <div className="eyebrow">
              <MicIcon size={16} />
              <span>VOICE MINUTES</span>
            </div>
            <PixelNumber value={data.voice.minutes} height={132} />
            <p className="body-copy voice-copy">
              You&apos;re in the <span className="top-pill">TOP {data.voice.top_pct}%</span> of yappers. How much of
              that were you muted though?
            </p>
          </section>
        );

      case 'top-server': {
        const ts = data.top_server;
        if (!ts) return null;
        return (
          <section className="slide-frame slide-top-server" key="top-server">
            <div className="stat-col">
              <div className="eyebrow">
                <ServerIcon size={16} />
                <span>DAYS IN TOP SERVER</span>
              </div>
              <PixelNumber value={ts.days} height={114} />
              <p className="body-copy stat-copy-narrow">
                You visited your top server {ts.days} days. You&apos;re in the{' '}
                <span className="top-pill">TOP {ts.top_pct}%</span> of server visitors across Discord. Thanks for
                showing up :&apos;)
              </p>
            </div>

            <div className="top-server-card">
              <div className="top-server-art">
                <ServerEmblem name={ts.name} iconUrl={ts.icon_url} size="large" />
              </div>
              <div className="top-server-footer">
                <div className="server-name-lg">{ts.name}</div>
                <div className="server-stats-row">
                  <span className="mini-stat" title="Voice minutes">
                    <MicIcon size={15} />
                    <span>{ts.voice_minutes.toLocaleString('en-US')}</span>
                  </span>
                  <span className="mini-stat" title="Messages sent">
                    <ChatIcon size={15} />
                    <span>{ts.messages.toLocaleString('en-US')}</span>
                  </span>
                </div>
              </div>
            </div>
          </section>
        );
      }

      case 'servers':
        return (
          <section className="slide-frame slide-fav-servers" key="servers">
            <div className="stat-col" style={{ gap: 6 }}>
              <div className="eyebrow">
                <ServerIcon size={16} />
                <span>FAVORITE</span>
              </div>
              <h2 className="display-wide fav-servers-title">SERVERS</h2>
              <p className="body-copy" style={{ maxWidth: 360 }}>
                The hangout spots that felt like home.
              </p>
            </div>

            <div className="fav-servers-list">
              {data.favorite_servers.map((srv) => (
                <div
                  className="fav-server-row"
                  key={srv.id}
                  title={`${srv.name}: ${srv.days} days visited · ${srv.messages.toLocaleString('en-US')} messages · ${srv.voice_minutes.toLocaleString('en-US')} voice mins`}
                >
                  <span className="corner-tag">#{srv.rank}</span>
                  <div className="fav-server-info">
                    <div className="fav-server-name">{srv.name}</div>
                    {srv.rank === 1 && (
                      <div className="server-stats-row">
                        <span className="mini-stat">
                          <MicIcon size={14} />
                          <span>{srv.voice_minutes.toLocaleString('en-US')}</span>
                        </span>
                        <span className="mini-stat">
                          <ChatIcon size={14} />
                          <span>{srv.messages.toLocaleString('en-US')}</span>
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="fav-server-thumb">
                    <ServerEmblem name={srv.name} iconUrl={srv.icon_url} size="small" />
                  </div>
                </div>
              ))}
            </div>
          </section>
        );

      case 'group-dm': {
        const gdm = data.group_dm;
        if (!gdm) return null;
        return (
          <section className="slide-frame slide-top-server" key="group-dm">
            <div className="stat-col">
              <div className="eyebrow">
                <GroupChatIcon size={16} />
                <span>TOP GROUP DM</span>
              </div>
              <PixelNumber value={gdm.messages} height={106} />
              <p className="body-copy stat-copy-narrow">
                That&apos;s <span className="top-pill">{gdm.message_share_pct}% OF ALL</span> your messages across{' '}
                {gdm.active_days} days
                {gdm.voice_share_pct > 0 ? (
                  <>
                    , plus <span className="top-pill">{gdm.voice_share_pct}%</span> of your voice time
                  </>
                ) : null}
                . Basically a second home.
              </p>
            </div>

            <div className="top-server-card">
              <div className="top-server-art">
                <ServerEmblem name={gdm.name} iconUrl={gdm.icon_url} size="large" />
              </div>
              <div className="top-server-footer">
                <div className="server-name-lg">{gdm.name}</div>
                <div className="server-stats-row">
                  <span className="mini-stat" title="Voice minutes in this Group DM">
                    <MicIcon size={15} />
                    <span>{gdm.voice_minutes.toLocaleString('en-US')}</span>
                  </span>
                  <span className="mini-stat" title="Messages sent in this Group DM">
                    <ChatIcon size={15} />
                    <span>{gdm.messages.toLocaleString('en-US')}</span>
                  </span>
                  <span className="mini-stat" title="Members in this Group DM">
                    <GroupChatIcon size={15} />
                    <span>{gdm.member_count}</span>
                  </span>
                </div>
              </div>
            </div>
          </section>
        );
      }

      case 'emoji': {
        const activeEmoji = data.emojis.top5[selectedEmojiIdx] || data.emojis.top5[0];
        if (!activeEmoji) return null;
        return (
          <section className="slide-frame slide-emoji" key="emoji">
            <div className="emoji-cube-wrap">
              <EmojiCube3D
                emojiUrl={activeEmoji.local_url || activeEmoji.image_url}
                fallbackChar={activeEmoji.char}
              />
              <span className="cube-hint">drag to spin · click a fave to swap</span>
            </div>

            <div className="stat-col">
              <div className="eyebrow">
                <SmileyIcon size={16} />
                <span>EMOJI USED</span>
              </div>
              <PixelNumber value={data.emojis.total} height={110} />
              <p className="body-copy stat-copy-narrow">
                You&apos;re in the <span className="top-pill">TOP {data.emojis.top_pct}%</span> of emoji droppers. Here
                were some of your faves:
              </p>
              <div className="emoji-faves-row">
                {data.emojis.top5.map((em, idx) => (
                  <button
                    key={em.name + idx}
                    type="button"
                    className={`emoji-chip ${selectedEmojiIdx === idx ? 'active' : ''}`}
                    onClick={() => {
                      sound.playPing();
                      setSelectedEmojiIdx(idx);
                    }}
                    title={`${em.name.replace(/_/g, ' ')} — used ${em.count.toLocaleString('en-US')} times`}
                  >
                    <img src={em.local_url || em.image_url} alt={em.char} />
                    <span>{idx + 1}</span>
                  </button>
                ))}
              </div>
              <div className="emoji-selected-caption">
                #{selectedEmojiIdx + 1} {activeEmoji.kind === 'custom' ? `:${activeEmoji.name}:` : activeEmoji.char} —{' '}
                {activeEmoji.count.toLocaleString('en-US')} uses
              </div>
            </div>
          </section>
        );
      }

      case 'games':
        return (
          <section className="slide-frame slide-games" key="games">
            <div className="games-header">
              <div className="eyebrow">
                <GamepadIcon size={16} />
                <span>GAMES PLAYED</span>
              </div>
              <div className="games-hero-row">
                <PixelNumber value={data.games.unique_count} height={92} />
                <p className="body-copy games-copy">
                  That&apos;s in the <span className="top-pill">TOP {data.games.top_pct}%</span> of unique games played.
                  Ranked by number of sessions, not crashouts.
                </p>
              </div>
            </div>

            <div className="games-grid">
              {data.games.top5.map((game, idx) => (
                <div className="game-item" key={game.id}>
                  <div className="game-box-3d">
                    <svg className="game-box-wire" viewBox="0 0 180 264" preserveAspectRatio="none" aria-hidden="true">
                      <polyline
                        points="168,1 179,9 179,263 168,255"
                        fill="rgba(6, 36, 44, 0.35)"
                        stroke="#3df0ff"
                        strokeWidth="1.2"
                      />
                      <polyline
                        points="1,255 12,263 179,263"
                        fill="none"
                        stroke="#3df0ff"
                        strokeWidth="1.1"
                        opacity="0.7"
                      />
                    </svg>
                    <div className="game-cover-frame">
                      <span className="corner-tag">#{idx + 1}</span>
                      <GameCover src={game.local_cover_url || game.cover_url} name={game.name} />
                      <span className="game-hours-pill">{game.hours}h</span>
                    </div>
                  </div>
                  <div className="game-meta">
                    <div className="game-title" title={game.name}>
                      {game.name}
                    </div>
                    <div className="game-sessions">{game.sessions.toLocaleString('en-US')}</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        );

      case 'sidekick': {
        const sk = data.sidekick;
        if (!sk) return null;
        const secondStat = sk.voice_minutes > 0 ? sk.voice_minutes : sk.mentions;
        const secondLabel = sk.voice_minutes > 0 ? 'Voice minutes together' : '@mentions across Discord';
        return (
          <section className="slide-frame slide-sidekick" key="sidekick">
            <div className="eyebrow">
              <FriendWaveIcon size={16} />
              <span>YOUR DISCORD</span>
            </div>
            <h2 className="display-wide sidekick-title">SIDEKICK</h2>
            <p className="body-copy sidekick-subtitle">Just two pals experiencing peak friendship.</p>

            <div className="sidekick-pair">
              <svg className="sidekick-line-svg" viewBox="0 0 640 170" preserveAspectRatio="none" aria-hidden="true">
                <line x1="138" y1="68" x2="504" y2="100" stroke="#3df0ff" strokeWidth="1.4" opacity="0.85" />
              </svg>

              <div className="avatar-node left">
                <div className="avatar-offset-ring" />
                <AvatarImg src={getAvatarSrc(sk)} name={sk.display_name} className="avatar-circle" />
                <span className="avatar-name-badge">{sk.display_name}</span>
              </div>

              <div className="avatar-node right">
                <div className="avatar-offset-ring" />
                <AvatarImg src={data.user.avatar_url} name={data.user.display_name} className="avatar-circle" />
              </div>
            </div>

            <div className="sidekick-stats">
              <span className="sidekick-stat-item" title="1-on-1 DM messages sent">
                <ChatIcon size={20} />
                <span>{sk.dm_messages.toLocaleString('en-US')}</span>
              </span>
              <span className="sidekick-stat-item" title={secondLabel}>
                {sk.voice_minutes > 0 ? <MicIcon size={20} /> : <AtIcon size={20} />}
                <span>{secondStat.toLocaleString('en-US')}</span>
              </span>
            </div>

            <div className="sidekick-composer">
              <textarea
                className="sidekick-input"
                rows={2}
                value={draftMsg}
                onChange={(e) => setDraftMsg(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendDraft();
                  }
                }}
                placeholder={`Message @${sk.display_name}`}
              />
              <div className="composer-actions">
                <span className="composer-toast">{sentToast}</span>
                <div className="composer-btns">
                  <button
                    type="button"
                    className="composer-icon-btn"
                    title="Send a virtual Nitro gift"
                    onClick={() => {
                      sound.playPing();
                      setSentToast(`Virtual Nitro gift tossed to @${sk.username}`);
                      window.setTimeout(() => setSentToast(''), 2800);
                    }}
                  >
                    <GiftIcon size={17} />
                  </button>
                  <button
                    type="button"
                    className="composer-icon-btn"
                    title="Send message preview"
                    onClick={handleSendDraft}
                  >
                    <SendIcon size={17} />
                  </button>
                </div>
              </div>
            </div>
          </section>
        );
      }

      case 'squad':
        return (
          <section className="slide-frame slide-squad" key="squad">
            {data.squad.slice(0, 3).map((member, idx) => {
              const statHint =
                member.dm_messages > 100
                  ? `${member.dm_messages.toLocaleString('en-US')} DMs`
                  : member.shared_calls > 0
                    ? `${member.shared_calls} calls · ${member.voice_minutes.toLocaleString('en-US')}m VC`
                    : `${member.mentions} mentions · ${member.dm_messages} DMs`;
              return (
                <div className={`squad-member pos-${idx}`} key={member.id}>
                  <div className="squad-avatar-box">
                    <div className="avatar-offset-ring" />
                    <AvatarImg src={getAvatarSrc(member)} name={member.display_name} className="avatar-circle" />
                    <span className="avatar-name-badge">{member.display_name}</span>
                  </div>
                  <div className="squad-hover-stat">{statHint}</div>
                </div>
              );
            })}

            <div className="squad-center">
              <div className="eyebrow">
                <FriendWaveIcon size={16} />
                <span>YOUR DISCORD</span>
              </div>
              <h2 className="display-wide squad-title">SQUAD</h2>
              <p className="body-copy squad-subtitle">Cherish them. Clown them. Call them without a heads up.</p>
            </div>
          </section>
        );

      case 'summary':
      default: {
        const topEmoji = data.emojis.top5[0];
        const topGame = data.games.top5[0];
        return (
          <section className="slide-frame slide-summary" key="summary">
            <div className="summary-card">
              <div className="summary-top">
                <div className="summary-user">
                  <AvatarImg
                    src={data.user.avatar_url}
                    name={data.user.display_name}
                    className="summary-avatar"
                  />
                  <div>
                    <div className="summary-name">{data.user.display_name}</div>
                    <div className="summary-handle">
                      @{data.user.username} &middot; {formatPeriodRange(data.period.start, data.period.end)}
                    </div>
                  </div>
                </div>
                <span className="corner-tag">CHECKPOINT {data.period.year_label}</span>
              </div>

              <div className="summary-grid">
                <div className="summary-tile">
                  <div className="summary-tile-label">
                    <ChatIcon size={13} /> Messages Sent
                  </div>
                  <div className="summary-tile-val">{data.messages.total.toLocaleString('en-US')}</div>
                  <div className="summary-tile-sub">TOP {data.messages.top_pct}% of chatters</div>
                </div>

                <div className="summary-tile">
                  <div className="summary-tile-label">
                    <MicIcon size={13} /> Voice Minutes
                  </div>
                  <div className="summary-tile-val">{data.voice.minutes.toLocaleString('en-US')}</div>
                  <div className="summary-tile-sub">
                    {data.voice.sessions > 0
                      ? `${data.voice.hours}h across ${data.voice.sessions} sessions · ~${data.voice.muted_pct}% muted`
                      : data.has_activity_data
                        ? 'No voice calls tracked'
                        : 'Include Activity/ for voice stats'}
                  </div>
                </div>

                <div className="summary-tile">
                  <div className="summary-tile-label">
                    <ServerIcon size={13} /> Top Server
                  </div>
                  <div className="summary-tile-val">{data.top_server?.name || '—'}</div>
                  <div className="summary-tile-sub">
                    {data.top_server
                      ? `${data.top_server.days} days · ${data.top_server.messages.toLocaleString('en-US')} msgs`
                      : 'No server activity found'}
                  </div>
                </div>

                <div className="summary-tile">
                  <div className="summary-tile-label">
                    <SmileyIcon size={13} /> Top Emoji
                  </div>
                  <div className="summary-tile-val">{data.emojis.total.toLocaleString('en-US')}</div>
                  <div className="summary-tile-sub">
                    {topEmoji ? (
                      <>
                        <img src={topEmoji.local_url || topEmoji.image_url} alt={topEmoji.char} />
                        <span>#1 used {topEmoji.count.toLocaleString('en-US')} times</span>
                      </>
                    ) : (
                      <span>No emojis found</span>
                    )}
                  </div>
                </div>

                <div className="summary-tile">
                  <div className="summary-tile-label">
                    <GamepadIcon size={13} /> Top Game
                  </div>
                  <div className="summary-tile-val">{topGame?.name || '—'}</div>
                  <div className="summary-tile-sub">
                    {topGame
                      ? `${topGame.sessions} sessions · ${topGame.hours}h (${data.games.unique_count} games)`
                      : data.has_activity_data
                        ? 'No games tracked'
                        : 'Include Activity/ for game stats'}
                  </div>
                </div>

                <div className="summary-tile">
                  <div className="summary-tile-label">
                    <FriendWaveIcon size={13} /> Sidekick
                  </div>
                  <div className="summary-tile-val">{data.sidekick?.display_name || '—'}</div>
                  <div className="summary-tile-sub">
                    {data.sidekick
                      ? `${data.sidekick.dm_messages.toLocaleString('en-US')} DMs · ${data.sidekick.mentions} mentions`
                      : 'No DM friends found'}
                  </div>
                </div>
              </div>

              <div className="summary-footer">
                {data.group_dm ? (
                  <div className="summary-gdm-pill">
                    {data.group_dm.icon_url && (
                      <img src={data.group_dm.icon_url} alt={data.group_dm.name} className="summary-gdm-icon" />
                    )}
                    <span className="summary-note">
                      Top Group DM: <strong>{data.group_dm.name}</strong> (
                      {data.group_dm.messages.toLocaleString('en-US')} msgs &middot;{' '}
                      {data.group_dm.voice_minutes.toLocaleString('en-US')}m VC &middot; {data.group_dm.active_days}d)
                    </span>
                  </div>
                ) : (
                  <span className="summary-note">
                    Processed 100% locally in your browser &middot; {checkpoint?.meta.archiveFormat || 'LOCAL'}
                  </span>
                )}
                <div className="summary-btn-row">
                  <button type="button" className="ghost-btn summary-export-btn" onClick={handleExportJson}>
                    <DownloadIcon size={13} />
                    <span>Export JSON</span>
                  </button>
                  <button type="button" className="ghost-btn" onClick={() => goTo(0)}>
                    Replay
                  </button>
                  <button type="button" className="ghost-btn" onClick={handleReturnToUpload}>
                    New Package
                  </button>
                </div>
              </div>
            </div>

            <p className="summary-disclaimer">
              Disclaimer: &ldquo;Top N%&rdquo; rankings are fabricated estimates &mdash; your Discord Data Package only
              contains your own activity, not global Discord benchmarks.
            </p>
          </section>
        );
      }
    }
  };

  return (
    <>
      <DitherBackground slideIndex={mode === 'viewer' ? slideIdx : mode === 'processing' ? 2 : 0} />

      <div className="checkpoint-shell">
        <header className="top-bar">
          <WireframeClyde
            onClick={() => {
              if (mode === 'viewer') goTo(0);
              else if (mode === 'upload' && checkpoint) setMode('viewer');
            }}
          />

          <div className="top-actions">
            {mode === 'viewer' && isDemo && (
              <button
                type="button"
                className="demo-pill-btn"
                onClick={handleReturnToUpload}
                title="Demo mode — Load your data"
                aria-label="Demo mode — Load your data"
              >
                <UploadIcon size={15} />
                <span>DEMO MODE &middot; LOAD YOUR DATA</span>
              </button>
            )}
            {mode === 'viewer' && !isDemo && (
              <button
                type="button"
                className="icon-square-btn"
                onClick={handleReturnToUpload}
                title="Load another Discord Data Package"
                aria-label="Load another Discord Data Package"
              >
                <UploadIcon size={15} />
              </button>
            )}
            <button
              type="button"
              className="icon-square-btn"
              onClick={toggleSound}
              title={soundOn ? 'Mute UI sounds (M)' : 'Unmute UI sounds (M)'}
              aria-label={soundOn ? 'Mute UI sounds' : 'Unmute UI sounds'}
            >
              {soundOn ? <VolumeOnIcon size={16} /> : <VolumeOffIcon size={16} />}
            </button>
            <a
              href="https://github.com/lordofthesticks0/discord-checkpoint"
              target="_blank"
              rel="noopener noreferrer"
              className="icon-square-btn"
              title="View repository on GitHub"
              aria-label="View repository on GitHub"
            >
              <GitHubIcon size={16} />
            </a>
            {mode === 'viewer' && (
              <button
                type="button"
                className="icon-square-btn"
                onClick={() => setOverviewOpen((v) => !v)}
                title="All slides (Esc)"
                aria-label="Open slide overview"
              >
                {overviewOpen ? <CloseIcon size={15} /> : <GridIcon size={14} />}
              </button>
            )}
          </div>
        </header>

        <main
          ref={stageRef}
          className="slide-stage"
          onTouchStart={handleStageTouchStart}
          onTouchEnd={handleStageTouchEnd}
          onTouchCancel={() => {
            swipeStartRef.current = null;
          }}
        >
          {mode === 'upload' && (
            <UploadScreen
              timeframe={timeframe}
              onTimeframeChange={setTimeframe}
              onSelectArchive={handleSelectArchive}
              onSelectFolder={handleSelectFolder}
              onLoadDemo={handleLoadDemo}
              errorMessage={errorMessage}
            />
          )}
          {mode === 'processing' && (
            <ProcessingScreen
              sourceName={processingSource}
              progress={progress}
              onCancel={handleCancelProcessing}
            />
          )}
          {mode === 'viewer' && renderSlide()}
        </main>

        {mode === 'viewer' ? (
          <footer className="bottom-bar">
            {!hasNavigated && (
              <div className="swipe-hint" aria-hidden="true">
                <ArrowLeftIcon size={12} />
                <span>SWIPE LEFT OR RIGHT</span>
                <ArrowRightIcon size={12} />
              </div>
            )}

            <button
              type="button"
              className="nav-arrow-btn prev"
              onClick={goPrev}
              disabled={slideIdx === 0}
              aria-label="Previous slide"
            >
              <ArrowLeftIcon size={18} />
            </button>

            <nav className="pagination-dots" aria-label="Slide navigation">
              {slides.map((s, idx) => {
                const isActive = idx === slideIdx;
                const isVisited = idx < slideIdx;
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={`dot-btn ${isActive ? 'active' : ''} ${isVisited ? 'visited' : ''}`}
                    onClick={() => goTo(idx)}
                    title={s.label}
                    aria-label={`Go to ${s.label}`}
                    aria-current={isActive ? 'step' : undefined}
                  >
                    {isActive ? <span className="dot-active-icon">{s.icon}</span> : <span className="dot-circle" />}
                  </button>
                );
              })}
            </nav>

            <button
              type="button"
              className="nav-arrow-btn next"
              onClick={goNext}
              disabled={slideIdx === slides.length - 1}
              aria-label="Next slide"
            >
              <ArrowRightIcon size={18} />
            </button>
          </footer>
        ) : (
          <footer className="bottom-bar upload-footer-bar" aria-hidden="true" />
        )}
      </div>

      {mode === 'viewer' && overviewOpen && (
        <div className="overview-backdrop" onClick={() => setOverviewOpen(false)}>
          <div className="overview-panel" onClick={(e) => e.stopPropagation()}>
            <div className="overview-head">
              <div className="eyebrow">
                <SparkIcon size={15} />
                <span>CHECKPOINT INDEX</span>
              </div>
              <button
                type="button"
                className="icon-square-btn"
                onClick={() => setOverviewOpen(false)}
                aria-label="Close overview"
              >
                <CloseIcon size={15} />
              </button>
            </div>
            <div className="overview-list">
              {slides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  className={`overview-item ${idx === slideIdx ? 'active' : ''}`}
                  onClick={() => goTo(idx)}
                >
                  <span className="overview-item-idx">{String(idx + 1).padStart(2, '0')}</span>
                  {s.icon}
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default App;
