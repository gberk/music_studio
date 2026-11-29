# Headrush Block Schema Index

All 139 blocks organized by category. Each entry links to the per-block JSON schema file.
Parameter ranges and defaults reflect normalized `[0, 1]` values in the API; display formats indicate physical units.

---

## Amp

| Block | File | Description | Key Parameters |
|-------|------|-------------|----------------|
| Amp | [Amp.json](Amp/Amp.json) | Main guitar amp block with 53 amp models, dual-channel and tremolo/chorus | Type (53 models), Gain, Master, Channel A/B |
| ReValver Amp | [ReValver_Amp.json](Amp/ReValver_Amp.json) | Peavey/Budda ReValver amp models (47 types) with dual-channel and built-in tremolo | Type (47 models), GainA/B/C, Master, Damping |

---

## Cab

| Block | File | Description | Key Parameters |
|-------|------|-------------|----------------|
| Cab | [Cab.json](Cab/Cab.json) | Guitar cabinet simulation with 15 cabinet types and 8 mic positions, dual support | CabType, MicType, Gain, Doubling |
| ReValver Cab | [ReValver_Cab.json](Cab/ReValver_Cab.json) | Peavey/Budda ReValver cabinet sim with 67 cab types and 31 mic options | CabType (67), MicType (31), Ambience, Size |
| IR | [IR.json](Cab/IR.json) | Impulse response cab loader for custom IR files | IRFile, Gain, Mix |
| IR (1024) | [IR_(1024).json](Cab/IR_(1024).json) | High-resolution 1024-point IR cab loader | IRFile, Gain, Mix |

---

## Clone

| Block | File | Description | Key Parameters |
|-------|------|-------------|----------------|
| Neural Amp Modeler | [Neural_Amp_Modeler.json](Clone/Neural_Amp_Modeler.json) | Neural Amp Modeler (.nam) capture loader. Files live under `Neural Amp Modeler/Tone 3000` or `/User`. Amp-only captures need an IR after them; amp-cab captures already include the cab | LoadedClone, Input, Output, Gate, Threshold, EQ, Bass/Middle/Treble, OutputMode, LightMode |
| Amp Clone | [Amp_Clone.json](Clone/Amp_Clone.json) | Loads captured amp clone files (.ac) for reuse | CloneName, LoadedClone, FileMissing, Gain |
| Pedal Clone | [Pedal_Clone.json](Clone/Pedal_Clone.json) | Loads captured pedal clone files (.pc) | CloneName, CloneType, Gain (±15 dB), FileMissing |
| SuperClone | [SuperClone.json](Clone/SuperClone.json) | Loads SuperClone files (.sc) combining amp + cab captures | CloneName, CloneType, Gain (0–100%), FileMissing |

---

## Drive

