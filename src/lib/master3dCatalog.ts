import { MASTER_SEED_GROUPS } from './master3dCatalogData';
import type {
  AcademicLevel,
  CurriculumTag,
  DifficultyLevel,
  Master3DDisciplineId,
  Master3DDisciplineMeta,
  Master3DModel,
  Master3DPart,
  ModelQueueJob,
  SimulationArchetype,
} from '../types/masterModelLibrary';
import { PIPELINE_15_STEPS } from '../types/masterModelLibrary';

export const MASTER_DISCIPLINES: Master3DDisciplineMeta[] = [
  {
    id: 'biology_anatomy',
    index: 1,
    name: 'Biology & Human Anatomy',
    shortName: 'Biology',
    description: 'Organs, cells, genetics, microbiology, botany, and comparative anatomy.',
    accentHex: '#A78BFA',
    defaultSimulation: 'biological_pulse',
    defaultCurricula: ['NCERT', 'CBSE', 'ICSE', 'Intermediate BiPC', 'University'],
    subcategories: ['Major Organ Systems', 'Cells, Microbes & Botany'],
  },
  {
    id: 'physics',
    index: 2,
    name: 'Physics',
    shortName: 'Physics',
    description: 'Electromagnetism, optics, waves, mechanics, fluids, thermal, and nuclear systems.',
    accentHex: '#818CF8',
    defaultSimulation: 'harmonic_wave',
    defaultCurricula: ['NCERT', 'CBSE', 'ICSE', 'State Boards', 'Intermediate MPC'],
    subcategories: ['Fields & Electromechanical', 'Light, Acoustics & Motion', 'Modern & Classical Energy'],
  },
  {
    id: 'chemistry',
    index: 3,
    name: 'Chemistry',
    shortName: 'Chemistry',
    description: 'Atoms, VSEPR molecules, polymers, biomolecules, crystal lattices, and lab rigs.',
    accentHex: '#38BDF8',
    defaultSimulation: 'mechanical_rotation',
    defaultCurricula: ['NCERT', 'CBSE', 'ICSE', 'Intermediate MPC', 'Intermediate BiPC'],
    subcategories: ['Inorganic & Organic Chemistry', 'Crystallography & Solids', 'Apparatus & Separation'],
  },
  {
    id: 'mathematics',
    index: 4,
    name: 'Mathematics & Geometry',
    shortName: 'Mathematics',
    description: 'Polyhedra, calculus surfaces, vectors, transformations, fractals, and topology.',
    accentHex: '#C084FC',
    defaultSimulation: 'mechanical_rotation',
    defaultCurricula: ['NCERT', 'CBSE', 'ICSE', 'Intermediate MPC', 'University'],
    subcategories: ['Euclidean & Platonic Geometry', 'Analytic Geometry', 'Advanced Visual Math'],
  },
  {
    id: 'astronomy_space',
    index: 5,
    name: 'Astronomy & Space Science',
    shortName: 'Astronomy',
    description: 'Planets, black holes, galaxies, spacecraft, rovers, telescopes, and orbital mechanics.',
    accentHex: '#60A5FA',
    defaultSimulation: 'orbital_mechanics',
    defaultCurricula: ['NCERT', 'CBSE', 'State Boards', 'University'],
    subcategories: ['Planets & Dwarf Worlds', 'Astrophysics & Phenomena', 'Stations, Telescopes & Rockets'],
  },
  {
    id: 'mechanical_eng',
    index: 6,
    name: 'Mechanical Engineering',
    shortName: 'Mechanical',
    description: 'Engines, gearboxes, bearings, machine tools, linkages, turbines, and fluid valves.',
    accentHex: '#94A3B8',
    defaultSimulation: 'engine_reciprocating',
    defaultCurricula: ['Engineering', 'University'],
    subcategories: ['Internal Combustion & Drives', 'Bearings, Tools & Conveyors', 'Kinematics & Structural Parts'],
  },
  {
    id: 'electrical_electronics',
    index: 7,
    name: 'Electrical & Electronics',
    shortName: 'Electronics',
    description: 'Arduino, ESP32, CPUs, sensors, motors, PCBs, relays, and RF modules.',
    accentHex: '#34D399',
    defaultSimulation: 'electronics_signal_flow',
    defaultCurricula: ['Intermediate MPC', 'Engineering', 'University'],
    subcategories: ['Boards, ICs & Storage', 'Instrumentation & Transducers', 'Actuators & Communications'],
  },
  {
    id: 'robotics_automation',
    index: 8,
    name: 'Robotics & Automation',
    shortName: 'Robotics',
    description: 'Humanoids, quadrupeds, arms, end effectors, LiDAR perception, and smart factories.',
    accentHex: '#FB923C',
    defaultSimulation: 'robotics_articulation',
    defaultCurricula: ['CBSE', 'Engineering', 'University'],
    subcategories: ['Platforms & Locomotion', 'Hands, Joints & Mechanisms', 'Automation & AI Control'],
  },
  {
    id: 'computer_science',
    index: 9,
    name: 'Computer Science & IT',
    shortName: 'CS & IT',
    description: 'CPU/GPU pipelines, networks, cloud clusters, cryptography, quantum gates, and AI models.',
    accentHex: '#A78BFA',
    defaultSimulation: 'electronics_signal_flow',
    defaultCurricula: ['CBSE', 'ICSE', 'Engineering', 'University'],
    subcategories: ['Computer Architecture', 'Topology & Security', 'Structures & Neural Systems'],
  },
  {
    id: 'civil_architecture',
    index: 10,
    name: 'Civil & Architecture',
    shortName: 'Civil & Arch',
    description: 'Bridges, dams, skyscrapers, rebar footings, MEP systems, and heavy construction rigs.',
    accentHex: '#CBD5E1',
    defaultSimulation: 'structural_load',
    defaultCurricula: ['Engineering', 'University'],
    subcategories: ['Infrastructure & Landmarks', 'Reinforcement & Seismic', 'MEP & Construction Equipment'],
  },
  {
    id: 'geography_earth',
    index: 11,
    name: 'Geography & Earth Science',
    shortName: 'Earth Science',
    description: 'Plate tectonics, volcanoes, weather systems, glaciers, soil horizons, and aquifers.',
    accentHex: '#2DD4BF',
    defaultSimulation: 'fluid_convection',
    defaultCurricula: ['NCERT', 'CBSE', 'ICSE', 'State Boards'],
    subcategories: ['Interior & Tectonics', 'Atmosphere & Cryosphere', 'Pedology & Hydrogeology'],
  },
  {
    id: 'agriculture_env',
    index: 12,
    name: 'Agriculture & Environment',
    shortName: 'Agri & Env',
    description: 'Precision farming, hydroponics, water treatment, renewable farms, and ecosystems.',
    accentHex: '#4ADE80',
    defaultSimulation: 'fluid_convection',
    defaultCurricula: ['NCERT', 'State Boards', 'University'],
    subcategories: ['Modern Precision Agriculture', 'Environmental Engineering', 'Biogeochemical Cycles'],
  },
  {
    id: 'transportation_auto',
    index: 13,
    name: 'Transportation & Automotive',
    shortName: 'Automotive',
    description: 'EVs, rail systems, aircraft, submarines, turbofans, drivetrains, and safety packs.',
    accentHex: '#F472B6',
    defaultSimulation: 'mechanical_rotation',
    defaultCurricula: ['Engineering', 'University'],
    subcategories: ['Road & Rail Mobility', 'Aircraft, Ships & Spacecraft', 'EV, Safety & Chassis'],
  },
  {
    id: 'medical_healthcare',
    index: 14,
    name: 'Medical & Healthcare Tech',
    shortName: 'Medical Tech',
    description: 'MRI/CT/X-ray imaging, prosthetics, implants, life support, and surgical instruments.',
    accentHex: '#FB7185',
    defaultSimulation: 'biological_pulse',
    defaultCurricula: ['Intermediate BiPC', 'University'],
    subcategories: ['Clinical Devices', 'Biomedical Engineering', 'Life Support & Teaching Models'],
  },
  {
    id: 'art_design_product',
    index: 15,
    name: 'Art, Design & Products',
    shortName: 'Product Design',
    description: 'Furniture, watches, cameras, appliances, packaging, jewelry, and kinetic sculpture.',
    accentHex: '#E879F9',
    defaultSimulation: 'mechanical_rotation',
    defaultCurricula: ['University', 'State Boards'],
    subcategories: ['Spatial & Industrial Form', 'Hardware Product Design', 'Form, Jewelry & Appliances'],
  },
  {
    id: 'history_archaeology',
    index: 16,
    name: 'History & Archaeology',
    shortName: 'Heritage',
    description: 'Indus Valley, heritage monuments, ancient instruments, manuscripts, and tools.',
    accentHex: '#FBBF24',
    defaultSimulation: 'static_inspect',
    defaultCurricula: ['NCERT', 'CBSE', 'ICSE', 'State Boards'],
    subcategories: ['World & Indian Heritage', 'Archaeology & Museums', 'Historical Astronomy & Tech'],
  },
  {
    id: 'defence_aerospace',
    index: 17,
    name: 'Defence & Aerospace',
    shortName: 'Aerospace',
    description: 'Airfoils, flight controls, radar, satellites, rocket stages, and flight simulators.',
    accentHex: '#60A5FA',
    defaultSimulation: 'mechanical_rotation',
    defaultCurricula: ['Engineering', 'University'],
    subcategories: ['Airframes & Control Surfaces', 'Avionics & Space Comms', 'Propulsion & Rocketry'],
  },
  {
    id: 'advanced_research',
    index: 18,
    name: 'Advanced Scientific Research',
    shortName: 'Research',
    description: 'Particle accelerators, fusion reactors, quantum cryo-stacks, nanotech, and SEM/TEM.',
    accentHex: '#C084FC',
    defaultSimulation: 'orbital_mechanics',
    defaultCurricula: ['University', 'Engineering'],
    subcategories: ['Frontier Physics', 'Condensed Matter & Chemistry', 'Metrology & Lab Systems'],
  },
];

