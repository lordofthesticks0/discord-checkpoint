import React, { useRef, useState } from 'react';
import type { TimeframeMode } from '../engine/discordAnalyzer';
import { extractDroppedItems } from '../engine/runAnalysis';
import { FolderIcon, ShieldLockIcon, SparkIcon, UploadIcon } from './Icons';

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
  const [dragging, setDragging] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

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
        <div className="eyebrow">
          <SparkIcon size={15} />
          <span>LOCAL CHECKPOINT ANALYZER</span>
        </div>
        <h1 className="display-wide upload-title">CHECKPOINT</h1>
        <p className="upload-subtitle">
          Drop your Discord Data Package to generate your interactive recap — streamed and analyzed{' '}
          <span className="upload-accent">100% locally on your device</span>.
        </p>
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
          {dragging ? 'RELEASE TO ANALYZE' : 'DROP ARCHIVE OR FOLDER'}
        </span>

        <div className="dropzone-icon">
          <UploadIcon size={28} />
        </div>

        <div className="dropzone-main-text">
          {dragging ? 'Drop your Discord Data Package here' : 'Drag & drop any compressed package here'}
        </div>

        <div className="dropzone-formats">
          .ZIP &middot; .TAR.GZ &middot; .TGZ &middot; .TAR &middot; .7Z &middot; .RAR &middot; .TAR.XZ &middot;
          .TAR.BZ2 &middot; .TAR.ZST &middot; FOLDER &middot; .JSON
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

        <div className="privacy-badge">
          <ShieldLockIcon size={14} />
          <span>ZERO UPLOADS &middot; MULTI-GB STREAMING</span>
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
              Keep <strong>Account, Messages, Servers, and Activity</strong> checked (Activity unlocks Voice Minutes,
              Games Played, and Server Visit Days).
            </span>
          </div>
          <div className="guide-step">
            <span className="guide-num">03</span>
            <span>
              Download the archive link Discord emails you and drop it here — decompression and analysis happen entirely
              inside a local Web Worker.
            </span>
          </div>
        </div>
      )}
    </section>
  );
};
