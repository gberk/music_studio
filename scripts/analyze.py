import sys
import json
import librosa
import numpy as np

# Map sharp key names to their enharmonic flat equivalents.
# Conventional music notation prefers flats for these keys.
ENHARMONIC_FLATS = {
    'C#': 'Db',
    'D#': 'Eb',
    'F#': 'Gb',
    'G#': 'Ab',
    'A#': 'Bb',
}


def to_flat_key(key: str) -> str:
    """Convert a key string like 'D# Minor' to its flat equivalent 'Eb Minor'."""
    parts = key.split(' ', 1)
    root = parts[0]
    quality = parts[1] if len(parts) > 1 else ''
    flat_root = ENHARMONIC_FLATS.get(root, root)
    return f'{flat_root} {quality}'.strip()


def estimate_key(y: np.ndarray, sr: int) -> str:
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
    chroma_mean = np.mean(chroma, axis=1)

    keys = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
    major_profile = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
    minor_profile = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]

    best, best_score = 'C Major', -1.0
    for i, key in enumerate(keys):
        major = float(np.corrcoef(chroma_mean, np.roll(major_profile, i))[0, 1])
        minor = float(np.corrcoef(chroma_mean, np.roll(minor_profile, i))[0, 1])
        if major > best_score:
            best, best_score = f'{key} Major', major
        if minor > best_score:
            best, best_score = f'{key} Minor', minor

    return to_flat_key(best)


def main() -> None:
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Usage: analyze.py <filePath>"}), file=sys.stderr)
        sys.exit(1)

    file_path = sys.argv[1]

    try:
        y, sr = librosa.load(file_path)
    except Exception as exc:
        print(f"Error loading audio file: {exc}", file=sys.stderr)
        sys.exit(1)

    duration = librosa.get_duration(y=y, sr=sr)
    if duration < 5.0:
        print(
            f"Warning: Audio clip is very short ({duration:.1f}s); BPM detection may be unreliable.",
            file=sys.stderr,
        )

    tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
    key = estimate_key(y, sr)

    # librosa may return tempo as a 0-d numpy array; convert to a plain float/int.
    bpm = round(float(np.atleast_1d(tempo)[0]))

    print(json.dumps({"bpm": bpm, "key": key}))


if __name__ == '__main__':
    main()
