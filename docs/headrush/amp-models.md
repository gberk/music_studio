# Headrush Amp & Cab Model Reference

Source: Roby Rocks "Headrush Models List" FW 4.0.0 (19.11.2024), cross-referenced against `Amp.json` and `Cab.json`.

Use `Type` / `CabType` as the raw integer value in the flat rig format (not normalized).

---

## Amp Models (53)

`Type` range: 0–52 (integer stored directly — `"Type": 7`, not normalized).

| Index | Option String | Type | Based On | Character |
|-------|--------------|------|----------|-----------|
| 0  | 59 Deluxe Gain Mod   | Combo | Fender Tweed Deluxe (Gain Mod)                | Warm, compressed, breaks up early; smooth blues crunch |
| 1  | 59 Tweed Deluxe      | Combo | Fender Tweed Deluxe                           | Natural tweed breakup, midrange bloom, chewy feel |
| 2  | 59 Tweed Prince      | Combo | Fender '59 Princeton                          | Small and punchy, mid-forward, breaks up early |
| 3  | 59 Tweed Bass        | Combo | Fender '59 Bassman                            | Clean headroom, punchy, early rock and blues |
| 4  | 64 Black Lux Vib     | Combo | Fender Deluxe Reverb (Vibrato ch)             | Glassy clean to light crunch, quintessential single-coil Fender |
| 5  | 64 Black Lux Norm    | Combo | Fender Deluxe Reverb (Normal ch)              | Drier and slightly darker than Vibrato channel |
| 6  | 64 Black Vib         | Combo | Fender Vibroverb                              | Deluxe Reverb character with built-in vibrato circuit |
| 7  | 65 Black SR          | Combo | Fender Super Reverb "Blackface"               | Mid-forward clean headroom, 4x10 bark, country and blues |
| 8  | 65 Black Mini        | Combo | Fender Champ 6w                               | Simple, warm low-watt tone; sings when pushed |
| 9  | 65 Black Prince      | Combo | Fender Princeton                              | Clean to mild crunch, sweet and articulate |
| 10 | 65 Black Prince Rev  | Combo | Fender Princeton Reverb                       | Princeton with built-in reverb circuit |
| 11 | 65 J45               | Stack | Marshall JTM45                                | Warm British crunch, early Marshall character |
| 12 | 66 AC Hi Boost       | Combo | Vox AC30 Top Boost                            | Chimey, glassy, jangly, harmonically complex top-end |
| 13 | 66 AC Hi Boost Mod   | Combo | Vox AC30 Top Boost (Mod)                      | AC30 with more available gain |
| 14 | 66 Flip Bass         | Stack | Ampeg Portaflex B15-N                         | Warm, tubey bass amp, classic Motown/soul |
| 15 | 67 Black Duo         | Combo | Fender Twin Reverb "Blackface"                | Very clean, bright, high headroom; studio reference |
| 16 | 67 Black Shimmer     | Stack | Fender Dual Showman                           | Massive clean headroom, very bright, loud |
| 17 | 67 Plexiglas Vari    | Stack | Marshall Super Lead Plexi (Variac Mod)        | Saggy, compressed Plexi crunch, classic British |
| 18 | 68 Plexi EL84 Mod    | Stack | Marshall Super Lead Plexi (EL34 tubes mod)    | Tighter and brighter than stock Plexi |
| 19 | 68 Plexiglas 50W     | Stack | Marshall Super Lead Plexi 50W                 | Classic British crunch, harmonically rich, responsive |
| 20 | 69 Plexiglas 100W    | Stack | Marshall Super Lead Plexi 100W                | More headroom than 50W, same British character |
| 21 | 69 Blue Line Bass    | Stack | Ampeg SVT 300w                                | Massive, punchy bass amp; clean to grind |
| 22 | 69 Blue Line Scoop   | Stack | Ampeg SVT 300w (Scooped)                      | SVT with scooped mid EQ |
| 23 | 82 Lead 800 100W     | Stack | Marshall JCM800 (Normal) 100W                 | High-gain British, aggressive mids, tight low-end |
| 24 | 82 Lead 800 50W      | Stack | Marshall JCM800 50W                           | Same character as 100W, slightly more responsive |
| 25 | 82 Lead 800 Bass Mod | Stack | Marshall JCM800 (Bass Mod)                    | Low-mid emphasis variant |
| 26 | 82 Lead 800 Bright   | Stack | Marshall JCM800 (Bright)                      | Extra presence and top-end |
| 27 | 82 Lead 800 TS Mod   | Stack | Marshall JCM800 (TS Mod)                      | Tube Screamer-style front-end character |
| 28 | 83 400R              | Stack | Gallien-Krueger 800RB                         | Clean solid-state bass amp, punchy and articulate |
| 29 | 84 J-120H            | Stack | Roland Jazz Chorus 120 (Head)                 | Ultra-clean solid-state, signature stereo chorus |
| 30 | 85 M-2 Lead          | Stack | Mesa/Boogie Mark IIc+ (Drive)                 | Musical high-gain lead, warm and singing |
| 31 | 85 M-2 Lead Cap Mod  | Stack | Mesa/Boogie Mark IIc+ (Coupling Cap Mod)      | Tighter and more aggressive than stock Mark IIc+ |
| 32 | 89 SL-100 Drive      | Stack | Soldano SLO-100 (Drive)                       | Smooth, refined high-gain lead; creamy sustain |
| 33 | 89 SL-100 Crunch     | Stack | Soldano SLO-100 (Crunch)                      | Tight rhythm crunch, responds to pick attack |
| 34 | 89 SL-100 Clean      | Stack | Soldano SLO-100 (Clean)                       | Sparkling, glassy clean channel |
| 35 | 89 SL-100 Ext Range  | Stack | Soldano SLO-100 (Extreme)                     | Extended gain range, saturated |
| 36 | 92 Treadplate Modern | Stack | Mesa Boogie Dual Rectifier (Modern)           | Tight, scooped modern metal; scooped mid voicing |
| 37 | 92 Treadplate Raw    | Stack | Mesa Boogie Dual Rectifier (Raw)              | Less compressed than Modern, more dynamic |
| 38 | 92 Treadplate Vintage| Stack | Mesa Boogie Dual Rectifier (Vintage)          | Warmer, more amp-like feel; less scooped |
| 39 | 93 MS-30             | Combo | Matchless DC30                                | Chimey, complex, clean to crunch; British boutique |
| 40 | 97 RB-01B Red        | Stack | Bogner Ecstasy 101B (Red Channel)             | High-gain lead, rich harmonics, lush saturation |
| 41 | 97 RB-01B Blue       | Stack | Bogner Ecstasy 101B (Blue Channel)            | Tight crunch, versatile rhythm |
| 42 | 97 RB-01B Green      | Stack | Bogner Ecstasy 101B (Green Channel)           | Clean with shimmer and sparkle |
| 43 | 99 PV51 II Clean     | Stack | Peavey 5150 II (Clean)                        | Punchy American clean, wide and open |
| 44 | 99 PV51 II Crunch    | Stack | Peavey 5150 II (Crunch)                       | Tight crunch, classic Van Halen-era |
| 45 | 99 PV51 II Lead      | Stack | Peavey 5150 II (Lead)                         | High-gain, saturated, aggressive |
| 46 | 05 Tangerine 30 Ch1  | Stack | Orange AD30HTC (Clean)                        | Warm, chimey British clean; thick mids |
| 47 | 05 Tangerine 30 Ch2  | Stack | Orange AD30HTC (Drive)                        | Warm, thick British overdrive; woolly texture |
| 48 | 11 EPB II Clean      | Stack | ENGL Powerball II (Channel 1)                 | Tight, articulate clean; studio-ready |
| 49 | 11 EPB II Crunch     | Stack | ENGL Powerball II (Channel 2)                 | Punchy, thick crunch |
| 50 | 11 EPB II Lo-Lead    | Stack | ENGL Powerball II (Channel 3)                 | Medium-gain lead, controlled and smooth |
| 51 | 11 EPB II Hi-Lead    | Stack | ENGL Powerball II (Channel 4)                 | High-gain lead, extended sustain |
| 52 | 17 Trace Elliot Elf  | Stack | Trace Elliot Elf                              | Ultra-compact bass amp; clean and warm (bass) |

