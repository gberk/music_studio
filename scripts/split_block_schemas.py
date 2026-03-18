#!/usr/bin/env python3
"""
Split headrush-block-schemas.json into per-block files organized by category,
and create an index file at docs/block-schemas/index.md.

Usage: python3 scripts/split_block_schemas.py
Run from the /home/gberk/dev/music_studio directory.
"""

import json
import os
import re

SOURCE = "docs/headrush-block-schemas.json"
OUTPUT_DIR = "docs/block-schemas"

# Category assignments based on block names and functionality
CATEGORY_MAP = {
    # Dynamics
    "Budda_Comp": "Dynamics",
    "DynIII_Comp": "Dynamics",
    "Gate": "Dynamics",
    "Gray_Comp": "Dynamics",
    "Kaften_Gate": "Dynamics",
    "Pressor": "Dynamics",
    "Side_Comp": "Dynamics",
    "Slammer": "Dynamics",
    "Sustain": "Dynamics",

    # Drive
    "8-Bit_Crush": "Drive",
    "Anxiety_OD": "Drive",
    "Anxiety_OD_V2": "Drive",
    "B2_Drive": "Drive",
    "B_Dist_7000": "Drive",
    "Black_Death": "Drive",
    "Black_Op": "Drive",
    "Budda_OM_OD": "Drive",
    "Budda_ZenMan": "Drive",
    "D1_Dist": "Drive",
    "D250_Drive": "Drive",
    "DC_Distort": "Drive",
    "Glorious_Drive": "Drive",
    "Green_JRC-OD": "Drive",
    "Greener": "Drive",
    "Greener_Lite": "Drive",
    "Grinder_Bass_OD": "Drive",
    "Jimmy_OD": "Drive",
    "K_Drive": "Drive",
    "MX_Dist": "Drive",
    "Oct_Fuzz": "Drive",
    "Palace_OD": "Drive",
    "Round_Fuzz": "Drive",
    "S1_Drive": "Drive",
    "Sher'ff": "Drive",
    "Slab_O_Meat": "Drive",
    "Treble_Booster": "Drive",
    "Tri_Fuzz": "Drive",
    "White_Boost": "Drive",

    # Amp
    "Acoust_Sim": "Amp",
    "Acoustic_Pre": "Amp",
    "Amp": "Amp",
    "Electric": "Amp",
    "ReValver_Amp": "Amp",

    # Cab
    "Cab": "Cab",
    "IR": "Cab",
    "IR_(1024)": "Cab",
    "ReValver_Cab": "Cab",

    # Clone
    "Amp_Clone": "Clone",
    "Pedal_Clone": "Clone",
    "SuperClone": "Clone",

    # EQ
    "Auto_Q_8_Band_EQ": "EQ",
    "Bass_EQ": "EQ",
    "G_EQ": "EQ",
    "Graphic_EQ": "EQ",
    "Para_EQ": "EQ",
    "Promise_EQ": "EQ",
    "Ten_Freq_EQ": "EQ",

    # Modulation
    "AIR_Flanger": "Modulation",
    "AIR_Vibrato": "Modulation",
    "Analog_Flanger": "Modulation",
    "Auto_Swell": "Modulation",
    "Budda_Karma_Chorus": "Modulation",
    "C2_Bass_Chorus": "Modulation",
    "C2_Chorus": "Modulation",
    "Chorus": "Modulation",
    "DB-33": "Modulation",
    "Detune": "Modulation",
    "Digital_Flanger": "Modulation",
    "Dim_Chorus": "Modulation",
    "Flanger": "Modulation",
    "Multi_Chorus": "Modulation",
    "Orange_Phaser": "Modulation",
    "Panner": "Modulation",
    "Rotary": "Modulation",
    "Splicer": "Modulation",
    "Square-Phase": "Modulation",
    "Stereo_Doubler": "Modulation",
    "Stone_Phaser": "Modulation",
    "Tremolo": "Modulation",
    "Tron_Phaser": "Modulation",
    "Tube_Tremolo": "Modulation",
    "Vibe_Phaser": "Modulation",
    "Vibrato": "Modulation",

    # Delay
    "Again_Delay": "Delay",
    "AIR_Delay": "Delay",
    "BBD_Delay": "Delay",
    "Budda_Samsara_Delay": "Delay",
    "Dyn_Delay": "Delay",
    "Feedback": "Delay",
    "Grain_Delay": "Delay",
    "M104_Analog_Delay": "Delay",
    "Multi_Delay": "Delay",
    "Pitch_Delay": "Delay",
    "Reso_Delay": "Delay",
    "Reverse_Delay": "Delay",
    "Shimmer": "Delay",
    "Tape_Echo": "Delay",
    "Time_Warp": "Delay",

    # Reverb
    "AIR_Reverb": "Reverb",
    "Ambi_Verb": "Reverb",
    "C-Verb": "Reverb",
    "Eleven_Reverb": "Reverb",
    "Party_Verb": "Reverb",
    "Spring_Guru": "Reverb",
    "Spring_Reverb": "Reverb",

    # Pitch
    "12_String": "Pitch",
    "Auto-Tune": "Pitch",
    "Chord_Wham": "Pitch",
    "Drop_Tune": "Pitch",
    "Harm": "Pitch",
    "Hybrid": "Pitch",
    "Octaves": "Pitch",
    "Octaves_Up": "Pitch",
    "Smart_Harm": "Pitch",
    "Up_Tune": "Pitch",
    "Wham": "Pitch",

    # Filter
    "AIR_Filter": "Filter",
    "Black_Wah": "Filter",
    "Bud_Wah": "Filter",
    "De-Esser": "Filter",
    "Env_Filter": "Filter",
    "More_Wah": "Filter",
    "Noise_Filter": "Filter",
    "Ring_Mod": "Filter",
    "Shine_Wah": "Filter",
    "Tron_Filter": "Filter",
    "White_Bass_Wah": "Filter",

    # Looper / Utility
    "FX-Loop": "Utility",
    "Hold": "Utility",
    "Kill_Seq": "Utility",
    "Volume": "Utility",

    # Vocal
    "Auto-Tune": "Vocal",
    "Vocal_Distortion": "Vocal",
    "Vocal_Doubler": "Vocal",
    "Vocal_Harmony": "Vocal",
    "Vocal_Stutter": "Vocal",
    "Vocoder": "Vocal",

    # Bass
    "Bass_EQ": "Bass",
    "Grinder_Bass_OD": "Bass",
    "C2_Bass_Chorus": "Bass",
    "White_Bass_Wah": "Bass",
}

