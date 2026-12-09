import React from 'react';
import type { LiveProgress } from '../engine/discordAnalyzer';
import { ChatIcon, MicIcon, ShieldLockIcon, SmileyIcon, SparkIcon } from './Icons';

interface ProcessingScreenProps {
  sourceName: string;
  progress: LiveProgress;
  onCancel: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
  if (bytes >= 1e3) return `${(bytes / 1e3).toFixed(0)} KB`;
  return `${bytes} B`;
}

const PHASE_LABELS: Record<LiveProgress['phase'], string> = {
  'reading-index': 'READING ARCHIVE INDEX',
  account: 'LOADING PROFILE & SERVERS',
  messages: 'SCANNING MESSAGES & EMOJIS',
  activity: 'STREAMING ACTIVITY TELEMETRY',
  finalizing: 'FINALIZING CHECKPOINT',
};

export const ProcessingScreen: React.FC<ProcessingScreenProps> = ({
  sourceName,
  progress,
  onCancel,
}) => {
  const pct = Math.max(0, Math.min(100, progress.percent));

  return (
    <section className="slide-frame processing-screen" key="processing">
      <div className="processing-card">
        <div className="processing-top">
          <div className="eyebrow">
            <SparkIcon size={15} />
            <span>{PHASE_LABELS[progress.phase]}</span>
          </div>
          <span className="corner-tag">{pct}%</span>
        </div>

        <div className="processing-filename" title={sourceName}>
          {sourceName}
        </div>

        <div className="progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>

        <div className="processing-detail-row">
          <span className="processing-detail">{progress.detail}</span>
          {progress.totalBytes > 0 && (
            <span className="processing-bytes">
              {formatBytes(progress.bytesProcessed)} / {formatBytes(progress.totalBytes)}
            </span>
          )}
        </div>

        <div className="processing-stats-grid">
          <div className="proc-stat-tile">
            <div className="proc-stat-label">
              <ChatIcon size={13} /> Messages
            </div>
            <div className="proc-stat-val">{progress.messagesFound.toLocaleString('en-US')}</div>
          </div>

          <div className="proc-stat-tile">
            <div className="proc-stat-label">
              <SmileyIcon size={13} /> Emojis
            </div>
            <div className="proc-stat-val">{progress.emojisFound.toLocaleString('en-US')}</div>
          </div>

          <div className="proc-stat-tile">
            <div className="proc-stat-label">
              <MicIcon size={13} /> Voice Mins
            </div>
            <div className="proc-stat-val">{progress.voiceMinutesFound.toLocaleString('en-US')}</div>
          </div>

          <div className="proc-stat-tile">
            <div className="proc-stat-label">
              <SparkIcon size={13} /> Events Matched
            </div>
            <div className="proc-stat-val">{progress.activityEventsMatched.toLocaleString('en-US')}</div>
          </div>
        </div>

        <div className="processing-footer">
          <div className="privacy-badge">
            <ShieldLockIcon size={14} />
            <span>PROCESSING LOCALLY IN WEB WORKER</span>
          </div>
          <button type="button" className="ghost-btn" onClick={onCancel}>
            CANCEL
          </button>
        </div>
      </div>
    </section>
  );
};
