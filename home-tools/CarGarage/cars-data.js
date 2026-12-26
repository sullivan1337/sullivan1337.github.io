/**
 * Garage Tracker — Single Vehicle Data Source
 *
 * HOW TO ADD A NEW VEHICLE:
 *   1. Drop the 16:9 cropped photo into ./currentCars/ or ./pastCars/.
 *   2. Copy an existing entry matching its category ("car", "truck", "suv", "ev", or "motorcycle").
 *   3. Give it a unique `id`, set `status: "current"` or `"past"`, and point `image` at the file.
 *
 * HOW TO MOVE A CURRENT VEHICLE TO PAST:
 *   1. Move the image file from ./currentCars/ to ./pastCars/.
 *   2. Change `status` from "current" to "past" and update `image` to "./pastCars/<filename>".
 *   3. Optionally move the object to the top of the past section so it appears first in the grid.
 *
 * Note: Uses a global `window.GARAGE_VEHICLES` array (no ES modules or fetch) so index.html
 * works identically over HTTPS (GitHub Pages) and local file:// URLs.
 */

window.GARAGE_VEHICLES = [
  // =========================================================================
  // CURRENT GARAGE (5 vehicles)
  // =========================================================================
  {
    id: "2019-mclaren-720s",
    status: "current",
    year: 2019,
    name: "2019 McLaren 720S",
    subtitle: "4.0L Twin-Turbo V8 (M840T) · 7-Speed SSG · Coupe w/ CCB",
    category: "car",
    image: "./currentCars/2019_mclaren_720s.jpg",
    wheelHardware: {
      torque: "96 lb-ft (130 Nm)",
      boltPattern: "5x112",
      fastener: "M14 x 1.5 Ball Seat Bolts",
      centerBore: "57.1 mm",
      notes: "Torque clean and dry in a star pattern. Always thread two wheel hanger guide pins before sliding wheels off/on to protect the carbon-ceramic rotors."
    },
    engineOil: {
      capacity: "8.5 qt (8.0 L) w/ filter",
      summerWeight: "0W-40",
      winterWeight: "0W-40",
      oemSpec: "Mobil 1 FS 0W-40 (McLaren MCL-001 / MB 229.51 eq.)",
      drainPlugTorque: "18 lb-ft (25 Nm)",
      interval: "10,000 mi / 12 mo"
    },
    wheelTirePackages: [
      {
        package: "Standard / Forged / Super-Lightweight 10-Spoke",
        frontWheel: "19 x 9.0J ET41.65",
        rearWheel: "20 x 11.0J ET24.75",
        frontTire: "245/35ZR19 (93Y)",
        rearTire: "305/30ZR20 (103Y)",
        coldPressure: "32 / 32 psi (Normal) · 36 / 39 psi (High-Speed)"
      },
      {
        package: "OEM Winter Wheel & Tire Package",
        frontWheel: "19 x 9.0J ET41.65",
        rearWheel: "20 x 11.0J ET24.75",
        frontTire: "245/35R19 (W/V)",
        rearTire: "295/30R20 (W/V)",
        coldPressure: "32 / 32 psi"
      }
    ],
    fluidsAndService: [
      { item: "Brake Fluid", spec: "DOT 4 High-Boiling (Castrol SRF / OEM spec)", interval: "Every 24 mo (annual if tracked)" },
      { item: "DCT & Gear Oil", spec: "Pentosin FFL-4 (clutch) + OEM transaxle gear oil", interval: "40,000 mi / 48 mo" },
      { item: "Engine Coolant", spec: "OAT Long-Life Coolant (50/50 mix)", interval: "60 mo / 5 yr" },
      { item: "PCC Hydraulic System", spec: "Pentosin CHF 11S (Proactive Chassis Control)", interval: "Inspect annually; service per dealer schedule" },
      { item: "Spark Plugs & Air Filters", spec: "NGK OEM Iridium plugs · Dual intake filters", interval: "30,000 mi / 36 mo (filters 20k mi)" }
    ],
    serviceNotes: "Dry-sump oiling: check oil level electronically with the engine idling at normal operating temperature (~90°C) on level ground. Keep the rear decklid/engine bay clear of brake fluid drips and use designated flat rubber jack pads under the carbon MonoCage II lift points. Do not oil or anti-seize wheel bolts."
  },
  {
    id: "2021-porsche-carrera-s",
    status: "current",
    year: 2021,
    name: "2021 Porsche Carrera S",
    subtitle: "992.1 Coupe · 3.0L Twin-Turbo Flat-6 · PCCB Equipped",
    category: "car",
    image: "./currentCars/2021_porsche_carrera.jpg",
    wheelHardware: {
      torque: "118 lb-ft (160 Nm)",
      boltPattern: "5x130",
      fastener: "M14 x 1.5 R14 Ball Seat Bolts",
      centerBore: "71.6 mm",
      notes: "Center-lock optioned 992 cars use 443 lb-ft (600 Nm) with Optimoly TA paste. For 5-lug bolts, keep threads clean and dry—use Porsche aluminum guide pins for PCCB clearance."
    },
    engineOil: {
      capacity: "8.8 qt (8.3 L) w/ filter",
      summerWeight: "0W-40",
      winterWeight: "0W-40",
      oemSpec: "Porsche C40 Approved Full Synthetic (Mobil 1 ESP X3/X4)",
      drainPlugTorque: "18 lb-ft (25 Nm) composite pan plug",
      interval: "10,000 mi / 12 mo"
    },
    wheelTirePackages: [
      {
        package: "Standard Carrera S / Classic / RS Spyder (20\" / 21\")",
        frontWheel: "20 x 8.5J ET53",
        rearWheel: "21 x 11.5J ET67",
        frontTire: "245/35ZR20 (95Y) XL",
        rearTire: "305/30ZR21 (104Y) XL",
        coldPressure: "33 / 38 psi (Partial Load) · 36 / 43 psi (Full)"
      },
      {
        package: "OEM Winter Set (20\" / 21\" Stagger)",
        frontWheel: "20 x 8.5J ET53",
        rearWheel: "21 x 11.0J ET66",
        frontTire: "245/35R20 (95V) XL",
        rearTire: "295/30R21 (102V) XL",
        coldPressure: "33 / 38 psi"
      },
      {
        package: "Base Carrera / Winter Reference (19\" / 20\")",
        frontWheel: "19 x 8.5J ET52",
        rearWheel: "20 x 11.0J ET66",
        frontTire: "235/40R19",
        rearTire: "295/35R20",
        coldPressure: "33 / 39 psi (PCCB requires 20\"/21\" clearance)"
      }
    ],
    fluidsAndService: [
      { item: "Brake Fluid", spec: "DOT 4 LV / Porsche Low-Viscosity", interval: "Every 24 mo" },
      { item: "PDK / Manual Transaxle", spec: "Porsche Pentosin FFL-8 (PDK clutch) / Gear Oil", interval: "60,000–120,000 mi (check model schedule)" },
      { item: "Engine Coolant", spec: "G40 / Si-OAT Pink Coolant", interval: "Inspect every service (long-life)" },
      { item: "Spark Plugs", spec: "OEM Bosch/NGK Direct-Injection Plugs", interval: "30,000 mi / 4 yr" },
      { item: "Cabin & Engine Air Filters", spec: "OEM Activated Carbon Cabin · Rear Intake Element", interval: "Cabin 20k mi / Engine 40k mi" }
    ],
    serviceNotes: "PCCB-equipped 992 Carrera S requires 20\"/21\" wheels to clear the large ceramic calipers—19\" base wheels will not clear. Always replace the single-use oil drain plug/O-ring on the composite oil pan and torque gently (hand-snug + spec) to avoid stripping threads. Verify oil fill level strictly via the digital dash gauge—fill ~7.8 qt first and top up gradually."
  },
  {
    id: "2022-ford-f150-raptor",
    status: "current",
    year: 2022,
    name: "2022 Ford F150 Raptor",
    subtitle: "Gen 3 SuperCrew · 3.5L EcoBoost High-Output V6 · 10R80 10-Spd",
    category: "truck",
    image: "./currentCars/2022_ford_f150_raptor.jpg",
    wheelHardware: {
      torque: "150 lb-ft (204 Nm)",
      boltPattern: "6x135",
      fastener: "M14 x 1.5 60° Conical Nuts",
      centerBore: "87.1 mm",
      notes: "Re-torque after 100 mi following wheel removal. Factory two-piece capped lug nuts can swell over time—21 mm socket (keep a 21.5 mm flip socket handy)."
    },
    engineOil: {
      capacity: "6.0 qt (5.7 L) w/ filter",
      summerWeight: "5W-30",
      winterWeight: "5W-30 (0W-30 below -22°F)",
      oemSpec: "Motorcraft Full Synthetic (WSS-M2C961-A1) · FL-500-S filter",
      drainPlugTorque: "Hand-turn plastic plug / 20 lb-ft metal pan",
      interval: "5,000 mi severe / up to 10,000 mi (IOLM)"
    },
    wheelTirePackages: [
      {
        package: "Standard 35\" Cast Aluminum",
        frontWheel: "17 x 8.5J ET34",
        rearWheel: "17 x 8.5J ET34",
        frontTire: "315/70R17 (BFG KO2 Load C)",
        rearTire: "315/70R17 (Square)",
        coldPressure: "38 / 38 psi (35–38 psi placard)"
      },
      {
        package: "Optional 35\" Forged Beadlock-Capable",
        frontWheel: "17 x 8.5J ET34",
        rearWheel: "17 x 8.5J ET34",
        frontTire: "315/70R17 (BFG KO2 Load C)",
        rearTire: "315/70R17 (Square)",
        coldPressure: "38 / 38 psi"
      },
      {
        package: "Raptor 37 Performance Package (Beadlock-Capable)",
        frontWheel: "17 x 8.5J ET34",
        rearWheel: "17 x 8.5J ET34",
        frontTire: "37x12.50R17 (BFG KO2 Load C)",
        rearTire: "37x12.50R17 (Square)",
        coldPressure: "38 / 38 psi (Verify door placard)"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (10R80)", spec: "Motorcraft MERCON ULV (~13.1 qt total; pan ~6–7 qt)", interval: "150,000 mi normal / 60,000 mi heavy" },
      { item: "Transfer Case", spec: "Motorcraft MERCON ULV (~1.5 qt)", interval: "60,000–100,000 mi" },
      { item: "Front / Rear Axles", spec: "Front 75W-85 · Rear 75W-140 Synthetic (ELSD)", interval: "100,000 mi (earlier if submerged)" },
      { item: "Brake Fluid", spec: "Motorcraft DOT 4 LV High Performance", interval: "Every 36 mo" },
      { item: "Coolant & Spark Plugs", spec: "Motorcraft Yellow (VC-13-G) · SP-594 Iridium Plugs", interval: "Coolant 200k mi / Plugs 40–60k mi" }
    ],
    serviceNotes: "Gen 3 uses the standard composite drain plug style or steel pan depending on build date—let oil drain thoroughly (~20 min) before reinstalling and check dipstick after 6.0 qt. For beadlock-capable rings, note that the factory outer trim ring is a 'beauty ring'—switching to the functional beadlock ring is rated for off-road use only and requires periodic bolt torque checks. Rotate all 5 (including full-size spare) every 5,000–7,500 mi."
  },
  {
    id: "1999-chevy-corvette",
    status: "current",
    year: 1999,
    name: "1999 Chevy Corvette",
    subtitle: "C5 Fixed Roof Coupe (FRC) · 5.7L LS1 V8 · T56 6-Speed Manual",
    category: "car",
    image: "./currentCars/1999_chevy_corvette.jpg",
    wheelHardware: {
      torque: "100 lb-ft (136 Nm)",
      boltPattern: "5x120.65 (5x4.75\")",
      fastener: "M12 x 1.5 60° Conical Nuts",
      centerBore: "70.3 mm",
      notes: "Re-torque lugs after track/drift sessions. Inspect rear wheel bearings and wheel studs regularly if running sticky tires or wider offsets."
    },
    engineOil: {
      capacity: "6.5 qt (6.2 L) w/ filter (+0.5–1.0 qt track)",
      summerWeight: "5W-30 (10W-30 > 0°F / hot track)",
      winterWeight: "5W-30",
      oemSpec: "GM4718M / dexos1 Full Synthetic (Mobil 1 5W-30)",
      drainPlugTorque: "18 lb-ft (25 Nm)",
      interval: "3,000–5,000 mi (earlier after track/drift days)"
    },
    wheelTirePackages: [
      {
        package: "Standard C5 Wagon / Thin 5-Spoke / Magnesium",
        frontWheel: "17 x 8.5J ET58",
        rearWheel: "18 x 9.5J ET65",
        frontTire: "245/45ZR17 (89Y)",
        rearTire: "275/40ZR18 (94Y)",
        coldPressure: "30 / 30 psi"
      },
      {
        package: "C5 Z06 Speedline Upgrade (OEM Fitment Ref)",
        frontWheel: "17 x 9.5J ET54",
        rearWheel: "18 x 10.5J ET58",
        frontTire: "265/40ZR17 (91Y)",
        rearTire: "295/35ZR18 (91Y)",
        coldPressure: "30 / 30 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (T56 6MT)", spec: "Dexron III / ACDelco Synchromesh (~4.0 qt)", interval: "30,000–50,000 mi (1–2 yr track)" },
      { item: "Rear Differential (Getrag)", spec: "75W-90 Synthetic GL-5 + GM LS additive (~1.6 qt)", interval: "30,000–50,000 mi" },
      { item: "Clutch Hydraulic Fluid", spec: "DOT 4 (fresh bottle; Ranger syringe swap)", interval: "Every 6–12 mo (turns dark quickly)" },
      { item: "Brake Fluid & Power Steering", spec: "DOT 4 (track high-temp) · GM PS fluid", interval: "Brakes 12–24 mo / PS inspect yearly" },
      { item: "Engine Coolant", spec: "Dex-Cool Orange (50/50 w/ distilled water)", interval: "5 yr / 150,000 mi (earlier w/ age)" }
    ],
    serviceNotes: "Always insert C5 jacking pucks into the 4 shipping slots along the frame rails before lifting so you don't crack the SMC rocker panels. GM's C5 owner's supplement recommends adding +1.0 qt of oil above the full mark for road-course/high-G driving to prevent LS1 starvation (drain back to full afterward if daily driving). Watch for dark clutch fluid in the master reservoir—flush regularly via the Ranger method to keep the T56 slave happy."
  },
  {
    id: "2020-porsche-cayenne-turbo-s-e-hybrid",
    status: "current",
    year: 2020,
    name: "2020 Porsche Cayenne Turbo S E-Hybrid",
    subtitle: "9Y0 · 4.0L Twin-Turbo V8 PHEV (670 hp) · 8-Spd Tiptronic · PCCB",
    category: "suv",
    image: "./currentCars/2020_porsche_cayenne.jpg",
    wheelHardware: {
      torque: "118 lb-ft (160 Nm)",
      boltPattern: "5x130",
      fastener: "M14 x 1.5 R14 Ball Seat Bolts",
      centerBore: "71.6 mm",
      notes: "Torque clean and dry in a star pattern. Standard 440 mm front PCCB carbon-ceramic rotors require ≥ 21\" OEM wheels and hanger pins during removal."
    },
    engineOil: {
      capacity: "10.0 qt (9.5 L) w/ filter",
      summerWeight: "0W-40",
      winterWeight: "0W-40",
      oemSpec: "Porsche C40 Approved Full Synthetic (Mobil 1 ESP X3/X4)",
      drainPlugTorque: "22 lb-ft (30 Nm) + new crush washer",
      interval: "10,000 mi / 12 mo"
    },
    wheelTirePackages: [
      {
        package: "Standard 21\" AeroDesign / RS Spyder Design",
        frontWheel: "21 x 9.5J ET46",
        rearWheel: "21 x 11.0J ET58",
        frontTire: "285/40ZR21 (109Y) XL",
        rearTire: "315/35ZR21 (111Y) XL",
        coldPressure: "38 / 41 psi (Normal) · 41 / 46 psi (Full Load)"
      },
      {
        package: "Optional 22\" 911 Turbo Design / Sport Classic",
        frontWheel: "22 x 10.0J ET48",
        rearWheel: "22 x 11.5J ET61",
        frontTire: "285/35ZR22 (106Y) XL",
        rearTire: "315/30ZR22 (107Y) XL",
        coldPressure: "38 / 41 psi (Normal) · 41 / 46 psi (Full Load)"
      },
      {
        package: "OEM 21\" Winter Wheel & Tire Set",
        frontWheel: "21 x 9.5J ET46",
        rearWheel: "21 x 11.0J ET58",
        frontTire: "275/40R21 (107V) XL",
        rearTire: "305/35R21 (109V) XL",
        coldPressure: "38 / 41 psi"
      }
    ],
    fluidsAndService: [
      { item: "Brake Fluid", spec: "DOT 4 LV / Porsche Low-Viscosity", interval: "Every 24 mo" },
      { item: "Tiptronic S (8-Spd ZF)", spec: "Porsche / ZF LifeguardFluid 8", interval: "60,000–80,000 mi (severe/towing earlier)" },
      { item: "Transfer Case & Differentials", spec: "Porsche TF-0870 (hang-on AWD) · 75W-90/75W-85 diffs", interval: "40,000–60,000 mi" },
      { item: "Engine & HV Battery Coolant", spec: "G40 / Si-OAT Pink (separate EV & ICE circuits)", interval: "Inspect every service" },
      { item: "Spark Plugs & Air Filters", spec: "OEM Direct-Injection Plugs · Dual V8 Filters", interval: "30,000–40,000 mi / 4 yr" }
    ],
    serviceNotes: "Engage Air Suspension 'Jack Mode' before lifting the vehicle to prevent self-leveling damage. Verify engine oil strictly via the PCM electronic gauge after filling ~9.0 qt and warming the ICE (disable E-Power mode to keep the V8 running if needed). PCCB calipers are massive—21\" is the minimum OEM wheel diameter that clears the front rotors."
  },

  // =========================================================================
  // PAST GARAGE (42 vehicles — exact original order)
  // =========================================================================
  {
    id: "2025-ford-bronco",
    status: "past",
    year: 2025,
    name: "2025 Ford Bronco",
    subtitle: "6th Gen 4-Door · 2.3L EcoBoost I4 / 2.7L EcoBoost V6 · 4x4",
    category: "suv",
    image: "./pastCars/2025_ford_bronco.jpg",
    wheelHardware: {
      torque: "100 lb-ft (135 Nm)",
      boltPattern: "6x139.7 (6x5.5\")",
      fastener: "M12 x 1.5 60° Conical Nuts",
      centerBore: "93.1 mm",
      notes: "Re-torque after 100 mi following tire rotation. Note Bronco uses M12x1.5 studs (smaller than F-150's M14x1.5) and 100 lb-ft spec."
    },
    engineOil: {
      capacity: "5.6–6.0 qt (2.3L) / 6.0 qt (2.7L)",
      summerWeight: "5W-30",
      winterWeight: "5W-30 (0W-30 below -22°F)",
      oemSpec: "Motorcraft Full Synthetic (WSS-M2C961-A1)",
      drainPlugTorque: "20 lb-ft (metal) / twist-lock (composite)",
      interval: "5,000–7,500 mi (IOLM max 10,000 mi)"
    },
    wheelTirePackages: [
      {
        package: "Base (16\")",
        frontWheel: "16 x 7.0J ET55",
        rearWheel: "16 x 7.0J ET55",
        frontTire: "255/70R16",
        rearTire: "255/70R16 (Square)",
        coldPressure: "39 / 39 psi"
      },
      {
        package: "Big Bend / Black Diamond (17\")",
        frontWheel: "17 x 7.5J ET55",
        rearWheel: "17 x 7.5J ET55",
        frontTire: "255/75R17 (BB) / 265/70R17 (BD)",
        rearTire: "Square",
        coldPressure: "39 / 39 psi"
      },
      {
        package: "Outer Banks (18\")",
        frontWheel: "18 x 7.5J ET55",
        rearWheel: "18 x 7.5J ET55",
        frontTire: "255/70R18",
        rearTire: "255/70R18 (Square)",
        coldPressure: "39 / 39 psi"
      },
      {
        package: "Badlands (33\" Optional/Std)",
        frontWheel: "17 x 8.0J ET55",
        rearWheel: "17 x 8.0J ET55",
        frontTire: "285/70R17 (33\" A/T)",
        rearTire: "285/70R17 (Square)",
        coldPressure: "39 / 39 psi"
      },
      {
        package: "Sasquatch Package (35\" Beadlock-Capable)",
        frontWheel: "17 x 8.5J ET30",
        rearWheel: "17 x 8.5J ET30",
        frontTire: "315/70R17 (35\" M/T)",
        rearTire: "315/70R17 (Square)",
        coldPressure: "39 / 39 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (10R60 / 7MT)", spec: "MERCON ULV (10AT) / Motorcraft MTF (7MT)", interval: "150,000 mi normal / 60,000 mi off-road" },
      { item: "Transfer Case", spec: "Motorcraft MERCON LV / ULV per tag", interval: "60,000–100,000 mi" },
      { item: "Front / Rear Differentials", spec: "75W-85 Synthetic (rear Dana 44 M220)", interval: "100,000 mi (earlier after water crossings)" },
      { item: "Brake Fluid & Coolant", spec: "DOT 4 LV · Motorcraft Yellow Coolant", interval: "Brakes 36 mo / Coolant 200k mi" }
    ],
    serviceNotes: "2025 updated the 2.3L EcoBoost engine (MPC) to use the FL-2127 oil filter and ~5.6 qt service fill—always verify via the dipstick. On Sasquatch wheels, check the door-jamb placard for exact recommended tire pressure and rotate the tailgate-mounted spare into the 5-tire pattern every 5,000–7,500 mi."
  },
  {
    id: "2000-chevy-1500",
    status: "past",
    year: 2000,
    name: "2000 Chevy 1500",
    subtitle: "GMT800 Silverado RCSB · 4.8L / 5.3L Vortec V8",
    category: "truck",
    image: "./pastCars/2000_chevy_1500.jpg",
    wheelHardware: {
      torque: "140 lb-ft (190 Nm)",
      boltPattern: "6x139.7 (6x5.5\")",
      fastener: "M14 x 1.5 60° Conical Nuts",
      centerBore: "78.1 mm",
      notes: "Torque in a star pattern. Clean hub mating surface to prevent aluminum wheel corrosion seizing."
    },
    engineOil: {
      capacity: "6.0 qt (5.7 L) w/ filter",
      summerWeight: "5W-30 (10W-30 > 0°F)",
      winterWeight: "5W-30",
      oemSpec: "API SL/SM+ (modern dexos1 5W-30 compatible) · PF44/PF46",
      drainPlugTorque: "18 lb-ft (25 Nm)",
      interval: "3,000–5,000 mi"
    },
    wheelTirePackages: [
      {
        package: "Standard Steel / Alloy 16\" (2WD & 4WD)",
        frontWheel: "16 x 7.0J ET31",
        rearWheel: "16 x 7.0J ET31",
        frontTire: "235/75R16 · 245/75R16 · 265/75R16",
        rearTire: "Square",
        coldPressure: "35 / 35 psi (4WD 265/75R16 per placard)"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (4L60E)", spec: "Dexron III / Dexron VI (~5 qt pan / ~11 qt dry)", interval: "50,000 mi severe / 100,000 mi normal" },
      { item: "Rear Differential (10-Bolt)", spec: "75W-90 Synthetic GL-5 (~2.1 qt; G80 locker ok)", interval: "50,000–100,000 mi" },
      { item: "Transfer Case (if 4WD)", spec: "GM Auto-Trak II (blue fluid) or Dexron VI", interval: "50,000 mi" },
      { item: "Coolant & Brakes", spec: "Dex-Cool Orange · DOT 3 Brake Fluid", interval: "Coolant 5 yr / Brakes 2–3 yr" }
    ],
    serviceNotes: "GMT800 trucks with G80 Gov-Lock rear diffs do not require friction modifier when running full-synthetic 75W-90 GL-5. If lowered on aftermarket 20\"/22\" wheels, verify hub bore compatibility (78.1 mm) and re-check lug torque after 50–100 mi."
  },
  {
    id: "2016-mercedes-e63s",
    status: "past",
    year: 2016,
    name: "2016 Mercedes Benz E63 S",
    subtitle: "W212 AMG · 5.5L M157 Biturbo V8 · 4MATIC",
    category: "car",
    image: "./pastCars/2016_mercedes_e63s.jpg",
    wheelHardware: {
      torque: "96 lb-ft (130 Nm)",
      boltPattern: "5x112",
      fastener: "M14 x 1.5 Ball Seat Bolts (R14)",
      centerBore: "66.6 mm",
      notes: "Never grease lug bolt threads. Verify ball seat radius matches OEM vs. aftermarket wheels."
    },
    engineOil: {
      capacity: "9.0 qt (8.5 L) w/ filter",
      summerWeight: "0W-40 / 5W-40",
      winterWeight: "0W-40",
      oemSpec: "MB-Approval 229.5 Full Synthetic (Mobil 1 FS 0W-40)",
      drainPlugTorque: "22 lb-ft (30 Nm) + new copper washer",
      interval: "10,000 mi / 12 mo (5,000 mi tuned/spirited)"
    },
    wheelTirePackages: [
      {
        package: "AMG 19\" 10-Spoke / Cross-Spoke Forged (Summer)",
        frontWheel: "19 x 9.0J ET37",
        rearWheel: "19 x 9.5J ET52",
        frontTire: "255/35ZR19 (96Y) XL",
        rearTire: "285/30ZR19 (98Y) XL",
        coldPressure: "38 / 38 psi (Normal) · 45 / 49 psi (Full Load)"
      },
      {
        package: "OEM 19\" Winter Set (Square)",
        frontWheel: "19 x 9.0J ET37",
        rearWheel: "19 x 9.0J ET37",
        frontTire: "255/35R19 (96V) XL",
        rearTire: "255/35R19 (Square)",
        coldPressure: "38 / 38 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (722.9 MCT 7-Spd)", spec: "MB 236.15 Blue ATF (~9 L full flush)", interval: "40,000 mi / 4 yr" },
      { item: "Front / Rear Differentials", spec: "75W-85 (Rear LSD: 75W-140 / Castrol Syntrax LS)", interval: "40,000 mi (Rear LSD break-in + 40k)" },
      { item: "Brake Fluid", spec: "DOT 4 Plus (MB 331.0)", interval: "Every 24 mo" },
      { item: "Coolant & Spark Plugs", spec: "MB 325.0 Blue/Pink · Indexed OEM Plugs", interval: "Plugs 30k–40k mi (critical on M157)" }
    ],
    serviceNotes: "M157 oil changes require draining both the front/main pan sump plug and inspecting cam position sensor harnesses for oil wicking. Spark plugs must be properly indexed toward the injectors when torqued to 17 lb-ft (23 Nm). Replace the rear-axle differential fluid on the E63 S LSD more frequently than standard E-Class models."
  },
  {
    id: "2019-chevy-1500",
    status: "past",
    year: 2019,
    name: "2019 Chevy 1500",
    subtitle: "T1XX Silverado RST Z71 · 5.3L (L84) / 6.2L (L87) V8",
    category: "truck",
    image: "./pastCars/2019_chevy_1500.jpg",
    wheelHardware: {
      torque: "140 lb-ft (190 Nm)",
      boltPattern: "6x139.7 (6x5.5\")",
      fastener: "M14 x 1.5 60° Conical Nuts",
      centerBore: "78.1 mm",
      notes: "Re-torque after 100 mi following wheel swaps or rotations."
    },
    engineOil: {
      capacity: "8.0 qt (7.6 L) w/ filter",
      summerWeight: "0W-20",
      winterWeight: "0W-20",
      oemSpec: "GM dexos1 Gen 3 Full Synthetic · ACDelco PF63",
      drainPlugTorque: "18 lb-ft (25 Nm)",
      interval: "7,500 mi / 12 mo (Oil Life Monitor)"
    },
    wheelTirePackages: [
      {
        package: "WT / Custom / LT (17\")",
        frontWheel: "17 x 8.0J ET24",
        rearWheel: "17 x 8.0J ET24",
        frontTire: "255/70R17",
        rearTire: "255/70R17 (Square)",
        coldPressure: "35 / 35 psi"
      },
      {
        package: "LT / Z71 / Trail Boss (18\")",
        frontWheel: "18 x 8.5J ET26",
        rearWheel: "18 x 8.5J ET26",
        frontTire: "265/65R18 · 275/65R18 (TB)",
        rearTire: "Square",
        coldPressure: "35 / 35 psi"
      },
      {
        package: "RST / LTZ / High Country (20\")",
        frontWheel: "20 x 9.0J ET28",
        rearWheel: "20 x 9.0J ET28",
        frontTire: "275/60R20",
        rearTire: "275/60R20 (Square)",
        coldPressure: "35 / 35 psi"
      },
      {
        package: "Optional 22\" RST / High Country",
        frontWheel: "22 x 9.0J ET28",
        rearWheel: "22 x 9.0J ET28",
        frontTire: "275/50R22",
        rearTire: "275/50R22 (Square)",
        coldPressure: "35 / 35 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (8L90 / 10L80)", spec: "Mobil 1 LV ATF HP (8-spd) / Dexron ULV (10-spd)", interval: "45,000 mi severe / 90,000 mi normal" },
      { item: "Transfer Case (Autotrac 4WD)", spec: "ACDelco Transfer Case Fluid (Dexron VI spec)", interval: "45,000–60,000 mi" },
      { item: "Front / Rear Differentials", spec: "75W-85 or 75W-90 Synthetic GL-5", interval: "45,000–60,000 mi severe" },
      { item: "Brake Fluid & Coolant", spec: "DOT 4 / DOT 3 per cap · Dex-Cool Orange", interval: "Brakes 3–5 yr / Coolant 150k mi" }
    ],
    serviceNotes: "DFM (Dynamic Fuel Management) V8 lifters strongly benefit from strict 5,000–6,000 mi oil intervals using dexos1 Gen 3 0W-20 and OEM PF63 filters. On 8L90 transmissions, verify fluid spec matches the updated blue-label Mobil 1 LV ATF HP to avoid torque-converter shudder."
  },
  {
    id: "2010-audi-r8",
    status: "past",
    year: 2010,
    name: "2010 Audi R8",
    subtitle: "Type 42 Coupe · 4.2L FSI Dry-Sump V8 (5.2L V10 ref included)",
    category: "car",
    image: "./pastCars/2010_audi_r8.jpg",
    wheelHardware: {
      torque: "89 lb-ft (120 Nm)",
      boltPattern: "5x112",
      fastener: "M14 x 1.5 R13 Ball Seat Bolts",
      centerBore: "57.1 mm",
      notes: "Use hanger pins when mounting wheels, especially if equipped with optional carbon-ceramic brakes."
    },
    engineOil: {
      capacity: "10.6 qt (10.0 L) V8 w/ filter (8.3 L V10 ref)",
      summerWeight: "5W-40 / 0W-40",
      winterWeight: "0W-40 / 5W-40",
      oemSpec: "VW 502 00 Full Synthetic (Liqui Moly Leichtlauf / Mobil 1 FS)",
      drainPlugTorque: "22 lb-ft (30 Nm) — 3 drain plugs (pan + tank)",
      interval: "5,000–7,500 mi / 12 mo"
    },
    wheelTirePackages: [
      {
        package: "OEM 19\" 5-Arm Double-Spoke / Y-Spoke (V8 & V10)",
        frontWheel: "19 x 8.5J ET42",
        rearWheel: "19 x 11.0J ET50 (10.5J early V8)",
        frontTire: "235/35ZR19 (91Y) XL",
        rearTire: "295/30ZR19 (V8) · 305/30ZR19 (V10)",
        coldPressure: "35 / 41 psi (Normal) · 39 / 44 psi (High-Speed)"
      },
      {
        package: "OEM 19\" Winter Set",
        frontWheel: "19 x 8.5J ET42",
        rearWheel: "19 x 10.5J ET50",
        frontTire: "235/35R19 (91V) XL",
        rearTire: "295/30R19 (100V) XL",
        coldPressure: "35 / 39 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transaxle (Graziano 6MT / R-Tronic)", spec: "Audi G 052 911 / OEM 75W-90 Synthetic", interval: "40,000–60,000 mi" },
      { item: "Front Differential / Viscous", spec: "Front gear oil 75W-90 (~1.0 L)", interval: "60,000 mi" },
      { item: "Brake Fluid & Clutch", spec: "DOT 4 LV (VW 501 14)", interval: "Every 24 mo" },
      { item: "Coolant & Spark Plugs", spec: "G12++ / G13 Violet Coolant · NGK PFR8S8EG", interval: "Plugs 35,000–55,000 mi" }
    ],
    serviceNotes: "Type 42 R8 has a true dry-sump V8 with 3 drain plugs (oil pan, cooler/block, and dry-sump tank)—fill ~8.5 qt initially, warm the engine thoroughly, then check the physical dipstick while idling at ~80–90°C and top up to avoid overfilling. Inspect MagRide dampers for weeping and A/C compressor lines periodically."
  },
  {
    id: "2023-mercedes-glb35",
    status: "past",
    year: 2023,
    name: "2023 Mercedes Benz GLB 35 AMG",
    subtitle: "X247 · 2.0L M260 Turbo I4 · 8G-DCT 4MATIC",
    category: "suv",
    image: "./pastCars/2023_mercedes_glb35.jpg",
    wheelHardware: {
      torque: "96 lb-ft (130 Nm)",
      boltPattern: "5x112",
      fastener: "M14 x 1.5 Ball Seat Bolts (R14)",
      centerBore: "66.6 mm",
      notes: "Standard X247 Mercedes manual calls for 130 Nm (96 lb-ft) dry. Re-check after 50–100 mi."
    },
    engineOil: {
      capacity: "5.8 qt (5.5 L) w/ filter",
      summerWeight: "0W-20 / 0W-30 / 0W-40",
      winterWeight: "0W-20 / 0W-30",
      oemSpec: "MB-Approval 229.71 / 229.51 / 229.52 Full Synthetic",
      drainPlugTorque: "22 lb-ft (30 Nm) + new crush seal",
      interval: "10,000 mi / 12 mo"
    },
    wheelTirePackages: [
      {
        package: "Standard 19\" AMG Twin 5-Spoke",
        frontWheel: "19 x 8.0J ET49",
        rearWheel: "19 x 8.0J ET49",
        frontTire: "235/50R19 (99Y)",
        rearTire: "235/50R19 (Square)",
        coldPressure: "38 / 35 psi (Verify door jamb)"
      },
      {
        package: "Optional 20\" AMG Twin 5-Spoke",
        frontWheel: "20 x 8.0J ET48",
        rearWheel: "20 x 8.0J ET48",
        frontTire: "255/40R20 (101Y) XL",
        rearTire: "255/40R20 (Square)",
        coldPressure: "38 / 35 psi"
      },
      {
        package: "Optional 21\" AMG Multi-Spoke",
        frontWheel: "21 x 8.5J ET51",
        rearWheel: "21 x 8.5J ET51",
        frontTire: "255/35R21 (98Y) XL",
        rearTire: "255/35R21 (Square)",
        coldPressure: "40 / 38 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (AMG Speedshift 8G-DCT)", spec: "MB 236.21 DCT Fluid + Filter", interval: "40,000–50,000 mi / 4 yr" },
      { item: "Rear Axle / Transfer", spec: "MB 239.71 / 75W-85 Hypoid Gear Oil", interval: "50,000–60,000 mi" },
      { item: "Brake Fluid", spec: "DOT 4 Plus (MB 331.0)", interval: "Every 24 mo" },
      { item: "Coolant & Spark Plugs", spec: "MB 325.6 (G40 Pink) · OEM Iridium Plugs", interval: "Plugs 40,000–50,000 mi" }
    ],
    serviceNotes: "Verify exact MB oil sheet approval (229.71 0W-20 vs. 229.51/229.52) on the underhood emissions label for your market/build date. Check inner front and rear tire wear regularly on 20\" and 21\" setups."
  },
  {
    id: "2020-porsche-carrera-s",
    status: "past",
    year: 2020,
    name: "2020 Porsche 911 Carrera S",
    subtitle: "992.1 · 3.0L Twin-Turbo Flat-6 · Rear-Engine Coupe",
    category: "car",
    image: "./pastCars/2020_porsche_carrera.jpg",
    wheelHardware: {
      torque: "118 lb-ft (160 Nm)",
      boltPattern: "5x130",
      fastener: "M14 x 1.5 R14 Ball Seat Bolts",
      centerBore: "71.6 mm",
      notes: "Center-lock optioned cars use 443 lb-ft (600 Nm) w/ Optimoly TA. 5-lug bolts go on clean and dry."
    },
    engineOil: {
      capacity: "8.8 qt (8.3 L) w/ filter",
      summerWeight: "0W-40",
      winterWeight: "0W-40",
      oemSpec: "Porsche C40 Approved Full Synthetic",
      drainPlugTorque: "18 lb-ft (25 Nm) composite plug",
      interval: "10,000 mi / 12 mo"
    },
    wheelTirePackages: [
      {
        package: "Standard Carrera S / Classic / RS Spyder (20\" / 21\")",
        frontWheel: "20 x 8.5J ET53",
        rearWheel: "21 x 11.5J ET67",
        frontTire: "245/35ZR20 (95Y) XL",
        rearTire: "305/30ZR21 (104Y) XL",
        coldPressure: "33 / 38 psi (Partial) · 36 / 43 psi (Full)"
      },
      {
        package: "OEM Winter Set (20\" / 21\")",
        frontWheel: "20 x 8.5J ET53",
        rearWheel: "21 x 11.0J ET66",
        frontTire: "245/35R20",
        rearTire: "295/30R21",
        coldPressure: "33 / 38 psi"
      },
      {
        package: "Base Carrera / Winter Reference (19\" / 20\")",
        frontWheel: "19 x 8.5J ET52",
        rearWheel: "20 x 11.0J ET66",
        frontTire: "235/40R19",
        rearTire: "295/35R20",
        coldPressure: "33 / 39 psi"
      }
    ],
    fluidsAndService: [
      { item: "Brake Fluid", spec: "DOT 4 LV / Porsche Low-Viscosity", interval: "Every 24 mo" },
      { item: "PDK / 7MT Transaxle", spec: "Porsche Pentosin FFL-8 / Gear Oil", interval: "60,000–120,000 mi" },
      { item: "Engine Coolant", spec: "G40 / Si-OAT Pink", interval: "Inspect every service" },
      { item: "Spark Plugs & Filters", spec: "OEM Plugs · Cabin + Rear Engine Air Filter", interval: "Plugs 30k mi / 4 yr" }
    ],
    serviceNotes: "Same 992.1 chassis procedure as the 2021 Carrera S: replace the plastic drain plug and O-ring every oil change, fill ~7.8 qt initially, and dial in final level with the dash oil gauge."
  },
  {
    id: "2024-ford-f150-lightning",
    status: "past",
    year: 2024,
    name: "2024 Ford F150 Lightning",
    subtitle: "Dual-Motor AWD Battery Electric Pickup (BEV)",
    category: "ev",
    image: "./pastCars/2024_ford_f150lightning.jpg",
    wheelHardware: {
      torque: "150 lb-ft (204 Nm)",
      boltPattern: "6x135",
      fastener: "M14 x 1.5 60° Conical Nuts",
      centerBore: "87.1 mm",
      notes: "Re-torque after 100 mi following tire rotation. Always place lift pads on designated frame rails clear of the HV battery tray."
    },
    evDrivetrain: {
      driveUnitFluid: "MERCON ULV Electric Drive Fluid (150,000 mi / 10 yr)",
      batteryCoolant: "Motorcraft Yellow (VC-13-G) — initial 200,000 mi / 10 yr, then 100k mi / 5 yr",
      brakeFluidNote: "Motorcraft DOT 4 LV — flush every 36 mo (inspect pads for rust/low regen use)",
      rotationInterval: "Every 10,000 mi / 12 mo (high curb weight + instant torque)"
    },
    wheelTirePackages: [
      {
        package: "Pro / Base Fleet (18\")",
        frontWheel: "18 x 8.0J ET44",
        rearWheel: "18 x 8.0J ET44",
        frontTire: "275/65R18 (XL / EV-rated)",
        rearTire: "275/65R18 (Square)",
        coldPressure: "42 / 42 psi"
      },
      {
        package: "XLT / Lariat (20\")",
        frontWheel: "20 x 8.5J ET44",
        rearWheel: "20 x 8.5J ET44",
        frontTire: "275/60R20 (116H XL)",
        rearTire: "275/60R20 (Square)",
        coldPressure: "42 / 42 psi"
      },
      {
        package: "Platinum (22\")",
        frontWheel: "22 x 9.0J ET44",
        rearWheel: "22 x 9.0J ET44",
        frontTire: "275/50R22 (115H XL)",
        rearTire: "275/50R22 (Square)",
        coldPressure: "42 / 42 psi"
      }
    ],
    fluidsAndService: [
      { item: "Electric Drive Unit Fluid", spec: "Motorcraft MERCON ULV (Front & Rear)", interval: "150,000 mi / 10 yr" },
      { item: "HV Battery & Electronics Coolant", spec: "Motorcraft Yellow Antifreeze (VC-13-G)", interval: "200,000 mi / 10 yr initial" },
      { item: "Brake Fluid", spec: "Motorcraft DOT 4 LV High Performance", interval: "Every 36 mo" },
      { item: "Cabin Air Filter", spec: "OEM Cabin Particulate Filter (behind glovebox)", interval: "Every 20,000 mi" },
      { item: "Tire Rotation & Brake Lube", spec: "Clean & lube slide pins in salt-belt climates", interval: "Every 10,000 mi / 12 mo" }
    ],
    serviceNotes: "No engine oil, spark plugs, or traditional multi-speed transmission fluid. Because regenerative braking handles most daily deceleration, occasionally perform firm friction-brake stops (in neutral on an empty road) and lubricate caliper slide pins yearly to prevent rotor glazing and corrosion."
  },
  {
    id: "2024-vw-golf-r",
    status: "past",
    year: 2024,
    name: "2024 Volkswagen Golf R",
    subtitle: "Mk8 · 2.0L EA888 Evo4 Turbo I4 · Torque-Vectoring 4MOTION",
    category: "car",
    image: "./pastCars/2024_vw_golf_r.jpg",
    wheelHardware: {
      torque: "89 lb-ft (120 Nm)",
      boltPattern: "5x112",
      fastener: "M14 x 1.5 R13 Ball Seat Bolts",
      centerBore: "57.1 mm",
      notes: "Torque clean and dry in a star pattern. Check front brake caliper clearance on 18\" winter wheels."
    },
    engineOil: {
      capacity: "6.0 qt (5.7 L) w/ filter",
      summerWeight: "0W-30",
      winterWeight: "0W-30",
      oemSpec: "VW 504 00 / 507 00 Full Synthetic (Mobil 1 ESP 0W-30 / OEM)",
      drainPlugTorque: "New single-use plastic pan plug",
      interval: "10,000 mi / 12 mo (5,000 mi tuned/spirited)"
    },
    wheelTirePackages: [
      {
        package: "Standard 19\" Estoril Forged/Cast (Summer)",
        frontWheel: "19 x 8.0J ET50",
        rearWheel: "19 x 8.0J ET50",
        frontTire: "235/35R19 (91Y) XL",
        rearTire: "235/35R19 (Square)",
        coldPressure: "39 / 39 psi"
      },
      {
        package: "Winter Fitment Reference (18\")",
        frontWheel: "18 x 7.5J–8.0J ET45–50",
        rearWheel: "18 x 7.5J–8.0J ET45–50",
        frontTire: "225/40R18 (92V) XL",
        rearTire: "225/40R18 (Square)",
        coldPressure: "38 / 38 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (DQ381 7-Spd DSG)", spec: "VW G 055 529 A2 DCT Fluid", interval: "80,000 mi (40k mi if tuned/tracked)" },
      { item: "Rear Torque-Vectoring Diff (Magna)", spec: "Dual-chamber clutch + gear oil (VW G 060 175 / gear)", interval: "40,000 mi" },
      { item: "Front Bevel Box / Transfer", spec: "75W-90 / VW G 052 145 S2", interval: "40,000–60,000 mi" },
      { item: "Brake Fluid & Spark Plugs", spec: "DOT 4 LV (VW 501 14) · OEM Plugs", interval: "Brakes 24 mo / Plugs 40,000 mi" }
    ],
    serviceNotes: "The Mk8 Golf R uses VW 504 00 (0W-30) rather than the Mk7's VW 502 00 (5W-40) or GTI's VW 508 00 (0W-20). Note the Magna torque-vectoring rear diff does not use a Haldex pump filter like the Mk7—service its dedicated twin-clutch chambers and center gear fluid per the 40k interval."
  },
  {
    id: "2004-mitsubishi-evo",
    status: "past",
    year: 2004,
    name: "2004 Mitsubishi Evo",
    subtitle: "Evo VIII (CT9A) · 2.0L 4G63T Turbo I4 · 5-Spd AWD",
    category: "car",
    image: "./pastCars/2004_mitsubishi_evo.jpg",
    wheelHardware: {
      torque: "73–80 lb-ft (98–108 Nm)",
      boltPattern: "5x114.3 (5x4.5\")",
      fastener: "M12 x 1.5 Flat Mag-Shank Nuts (OEM)",
      centerBore: "67.1 mm",
      notes: "OEM Enkei wheels require flat-washer mag-shank lug nuts—never run conical aftermarket nuts on stock Enkeis."
    },
    engineOil: {
      capacity: "4.8 qt (4.5 L) w/ filter",
      summerWeight: "10W-30 (or 5W-40/10W-40 modified)",
      winterWeight: "5W-30",
      oemSpec: "API SJ/SL+ Full Synthetic (Mobil 1 / Red Line)",
      drainPlugTorque: "29 lb-ft (39 Nm) + crush washer",
      interval: "3,000 mi / 6 mo"
    },
    wheelTirePackages: [
      {
        package: "OEM Enkei 17\" Cast Aluminum (Standard)",
        frontWheel: "17 x 8.0J ET38",
        rearWheel: "17 x 8.0J ET38",
        frontTire: "235/45WR17",
        rearTire: "235/45WR17 (Square)",
        coldPressure: "32 / 29 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (W5M51 5MT)", spec: "OEM DiaQueen 75W-85 GL-4 (2.9 qt)", interval: "30,000 mi (15k mi severe)" },
      { item: "Transfer Case & Rear Diff", spec: "DiaQueen LSD Gear Oil SAE 90 GL-5 (0.58 qt each)", interval: "15,000–30,000 mi (critical!)" },
      { item: "ACD Hydraulic Pump", spec: "DiaQueen ATF SP-III", interval: "Check/bleed annually; shield pump from salt" },
      { item: "Timing Belt & Water Pump", spec: "OEM timing belt, balance belt, tensioner & pulleys", interval: "60,000 mi / 5 yr" }
    ],
    serviceNotes: "Fill the transfer case strictly to the side plug with the front wheels on level ground—the CT9A T-case holds only ~0.6 qt and is famously sensitive to low fluid or non-hypoid oil. Don't stretch timing/balance-shaft belt intervals; an interference failure bends valves immediately."
  },
  {
    id: "2024-ford-mustang-dark-horse",
    status: "past",
    year: 2024,
    name: "2024 Ford Mustang Dark Horse",
    subtitle: "S650 · 5.0L Gen 4 Coyote V8 · Tremec TR-3160 / 10R80",
    category: "car",
    image: "./pastCars/2024_ford_mustang.jpg",
    wheelHardware: {
      torque: "150 lb-ft (203 Nm)",
      boltPattern: "5x114.3 (5x4.5\")",
      fastener: "M14 x 1.5 60° Conical Nuts",
      centerBore: "70.5 mm",
      notes: "Re-torque after first 100 mi and before/after track sessions."
    },
    engineOil: {
      capacity: "10.0 qt (9.5 L) w/ filter",
      summerWeight: "5W-30 (5W-50 track days)",
      winterWeight: "5W-30 (0W-30 below -22°F)",
      oemSpec: "WSS-M2C961-A1 Full Synthetic · Motorcraft FL-500-S",
      drainPlugTorque: "19 lb-ft (metal) / composite plug",
      interval: "5,000–7,500 mi (earlier after track events)"
    },
    wheelTirePackages: [
      {
        package: "Standard Dark Horse (19\" Staggered)",
        frontWheel: "19 x 9.5J ET40",
        rearWheel: "19 x 10.0J ET52.5",
        frontTire: "255/40ZR19 (100Y)",
        rearTire: "275/40ZR19 (101Y)",
        coldPressure: "32 / 32 psi"
      },
      {
        package: "Handling Package (19\" Wide Track Stagger)",
        frontWheel: "19 x 10.5J ET24",
        rearWheel: "19 x 11.0J ET52.5",
        frontTire: "305/30ZR19 (Trofeo RS)",
        rearTire: "315/30ZR19 (Trofeo RS)",
        coldPressure: "32 / 32 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (Tremec TR-3160 / 10R80)", spec: "MERCON LV (6MT) / MERCON ULV (10AT)", interval: "60,000–150,000 mi (track earlier)" },
      { item: "Rear Diff (Torsen w/ Cooler)", spec: "75W-85 Synthetic (WSS-M2C942-A) + XL-3 if trac-lok", interval: "60,000–100,000 mi" },
      { item: "Brake Fluid & Clutch", spec: "Motorcraft DOT 4 LV (high-temp DOT 4 for track)", interval: "Every 24–36 mo" },
      { item: "Coolant & Spark Plugs", spec: "Motorcraft Yellow (VC-13-G) · OEM Iridium Plugs", interval: "Coolant 200k mi / Plugs 100k mi" }
    ],
    serviceNotes: "Gen 4 Coyote holds a full 10 quarts—give the oil drain plenty of time and double-check the dipstick. On Handling Package cars, Trofeo RS tires must not be driven or stored below ~40°F to avoid compound cracking. Track-day prep calls for 5W-50 oil and high-boiling DOT 4 brake fluid."
  },
  {
    id: "2024-land-rover-defender",
    status: "past",
    year: 2024,
    name: "2024 Land Rover Defender",
    subtitle: "L663 Defender 110 · P300 I4 / P400 I6 MHEV / V8",
    category: "suv",
    image: "./pastCars/2024_landrover_defender.jpg",
    wheelHardware: {
      torque: "103 lb-ft (140 Nm)",
      boltPattern: "5x120",
      fastener: "M14 x 1.5 Flat Mag-Seat Nuts",
      centerBore: "72.6 mm",
      notes: "Torque in a star pattern and re-check after 50–100 mi. Verify flat mag-seat washers on factory alloy nuts."
    },
    engineOil: {
      capacity: "9.3 qt (8.8 L) P400 I6 · 6.7 qt P300 · 12 qt V8",
      summerWeight: "0W-20 (5W-20/0W-20 V8 ref)",
      winterWeight: "0W-20",
      oemSpec: "Castrol EDGE Pro STJLR.03.5006 / 5150 (check cap)",
      drainPlugTorque: "18 lb-ft (25 Nm) + new washer",
      interval: "10,000 mi / 12 mo (halved vs 21k factory)"
    },
    wheelTirePackages: [
      {
        package: "Base Steel / Off-Road (18\")",
        frontWheel: "18 x 8.0J ET41.5",
        rearWheel: "18 x 8.0J ET41.5",
        frontTire: "255/70R18",
        rearTire: "255/70R18 (Square)",
        coldPressure: "38 / 41 psi (Comfort) · 47 / 50 psi (Heavy)"
      },
      {
        package: "Standard Alloy (19\")",
        frontWheel: "19 x 8.5J ET41.5",
        rearWheel: "19 x 8.5J ET41.5",
        frontTire: "255/65R19",
        rearTire: "255/65R19 (Square)",
        coldPressure: "38 / 41 psi"
      },
      {
        package: "SE / X-Dynamic / Off-Road (20\")",
        frontWheel: "20 x 8.5J ET41.5",
        rearWheel: "20 x 8.5J ET41.5",
        frontTire: "255/60R20 (or 275/55R20 / 275/60R20)",
        rearTire: "Square",
        coldPressure: "38 / 41 psi"
      },
      {
        package: "Optional / V8 (22\")",
        frontWheel: "22 x 9.0J ET43",
        rearWheel: "22 x 9.0J ET43",
        frontTire: "275/45R22",
        rearTire: "275/45R22 (Square)",
        coldPressure: "38 / 41 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (ZF 8HP)", spec: "ZF LifeguardFluid 8", interval: "60,000–80,000 mi" },
      { item: "Transfer Case & Differentials", spec: "Land Rover TF-0870 · 75W-85/75W-90 diffs", interval: "50,000–60,000 mi" },
      { item: "Brake Fluid", spec: "DOT 4 LV (Class 6)", interval: "Every 24–36 mo" },
      { item: "Engine Coolant", spec: "OAT Pink (STJLR.651.5003)", interval: "100,000 mi / 10 yr" }
    ],
    serviceNotes: "Set air suspension to Access/Jack handling precautions before lifting, and remember P400 models have 6-piston front brakes that clear only select 18\"/19\" wheels (factory 18\" won't fit P400 without rear caliper swap). Do not follow the 21,000 mi factory oil interval—most enthusiasts cut it to 7,500–10,000 mi max."
  },
  {
    id: "2018-mazda-miata-rf",
    status: "past",
    year: 2018,
    name: "2018 Mazda Miata RF",
    subtitle: "ND1 MX-5 RF · 2.0L Skyactiv-G I4 · Retractable Fastback",
    category: "car",
    image: "./pastCars/2018_mazda_miata.jpg",
    wheelHardware: {
      torque: "80–108 lb-ft (108–147 Nm) · target 94 lb-ft",
      boltPattern: "4x100",
      fastener: "M12 x 1.5 60° Conical Nuts",
      centerBore: "54.1 mm",
      notes: "Use thin-wall 17 mm/21 mm sockets with protective sleeves to avoid marring Club BBS/Gunmetal wheels."
    },
    engineOil: {
      capacity: "4.5 qt (4.3 L) w/ filter",
      summerWeight: "0W-20 (5W-30 track/hot climates)",
      winterWeight: "0W-20",
      oemSpec: "API SN/SP Full Synthetic (Mazda Moly 0W-20)",
      drainPlugTorque: "22–30 lb-ft + new crush washer",
      interval: "5,000–7,500 mi / 12 mo"
    },
    wheelTirePackages: [
      {
        package: "Club / Grand Touring / RF Standard (17\")",
        frontWheel: "17 x 7.0J ET45",
        rearWheel: "17 x 7.0J ET45",
        frontTire: "205/45R17 (84W)",
        rearTire: "205/45R17 (Square)",
        coldPressure: "29 / 29 psi"
      },
      {
        package: "Soft-Top Sport Reference (16\")",
        frontWheel: "16 x 6.5J ET45",
        rearWheel: "16 x 6.5J ET45",
        frontTire: "195/50R16 (84V)",
        rearTire: "195/50R16 (Square)",
        coldPressure: "29 / 29 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (6MT / 6AT)", spec: "Mazda IS 75W-80 GL-4 (Ford XT-M5-QS popular upgrade)", interval: "30,000 mi (earlier w/ spirited driving)" },
      { item: "Rear Differential (LSD)", spec: "75W-90 Synthetic GL-5 (~0.6 qt)", interval: "30,000 mi" },
      { item: "Brake & Clutch Fluid", spec: "DOT 3 / DOT 4", interval: "Every 24 mo" },
      { item: "Engine Coolant", spec: "Mazda FL22 Green Long-Life", interval: "120,000 mi / 10 yr" }
    ],
    serviceNotes: "Keep the two RF roof rain drains behind the seats clean to prevent cabin/trunk moisture. On manual ND1 cars, check shift quality and maintain fresh 75W-80/Motorcraft XT-M5-QS trans fluid and 75W-90 diff fluid—the small capacities (~2.1 qt / ~0.6 qt) make swaps fast and inexpensive."
  },
  {
    id: "2003-infiniti-g35",
    status: "past",
    year: 2003,
    name: "2003 Infiniti G35",
    subtitle: "V35 Coupe · 3.5L VQ35DE V6 · 6MT w/ Gold Brembos",
    category: "car",
    image: "./pastCars/2003_infiniti_g35.jpg",
    wheelHardware: {
      torque: "80 lb-ft (108 Nm)",
      boltPattern: "5x114.3 (5x4.5\")",
      fastener: "M12 x 1.25 60° Conical Nuts",
      centerBore: "66.1 mm",
      notes: "Note Nissan/Infiniti M12x1.25 fine thread pitch—verify lug nuts match before spinning them onto studs."
    },
    engineOil: {
      capacity: "5.0 qt (4.7 L) w/ filter",
      summerWeight: "5W-30 / 10W-30",
      winterWeight: "5W-30",
      oemSpec: "API SL/SM+ Full Synthetic",
      drainPlugTorque: "25 lb-ft (34 Nm) + copper crush washer",
      interval: "3,750–5,000 mi (check level every fuel fill)"
    },
    wheelTirePackages: [
      {
        package: "Base Coupe Staggered (17\" — non-Brembo)",
        frontWheel: "17 x 7.5J ET30",
        rearWheel: "17 x 8.0J ET33",
        frontTire: "225/50VR17",
        rearTire: "235/50VR17",
        coldPressure: "35 / 35 psi"
      },
      {
        package: "6MT Sport / Brembo Track (18\")",
        frontWheel: "18 x 8.0J ET30",
        rearWheel: "18 x 8.0J ET30",
        frontTire: "225/45WR18",
        rearTire: "245/45WR18",
        coldPressure: "35 / 35 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (CD001/CD009 6MT)", spec: "75W-85 GL-4 (Red Line MT-85 recommended)", interval: "30,000 mi" },
      { item: "Rear Differential (VLSD/Open)", spec: "80W-90 / 75W-90 GL-5 (~1.5 qt)", interval: "30,000 mi" },
      { item: "Brake & Clutch Fluid", spec: "DOT 3 / DOT 4 (flush Brembo calipers yearly)", interval: "Every 24 mo" },
      { item: "Coolant & Power Steering", spec: "Nissan Green/Blue Long-Life · Dexron III PS", interval: "Coolant 30–60k mi" }
    ],
    serviceNotes: "VQ35DE engines are known to consume oil at higher mileage—check the tricky-to-read dipstick regularly on cold, level ground. Gold Brembo front calipers require high-disk-clearance 18\"+ wheels; stock 17\" non-Brembo wheels will not clear. Never put GL-5 gear oil in the 6MT (yellow-metal synchros require GL-4)."
  },
  {
    id: "2020-porsche-cayman-gt4",
    status: "past",
    year: 2020,
    name: "2020 Porsche Cayman Gt4",
    subtitle: "982 718 GT4 · 4.0L Naturally Aspirated Flat-6 · 6MT",
    category: "car",
    image: "./pastCars/2020_porsche_gt4.jpg",
    wheelHardware: {
      torque: "118 lb-ft (160 Nm)",
      boltPattern: "5x130",
      fastener: "M14 x 1.5 R14 Ball Seat Bolts",
      centerBore: "71.6 mm",
      notes: "Torque clean and dry in a star pattern. Always use wheel hanger pins for PCCB/iron rotor clearance."
    },
    engineOil: {
      capacity: "8.5 qt (8.0 L) w/ filter (~7.0–7.5 L drain)",
      summerWeight: "0W-40 (5W-50 C40 track use)",
      winterWeight: "0W-40",
      oemSpec: "Porsche C40 Approved Full Synthetic (Mobil 1 ESP X3/X4)",
      drainPlugTorque: "37 lb-ft (50 Nm) metal pan plug + crush washer",
      interval: "10,000 mi / 12 mo (track: every 3–5 days)"
    },
    wheelTirePackages: [
      {
        package: "OEM 20\" Forged GT4 Summer (Cup 2 / Race 2)",
        frontWheel: "20 x 8.5J ET61",
        rearWheel: "20 x 11.0J ET50",
        frontTire: "245/35ZR20 (95Y) XL",
        rearTire: "295/30ZR20 (101Y) XL",
        coldPressure: "29 / 33 psi (Street) · Hot ~32/34 psi (Track)"
      },
      {
        package: "OEM 20\" Winter Set",
        frontWheel: "20 x 8.5J ET57",
        rearWheel: "20 x 10.5J ET47",
        frontTire: "235/35R20 (92V) XL",
        rearTire: "275/30R20 (97V) XL",
        coldPressure: "30 / 33 psi"
      }
    ],
    fluidsAndService: [
      { item: "Brake Fluid", spec: "DOT 4 (Castrol SRF / Motul RBF660 for track)", interval: "Every 24 mo (annual if tracked)" },
      { item: "Transaxle (6MT w/ LSD)", spec: "Porsche Mobilube PTX 75W-90 (~3.1 L)", interval: "40,000–60,000 mi (earlier w/ track)" },
      { item: "Engine Coolant", spec: "G40 / Si-OAT Pink", interval: "Inspect every service" },
      { item: "Spark Plugs & Dual Air Filters", spec: "OEM Plugs · Side-Scoop Intake Filters", interval: "Plugs 20k–30k mi / 4 yr (track earlier)" }
    ],
    serviceNotes: "Drain plug access requires dropping the rear underbody aero tray. Fill ~7.0 qt initially, warm up, and check strictly via the dash electronic gauge (never overfill past the max bar). Keep front brake cooling ducts clean and check Cup 2 inside shoulders regularly if running track camber."
  },
  {
    id: "2023-ford-bronco",
    status: "past",
    year: 2023,
    name: "2023 Ford Bronco",
    subtitle: "6th Gen 4-Door Outer Banks · 2.3L / 2.7L EcoBoost · 4x4",
    category: "suv",
    image: "./pastCars/2023_ford_bronco.jpg",
    wheelHardware: {
      torque: "100 lb-ft (135 Nm)",
      boltPattern: "6x139.7 (6x5.5\")",
      fastener: "M12 x 1.5 60° Conical Nuts",
      centerBore: "93.1 mm",
      notes: "Re-torque after 100 mi following wheel removal."
    },
    engineOil: {
      capacity: "6.0 qt (5.7 L) w/ filter (2.3L & 2.7L)",
      summerWeight: "5W-30",
      winterWeight: "5W-30 (0W-30 below -22°F)",
      oemSpec: "Motorcraft Full Synthetic (WSS-M2C961-A1)",
      drainPlugTorque: "20 lb-ft / twist-lock composite",
      interval: "5,000–7,500 mi (IOLM max 10k mi)"
    },
    wheelTirePackages: [
      {
        package: "Outer Banks Standard (18\")",
        frontWheel: "18 x 7.5J ET55",
        rearWheel: "18 x 7.5J ET55",
        frontTire: "255/70R18",
        rearTire: "255/70R18 (Square)",
        coldPressure: "39 / 39 psi"
      },
      {
        package: "Base (16\") / Big Bend & Black Diamond (17\")",
        frontWheel: "16 x 7.0J / 17 x 7.5J ET55",
        rearWheel: "Same",
        frontTire: "255/70R16 · 255/75R17 · 265/70R17",
        rearTire: "Square",
        coldPressure: "39 / 39 psi"
      },
      {
        package: "Badlands (33\") / Sasquatch (35\")",
        frontWheel: "17 x 8.0J ET55 / 17 x 8.5J ET30",
        rearWheel: "Same",
        frontTire: "285/70R17 (33\") / 315/70R17 (35\")",
        rearTire: "Square",
        coldPressure: "39 / 39 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (10R60 / 7MT)", spec: "Motorcraft MERCON ULV / MTF", interval: "150,000 mi normal / 60,000 mi severe" },
      { item: "Transfer Case & Diffs", spec: "MERCON LV/ULV · 75W-85 Synthetic diffs", interval: "60,000–100,000 mi" },
      { item: "Brake Fluid & Coolant", spec: "DOT 4 LV · Motorcraft Yellow Coolant", interval: "Brakes 36 mo / Coolant 200k mi" }
    ],
    serviceNotes: "Note that Ford issued a technical update clarifying the 2.7L EcoBoost service fill is 6.0 qt (not 7 qt as early guides printed)—always let the pan drain fully and verify on the dipstick. Rotate all 5 tires including the tailgate spare."
  },
  {
    id: "2009-bmw-135i",
    status: "past",
    year: 2009,
    name: "2009 BMW 135i",
    subtitle: "E82 Coupe · 3.0L N54 Twin-Turbo I6 · Sport Package",
    category: "car",
    image: "./pastCars/2009_bmw_135i.jpg",
    wheelHardware: {
      torque: "89 lb-ft (120 Nm)",
      boltPattern: "5x120",
      fastener: "M12 x 1.5 60° Conical Bolts",
      centerBore: "72.56 mm",
      notes: "Use dry bolts and torque in a star pattern. Check stud/bolt conversion threads regularly if modified."
    },
    engineOil: {
      capacity: "6.9 qt (6.5 L) w/ filter",
      summerWeight: "5W-30 / 5W-40 / 0W-40",
      winterWeight: "0W-40 / 5W-30",
      oemSpec: "BMW LL-01 Full Synthetic (Mobil 1 FS 0W-40 / Castrol)",
      drainPlugTorque: "18 lb-ft (25 Nm) + copper crush ring",
      interval: "5,000 mi (N54 twin-turbo best practice)"
    },
    wheelTirePackages: [
      {
        package: "Standard Sport 18\" (Style 264 / 261 / 313)",
        frontWheel: "18 x 7.5J ET49",
        rearWheel: "18 x 8.5J ET52",
        frontTire: "215/40R18 (85Y)",
        rearTire: "245/35R18 (88Y)",
        coldPressure: "32 / 39 psi (varies by speed rating)"
      },
      {
        package: "OEM 17\" Winter Package",
        frontWheel: "17 x 7.0J ET47",
        rearWheel: "17 x 7.0J ET47",
        frontTire: "205/50R17 (93V) XL",
        rearTire: "205/50R17 (Square)",
        coldPressure: "32 / 36 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (6MT / 6AT)", spec: "BMW MTF-LT-3 (6MT) / ZF Lifeguard 6 (6AT)", interval: "50,000–60,000 mi" },
      { item: "Rear Differential", spec: "75W-90 Synthetic GL-5 (~1.0 L)", interval: "50,000–60,000 mi" },
      { item: "Brake Fluid", spec: "DOT 4 LV", interval: "Every 24 mo" },
      { item: "Coolant & Spark Plugs", spec: "BMW Blue G48 · NGK 5992/95770 (gap per tune)", interval: "Coolant 4–5 yr / Plugs 30k mi (15k–20k tuned)" }
    ],
    serviceNotes: "Classic N54 preventative items: watch the oil filter housing gasket (OFHG) for leaks dripping onto the serpentine belt (belt slip can pull into the front crank seal), inspect the charge pipe and plastic radiator hose nipple, and stay ahead of plugs/coils if tuned. The 135i has no dipstick—verify level via the iDrive/stalk oil sensor."
  },
  {
    id: "2018-audi-sq5",
    status: "past",
    year: 2018,
    name: "2018 Audi SQ5",
    subtitle: "B9 (FY) · 3.0T Single-Turbo V6 (CWGD) · ZF8 quattro",
    category: "suv",
    image: "./pastCars/2018_audi_sq5.jpg",
    wheelHardware: {
      torque: "103 lb-ft (140 Nm)",
      boltPattern: "5x112",
      fastener: "M14 x 1.5 R13 Ball Seat Bolts",
      centerBore: "66.5 mm",
      notes: "B9 Q5/SQ5 owner's manual spec is 140 Nm (103 lb-ft), higher than smaller A4/S4 cars (120 Nm)."
    },
    engineOil: {
      capacity: "7.7 qt (7.3 L) w/ filter",
      summerWeight: "0W-20",
      winterWeight: "0W-20",
      oemSpec: "VW 508 00 Full Synthetic (green-dyed 0W-20)",
      drainPlugTorque: "22 lb-ft (30 Nm) + new crush ring",
      interval: "10,000 mi / 12 mo (7,500 mi severe)"
    },
    wheelTirePackages: [
      {
        package: "Standard 20\" 5-Double-Spoke Star",
        frontWheel: "20 x 8.0J ET39",
        rearWheel: "20 x 8.0J ET39",
        frontTire: "255/45R20 (101W)",
        rearTire: "255/45R20 (Square)",
        coldPressure: "36 / 39 psi (Check placard)"
      },
      {
        package: "Optional 21\" 5-Double-Spoke-V Design",
        frontWheel: "21 x 8.5J ET34",
        rearWheel: "21 x 8.5J ET34",
        frontTire: "255/40R21 (102Y) XL",
        rearTire: "255/40R21 (Square)",
        coldPressure: "36 / 39 psi"
      },
      {
        package: "OEM 19\" Winter Wheel Set",
        frontWheel: "19 x 7.0J ET34",
        rearWheel: "19 x 7.0J ET34",
        frontTire: "235/55R19 (101H)",
        rearTire: "235/55R19 (Square)",
        coldPressure: "35 / 38 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (ZF 8HP65A)", spec: "ZF LifeguardFluid 8", interval: "60,000–80,000 mi" },
      { item: "Front / Center / Rear Diffs", spec: "Audi/ZF gear oils (Sport Diff has separate ATF+Gear)", interval: "60,000 mi" },
      { item: "Brake Fluid", spec: "DOT 4 LV (VW 501 14)", interval: "Every 24 mo" },
      { item: "Coolant & Spark Plugs", spec: "G13 Violet Coolant · OEM Plugs", interval: "Plugs 40,000 mi / 6 yr" }
    ],
    serviceNotes: "Top-side oil extraction works cleanly on the CWGD 3.0T because the cartridge filter sits right at the rear-top of the engine bay. Engage 'Wheel Change Mode' in the MMI if equipped with adaptive air suspension before jacking."
  },
  {
    id: "2017-vw-golf-r",
    status: "past",
    year: 2017,
    name: "2017 Volkswagen Golf R",
    subtitle: "Mk7 · 2.0T EA888 Gen 3 I4 · Haldex 4MOTION",
    category: "car",
    image: "./pastCars/2017_vw_golf_r.jpg",
    wheelHardware: {
      torque: "89 lb-ft (120 Nm)",
      boltPattern: "5x112",
      fastener: "M14 x 1.5 R13 Ball Seat Bolts",
      centerBore: "57.1 mm",
      notes: "Torque clean and dry in a star pattern."
    },
    engineOil: {
      capacity: "6.0 qt (5.7 L) w/ filter",
      summerWeight: "5W-40 / 5W-30",
      winterWeight: "5W-40 / 0W-40",
      oemSpec: "VW 502 00 Full Synthetic (Liqui Moly Leichtlauf / Castrol)",
      drainPlugTorque: "New single-use plastic pan plug",
      interval: "10,000 mi / 12 mo (5,000 mi tuned)"
    },
    wheelTirePackages: [
      {
        package: "Standard 19\" Cadiz / Pretoria (Summer)",
        frontWheel: "19 x 8.0J ET50",
        rearWheel: "19 x 8.0J ET50",
        frontTire: "235/35R19 (91Y) XL",
        rearTire: "235/35R19 (Square)",
        coldPressure: "39 / 39 psi"
      },
      {
        package: "OEM / Market 18\" Setup (All-Season / Winter)",
        frontWheel: "18 x 7.5J ET49",
        rearWheel: "18 x 7.5J ET49",
        frontTire: "225/40R18 (92H/V) XL",
        rearTire: "225/40R18 (Square)",
        coldPressure: "38 / 38 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (DQ250 6-Spd DSG)", spec: "VW G 052 182 A2 (~5.2 L + filter)", interval: "40,000 mi" },
      { item: "Haldex Gen 5 AWD Coupling", spec: "VW G 060 175 A2 (~0.85 L) + clean pump screen", interval: "30,000 mi / 3 yr" },
      { item: "Bevel Box & Rear Diff", spec: "VW G 052 145 S2 / 75W-90 Gear Oil", interval: "40,000–60,000 mi" },
      { item: "Brake Fluid & Spark Plugs", spec: "DOT 4 LV (VW 501 14) · OEM NGK Plugs", interval: "Brakes 24 mo / Plugs 40k (15k–20k tuned)" }
    ],
    serviceNotes: "Always pull the Haldex Gen 5 pump and clean the mesh intake screen when changing fluid every 30k mi—sludge buildup silently burns out the AWD pump. Keep an eye on the plastic thermostat housing/water pump for slow G13 seepage."
  },
  {
    id: "2018-bmw-m4",
    status: "past",
    year: 2018,
    name: "2018 BMW M4",
    subtitle: "F82 Coupe · 3.0L S55 Twin-Turbo I6 · 6MT / 7-Spd M-DCT",
    category: "car",
    image: "./pastCars/2018_bmw_m4.jpg",
    wheelHardware: {
      torque: "103 lb-ft (140 Nm)",
      boltPattern: "5x120",
      fastener: "M14 x 1.25 60° Conical Bolts",
      centerBore: "72.56 mm",
      notes: "F82 upgraded to M14x1.25 bolts (140 Nm / 103 lb-ft)—do not confuse with E92/E82's 120 Nm M12 spec."
    },
    engineOil: {
      capacity: "6.9 qt (6.5 L) w/ filter",
      summerWeight: "0W-30 / 5W-30",
      winterWeight: "0W-30",
      oemSpec: "BMW LL-01 FE Full Synthetic (5W-30 / 0W-40 LL-01 alt.)",
      drainPlugTorque: "18 lb-ft (25 Nm) + new copper washer",
      interval: "5,000–7,500 mi / 12 mo"
    },
    wheelTirePackages: [
      {
        package: "Standard 18\" Forged (Style 513M)",
        frontWheel: "18 x 9.0J ET29",
        rearWheel: "18 x 10.0J ET40",
        frontTire: "255/40ZR18 (95Y)",
        rearTire: "275/40ZR18 (99Y)",
        coldPressure: "32 / 32 psi (Normal) · 35 / 38 psi (High-Speed)"
      },
      {
        package: "Optional 19\" Forged (Style 437M)",
        frontWheel: "19 x 9.0J ET29",
        rearWheel: "19 x 10.0J ET40",
        frontTire: "255/35ZR19 (92Y)",
        rearTire: "275/35ZR19 (100Y)",
        coldPressure: "32 / 32 psi"
      },
      {
        package: "Competition Package 20\" Forged (Style 666M)",
        frontWheel: "20 x 9.0J ET29",
        rearWheel: "20 x 10.0J ET40",
        frontTire: "265/30ZR20 (94Y) XL",
        rearTire: "285/30ZR20 (99Y) XL",
        coldPressure: "32 / 35 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (M-DCT / 6MT)", spec: "Pentosin FFL-4 (DCT) / BMW MTF-LT-5 (6MT)", interval: "50,000–60,000 mi (earlier tracked)" },
      { item: "Active M Differential", spec: "BMW SAF-XJ + FM Booster 75W-140 (~1.2 L)", interval: "30,000–50,000 mi" },
      { item: "Brake Fluid", spec: "DOT 4 LV (track fluid if road-coursed)", interval: "Every 24 mo" },
      { item: "Coolant & Spark Plugs", spec: "BMW Blue G48 (engine + intercooler circuits) · NGK 97506", interval: "Plugs 30,000 mi" }
    ],
    serviceNotes: "No dipstick—check oil electronically via iDrive on level ground at full operating temp. S55 has two separate coolant reservoirs (engine and charge-air intercooler); inspect both levels regularly. If tuned or driven hard, keep a close eye on crank-hub health and use 5,000 mi oil intervals."
  },
  {
    id: "1992-nissan-240sx",
    status: "past",
    year: 1992,
    name: "1992 Nissan 240sx",
    subtitle: "S13 Fastback · 2.4L KA24DE I4 (5-Lug / SR20 ref notes)",
    category: "car",
    image: "./pastCars/1992_nissan_240sx.jpg",
    wheelHardware: {
      torque: "80 lb-ft (108 Nm)",
      boltPattern: "4x114.3 (5x114.3 if swapped)",
      fastener: "M12 x 1.25 60° Conical Nuts",
      centerBore: "66.1 mm",
      notes: "Stock S13 is 4x114.3 w/ M12x1.25 studs; verify torque & thread pitch if converted to 5-lug/extended ARP studs."
    },
    engineOil: {
      capacity: "4.0 qt (3.8 L) w/ filter (KA24DE)",
      summerWeight: "10W-30 (or 10W-40/15W-40 track)",
      winterWeight: "5W-30",
      oemSpec: "API SG/SH+ (synthetic or high-zinc for track/swapped)",
      drainPlugTorque: "25 lb-ft (34 Nm) + copper washer",
      interval: "3,000 mi (earlier for drift/track)"
    },
    wheelTirePackages: [
      {
        package: "Base Steel / Alloy (15\")",
        frontWheel: "15 x 6.0J ET40",
        rearWheel: "15 x 6.0J ET40",
        frontTire: "195/60R15",
        rearTire: "195/60R15 (Square)",
        coldPressure: "30 / 30 psi"
      },
      {
        package: "SE Teardrop Alloy (15\")",
        frontWheel: "15 x 6.0J ET40",
        rearWheel: "15 x 6.0J ET40",
        frontTire: "205/60R15",
        rearTire: "205/60R15 (Square)",
        coldPressure: "30 / 30 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (FS5W71C 5MT)", spec: "75W-90 GL-4 (Red Line MT-90 — ~2.4 L)", interval: "30,000 mi (1 yr track)" },
      { item: "Rear Differential (R200)", spec: "80W-90 / 75W-90 GL-5 (~1.3–1.8 L)", interval: "30,000 mi" },
      { item: "Brake & Clutch Fluid", spec: "DOT 3 / DOT 4", interval: "Every 12–24 mo" },
      { item: "Coolant & Power Steering", spec: "Nissan Green · Dexron III ATF (PS)", interval: "Coolant 2–3 yr" }
    ],
    serviceNotes: "Stock KA24DE uses a timing chain (watch upper guide rattle) while swapped SR20DET builds commonly hold ~3.8–4.0 qt of 10W-40/15W-50 synthetic. Never use GL-5 gear oil in the 5-speed transmission—the brass synchros require GL-4."
  },
  {
    id: "2016-chevy-2500",
    status: "past",
    year: 2016,
    name: "2016 Chevy 2500",
    subtitle: "K2XX 2500HD High Country · 6.6L Duramax LML · Allison 1000",
    category: "truck",
    image: "./pastCars/2016_chevy_2500.jpg",
    wheelHardware: {
      torque: "140 lb-ft (190 Nm)",
      boltPattern: "8x180",
      fastener: "M14 x 1.5 60° Conical Nuts",
      centerBore: "124.1 mm",
      notes: "Re-torque all 8 lugs per wheel after 100 mi, especially when running heavy LT tires or towing."
    },
    engineOil: {
      capacity: "10.0 qt (9.5 L) w/ filter",
      summerWeight: "15W-40",
      winterWeight: "5W-40 (0°F and below)",
      oemSpec: "API CJ-4 / CK-4 Heavy-Duty Diesel Oil · PF2232 filter",
      drainPlugTorque: "18 lb-ft (25 Nm)",
      interval: "5,000–7,500 mi (or OLM)"
    },
    wheelTirePackages: [
      {
        package: "WT / Standard Steel (17\")",
        frontWheel: "17 x 7.5J ET44",
        rearWheel: "17 x 7.5J ET44",
        frontTire: "LT245/75R17E",
        rearTire: "LT245/75R17E (Square)",
        coldPressure: "60 / 70–80 psi (per door placard)"
      },
      {
        package: "LT / LTZ Alloy (18\")",
        frontWheel: "18 x 8.0J ET44",
        rearWheel: "18 x 8.0J ET44",
        frontTire: "LT265/70R18E",
        rearTire: "LT265/70R18E (Square)",
        coldPressure: "60 / 70–80 psi"
      },
      {
        package: "High Country / Optional Alloy (20\")",
        frontWheel: "20 x 8.5J ET44",
        rearWheel: "20 x 8.5J ET44",
        frontTire: "LT265/60R20E",
        rearTire: "LT265/60R20E (Square)",
        coldPressure: "60 / 70–80 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (Allison 1000 6-Spd)", spec: "TES 295 / Transynd Synthetic (~7.4 qt pan + spin-on)", interval: "Spin-on 15k–30k mi · Full fluid 50k mi" },
      { item: "Transfer Case", spec: "Dexron VI (~1.6 qt)", interval: "45,000–50,000 mi" },
      { item: "Front & Rear Differentials", spec: "75W-90 Synthetic GL-5 (AAM 11.5\" rear)", interval: "45,000–60,000 mi" },
      { item: "Fuel Filter", spec: "ACDelco TP3018 (3-micron spin-on)", interval: "Every 15,000 mi (critical for CP4 pump)" },
      { item: "Coolant & DEF", spec: "Dex-Cool Orange · API-certified DEF", interval: "Coolant 150k mi / DEF top-up as needed" }
    ],
    serviceNotes: "Never skimp on fuel filtration on the LML Duramax—replace the underhood TP3018 filter every 15k mi and always run clean ULSD (many owners add lubricity additive to protect the CP4.2 high-pressure pump). Remember to replace the external spin-on Allison transmission filter regularly and torque the small drain plugs carefully."
  },
  {
    id: "2014-chevy-1500",
    status: "past",
    year: 2014,
    name: "2014 Chevy 1500",
    subtitle: "K2XX Silverado Z71 Double Cab · 5.3L EcoTec3 (L83) V8",
    category: "truck",
    image: "./pastCars/2014_chevy_1500.jpg",
    wheelHardware: {
      torque: "140 lb-ft (190 Nm)",
      boltPattern: "6x139.7 (6x5.5\")",
      fastener: "M14 x 1.5 60° Conical Nuts",
      centerBore: "78.1 mm",
      notes: "Re-torque after 100 mi following wheel swaps."
    },
    engineOil: {
      capacity: "8.0 qt (7.6 L) w/ filter",
      summerWeight: "0W-20",
      winterWeight: "0W-20",
      oemSpec: "GM dexos1 Gen 3 Full Synthetic · ACDelco PF63",
      drainPlugTorque: "18 lb-ft (25 Nm)",
      interval: "5,000–7,500 mi (Oil Life Monitor)"
    },
    wheelTirePackages: [
      {
        package: "WT / Base (17\")",
        frontWheel: "17 x 8.0J ET24",
        rearWheel: "17 x 8.0J ET24",
        frontTire: "255/70R17",
        rearTire: "255/70R17 (Square)",
        coldPressure: "35 / 35 psi"
      },
      {
        package: "LT / Z71 (18\")",
        frontWheel: "18 x 8.5J ET24",
        rearWheel: "18 x 8.5J ET24",
        frontTire: "265/65R18",
        rearTire: "265/65R18 (Square)",
        coldPressure: "35 / 35 psi"
      },
      {
        package: "LTZ / High Country (20\")",
        frontWheel: "20 x 9.0J ET27",
        rearWheel: "20 x 9.0J ET27",
        frontTire: "275/55R20",
        rearTire: "275/55R20 (Square)",
        coldPressure: "35 / 35 psi"
      },
      {
        package: "Optional Dealer / Sport (22\")",
        frontWheel: "22 x 9.0J ET24",
        rearWheel: "22 x 9.0J ET24",
        frontTire: "285/45R22",
        rearTire: "285/45R22 (Square)",
        coldPressure: "35 / 35 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (6L80 6-Spd)", spec: "Dexron VI (~6 qt pan / ~12 qt dry)", interval: "45,000 mi severe / 90,000 mi normal" },
      { item: "Transfer Case (4WD)", spec: "Dexron VI (~1.6 qt)", interval: "45,000–60,000 mi" },
      { item: "Front / Rear Diffs", spec: "75W-85 / 75W-90 Synthetic GL-5", interval: "45,000–60,000 mi" },
      { item: "Brake Fluid & Coolant", spec: "DOT 3 · Dex-Cool Orange", interval: "Coolant 150k mi / 5 yr" }
    ],
    serviceNotes: "Fresh 0W-20 oil every 5,000 mi keeps AFM (Active Fuel Management) lifters clean and quiet. If equipped with aftermarket leveling kit or oversized M/T tires, inspect upper ball joints and front wheel bearings periodically."
  },
  {
    id: "2000-toyota-4runner",
    status: "past",
    year: 2000,
    name: "2000 Toyota 4runner",
    subtitle: "3rd Gen (N180) · 3.4L 5VZ-FE V6 · 4WD",
    category: "suv",
    image: "./pastCars/2000_toyota_4runner.jpg",
    wheelHardware: {
      torque: "76 lb-ft (103 Nm)",
      boltPattern: "6x139.7 (6x5.5\")",
      fastener: "M12 x 1.5 Flat Mag-Shank Nuts (OEM alloys)",
      centerBore: "106.1 mm",
      notes: "Use flat-washer shank nuts on OEM Toyota alloys (steel spares use conical nuts). Never over-torque past 83 lb-ft to avoid rotor warp."
    },
    engineOil: {
      capacity: "5.5 qt (5.2 L) w/ filter",
      summerWeight: "5W-30 (10W-30 > 0°F)",
      winterWeight: "5W-30",
      oemSpec: "API SJ/SL+ Full Synthetic · Toyota 90915-YZZD1/D3",
      drainPlugTorque: "27 lb-ft (37 Nm) + crush washer",
      interval: "5,000 mi / 6 mo"
    },
    wheelTirePackages: [
      {
        package: "Base (15\")",
        frontWheel: "15 x 7.0J ET15",
        rearWheel: "15 x 7.0J ET15",
        frontTire: "225/75R15",
        rearTire: "225/75R15 (Square)",
        coldPressure: "32 / 32 psi"
      },
      {
        package: "SR5 / Limited (16\")",
        frontWheel: "16 x 7.0J ET15",
        rearWheel: "16 x 7.0J ET15",
        frontTire: "265/70R16",
        rearTire: "265/70R16 (Square)",
        coldPressure: "32 / 32 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (A340F 4AT / R150F 5MT)", spec: "Dexron III / T-IV (AT) · 75W-90 GL-4 (MT)", interval: "30,000–60,000 mi" },
      { item: "Transfer Case & Diffs", spec: "75W-90 GL-5 (rear ~2.5 qt, front ~1.2 qt, T-case ~1.1 qt)", interval: "30,000 mi" },
      { item: "Coolant & Timing Belt", spec: "Toyota Red Long-Life · Timing belt & water pump", interval: "Timing belt 90,000 mi / 7–9 yr" },
      { item: "Lower Ball Joints (LBJ)", spec: "OEM Toyota replacement + new flange bolts", interval: "Inspect every oil change; swap 80k–100k mi" }
    ],
    serviceNotes: "Classic 3rd Gen 4Runner maintenance priorities: replace lower ball joints (LBJs) strictly with OEM Toyota parts, check the radiator trans-cooler line for 'pink milkshake' risk (especially on automatic trucks), and keep the frame rust-free."
  },
  {
    id: "2018-tesla-model-3-performance",
    status: "past",
    year: 2018,
    name: "2018 Tesla Model 3 Performance",
    subtitle: "Dual-Motor AWD Performance · Battery Electric Sedan (BEV)",
    category: "ev",
    image: "./pastCars/2018_tesla_model3perf.jpg",
    wheelHardware: {
      torque: "129 lb-ft (175 Nm)",
      boltPattern: "5x114.3 (5x4.5\")",
      fastener: "M14 x 1.5 60° Conical Nuts (21 mm hex)",
      centerBore: "64.1 mm",
      notes: "Re-torque after 50–100 mi following wheel removal. Always insert rubber jack pucks into the 4 frame-rail lift holes before lifting."
    },
    evDrivetrain: {
      driveUnitFluid: "Tesla EDF2 Drive Unit Oil (~lifetime street; track/heavy inspect)",
      batteryCoolant: "G-48 Blue Coolant (thermal pack + drive units — long-life)",
      brakeFluidNote: "DOT 3 / DOT 4 — test moisture every 2–4 yr; lube caliper pins yearly",
      rotationInterval: "Every 6,250 mi (or ≥ 2/32\" tread depth difference)"
    },
    wheelTirePackages: [
      {
        package: "20\" Sport / Performance Package (Square)",
        frontWheel: "20 x 8.5J ET35",
        rearWheel: "20 x 8.5J ET35",
        frontTire: "235/35ZR20 (92Y) XL",
        rearTire: "235/35ZR20 (Square)",
        coldPressure: "42 / 42 psi"
      },
      {
        package: "OEM 19\" Winter / Sport Option (Brembo-Clear)",
        frontWheel: "19 x 8.5J ET35–40",
        rearWheel: "19 x 8.5J ET35–40",
        frontTire: "235/40R19 (96V) XL",
        rearTire: "235/40R19 (Square)",
        coldPressure: "42 / 42 psi"
      },
      {
        package: "18\" Aero Stealth Performance Ref (Non-Brembo)",
        frontWheel: "18 x 8.5J ET40",
        rearWheel: "18 x 8.5J ET40",
        frontTire: "235/45R18 (98W) XL",
        rearTire: "235/45R18 (Square)",
        coldPressure: "42 / 42 psi (Clears only Stealth non-stepped hub)"
      }
    ],
    fluidsAndService: [
      { item: "Brake Fluid", spec: "DOT 3 / DOT 4 LV (moisture test)", interval: "Test every 2 yr / 4 yr replacement" },
      { item: "Brake Caliper Lubrication", spec: "Silicone brake lube on pads/pins (salt states)", interval: "Annually / 12,500 mi" },
      { item: "Cabin Air Filter", spec: "Dual stacked cabin filters (behind right console)", interval: "Every 2 yr" },
      { item: "A/C Desiccant Bag", spec: "OEM Desiccant Cartridge", interval: "Every 6 yr (2018 pre-heat-pump)" },
      { item: "Drive Unit & HV Coolant", spec: "Tesla EDF2 Fluid · G-48 Coolant", interval: "Inspect / service only if needed" }
    ],
    serviceNotes: "Zero engine oil, spark plugs, or exhaust service. Performance-pack Model 3 has a stepped rear hub lip (64.1 mm) and larger red Brembo front calipers—most aftermarket 18\" wheels will NOT clear unless specifically cut for Performance hubs. Use jack pads every time the car leaves the ground to prevent battery enclosure damage."
  },
  {
    id: "2017-ktm-390-duke",
    status: "past",
    year: 2017,
    name: "2017 KTM 390 Duke",
    subtitle: "373cc DOHC Single · 6-Speed · Naked Sport Motorcycle",
    category: "motorcycle",
    image: "./pastCars/2017_ktm_390duke.jpg",
    wheelHardware: {
      rearAxleTorque: "74 lb-ft (100 Nm)",
      frontAxleTorque: "18 lb-ft (25 Nm)",
      pinchBoltTorque: "11 lb-ft (15 Nm) fork clamp bolts",
      chainSpec: "520 X-Ring · 118 Links · 15/45T · 5–7 mm slack",
      notes: "Clean & lube chain every 300–500 mi. Verify rear wheel alignment marks carefully on the swingarm adjusters."
    },
    engineOil: {
      capacity: "1.8 qt (1.7 L) w/ filter & screens",
      summerWeight: "15W-50",
      winterWeight: "10W-50 (below ~32°F)",
      oemSpec: "JASO T903 MA2 Full Synthetic (Motorex Formula 4T)",
      drainPlugTorque: "15 lb-ft (20 Nm) — clean both oil screens",
      interval: "4,650 mi / 12 mo (first service 620 mi)"
    },
    wheelTirePackages: [
      {
        package: "OEM 17\" Cast Alloy Wheels",
        frontWheel: "17 x 3.00\"",
        rearWheel: "17 x 4.00\"",
        frontTire: "110/70ZR17 (54W)",
        rearTire: "150/60ZR17 (66W)",
        coldPressure: "29 / 29 psi (Solo) · 29 / 32 psi (2-Up)"
      }
    ],
    fluidsAndService: [
      { item: "Brake Fluid (Front & Rear)", spec: "DOT 4 Motorcycle Brake Fluid", interval: "Every 24 mo" },
      { item: "Coolant", spec: "Motorex M3.0 Silicate-Free Ethylene Glycol", interval: "Every 24–36 mo" },
      { item: "Fork Oil", spec: "SAE 4W / WP Fork Oil (450–460 ml/leg)", interval: "Every 10,000 mi / 2 yr" },
      { item: "Valve Clearance Check", spec: "Intake 0.10–0.15 mm · Exhaust 0.13–0.18 mm", interval: "Every 9,300 mi (15,000 km)" },
      { item: "Spark Plug & Air Filter", spec: "NGK LKAR8A-9 · OEM Panel Filter", interval: "Every 9,300 mi" }
    ],
    serviceNotes: "Set bike upright (not on sidestand) and warm engine briefly before reading the oil sight glass—aim between the lower and upper lines after filling ~1.6–1.7 L. Always pull and clean both reusable mesh oil screens alongside the cartridge filter. Verify the tight 5–7 mm chain deflection spec on the 390 Duke (measured behind the chain slider)."
  },
  {
    id: "2015-lexus-gs350",
    status: "past",
    year: 2015,
    name: "2015 Lexus GS350 F-Sport",
    subtitle: "4GS · 3.5L 2GR-FSE V6 · Sport Sedan",
    category: "car",
    image: "./pastCars/2015_lexus_gs350.jpg",
    wheelHardware: {
      torque: "76 lb-ft (103 Nm)",
      boltPattern: "5x114.3 (5x4.5\")",
      fastener: "M12 x 1.5 Flat Mag-Shank Nuts",
      centerBore: "60.1 mm",
      notes: "OEM Lexus alloy wheels require flat-washer mag-shank lug nuts. Torque to 76 lb-ft in a star pattern."
    },
    engineOil: {
      capacity: "6.6 qt RWD / 6.8 qt AWD w/ filter",
      summerWeight: "0W-20",
      winterWeight: "0W-20",
      oemSpec: "API SN/SP Full Synthetic (Toyota/Lexus 0W-20) · 04152-YZZA5",
      drainPlugTorque: "30 lb-ft (40 Nm) + new gasket",
      interval: "5,000–10,000 mi / 12 mo"
    },
    wheelTirePackages: [
      {
        package: "Base / Luxury (18\" Square)",
        frontWheel: "18 x 8.0J ET45",
        rearWheel: "18 x 8.0J ET45",
        frontTire: "235/45R18 (94V)",
        rearTire: "235/45R18 (Square)",
        coldPressure: "33 / 35 psi"
      },
      {
        package: "F-Sport RWD (19\" Staggered)",
        frontWheel: "19 x 8.0J ET45",
        rearWheel: "19 x 9.0J ET60",
        frontTire: "235/40R19 (92Y)",
        rearTire: "265/35R19 (94Y)",
        coldPressure: "33 / 36 psi"
      },
      {
        package: "F-Sport AWD (19\" Square)",
        frontWheel: "19 x 8.0J ET45",
        rearWheel: "19 x 8.0J ET45",
        frontTire: "235/40R19 (92V)",
        rearTire: "235/40R19 (Square)",
        coldPressure: "33 / 35 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (8AT RWD / 6AT AWD)", spec: "Toyota ATF WS (drain & fill ~3–4 qt)", interval: "60,000 mi" },
      { item: "Rear / Front Differentials", spec: "Toyota LT 75W-85 GL-5", interval: "60,000 mi (30k mi severe)" },
      { item: "Brake Fluid & Coolant", spec: "DOT 3 · Toyota Super Long Life Pink", interval: "Brakes 30k mi / Coolant 100k mi" },
      { item: "Spark Plugs", spec: "Denso FK20HBR11 Iridium", interval: "60,000 mi" }
    ],
    serviceNotes: "Front F-Sport 2-piece rotors on RWD models are directional (left/right specific part numbers) and wear noticeably faster than standard GS pads. Keep the staggered RWD tires paired cleanly; AWD F-Sport runs a square 19x8\" setup."
  },
  {
    id: "2008-vw-r32",
    status: "past",
    year: 2008,
    name: "2008 Volkswagen R32",
    subtitle: "Mk5 R32 · 3.2L Narrow-Angle VR6 · 6-Spd DSG · 4MOTION",
    category: "car",
    image: "./pastCars/2008_vw_r32.jpg",
    wheelHardware: {
      torque: "89 lb-ft (120 Nm)",
      boltPattern: "5x112",
      fastener: "M14 x 1.5 R13 Ball Seat Bolts",
      centerBore: "57.1 mm",
      notes: "Torque clean and dry in a star pattern."
    },
    engineOil: {
      capacity: "5.8 qt (5.5 L) w/ filter",
      summerWeight: "5W-40 / 5W-30",
      winterWeight: "5W-40 / 0W-40",
      oemSpec: "VW 502 00 Full Synthetic",
      drainPlugTorque: "22 lb-ft (30 Nm) + crush washer",
      interval: "5,000–7,500 mi / 12 mo"
    },
    wheelTirePackages: [
      {
        package: "Standard 18\" Omanyt Alloy",
        frontWheel: "18 x 7.5J ET51",
        rearWheel: "18 x 7.5J ET51",
        frontTire: "225/40ZR18 (92Y) XL",
        rearTire: "225/40ZR18 (Square)",
        coldPressure: "38 / 38 psi"
      },
      {
        package: "Winter Fitment Reference (17\")",
        frontWheel: "17 x 7.0J ET50",
        rearWheel: "17 x 7.0J ET50",
        frontTire: "205/50R17 (93V) XL",
        rearTire: "205/50R17 (Square)",
        coldPressure: "36 / 36 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (DQ250 6-Spd DSG)", spec: "VW G 052 182 A2 (~5.2 L + filter)", interval: "40,000 mi" },
      { item: "Haldex Gen 2 AWD Coupling", spec: "Haldex Fluid + Cartridge Filter", interval: "20,000–40,000 mi" },
      { item: "Bevel Box & Rear Diff", spec: "75W-90 Synthetic Gear Oil", interval: "40,000–60,000 mi" },
      { item: "Brake Fluid & Coolant", spec: "DOT 4 · G12+/G13 Pink/Violet Coolant", interval: "Brakes 24 mo / Coolant 5 yr" }
    ],
    serviceNotes: "Stay disciplined on the 40k DSG and Haldex fluid + filter services—Gen 2 Haldex actually has a replaceable paper cartridge filter. Listen for VR6 timing-chain rattle on cold start as mileage climbs past 100k."
  },
  {
    id: "1999-ford-f350",
    status: "past",
    year: 1999,
    name: "1999 Ford F350",
    subtitle: "Super Duty SRW 4x4 · 7.3L Powerstroke Diesel (6.8L V10 ref)",
    category: "truck",
    image: "./pastCars/1999_ford_f350.jpg",
    wheelHardware: {
      torque: "150–165 lb-ft (203–224 Nm)",
      boltPattern: "8x170",
      fastener: "M14 x 2.0 Flat Washer Flange Nuts (SRW)",
      centerBore: "124.9 mm",
      notes: "1999–2002 Super Duty uses coarse M14x2.0 threads (2003+ switched to M14x1.5). Re-torque after 100 mi and 500 mi."
    },
    engineOil: {
      capacity: "15.0 qt (14.2 L) w/ FL-1995 filter (7.3L)",
      summerWeight: "15W-40",
      winterWeight: "5W-40 / 10W-30 (cold starts)",
      oemSpec: "API CI-4 / CK-4 Diesel Oil (Rotella T4/T6)",
      drainPlugTorque: "22–28 lb-ft (check thread condition)",
      interval: "5,000 mi (HEUI injectors love clean oil)"
    },
    wheelTirePackages: [
      {
        package: "Standard SRW Steel / Forged Aluminum (16\")",
        frontWheel: "16 x 7.0J ET6",
        rearWheel: "16 x 7.0J ET6",
        frontTire: "LT235/85R16E · LT265/75R16E",
        rearTire: "Square",
        coldPressure: "55–65 / 70–80 psi (per placard/load)"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (4R100 4AT / ZF6 6MT)", spec: "Mercon V (4R100 ~17 qt total; ZF6 ~5.8 qt)", interval: "30,000–50,000 mi" },
      { item: "Transfer Case (NV271/NV273)", spec: "Mercon / Mercon V (~2.0 qt)", interval: "50,000 mi" },
      { item: "Front / Rear Axles (Dana 50/60 + Sterling)", spec: "75W-140 Synthetic rear · 75W-90/80W-90 front", interval: "50,000 mi" },
      { item: "Fuel Filter & Coolant", spec: "Motorcraft FD-4596 bowl filter · Gold ELC/DCA4", interval: "Fuel 15k mi / Test SCA additive yearly" }
    ],
    serviceNotes: "7.3L Powerstroke runs HEUI injectors powered by high-pressure engine oil—5W-40 synthetic dramatically eases winter cold starts and reduces romps. Fill the massive new FL-1995 filter partway with oil before spinning on, and use a 16+ qt drain pan!"
  },
  {
    id: "2004-subaru-forester-xt",
    status: "past",
    year: 2004,
    name: "2004 Subaru Forester XT",
    subtitle: "SG · 2.5L Turbocharged Flat-4 (EJ255) · AWD",
    category: "suv",
    image: "./pastCars/2004_subaru_foresterxt.jpg",
    wheelHardware: {
      torque: "68 lb-ft (92 Nm) [65–72 range]",
      boltPattern: "5x100",
      fastener: "M12 x 1.25 60° Conical Nuts",
      centerBore: "56.1 mm",
      notes: "Subaru M12x1.25 studs strip easily with impacts—always start by hand and torque gently to ~68–72 lb-ft."
    },
    engineOil: {
      capacity: "4.2 qt (4.0 L) w/ filter",
      summerWeight: "5W-30 (5W-40 / 10W-30 turbo option)",
      winterWeight: "5W-30",
      oemSpec: "API SL/SM+ Full Synthetic · Subaru Blue/Tokyo Roki",
      drainPlugTorque: "32 lb-ft (44 Nm) + new crush gasket",
      interval: "3,000–3,750 mi (turboEJ best practice)"
    },
    wheelTirePackages: [
      {
        package: "XT Standard 16\" 5-Spoke Alloy",
        frontWheel: "16 x 6.5J ET48",
        rearWheel: "16 x 6.5J ET48",
        frontTire: "215/60R16 (94V)",
        rearTire: "215/60R16 (Square)",
        coldPressure: "32 / 29 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (5MT / 4EAT)", spec: "75W-90 GL-5 (Extra-S / Motul) · ATF HP/Dexron III", interval: "30,000 mi" },
      { item: "Rear Differential", spec: "75W-90 GL-5 (~0.8 qt)", interval: "30,000 mi" },
      { item: "Timing Belt & Water Pump", spec: "OEM/Aisin Belt, Tensioner, Idlers & Pump", interval: "105,000 mi / 7–8 yr (interference!)" },
      { item: "Coolant & Brake Fluid", spec: "Subaru Green + Conditioner · DOT 3/4", interval: "Coolant 30k–60k / Brakes 24 mo" }
    ],
    serviceNotes: "The EJ255 turbo oil banjo-bolt screens (especially turbo feed line) can clog if oil changes are stretched—stick to 3,000–3,750 mi intervals with quality synthetic 5W-30/5W-40. Keep all 4 tires within 2/32\" tread depth to protect the AWD center differential."
  },
  {
    id: "2002-lexus-is300",
    status: "past",
    year: 2002,
    name: "2002 Lexus IS300",
    subtitle: "XE10 · 3.0L 2JZ-GE Inline-6 · RWD Sedan",
    category: "car",
    image: "./pastCars/2002_lexus_is300.jpg",
    wheelHardware: {
      torque: "76 lb-ft (103 Nm)",
      boltPattern: "5x114.3 (5x4.5\")",
      fastener: "M12 x 1.5 Flat Mag-Shank Nuts",
      centerBore: "60.1 mm",
      notes: "OEM 16\"/17\" Lexus wheels use flat-washer shank nuts. Re-torque after 50–100 mi."
    },
    engineOil: {
      capacity: "5.7 qt (5.4 L) w/ filter",
      summerWeight: "5W-30 (10W-30 > 0°F)",
      winterWeight: "5W-30",
      oemSpec: "API SL/SM+ Full Synthetic · Toyota 90915-YZZD1",
      drainPlugTorque: "27 lb-ft (37 Nm) + crush gasket",
      interval: "5,000 mi / 6 mo"
    },
    wheelTirePackages: [
      {
        package: "Sport 17\" 5-Spoke Alloy",
        frontWheel: "17 x 7.0J ET50",
        rearWheel: "17 x 7.0J ET50",
        frontTire: "215/45ZR17 (87W)",
        rearTire: "215/45ZR17 (Square)",
        coldPressure: "33 / 33 psi"
      },
      {
        package: "All-Season / Touring 16\" Alloy",
        frontWheel: "16 x 6.5J ET50",
        rearWheel: "16 x 6.5J ET50",
        frontTire: "205/55R16 (89V)",
        rearTire: "205/55R16 (Square)",
        coldPressure: "33 / 33 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (A650E 5AT / W55 5MT)", spec: "Toyota ATF T-IV (AT) · 75W-90 GL-4 (MT)", interval: "30,000–60,000 mi" },
      { item: "Rear Differential (Torsen/Open)", spec: "75W-90 Synthetic GL-5 (~1.1 qt)", interval: "30,000–60,000 mi" },
      { item: "Timing Belt & Water Pump", spec: "OEM/Aisin Timing Kit + Cam/Crank Seals", interval: "90,000 mi / 7–9 yr" },
      { item: "Coolant & Brake Fluid", spec: "Toyota Red Long-Life · DOT 3", interval: "Brakes 24–36 mo" }
    ],
    serviceNotes: "Front lower ball joints are a known wear item on XE10 IS300s—inspect for play at every oil change and replace strictly with OEM Toyota parts. Watch for weeping cam seals and valve cover gaskets during timing belt service."
  },
  {
    id: "2000-suzuki-gs500",
    status: "past",
    year: 2000,
    name: "2000 Suzuki GS500",
    subtitle: "487cc Air-Cooled Parallel-Twin · 6-Speed Motorcycle",
    category: "motorcycle",
    image: "./pastCars/2000_suzuki_gs500.jpg",
    wheelHardware: {
      rearAxleTorque: "54 lb-ft (73 Nm) [47–58 pinned · 43–70 self-lock]",
      frontAxleTorque: "47 lb-ft (65 Nm) [36–58 pinned nut]",
      pinchBoltTorque: "16 lb-ft (22 Nm) fork holder bolts",
      chainSpec: "520 O-Ring · 110 Links · 16/39T · 20–30 mm slack",
      notes: "Always install a new cotter pin if equipped with a castellated axle nut. Check wheel alignment notches on both swingarm sides."
    },
    engineOil: {
      capacity: "3.1 qt (2.9 L) w/ filter · 2.7 qt oil only",
      summerWeight: "10W-40 (20W-50 hot climates)",
      winterWeight: "10W-40 (10W-30 cold)",
      oemSpec: "JASO MA 4-Stroke Motorcycle Oil (wet clutch safe)",
      drainPlugTorque: "17 lb-ft (23 Nm) + crush washer",
      interval: "3,500–4,000 mi / 12 mo"
    },
    wheelTirePackages: [
      {
        package: "OEM 17\" Cast 3-Spoke Wheels",
        frontWheel: "17 x 3.00\"",
        rearWheel: "17 x 3.50\"",
        frontTire: "110/70-17 (54H)",
        rearTire: "130/70-17 (62H)",
        coldPressure: "33 / 36 psi (Solo) · 33 / 41 psi (2-Up)"
      }
    ],
    fluidsAndService: [
      { item: "Brake Fluid (Front & Rear)", spec: "DOT 4 Motorcycle Brake Fluid", interval: "Every 24 mo" },
      { item: "Fork Oil", spec: "SAE 10W Fork Oil (382 ml/leg)", interval: "Every 12,000 mi / 2 yr" },
      { item: "Valve Clearance Check", spec: "Shim-over-bucket · In/Ex 0.03–0.08 mm", interval: "Every 4,000–7,500 mi" },
      { item: "Spark Plugs & Chain Service", spec: "NGK DPR8EA-9 (2x) · Clean/lube 520 chain", interval: "Plugs 7,500 mi / Chain 400 mi" }
    ],
    serviceNotes: "Air-cooled twin—strictly check oil level regularly (especially after highway rides) on the centerstand with the dipstick resting on threads, NOT screwed in. Never use automotive 'Energy Conserving' oil or the wet clutch will slip."
  },
  {
    id: "2006-mitsubishi-evo-9",
    status: "past",
    year: 2006,
    name: "2006 Mitsubishi Evo 9",
    subtitle: "Evo IX (CT9A) · 2.0L 4G63T MIVEC Turbo I4 · AWD",
    category: "car",
    image: "./pastCars/2006_mitsubishi_evo.jpg",
    wheelHardware: {
      torque: "73–80 lb-ft (98–108 Nm)",
      boltPattern: "5x114.3 (5x4.5\")",
      fastener: "M12 x 1.5 Flat Mag-Shank Nuts (OEM)",
      centerBore: "67.1 mm",
      notes: "Stock Enkei and MR BBS forged wheels both require flat-washer mag-shank lug nuts—never conical."
    },
    engineOil: {
      capacity: "4.8 qt (4.5 L) w/ filter",
      summerWeight: "10W-30 (5W-40/10W-40 modified)",
      winterWeight: "5W-30",
      oemSpec: "API SM/SL+ Full Synthetic (Mobil 1 / Red Line)",
      drainPlugTorque: "29 lb-ft (39 Nm) + crush washer",
      interval: "3,000 mi / 6 mo"
    },
    wheelTirePackages: [
      {
        package: "OEM Enkei 17\" / MR Forged BBS 17\"",
        frontWheel: "17 x 8.0J ET38",
        rearWheel: "17 x 8.0J ET38",
        frontTire: "235/45WR17",
        rearTire: "235/45WR17 (Square)",
        coldPressure: "32 / 29 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (5MT / MR 6MT)", spec: "DiaQueen 75W-85 GL-4 (5MT) · 75W-85 GL-4 (6MT)", interval: "30,000 mi (15k mi severe)" },
      { item: "Transfer Case & Rear Diff", spec: "DiaQueen LSD Gear Oil SAE 90 GL-5 (0.58 qt each)", interval: "15,000–30,000 mi" },
      { item: "ACD Hydraulic Pump", spec: "DiaQueen ATF SP-III", interval: "Inspect/bleed yearly" },
      { item: "Timing Belt & Water Pump", spec: "OEM timing belt, balance belt, tensioner & pulleys", interval: "60,000 mi / 5 yr" }
    ],
    serviceNotes: "Same CT9A drivetrain sensitivities as the Evo VIII: always use hypoid LSD oil in the tiny transfer case and rear diff, monitor oil level closely after track sessions, and keep timing/balance belt changes on schedule (interference MIVEC head)."
  },
  {
    id: "2006-yamaha-r6",
    status: "past",
    year: 2006,
    name: "2006 Yamaha R6",
    subtitle: "YZF-R6 (2C0) · 599cc DOHC Inline-4 · Supersport Motorcycle",
    category: "motorcycle",
    image: "./pastCars/2006_yamaha_r6.jpg",
    wheelHardware: {
      rearAxleTorque: "80 lb-ft (110 Nm)",
      frontAxleTorque: "52 lb-ft (72 Nm)",
      pinchBoltTorque: "17 lb-ft (23 Nm) front axle pinch bolts",
      chainSpec: "525 O-Ring · 114 Links · 16/45T · 30–40 mm slack",
      notes: "Torque front caliper bolts to 29 lb-ft (40 Nm). Check chain slack on sidestand at tightest spot."
    },
    engineOil: {
      capacity: "2.75 qt (2.6 L) w/ filter · 2.5 qt oil only",
      summerWeight: "10W-40 (20W-40 hot climates)",
      winterWeight: "10W-40 (10W-30 cold)",
      oemSpec: "Yamalube / JASO MA 4-Stroke Motorcycle Oil",
      drainPlugTorque: "31 lb-ft (43 Nm) + crush washer",
      interval: "4,000 mi / 12 mo (track: every 1–2 events)"
    },
    wheelTirePackages: [
      {
        package: "OEM 17\" Cast 5-Spoke Wheels",
        frontWheel: "17 x 3.50\"",
        rearWheel: "17 x 5.50\"",
        frontTire: "120/70ZR17M/C (58W)",
        rearTire: "180/55ZR17M/C (73W)",
        coldPressure: "36 / 42 psi (Street) · Lower per track tire spec"
      }
    ],
    fluidsAndService: [
      { item: "Brake Fluid (Front & Rear)", spec: "DOT 4 Motorcycle Brake Fluid", interval: "Every 24 mo (annual if tracked)" },
      { item: "Coolant", spec: "Yamaha Coolant (Water + Water Wetter for track)", interval: "Every 3 yr" },
      { item: "Fork Oil", spec: "Yamaha Suspension Oil 01 / 5W", interval: "Every 12,000–16,000 mi / 2 yr" },
      { item: "Valve Clearance Check", spec: "Intake 0.11–0.20 mm · Exhaust 0.22–0.27 mm", interval: "Every 26,600 mi (42,000 km)" },
      { item: "Spark Plugs", spec: "NGK CR10EK (4x)", interval: "Every 8,000 mi" }
    ],
    serviceNotes: "The 2006 2C0 R6 introduced ride-by-wire (YCC-T) and a ~16k rpm redline—always torque the oil filter properly (12 lb-ft / 17 Nm) and safety-wire drain/fill plugs if heading to track days. Inspect fork seals for weeping and keep rear axle nut pinned/torqued to 80 lb-ft."
  },
  {
    id: "2014-jeep-wrangler",
    status: "past",
    year: 2014,
    name: "2014 Jeep Wrangler",
    subtitle: "JK Unlimited (JKU) · 3.6L Pentastar V6 · 4x4",
    category: "suv",
    image: "./pastCars/2014_jeep_wrangler.jpg",
    wheelHardware: {
      torque: "95 lb-ft (129 Nm) [early JK 95; 2012+ often 100–130 ref]",
      boltPattern: "5x127 (5x5\")",
      fastener: "1/2\"-20 UNF 60° Conical Nuts",
      centerBore: "71.5 mm",
      notes: "Torque in a star pattern and verify door manual (Chrysler updated later JKs to 130 lb-ft; 2014 owner's manual lists 130 lb-ft max / 100–130 lb-ft)."
    },
    engineOil: {
      capacity: "6.0 qt (5.7 L) w/ filter",
      summerWeight: "5W-20",
      winterWeight: "5W-20",
      oemSpec: "MS-6395 Full Synthetic · Mopar MO-349 cartridge",
      drainPlugTorque: "20 lb-ft (27 Nm)",
      interval: "5,000–7,500 mi (OLM max 10k mi)"
    },
    wheelTirePackages: [
      {
        package: "Sport Standard (16\" Steel)",
        frontWheel: "16 x 7.0J ET44.45",
        rearWheel: "16 x 7.0J ET44.45",
        frontTire: "225/75R16 · 245/75R16",
        rearTire: "Square",
        coldPressure: "37 / 37 psi"
      },
      {
        package: "Sport S / Rubicon (17\" Alloy)",
        frontWheel: "17 x 7.5J ET44.45",
        rearWheel: "17 x 7.5J ET44.45",
        frontTire: "255/75R17 (SRA / BFG KM)",
        rearTire: "Square",
        coldPressure: "37 / 37 psi"
      },
      {
        package: "Sahara (18\" Alloy)",
        frontWheel: "18 x 7.5J ET44.45",
        rearWheel: "18 x 7.5J ET44.45",
        frontTire: "255/70R18",
        rearTire: "255/70R18 (Square)",
        coldPressure: "35–37 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (W5A580 5AT / NSG370 6MT)", spec: "ATF+4 (5AT) · Mopar Synchromesh (6MT)", interval: "60,000 mi severe / 100,000 mi normal" },
      { item: "Transfer Case (NV241)", spec: "ATF+4 (~2.0 qt)", interval: "60,000 mi" },
      { item: "Front / Rear Axles (Dana 30/44)", spec: "80W-90 (or 75W-140 towing/rear LSD)", interval: "30,000–50,000 mi (earlier if submerged)" },
      { item: "Coolant & Spark Plugs", spec: "Mopar OAT Purple (MS-12106) · Champion Plugs", interval: "Coolant 10 yr / Plugs 100k mi" }
    ],
    serviceNotes: "Never mix older HOAT orange coolant with 2013+ Pentastar OAT purple coolant (it gels). Inspect the plastic oil filter housing/cooler in the valley for pooling oil—a common JK 3.6L leak—and rotate the tailgate spare into a 5-tire rotation every 5,000 mi."
  },
  {
    id: "2005-chevy-malibu",
    status: "past",
    year: 2005,
    name: "2005 Chevy Malibu",
    subtitle: "6th Gen Sedan · 2.2L Ecotec I4 / 3.5L LX9 V6",
    category: "car",
    image: "./pastCars/2005_chevy_malibu.jpg",
    wheelHardware: {
      torque: "100 lb-ft (136 Nm)",
      boltPattern: "5x110",
      fastener: "M12 x 1.5 60° Conical Nuts",
      centerBore: "65.1 mm",
      notes: "Torque in a star pattern. Re-check after 50–100 mi."
    },
    engineOil: {
      capacity: "5.0 qt (2.2L) / 4.0 qt (3.5L) w/ filter",
      summerWeight: "5W-30",
      winterWeight: "5W-30",
      oemSpec: "API SL/SM+ (modern dexos1 5W-30 ok)",
      drainPlugTorque: "18 lb-ft (25 Nm)",
      interval: "5,000 mi / Oil Life Monitor"
    },
    wheelTirePackages: [
      {
        package: "Base Steel Wheel (15\")",
        frontWheel: "15 x 6.0J ET42",
        rearWheel: "15 x 6.0J ET42",
        frontTire: "205/65R15",
        rearTire: "205/65R15 (Square)",
        coldPressure: "30 / 30 psi"
      },
      {
        package: "LS / LT Alloy Wheel (16\")",
        frontWheel: "16 x 6.5J ET38",
        rearWheel: "16 x 6.5J ET38",
        frontTire: "215/60R16",
        rearTire: "215/60R16 (Square)",
        coldPressure: "30 / 30 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (4T40E / 4T45E 4AT)", spec: "Dexron III / Dexron VI (~7 qt pan drop)", interval: "50,000–100,000 mi" },
      { item: "Engine Coolant", spec: "Dex-Cool Orange (50/50 mix)", interval: "5 yr / 150,000 mi" },
      { item: "Brake Fluid", spec: "DOT 3 Brake Fluid", interval: "Every 3 yr" },
      { item: "Spark Plugs", spec: "ACDelco Iridium OEM", interval: "100,000 mi" }
    ],
    serviceNotes: "This generation uses electric power steering (EPS)—no PS fluid to maintain. Note the differing oil capacities between the 2.2L Ecotec (5.0 qt) and 3.5L V6 (4.0 qt)."
  },
  {
    id: "2013-hyundai-genesis-coupe",
    status: "past",
    year: 2013,
    name: "2013 Hyundai Genesis Coupe",
    subtitle: "BK2 · 2.0T R-Spec Turbo I4 (3.8L V6 ref included)",
    category: "car",
    image: "./pastCars/2013_hyundai_genesis.jpg",
    wheelHardware: {
      torque: "75 lb-ft (102 Nm) [65–79 range]",
      boltPattern: "5x114.3 (5x4.5\")",
      fastener: "M12 x 1.5 60° Conical Nuts",
      centerBore: "67.1 mm",
      notes: "Torque gently by hand in a star pattern; avoid impact guns on alloy seats."
    },
    engineOil: {
      capacity: "5.6 qt (5.3 L) w/ filter (2.0T / 3.8L ~5.5–5.8 qt)",
      summerWeight: "5W-30 / 5W-40",
      winterWeight: "5W-30",
      oemSpec: "API SN/SP Full Synthetic · Hyundai OEM Filter",
      drainPlugTorque: "25–30 lb-ft + crush washer",
      interval: "3,750–5,000 mi (turbo severe)"
    },
    wheelTirePackages: [
      {
        package: "Base / Premium 18\" Staggered",
        frontWheel: "18 x 7.5J ET34",
        rearWheel: "18 x 8.0J ET34",
        frontTire: "225/45VR18",
        rearTire: "245/45VR18",
        coldPressure: "32 / 32 psi"
      },
      {
        package: "R-Spec / Track 19\" Staggered (Brembo)",
        frontWheel: "19 x 8.0J ET34",
        rearWheel: "19 x 8.5J ET34",
        frontTire: "225/40YR19",
        rearTire: "245/40YR19",
        coldPressure: "32 / 32 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (6MT / 8AT)", spec: "75W-85 GL-4 (Red Line MT-85) · SP-IV-RR (8AT)", interval: "30,000–60,000 mi" },
      { item: "Rear Differential (Torsen LSD)", spec: "75W-90 Synthetic GL-5 (~1.5 qt)", interval: "30,000–60,000 mi" },
      { item: "Brake & Clutch Fluid", spec: "DOT 3 / DOT 4", interval: "Every 24 mo" },
      { item: "Coolant & Spark Plugs", spec: "Hyundai Green/Blue HOAT · NGK Iridium", interval: "Plugs 30k–45k mi (2.0T)" }
    ],
    serviceNotes: "BK2 2.0T runs hotter under boost—stick to 3,750 mi synthetic oil changes and OEM Hyundai oil filters (aftermarket valves can cause dry-start rattle). Upgrading the 6MT fill to Red Line MT-85 noticeably smooths cold 2nd-gear shifts."
  },
  {
    id: "1997-vw-cabrio",
    status: "past",
    year: 1997,
    name: "1997 Volkswagen Cabrio",
    subtitle: "Mk3 Golf Cabrio · 2.0L ABA SOHC I4 · FWD Convertible",
    category: "car",
    image: "./pastCars/1997_vw_cabrio.jpg",
    wheelHardware: {
      torque: "81 lb-ft (110 Nm)",
      boltPattern: "4x100",
      fastener: "M12 x 1.5 R12 Ball Seat Bolts",
      centerBore: "57.1 mm",
      notes: "Use OEM ball-seat bolts on factory VW wheels. Avoid lubricating threads."
    },
    engineOil: {
      capacity: "4.2 qt (4.0 L) w/ filter",
      summerWeight: "10W-40 / 5W-40",
      winterWeight: "5W-30 / 5W-40",
      oemSpec: "VW 502 00 / API SJ+ (5W-40 Euro synth preferred)",
      drainPlugTorque: "22 lb-ft (30 Nm) + crush ring",
      interval: "5,000 mi / 12 mo"
    },
    wheelTirePackages: [
      {
        package: "Base Steel / Alloy (14\")",
        frontWheel: "14 x 6.0J ET45",
        rearWheel: "14 x 6.0J ET45",
        frontTire: "195/60R14 (86H)",
        rearTire: "195/60R14 (Square)",
        coldPressure: "30 / 30 psi"
      },
      {
        package: "Highline / Optional Alloy (15\")",
        frontWheel: "15 x 6.0J ET45",
        rearWheel: "15 x 6.0J ET45",
        frontTire: "195/50R15 (82H)",
        rearTire: "195/50R15 (Square)",
        coldPressure: "32 / 32 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (020 5MT / 01M 4AT)", spec: "75W-90 GL-4 (Red Line MT-90) · VW G 052 162 (AT)", interval: "40,000–60,000 mi" },
      { item: "Timing Belt & Water Pump", spec: "Timing belt, tensioner roller & metal-impeller pump", interval: "60,000 mi / 6 yr" },
      { item: "Coolant & Brake Fluid", spec: "G11/G12+ Pink/Violet · DOT 4", interval: "Brakes 24 mo / Coolant 4–5 yr" },
      { item: "Power Steering", spec: "Pentosin CHF 11S (green cap)", interval: "Inspect / flush per age" }
    ],
    serviceNotes: "The 2.0L ABA is famously durable (non-interference belt, though age-related breaks still strand you). Don't put standard red ATF into the green-cap power steering reservoir—it strictly requires Pentosin CHF 11S."
  },
  {
    id: "2004-infiniti-g35",
    status: "past",
    year: 2004,
    name: "2004 Infiniti G35",
    subtitle: "V35 Coupe · 3.5L VQ35DE V6 · RWD",
    category: "car",
    image: "./pastCars/2004_infiniti_g35.jpg",
    wheelHardware: {
      torque: "80 lb-ft (108 Nm)",
      boltPattern: "5x114.3 (5x4.5\")",
      fastener: "M12 x 1.25 60° Conical Nuts",
      centerBore: "66.1 mm",
      notes: "Fine M12x1.25 thread pitch—start by hand and torque to 80 lb-ft."
    },
    engineOil: {
      capacity: "5.0 qt (4.7 L) w/ filter",
      summerWeight: "5W-30 / 10W-30",
      winterWeight: "5W-30",
      oemSpec: "API SL/SM+ Full Synthetic",
      drainPlugTorque: "25 lb-ft (34 Nm) + copper crush washer",
      interval: "3,750–5,000 mi"
    },
    wheelTirePackages: [
      {
        package: "Base 17\" Staggered (non-Brembo)",
        frontWheel: "17 x 7.5J ET30",
        rearWheel: "17 x 8.0J ET33",
        frontTire: "225/50VR17",
        rearTire: "235/50VR17",
        coldPressure: "35 / 35 psi"
      },
      {
        package: "Sport / Brembo 18\" (2003–2004)",
        frontWheel: "18 x 8.0J ET30",
        rearWheel: "18 x 8.0J ET30",
        frontTire: "225/45WR18",
        rearTire: "245/45WR18",
        coldPressure: "35 / 35 psi"
      },
      {
        package: "Rays Forged 19\" Upgrade (2005–2007 OEM Ref)",
        frontWheel: "19 x 8.0J ET30",
        rearWheel: "19 x 8.5J ET33",
        frontTire: "225/40YR19",
        rearTire: "245/40YR19",
        coldPressure: "35 / 35 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (6MT / 5AT)", spec: "75W-85 GL-4 (MT) · Nissan Matic-J/S (AT)", interval: "30,000–50,000 mi" },
      { item: "Rear Differential", spec: "80W-90 / 75W-90 GL-5 (~1.5 qt)", interval: "30,000 mi" },
      { item: "Brake Fluid & Coolant", spec: "DOT 3 / DOT 4 · Nissan Green/Blue", interval: "Brakes 24 mo" }
    ],
    serviceNotes: "Same V35 platform as the 2003 G35 Coupe: check VQ35 oil level frequently, watch front compression-rod bushings and wheel bearings, and stick strictly to GL-4 oil if equipped with the 6-speed manual."
  },
  {
    id: "1989-honda-civic",
    status: "past",
    year: 1989,
    name: "1989 Honda Civic",
    subtitle: "EF 3-Door Hatchback · 1.5L D15B2 / 1.6L D16A6 I4",
    category: "car",
    image: "./pastCars/1989_honda_civic.jpg",
    wheelHardware: {
      torque: "80 lb-ft (108 Nm)",
      boltPattern: "4x100",
      fastener: "M12 x 1.5 Radius/Ball Seat Nuts (OEM)",
      centerBore: "56.1 mm",
      notes: "OEM Honda wheels use R12 ball-seat lug nuts; aftermarket wheels usually need 60° conical nuts."
    },
    engineOil: {
      capacity: "3.7 qt (3.5 L) w/ filter",
      summerWeight: "10W-30 (or 5W-30)",
      winterWeight: "5W-30",
      oemSpec: "API SG/SH+ (modern SN/SP ok; 10W-30 classic)",
      drainPlugTorque: "29 lb-ft (39 Nm) + crush washer",
      interval: "3,000–5,000 mi"
    },
    wheelTirePackages: [
      {
        package: "STD / DX Steel (13\")",
        frontWheel: "13 x 5.0J ET45",
        rearWheel: "13 x 5.0J ET45",
        frontTire: "175/70R13",
        rearTire: "175/70R13 (Square)",
        coldPressure: "29 / 29 psi"
      },
      {
        package: "Si Hatchback (14\")",
        frontWheel: "14 x 5.0J ET45",
        rearWheel: "14 x 5.0J ET45",
        frontTire: "185/60R14",
        rearTire: "185/60R14 (Square)",
        coldPressure: "29 / 29 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (4MT/5MT Cable)", spec: "Honda MTF (or 10W-30 API SG temporary eq.)", interval: "30,000 mi" },
      { item: "Timing Belt & Water Pump", spec: "Belt, tensioner & pump (D-series)", interval: "60,000 mi / 6 yr" },
      { item: "Brake Fluid & Coolant", spec: "DOT 3 · Honda Type 2 Blue / Green", interval: "Brakes 24–36 mo" },
      { item: "Valve Lash Adjustment", spec: "In 0.18–0.22 mm · Ex 0.23–0.27 mm (cold)", interval: "Every 30,000 mi" }
    ],
    serviceNotes: "Old-school Honda manual gearboxes use Honda MTF (~1.9 qt)—never put thick GL-5 hypoid gear oil inside. Keep trailing-arm bushings inspected and watch timing belt age on interference D15/D16 builds."
  },
  {
    id: "2006-toyota-prius",
    status: "past",
    year: 2006,
    name: "2006 Toyota Prius",
    subtitle: "XW20 (2nd Gen) · 1.5L 1NZ-FXE Hybrid Synergy Drive",
    category: "car",
    image: "./pastCars/2006_toyota_prius.jpg",
    wheelHardware: {
      torque: "76 lb-ft (103 Nm)",
      boltPattern: "5x100",
      fastener: "M12 x 1.5 Flat Mag-Shank Nuts",
      centerBore: "54.1 mm",
      notes: "Torque in a star pattern to 76 lb-ft to avoid warping the front rotors."
    },
    engineOil: {
      capacity: "3.9 qt (3.7 L) w/ filter",
      summerWeight: "5W-30",
      winterWeight: "5W-30",
      oemSpec: "API SL/SM+ Full Synthetic · Toyota 90915-YZZF2",
      drainPlugTorque: "27 lb-ft (37 Nm) + crush gasket",
      interval: "5,000 mi / 6 mo"
    },
    wheelTirePackages: [
      {
        package: "Standard 15\" Alloy (w/ trim rings)",
        frontWheel: "15 x 6.0J ET45",
        rearWheel: "15 x 6.0J ET45",
        frontTire: "185/65R15 (86S)",
        rearTire: "185/65R15 (Square)",
        coldPressure: "35 / 33 psi"
      },
      {
        package: "Touring Package 16\" Alloy",
        frontWheel: "16 x 6.0J ET45",
        rearWheel: "16 x 6.0J ET45",
        frontTire: "195/55R16 (86V)",
        rearTire: "195/55R16 (Square)",
        coldPressure: "35 / 33 psi"
      }
    ],
    fluidsAndService: [
      { item: "Hybrid Transaxle (eCVT)", spec: "Toyota ATF WS (~3.8 qt drain & fill)", interval: "60,000–90,000 mi" },
      { item: "Engine & Inverter Coolant", spec: "Toyota Super Long Life Pink (2 separate loops)", interval: "100,000 mi initial, then 50k mi" },
      { item: "Brake Fluid", spec: "DOT 3 Brake Fluid (Techstream bleed for ABS)", interval: "Every 36–60 mo" },
      { item: "Spark Plugs", spec: "NGK IFR5A11 / Denso SK16R11 Iridium", interval: "120,000 mi" }
    ],
    serviceNotes: "Gen 2 Prius is bulletproof—avoid overfilling past 3.9 qt (can soak the MAF/throttle body on start). Keep the HV battery cooling fan intake grate on the rear seat side bolster free of dust and pet hair. Keep the inverter coolant pump healthy (check for turbulence in the reservoir when Ready)."
  },
  {
    id: "1994-chevy-corsica",
    status: "past",
    year: 1994,
    name: "1994 Chevy Corsica",
    subtitle: "L-Body Sedan · 2.2L OHV I4 / 3.1L V6 · FWD",
    category: "car",
    image: "./pastCars/1994_chevy_corsica.jpg",
    wheelHardware: {
      torque: "100 lb-ft (136 Nm)",
      boltPattern: "5x100",
      fastener: "M12 x 1.5 60° Conical Nuts",
      centerBore: "57.1 mm",
      notes: "Re-torque in a star pattern after 50–100 mi."
    },
    engineOil: {
      capacity: "4.0 qt (2.2L) / 4.5 qt (3.1L) w/ filter",
      summerWeight: "5W-30 (10W-30 > 0°F)",
      winterWeight: "5W-30",
      oemSpec: "API SH/SJ+ Conventional or Synthetic",
      drainPlugTorque: "18 lb-ft (25 Nm)",
      interval: "3,000–5,000 mi"
    },
    wheelTirePackages: [
      {
        package: "Base Steel Wheel (14\")",
        frontWheel: "14 x 5.5J ET42",
        rearWheel: "14 x 5.5J ET42",
        frontTire: "185/75R14 · 195/70R14",
        rearTire: "Square",
        coldPressure: "35 / 35 psi"
      },
      {
        package: "Sport / Handling Option (15\")",
        frontWheel: "15 x 6.0J ET42",
        rearWheel: "15 x 6.0J ET42",
        frontTire: "205/60R15",
        rearTire: "205/60R15 (Square)",
        coldPressure: "30–35 psi"
      }
    ],
    fluidsAndService: [
      { item: "Transmission (3T40/4T60E AT · 5MT)", spec: "Dexron III / Dexron VI (AT) · Synchromesh (MT)", interval: "50,000 mi" },
      { item: "Engine Coolant", spec: "Traditional Green Ethylene Glycol", interval: "2 yr / 30,000 mi" },
      { item: "Brake Fluid & Power Steering", spec: "DOT 3 · GM Power Steering Fluid", interval: "Inspect annually" },
      { item: "Spark Plugs", spec: "ACDelco OEM Copper/Platinum", interval: "30,000–60,000 mi" }
    ],
    serviceNotes: "Old-school GM commuter simplicity—note the 3.1L V6 holds half a quart more than the 2.2L I4. Watch lower intake manifold gaskets on 3.1L V6 builds for coolant seepage and keep the traditional green coolant fresh."
  }
];