# Resolve conflicts — use these as final assignments
FINAL_CATEGORY = {
    "Auto-Tune": "Vocal",
    "Bass_EQ": "EQ",
    "C2_Bass_Chorus": "Modulation",
    "Grinder_Bass_OD": "Drive",
    "White_Bass_Wah": "Filter",
}

def get_category(block_name):
    if block_name in FINAL_CATEGORY:
        return FINAL_CATEGORY[block_name]
    return CATEGORY_MAP.get(block_name, "Utility")

# One-line descriptions
DESCRIPTIONS = {
    "12_String": "12-string guitar simulator via pitch doubling with detune",
    "8-Bit_Crush": "Lo-fi bit crusher with bit depth and sample rate reduction",
    "AIR_Delay": "Clean digital delay with high/low cut tone shaping",
    "AIR_Filter": "Versatile multi-mode filter (LP/HP/BP) with resonance",
    "AIR_Flanger": "Smooth flanging effect with feedback and LFO rate control",
    "AIR_Reverb": "Transparent algorithmic reverb with size and damping",
    "AIR_Vibrato": "Pitch vibrato with LFO rate and depth control",
    "Acoust_Sim": "Acoustic guitar body simulation for electric guitars",
    "Acoustic_Pre": "Acoustic guitar preamp with EQ and anti-feedback notch",
    "Again_Delay": "Multi-tap delay with modulation and tone controls",
    "Ambi_Verb": "Ambience reverb for subtle room and space simulation",
    "Amp": "Full-featured guitar amp model with EQ and gain staging",
    "Amp_Clone": "Neural DSP amp clone with machine-learning-based modeling",
    "Analog_Flanger": "Analog-style flanger with BBD bucket-brigade character",
    "Anxiety_OD": "High-gain overdrive/distortion pedal emulation",
    "Anxiety_OD_V2": "Updated version of the Anxiety overdrive with enhanced tone",
    "Auto-Tune": "Automatic pitch correction with key and scale selection",
    "Auto_Q_8_Band_EQ": "8-band automatic/graphic EQ with gain per band",
    "Auto_Swell": "Automatic volume swell triggered by input transients",
    "B2_Drive": "Boutique overdrive pedal emulation with drive and tone",
    "BBD_Delay": "Bucket-brigade analog delay with modulation and noise",
    "B_Dist_7000": "High-gain bass distortion pedal emulation",
    "Bass_EQ": "3-band EQ optimized for bass guitar frequencies",
    "Black_Death": "Extreme high-gain distortion for heavy tones",
    "Black_Op": "Overdrive/distortion based on classic op-amp designs",
    "Black_Wah": "Wah filter emulation with expression pedal control",
    "Bud_Wah": "Boutique wah pedal emulation with resonant sweep",
    "Budda_Comp": "Studio-quality optical compressor emulation",
    "Budda_Karma_Chorus": "Vintage chorus with warm, analog character",
    "Budda_OM_OD": "Boutique overdrive with transparent, touch-sensitive response",
    "Budda_Samsara_Delay": "Warm analog-voiced delay with feedback and modulation",
    "Budda_ZenMan": "Boutique amp-like drive with tone controls",
    "C-Verb": "Concert hall-style reverb with long decay",
    "C2_Bass_Chorus": "Chorus optimized for bass guitar with blend control",
    "C2_Chorus": "Classic analog chorus with depth and rate controls",
    "Cab": "Speaker cabinet simulation with mic placement options",
    "Chord_Wham": "Polyphonic pitch shifter for chords and intervals",
    "Chorus": "Classic chorus effect with modulation rate and depth",
    "D1_Dist": "High-gain distortion based on classic metal pedal designs",
    "D250_Drive": "Boutique overdrive with amp-like saturation character",
    "DB-33": "Hammond B3 organ rotary speaker simulation",
    "DC_Distort": "DC-coupled distortion for extreme clipping effects",
    "De-Esser": "Frequency-selective compressor for sibilance control",
    "Detune": "Subtle pitch detune for chorus-like thickening",
    "Digital_Flanger": "Digital flanging with precise rate and depth modulation",
    "Dim_Chorus": "Dimensional chorus for wide, lush stereo modulation",
    "Drop_Tune": "Real-time pitch dropping for alternate tunings",
    "DynIII_Comp": "Compressor modeled after vintage studio dynamics units",
    "Dyn_Delay": "Dynamics-controlled delay that responds to input level",
    "Electric": "Electric guitar/bass amp simulation with tone stack",
    "Eleven_Reverb": "Premium algorithmic reverb with multiple room types",
    "Env_Filter": "Envelope-controlled filter (auto-wah) with sensitivity",
    "FX-Loop": "External effects loop insert block for hardware pedals",
    "Feedback": "Controlled feedback effect with filtering and pitch",
    "Flanger": "Jet flanging with rate, depth, and feedback controls",
    "G_EQ": "Parametric/graphic EQ with multiple bands",
    "Gate": "Noise gate with threshold and release control",
    "Glorious_Drive": "High-quality overdrive with rich harmonic saturation",
    "Grain_Delay": "Granular delay with pitch and playback modulation",
    "Graphic_EQ": "Multi-band graphic equalizer with fixed frequency bands",
    "Gray_Comp": "Compressor based on classic MXR-style designs",
    "Green_JRC-OD": "Classic overdrive based on the Ibanez Tube Screamer circuit",
    "Greener": "Transparent overdrive modeled after TS-style pedals",
    "Greener_Lite": "Lightweight version of the Greener overdrive",
    "Grinder_Bass_OD": "High-gain bass overdrive/distortion pedal",
    "Harm": "Intelligent harmony generator with key and scale tracking",
    "Hold": "Infinite sustain/hold effect for freeze-and-loop",
    "Hybrid": "Hybrid amp combining two amp channel models",
    "IR": "Impulse Response cab loader (512-point, standard)",
    "IR_(1024)": "High-resolution Impulse Response loader (1024-point)",
    "Jimmy_OD": "Classic JRC-style overdrive with warm, mid-focused tone",
    "K_Drive": "Klon-style transparent overdrive and clean boost",
    "Kaften_Gate": "Noise gate with fast attack and configurable threshold",
    "Kill_Seq": "Rhythmic mute/kill pattern sequencer for stutter effects",
    "M104_Analog_Delay": "BBD analog delay based on classic MXR Carbon Copy",
    "MX_Dist": "Classic hard-clipping distortion pedal emulation",
    "More_Wah": "Extended-range wah filter with enhanced sweep",
    "Multi_Chorus": "Multi-voice chorus for thick, lush stereo modulation",
    "Multi_Delay": "Multi-tap delay with up to 4 independent taps",
    "Noise_Filter": "High-pass/low-pass noise filter for frequency cleanup",
    "Oct_Fuzz": "Octave-up fuzz combining octave pitch shift with fuzz",
    "Octaves": "Pitch octave shifter (up and/or down)",
    "Octaves_Up": "Pitch shifter with octave-up only modes",
    "Orange_Phaser": "Phase shifter modeled after boutique orange-styled units",
    "Palace_OD": "High-end boutique overdrive with musical character",
    "Panner": "Stereo panning effect with LFO modulation",
    "Para_EQ": "4-band parametric EQ with adjustable frequencies and Q",
    "Party_Verb": "Pitch-shifting reverb with harmonized decay tails",
    "Pedal_Clone": "Single Neural DSP pedal clone (stomp-only)",
    "Pitch_Delay": "Delay with pitch-shifted feedback for harmonized echoes",
    "Pressor": "Simple two-knob compressor with gain and sensitivity",
    "Promise_EQ": "Dual-channel EQ (A/B switching) with 3-band control",
    "ReValver_Amp": "ReValver modeled amp with 47 amp types (Peavey/Budda)",
    "ReValver_Cab": "ReValver modeled cabinet with 67 cab types and mic selection",
    "Reso_Delay": "Key and scale-aware resonant delay with tuned feedback",
    "Reverse_Delay": "Reverse-playback delay with feedback and tone controls",
    "Ring_Mod": "Ring modulator for metallic/robotic tremolo effects",
    "Rotary": "Leslie rotary speaker simulation with speed control",
    "Round_Fuzz": "Smooth vintage fuzz with warm, round character",
    "S1_Drive": "Simple overdrive with drive, tone, and level controls",
    "Sher'ff": "Boutique drive with bass/mid/treble EQ shaping",
    "Shimmer": "Pitch-shifted shimmer reverb with octave intervals",
    "Shine_Wah": "Auto-wah filter with level and makeup gain control",
    "Side_Comp": "Full-featured sidechain-capable compressor with ratio and knee",
    "Slab_O_Meat": "High-gain distortion with thick, heavy character",
    "Slammer": "Compressor with variable attack and compression amount",
    "Smart_Harm": "Two-voice intelligent harmony with key/scale tracking",
    "Splicer": "Rhythmic pattern splicer for complex stutter effects",
    "Spring_Guru": "High-fidelity spring reverb with tank type selection",
    "Spring_Reverb": "Classic spring reverb with diffusion and tone control",
    "Square-Phase": "Square-wave LFO phaser for choppy, rhythmic phasing",
    "Stereo_Doubler": "Stereo doubling with pitch and timing variation",
    "Stone_Phaser": "Classic phaser modeled after vintage stone-era units",
    "SuperClone": "Dual Neural DSP amp/cab clone with A/B switching",
    "Sustain": "Infinite sustain effect with configurable attack and release",
    "Tape_Echo": "Vintage tape echo with wow, flutter, and head tilt",
    "Ten_Freq_EQ": "10-band graphic EQ at standard octave center frequencies",
    "Time_Warp": "Granular delay with time-stretch and feedback warp",
    "Treble_Booster": "Classic treble/presence boost pedal emulation",
    "Tremolo": "Amplitude tremolo with shape and rate control",
    "Tri_Fuzz": "Triangular-wave fuzz with sustain, tone, and volume",
    "Tron_Filter": "Mutron-style resonant filter with LFO and multiple modes",
    "Tron_Phaser": "Mutron-style phaser with rate and stereo control",
    "Tube_Tremolo": "Tube-style bias tremolo with saturation control",
    "Up_Tune": "Chromatic pitch shifter with up-only semitone range",
    "Vibe_Phaser": "Univibe-style phaser with chorus/vibrato mode selection",
    "Vibrato": "Classic pitch vibrato with rate and depth control",
    "Vocal_Distortion": "Vocal distortion with bandpass filtering for mic input",
    "Vocal_Doubler": "Multi-voice vocal doubler with pitch and timing variation",
    "Vocal_Harmony": "4-voice intelligent vocal harmony generator",
    "Vocal_Stutter": "Rhythmic vocal stutter with pattern steps and sweep",
    "Vocoder": "Vocoder with multiple carrier sources and band settings",
    "Volume": "Expression-controlled volume pedal block",
    "Wham": "Whammy-style dive/interval pitch shifter with pedal control",
    "White_Bass_Wah": "Bass-optimized wah filter with Q control",
    "White_Boost": "Transparent treble booster with bass and treble control",
}