export const MASTER_DISCIPLINE_MAP: Record<Master3DDisciplineId, Master3DDisciplineMeta> =
  MASTER_DISCIPLINES.reduce(
    (acc, d) => {
      acc[d.id] = d;
      return acc;
    },
    {} as Record<Master3DDisciplineId, Master3DDisciplineMeta>,
  );

export function slugifyModelName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
}

// Known exact/partial matches to existing built-in interactive 3D Labs
const BUILTIN_MATCHES: Array<{ match: RegExp; experimentId: string }> = [
  { match: /human heart/i, experimentId: 'bio_heart' },
  { match: /dna double helix/i, experimentId: 'bio_dna' },
  { match: /animal cell/i, experimentId: 'bio_animal_cell' },
  { match: /plant cell/i, experimentId: 'bio_plant_cell' },
  { match: /mitosis/i, experimentId: 'bio_mitosis' },
  { match: /photosynthesis/i, experimentId: 'bio_photosynthesis' },
  { match: /bohr atom/i, experimentId: 'chem_atom' },
  { match: /water molecule|methane|co2|benzene|ammonia/i, experimentId: 'chem_molecules' },
  { match: /titration/i, experimentId: 'chem_titration' },
  { match: /pv=nrt|gas law/i, experimentId: 'chem_gas_law' },
  { match: /projectile/i, experimentId: 'phys_projectile' },
  { match: /pendulum/i, experimentId: 'phys_pendulum' },
  { match: /friction|inclined plane/i, experimentId: 'phys_forces' },
  { match: /double-slit|wave interference/i, experimentId: 'phys_waves' },
  { match: /convex|concave|lens|optics/i, experimentId: 'phys_optics' },
  { match: /faraday|solenoid/i, experimentId: 'phys_electromagnetism' },
  { match: /free fall/i, experimentId: 'phys_freefall' },
  { match: /solar system/i, experimentId: 'astro_solar_system' },
  { match: /black hole/i, experimentId: 'astro_black_hole' },
  { match: /lunar|moon/i, experimentId: 'astro_lunar' },
  { match: /truss bridge/i, experimentId: 'eng_bridge' },
  { match: /gear/i, experimentId: 'eng_gears' },
  { match: /wind turbine/i, experimentId: 'eng_turbine' },
  { match: /breadboard/i, experimentId: 'elec_breadboard' },
  { match: /arduino uno/i, experimentId: 'elec_arduino_led' },
  { match: /ultrasonic|hc-sr04/i, experimentId: 'elec_ultrasonic' },
  { match: /rover/i, experimentId: 'robo_rover' },
  { match: /robot arm|6-axis articulated/i, experimentId: 'robo_arm' },
  { match: /sorting algorithm/i, experimentId: 'cs_sorting' },
  { match: /pathfinding|dijkstra|a\*/i, experimentId: 'cs_pathfinding' },
  { match: /earth internal|earth layers/i, experimentId: 'env_earth_layers' },
  { match: /water cycle/i, experimentId: 'env_water_cycle' },
  { match: /vector addition|cross product/i, experimentId: 'math_vectors' },
  { match: /riemann/i, experimentId: 'math_riemann' },
  { match: /multivariable|sin\(x\)/i, experimentId: 'math_surface' },
];

