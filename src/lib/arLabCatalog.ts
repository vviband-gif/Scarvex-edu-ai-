import type { ArCategoryId, ArModelSpec } from '../types/arLab';

export interface ArCategoryMeta {
  id: ArCategoryId;
  label: string;
  shortDesc: string;
}

export const AR_CATEGORIES: ArCategoryMeta[] = [
  { id: 'chemistry', label: 'Chemistry', shortDesc: 'Atoms, molecules & bonds' },
  { id: 'biology', label: 'Biology', shortDesc: 'Anatomy, cells & DNA' },
  { id: 'physics', label: 'Physics', shortDesc: 'Mechanics, optics & fields' },
  { id: 'astronomy', label: 'Astronomy', shortDesc: 'Planets, galaxies & eclipses' },
  { id: 'engineering', label: 'Engineering', shortDesc: 'Circuits, gears & engines' },
  { id: 'mathematics', label: 'Mathematics', shortDesc: 'Polyhedra, knots & surfaces' },
];

export const AR_MODELS: ArModelSpec[] = [
  // CHEMISTRY
  {
    id: 'water_molecule',
    title: 'Water Molecule',
    subtitle: 'Polar covalent bent geometry',
    category: 'chemistry',
    difficulty: 'Beginner',
    formulaOrSpec: 'H2O · 104.5°',
    summary: 'Explore how two lone electron pairs bend hydrogen atoms into a polar dipole molecule responsible for surface tension and hydrogen bonding.',
    accentHex: '#8B5CF6',
    defaultScale: 1,
    aiPromptHint: 'Explain the bent 104.5 degree geometry and polarity of a water molecule (H2O) for a student inspecting its 3D AR model.',
    parts: [
      { id: 'oxygen', name: 'Oxygen Nucleus & Core', role: 'Central electronegative atom (δ−)', colorHex: '#EF4444', fact: 'Oxygen pulls shared electrons closer, creating a partial negative charge.' },
      { id: 'hydrogen_a', name: 'Hydrogen Atom A', role: 'Covalent partner (δ+)', colorHex: '#E5E7EB', fact: 'Forms a single polar covalent bond with oxygen (~95.8 pm bond length).' },
      { id: 'hydrogen_b', name: 'Hydrogen Atom B', role: 'Covalent partner (δ+)', colorHex: '#E5E7EB', fact: 'Positioned 104.5° from Hydrogen A rather than linear 180°.' },
      { id: 'bonds', name: 'Polar Covalent Bonds', role: 'Shared electron bridges', colorHex: '#94A3B8', fact: 'High polarity enables strong intermolecular hydrogen bonding.' },
      { id: 'lone_pairs', name: 'Lone Pair Lobes', role: 'Non-bonding electron clouds', colorHex: '#8B5CF6', fact: 'Two lone pairs exert stronger repulsion than bonding pairs, compressing the angle.' },
    ],
    guidedSteps: [
      { id: 's1', title: 'Inspect the bend angle', instruction: 'Rotate the molecule to view the plane containing all three atoms.', expectedObservation: 'The atoms form a V-shape (~104.5°) instead of a straight line.' },
      { id: 's2', title: 'Toggle Exploded View', instruction: 'Tap Explode Parts to separate the lone pair lobes from the oxygen atom.', expectedObservation: 'Two non-bonding electron orbitals sit on the opposite side of the hydrogens.' },
      { id: 's3', title: 'Check dipole behavior', instruction: 'Ask the AI Tutor how this shape explains why ice floats on liquid water.', expectedObservation: 'Polar alignment forms open hexagonal hydrogen-bond lattices when frozen.' },
    ],
  },
  {
    id: 'carbon_atom',
    title: 'Carbon Atom (Bohr)',
    subtitle: 'Quantum shells & valence electrons',
    category: 'chemistry',
    difficulty: 'Beginner',
    formulaOrSpec: 'C · Z = 6 · 1s² 2s² 2p²',
    summary: 'Visualize carbon’s nucleus of 6 protons and 6 neutrons surrounded by 2 inner shell electrons and 4 tetravalent outer electrons.',
    accentHex: '#A78BFA',
    defaultScale: 1,
    aiPromptHint: 'Explain why carbon’s 4 valence electrons let it form millions of organic compounds.',
    parts: [
      { id: 'nucleus', name: 'Nucleus Cluster', role: '6 protons + 6 neutrons', colorHex: '#F97316', fact: 'Contains over 99.9% of the atom’s mass in a tiny central core.' },
      { id: 'inner_shell', name: 'K-Shell (n = 1)', role: '2 inner electrons', colorHex: '#60A5FA', fact: 'Completely filled inner energy level shielding nuclear charge.' },
      { id: 'outer_shell', name: 'L-Shell (n = 2)', role: '4 valence electrons', colorHex: '#8B5CF6', fact: 'Half-filled valence shell drives covalent bonding and carbon chains.' },
    ],
    guidedSteps: [
      { id: 's1', title: 'Count outer electrons', instruction: 'Pause motion and count the electrons orbiting the larger outer ring.', expectedObservation: 'Four valence electrons orbit the L-shell; two occupy the K-shell.' },
      { id: 's2', title: 'Compare shell spacing', instruction: 'Scale up the atom to inspect nuclear density relative to electron orbits.', expectedObservation: 'The real nucleus is ~100,000× smaller than the outer shell diameter.' },
    ],
  },
  {
    id: 'methane_tetrahedral',
    title: 'Methane Molecule',
    subtitle: 'Symmetric sp³ tetrahedron',
    category: 'chemistry',
    difficulty: 'Intermediate',
    formulaOrSpec: 'CH4 · 109.5°',
    summary: 'Examine a perfectly symmetrical tetrahedral hydrocarbon where four equivalent C–H bonds cancel out dipole moments.',
    accentHex: '#60A5FA',
    defaultScale: 1,
    aiPromptHint: 'Explain sp3 hybridization and why methane (CH4) is nonpolar with 109.5 degree bond angles.',
    parts: [
      { id: 'carbon_core', name: 'Carbon Center', role: 'sp³ hybridized core', colorHex: '#334155', fact: 'Mixes one s orbital and three p orbitals into four identical tetrahedral lobes.' },
      { id: 'hydrogens', name: 'Four Hydrogen Atoms', role: 'Symmetric outer vertices', colorHex: '#F8FAFC', fact: 'Maximally spaced to minimize electron-pair repulsion (VSEPR).' },
      { id: 'cage', name: 'Tetrahedral Geometry Frame', role: '109.5° vertex guide', colorHex: '#087BFF', fact: 'All four faces are equilateral triangles.' },
    ],
    guidedSteps: [
      { id: 's1', title: 'Observe symmetry', instruction: 'Rotate the model slowly from top, side, and corner viewpoints.', expectedObservation: 'Every vertex looks identical from every angle—making CH4 nonpolar.' },
      { id: 's2', title: 'Compare with H2O', instruction: 'Ask the AI Tutor why methane has 109.5° while water has 104.5°.', expectedObservation: 'Water has two lone pairs compressing the angle further.' },
    ],
  },

  // BIOLOGY
  {
    id: 'human_heart',
    title: 'Human Heart',
    subtitle: 'Four-chamber cardiac pump',
    category: 'biology',
    difficulty: 'Intermediate',
    formulaOrSpec: '4 Chambers · ~72 BPM',
    summary: 'Interactive pulsing anatomical heart model highlighting ventricles, atria, the aortic arch, and vena cava circulation pathways.',
    accentHex: '#EF4444',
    defaultScale: 1,
    aiPromptHint: 'Trace the flow of oxygenated and deoxygenated blood through the four chambers of the human heart.',
    parts: [
      { id: 'left_ventricle', name: 'Left Ventricle', role: 'Oxygenated systemic pump', colorHex: '#DC2626', fact: 'Has the thickest muscular wall to push blood throughout the entire body.' },
      { id: 'right_ventricle', name: 'Right Ventricle', role: 'Pulmonary blood pump', colorHex: '#3B82F6', fact: 'Pumps deoxygenated blood to the lungs for gas exchange.' },
      { id: 'atria', name: 'Left & Right Atria', role: 'Upper receiving chambers', colorHex: '#B91C1C', fact: 'Collect returning blood from pulmonary veins and vena cava.' },
      { id: 'aorta', name: 'Aortic Arch', role: 'Main arterial trunk', colorHex: '#F87171', fact: 'Distributes oxygen-rich blood from the left ventricle to systemic arteries.' },
    ],
    guidedSteps: [
      { id: 's1', title: 'Watch the cardiac cycle', instruction: 'Observe the rhythmic contraction animation representing systole and diastole.', expectedObservation: 'The ventricles expand to fill and compress rhythmically to eject blood.' },
      { id: 's2', title: 'Separate chambers', instruction: 'Toggle Explode Parts to inspect the relationship between the aorta and chambers.', expectedObservation: 'The great vessels connect directly to the upper base of the heart.' },
    ],
  },
  {
    id: 'animal_cell',
    title: 'Animal Cell',
    subtitle: 'Eukaryotic organelle cutaway',
    category: 'biology',
    difficulty: 'Beginner',
    formulaOrSpec: 'Eukaryote · 10–30 µm',
    summary: 'Look inside a cross-sectioned eukaryotic cell featuring the plasma membrane, nucleus, nucleolus, mitochondria, and Golgi apparatus.',
    accentHex: '#10B981',
    defaultScale: 1,
    aiPromptHint: 'Compare the roles of the nucleus, mitochondria, and Golgi apparatus inside an animal cell.',
    parts: [
      { id: 'membrane', name: 'Plasma Membrane', role: 'Selective lipid bilayer', colorHex: '#34D399', fact: 'Controls transport of ions, nutrients, and signals into and out of the cell.' },
      { id: 'nucleus', name: 'Nucleus & Nucleolus', role: 'DNA command center', colorHex: '#8B5CF6', fact: 'Stores chromosomes and transcribes mRNA for protein synthesis.' },
      { id: 'mitochondria', name: 'Mitochondria', role: 'ATP cellular powerhouses', colorHex: '#F59E0B', fact: 'Carry out aerobic respiration to generate cellular energy (ATP).' },
      { id: 'golgi', name: 'Golgi Apparatus', role: 'Protein packaging & sorting', colorHex: '#087BFF', fact: 'Modifies and ships proteins inside membrane-bound vesicles.' },
    ],
    guidedSteps: [
      { id: 's1', title: 'Identify organelles', instruction: 'Rotate directly above the open cutaway hemisphere.', expectedObservation: 'Central violet nucleus is surrounded by amber mitochondria and folded Golgi stacks.' },
      { id: 's2', title: 'Explode organelle layer', instruction: 'Use Explode Parts to lift the internal organelles above the membrane.', expectedObservation: 'Each organelle operates as a distinct compartmentalized subunit.' },
    ],
  },
  {
    id: 'dna_helix',
    title: 'DNA Double Helix',
    subtitle: 'Base pairing & sugar-phosphate strands',
    category: 'biology',
    difficulty: 'Intermediate',
    formulaOrSpec: 'A–T · C–G · 3.4 nm turn',
    summary: 'Inspect the iconic antiparallel double helix with dual twisting backbones and color-coded complementary nitrogenous base pairs.',
    accentHex: '#087BFF',
    defaultScale: 1,
    aiPromptHint: 'Explain Chargaff’s base-pairing rules (A-T, C-G) and antiparallel strands in the DNA double helix.',
    parts: [
      { id: 'backbones', name: 'Sugar-Phosphate Backbones', role: 'Antiparallel outer ribbons', colorHex: '#087BFF', fact: 'One strand runs 5′→3′ while the complementary strand runs 3′→5′.' },
      { id: 'at_pairs', name: 'Adenine–Thymine Rungs', role: '2 hydrogen bonds', colorHex: '#8B5CF6', fact: 'A pairs strictly with T via two stabilizing hydrogen bonds.' },
      { id: 'cg_pairs', name: 'Cytosine–Guanine Rungs', role: '3 hydrogen bonds', colorHex: '#14B8A6', fact: 'C pairs strictly with G with three hydrogen bonds for extra stability.' },
    ],
    guidedSteps: [
      { id: 's1', title: 'Spot the grooves', instruction: 'Observe the spacing difference between the major and minor spiral grooves.', expectedObservation: 'Proteins bind in the wider major groove to read genetic sequences.' },
      { id: 's2', title: 'Count base pairs per turn', instruction: 'Pause rotation and count rungs across one full 360° twist.', expectedObservation: 'Real B-form DNA averages ~10.5 base pairs per complete helical turn.' },
    ],
  },

  // PHYSICS
  {
    id: 'harmonic_pendulum',
    title: 'Simple Pendulum Rig',
    subtitle: 'Harmonic motion & period law',
    category: 'physics',
    difficulty: 'Beginner',
    formulaOrSpec: 'T = 2π √(L / g)',
    summary: 'Watch gravitational restoring force convert potential energy into kinetic energy inside a precision lab pendulum frame.',
    accentHex: '#F59E0B',
    defaultScale: 1,
    aiPromptHint: 'Explain why a simple pendulum’s period depends on length L and gravity g, not the bob mass.',
    parts: [
      { id: 'frame', name: 'Gantry Support Frame', role: 'Rigid pivot mounting', colorHex: '#64748B', fact: 'Minimizes lateral wobble so oscillation stays planar.' },
      { id: 'rod', name: 'Suspension Rod', role: 'Effective pendulum length L', colorHex: '#CBD5E1', fact: 'Quadrupling length L doubles the oscillation period T.' },
      { id: 'bob', name: 'Brass Mass Bob', role: 'PE ↔ KE energy reservoir', colorHex: '#F59E0B', fact: 'Maximum kinetic energy occurs at the lowest equilibrium point.' },
    ],
    guidedSteps: [
      { id: 's1', title: 'Locate max speed', instruction: 'Watch where the bob accelerates and briefly pauses.', expectedObservation: 'Speed peaks at bottom center and hits zero at both turning extremes.' },
      { id: 's2', title: 'Ask about small-angle rule', instruction: 'Use AI Explanation to explore when T = 2π√(L/g) breaks down.', expectedObservation: 'Above ~15°, period increases slightly with amplitude.' },
    ],
  },
  {
    id: 'optical_lens',
    title: 'Convex Lens Optics',
    subtitle: 'Refraction & focal convergence',
    category: 'physics',
    difficulty: 'Intermediate',
    formulaOrSpec: '1/f = 1/v − 1/u',
    summary: 'See parallel light rays strike a biconvex glass lens and converge precisely onto the principal focal point.',
    accentHex: '#38BDF8',
    defaultScale: 1,
    aiPromptHint: 'Explain how a convex converging lens bends parallel rays to form a real image at its focal plane.',
    parts: [
      { id: 'lens', name: 'Biconvex Optical Lens', role: 'Refractive glass element', colorHex: '#38BDF8', fact: 'Curved surfaces refract incoming rays toward the optical axis.' },
      { id: 'rays', name: 'Parallel Incident Rays', role: 'Collimated beam paths', colorHex: '#FACC15', fact: 'Each ray bends via Snell’s law at both glass-air interfaces.' },
      { id: 'focus', name: 'Focal Point (F)', role: 'Ray convergence node', colorHex: '#8B5CF6', fact: 'Distance from optical center to F defines focal length f.' },
    ],
    guidedSteps: [
      { id: 's1', title: 'Trace the central ray', instruction: 'Follow the center ray straight through the optical center.', expectedObservation: 'It passes undeviated while outer rays bend inward most strongly.' },
      { id: 's2', title: 'Verify focal crossing', instruction: 'Rotate slightly above the bench to confirm all beams intersect at one point.', expectedObservation: 'All beams cross cleanly at the violet focal marker.' },
    ],
  },
  {
    id: 'solenoid_coil',
    title: 'Magnetic Solenoid Coil',
    subtitle: 'Helical current & B-field loops',
    category: 'physics',
    difficulty: 'Advanced',
    formulaOrSpec: 'B = μ₀ · n · I',
    summary: 'Observe tightly wound copper coil turns generating uniform axial magnetic field lines looping from north to south pole.',
    accentHex: '#FB923C',
    defaultScale: 1,
    aiPromptHint: 'Explain the right-hand rule for finding the magnetic field direction inside a current-carrying solenoid.',
    parts: [
      { id: 'coil', name: 'Copper Helix Windings', role: 'Current-carrying turns', colorHex: '#EA580C', fact: 'Increasing turn density n linearly boosts internal magnetic flux.' },
      { id: 'core', name: 'Ferromagnetic Core', role: 'Flux concentrator', colorHex: '#475569', fact: 'Soft iron dramatically multiplies magnetic field strength.' },
      { id: 'field_loops', name: 'Magnetic Field Loops', role: 'Closed N → S flux lines', colorHex: '#8B5CF6', fact: 'Field lines are straight and dense inside the coil, looping outside.' },
    ],
    guidedSteps: [
      { id: 's1', title: 'Compare inside vs outside', instruction: 'Inspect line spacing through the core vs outer loop arcs.', expectedObservation: 'Inside density is uniform and high; outside spreads rapidly.' },
    ],
  },

  // ASTRONOMY
  {
    id: 'solar_system',
    title: 'Solar System Orrery',
    subtitle: 'Sun, rocky & ringed planets',
    category: 'astronomy',
    difficulty: 'Beginner',
    formulaOrSpec: 'T² ∝ a³ (Kepler’s 3rd)',
    summary: 'Explore our heliocentric planetary system with the glowing Sun, inner terrestrial planets, Mars, Jupiter, and ringed Saturn orbiting smoothly.',
    accentHex: '#FBBF24',
    defaultScale: 0.9,
    aiPromptHint: 'Explain Kepler’s Third Law and why inner planets orbit the Sun faster than outer planets.',
    parts: [
      { id: 'sun', name: 'The Sun', role: 'G-type central star', colorHex: '#F59E0B', fact: 'Holds 99.86% of the entire Solar System’s mass.' },
      { id: 'inner_planets', name: 'Mercury, Venus, Earth & Mars', role: 'Rocky terrestrial worlds', colorHex: '#3B82F6', fact: 'Short orbital periods driven by strong solar gravity.' },
      { id: 'saturn', name: 'Saturn & Ice Rings', role: 'Ringed gas giant', colorHex: '#EAB308', fact: 'Iconic rings are composed mostly of bright water-ice particles.' },
      { id: 'orbits', name: 'Orbital Track Rings', role: 'Keplerian path guides', colorHex: '#8B5CF6', fact: 'All planets move roughly within the flat ecliptic plane.' },
    ],
    guidedSteps: [
      { id: 's1', title: 'Compare angular speeds', instruction: 'Track Mercury against Saturn for 10 seconds.', expectedObservation: 'Inner orbits complete far faster than outer giant orbits.' },
      { id: 's2', title: 'Inspect Saturn’s ring tilt', instruction: 'Zoom in and tilt the view edge-on toward Saturn.', expectedObservation: 'The rings form an ultra-thin equatorial disk.' },
    ],
  },
  {
    id: 'spiral_galaxy',
    title: 'Spiral Galaxy',
    subtitle: 'Instanced barred-spiral star field',
    category: 'astronomy',
    difficulty: 'Intermediate',
    formulaOrSpec: '~100B+ Stars · Log Spiral',
    summary: 'Thousands of procedurally distributed instanced stars forming logarithmic spiral arms anchored around a bright galactic bulge.',
    accentHex: '#A78BFA',
    defaultScale: 1,
    aiPromptHint: 'Explain why spiral galaxy arms stay visible and how stars orbit the galactic core.',
    parts: [
      { id: 'bulge', name: 'Galactic Core Bulge', role: 'Dense central star cluster', colorHex: '#FDE68A', fact: 'Harbors older stars and typically a supermassive black hole.' },
      { id: 'arms', name: 'Logarithmic Spiral Arms', role: 'Density-wave star nurseries', colorHex: '#8B5CF6', fact: 'Bright young blue/violet stars light up active compression zones.' },
    ],
    guidedSteps: [
      { id: 's1', title: 'View edge-on', instruction: 'Lower the camera angle to see the flat disk vs thicker central bulge.', expectedObservation: 'Spiral galaxies are remarkably thin disks with a rounded center.' },
    ],
  },
  {
    id: 'eclipse_system',
    title: 'Earth–Moon–Sun Eclipse',
    subtitle: 'Orbital alignment & umbra shadow',
    category: 'astronomy',
    difficulty: 'Beginner',
    formulaOrSpec: 'Syzygy · ~5.1° Tilt',
    summary: 'Understand how solar and lunar eclipses occur when the Moon aligns precisely along the Earth–Sun axis.',
    accentHex: '#38BDF8',
    defaultScale: 1,
    aiPromptHint: 'Explain why eclipses do not happen every single month during full or new moon.',
    parts: [
      { id: 'sun_beacon', name: 'Solar Light Source', role: 'Primary star emitter', colorHex: '#F59E0B', fact: 'Angular diameter closely matches the Moon as seen from Earth.' },
      { id: 'earth', name: 'Earth', role: 'Tilted ocean planet', colorHex: '#087BFF', fact: '23.5° axial tilt drives seasonal cycles.' },
      { id: 'moon', name: 'Moon', role: 'Natural satellite', colorHex: '#CBD5E1', fact: 'Orbits inclined ~5.1° relative to Earth’s ecliptic plane.' },
    ],
    guidedSteps: [
      { id: 's1', title: 'Spot syzygy alignment', instruction: 'Watch when the Moon crosses directly between Earth and Sun.', expectedObservation: 'Exact alignment casts the lunar shadow cone onto Earth.' },
    ],
  },

  // ENGINEERING
  {
    id: 'led_circuit_board',
    title: 'DC LED Circuit Board',
    subtitle: 'Series resistor & live electron flow',
    category: 'engineering',
    difficulty: 'Beginner',
    formulaOrSpec: 'V = I · R (Ohm’s Law)',
    summary: 'Inspect a PCB breadboard assembly with a 9V power source, current-limiting resistor, LED emitter, and animated charge carriers.',
    accentHex: '#22C55E',
    defaultScale: 1,
    aiPromptHint: 'Explain why a series resistor is essential to protect an LED from burning out in a DC circuit.',
    parts: [
      { id: 'pcb', name: 'FR-4 Circuit Board', role: 'Insulated substrate & traces', colorHex: '#15803D', fact: 'Copper traces route current predictably between soldered components.' },
      { id: 'battery', name: 'DC Power Source', role: 'Voltage potential (9V)', colorHex: '#334155', fact: 'Drives charge around the closed conductive loop.' },
      { id: 'resistor', name: 'Current-Limiting Resistor', role: 'Ohmic drop R = (Vs−Vf)/I', colorHex: '#D97706', fact: 'Caps current safely (typically 10–20 mA for standard LEDs).' },
      { id: 'led', name: 'Glowing LED Diode', role: 'Electroluminescent junction', colorHex: '#8B5CF6', fact: 'Emits light only when forward biased (anode positive).' },
    ],
    guidedSteps: [
      { id: 's1', title: 'Follow charge flow', instruction: 'Watch the glowing pulses travel around the closed loop.', expectedObservation: 'Breaking any point in the series loop halts current everywhere.' },
    ],
  },
  {
    id: 'gear_transmission',
    title: 'Spur Gear Transmission',
    subtitle: 'Meshed torque & speed ratio',
    category: 'engineering',
    difficulty: 'Intermediate',
    formulaOrSpec: 'Ratio = N_driven / N_driver',
    summary: 'Two beveled rotating gears demonstrating counter-rotation, mechanical advantage, and angular velocity exchange.',
    accentHex: '#94A3B8',
    defaultScale: 1,
    aiPromptHint: 'Explain how a small driver gear turning a large driven gear increases torque while lowering RPM.',
    parts: [
      { id: 'driver_gear', name: 'Driver Pinion Gear', role: 'High-speed input (8 teeth)', colorHex: '#8B5CF6', fact: 'Rotates faster in the opposite direction to the driven gear.' },
      { id: 'driven_gear', name: 'Driven Output Gear', role: 'High-torque output (14 teeth)', colorHex: '#CBD5E1', fact: 'Multiplies torque by the tooth ratio 14/8 = 1.75×.' },
      { id: 'baseplate', name: 'Machined Gearbox Base', role: 'Rigid center-distance mount', colorHex: '#334155', fact: 'Maintains exact pitch-circle tangency to prevent tooth binding.' },
    ],
    guidedSteps: [
      { id: 's1', title: 'Check rotation sense', instruction: 'Compare clockwise vs counter-clockwise spin of both shafts.', expectedObservation: 'Externally meshed gears always counter-rotate.' },
    ],
  },
  {
    id: 'piston_engine',
    title: 'Engine Piston Cutaway',
    subtitle: 'Reciprocating crank-slider mechanism',
    category: 'engineering',
    difficulty: 'Advanced',
    formulaOrSpec: 'Linear ↔ Rotary Motion',
    summary: 'Watch a live crank-slider assembly convert smooth rotary crankshaft spin into vertical piston compression inside a transparent cylinder sleeve.',
    accentHex: '#64748B',
    defaultScale: 1,
    aiPromptHint: 'Explain how a crankshaft and connecting rod convert vertical piston strokes into rotary wheel motion.',
    parts: [
      { id: 'cylinder', name: 'Cutaway Cylinder Sleeve', role: 'Combustion chamber guide', colorHex: '#94A3B8', fact: 'Seals expanding gases while guiding straight-line piston travel.' },
      { id: 'piston', name: 'Aluminum Piston Head', role: 'Linear pressure crown', colorHex: '#E2E8F0', fact: 'Transfers gas expansion force downward via the wrist pin.' },
      { id: 'crank', name: 'Crankshaft & Con-Rod', role: 'Kinematics torque converter', colorHex: '#8B5CF6', fact: 'Offset throw converts vertical stroke into continuous rotation.' },
    ],
    guidedSteps: [
      { id: 's1', title: 'Spot TDC & BDC', instruction: 'Pause motion at the top and bottom of the piston stroke.', expectedObservation: 'Piston velocity momentarily hits zero at Top and Bottom Dead Center.' },
    ],
  },

  // MATHEMATICS
  {
    id: 'platonic_icosahedron',
    title: 'Icosahedron & Dual',
    subtitle: 'Euler’s polyhedron formula',
    category: 'mathematics',
    difficulty: 'Beginner',
    formulaOrSpec: 'V − E + F = 2 (12−30+20)',
    summary: 'Inspect a metallic wireframe icosahedron nested with its glowing dual dodecahedron—showcasing perfect 3D symmetry.',
    accentHex: '#087BFF',
    defaultScale: 1,
    aiPromptHint: 'Explain Euler’s formula V - E + F = 2 using an icosahedron and what a dual polyhedron means.',
    parts: [
      { id: 'outer_frame', name: 'Icosahedron Edges (30)', role: '20 triangular faces', colorHex: '#E2E8F0', fact: 'Every vertex meets exactly 5 equilateral triangles.' },
      { id: 'inner_dual', name: 'Nested Dual Core', role: 'Geometric symmetry dual', colorHex: '#8B5CF6', fact: 'Each face center maps directly to a vertex of its dual.' },
    ],
    guidedSteps: [
      { id: 's1', title: 'Verify Euler’s formula', instruction: 'Use Explode Parts to separate the frame and count vertices.', expectedObservation: '12 vertices − 30 edges + 20 faces = 2.' },
    ],
  },
  {
    id: 'torus_knot',
    title: 'Trefoil Torus Knot (2,3)',
    subtitle: 'Algebraic topology curve',
    category: 'mathematics',
    difficulty: 'Intermediate',
    formulaOrSpec: 'T(p=2, q=3) Winding',
    summary: 'A continuous, non-self-intersecting mathematical loop winding 2 times through the hole and 3 times around the torus axis.',
    accentHex: '#8B5CF6',
    defaultScale: 1,
    aiPromptHint: 'Explain what winding numbers (p=2, q=3) mean on a trefoil torus knot in topology.',
    parts: [
      { id: 'knot', name: 'Continuous Knot Tube', role: 'Embedded topological curve', colorHex: '#8B5CF6', fact: 'Cannot be untied into a simple circle without cutting.' },
      { id: 'axis_ring', name: 'Reference Torus Plane', role: 'Axis alignment guide', colorHex: '#64748B', fact: 'Helps track how many times the curve wraps radially.' },
    ],
    guidedSteps: [
      { id: 's1', title: 'Trace the loop', instruction: 'Rotate slowly and trace a single continuous pass along the ribbon.', expectedObservation: 'You return to the start after passing all 3 outer lobes.' },
    ],
  },
  {
    id: 'sine_saddle_surface',
    title: '3D Wave Interference Surface',
    subtitle: 'Multivariable z = f(x, y) mesh',
    category: 'mathematics',
    difficulty: 'Advanced',
    formulaOrSpec: 'z = sin(x) · cos(y)',
    summary: 'Explore peaks, valleys, and saddle points of a smooth multivariable calculus surface rendered directly from real equations.',
    accentHex: '#14B8A6',
    defaultScale: 1,
    aiPromptHint: 'Explain how partial derivatives locate local maxima, minima, and saddle points on z = sin(x) cos(y).',
    parts: [
      { id: 'surface', name: 'Parametric Surface Grid', role: 'Real-time z = sin(x)cos(y) plot', colorHex: '#14B8A6', fact: 'Zero-slope stationary points form alternating crests, troughs, and saddles.' },
      { id: 'axes', name: 'Cartesian X-Y-Z Axes', role: '3D coordinate frame', colorHex: '#8B5CF6', fact: 'Grounds vector gradients and tangent planes in space.' },
    ],
    guidedSteps: [
      { id: 's1', title: 'Locate a saddle point', instruction: 'Find a flat crossing where one axis curves up while the other curves down.', expectedObservation: 'Both partial derivatives ∂z/∂x and ∂z/∂y vanish at a saddle point.' },
    ],
  },
];

export const AR_MODEL_MAP: Record<string, ArModelSpec> = Object.fromEntries(
  AR_MODELS.map((m) => [m.id, m]),
);