# Key parameters per block (2-4 most important)
KEY_PARAMS = {
    "12_String": ["Detune", "Mix"],
    "8-Bit_Crush": ["BitDepth", "SampleRate", "Mix"],
    "AIR_Delay": ["Delay", "Feedback", "HighCut", "Mix"],
    "AIR_Filter": ["Freq", "Mode", "Reso", "Mix"],
    "AIR_Flanger": ["Rate", "Depth", "Feedback", "Mix"],
    "AIR_Reverb": ["Size", "Damp", "PreDelay", "Mix"],
    "AIR_Vibrato": ["Rate", "Depth", "Sync"],
    "Acoust_Sim": ["Type", "Body", "Tone", "Level"],
    "Acoustic_Pre": ["Bass", "Mid", "Treble", "Notch"],
    "Again_Delay": ["Delay", "Feedback", "Mix"],
    "Ambi_Verb": ["Size", "Mix", "Tails"],
    "Amp": ["Type", "Gain", "Master", "Presence"],
    "Amp_Clone": ["CloneName", "Gain", "Master", "Sag"],
    "Analog_Flanger": ["Rate", "Depth", "Feedback", "Mix"],
    "Anxiety_OD": ["Drive", "Tone", "Level"],
    "Anxiety_OD_V2": ["Drive", "Tone", "Level"],
    "Auto-Tune": ["Key", "Scale", "Speed", "Formant"],
    "Auto_Q_8_Band_EQ": ["Gain31", "Gain250", "Gain1k", "Gain8k"],
    "Auto_Swell": ["Attack", "Release", "Mix"],
    "B2_Drive": ["Drive", "Tone", "Level"],
    "BBD_Delay": ["Delay", "Feedback", "Mod", "Mix"],
    "B_Dist_7000": ["Drive", "Tone", "Level"],
    "Bass_EQ": ["Bass", "Mid", "Treble"],
    "Black_Death": ["Drive", "Tone", "Level"],
    "Black_Op": ["Drive", "Tone", "Level"],
    "Black_Wah": ["Level", "MakeUp"],
    "Bud_Wah": ["Level", "MakeUp"],
    "Budda_Comp": ["Compression", "Attack", "Gain"],
    "Budda_Karma_Chorus": ["Rate", "Depth", "Mix"],
    "Budda_OM_OD": ["Drive", "Tone", "Level"],
    "Budda_Samsara_Delay": ["Delay", "Feedback", "Mix"],
    "Budda_ZenMan": ["Drive", "Bass", "Treble"],
    "C-Verb": ["Time", "Mix", "Tails"],
    "C2_Bass_Chorus": ["Rate", "Depth", "Mix"],
    "C2_Chorus": ["Rate", "Depth", "Mix"],
    "Cab": ["Type", "Mic", "Proximity"],
    "Chord_Wham": ["Mode", "Mix"],
    "Chorus": ["Rate", "Depth", "Mix"],
    "D1_Dist": ["Drive", "Tone", "Level"],
    "D250_Drive": ["Drive", "Tone", "Level"],
    "DB-33": ["Rotor", "Speed", "Overdrive", "Mix"],
    "DC_Distort": ["Drive", "Mix"],
    "De-Esser": ["Freq", "Threshold", "Mix"],
    "Detune": ["Detune", "Mix"],
    "Digital_Flanger": ["Rate", "Depth", "Feedback", "Mix"],
    "Dim_Chorus": ["Rate", "Depth", "Mix"],
    "Drop_Tune": ["Mode", "Mix"],
    "DynIII_Comp": ["Compression", "Attack", "Gain"],
    "Dyn_Delay": ["Delay", "Feedback", "Mix"],
    "Electric": ["Type", "Gain", "Master", "Tone"],
    "Eleven_Reverb": ["Mode", "Time", "Mix"],
    "Env_Filter": ["Sensitivity", "Freq", "Mix"],
    "FX-Loop": ["Level", "Mix"],
    "Feedback": ["Gain", "Freq", "Mix"],
    "Flanger": ["Rate", "Depth", "Feedback", "Mix"],
    "G_EQ": ["FreqL", "GainL", "FreqH", "GainH"],
    "Gate": ["Threshold", "Release"],
    "Glorious_Drive": ["Drive", "Tone", "Level"],
    "Grain_Delay": ["Delay", "Pitch", "Feedback", "Mix"],
    "Graphic_EQ": ["Gain31", "Gain250", "Gain1k", "Gain8k"],
    "Gray_Comp": ["Compression", "Attack", "Gain"],
    "Green_JRC-OD": ["Drive", "Tone", "Level"],
    "Greener": ["Drive", "Tone", "Level"],
    "Greener_Lite": ["Drive", "Tone", "Level"],
    "Grinder_Bass_OD": ["Drive", "Tone", "Level"],
    "Harm": ["Key", "Scale", "Pitch", "Mix"],
    "Hold": ["Mix"],
    "Hybrid": ["Type", "Gain", "Master", "Presence"],
    "IR": ["FilePath", "Gain"],
    "IR_(1024)": ["FilePath", "Gain"],
    "Jimmy_OD": ["Drive", "Tone", "Level"],
    "K_Drive": ["Drive", "Tone", "Level"],
    "Kaften_Gate": ["Threshold", "Release"],
    "Kill_Seq": ["Pattern", "Rate", "Mix"],
    "M104_Analog_Delay": ["Delay", "Feedback", "Mix"],
    "MX_Dist": ["Drive", "Tone", "Level"],
    "More_Wah": ["Level", "MakeUp"],
    "Multi_Chorus": ["Rate", "Depth", "Mix"],
    "Multi_Delay": ["Delay1", "Fdbk1", "Mix"],
    "Noise_Filter": ["FreqHP", "FreqLP"],
    "Oct_Fuzz": ["Fuzz", "Octave", "Mix"],
    "Octaves": ["Mode", "Mix"],
    "Octaves_Up": ["Mode", "Mix"],
    "Orange_Phaser": ["Rate", "Depth", "Feedback", "Mix"],
    "Palace_OD": ["Drive", "Tone", "Level"],
    "Panner": ["Rate", "Depth", "Mix"],
    "Para_EQ": ["Freq1", "Gain1", "Freq4", "Gain4"],
    "Party_Verb": ["Mode", "Time", "Mix"],
    "Pedal_Clone": ["CloneName", "Gain", "Master"],
    "Pitch_Delay": ["Mode", "Delay", "Fdbk", "Mix"],
    "Pressor": ["Gain", "Sensitivity"],
    "Promise_EQ": ["Bass A", "Mid A", "Treble A", "Channel"],
    "ReValver_Amp": ["Type", "GainA", "Master", "Treble"],
    "ReValver_Cab": ["CabType", "MicType", "Proximity", "Gain"],
    "Reso_Delay": ["Scale", "Key", "Feedback", "Mix"],
    "Reverse_Delay": ["Delay", "Feedback", "Mix"],
    "Ring_Mod": ["Rate", "Tone", "Mix"],
    "Rotary": ["Cabinet", "Speed", "Mix"],
    "Round_Fuzz": ["Fuzz", "Volume"],
    "S1_Drive": ["Drive", "Tone", "Level"],
    "Sher'ff": ["Gain", "Bass", "Middle", "Treble"],
    "Shimmer": ["Interval", "ReverbTime", "Mix"],
    "Shine_Wah": ["Level", "MakeUp"],
    "Side_Comp": ["Threshold", "Ratio", "Attack", "Gain"],
    "Slab_O_Meat": ["Drive", "Tone", "Level"],
    "Slammer": ["Compression", "Attack", "Gain"],
    "Smart_Harm": ["Key", "Scale", "Pitch1", "Mix"],
    "Splicer": ["Category", "Pattern", "Speed", "Mix"],
    "Spring_Guru": ["Springs", "Decay", "Boing", "Mix"],
    "Spring_Reverb": ["Decay", "Tone", "Mix"],
    "Square-Phase": ["Speed", "Sync"],
    "Stereo_Doubler": ["Intensity", "Separation", "Width"],
    "Stone_Phaser": ["Rate", "Depth", "Feedback", "Mix"],
    "SuperClone": ["CloneName", "Gain", "Master", "Sag"],
    "Sustain": ["Attack", "Release", "Mix"],
    "Tape_Echo": ["Delay", "Feedback", "Wow", "Mix"],
    "Ten_Freq_EQ": ["Gain31", "Gain250", "Gain1k", "Gain8k"],
    "Time_Warp": ["Delay", "Warp", "Feedback", "Mix"],
    "Treble_Booster": ["Boost"],
    "Tremolo": ["Rate", "Depth", "Shape", "Sync"],
    "Tri_Fuzz": ["Sustain", "Tone", "Volume"],
    "Tron_Filter": ["Freq", "Mode", "Reso", "Mix"],
    "Tron_Phaser": ["Rate", "Depth", "Feedback", "Mix"],
    "Tube_Tremolo": ["Rate", "Depth", "Saturation", "Sync"],
    "Up_Tune": ["Mode", "Level", "Mix"],
    "Vibe_Phaser": ["Rate", "Depth", "Mode", "Volume"],
    "Vibrato": ["Rate", "Depth", "Sync"],
    "Vocal_Distortion": ["Drive", "InHP", "InLP", "Mix"],
    "Vocal_Doubler": ["VoiceNum", "PitchVar", "StereoSpread"],
    "Vocal_Harmony": ["Key", "Scale", "HarmGain", "LeadGain"],
    "Vocal_Stutter": ["Interval", "Steps", "Sweep", "Mix"],
    "Vocoder": ["Bands", "Carrier", "Shape", "Mix"],
    "Volume": ["Volume", "MinVolume", "Linear"],
    "Wham": ["Mode", "Pitch", "Offset"],
    "White_Bass_Wah": ["Level", "Q", "MakeUp"],
    "White_Boost": ["Gain", "Bass", "Treble", "Volume"],
}