function buildScultaHint(name: string, discipline: Master3DDisciplineId): string | undefined {
  const lower = name.toLowerCase();
  if (/gear|transmission|differential|planetary|antikythera/.test(lower)) {
    return [
      'gear_ring = gear(24, m=1.8, h=10, bore=9) | mat("steel", color=(0.76,0.79,0.84), metallic=0.92, roughness=0.22)',
      'hub = pipe(9, 4, 15) | bevel("outer_rim", 0.8, 2) | mat("bronze", color=(0.82,0.62,0.34), metallic=0.90, roughness=0.28)',
    ].join('\n');
  }
  if (/flange|valve|nozzle|pipe|reactor|tokamak|chamber/.test(lower)) {
    return [
      'flange = pipe(26, 10, 7) | cut(cyl(2.3, 12), at=[(19,0,0),(9.5,16.45,0),(-9.5,16.45,0),(-19,0,0),(-9.5,-16.45,0),(9.5,-16.45,0)]) | mat("titanium", color=(0.66,0.69,0.74), metallic=0.92, roughness=0.24)',
      'riser = pipe(15, 10, 28) | move((0,0,17.55)) | mat("inconel", color=(0.50,0.52,0.56), metallic=0.90, roughness=0.28)',
      'manifold = pipe(19, 15.05, 7) | move((0,0,10.5)) | mat("copper", color=(0.82,0.48,0.30), metallic=0.94, roughness=0.22)',
    ].join('\n');
  }
  if (/sensor|arduino|esp32|raspberry|pcb|breadboard|relay|enclosure|controller|router/.test(lower)) {
    return [
      'housing = box(72, 48, 22) | shell(2.8, open_top=true) | cut(cyl(2.2, 26), at=[(-29,-17,0),(29,-17,0),(-29,17,0),(29,17,0)]) | mat("anodized_navy", color=(0.15,0.22,0.32), metallic=0.80, roughness=0.30)',
      'standoff_1 = pipe(3.2, 1.5, 10) | move((-23,-12,-3.1)) | mat("brass", color=(0.84,0.68,0.32), metallic=0.90, roughness=0.26)',
      'standoff_2 = pipe(3.2, 1.5, 10) | move((23,-12,-3.1)) | mat("brass", color=(0.84,0.68,0.32), metallic=0.90, roughness=0.26)',
      'standoff_3 = pipe(3.2, 1.5, 10) | move((-23,12,-3.1)) | mat("brass", color=(0.84,0.68,0.32), metallic=0.90, roughness=0.26)',
      'standoff_4 = pipe(3.2, 1.5, 10) | move((23,12,-3.1)) | mat("brass", color=(0.84,0.68,0.32), metallic=0.90, roughness=0.26)',
    ].join('\n');
  }
  if (/lens|prism|mirror|telescope|microscope|optic|laser|interferometer/.test(lower)) {
    return [
      'base = box(54, 38, 8) | bevel("vertical", 4, 3) | cut(cyl(2.6, 12), at=[(-19,0,0),(19,0,0)]) | mat("slate", color=(0.17,0.21,0.28), metallic=0.78, roughness=0.34)',
      'post = cyl(4.8, 40) | move((0,0,24.05)) | mat("chrome", color=(0.86,0.88,0.92), metallic=0.96, roughness=0.14)',
      'boss = box(14, 12, 7) | bevel("vertical", 1.5, 2) | move((0,0,47.6)) | mat("brass", color=(0.82,0.64,0.30), metallic=0.90, roughness=0.26)',
      'collar = pipe(11.5, 8.0, 10) | move((18.6,0,47.6)) | mat("cobalt", color=(0.20,0.38,0.68), metallic=0.72, roughness=0.28)',
    ].join('\n');
  }
  if (/distillation|titration|stand|burette|flask|electrolysis|burner/.test(lower)) {
    return [
      'base = box(72, 48, 8) | bevel("vertical", 4, 3) | mat("cast_iron", color=(0.16,0.18,0.22), metallic=0.72, roughness=0.42)',
      'rod = cyl(3.2, 58) | move((-24,0,33.05)) | mat("chrome", color=(0.86,0.88,0.92), metallic=0.96, roughness=0.14)',
      'bosshead = pipe(6.5, 3.25, 8) | move((-24,0,48)) | mat("brass", color=(0.82,0.64,0.30), metallic=0.90, roughness=0.26)',
      'arm = box(20, 6, 5) | move((-7.4,0,48)) | mat("brass", color=(0.82,0.64,0.30), metallic=0.90, roughness=0.26)',
      'ring = pipe(14.5, 10.5, 5.5) | move((17.2,0,48)) | mat("steel", color=(0.70,0.74,0.78), metallic=0.90, roughness=0.24)',
    ].join('\n');
  }
  if (
    discipline === 'mechanical_eng' ||
    discipline === 'robotics_automation' ||
    discipline === 'defence_aerospace' ||
    discipline === 'mathematics'
  ) {
    return [
      'plate = box(58, 34, 6) | bevel("vertical", 4, 3) | cut(cyl(3.0, 12), at=[(-20,0,0),(20,0,0)]) | mat("aluminum", color=(0.76,0.80,0.85), metallic=0.88, roughness=0.24)',
      'wall = box(9, 34, 32) | move((0,0,19.05)) | mat("aluminum", color=(0.70,0.74,0.80), metallic=0.86, roughness=0.26)',
      'bushing = pipe(9, 4.8, 12) | move((13.6,0,9.05)) | mat("steel", color=(0.35,0.40,0.46), metallic=0.90, roughness=0.26)',
    ].join('\n');
  }
  return undefined;
}

