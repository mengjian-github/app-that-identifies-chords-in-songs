"use client";

// The chord detector: pick a song, it is decoded and analysed on this device,
// the chart plays back under the visitor's control. All words come from
// lib/ui-strings.ts; all DSP comes from lib/chords.ts.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Dropzone, Field, Fields, PrimaryAction } from "@/components/Layout";
import type { UiStrings } from "@/lib/ui-strings";
import { capoFor, detectChords, noteName, transposeChord, type DetectionResult } from "@/lib/chords";
import { track } from "@/lib/shipsite-events";

type Phase = "idle" | "working" | "success" | "error";
type ErrKind = "unsupported" | "decode" | "too_large";

const AUDIO_RE = /\.(mp3|wav|m4a|flac|aac|ogg|oga|opus|webm)(\?.*)?$/i;
const MAX_BYTES = 150 * 1024 * 1024;

function fmtTime(s: number): string {
  if (!isFinite(s)) return "0:00";
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

const SAMPLE_URL = "/sample/the-entertainer-1902.mp3";

export default function ChordDetectorTool({ t, id }: { t: UiStrings; id: string }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [errKind, setErrKind] = useState<ErrKind>("unsupported");
  const [result, setResult] = useState<DetectionResult | null>(null);
  const [fileName, setFileName] = useState("");
  const [transpose, setTranspose] = useState(0);
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [editing, setEditing] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [speed, setSpeed] = useState("1");
  const [loopStart, setLoopStart] = useState<number | null>(null);
  const [loopEnd, setLoopEnd] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [status, setStatus] = useState("");
  const [showUpgrade, setShowUpgrade] = useState(false);

  const audioRef = useRef<HTMLAudioElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const objectUrl = useRef<string | null>(null);
  const editRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<File | null>(null);
  const [src, setSrc] = useState("");

  useEffect(() => { if (editing !== null) editRef.current?.focus(); }, [editing]);

  const analyse = useCallback(async (file: File | { buffer: AudioBuffer; name: string }) => {
    setPhase("working");
    setProgress(0.02);
    setStage(t.toolStageDecode);
    setStatus("");
    setEdits({});
    setTranspose(0);
    setLoopStart(null);
    setLoopEnd(null);
    try {
      let buffer: AudioBuffer;
      let rate: number;
      if ("buffer" in file) { buffer = file.buffer; rate = buffer.sampleRate; }
      else {
        const bytes = await file.arrayBuffer();
        const Ctx: typeof AudioContext = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new Ctx();
        try { buffer = await ctx.decodeAudioData(bytes); } finally { void ctx.close(); }
        rate = buffer.sampleRate;
      }
      setStage(t.toolStageListen);
      // Mono mixdown at the file's own rate.
      const len = buffer.length;
      const mono = new Float32Array(len);
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        const d = buffer.getChannelData(c);
        for (let i = 0; i < len; i++) mono[i] += d[i];
      }
      if (buffer.numberOfChannels > 1) for (let i = 0; i < len; i++) mono[i] /= buffer.numberOfChannels;
      const res = await detectChords(mono, rate, { onProgress: (f, s) => {
        setProgress(Math.max(0.02, Math.min(1, f)));
        if (s === "listening") setStage(t.toolStageListen);
        else if (s === "matching") setStage(t.toolStageMatch);
        else if (s === "finding the key" || s === "done") setStage(t.toolStageKey);
      } });
      setResult(res);
      setProgress(1);
      setPhase("success");
      setStatus(t.toolStatusDone);
      const avgConfidence = res.segments.reduce((s, x) => s + x.confidence, 0) / Math.max(1, res.segments.length);
      track("result", { tool: "chord-detector", chords: res.segments.length, confidence: Math.round(avgConfidence * 100) });
    } catch {
      setErrKind("decode");
      setPhase("error");
    }
  }, [t]);

  const onFiles = useCallback((files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = URL.createObjectURL(file);
    setSrc(objectUrl.current);
    setPending(file);
    setFileName(file.name);
    setPhase("idle");
    setResult(null);
    setStatus("");
  }, []);

  const onDetect = useCallback(() => {
    if (phase === "working") return;
    if (!pending || !fileName) { fileRef.current?.click(); return; }
    if (pending.size > MAX_BYTES) { setErrKind("too_large"); setPhase("error"); return; }
    if (!(pending.type.startsWith("audio/") || AUDIO_RE.test(pending.name))) { setErrKind("unsupported"); setPhase("error"); return; }
    track("use", { tool: "chord-detector", source: "file" });
    void analyse(pending);
  }, [analyse, fileName, pending, phase]);

  const onSample = useCallback(async () => {
    setStatus(t.toolStatusSample);
    try {
      const response = await fetch(SAMPLE_URL);
      if (!response.ok) throw new Error("sample fetch failed");
      const bytes = await response.arrayBuffer();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
      setSrc(objectUrl.current);
      setPending(null);
      setFileName("The Entertainer (1902) — Scott Joplin");
      track("use", { tool: "chord-detector", source: "sample" });
    void analyse(new File([bytes], "the-entertainer-1902.mp3", { type: "audio/mpeg" }));
    } catch {
      setStatus("The sample could not be loaded — check your connection and try again.");
    }
  }, [analyse, t]);

  const togglePlay = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) void a.play();
    else a.pause();
  }, []);

  const ready = phase === "success" && result;
  const dur = result?.duration ?? 0;
  const labels = ready ? transposeChord(result.segments, transpose) : [];

  const chartName = `chords-${(fileName || "song").replace(/[^\w.-]+/g, "-").slice(0, 60)}.txt`;
  const chartUrl = useMemo(() => {
    if (!ready || !result) return "";
    const lines = [`Chord chart: ${fileName || "song"}`, `Key: ${noteName(result.keyRoot + transpose)} ${result.keyMode}`, ""];
    result.segments.forEach((seg, i) => {
      lines.push(`${fmtTime(seg.start)}–${fmtTime(seg.end)}  ${edits[i] ?? labels[i]}`);
    });
    return URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/plain" }));
  }, [ready, result, fileName, transpose, edits, labels]);

  return (
    <section
      id={id}
      className="ss-tool"
      aria-label={t.toolDetect}
      data-capability="chord-chart-detector"
      data-operation="detect"
      data-state={phase === "working" ? "working" : phase === "error" ? "error" : phase === "success" ? "success" : "idle"}
      data-error={phase === "error" ? (errKind === "decode" ? "unsupported_format" : errKind === "too_large" ? "too_large" : "unsupported_format") : undefined}
    >
      <div className="ss-tool-body" data-split={phase === "success" ? "" : undefined}>
        {/* ——— input side ——— */}
        <div className="ss-tool-part chord-input">
          <Dropzone
            over={dragOver}
            className="chord-drop"
          >
            <svg className="chord-drop-icon" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false">
              <path d="M12 16V4m0 0L8 8m4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <p className="chord-drop-title">{fileName || t.toolDropTitle}</p>
            <p className="chord-drop-hint">{t.toolDropHint}</p>
            <button type="button" className="ss-secondary" onClick={() => fileRef.current?.click()}>
              {fileName ? t.toolChooseOther : t.toolChooseFile}
            </button>
            <input
              ref={fileRef}
              id="at-file"
              name="at-file"
              type="file"
              data-tool-input="file"
              accept="audio/*,.mp3,.wav,.m4a,.flac"
              className="ss-file-input"
              onChange={(e) => onFiles(e.target.files)}
              aria-label={t.toolChooseFile}
            />
          </Dropzone>
          <div className="capability-actions">
            <PrimaryAction
              className="primary chord-detect"
            aria-disabled={phase === "working" || !fileName ? "true" : undefined}
            onClick={onDetect}
            hint={t.toolDetectWaiting}
          >
            {phase === "working" ? t.toolWorking : t.toolDetect}
          </PrimaryAction>
          </div>
          <p className="chord-quiet">
            <button type="button" className="ss-link" data-shipsite-example onClick={() => void onSample()}>{t.toolTrySample}</button>
            <span className="chord-sample-credit" data-shipsite-example-credit>
              {" "}{t.toolSampleCredit} — <a href="https://commons.wikimedia.org/wiki/File:%22The_Entertainer%22_(1902),_by_Scott_Joplin.mp3" target="_blank" rel="noreferrer">{t.toolSampleCreditSource}</a>
            </span>
          </p>
          <p className="ss-hint" role="status" aria-live="polite">{status || t.toolStatusEmpty}</p>
          {phase === "error" ? (
            <div className="ss-error" role="alert" data-tool-output data-state="error">
              <p>{errKind === "decode" ? t.toolErrDecodeTitle : errKind === "too_large" ? t.toolErrTooLarge : t.toolErrUnsupportedTitle}</p>
              <p>{errKind === "decode" ? t.toolErrDecodeFix : errKind === "too_large" ? t.toolErrTooLarge : t.toolErrUnsupportedFix}</p>
            </div>
          ) : null}
          {phase === "working" ? (
            <div className="chord-progress">
              <p className="chord-stage">{stage}</p>
              <div className="ss-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label={t.toolWorking}>
                <div className="ss-progress-fill" style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
            </div>
          ) : null}
        </div>

        {/* ——— result side ——— */}
        {phase === "success" && result ? (
          <div className="ss-tool-part chord-result" data-tool-output data-state="success">
            <p className="chord-key-label">{t.resultKey}</p>
            <p className="chord-key">{noteName(result.keyRoot + transpose)} {result.keyMode}</p>
            <p className="chord-meta">{result.segments.length} {t.resultChords} · {Math.round((result.segments.reduce((s, x) => s + x.confidence, 0) / result.segments.length) * 100)}% {t.resultConfidence}</p>

            <div className="chord-strip" role="group" aria-label={t.resultChords}>
              {result.segments.map((seg, i) => (
                editing === i ? (
                  <input
                    key={i}
                    ref={editRef}
                    className="chord-cell chord-cell-edit"
                    defaultValue={edits[i] ?? labels[i]}
                    aria-label={t.resultEditChord}
                    onBlur={(e) => { setEdits((m) => ({ ...m, [i]: e.target.value })); setEditing(null); }}
                    onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEditing(null); }}
                  />
                ) : (
                  <button
                    key={i}
                    type="button"
                    className="chord-cell"
                    style={{ flexGrow: Math.max(0.4, seg.end - seg.start) }}
                    onClick={() => {
                      const a = audioRef.current;
                      if (a) { a.currentTime = seg.start + 0.01; setTime(a.currentTime); }
                    }}
                    onDoubleClick={() => setEditing(i)}
                    title={t.resultJump}
                    data-active={time >= seg.start && time < seg.end ? "" : undefined}
                  >
                    {edits[i] ?? labels[i]}
                  </button>
                )
              ))}
              {loopStart !== null ? <span className="chord-marker" data-loop-marker style={{ left: `${(loopStart / dur) * 100}%` }} aria-hidden="true" /> : null}
              {loopEnd !== null ? <span className="chord-marker chord-marker-end" data-loop-marker style={{ left: `${(loopEnd / dur) * 100}%` }} aria-hidden="true" /> : null}
            </div>

            <div className="chord-playhead" aria-hidden="true">
              <div className="chord-playhead-fill" style={{ width: `${dur ? Math.min(100, (time / dur) * 100) : 0}%` }} />
            </div>
            <input
              type="range"
              className="ss-slider chord-seek"
              min={0}
              max={Math.max(1, dur)}
              step={0.01}
              value={time}
              onChange={(e) => { const a = audioRef.current; if (a) { a.currentTime = Number(e.target.value); setTime(a.currentTime); } }}
              aria-label={t.resultJump}
            />

            <div className="chord-transport">
              <button type="button" className="ss-play" data-play onClick={togglePlay} aria-label={playing ? t.resultPause : t.resultPlay}>
                {playing ? (
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M8 5h3v14H8zM13 5h3v14h-3z" fill="currentColor" /></svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M8 5l11 7-11 7z" fill="currentColor" /></svg>
                )}
                <span>{playing ? t.resultPause : t.resultPlay}</span>
              </button>
              <span className="chord-time">{fmtTime(time)} / {fmtTime(dur)}</span>
            </div>

            <audio
              ref={audioRef}
              src={src || undefined}
              preload="auto"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
              onTimeUpdate={(e) => {
                const a = e.currentTarget;
                setTime(a.currentTime);
                if (loopStart !== null && loopEnd !== null && a.currentTime >= loopEnd) a.currentTime = loopStart;
              }}
            />

            <div className="chord-tools">
              <div className="chord-tool-row">
                <span className="chord-tool-label">{t.resultTransposeLabel}</span>
                <button type="button" className="ss-secondary ss-icon-btn" data-transpose-down onClick={() => setTranspose((v) => v - 1)} aria-label={t.resultTransposeDown}>−</button>
                <output className="chord-tool-value">{transpose > 0 ? `+${transpose}` : transpose}</output>
                <button type="button" className="ss-secondary ss-icon-btn" data-transpose-up onClick={() => setTranspose((v) => v + 1)} aria-label={t.resultTransposeUp}>+</button>
              </div>
              <div className="chord-tool-row">
                <span className="chord-tool-label">{t.resultCapo}</span>
                <output className="chord-tool-value">{capoFor(result.segments, transpose)} · {t.resultCapoHint}</output>
              </div>
              <div className="chord-tool-row">
                <span className="chord-tool-label">{t.resultSpeedLabel}</span>
                <select className="ss-select" data-speed value={speed} onChange={(e) => {
                  setSpeed(e.target.value);
                  const a = audioRef.current;
                  if (a) { a.playbackRate = Number(e.target.value); a.preservesPitch = true; }
                }} aria-label={t.resultSpeedLabel}>
                  <option value="0.5">0.5×</option>
                  <option value="0.75">0.75×</option>
                  <option value="1">1×</option>
                  <option value="1.25">1.25×</option>
                  <option value="1.5">1.5×</option>
                </select>
              </div>
              <div className="chord-tool-row">
                <span className="chord-tool-label">{t.resultLoopStart.split(" ")[0]}</span>
                <button type="button" className="ss-secondary" data-loop-start onClick={() => { const a = audioRef.current; if (a) setLoopStart(a.currentTime); }}>{t.resultLoopStart}</button>
                <button type="button" className="ss-secondary" data-loop-end onClick={() => { const a = audioRef.current; if (a) setLoopEnd(a.currentTime); }}>{t.resultLoopEnd}</button>
                {loopStart !== null || loopEnd !== null ? (
                  <button type="button" className="ss-link" onClick={() => { setLoopStart(null); setLoopEnd(null); }}>{t.resultLoopClear}</button>
                ) : null}
              </div>
            </div>

            <p className="chord-quiet">
              <a className="ss-secondary" data-shipsite-export download={chartName} href={chartUrl} onClick={() => { track("export", { format: "txt", tool: "chord-detector" }); setShowUpgrade(true); }}>
                {t.resultDownloadChart}
              </a>{" "}
              {showUpgrade ? (
                <span className="chord-upgrade" data-shipsite-upgrade-note>
                  Free tier: text chart exports like this one stay free. The paid plans add cloud analysis for songs
                  your device cannot resolve — the <a href="/pricing/">plans</a> are on the pricing page.{" "}
                </span>
              ) : null}
              <button type="button" className="ss-link" onClick={() => { setPhase("idle"); setResult(null); setFileName(""); setTime(0); setPlaying(false); setStatus(""); fileRef.current?.click(); }}>
                {t.toolDetectReplace}
              </button>
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