def main():
    with open(SOURCE, "r") as f:
        data = json.load(f)

    print(f"Loaded {len(data)} blocks from {SOURCE}")

    os.makedirs(OUTPUT_DIR, exist_ok=True)

    # Write per-block files
    written = 0
    skipped = 0
    for block_name, schema in data.items():
        category = get_category(block_name)
        cat_dir = os.path.join(OUTPUT_DIR, category)
        os.makedirs(cat_dir, exist_ok=True)

        filename = block_name + ".json"
        filepath = os.path.join(cat_dir, filename)

        block_data = {block_name: schema}
        with open(filepath, "w") as f:
            json.dump(block_data, f, indent=2)

        written += 1

    print(f"Written {written} block files, skipped {skipped}")

    # Build index
    lines = []
    lines.append("# Headrush Block Schemas Index")
    lines.append("")
    lines.append("All 122 effect blocks available on the Headrush Core, organized by category.")
    lines.append("Each file contains the full parameter schema for that block.")
    lines.append("")

    # Group blocks by category
    categories = {}
    for block_name in data:
        cat = get_category(block_name)
        categories.setdefault(cat, []).append(block_name)

    cat_order = [
        "Dynamics", "Drive", "Amp", "Cab", "Clone",
        "EQ", "Modulation", "Delay", "Reverb", "Pitch",
        "Filter", "Utility", "Vocal"
    ]

    for cat in cat_order:
        blocks = sorted(categories.get(cat, []))
        if not blocks:
            continue
        lines.append(f"## {cat}")
        lines.append("")
        lines.append("| Block | Description | Key Parameters |")
        lines.append("|-------|-------------|----------------|")
        for block_name in blocks:
            cat_actual = get_category(block_name)
            rel_path = f"{cat_actual}/{block_name}.json"
            link = f"[{block_name}]({rel_path})"
            desc = DESCRIPTIONS.get(block_name, "")
            params = KEY_PARAMS.get(block_name, [])
            params_str = ", ".join(f"`{p}`" for p in params)
            lines.append(f"| {link} | {desc} | {params_str} |")
        lines.append("")

    # Any uncategorized
    all_cats = set(cat_order)
    for cat, blocks in sorted(categories.items()):
        if cat not in all_cats:
            lines.append(f"## {cat}")
            lines.append("")
            lines.append("| Block | Description | Key Parameters |")
            lines.append("|-------|-------------|----------------|")
            for block_name in sorted(blocks):
                cat_actual = get_category(block_name)
                rel_path = f"{cat_actual}/{block_name}.json"
                link = f"[{block_name}]({rel_path})"
                desc = DESCRIPTIONS.get(block_name, "")
                params = KEY_PARAMS.get(block_name, [])
                params_str = ", ".join(f"`{p}`" for p in params)
                lines.append(f"| {link} | {desc} | {params_str} |")
            lines.append("")

    index_path = os.path.join(OUTPUT_DIR, "index.md")
    with open(index_path, "w") as f:
        f.write("\n".join(lines) + "\n")

    print(f"Written index to {index_path}")

if __name__ == "__main__":
    main()
