import React, { useRef, useState } from 'react';
import type { TimeframeMode } from '../engine/discordAnalyzer';
import { extractDroppedItems } from '../engine/runAnalysis';
import { FolderIcon, SparkIcon, UploadIcon } from './Icons';
import { sound } from '../utils/sound';

interface UploadScreenProps {
  timeframe: TimeframeMode;
  onTimeframeChange: (tf: TimeframeMode) => void;
  onSelectArchive: (file: File) => void;
  onSelectFolder: (files: { file: File; path: string }[], name: string) => void;
  onLoadDemo: () => void;
  errorMessage: string | null;
}

const ACCEPT_ATTR =
  '.zip,.tar.gz,.tgz,.tar,.gz,.7z,.rar,.tar.xz,.txz,.tar.bz2,.tbz2,.tar.zst,.tzst,.xz,.bz2,.zst,.json';

const TOGGLE_QUIPS = [
  'They still collected it anyway.',
  'Too late — already sitting in your data package.',
  'Spoiler: off didn’t actually stop them.',
];

export const UploadScreen: React.FC<UploadScreenProps> = ({
  timeframe,
  onTimeframeChange,
  onSelectArchive,
  onSelectFolder,
  onLoadDemo,
  errorMessage,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const snapTimerRef = useRef<number | null>(null);

  const [dragging, setDragging] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [toggleOn, setToggleOn] = useState(true);
  const [quipIdx, setQuipIdx] = useState(-1);

  const handleFakeToggle = () => {
    sound.playStep(false);
    setToggleOn(false);
    setQuipIdx((prev) => (prev + 1) % TOGGLE_QUIPS.length);
    if (snapTimerRef.current) window.clearTimeout(snapTimerRef.current);
    snapTimerRef.current = window.setTimeout(() => {
      setToggleOn(true);
      sound.playStep(true);
    }, 420);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!dragging) setDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget === e.target) setDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);

    const extracted = await extractDroppedItems(e.dataTransfer);
    if (!extracted) return;
    if (extracted.kind === 'file') {
      onSelectArchive(extracted.file);
    } else {
      onSelectFolder(extracted.files, extracted.name);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onSelectArchive(file);
    e.target.value = '';
  };

  const handleFolderInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    const files = Array.from(list).map((f) => ({
      file: f,
      path: f.webkitRelativePath || f.name,
    }));
    const rootName = files[0].path.split('/')[0] || 'Discord Package';
    onSelectFolder(files, rootName);
    e.target.value = '';
  };

  return (
    <section className="slide-frame upload-screen" key="upload">
      <div className="upload-header">
        <h1 className="display-wide upload-title">CHECKPOINT</h1>
        <p className="upload-subtitle">
          Toggled this off and got locked out of Checkpoint{''}
          <span className="emdash-easter-egg" tabIndex={0}>
            <span className="emdash-char">—</span>
            <span className="emdash-tooltip" role="tooltip">
              This em dash is... AI GENERATED!!!! This project was slopped out on a quick whim because I had too much Antigravity limits after the reset for the week &lt;3
            </span>
          </span>{''}
          even though Discord{' '}
          <span className="upload-accent">collected all your data anyway</span>? Drop your data package and build it
          yourself.
        </p>
      </div>

      <div className="discord-setting-hero">
        <div className="discord-setting-row">
          <div className="discord-setting-title">Use data to personalise my Discord experience</div>
          <button
            type="button"
            role="switch"
            aria-checked={toggleOn}
            aria-label="Use data to personalise my Discord experience"
            className={`discord-toggle ${toggleOn ? 'on' : ''}`}
            onClick={handleFakeToggle}
            title="Try turning it off — they still collect it anyway"
          >
            <span className="discord-toggle-knob" />
          </button>
        </div>
        <div className="discord-setting-desc">
          {quipIdx >= 0 ? (
            <span className="discord-setting-quip">{TOGGLE_QUIPS[quipIdx]}</span>
          ) : (
            <>
              Allows Discord to use information, such as who you talk to and what games you play, to personalise
              Discord for you.{' '}
              <a
                href="https://support.discord.com/hc/en-us/articles/21865322754327-Data-Used-to-Personalize-Discord"
                target="_blank"
                rel="noopener noreferrer"
                className="discord-learn-more"
              >
                Learn more
              </a>
            </>
          )}
        </div>
      </div>

      <div
        className={`dropzone ${dragging ? 'dragging' : ''}`}
        onDragOver={handleDragOver}
        onDragEnter={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPT_ATTR}
          onChange={handleFileInput}
          className="sr-only"
          aria-label="Select Discord data package archive"
        />
        <input
          ref={folderInputRef}
          type="file"
          webkitdirectory=""
          multiple
          onChange={handleFolderInput}
          className="sr-only"
          aria-label="Select extracted Discord data package folder"
        />

        <span className="corner-tag dropzone-tag">
          {dragging ? 'RELEASE TO ANALYZE' : 'DROP PACKAGE HERE'}
        </span>

        <div className="dropzone-icon">
          <UploadIcon size={26} />
        </div>

        <div className="dropzone-actions" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="cta-btn upload-primary-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            <UploadIcon size={15} />
            <span>SELECT ARCHIVE</span>
          </button>

          <button
            type="button"
            className="ghost-btn upload-secondary-btn"
            onClick={() => folderInputRef.current?.click()}
          >
            <FolderIcon size={15} />
            <span>SELECT FOLDER</span>
          </button>

          <button type="button" className="ghost-btn upload-secondary-btn" onClick={onLoadDemo}>
            <SparkIcon size={14} />
            <span>TRY DEMO</span>
          </button>
        </div>
      </div>

      <div className="upload-controls-row">
        <div className="timeframe-switch" role="group" aria-label="Timeframe window">
          <button
            type="button"
            className={`tf-btn ${timeframe === 'last-365' ? 'active' : ''}`}
            onClick={() => onTimeframeChange('last-365')}
          >
            LAST 365 DAYS
          </button>
          <button
            type="button"
            className={`tf-btn ${timeframe === 'all-time' ? 'active' : ''}`}
            onClick={() => onTimeframeChange('all-time')}
          >
            ALL TIME
          </button>
        </div>

        <button
          type="button"
          className="guide-toggle-btn"
          onClick={() => setGuideOpen((v) => !v)}
        >
          {guideOpen ? 'HIDE GUIDE' : 'HOW TO GET MY DATA?'}
        </button>
      </div>

      {errorMessage && (
        <div className="upload-error" role="alert">
          <span className="upload-error-tag">ERROR</span>
          <span>{errorMessage}</span>
        </div>
      )}

      {guideOpen && (
        <div className="guide-card">
          <div className="guide-step">
            <span className="guide-num">01</span>
            <span>
              In Discord, open <strong>User Settings &rarr; Data &amp; Privacy</strong> and click{' '}
              <strong>Request all of my Data</strong>.
            </span>
          </div>
          <div className="guide-step">
            <span className="guide-num">02</span>
            <span>
              Keep <strong>Account, Messages, Servers, and Activity</strong> checked so Voice Minutes, Games Played,
              and Server Days are included.
            </span>
          </div>
          <div className="guide-step">
            <span className="guide-num">03</span>
            <span>Download the package Discord emails you and drop it right here.</span>
          </div>
        </div>
      )}
    </section>
  );
};