const SPECIFIC_PARTS_MAP: Array<{ match: RegExp; parts: Master3DPart[] }> = [
  {
    match: /four-stroke|petrol engine/i,
    parts: [
      { mesh_name: 'cylinder_block', label: 'Cylinder Block', description: 'Main cast-aluminum/iron housing containing combustion bores.', function: 'Maintains compression seal and dissipates heat.', material_note: 'Brushed aluminum / cast iron' },
      { mesh_name: 'piston', label: 'Piston', description: 'Reciprocating cylindrical crown with compression rings.', function: 'Converts expanding gas pressure into linear force.', material_note: 'Forged aluminum alloy' },
      { mesh_name: 'connecting_rod', label: 'Connecting Rod', description: 'Articulated H-beam link joining piston pin to crankpin.', function: 'Transforms reciprocating motion into crankshaft torque.', material_note: 'Forged chromoly steel' },
      { mesh_name: 'crankshaft', label: 'Crankshaft', description: 'Counterweighted rotary output shaft.', function: 'Delivers continuous rotational power to the flywheel.', material_note: 'Hardened machined steel' },
      { mesh_name: 'camshaft', label: 'Camshaft', description: 'Timed lobed shaft synchronized 1:2 with crankshaft.', function: 'Opens and closes intake and exhaust valves precisely.', material_note: 'Nitrided steel' },
      { mesh_name: 'intake_valve', label: 'Intake Valve', description: 'Poppet valve admitting fresh air-fuel mixture.', function: 'Seals combustion chamber during compression & power.', material_note: 'Stainless heat-resistant alloy' },
      { mesh_name: 'exhaust_valve', label: 'Exhaust Valve', description: 'Poppet valve releasing burnt combustion gases.', function: 'Vents exhaust during the upward exhaust stroke.', material_note: 'Inconel / sodium-cooled alloy' },
      { mesh_name: 'spark_plug', label: 'Spark Plug', description: 'Insulated electrode delivering timed ignition spark.', function: 'Initiates controlled flame front near TDC.', material_note: 'Alumina ceramic + iridium tip' },
    ],
  },
  {
    match: /human heart/i,
    parts: [
      { mesh_name: 'left_ventricle', label: 'Left Ventricle', description: 'Thickest muscular pumping chamber.', function: 'Pumps oxygenated blood through the aorta to the whole body.', material_note: 'Subsurface myocardium' },
      { mesh_name: 'right_ventricle', label: 'Right Ventricle', description: 'Anterior pumping chamber feeding pulmonary trunk.', function: 'Pumps deoxygenated blood to the lungs for gas exchange.', material_note: 'Subsurface myocardium' },
      { mesh_name: 'left_atrium', label: 'Left Atrium', description: 'Receiving chamber for four pulmonary veins.', function: 'Passes oxygen-rich blood into the left ventricle.', material_note: 'Translucent myocardial wall' },
      { mesh_name: 'right_atrium', label: 'Right Atrium', description: 'Receiving chamber for superior & inferior vena cava.', function: 'Collects systemic venous blood returning from body.', material_note: 'Translucent myocardial wall' },
      { mesh_name: 'aorta', label: 'Aorta & Arch', description: 'Largest elastic artery leaving the left ventricle.', function: 'Distributes high-pressure oxygenated blood systemically.', material_note: 'Elastic arterial tissue' },
      { mesh_name: 'mitral_valve', label: 'Mitral & Tricuspid Valves', description: 'One-way atrioventricular fibrous leaflets.', function: 'Prevents backflow during ventricular contraction.', material_note: 'Collagenous translucent leaflet' },
    ],
  },
  {
    match: /dna double helix/i,
    parts: [
      { mesh_name: 'sugar_phosphate_backbone', label: 'Sugar-Phosphate Backbone', description: 'Two antiparallel deoxyribose-phosphate strands.', function: 'Provides structural stability and 5′→3′ directionality.', material_note: 'Cobalt / silver biopolymer' },
      { mesh_name: 'adenine_thymine_pair', label: 'A–T Base Pair', description: 'Adenine paired with Thymine via 2 hydrogen bonds.', function: 'Encodes genetic triplets across the double helix.', material_note: 'Translucent rose/amber resin' },
      { mesh_name: 'guanine_cytosine_pair', label: 'G–C Base Pair', description: 'Guanine paired with Cytosine via 3 hydrogen bonds.', function: 'Provides higher thermal stability in G–C rich regions.', material_note: 'Translucent emerald/cyan resin' },
    ],
  },
];