| Block | File | Description | Key Parameters |
|-------|------|-------------|----------------|
| 8-Bit Crush | [8-Bit_Crush.json](Drive/8-Bit_Crush.json) | Bit crusher / lo-fi distortion effect | Bits, Rate, Mix |
| Anxiety OD | [Anxiety_OD.json](Drive/Anxiety_OD.json) | High-gain overdrive modeled on Friedman BE-OD | Drive, Tone, Level |
| Anxiety OD V2 | [Anxiety_OD_V2.json](Drive/Anxiety_OD_V2.json) | Updated version of the Anxiety OD | Drive, Tone, Level |
| B2 Drive | [B2_Drive.json](Drive/B2_Drive.json) | British-style overdrive/distortion | Drive, Tone, Level |
| B Dist 7000 | [B_Dist_7000.json](Drive/B_Dist_7000.json) | High-gain distortion | Drive, Level, Tone |
| Black Death | [Black_Death.json](Drive/Black_Death.json) | Metal-style high-gain distortion | Gain, Level, Tone |
| Black Op | [Black_Op.json](Drive/Black_Op.json) | Smooth overdrive with op-amp character | Drive, Level, Tone |
| Budda OM OD | [Budda_OM_OD.json](Drive/Budda_OM_OD.json) | Budda Om overdrive pedal model | Drive, Tone, Volume |
| Budda ZenMan | [Budda_ZenMan.json](Drive/Budda_ZenMan.json) | Budda Zenman overdrive/distortion | Drive, Tone, Volume |
| D1 Dist | [D1_Dist.json](Drive/D1_Dist.json) | Classic distortion pedal | Distortion, Level, Tone |
| D250 Drive | [D250_Drive.json](Drive/D250_Drive.json) | Marshall Drivemaster-style overdrive | Drive, Level, Tone |
| DC Distort | [DC_Distort.json](Drive/DC_Distort.json) | DC-coupled distortion with hard clipping | Gain, Level, Tone |
| Glorious Drive | [Glorious_Drive.json](Drive/Glorious_Drive.json) | Transparent overdrive | Drive, Level, Tone |
| Greener | [Greener.json](Drive/Greener.json) | Ibanez Tube Screamer-style overdrive | Drive, Tone, Level |
| Greener Lite | [Greener_Lite.json](Drive/Greener_Lite.json) | Lighter version of the Greener OD | Drive, Tone, Level |
| Green JRC-OD | [Green_JRC-OD.json](Drive/Green_JRC-OD.json) | JRC4558-based Tube Screamer-style OD | Drive, Tone, Level |
| Grinder Bass OD | [Grinder_Bass_OD.json](Drive/Grinder_Bass_OD.json) | Bass-optimized overdrive with blend control | Drive, Blend, Level |
| Jimmy OD | [Jimmy_OD.json](Drive/Jimmy_OD.json) | Transparent overdrive with EQ controls | Drive, Bass, Treble, Level |
| K Drive | [K_Drive.json](Drive/K_Drive.json) | Klon Centaur-style overdrive | Gain, Treble, Output |
| MX Dist | [MX_Dist.json](Drive/MX_Dist.json) | MXR Distortion+-style distortion | Distortion, Output |
| Oct Fuzz | [Oct_Fuzz.json](Drive/Oct_Fuzz.json) | Octave fuzz with sub-octave character | Fuzz, Volume, Oct |
| Palace OD | [Palace_OD.json](Drive/Palace_OD.json) | Palace-style overdrive | Drive, Level, Tone |
| Round Fuzz | [Round_Fuzz.json](Drive/Round_Fuzz.json) | Smooth, round-character fuzz | Fuzz, Volume |
| S1 Drive | [S1_Drive.json](Drive/S1_Drive.json) | Solid-state drive/distortion | Drive, Level, Tone |
| Sher'ff | [Sher'ff.json](Drive/Sher'ff.json) | Three-band EQ overdrive with Gain and Level | Gain, Bass, Middle, Treble |
| Slab O Meat | [Slab_O_Meat.json](Drive/Slab_O_Meat.json) | Heavy, slab-style distortion | Drive, Level, Tone |
| Tri Fuzz | [Tri_Fuzz.json](Drive/Tri_Fuzz.json) | Triangle-wave fuzz | Sustain, Tone, Volume |
| White Boost | [White_Boost.json](Drive/White_Boost.json) | Clean treble booster/preamp | Gain, Bass, Treble, Volume |

---

## Dynamics

| Block | File | Description | Key Parameters |
|-------|------|-------------|----------------|
| Budda Comp | [Budda_Comp.json](Dynamics/Budda_Comp.json) | Budda optical compressor model | Sustain, Level, Attack |
| DynIII Comp | [DynIII_Comp.json](Dynamics/DynIII_Comp.json) | Dynacomp/Ross-style compressor | Sensitivity, Level |
| Gate | [Gate.json](Dynamics/Gate.json) | Noise gate with threshold and decay | Threshold, Decay, Attack |
| Gray Comp | [Gray_Comp.json](Dynamics/Gray_Comp.json) | MXR Dyna Comp-style optical compressor | Sensitivity, Output |
| Kaften Gate | [Kaften_Gate.json](Dynamics/Kaften_Gate.json) | ISP Decimator-style noise gate | Threshold, Attack, Release |
| Pressor | [Pressor.json](Dynamics/Pressor.json) | Simple compressor with Gain and Sensitivity | Gain, Sensitivity |
| Side Comp | [Side_Comp.json](Dynamics/Side_Comp.json) | Full-featured sidechain compressor | Threshold, Ratio, Attack, Release |
| Slammer | [Slammer.json](Dynamics/Slammer.json) | Hard-limiting compressor | Compression, Attack, Gain |

---

## EQ

| Block | File | Description | Key Parameters |
|-------|------|-------------|----------------|
| Graphic Bass EQ | [Graphic_Bass_EQ.json](EQ/Graphic_Bass_EQ.json) | Graphic EQ voiced for bass (firmware 5.x) | Band gains, Level |
| Auto Q 8 Band EQ | [Auto_Q_8_Band_EQ.json](EQ/Auto_Q_8_Band_EQ.json) | 8-band auto-EQ with envelope following | Bands, Sensitivity, Attack |
| Bass EQ | [Bass_EQ.json](EQ/Bass_EQ.json) | Bass-optimized EQ with low/mid/high controls | Low, Mid, High, Freq |
| G EQ | [G_EQ.json](EQ/G_EQ.json) | Parametric EQ with multiple bands | Freq, Gain, Q |
| Graphic EQ | [Graphic_EQ.json](EQ/Graphic_EQ.json) | Multi-band graphic EQ | Band gains |
| Para EQ | [Para_EQ.json](EQ/Para_EQ.json) | Parametric EQ with sweepable frequencies | Freq, Gain, Q |
| Promise EQ | [Promise_EQ.json](EQ/Promise_EQ.json) | Dual-channel A/B EQ with channel toggle | Channel, BassA/B, MidA/B, MasterA/B |
| Ten Freq EQ | [Ten_Freq_EQ.json](EQ/Ten_Freq_EQ.json) | 10-band graphic EQ at standard center frequencies | Gain31–Gain16k, Gain |

---

## Filter

| Block | File | Description | Key Parameters |
|-------|------|-------------|----------------|
| AIR Filter | [AIR_Filter.json](Filter/AIR_Filter.json) | AIR-modeled filter with resonance | Freq, Reso, Mode |
| Black Wah | [Black_Wah.json](Filter/Black_Wah.json) | Dunlop Crybaby GCB-95-style wah | Sweep, Mode |
| Bud Wah | [Bud_Wah.json](Filter/Bud_Wah.json) | Budda-style wah pedal | Sweep |
| De-Esser | [De-Esser.json](Filter/De-Esser.json) | High-frequency sibilance reduction | Frequency, Threshold, Ratio |
| Env Filter | [Env_Filter.json](Filter/Env_Filter.json) | Envelope-controlled filter (auto-wah) | Sensitivity, Freq, Reso |
| More Wah | [More_Wah.json](Filter/More_Wah.json) | Morley Power Wah-style optical wah | Sweep |
| Noise Filter | [Noise_Filter.json](Filter/Noise_Filter.json) | Noise reduction filter | Threshold, Frequency |
| Shine Wah | [Shine_Wah.json](Filter/Shine_Wah.json) | Auto-wah with level and makeup gain | Level, MakeUp |
| Tron Filter | [Tron_Filter.json](Filter/Tron_Filter.json) | Musitronics Mu-Tron-style envelope filter | Freq, Gain, Mode, Reso |
| White Bass Wah | [White_Bass_Wah.json](Filter/White_Bass_Wah.json) | Bass-optimized auto-wah | Level, MakeUp, Q |

---

## Modulation

| Block | File | Description | Key Parameters |
|-------|------|-------------|----------------|
| AIR Flanger | [AIR_Flanger.json](Modulation/AIR_Flanger.json) | AIR-algorithm flanger | Rate, Depth, Feedback, Mix |
| AIR Vibrato | [AIR_Vibrato.json](Modulation/AIR_Vibrato.json) | AIR-algorithm pitch vibrato | Rate, Depth |
| Analog Flanger | [Analog_Flanger.json](Modulation/Analog_Flanger.json) | Analog-circuit-modeled flanger | Rate, Depth, Feedback, Mix |
| Auto Swell | [Auto_Swell.json](Modulation/Auto_Swell.json) | Automatic volume swell triggered by playing | Attack, Release |
| Budda Karma Chorus | [Budda_Karma_Chorus.json](Modulation/Budda_Karma_Chorus.json) | Budda Karma chorus pedal model | Rate, Depth, Mix |
| C2 Bass Chorus | [C2_Bass_Chorus.json](Modulation/C2_Bass_Chorus.json) | Bass-optimized chorus with blend | Rate, Depth, Mix, Blend |
| C2 Chorus | [C2_Chorus.json](Modulation/C2_Chorus.json) | TC Electronic C2-style chorus | Rate, Depth, Mix |
| Chorus | [Chorus.json](Modulation/Chorus.json) | Classic analog-style chorus | Rate, Depth, Mix, Sync |
| DB-33 | [DB-33.json](Modulation/DB-33.json) | Hammond B-3 organ-style rotating speaker simulation | Speed, Drive, Horn, Rotor |
| Detune | [Detune.json](Modulation/Detune.json) | Pitch detune/doubling effect | Detune (Cents), Mix |
| Digital Flanger | [Digital_Flanger.json](Modulation/Digital_Flanger.json) | Digital-precision flanger | Rate, Depth, Feedback, Mix |
| Dim Chorus | [Dim_Chorus.json](Modulation/Dim_Chorus.json) | Dimensional chorus (Roland DC-30-style) | Rate, Depth, Mode |
| Flanger | [Flanger.json](Modulation/Flanger.json) | Standard flanger | Rate, Depth, Feedback, Mix |
| Multi Chorus | [Multi_Chorus.json](Modulation/Multi_Chorus.json) | Multi-voice chorus for thick modulation | Rate, Depth, Voices, Mix |
| Orange Phaser | [Orange_Phaser.json](Modulation/Orange_Phaser.json) | Orange-style phaser | Rate, Depth, Feedback |
| Panner | [Panner.json](Modulation/Panner.json) | Auto-panner with LFO rate control | Rate, Width, Shape |
| Rotary | [Rotary.json](Modulation/Rotary.json) | Rotating speaker with 8 cabinet types | Cabinet, Speed, Move, StopMode |
| Square-Phase | [Square-Phase.json](Modulation/Square-Phase.json) | Square-wave LFO phaser | Speed (0.2–10 Hz), Sync |
| Stone Phaser | [Stone_Phaser.json](Modulation/Stone_Phaser.json) | MXR Phase 90-style phaser | Rate, Depth, Feedback, Stereo |
| Tremolo | [Tremolo.json](Modulation/Tremolo.json) | Standard tremolo with LFO shape control | Rate, Depth, Shape, Offset |
| Tron Phaser | [Tron_Phaser.json](Modulation/Tron_Phaser.json) | Mu-Tron-inspired phaser | Rate, Depth, Feedback, Stereo |
| Tube Tremolo | [Tube_Tremolo.json](Modulation/Tube_Tremolo.json) | Tube amp-style tremolo with saturation | Rate, Depth, Saturation, Sync |
| Vibe Phaser | [Vibe_Phaser.json](Modulation/Vibe_Phaser.json) | Uni-Vibe-style phaser/vibrato | Rate, Depth, Mode (Chorus/Vibrato), Volume |
| Vibrato | [Vibrato.json](Modulation/Vibrato.json) | Pure pitch vibrato with width control | Rate (3.2–12 Hz), Depth, Width, Sync |

---

## Delay

| Block | File | Description | Key Parameters |
|-------|------|-------------|----------------|
| Again Delay | [Again_Delay.json](Delay/Again_Delay.json) | Digital delay with modulation | Delay (5–5000 ms), Feedback, Mix, Mod |
| AIR Delay | [AIR_Delay.json](Delay/AIR_Delay.json) | AIR-algorithm delay | Delay, Feedback, Mix, Sync |
| BBD Delay | [BBD_Delay.json](Delay/BBD_Delay.json) | Bucket-brigade device analog delay | Delay, Feedback, Mix |
| Budda Samsara Delay | [Budda_Samsara_Delay.json](Delay/Budda_Samsara_Delay.json) | Budda Samsara delay pedal model | Delay, Feedback, Mix |
| Dyn Delay | [Dyn_Delay.json](Delay/Dyn_Delay.json) | Dynamic delay with envelope-controlled mix | Delay, Feedback, Threshold, Mix |
| Feedback | [Feedback.json](Delay/Feedback.json) | Extreme infinite-feedback delay/looper | Delay, Feedback, Mix |
| Grain Delay | [Grain_Delay.json](Delay/Grain_Delay.json) | Granular delay with pitch and randomization | Delay, Pitch, GrainSize, Mix |
| M104 Analog Delay | [M104_Analog_Delay.json](Delay/M104_Analog_Delay.json) | MXR Carbon Copy-style analog delay | Delay, Feedback, Mix |
| Multi Delay | [Multi_Delay.json](Delay/Multi_Delay.json) | Multi-tap delay with configurable taps | Delay, Feedback, Mix, Taps |
| Pitch Delay | [Pitch_Delay.json](Delay/Pitch_Delay.json) | Delay with pitch shifting on repeats | Delay (1–2000 ms), Mode (±13 semitones), Fdbk, Mix |
| Reso Delay | [Reso_Delay.json](Delay/Reso_Delay.json) | Resonator delay tuned to musical scale/key | Key, Scale, Range, Threshold |
| Reverse Delay | [Reverse_Delay.json](Delay/Reverse_Delay.json) | Reversed playback delay | Delay (5–5000 ms), Feedback, Mix, Tails |
| Tape Echo | [Tape_Echo.json](Delay/Tape_Echo.json) | Tape echo simulation with wow/flutter and hiss | Delay, Feedback, Wow, Hiss |
| Time Warp | [Time_Warp.json](Delay/Time_Warp.json) | Warped/stuttered delay effect | Delay (200–2400 ms), Feedback, Warp, Mix |

---

## Reverb

| Block | File | Description | Key Parameters |
|-------|------|-------------|----------------|
| Flora Verb | [Flora_Verb.json](Reverb/Flora_Verb.json) | Reverb added in firmware 5.x | Mix, Decay, Tone |
| AIR Reverb | [AIR_Reverb.json](Reverb/AIR_Reverb.json) | AIR-algorithm reverb | DecayTime, Mix, PreDelay |
| Ambi Verb | [Ambi_Verb.json](Reverb/Ambi_Verb.json) | Ambient/spatial reverb | DecayTime, Mix, Size |
| C-Verb | [C-Verb.json](Reverb/C-Verb.json) | Concert hall reverb | DecayTime, Mix, Tails |
| Eleven Reverb | [Eleven_Reverb.json](Reverb/Eleven_Reverb.json) | Eleven Rack-style reverb | DecayTime, Mix, Mode |
| Party Verb | [Party_Verb.json](Reverb/Party_Verb.json) | Pitch-shifted reverb with 21 modes including harmony intervals | Mode (21 options), Time, Mix, Damp |
| Shimmer | [Shimmer.json](Reverb/Shimmer.json) | Shimmer reverb with pitch-shifted feedback | Interval (±1/2 Oct), ReverbTime, Mix, Width |
| Spring Guru | [Spring_Guru.json](Reverb/Spring_Guru.json) | Vintage spring reverb with 6 spring types | Springs, Decay, Boing, Twang |
| Spring Reverb | [Spring_Reverb.json](Reverb/Spring_Reverb.json) | Classic spring reverb simulation | Decay (1–5.4 s), Tone, Mix, Width |

---

## Pitch

| Block | File | Description | Key Parameters |
|-------|------|-------------|----------------|
| 12 String | [12_String.json](Pitch/12_String.json) | 12-string guitar doubling simulation | Detune, Mix |
| Chord Wham | [Chord_Wham.json](Pitch/Chord_Wham.json) | Chord-aware pitch shifter (whammy-style) | Mode, Pitch |
| Drop Tune | [Drop_Tune.json](Pitch/Drop_Tune.json) | Drop tuning effect (down to -6 semitones) | Drop, Mix |
| Harm | [Harm.json](Pitch/Harm.json) | Intelligent diatonic harmonizer | Key, Scale, Interval, Mix |
| Octaves | [Octaves.json](Pitch/Octaves.json) | Octave generator (up and/or down) | OctUp, OctDown, Mix |
| Octaves Up | [Octaves_Up.json](Pitch/Octaves_Up.json) | Upper-octave generator | Mix, Tone |
| Smart Harm | [Smart_Harm.json](Pitch/Smart_Harm.json) | 2-voice smart harmonizer with key/scale tracking | Key, Scale, Pitch1, Pitch2 |
| Up Tune | [Up_Tune.json](Pitch/Up_Tune.json) | Pitch shift up 1–12 semitones with 12 mode options | Mode (Up 1–12), Level, Mix |
| Wham | [Wham.json](Pitch/Wham.json) | Digitech Whammy-style pitch shift pedal | Mode (10 options), Pitch, Offset |

---

## Vocal

| Block | File | Description | Key Parameters |
|-------|------|-------------|----------------|
| Auto-Tune | [Auto-Tune.json](Vocal/Auto-Tune.json) | Chromatic pitch correction for vocals | Key, Scale, Speed, Mix |
| De-Esser | [De-Esser.json](Filter/De-Esser.json) | High-frequency sibilance reduction (in Filter/) | Frequency, Threshold, Ratio |
| Vocal Distortion | [Vocal_Distortion.json](Vocal/Vocal_Distortion.json) | Vocal distortion with input/output filtering | Drive, InHP/LP, OutHP/LP, Mix |
| Vocal Doubler | [Vocal_Doubler.json](Vocal/Vocal_Doubler.json) | Vocal doubling with up to 32 voices | VoiceNum, PitchVar, TimingVar, StereoSpread |
| Vocal Harmony | [Vocal_Harmony.json](Vocal/Vocal_Harmony.json) | 4-voice intelligent vocal harmonizer | Key, Scale, Pitch1–4, On1–4 |
| Vocal Stutter | [Vocal_Stutter.json](Vocal/Vocal_Stutter.json) | Rhythmic stutter/freeze effect for vocals | Interval, Steps, Sweep, Decay |
| Vocoder | [Vocoder.json](Vocal/Vocoder.json) | Classic vocoder with 8–64 bands and multiple carrier waveforms | Bands, Carrier, Shape, Smooth |

---

## Utility

> Note: Acoustic_Pre, Acoust_Sim, Electric, and Hybrid were placed in `Amp/` by a prior run and are listed there by file location. They are logically Utility blocks per the category definition.

| Block | File | Description | Key Parameters |
|-------|------|-------------|----------------|
| Acoustic Pre | [Acoustic_Pre.json](Amp/Acoustic_Pre.json) | Acoustic guitar preamp/EQ | Bass, Mid, Treble, Presence |
| Acoust Sim | [Acoust_Sim.json](Amp/Acoust_Sim.json) | Electric-to-acoustic guitar simulation | Body, Tone, Mix |
| Auto Swell | [Auto_Swell.json](Modulation/Auto_Swell.json) | Auto volume swell (in Modulation/) | Attack, Release |
| DB-33 | [DB-33.json](Modulation/DB-33.json) | Hammond B-3 organ/rotary simulation (in Modulation/) | Speed, Drive, Horn, Rotor |
| Electric | [Electric.json](Amp/Electric.json) | Electric guitar preamp/direct input | Gain, Tone, Level |
| Feedback | [Feedback.json](Delay/Feedback.json) | Infinite feedback / sustain device (in Delay/) | Delay, Feedback, Mix |
| FX-Loop | [FX-Loop.json](Utility/FX-Loop.json) | External effects loop send/return block | Send, Return, Mix |
| Hold | [Hold.json](Utility/Hold.json) | Audio hold/freeze effect | Mix, Decay |
| Hybrid | [Hybrid.json](Amp/Hybrid.json) | Hybrid amp preamp (tube + solid-state) | Gain, Tone, Level |
| Kill Seq | [Kill_Seq.json](Utility/Kill_Seq.json) | Sequenced kill/mute effect | Rate, Steps, Pattern |
| Panner | [Panner.json](Modulation/Panner.json) | Auto-panner (in Modulation/) | Rate, Width, Shape |
| Ring Mod | [Ring_Mod.json](Utility/Ring_Mod.json) | Ring modulator | Rate (200–2000 Hz), Mix, Tone |
| Splicer | [Splicer.json](Utility/Splicer.json) | Sample splicer/glitch effect with pattern control | Category, Pattern, Channels, Speed |
| Stereo Doubler | [Stereo_Doubler.json](Utility/Stereo_Doubler.json) | Stereo width enhancer via micro-delay | Separation (0.01–200 ms), Intensity, Width |
| Sustain | [Sustain.json](Utility/Sustain.json) | Infinite sustain effect | Attack, Release, Filter, Mix |
| Treble Booster | [Treble_Booster.json](Utility/Treble_Booster.json) | Simple treble boost pedal | Boost (0–100%) |
| Volume | [Volume.json](Utility/Volume.json) | Volume pedal with minimum volume control | Volume, MinVolume, Linear |
