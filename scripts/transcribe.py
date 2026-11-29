#!/usr/bin/env python3
"""Note transcription for RiffRaft.

Usage: transcribe.py <audio-file> [fmin_hz] [fmax_hz]

Outputs JSON on stdout:
  {"engine": "basic-pitch"|"pyin",
   "notes": [{"start": 1.23, "end": 1.71, "midi": 52}, ...],
   "duration": 240.5}

Engine selection:
  - If Spotify's basic-pitch is importable in this Python environment, uses it
    for POLYPHONIC transcription (chords come out as simultaneous notes).
  - Otherwise falls back to librosa pYIN, which is monophonic: polyphonic
    material is reduced to the dominant pitch.
  - Set RIFFRAFT_TRANSCRIBE=pyin to force the pyin engine.

Designed for single-instrument stems (e.g. the Demucs guitar stem).
"""
import json
import os
import sys

import numpy as np
import librosa


def try_basic_pitch(path, fmin, fmax):
    """Polyphonic transcription via Spotify basic-pitch, if installed."""
    if os.environ.get("RIFFRAFT_TRANSCRIBE") == "pyin":
        return None
    try:
        from basic_pitch.inference import predict
    except ImportError:
        return None

    print("Using basic-pitch (polyphonic)...", file=sys.stderr)
    _, _, note_events = predict(path)
    notes = []
    for event in sorted(note_events, key=lambda e: e[0]):
        start, end, midi = float(event[0]), float(event[1]), int(event[2])
        hz = librosa.midi_to_hz(midi)
        if hz < fmin or hz > fmax:
            continue
        notes.append({"start": round(start, 3), "end": round(end, 3), "midi": midi})
    return notes

MIN_NOTE_DURATION = 0.09   # seconds; drop shorter blips
PITCH_TOLERANCE = 0.6      # semitones of drift allowed within one note
SILENCE_GAP = 0.05         # unvoiced gap that terminates a note


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: transcribe.py <audio-file> [fmin_hz] [fmax_hz]", file=sys.stderr)
        return 2

    path = sys.argv[1]
    fmin = float(sys.argv[2]) if len(sys.argv) > 2 else librosa.note_to_hz("D2")
    fmax = float(sys.argv[3]) if len(sys.argv) > 3 else librosa.note_to_hz("E6")

    poly_notes = try_basic_pitch(path, fmin, fmax)
    if poly_notes is not None:
        duration = float(librosa.get_duration(path=path))
        json.dump(
            {"engine": "basic-pitch", "notes": poly_notes, "duration": round(duration, 3)},
            sys.stdout,
        )
        return 0

    y, sr = librosa.load(path, sr=22050, mono=True)
    duration = float(len(y)) / sr

    hop_length = 256
    f0, voiced_flag, voiced_prob = librosa.pyin(
        y,
        fmin=fmin,
        fmax=fmax,
        sr=sr,
        hop_length=hop_length,
        fill_na=np.nan,
    )
    times = librosa.times_like(f0, sr=sr, hop_length=hop_length)

    # RMS gate: pyin sometimes reports pitch in near-silence
    rms = librosa.feature.rms(y=y, frame_length=2048, hop_length=hop_length)[0]
    rms_threshold = max(float(np.median(rms)) * 0.3, 1e-4)

    notes = []
    cur = None  # {"start", "last_voiced", "midis": []}

    def flush(end_time):
        nonlocal cur
        if cur is not None:
            if end_time - cur["start"] >= MIN_NOTE_DURATION and cur["midis"]:
                notes.append({
                    "start": round(cur["start"], 3),
                    "end": round(end_time, 3),
                    "midi": int(round(float(np.median(cur["midis"])))),
                })
            cur = None

    for i, t in enumerate(times):
        voiced = bool(voiced_flag[i]) and not np.isnan(f0[i]) and (
            i < len(rms) and rms[i] >= rms_threshold
        )
        if not voiced:
            if cur is not None and t - cur["last_voiced"] > SILENCE_GAP:
                flush(cur["last_voiced"])
            continue

        midi = librosa.hz_to_midi(float(f0[i]))
        if cur is None:
            cur = {"start": float(t), "last_voiced": float(t), "midis": [midi]}
        else:
            median = float(np.median(cur["midis"]))
            if abs(midi - median) > PITCH_TOLERANCE:
                flush(float(t))
                cur = {"start": float(t), "last_voiced": float(t), "midis": [midi]}
            else:
                cur["midis"].append(midi)
                cur["last_voiced"] = float(t)

    if cur is not None:
        flush(cur["last_voiced"])

    json.dump({"engine": "pyin", "notes": notes, "duration": round(duration, 3)}, sys.stdout)
    return 0


if __name__ == "__main__":
    sys.exit(main())