function deterministicScore(seed: string, offset: number): number {
  let h = 2166136261 + offset;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h % 100);
}

function chooseLevelAndDifficulty(
  discipline: Master3DDisciplineId,
  indexInGroup: number,
): { level: AcademicLevel; difficulty: DifficultyLevel } {
  const isAdvancedDisc =
    discipline === 'advanced_research' ||
    discipline === 'defence_aerospace' ||
    discipline === 'medical_healthcare';
  const mod = indexInGroup % 4;
  if (isAdvancedDisc) {
    return mod === 0
      ? { level: 'Undergraduate / Engineering', difficulty: 'Advanced' }
      : { level: 'Research / Postgraduate', difficulty: mod % 2 === 0 ? 'Research' : 'Advanced' };
  }
  if (mod === 0) return { level: 'Middle School (Grades 6–8)', difficulty: 'Beginner' };
  if (mod === 1) return { level: 'High School (Grades 9–10)', difficulty: 'Intermediate' };
  if (mod === 2) return { level: 'Intermediate / Higher Secondary (11–12)', difficulty: 'Intermediate' };
  return { level: 'Undergraduate / Engineering', difficulty: 'Advanced' };
}

function buildHumanizedLabel(meshName: string): string {
  return meshName
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function hydrateSeedCatalog(): Master3DModel[] {
  const models: Master3DModel[] = [];
  const usedSlugs = new Set<string>();
  const baseTs = 1766900000000;

  let globalIdx = 0;
  for (const group of MASTER_SEED_GROUPS) {
    const meta = MASTER_DISCIPLINE_MAP[group.discipline];
    for (let i = 0; i < group.items.length; i++) {
      const name = group.items[i].trim();
      const baseSlug = slugifyModelName(name);
      let slug = baseSlug || `${group.discipline}-${globalIdx}`;
      if (usedSlugs.has(slug)) {
        slug = `${slug}-${group.discipline}`;
      }
      usedSlugs.add(slug);

      const { level, difficulty } = chooseLevelAndDifficulty(group.discipline, i);
      const builtinMatch = BUILTIN_MATCHES.find((b) => b.match.test(name));
      const specificParts = SPECIFIC_PARTS_MAP.find((s) => s.match.test(name))?.parts;

      const parts: Master3DPart[] =
        specificParts ||
        group.defaultParts.map((meshName, pi) => ({
          mesh_name: meshName,
          label: buildHumanizedLabel(meshName),
          description: `Structural sub-assembly #${pi + 1} of ${name}.`,
          function: `Contributes to the core ${group.category.toLowerCase()} operating function of ${name}.`,
          material_note:
            group.discipline === 'biology_anatomy' || group.discipline === 'medical_healthcare'
              ? 'Subsurface anatomical shader'
              : 'Physically-based metallic/dielectric PBR shader',
        }));

      const scultaHint = buildScultaHint(name, group.discipline);
      const keywords = Array.from(
        new Set(
          [
            ...name.toLowerCase().split(/[^a-z0-9]+/),
            ...group.category.toLowerCase().split(/[^a-z0-9]+/),
            ...group.subcategory.toLowerCase().split(/[^a-z0-9]+/),
            meta.shortName.toLowerCase(),
            ...meta.defaultCurricula.map((c) => c.toLowerCase()),
          ].filter((w) => w.length >= 2),
        ),
      );

      const pop = deterministicScore(slug, 7);
      const trend = deterministicScore(slug, 31);
      const isRealPhysics =
        group.discipline === 'physics' ||
        group.discipline === 'astronomy_space' ||
        group.discipline === 'mechanical_eng' ||
        group.discipline === 'mathematics';

      models.push({
        id: `m3d_${slug}`,
        name,
        slug,
        subject: group.discipline,
        category: group.category,
        subcategory: group.subcategory,
        academic_level: level,
        difficulty_level: difficulty,
        curriculum_tags: meta.defaultCurricula as CurriculumTag[],
        educational_purpose: `Interactive 3D visualization and structural breakdown of ${name} for ${level} learners studying ${meta.name}.`,
        working_principle: `Demonstrates the spatial geometry, component relationships, and core physical/scientific operating principle of ${name} within ${group.category}.`,
        assets: {
          glb_url: null,
          blend_url: null,
          thumbnail_urls: [],
          poly_count: builtinMatch ? 3200 : 1600 + (pop % 18) * 400,
          file_size_bytes: 0,
          builtin_experiment_id: builtinMatch?.experimentId,
        },
        parts,
        interactive_controls: ['orbit', 'explode', 'cutaway', 'part_highlight', 'hide_show', 'isolate', 'simulation'],
        animations: ['exploded_view_transition', 'turntable_inspect', `${meta.defaultSimulation}_loop`],
        simulation_config: {
          archetype: meta.defaultSimulation,
          is_real_physics: isRealPhysics,
          physics_note: isRealPhysics
            ? 'Uses real governing physical relationships where parameters are bound.'
            : 'Educational procedural approximation illustrating structure and flow.',
          default_speed: 1.0,
        },
        search_keywords: keywords,
        related_model_ids: [],
        learning_objectives: [
          `Identify the major components of ${name} and locate each sub-assembly in 3D space.`,
          `Explain how the parts of ${name} interact during normal operation.`,
          `Connect ${name} to real-world applications and curriculum problem solving.`,
        ],
        quiz_questions: [
          {
            question: `Which discipline primarily studies ${name}?`,
            options: [meta.name, 'Pure Philology', 'Mediaeval Heraldry', 'Culinary Pastry Arts'],
            correct_index: 0,
            explanation: `${name} is categorized under ${meta.name} (${group.category}).`,
          },
          {
            question: `Which component is part of ${name}?`,
            options: [parts[0]?.label || 'Primary Frame', 'Carburetor Float (Unrelated)', 'Warp Coil', 'Peristaltic Fin'],
            correct_index: 0,
            explanation: `${parts[0]?.label || 'Primary Frame'} is a core sub-assembly of ${name}.`,
          },
        ],
        accuracy_status: builtinMatch ? 'verified_curriculum' : 'ai_assisted_review',
        source_references: [
          `Standard ${meta.defaultCurricula[0]} curriculum taxonomy (${meta.name})`,
          'SCARVEX EDU AI 3D Production Specification v1.0',
        ],
        approximation_disclosure:
          'Interactive procedural previews and generated geometry illustrate educational concepts; verify tolerances with primary lab references for engineering fabrication.',
        generation_status: builtinMatch ? 'published_builtin' : 'catalog_ready',
        qa_checks: {
          geometry_topology: builtinMatch ? 'pass' : 'pending',
          scale_proportion: builtinMatch ? 'pass' : 'pending',
          material_texture: builtinMatch ? 'pass' : 'pending',
          lighting_naming: builtinMatch ? 'pass' : 'pending',
          animation_playback: builtinMatch ? 'pass' : 'pending',
          glb_export_integrity: builtinMatch ? 'pass' : 'pending',
          desktop_mobile_render: builtinMatch ? 'pass' : 'pending',
          scientific_accuracy: builtinMatch ? 'pass' : 'pending',
        },
        sculta_pipe_hint: scultaHint,
        popularity_score: pop,
        trending_score: trend,
        created_at: baseTs + globalIdx * 1000,
      });
      globalIdx += 1;
    }
  }

  // Link up to 3 related models inside the same category without extra allocations
  const byCategory = new Map<string, string[]>();
  for (const m of models) {
    const key = `${m.subject}:${m.category}`;
    const list = byCategory.get(key) || [];
    list.push(m.id);
    byCategory.set(key, list);
  }
  for (let i = 0; i < models.length; i++) {
    const m = models[i];
    const peers = byCategory.get(`${m.subject}:${m.category}`) || [];
    const rel: string[] = [];
    for (let k = 1; k <= 4 && rel.length < 3; k++) {
      const candidate = peers[(i + k) % peers.length];
      if (candidate && candidate !== m.id && !rel.includes(candidate)) {
        rel.push(candidate);
      }
    }
    m.related_model_ids = rel;
  }

  return models;
}

export const MASTER_3D_CATALOG: Master3DModel[] = hydrateSeedCatalog();

export const MASTER_CATALOG_COUNT = MASTER_3D_CATALOG.length;

// Local persistence keys (non-destructive, separate from existing Firebase data)
const KEY_EXPANDED = 'scarvex_m3d_expanded_v1';
const KEY_RECENT_VIEWED = 'scarvex_m3d_recent_v1';
const KEY_SAVED = 'scarvex_m3d_saved_v1';
const KEY_RECENT_GENERATED = 'scarvex_m3d_gen_v1';
const KEY_QUEUE = 'scarvex_m3d_queue_v1';

function readJson<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined') return fallback;
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, val: unknown): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // storage quota guard
  }
}