---

## Cab Models (15)

`CabType` range: 0–14 (integer stored directly — `"CabType": 1`).

| Index | Option String         | Size    | Based On                                        | Character |
|-------|-----------------------|---------|-------------------------------------------------|-----------|
| 0  | 1x8 Custom            | 1x8"    | Fender Champ                                    | Tiny, mid-forward, no bass extension |
| 1  | 1x12 Black Panel Lux  | 1x12"   | Fender Deluxe Reverb "Blackface" (Jensen P12N)  | Warm, balanced, classic Fender sweetness |
| 2  | 1x12 Tweed Lux        | 1x12"   | Fender Tweed Deluxe (Jensen P12Q)               | Slightly brighter and crisper than Black Panel Lux |
| 3  | 1x15 Open Back        | 1x15"   | Ampeg Reverberocket (Jensen C15N)               | Warm and full bass extension, open back bloom |
| 4  | 2x12 AC Blue          | 2x12"   | Vox AC30 (Celestion Alnico Blue)                | Bright, airy, chimey; classic Vox jangle |
| 5  | 2x12 Black Panel Duo  | 2x12"   | Fender Twin Reverb "Blackface" (Jensen C12N)    | Smooth, clean, wide stereo image |
| 6  | 2x12 B30              | 2x12"   | Bogner (Celestion V30)                          | Focused, punchy, mid-scooped; V30 character |
| 7  | 2x12 Silver Cone      | 2x12"   | Roland JC-120                                   | Ultra-flat, solid-state reference; very clean |
| 8  | 4x10 Tweed Bass       | 4x10"   | Fender '59 Bassman (Jensen P10Q)                | Punchy, slightly nasal; classic blues 4x10 |
| 9  | 4x10 Black SR         | 4x10"   | Fender Super Reverb "Blackface" (CTS Alnico)    | Brighter and more scooped than Tweed Bass |
| 10 | 4x12 Classic 30W      | 4x12"   | Marshall 1960AV (Celestion V30)                 | Angled cab, mid-forward punch; go-to rock 4x12 |
| 11 | 4x12 65W              | 4x12"   | Marshall (Celestion G12-65)                     | Vintage British 4x12; less mid-peak than V30 |
| 12 | 4x12 Green 25W        | 4x12"   | Marshall 1960A (Celestion G12-H "Greenback")    | Warm, slightly spongy; classic '60s-'70s British |
| 13 | 4x12 Green 20W        | 4x12"   | Marshall (Celestion G12-M)                      | Darker and woodier than Greenback; smooth top-end |
| 14 | 8x10 Blue Line        | 8x10"   | Ampeg SVT "Blueline" (Towel Bar)                | Massive bass authority; classic SVT stack (bass) |

---

## Mic Models (8)

Used in the `Cab` block `MicType` parameter.

| Index | Option String | Based On            | Character |
|-------|--------------|---------------------|-----------|
| 0 | Dyn 7      | Shure SM7           | Warm, smooth, broadcast-style; gentle top rolloff |
| 1 | Dyn 57     | Shure SM57          | Industry standard on-axis; present, punchy, slightly nasal |
| 2 | Dyn 409    | Sennheiser MD409    | Smooth and musical; less presence peak than SM57 |
| 3 | Dyn 421    | Sennheiser MD421    | Full-range, slightly scooped mids; great for cabs |
| 4 | Cond 67    | Neumann U67         | Warm, vintage condenser; smooth and full |
| 5 | Cond 87    | Neumann U87         | Neutral reference condenser; open and detailed |
| 6 | Cond 414   | AKG C414 XLS        | Extended highs, slightly bright; wide pickup |
| 7 | Ribbon 121 | Royer 121           | Dark, smooth, natural-sounding; tames harsh top-end |