export function loadExpandedModels(): Master3DModel[] {
  return readJson<Master3DModel[]>(KEY_EXPANDED, []);
}

export function saveExpandedModels(models: Master3DModel[]): void {
  writeJson(KEY_EXPANDED, models.slice(0, 5000));
}

export function getAllCatalogModels(): Master3DModel[] {
  const expanded = loadExpandedModels();
  if (!expanded.length) return MASTER_3D_CATALOG;
  const seen = new Set(MASTER_3D_CATALOG.map((m) => m.slug));
  const uniqueExpanded = expanded.filter((m) => !seen.has(m.slug));
  return [...uniqueExpanded, ...MASTER_3D_CATALOG];
}

export function deduplicateIncomingModels(
  existing: Master3DModel[],
  incoming: Array<{
    name: string;
    subject: Master3DDisciplineId;
    category?: string;
    subcategory?: string;
    academic_level?: AcademicLevel;
    difficulty_level?: DifficultyLevel;
    educational_purpose?: string;
    curriculum_tags?: CurriculumTag[];
  }>,
): { accepted: Master3DModel[]; skippedCount: number } {
  const existingSlugs = new Set(existing.map((m) => m.slug));
  const accepted: Master3DModel[] = [];
  let skippedCount = 0;
  for (const item of incoming) {
    const name = (item.name || '').trim();
    if (!name) {
      skippedCount += 1;
      continue;
    }
    const slug = slugifyModelName(name);
    if (!slug || existingSlugs.has(slug)) {
      skippedCount += 1;
      continue;
    }
    existingSlugs.add(slug);
    const meta = MASTER_DISCIPLINE_MAP[item.subject] || MASTER_DISCIPLINE_MAP.advanced_research;
    accepted.push({
      id: `m3d_exp_${slug}`,
      name,
      slug,
      subject: meta.id,
      category: item.category || meta.subcategories[0] || 'Expanded Topics',
      subcategory: item.subcategory || 'Dynamic Expansion',
      academic_level: item.academic_level || 'Undergraduate / Engineering',
      difficulty_level: item.difficulty_level || 'Intermediate',
      curriculum_tags: item.curriculum_tags?.length ? item.curriculum_tags : meta.defaultCurricula,
      educational_purpose:
        item.educational_purpose || `Dynamically proposed 3D educational model of ${name} for ${meta.name}.`,
      working_principle: `Structured for Gemini 4 Neon + headless Blender pipeline specification and interactive inspection.`,
      assets: { glb_url: null, blend_url: null, thumbnail_urls: [], poly_count: 2400, file_size_bytes: 0 },
      parts: [
        { mesh_name: 'primary_body', label: 'Primary Body', description: `Main geometry of ${name}.`, function: 'Core structural form.', material_note: 'PBR shader' },
        { mesh_name: 'functional_core', label: 'Functional Core', description: `Working element inside ${name}.`, function: 'Active operating sub-assembly.', material_note: 'Contrasting PBR shader' },
      ],
      interactive_controls: ['orbit', 'explode', 'cutaway', 'part_highlight', 'hide_show', 'isolate', 'simulation'],
      animations: ['exploded_view_transition', 'turntable_inspect'],
      simulation_config: {
        archetype: meta.defaultSimulation,
        is_real_physics: false,
        physics_note: 'Queued for Blender physics/animation authoring.',
        default_speed: 1,
      },
      search_keywords: name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 2),
      related_model_ids: [],
      learning_objectives: [`Explain the structure and working principle of ${name}.`],
      quiz_questions: [
        {
          question: `Which discipline covers ${name}?`,
          options: [meta.name, 'Medieval Pottery', 'Typography', 'Horticulture Only'],
          correct_index: 0,
          explanation: `${name} was mapped to ${meta.name}.`,
        },
      ],
      accuracy_status: 'ai_assisted_review',
      source_references: ['SCARVEX AI Dynamic Catalog Expansion Engine'],
      approximation_disclosure: 'Newly proposed catalog definition; awaiting Blender master asset verification.',
      generation_status: 'catalog_ready',
      qa_checks: {
        geometry_topology: 'pending',
        scale_proportion: 'pending',
        material_texture: 'pending',
        lighting_naming: 'pending',
        animation_playback: 'pending',
        glb_export_integrity: 'pending',
        desktop_mobile_render: 'pending',
        scientific_accuracy: 'pending',
      },
      sculta_pipe_hint: buildScultaHint(name, meta.id),
      popularity_score: 60,
      trending_score: 90,
      is_expanded: true,
      created_at: Date.now(),
    });
  }
  return { accepted, skippedCount };
}

export function loadIdList(kind: 'recent' | 'saved' | 'generated'): string[] {
  const key = kind === 'recent' ? KEY_RECENT_VIEWED : kind === 'saved' ? KEY_SAVED : KEY_RECENT_GENERATED;
  return readJson<string[]>(key, []);
}

export function recordModelId(kind: 'recent' | 'saved' | 'generated', modelId: string): string[] {
  const current = loadIdList(kind).filter((id) => id !== modelId);
  const next = [modelId, ...current].slice(0, 40);
  const key = kind === 'recent' ? KEY_RECENT_VIEWED : kind === 'saved' ? KEY_SAVED : KEY_RECENT_GENERATED;
  writeJson(key, next);
  return next;
}

export function toggleSavedModelId(modelId: string): string[] {
  const current = loadIdList('saved');
  const next = current.includes(modelId)
    ? current.filter((id) => id !== modelId)
    : [modelId, ...current].slice(0, 200);
  writeJson(KEY_SAVED, next);
  return next;
}

export function createQueueJob(model: Master3DModel): ModelQueueJob {
  return {
    id: `job_${model.slug}_${Date.now().toString(36)}`,
    modelId: model.id,
    modelName: model.name,
    subject: model.subject,
    status: 'queued',
    currentStep: 0,
    steps: PIPELINE_15_STEPS.map((label, idx) => ({
      step: idx + 1,
      label,
      status: 'pending',
    })),
    qaApproved: false,
    logs: [`[${new Date().toLocaleTimeString()}] Queued "${model.name}" (${model.subject}) into 15-step production pipeline.`],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

export function loadQueueJobs(): ModelQueueJob[] {
  return readJson<ModelQueueJob[]>(KEY_QUEUE, []);
}

export function saveQueueJobs(jobs: ModelQueueJob[]): void {
  // Strip large inline GLB base64 before persisting to avoid blowing localStorage quota
  const slim = jobs.slice(0, 60).map((j) => ({
    ...j,
    glbBase64: undefined,
  }));
  writeJson(KEY_QUEUE, slim);
}

export function localIntentRoute(query: string): {
  cleanedQuery: string;
  discipline?: Master3DDisciplineId;
  action: 'open' | 'generate' | 'explain' | 'search';
  intentNote: string;
} {
  const q = query.trim();
  const lower = q.toLowerCase();
  const action: 'open' | 'generate' | 'explain' | 'search' =
    /\b(generate|create|build|make)\b/.test(lower)
      ? 'generate'
      : /\b(explain|how does|working of|why does)\b/.test(lower)
        ? 'explain'
        : /\b(show|open|view|simulate)\b/.test(lower)
          ? 'open'
          : 'search';

  const discHints: Array<[RegExp, Master3DDisciplineId]> = [
    [/heart|brain|lung|cell|dna|rna|skeleton|organ|flower|bacteria|virus|kidney|eye|ear/, 'biology_anatomy'],
    [/atom|lens|prism|mirror|pendulum|wave|magnet|transformer|circuit|solar|turbine|fission|fusion/, 'physics'],
    [/molecule|glucose|methane|benzene|crystal|diamond|graphite|distillation|titration|polymer/, 'chemistry'],
    [/cube|sphere|torus|polyhedr|fractal|mobius|klein|vector|matrix|riemann|calculus|helix/, 'mathematics'],
    [/solar system|planet|saturn|mars|jupiter|black hole|galaxy|nebula|iss|jwst|hubble|rover|rocket/, 'astronomy_space'],
    [/engine|gear|piston|crankshaft|camshaft|bearing|clutch|brake|lathe|cnc|valve|pump/, 'mechanical_eng'],
    [/arduino|esp32|raspberry|pcb|breadboard|sensor|servo|stepper|oscilloscope|cpu|gpu|ram/, 'electrical_electronics'],
    [/robot|humanoid|quadruped|drone|gripper|lidar|slam|factory|cobot/, 'robotics_automation'],
    [/neural|network|router|switch|server|cloud|blockchain|quantum|algorithm|sorting|database/, 'computer_science'],
    [/bridge|dam|skyscraper|house|building|foundation|rebar|crane|excavator|hvac|tunnel/, 'civil_architecture'],
    [/volcano|earth layer|tectonic|glacier|hurricane|tornado|water cycle|aquifer|soil/, 'geography_earth'],
    [/tractor|harvester|greenhouse|hydroponic|aquaponic|irrigation|compost|wastewater/, 'agriculture_env'],
    [/car|ev|electric vehicle|train|metro|helicopter|aircraft|jet|submarine|ship|bicycle/, 'transportation_auto'],
    [/mri|ct scanner|x-ray|ultrasound|ecg|prosthetic|implant|pacemaker|ventilator|stent/, 'medical_healthcare'],
    [/chair|table|lamp|watch|camera|smartphone|laptop|headphone|jewelry|sculpture|perfume/, 'art_design_product'],
    [/harappa|indus|pyramid|temple|fort|taj mahal|colosseum|parthenon|astrolabe|antikythera/, 'history_archaeology'],
    [/airfoil|radar|wing|aileron|sat|aerospike|stewart platform|scramjet/, 'defence_aerospace'],
    [/accelerator|lhc|tokamak|stellarator|sem|tem|afm|stm|nmr|nanotube|perovskite/, 'advanced_research'],
  ];

  const discipline = discHints.find(([re]) => re.test(lower))?.[1];
  const cleaned = q
    .replace(/^(show me|explain|generate|create|build|simulate|open|find)\s+(a|an|the)?\s*/i, '')
    .replace(/\b(working|3d|model|internal structure of|structure of)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    cleanedQuery: cleaned || q,
    discipline,
    action,
    intentNote: discipline
      ? `Routed to ${MASTER_DISCIPLINE_MAP[discipline].name} (${action})`
      : `Searching all 18 disciplines (${action})`,
  };
}
