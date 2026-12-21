import type {
  Lab3DModelAsset,
  LabExperimentDefinition,
  LabGraphSeries,
  LabSubjectId,
  LabSubjectMeta,
  LabTelemetryMetric,
} from '../types/lab3d';

export const LAB_SUBJECTS: LabSubjectMeta[] = [
  {
    id: 'physics',
    name: 'Physics 3D Lab',
    shortName: 'Physics',
    description: 'Projectile ballistics, Newton forces, SHM pendulums, collisions, waves, optics & electromagnetic induction.',
    accentHex: '#D0D0D0',
    badgeColor: 'text-[#D0D0D0] border-[#303030] bg-[#141414]',
    highlights: ['Projectile Motion', 'Optics Ray Bench', 'Faraday Induction'],
  },
  {
    id: 'chemistry',
    name: 'Chemistry 3D Lab',
    shortName: 'Chemistry',
    description: 'Safe educational atomic orbitals, 3D VSEPR molecules, acid-base pH titration, gas laws & stoichiometry.',
    accentHex: '#D0D0D0',
    badgeColor: 'text-[#D0D0D0] border-[#303030] bg-[#141414]',
    highlights: ['3D Molecules', 'pH Titration', 'PV = nRT Kinetic Gas'],
  },
  {
    id: 'biology',
    name: 'Biology 3D Lab',
    shortName: 'Biology',
    description: 'Interactive clickable 3D beating heart, animal & plant cells, DNA double helix, mitosis & photosynthesis.',
    accentHex: '#D0D0D0',
    badgeColor: 'text-[#D0D0D0] border-[#303030] bg-[#141414]',
    highlights: ['3D Human Heart', 'Animal/Plant Cell', 'DNA Double Helix'],
  },
  {
    id: 'electronics',
    name: 'Electronics 3D Lab',
    shortName: 'Electronics',
    description: 'Virtual 3D breadboard, resistors, LEDs, switches, LCDs, sensors, Arduino Uno/Mega & ESP32 Ohm law simulator.',
    accentHex: '#D0D0D0',
    badgeColor: 'text-[#D0D0D0] border-[#303030] bg-[#141414]',
    highlights: ['3D Breadboard', 'Arduino & ESP32', 'Live Ohm Law'],
  },
  {
    id: 'robotics',
    name: 'Robotics 3D Lab',
    shortName: 'Robotics',
    description: 'Build & program 3D ultrasonic obstacle-avoiding rovers, articulated servo arms & live Arduino C++ sketches.',
    accentHex: '#D0D0D0',
    badgeColor: 'text-[#D0D0D0] border-[#303030] bg-[#141414]',
    highlights: ['Autonomous Rover', 'Servo Robotic Arm', 'Ultrasonic HC-SR04'],
  },
  {
    id: 'mathematics',
    name: 'Mathematics 3D Lab',
    shortName: 'Mathematics',
    description: 'Multivariable 3D surface plots z = f(x,y), 3D vector cross products, geometric solids & Riemann integration.',
    accentHex: '#808080',
    badgeColor: 'text-[#D0D0D0] border-[#303030] bg-[#141414]',
    highlights: ['3D Surface Plotter', 'Vector Cross Product', 'Riemann Calculus'],
  },
  {
    id: 'astronomy',
    name: 'Astronomy 3D Lab',
    shortName: 'Astronomy',
    description: 'Keplerian solar system orbits, lunar phases & eclipse geometry, plus black hole accretion physics.',
    accentHex: '#808080',
    badgeColor: 'text-[#D0D0D0] border-[#303030] bg-[#141414]',
    highlights: ['Solar System', 'Black Hole Disk', 'Moon Phases'],
  },
  {
    id: 'engineering',
    name: 'Engineering 3D Lab',
    shortName: 'Engineering',
    description: 'Civil truss bridge stress deflection, mechanical spur gear torque trains & aerodynamic wind turbines.',
    accentHex: '#D0D0D0',
    badgeColor: 'text-[#D0D0D0] border-[#303030] bg-[#141414]',
    highlights: ['Truss Bridge Load', 'Gear Torque Train', 'Wind Turbine'],
  },
  {
    id: 'environmental',
    name: 'Environmental & Earth Lab',
    shortName: 'Earth Science',
    description: '3D planetary interior cutaway (crust, mantle, core) and interactive hydrologic water cycle basin.',
    accentHex: '#D0D0D0',
    badgeColor: 'text-[#D0D0D0] border-[#303030] bg-[#141414]',
    highlights: ['Earth Cutaway', 'Hydrologic Basin', 'Climate Heat'],
  },
  {
    id: 'computer_science',
    name: 'Computer Science 3D Lab',
    shortName: 'CS & Algorithms',
    description: '3D sorting algorithm tower visualizer and interactive 3D shortest-path grid graph exploration.',
    accentHex: '#D0D0D0',
    badgeColor: 'text-[#D0D0D0] border-[#303030] bg-[#141414]',
    highlights: ['3D Sorting Towers', 'A* Pathfinding Grid', 'Algorithm Metrics'],
  },
];

export const LAB_SUBJECT_MAP: Record<LabSubjectId, LabSubjectMeta> = LAB_SUBJECTS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<LabSubjectId, LabSubjectMeta>,
);

export const LAB_EXPERIMENTS: LabExperimentDefinition[] = [
  // ===================== PHYSICS (8) =====================
  {
    id: 'phys_projectile',
    title: '3D Projectile Motion & Ballistics',
    subject: 'physics',
    sceneFamily: 'physics_projectile',
    difficulty: 'Beginner',
    durationMin: 12,
    featured: true,
    tagline: 'Launch projectiles under Earth, Moon, or Mars gravity and inspect parabolic kinematics.',
    objective: 'Determine how launch speed, elevation angle, initial height, and gravitational acceleration govern range and apex height.',
    theory: 'In the absence of air drag, horizontal motion has constant velocity vx = v0 cos(θ) while vertical motion undergoes constant acceleration -g, yielding a parabolic trajectory y(x).',
    formula: 'R = (v0 cos θ / g) · [v0 sin θ + √(v0² sin²θ + 2 g h0)]',
    parameters: [
      { key: 'velocity', label: 'Initial Velocity (v₀)', unit: 'm/s', min: 5, max: 40, step: 0.5, defaultValue: 22 },
      { key: 'angle', label: 'Launch Angle (θ)', unit: '°', min: 10, max: 85, step: 1, defaultValue: 45 },
      { key: 'gravity', label: 'Gravity (g)', unit: 'm/s²', min: 1.6, max: 24.8, step: 0.1, defaultValue: 9.81 },
      { key: 'height', label: 'Launch Height (h₀)', unit: 'm', min: 0, max: 15, step: 0.5, defaultValue: 1 },
    ],
    procedure: [
      'Set launch velocity v₀ = 22 m/s, angle θ = 45°, and Earth gravity g = 9.81 m/s².',
      'Press Play and observe the real-time trajectory arc, apex marker, and landing target.',
      'Compare complementary angles (30° and 60°) at h₀ = 0 m and note their identical horizontal range.',
      'Switch gravity to Mars (3.72 m/s²) or Moon (1.62 m/s²) and record the new flight time.',
    ],
    expectedObservations: [
      'Maximum range on flat ground occurs at θ = 45°.',
      'Time of flight increases linearly with vertical launch component v₀ sin(θ).',
      'Lower gravity dramatically expands both maximum height and landing distance.',
    ],
    vivaQuestions: [
      { question: 'Why does 45° maximize range on level ground?', answer: 'Range is proportional to sin(2θ), which attains its maximum value of 1 when 2θ = 90°, i.e., θ = 45°.' },
      { question: 'What is the vertical velocity at the highest point?', answer: 'Exactly 0 m/s, while horizontal velocity remains constant at v₀ cos(θ).' },
    ],
    inspectableParts: [
      { id: 'cannon', name: 'Ballistic Launcher', role: 'Launch Actuator', description: 'Sets initial velocity vector v₀ at elevation angle θ.' },
      { id: 'projectile', name: 'Projectile Sphere', role: 'Test Mass', description: 'Follows exact kinematic coordinates x(t), y(t) with zero lateral drift.' },
      { id: 'apex', name: 'Apex Beacon', role: 'Max Height Marker', description: 'Marks the point where vertical velocity vy = 0 and potential energy peaks.' },
    ],
  },
  {
    id: 'phys_incline',
    title: 'Inclined Plane, Newton Laws & Friction',
    subject: 'physics',
    sceneFamily: 'physics_incline_friction',
    difficulty: 'Beginner',
    durationMin: 10,
    tagline: 'Visualize normal force, gravity components, static/kinetic friction, and acceleration down a ramp.',
    objective: 'Analyze the balance between parallel gravitational force mg sin(θ) and opposing friction μ mg cos(θ).',
    theory: 'Weight decomposes into mg sin(θ) along the slope and mg cos(θ) perpendicular to it. Motion begins only when tan(θ) exceeds the coefficient of friction μ.',
    formula: 'a = max(0, g · (sin θ − μ cos θ))',
    parameters: [
      { key: 'mass', label: 'Block Mass (m)', unit: 'kg', min: 1, max: 25, step: 0.5, defaultValue: 5 },
      { key: 'inclineAngle', label: 'Ramp Angle (θ)', unit: '°', min: 5, max: 60, step: 1, defaultValue: 28 },
      { key: 'frictionMu', label: 'Friction Coeff (μ)', unit: '', min: 0, max: 1.0, step: 0.02, defaultValue: 0.25 },
      { key: 'gravity', label: 'Gravity (g)', unit: 'm/s²', min: 1.6, max: 20, step: 0.1, defaultValue: 9.81 },
    ],
    procedure: [
      'Start with μ = 0.25 and slowly raise the ramp angle θ until the block breaks free.',
      'Verify that the threshold angle satisfies θ_crit = arctan(μ).',
      'Increase mass m and confirm that acceleration down the incline is independent of mass.',
    ],
    expectedObservations: [
      'When mg sin(θ) ≤ μ mg cos(θ), net force and acceleration remain zero.',
      'Doubling mass doubles both normal force and friction force proportionally.',
    ],
    vivaQuestions: [
      { question: 'Does a heavier block slide faster down a frictionless ramp?', answer: 'No. Mass cancels out in m·a = m·g·sin(θ), so acceleration a = g·sin(θ) is independent of mass.' },
    ],
    inspectableParts: [
      { id: 'block', name: 'Test Mass Block', role: 'Sliding Body', description: 'Experiences gravity, normal reaction, and surface friction.' },
      { id: 'ramp', name: 'Adjustable Incline Plane', role: 'Constraint Surface', description: 'Tilts between 5° and 60° to vary parallel gravity component.' },
    ],
  },
  {
    id: 'phys_pendulum',
    title: 'Simple Pendulum & Harmonic Motion (SHM)',
    subject: 'physics',
    sceneFamily: 'physics_pendulum',
    difficulty: 'Beginner',
    durationMin: 10,
    featured: true,
    tagline: 'Measure oscillation period, phase angle, and kinetic-to-potential energy exchange in 3D.',
    objective: 'Verify the dependence of a pendulum period on rod length L and gravity g using real-time oscillation physics.',
    theory: 'For small angles, the restoring torque produces Simple Harmonic Motion with period T = 2π √(L/g). Mechanical energy continually converts between kinetic and gravitational potential energy.',
    formula: 'T = 2π √(L / g)  |  θ(t) = θ₀ e^(−γt) cos(ωt)',
    parameters: [
      { key: 'length', label: 'Rod Length (L)', unit: 'm', min: 0.5, max: 5, step: 0.1, defaultValue: 2.2 },
      { key: 'startAngle', label: 'Release Angle (θ₀)', unit: '°', min: 5, max: 60, step: 1, defaultValue: 30 },
      { key: 'gravity', label: 'Gravity (g)', unit: 'm/s²', min: 1.6, max: 24.8, step: 0.1, defaultValue: 9.81 },
      { key: 'damping', label: 'Air Damping (γ)', unit: '1/s', min: 0, max: 0.4, step: 0.01, defaultValue: 0.03 },
    ],
    procedure: [
      'Measure period T at L = 1.0 m and L = 4.0 m to confirm T doubles when L quadruples.',
      'Set damping γ = 0 to observe ideal energy conservation, then raise γ = 0.15 to inspect exponential decay.',
    ],
    expectedObservations: [
      'Kinetic energy peaks at the bottom equilibrium point (θ = 0°).',
      'Potential energy peaks at maximum swing amplitude.',
    ],
    vivaQuestions: [
      { question: 'How does moving a pendulum clock to the Moon affect its period?', answer: 'Since Moon gravity is ~1/6 of Earth gravity, period T increases by a factor of √6 ≈ 2.45.' },
    ],
    inspectableParts: [
      { id: 'bob', name: 'Brass Pendulum Bob', role: 'Oscillating Mass', description: 'Exchanges kinetic and potential energy each half-cycle.' },
      { id: 'pivot', name: 'Low-Friction Pivot', role: 'Fulcrum Bearing', description: 'Suspends the rigid pendulum arm and defines angular displacement θ.' },
    ],
  },
  {
    id: 'phys_collision',
    title: 'Conservation of Momentum & Elastic Collisions',
    subject: 'physics',
    sceneFamily: 'physics_collision',
    difficulty: 'Intermediate',
    durationMin: 12,
    tagline: 'Collide variable-mass steel spheres across elastic and inelastic restitution settings.',
    objective: 'Verify total linear momentum conservation p_total = m₁v₁ + m₂v₂ and evaluate kinetic energy loss for e < 1.',
    theory: 'In an isolated system, linear momentum is always conserved. Kinetic energy is conserved only when the coefficient of restitution e = 1 (perfectly elastic collision).',
    formula: 'v₁′ = [(m₁ − e·m₂)v₁] / (m₁ + m₂)  |  v₂′ = [(1 + e)m₁v₁] / (m₁ + m₂)',
    parameters: [
      { key: 'mass1', label: 'Projectile Mass (m₁)', unit: 'kg', min: 1, max: 10, step: 0.5, defaultValue: 3 },
      { key: 'vel1', label: 'Initial Velocity (v₁)', unit: 'm/s', min: 1, max: 12, step: 0.5, defaultValue: 6 },
      { key: 'mass2', label: 'Target Mass (m₂)', unit: 'kg', min: 1, max: 10, step: 0.5, defaultValue: 4 },
      { key: 'restitution', label: 'Restitution (e)', unit: '', min: 0, max: 1, step: 0.05, defaultValue: 1 },
    ],
    procedure: [
      'Set m₁ = m₂ = 4 kg and e = 1.0; observe complete momentum transfer to the target sphere.',
      'Reduce e to 0.0 (perfectly inelastic) and observe both spheres sticking together at common velocity.',
    ],
    expectedObservations: [
      'Total momentum before and after impact matches to exact precision.',
      'Kinetic energy loss increases as restitution e decreases toward 0.',
    ],
    vivaQuestions: [
      { question: 'Where does missing kinetic energy go in an inelastic collision?', answer: 'It converts into heat, sound waves, and internal deformation of the colliding bodies.' },
    ],
    inspectableParts: [
      { id: 'sphere1', name: 'Incident Sphere (m₁)', role: 'Incoming Mass', description: 'Carries initial momentum p₁ = m₁v₁ along the air track.' },
      { id: 'sphere2', name: 'Target Sphere (m₂)', role: 'Stationary Mass', description: 'Receives impulse J = Δp during contact.' },
    ],
  },
  {
    id: 'phys_waves',
    title: '3D Wave Propagation, Sound & Interference',
    subject: 'physics',
    sceneFamily: 'physics_wave',
    difficulty: 'Intermediate',
    durationMin: 12,
    tagline: 'Explore 3D transverse ripples, dual-source constructive/destructive interference, and wave speed v = fλ.',
    objective: 'Observe how frequency, wavelength, and amplitude shape 3D wave interference patterns.',
    theory: 'Two coherent wave sources superpose linearly: points where path difference is an integer multiple of λ interfere constructively, while half-integer multiples cancel destructively.',
    formula: 'v = f · λ  |  y(r, t) = A sin(kr − ωt)',
    parameters: [
      { key: 'amplitude', label: 'Amplitude (A)', unit: 'm', min: 0.2, max: 2.0, step: 0.1, defaultValue: 0.9 },
      { key: 'frequency', label: 'Frequency (f)', unit: 'Hz', min: 0.5, max: 5.0, step: 0.1, defaultValue: 2.0 },
      { key: 'wavelength', label: 'Wavelength (λ)', unit: 'm', min: 1.0, max: 6.0, step: 0.2, defaultValue: 3.0 },
      {
        key: 'interference',
        label: 'Wave Mode',
        unit: '',
        min: 0,
        max: 1,
        step: 1,
        defaultValue: 1,
        options: [
          { value: 0, label: 'Single Source Ripple' },
          { value: 1, label: 'Dual-Source Interference' },
        ],
      },
    ],
    procedure: [
      'Toggle between Single Source and Dual-Source Interference.',
      'Shorten wavelength λ and observe closer nodal interference fringes.',
    ],
    expectedObservations: [
      'Wave propagation velocity equals frequency multiplied by wavelength (v = fλ).',
      'Dual-source mode reveals stationary nodal lines of destructive interference.',
    ],
    vivaQuestions: [
      { question: 'What happens to wave energy when amplitude doubles?', answer: 'Wave intensity/energy is proportional to A², so doubling amplitude quadruples energy.' },
    ],
    inspectableParts: [
      { id: 'wave_mesh', name: '3D Ripple Surface', role: 'Propagation Medium', description: 'Real-time vertex-displaced wave field obeying superposition.' },
    ],
  },
  {
    id: 'phys_optics',
    title: 'Optics Bench: Convex Lens, Refraction & Ray Tracing',
    subject: 'physics',
    sceneFamily: 'physics_optics',
    difficulty: 'Intermediate',
    durationMin: 14,
    featured: true,
    tagline: 'Trace principal laser rays through a 3D converging/diverging optical lens and compute magnification.',
    objective: 'Verify the thin lens equation 1/f = 1/d_o + 1/d_i and explore real vs virtual image formation.',
    theory: 'Light rays parallel to the optical axis refract through the focal point F. Moving the object inside focal length f transitions the image from real and inverted to virtual and upright.',
    formula: '1/f = 1/d_o + 1/d_i  |  M = −d_i / d_o',
    parameters: [
      { key: 'focalLength', label: 'Focal Length (f)', unit: 'm', min: 1.0, max: 4.5, step: 0.1, defaultValue: 2.2 },
      { key: 'objectDistance', label: 'Object Distance (d₀)', unit: 'm', min: 1.5, max: 7.5, step: 0.1, defaultValue: 4.5 },
      { key: 'refractiveIndex', label: 'Glass Index (n)', unit: '', min: 1.0, max: 2.4, step: 0.05, defaultValue: 1.5 },
      {
        key: 'lensMode',
        label: 'Optic Type',
        unit: '',
        min: 0,
        max: 1,
        step: 1,
        defaultValue: 0,
        options: [
          { value: 0, label: 'Convex Converging Lens' },
          { value: 1, label: 'Concave Diverging Lens' },
        ],
      },
    ],
    procedure: [
      'Position object at d₀ = 2f (4.4 m when f = 2.2 m) and confirm magnification M = −1.0.',
      'Slide d₀ closer than f and observe the transition from real inverted to virtual magnified image.',
    ],
    expectedObservations: [
      'At d₀ > f with a convex lens, rays converge to form an inverted real image.',
      'Higher refractive index n bends rays more sharply according to Snell’s law.',
    ],
    vivaQuestions: [
      { question: 'What does a negative magnification M mean?', answer: 'It indicates that the formed image is inverted relative to the object.' },
    ],
    inspectableParts: [
      { id: 'lens', name: 'Optical Glass Lens', role: 'Refracting Element', description: 'Bends incident laser rays according to focal length f.' },
      { id: 'object_arrow', name: 'Illuminated Object', role: 'Ray Source', description: 'Emits principal parallel, central, and focal rays.' },
    ],
  },
  {
    id: 'phys_em_induction',
    title: 'Electromagnetic Induction & Magnetic Field Lines',
    subject: 'physics',
    sceneFamily: 'physics_electromagnetism',
    difficulty: 'Advanced',
    durationMin: 12,
    tagline: 'Oscillate a bar magnet through a copper solenoid to induce live Faraday EMF & galvanometer deflection.',
    objective: 'Verify Faraday’s Law of Electromagnetic Induction ε = −N (dΦ/dt).',
    theory: 'A time-varying magnetic flux through a conducting coil induces an electromotive force (EMF) proportional to the number of turns N and the rate of change of magnetic flux.',
    formula: 'ε = −N · (dΦ_B / dt)  |  ε_peak ∝ N · B · ω',
    parameters: [
      { key: 'coilTurns', label: 'Solenoid Turns (N)', unit: 'turns', min: 5, max: 40, step: 1, defaultValue: 18 },
      { key: 'magnetSpeed', label: 'Oscillation Speed (ω)', unit: 'rad/s', min: 0.5, max: 5.0, step: 0.1, defaultValue: 2.2 },
      { key: 'fieldStrength', label: 'Magnet Strength (B)', unit: 'T', min: 0.2, max: 2.0, step: 0.1, defaultValue: 1.0 },
    ],
    procedure: [
      'Observe the induced alternating voltage as the magnet reciprocates inside the copper coil.',
      'Double the number of turns N and verify that peak induced EMF doubles.',
    ],
    expectedObservations: [
      'Induced EMF reverses polarity whenever the magnet reverses direction (Lenz’s Law).',
      'Faster magnet motion produces steeper flux change and higher galvanometer voltage.',
    ],
    vivaQuestions: [
      { question: 'What does the minus sign in Faraday’s law signify?', answer: 'Lenz’s Law: the induced current creates a magnetic field opposing the change in flux that produced it.' },
    ],
    inspectableParts: [
      { id: 'magnet', name: 'Dipole Bar Magnet', role: 'Flux Source', description: 'North (red) and South (blue) poles generating toroidal field loops.' },
      { id: 'coil', name: 'Copper Solenoid', role: 'Inductor Winding', description: 'Captures changing magnetic flux to generate induced voltage.' },
    ],
  },
  {
    id: 'phys_freefall',
    title: 'Gravity & Air Resistance Free-Fall Drop Tower',
    subject: 'physics',
    sceneFamily: 'physics_gravity_freefall',
    difficulty: 'Beginner',
    durationMin: 10,
    tagline: 'Drop spheres in vacuum vs air drag and track acceleration toward terminal velocity.',
    objective: 'Compare ideal vacuum free-fall against quadratic air resistance and compute terminal speed.',
    theory: 'Without air drag, y(t) = h₀ − ½gt². With drag force F_d = k v², net acceleration drops to zero as velocity asymptotically reaches terminal speed v_t = √(mg / k).',
    formula: 'v_terminal = √(m·g / c_d)  |  t_vacuum = √(2h / g)',
    parameters: [
      { key: 'dropHeight', label: 'Drop Height (h)', unit: 'm', min: 5, max: 80, step: 1, defaultValue: 35 },
      { key: 'gravity', label: 'Gravity (g)', unit: 'm/s²', min: 1.62, max: 24.79, step: 0.1, defaultValue: 9.81 },
      { key: 'dragCoeff', label: 'Air Drag (c_d)', unit: 'kg/m', min: 0, max: 0.6, step: 0.02, defaultValue: 0.08 },
      { key: 'mass', label: 'Object Mass (m)', unit: 'kg', min: 0.5, max: 20, step: 0.5, defaultValue: 4 },
    ],
    procedure: [
      'Set air drag c_d = 0 to measure pure vacuum fall time.',
      'Increase c_d to 0.30 and compare the live velocity curve approaching terminal velocity.',
    ],
    expectedObservations: [
      'In vacuum, heavy and light objects strike the ground simultaneously.',
      'With drag, heavier spheres achieve higher terminal velocities.',
    ],
    vivaQuestions: [
      { question: 'What is the net force at terminal velocity?', answer: 'Zero — upward aerodynamic drag exactly balances downward gravitational weight.' },
    ],
    inspectableParts: [
      { id: 'drop_ball', name: 'Test Drop Sphere', role: 'Falling Body', description: 'Subject to downward gravity and upward aerodynamic drag.' },
    ],
  },

  // ===================== CHEMISTRY (5 — STRICTLY EDUCATIONAL SAFE) =====================
  {
    id: 'chem_periodic_atom',
    title: '3D Atomic Structure & Electron Shell Explorer',
    subject: 'chemistry',
    sceneFamily: 'chemistry_atom_bohr',
    difficulty: 'Beginner',
    durationMin: 10,
    featured: true,
    tagline: 'Inspect 3D Bohr shells, nucleus protons/neutrons, and valence electron configurations (H through Ca).',
    objective: 'Explore how atomic number Z determines shell filling (2, 8, 8, 2) and chemical valence behavior.',
    theory: 'Electrons occupy quantized energy shells around a dense proton-neutron nucleus. Valence electrons in the outermost shell govern bonding and periodic group reactivity.',
    formula: 'Shell capacity = 2n²  |  Z = Protons = Neutral Electrons',
    safetyNote: 'Safe educational atomic visualization.',
    parameters: [
      { key: 'atomicNumber', label: 'Atomic Number (Z: H→Ca)', unit: '', min: 1, max: 20, step: 1, defaultValue: 6 },
      { key: 'orbitSpeed', label: 'Electron Orbit Speed', unit: '×', min: 0.2, max: 3.0, step: 0.1, defaultValue: 1.0 },
      {
        key: 'showOrbitals',
        label: 'Shell Rings',
        unit: '',
        min: 0,
        max: 1,
        step: 1,
        defaultValue: 1,
        options: [
          { value: 0, label: 'Hide Rings' },
          { value: 1, label: 'Show Energy Shells' },
        ],
      },
    ],
    procedure: [
      'Inspect Carbon (Z = 6: 2, 4), Oxygen (Z = 8: 2, 6), Neon (Z = 10: 2, 8), and Sodium (Z = 11: 2, 8, 1).',
      'Click the nucleus or electron shells to inspect subatomic roles.',
    ],
    expectedObservations: [
      'Noble gases (He, Ne, Ar) exhibit completely filled valence shells.',
      'Adding a single proton from Ne (10) to Na (11) opens a brand-new 3rd energy shell.',
    ],
    vivaQuestions: [
      { question: 'Why is Neon chemically inert?', answer: 'Its outer n=2 shell holds a complete octet of 8 valence electrons, yielding high stability.' },
    ],
    inspectableParts: [
      { id: 'nucleus', name: 'Atomic Nucleus', role: 'Positive Core', description: 'Tightly bound cluster of protons (+) and neutral neutrons.' },
      { id: 'electron', name: 'Valence Electron', role: 'Bonding Carrier', description: 'Orbits the outermost shell and participates in covalent/ionic bonding.' },
    ],
  },
  {
    id: 'chem_molecules',
    title: '3D Molecular Geometry & VSEPR Bonding Lab',
    subject: 'chemistry',
    sceneFamily: 'chemistry_molecule',
    difficulty: 'Beginner',
    durationMin: 12,
    featured: true,
    tagline: 'Rotate and inspect 3D ball-and-stick molecules: H₂O, CO₂, CH₄, NH₃, Benzene (C₆H₆), and NaCl Lattice.',
    objective: 'Identify molecular bond angles, covalent vs ionic bonding, and 3D VSEPR spatial geometry.',
    theory: 'Valence Shell Electron Pair Repulsion (VSEPR) arranges electron domains as far apart as possible, producing bent (104.5°), linear (180°), trigonal pyramidal (107°), and tetrahedral (109.5°) geometries.',
    formula: 'VSEPR Geometry: H₂O (104.5°), CH₄ (109.5°), CO₂ (180°)',
    safetyNote: 'Safe molecular geometry viewer.',
    parameters: [
      {
        key: 'moleculeIndex',
        label: 'Molecule Model',
        unit: '',
        min: 0,
        max: 5,
        step: 1,
        defaultValue: 0,
        options: [
          { value: 0, label: 'Water (H₂O · Bent 104.5°)' },
          { value: 1, label: 'Carbon Dioxide (CO₂ · Linear 180°)' },
          { value: 2, label: 'Methane (CH₄ · Tetrahedral 109.5°)' },
          { value: 3, label: 'Ammonia (NH₃ · Trigonal Pyramidal)' },
          { value: 4, label: 'Benzene Ring (C₆H₆ · Aromatic)' },
          { value: 5, label: 'Sodium Chloride (NaCl · Ionic Lattice)' },
        ],
      },
      { key: 'bondScale', label: 'Bond Length Scale', unit: '×', min: 0.7, max: 1.5, step: 0.05, defaultValue: 1.0 },
      { key: 'thermalMotion', label: 'Thermal Vibration', unit: '', min: 0, max: 1.5, step: 0.05, defaultValue: 0.25 },
    ],
    procedure: [
      'Compare H₂O (bent, polar) against CO₂ (linear, symmetric nonpolar).',
      'Inspect CH₄’s 3D tetrahedral symmetry from multiple camera angles.',
      'Increase thermal vibration to observe molecular kinetic energy.',
    ],
    expectedObservations: [
      'Lone pairs on Oxygen compress H₂O’s bond angle from 109.5° to 104.5°.',
      'NaCl forms a repeating cubic crystal lattice rather than discrete covalent molecules.',
    ],
    vivaQuestions: [
      { question: 'Why is CO₂ nonpolar even though C=O bonds are polar?', answer: 'Its 180° linear geometry causes the two equal bond dipoles to point in opposite directions and cancel.' },
    ],
    inspectableParts: [
      { id: 'central_atom', name: 'Central Atom', role: 'VSEPR Hub', description: 'Determines hybridization (sp, sp², sp³) and molecular symmetry.' },
      { id: 'bond_cyl', name: 'Chemical Bond', role: 'Shared Electron Pair', description: 'Connects atoms with defined bond order and bond length.' },
    ],
  },
  {
    id: 'chem_titration_ph',
    title: 'Safe Acid-Base Titration & pH Scale Lab',
    subject: 'chemistry',
    sceneFamily: 'chemistry_titration_ph',
    difficulty: 'Intermediate',
    durationMin: 14,
    tagline: 'Add dilute base from a virtual 3D burette into an indicator flask and watch the exact pH equivalence jump.',
    objective: 'Determine the equivalence point of a strong acid–strong base neutralization and plot the sigmoidal pH curve.',
    theory: 'During neutralization H⁺ + OH⁻ → H₂O, pH rises gradually at first, jumps steeply at exact stoichiometric equivalence (pH = 7.0), and levels off in the alkaline region.',
    formula: 'M_a V_a = M_b V_b  |  pH = −log₁₀[H⁺]',
    safetyNote: 'Virtual dilute neutralization simulation for educational chemistry.',
    parameters: [
      { key: 'baseVolumeMl', label: 'Base Added (V_b)', unit: 'mL', min: 0, max: 50, step: 0.5, defaultValue: 18 },
      { key: 'acidMolarity', label: 'Acid Conc (M_a, 25mL)', unit: 'M', min: 0.05, max: 0.5, step: 0.01, defaultValue: 0.1 },
      { key: 'baseMolarity', label: 'Base Conc (M_b)', unit: 'M', min: 0.05, max: 0.5, step: 0.01, defaultValue: 0.1 },
    ],
    procedure: [
      'Start at V_b = 0 mL (acidic red/amber indicator) with 25 mL of 0.10 M acid.',
      'Gradually increase V_b toward 25.0 mL and observe the rapid universal-indicator color transition to green (pH 7).',
      'Add excess base beyond 25 mL to enter deep blue/violet alkaline territory.',
    ],
    expectedObservations: [
      'Equivalence occurs at V_eq = (M_a × 25) / M_b mL.',
      'Near equivalence, a 0.5 mL addition shifts pH by several full units.',
    ],
    vivaQuestions: [
      { question: 'What is the pH at equivalence for a strong acid titrated with a strong base at 25°C?', answer: 'Exactly pH 7.0 because the resulting salt is neutral.' },
    ],
    inspectableParts: [
      { id: 'burette', name: 'Graduated Burette', role: 'Titrant Dispenser', description: 'Delivers measured milliliters of base into the flask.' },
      { id: 'flask_liquid', name: 'Indicator Solution', role: 'Analyte Mixture', description: 'Changes color dynamically across the 0–14 pH spectrum.' },
    ],
  },
  {
    id: 'chem_gas_laws',
    title: 'States of Matter & Ideal Gas Law (PV = nRT)',
    subject: 'chemistry',
    sceneFamily: 'chemistry_gas_laws',
    difficulty: 'Intermediate',
    durationMin: 10,
    tagline: 'Compress a 3D piston cylinder and heat gas particles to verify Boyle’s and Charles’s laws.',
    objective: 'Observe how particle kinetic speed, container volume, and temperature determine gas pressure.',
    theory: 'Kinetic molecular theory relates average particle speed to √T and pressure to collision frequency per unit area: P = nRT / V.',
    formula: 'P · V = n · R · T   (R = 0.0821 L·atm / mol·K)',
    safetyNote: 'Safe thermodynamic gas simulation.',
    parameters: [
      { key: 'temperatureK', label: 'Temperature (T)', unit: 'K', min: 150, max: 650, step: 10, defaultValue: 300 },
      { key: 'volumeL', label: 'Chamber Volume (V)', unit: 'L', min: 1.0, max: 5.0, step: 0.1, defaultValue: 2.5 },
      { key: 'moles', label: 'Gas Moles (n)', unit: 'mol', min: 0.5, max: 3.0, step: 0.1, defaultValue: 1.0 },
    ],
    procedure: [
      'Hold T = 300 K constant and halve Volume V from 4.0 L to 2.0 L; confirm Pressure doubles (Boyle’s Law).',
      'Raise Temperature T to 600 K and watch gas molecules accelerate and collide more frequently.',
    ],
    expectedObservations: [
      'Pressure varies inversely with volume at fixed temperature.',
      'Cooling below 200 K visibly slows molecular thermal agitation.',
    ],
    vivaQuestions: [
      { question: 'Why must temperature be in Kelvin for PV = nRT?', answer: 'Kelvin starts at absolute zero (0 K), where ideal kinetic energy vanishes.' },
    ],
    inspectableParts: [
      { id: 'piston', name: 'Movable Piston Head', role: 'Volume Actuator', description: 'Compresses or expands the sealed gas chamber.' },
    ],
  },
  {
    id: 'chem_reactions',
    title: 'Safe Chemical Reaction & Stoichiometry Visualizer',
    subject: 'chemistry',
    sceneFamily: 'chemistry_reaction_balance',
    difficulty: 'Beginner',
    durationMin: 10,
    tagline: 'Visualize atom conservation across balanced educational reactions (Water Formation, Photosynthesis, Neutralization).',
    objective: 'Verify conservation of mass and atom counts between reactant and product molecules.',
    theory: 'Chemical reactions rearrange atoms without creating or destroying them. Balanced stoichiometric coefficients guarantee equal atom counts on both sides.',
    formula: '2 H₂ + O₂ → 2 H₂O  |  HCl + NaOH → NaCl + H₂O',
    safetyNote: 'Strictly conceptual molecular conservation model.',
    parameters: [
      {
        key: 'reactionPreset',
        label: 'Balanced Reaction',
        unit: '',
        min: 0,
        max: 2,
        step: 1,
        defaultValue: 0,
        options: [
          { value: 0, label: '2 H₂ + O₂ → 2 H₂O (Water Synthesis)' },
          { value: 1, label: 'C + O₂ → CO₂ (Carbon Oxidation)' },
          { value: 2, label: 'HCl + NaOH → NaCl + H₂O (Neutralization)' },
        ],
      },
      { key: 'reactionProgress', label: 'Reaction Coordinate', unit: '%', min: 0, max: 100, step: 2, defaultValue: 45 },
      { key: 'temperatureK', label: 'Thermal Energy (T)', unit: 'K', min: 250, max: 550, step: 10, defaultValue: 320 },
    ],
    procedure: [
      'Sweep Reaction Coordinate from 0% (reactants) through 50% (transition state) to 100% (products).',
      'Count atoms before and after to confirm mass conservation.',
    ],
    expectedObservations: [
      'Total atom count stays strictly constant across the entire reaction path.',
    ],
    vivaQuestions: [
      { question: 'Why must chemical equations be balanced?', answer: 'To obey the Law of Conservation of Mass — atoms are neither created nor destroyed.' },
    ],
    inspectableParts: [
      { id: 'reactant_cluster', name: 'Molecular Reactants', role: 'Reorganizing Atoms', description: 'Break and reform bonds along the reaction coordinate.' },
    ],
  },

  // ===================== BIOLOGY (5) =====================
  {
    id: 'bio_heart_anatomy',
    title: '3D Human Heart & Circulatory Anatomy Explorer',
    subject: 'biology',
    sceneFamily: 'biology_anatomy_heart',
    difficulty: 'Beginner',
    durationMin: 12,
    featured: true,
    tagline: 'Inspect a beating 3D four-chambered heart with aorta, pulmonary vessels, and live cardiac output.',
    objective: 'Identify cardiac chambers, oxygenated vs deoxygenated vessels, and calculate Cardiac Output (CO = HR × SV).',
    theory: 'The right side pumps deoxygenated blood to the lungs (pulmonary circuit), while the thicker left ventricle pumps oxygenated blood through the aorta to the entire body (systemic circuit).',
    formula: 'Cardiac Output = Heart Rate (BPM) × Stroke Volume (70 mL)',
    parameters: [
      { key: 'heartRateBpm', label: 'Heart Rate (BPM)', unit: 'bpm', min: 45, max: 180, step: 1, defaultValue: 72 },
      {
        key: 'explodedView',
        label: 'Anatomical View',
        unit: '',
        min: 0,
        max: 1,
        step: 1,
        defaultValue: 0,
        options: [
          { value: 0, label: 'Assembled Heart' },
          { value: 1, label: 'Exploded Chambers' },
        ],
      },
      { key: 'oxygenLevel', label: 'SpO₂ Saturation', unit: '%', min: 70, max: 100, step: 1, defaultValue: 98 },
    ],
    procedure: [
      'Observe normal resting beat (72 BPM) and click individual chambers & vessels to inspect their function.',
      'Toggle Exploded Chambers to view ventricles, atria, aorta, and vena cava clearly.',
      'Raise BPM to 150 (exercise state) and note the rise in Cardiac Output (L/min).',
    ],
    expectedObservations: [
      'Resting cardiac output averages ~5.0 L/min at 72 BPM.',
      'Systole contraction visibly pulses the ventricular myocardium.',
    ],
    vivaQuestions: [
      { question: 'Why is the left ventricular wall thicker than the right?', answer: 'It must generate much higher systemic pressure to pump blood throughout the entire body.' },
    ],
    inspectableParts: [
      { id: 'left_ventricle', name: 'Left Ventricle', role: 'Systemic Pump', description: 'Thick muscular chamber pumping oxygenated blood into the aorta.' },
      { id: 'right_ventricle', name: 'Right Ventricle', role: 'Pulmonary Pump', description: 'Pumps deoxygenated blood via pulmonary artery to the lungs.' },
      { id: 'aorta', name: 'Aortic Arch', role: 'Primary Artery', description: 'Largest artery distributing oxygen-rich blood to systemic circulation.' },
      { id: 'vena_cava', name: 'Superior Vena Cava', role: 'Venous Return', description: 'Returns deoxygenated blood from the upper body to the right atrium.' },
    ],
  },
  {
    id: 'bio_cell_3d',
    title: '3D Eukaryotic Animal & Plant Cell Explorer',
    subject: 'biology',
    sceneFamily: 'biology_cell',
    difficulty: 'Beginner',
    durationMin: 12,
    featured: true,
    tagline: 'Switch between cutaway 3D Animal and Plant cells and click organelles (Nucleus, Mitochondria, Chloroplasts).',
    objective: 'Differentiate eukaryotic organelles and compare plant-specific structures (cell wall, chloroplast, central vacuole) with animal cells.',
    theory: 'Eukaryotic cells compartmentalize biochemistry inside membrane-bound organelles: nucleus stores DNA, mitochondria synthesize ATP, and plant chloroplasts capture solar energy.',
    formula: 'ATP Yield: C₆H₁₂O₆ + 6 O₂ → 6 CO₂ + 6 H₂O + ~32 ATP',
    parameters: [
      {
        key: 'cellType',
        label: 'Cell Type',
        unit: '',
        min: 0,
        max: 1,
        step: 1,
        defaultValue: 0,
        options: [
          { value: 0, label: 'Animal Cell (Flexible Membrane)' },
          { value: 1, label: 'Plant Cell (Cell Wall + Chloroplasts)' },
        ],
      },
      {
        key: 'explodedView',
        label: 'Organelle Spread',
        unit: '',
        min: 0,
        max: 1,
        step: 1,
        defaultValue: 0,
        options: [
          { value: 0, label: 'Cutaway Cell' },
          { value: 1, label: 'Exploded Organelles' },
        ],
      },
      { key: 'metabolismRate', label: 'Metabolic Activity', unit: '×', min: 0.5, max: 2.5, step: 0.1, defaultValue: 1.0 },
    ],
    procedure: [
      'Click the Nucleus, Mitochondria, Golgi apparatus, and Membrane to inspect each structure.',
      'Switch from Animal Cell to Plant Cell to reveal the rigid Cellulose Wall, green Chloroplasts, and Central Vacuole.',
    ],
    expectedObservations: [
      'Plant cells feature a polygonal rigid cell wall and photosynthetic chloroplasts absent in animal cells.',
    ],
    vivaQuestions: [
      { question: 'Why are mitochondria called the powerhouse of the cell?', answer: 'They perform aerobic cellular respiration to produce most of the cell’s ATP energy.' },
    ],
    inspectableParts: [
      { id: 'nucleus', name: 'Cell Nucleus', role: 'Genetic Control Center', description: 'Houses chromosomal DNA and coordinates transcription.' },
      { id: 'mitochondria', name: 'Mitochondrion', role: 'ATP Generator', description: 'Site of Krebs cycle and oxidative phosphorylation.' },
      { id: 'chloroplast', name: 'Chloroplast (Plant)', role: 'Photosynthesis Organelle', description: 'Contains chlorophyll thylakoids converting sunlight into glucose.' },
      { id: 'vacuole', name: 'Central Vacuole', role: 'Turgor & Storage', description: 'Maintains water pressure and stores nutrients in plant cells.' },
    ],
  },
  {
    id: 'bio_dna_helix',
    title: '3D DNA Double Helix & Base-Pair Genetics',
    subject: 'biology',
    sceneFamily: 'biology_dna',
    difficulty: 'Intermediate',
    durationMin: 12,
    tagline: 'Rotate and unzip a 3D DNA double helix with color-coded A–T and C–G complementary base pairs.',
    objective: 'Examine antiparallel sugar-phosphate backbones, Chargaff base-pairing rules, and helicase unzipping.',
    theory: 'DNA consists of two antiparallel polynucleotide strands wound in a right-handed helix (~10.5 base pairs per full turn), stabilized by hydrogen bonds between A=T (2 bonds) and C≡G (3 bonds).',
    formula: 'Chargaff Rule: [A] = [T], [C] = [G]  |  Pitch = 3.4 nm / 10 bp',
    parameters: [
      { key: 'basePairs', label: 'Base Pairs (bp)', unit: 'bp', min: 8, max: 20, step: 1, defaultValue: 14 },
      { key: 'unzipProgress', label: 'Helicase Unzip', unit: '', min: 0, max: 1, step: 0.05, defaultValue: 0 },
      { key: 'twistSpeed', label: 'Helix Rotation', unit: '×', min: 0, max: 2, step: 0.1, defaultValue: 0.6 },
    ],
    procedure: [
      'Inspect the complementary color-coded rungs: Adenine (cyan) pairs with Thymine (amber); Cytosine (emerald) pairs with Guanine (rose).',
      'Slide Helicase Unzip from 0 to 1 to visualize the replication fork separating both template strands.',
    ],
    expectedObservations: [
      'A–T and C–G pairs maintain uniform helix diameter (~2.0 nm).',
      'Unzipping breaks hydrogen bonds while preserving covalent sugar-phosphate backbones.',
    ],
    vivaQuestions: [
      { question: 'Why do C–G rich DNA regions melt at higher temperatures?', answer: 'C–G pairs form 3 hydrogen bonds compared to 2 in A–T pairs.' },
    ],
    inspectableParts: [
      { id: 'backbone', name: 'Sugar-Phosphate Backbone', role: 'Structural Strand', description: 'Alternating deoxyribose sugars and phosphate groups running 5′→3′.' },
      { id: 'base_pair', name: 'Complementary Base Pair', role: 'Genetic Code Rung', description: 'Purine-pyrimidine hydrogen-bonded pair encoding genetic sequence.' },
    ],
  },
  {
    id: 'bio_mitosis',
    title: 'Cell Division: 3D Mitosis Stage Simulator',
    subject: 'biology',
    sceneFamily: 'biology_mitosis',
    difficulty: 'Intermediate',
    durationMin: 10,
    tagline: 'Scrub seamlessly through Prophase, Metaphase, Anaphase, Telophase, and Cytokinesis in 3D.',
    objective: 'Track sister chromatid alignment, spindle fiber traction, and equal nuclear division.',
    theory: 'Mitosis produces two genetically identical diploid daughter cells by condensing chromosomes (Prophase), aligning them at the equator (Metaphase), separating sister chromatids (Anaphase), and pinching the membrane (Cytokinesis).',
    formula: '1 Diploid Cell (2n) → 2 Identical Diploid Cells (2n)',
    parameters: [
      { key: 'stageProgress', label: 'Mitosis Timeline', unit: '%', min: 0, max: 100, step: 2, defaultValue: 35 },
      { key: 'chromosomePairs', label: 'Chromosome Pairs', unit: 'pairs', min: 2, max: 6, step: 1, defaultValue: 4 },
    ],
    procedure: [
      'Slide Mitosis Timeline across 0–25% (Prophase), 25–50% (Metaphase), 50–75% (Anaphase), and 75–100% (Telophase/Cytokinesis).',
    ],
    expectedObservations: [
      'Chromosomes line up strictly along the equatorial metaphase plate at ~40%.',
      'Cell membrane cleaves into two symmetric daughter cells above 85%.',
    ],
    vivaQuestions: [
      { question: 'During which phase do sister chromatids separate?', answer: 'Anaphase, pulled toward opposite spindle poles.' },
    ],
    inspectableParts: [
      { id: 'chromatid', name: 'Sister Chromatids', role: 'Replicated DNA', description: 'Identical DNA copies joined at a centromere until Anaphase.' },
    ],
  },
  {
    id: 'bio_photosynthesis',
    title: 'Chloroplast Photosynthesis & Light Energy Lab',
    subject: 'biology',
    sceneFamily: 'biology_photosynthesis',
    difficulty: 'Beginner',
    durationMin: 10,
    tagline: 'Adjust sunlight intensity, CO₂ concentration, and temperature to watch oxygen bubbles & glucose output.',
    objective: 'Identify limiting factors (light, CO₂, temperature) governing photosynthetic rate inside a 3D chloroplast.',
    theory: 'Chlorophyll absorbs photons to split water and fix CO₂ into glucose. Rate climbs with light and CO₂ until saturating or enzyme denaturation above ~38°C.',
    formula: '6 CO₂ + 6 H₂O + Light → C₆H₁₂O₆ + 6 O₂',
    parameters: [
      { key: 'lightIntensity', label: 'Light Intensity', unit: '%', min: 0, max: 100, step: 5, defaultValue: 75 },
      { key: 'co2Ppm', label: 'CO₂ Level', unit: 'ppm', min: 100, max: 1000, step: 20, defaultValue: 420 },
      { key: 'temperatureC', label: 'Temperature', unit: '°C', min: 5, max: 45, step: 1, defaultValue: 25 },
    ],
    procedure: [
      'Vary temperature from 10°C to 45°C and observe optimal enzymatic rate near 25–30°C.',
      'Drop light intensity to 0% and verify O₂ emission halts.',
    ],
    expectedObservations: [
      'Photosynthetic output drops sharply above 38°C due to Rubisco enzyme denaturation.',
    ],
    vivaQuestions: [
      { question: 'Where do the light-dependent reactions take place?', answer: 'Across the thylakoid membranes inside grana stacks.' },
    ],
    inspectableParts: [
      { id: 'granum', name: 'Thylakoid Granum', role: 'Light Harvester', description: 'Stacked chlorophyll discs capturing solar photons.' },
    ],
  },

  // ===================== SIGNATURE: ELECTRONICS & ROBOTICS (2 FLAGSHIP LABS) =====================
  {
    id: 'elec_breadboard_arduino',
    title: 'Virtual Breadboard, Ohm Law & Arduino / ESP32 Lab',
    subject: 'electronics',
    sceneFamily: 'electronics_breadboard',
    difficulty: 'Beginner',
    durationMin: 20,
    featured: true,
    tagline: 'Place resistors, LEDs, switches, LCDs & sensors on a 3D breadboard, wire pins, and run real Arduino/ESP32 sketches.',
    objective: 'Design low-voltage DC circuits, verify Ohm’s Law V = I·R, prevent LED overcurrent, and control hardware with Arduino C++.',
    theory: 'Current through a series LED circuit is I = (V_supply − V_f) / R. Microcontroller digital pins toggle 5V/3.3V logic and PWM signals to drive LEDs, motors, servos, and 16×2 LCD displays.',
    formula: 'V = I · R  |  I_LED = (V_s − V_f) / R  |  P = V · I',
    safetyNote: 'Safe low-voltage (3.3V–9V) educational electronics simulation.',
    parameters: [
      { key: 'supplyVoltage', label: 'Supply Voltage (V_s)', unit: 'V', min: 3.3, max: 9.0, step: 0.1, defaultValue: 5.0 },
      { key: 'resistorOhms', label: 'Series Resistor (R)', unit: 'Ω', min: 100, max: 2200, step: 20, defaultValue: 220 },
      { key: 'obstacleCm', label: 'Sensor Distance', unit: 'cm', min: 5, max: 120, step: 1, defaultValue: 45 },
    ],
    procedure: [
      'Inspect the 3D Breadboard, Arduino Uno/ESP32 board, color-coded Resistor, glowing LEDs, and live 16×2 LCD display.',
      'Add or toggle components in the Electronics Studio panel and switch boards (Arduino Uno, Mega, ESP32).',
      'Lower resistor R toward 100Ω at 9V to see the live overcurrent warning and current jump.',
      'Edit the Arduino sketch (e.g., change digitalWrite or servo.write) and click Run Sketch to see instant 3D response!',
    ],
    expectedObservations: [
      'LED brightness scales directly with current and PWM duty cycle.',
      'Live 16×2 LCD updates text directly from lcd.print() commands in your sketch.',
    ],
    vivaQuestions: [
      { question: 'Why is a series resistor mandatory with an LED?', answer: 'LEDs have very low internal resistance once forward-biased; a resistor limits current (typically 10–20 mA) to prevent burnout.' },
      { question: 'What is the difference between digitalWrite and analogWrite?', answer: 'digitalWrite outputs binary HIGH/LOW, while analogWrite produces a 0–255 PWM duty cycle signal.' },
    ],
    inspectableParts: [
      { id: 'mcu_board', name: 'Microcontroller Board', role: 'Programmable Controller', description: 'Executes Arduino C++ logic to drive digital, PWM, and I2C pins.' },
      { id: 'breadboard', name: 'Solderless Breadboard', role: 'Prototyping Matrix', description: 'Interconnects resistors, LEDs, switches, and sensors without solder.' },
      { id: 'lcd_screen', name: '16×2 Character LCD', role: 'Live Display Module', description: 'Renders real-time telemetry and messages from your Arduino code.' },
    ],
  },
  {
    id: 'robo_autonomous_rover',
    title: '3D Robotics Workbench: Ultrasonic Rover & Servo Arm',
    subject: 'robotics',
    sceneFamily: 'robotics_rover_arm',
    difficulty: 'Intermediate',
    durationMin: 20,
    featured: true,
    tagline: 'Program a 3D 4-wheel ultrasonic rover and articulated servo arm using safe live Arduino code.',
    objective: 'Combine HC-SR04 ultrasonic distance sensing, PWM motor control, and servo kinematics into an autonomous robot.',
    theory: 'Ultrasonic sensors measure distance d = (v_sound · Δt) / 2. Closed-loop robotics software reads sensor distance each loop cycle to steer wheels and articulate servo joints.',
    formula: 'd = (343 m/s · t_echo) / 2  |  ω_wheel ∝ PWM / 255',
    safetyNote: 'Safe virtual 3D robotics simulator.',
    parameters: [
      { key: 'servoAngle', label: 'Arm Servo Target', unit: '°', min: 0, max: 180, step: 1, defaultValue: 65 },
      { key: 'obstacleCm', label: 'Obstacle Distance', unit: 'cm', min: 5, max: 120, step: 1, defaultValue: 40 },
      { key: 'motorPower', label: 'Drive PWM Power', unit: '%', min: 0, max: 100, step: 5, defaultValue: 65 },
    ],
    procedure: [
      'Load the "Ultrasonic Obstacle-Avoiding Rover" sketch in the Electronics & Robotics Studio.',
      'Drag the Obstacle Distance slider below 25 cm and watch the 3D rover detect the barrier, trigger the alert LED, sweep the servo arm, and steer away!',
      'Adjust Servo Target or edit servo.write(...) directly in the code editor.',
    ],
    expectedObservations: [
      'When obstacle distance falls below threshold, autonomous avoidance logic halts forward drive and steers.',
      'Servo horn rotates smoothly to the exact angle commanded by the sketch.',
    ],
    vivaQuestions: [
      { question: 'Why divide ultrasonic echo travel time by 2?', answer: 'Because the acoustic pulse travels to the obstacle and reflects back — twice the one-way distance.' },
    ],
    inspectableParts: [
      { id: 'rover_chassis', name: '4WD Autonomous Rover', role: 'Mobile Robot Platform', description: 'Drives four motorized wheels based on PWM throttle and steering commands.' },
      { id: 'ultrasonic_head', name: 'HC-SR04 Ultrasonic Sensor', role: 'Rangefinder', description: 'Emits 40 kHz pulses to detect barriers 2–400 cm ahead.' },
      { id: 'servo_arm', name: 'Articulated Servo Arm', role: 'Manipulator Joint', description: 'Rotates accurately across 0°–180° via PWM control pulses.' },
    ],
  },

  // ===================== MATHEMATICS (4) =====================
  {
    id: 'math_surface_3d',
    title: '3D Multivariable Surface Plotter z = f(x, y)',
    subject: 'mathematics',
    sceneFamily: 'math_surface_3d',
    difficulty: 'Intermediate',
    durationMin: 12,
    featured: true,
    tagline: 'Plot and orbit real-time 3D height-colored mathematical surfaces: Ripple, Paraboloid, Saddle, and Egg-Carton.',
    objective: 'Visualize multivariable functions z = f(x, y), critical points, saddle geometry, and partial derivatives.',
    theory: 'A two-variable scalar function maps each (x, y) domain point to height z. Local extrema and saddle points occur where the gradient ∇f = (∂f/∂x, ∂f/∂y) = (0, 0).',
    formula: 'z = A · sin(f·√(x² + y²))  |  z = A · (x² − y²) / 4',
    parameters: [
      {
        key: 'functionPreset',
        label: 'Surface Equation',
        unit: '',
        min: 0,
        max: 3,
        step: 1,
        defaultValue: 0,
        options: [
          { value: 0, label: 'Radial Sinc Wave: A·sin(fr)/(1+0.3r)' },
          { value: 1, label: 'Hyperbolic Saddle: A·(x² − y²)/6' },
          { value: 2, label: 'Elliptic Paraboloid: A·(x² + y²)/8' },
          { value: 3, label: 'Harmonic Grid: A·cos(fx)·sin(fy)' },
        ],
      },
      { key: 'frequency', label: 'Spatial Frequency (f)', unit: '', min: 0.5, max: 3.0, step: 0.1, defaultValue: 1.2 },
      { key: 'amplitude', label: 'Amplitude Scale (A)', unit: '', min: 0.3, max: 2.2, step: 0.1, defaultValue: 1.2 },
    ],
    procedure: [
      'Switch between Radial Wave, Saddle, Paraboloid, and Harmonic Grid.',
      'Orbit to inspect the saddle point at (0, 0) where curvature curves up along X and down along Y.',
    ],
    expectedObservations: [
      'Color gradient maps low z-values (indigo/cyan) to peak maxima (violet/amber).',
    ],
    vivaQuestions: [
      { question: 'How do you identify a saddle point using the Hessian determinant?', answer: 'When ∂f/∂x = ∂f/∂y = 0 and D = f_xx·f_yy − (f_xy)² < 0.' },
    ],
    inspectableParts: [
      { id: 'surface_plot', name: '3D Scalar Surface', role: 'z = f(x,y) Manifold', description: 'Vertex-colored mesh computed directly from the selected equation.' },
    ],
  },
  {
    id: 'math_vectors_3d',
    title: '3D Vectors, Dot Product & Cross Product Normal',
    subject: 'mathematics',
    sceneFamily: 'math_vectors_3d',
    difficulty: 'Intermediate',
    durationMin: 10,
    tagline: 'Manipulate 3D vectors A and B to observe the orthogonal cross product A × B and spanned parallelogram area.',
    objective: 'Compute dot product A·B, angle θ between vectors, and right-hand-rule cross product A × B.',
    theory: 'A·B = |A||B|cos(θ) measures directional alignment, while |A × B| = |A||B|sin(θ) equals the area of the parallelogram formed by A and B and points perpendicular to their plane.',
    formula: 'A · B = |A||B|cos θ  |  |A × B| = |A||B|sin θ',
    parameters: [
      { key: 'ax', label: 'Vector A (x)', unit: '', min: -4, max: 4, step: 0.2, defaultValue: 3 },
      { key: 'ay', label: 'Vector A (y)', unit: '', min: -4, max: 4, step: 0.2, defaultValue: 1.5 },
      { key: 'bx', label: 'Vector B (x)', unit: '', min: -4, max: 4, step: 0.2, defaultValue: 1 },
      { key: 'bz', label: 'Vector B (z)', unit: '', min: -4, max: 4, step: 0.2, defaultValue: 3 },
    ],
    procedure: [
      'Align A and B nearly parallel and observe |A × B| shrinking toward zero.',
      'Set A perpendicular to B and watch the cyan cross-product vector maximize.',
    ],
    expectedObservations: [
      'A × B always remains orthogonal to both A and B.',
    ],
    vivaQuestions: [
      { question: 'What does A · B = 0 imply for nonzero vectors?', answer: 'Vectors A and B are orthogonal (90° apart).' },
    ],
    inspectableParts: [
      { id: 'cross_vec', name: 'Cross Product (A × B)', role: 'Normal Vector', description: 'Perpendicular to the plane spanned by A and B.' },
    ],
  },
  {
    id: 'math_geometry_solids',
    title: '3D Geometry Solids & Matrix Transformations',
    subject: 'mathematics',
    sceneFamily: 'math_geometry_solids',
    difficulty: 'Beginner',
    durationMin: 10,
    tagline: 'Explore 3D geometric solids (Cube, Icosahedron, Torus, Cone, Cylinder) with shear matrix transforms.',
    objective: 'Compute exact volume, surface area, Euler characteristic V − E + F = 2, and linear matrix shear effects.',
    theory: 'A 3D shear transformation matrix shifts coordinates linearly along one axis while preserving overall volume (determinant = 1).',
    formula: 'V − E + F = 2  |  det(Shear Matrix) = 1',
    parameters: [
      {
        key: 'solidType',
        label: '3D Geometric Solid',
        unit: '',
        min: 0,
        max: 4,
        step: 1,
        defaultValue: 1,
        options: [
          { value: 0, label: 'Cube (Hexahedron)' },
          { value: 1, label: 'Icosahedron (20 Faces)' },
          { value: 2, label: 'Torus (Donut Manifold)' },
          { value: 3, label: 'Right Circular Cone' },
          { value: 4, label: 'Right Cylinder' },
        ],
      },
      { key: 'radius', label: 'Characteristic Radius (r)', unit: 'm', min: 0.6, max: 2.4, step: 0.1, defaultValue: 1.4 },
      { key: 'shearX', label: 'Linear Shear (k_xy)', unit: '', min: -0.8, max: 0.8, step: 0.05, defaultValue: 0 },
    ],
    procedure: [
      'Switch solids and inspect volume vs surface-area scaling with radius r.',
      'Apply positive and negative matrix shear and confirm volume invariance.',
    ],
    expectedObservations: [
      'Volume scales as r³ while surface area scales as r².',
    ],
    vivaQuestions: [
      { question: 'Does a pure shear transformation change a solid’s volume?', answer: 'No — the determinant of a shear matrix is 1, so volume is preserved.' },
    ],
    inspectableParts: [
      { id: 'geo_solid', name: 'Transformed 3D Solid', role: 'Geometric Manifold', description: 'Displays vertices, wireframe edges, and matrix shear deformation.' },
    ],
  },
  {
    id: 'math_calculus_riemann',
    title: '3D Calculus: Derivative Tangent & Riemann Volume',
    subject: 'mathematics',
    sceneFamily: 'math_calculus_riemann',
    difficulty: 'Advanced',
    durationMin: 12,
    tagline: 'Increase 3D Riemann column partitions to watch numerical integration converge and move the tangent slope probe.',
    objective: 'Connect derivative slope f′(x) and definite integral approximation Σ f(x_i)Δx visually in 3D.',
    theory: 'As partition count n → ∞, the sum of rectangular prism volumes converges to the exact definite integral ∫ f(x) dx.',
    formula: '∫ f(x) dx = lim (n→∞) Σ f(x_i) Δx  |  m_tangent = f′(x₀)',
    parameters: [
      { key: 'partitions', label: 'Riemann Partitions (n)', unit: 'bars', min: 4, max: 16, step: 1, defaultValue: 8 },
      { key: 'probeX', label: 'Derivative Probe (x₀)', unit: '', min: -2.5, max: 2.5, step: 0.1, defaultValue: 1.0 },
      { key: 'curvature', label: 'Curve Scale (k)', unit: '', min: 0.3, max: 2.0, step: 0.1, defaultValue: 1.0 },
    ],
    procedure: [
      'Raise partitions n from 4 to 16 and watch the Riemann error decrease.',
      'Move probe x₀ across x = 0 to observe the tangent slope flip sign.',
    ],
    expectedObservations: [
      'Higher n reduces approximation error monotonically.',
    ],
    vivaQuestions: [
      { question: 'What is the geometric meaning of the Fundamental Theorem of Calculus?', answer: 'Differentiation and integration are inverse operations: the rate of change of accumulated area equals the curve height.' },
    ],
    inspectableParts: [
      { id: 'riemann_bars', name: 'Riemann Columns', role: 'Area Approximation', description: 'Discrete 3D prisms summing to the approximate integral.' },
    ],
  },

  // ===================== ASTRONOMY (3) =====================
  {
    id: 'astro_solar_system',
    title: '3D Solar System & Keplerian Orbital Mechanics',
    subject: 'astronomy',
    sceneFamily: 'astronomy_solar_system',
    difficulty: 'Beginner',
    durationMin: 12,
    featured: true,
    tagline: 'Orbit the glowing Sun and planets obeying Kepler’s Third Law (T² ∝ a³) with clickable planetary inspector.',
    objective: 'Compare inner rocky planets and outer gas giants, orbital velocities, and Keplerian period scaling.',
    theory: 'According to Kepler’s Third Law, a planet’s orbital period squared is proportional to the cube of its semi-major axis (T² = a³ in years & AU). Inner planets orbit dramatically faster.',
    formula: 'T² = (4π² / GM) · a³  |  v_orbit = √(GM / r)',
    parameters: [
      { key: 'timeScale', label: 'Orbital Time Speed', unit: '×', min: 0.2, max: 4.0, step: 0.1, defaultValue: 1.0 },
      {
        key: 'showOrbits',
        label: 'Orbital Paths',
        unit: '',
        min: 0,
        max: 1,
        step: 1,
        defaultValue: 1,
        options: [
          { value: 0, label: 'Hide Orbits' },
          { value: 1, label: 'Show Kepler Orbits' },
        ],
      },
      { key: 'eccentricityBoost', label: 'Orbital Ellipticity', unit: '', min: 0, max: 0.5, step: 0.02, defaultValue: 0.08 },
    ],
    procedure: [
      'Click the Sun, Earth, Mars, or Saturn (with rings) to inspect orbital period and velocity.',
      'Increase Orbital Ellipticity to observe Kepler’s 2nd Law speed variations.',
    ],
    expectedObservations: [
      'Mercury completes multiple revolutions while Jupiter barely advances along its outer track.',
    ],
    vivaQuestions: [
      { question: 'Why does Earth orbit faster than Mars?', answer: 'Earth is closer to the Sun, so gravitational centripetal acceleration GM/r² is stronger, yielding higher v = √(GM/r).' },
    ],
    inspectableParts: [
      { id: 'sun', name: 'The Sun (G2V Star)', role: 'Central Gravity Well', description: 'Contains 99.86% of the Solar System mass.' },
      { id: 'earth', name: 'Earth (1.00 AU)', role: 'Habitable Terrestrial Planet', description: 'Orbital period 365.25 days, mean speed 29.78 km/s.' },
      { id: 'saturn', name: 'Saturn (9.58 AU)', role: 'Ringed Gas Giant', description: 'Iconic icy ring system, 29.45-year orbital period.' },
    ],
  },
  {
    id: 'astro_black_hole',
    title: 'Black Hole Accretion Disk & Gravitational Lensing',
    subject: 'astronomy',
    sceneFamily: 'astronomy_black_hole',
    difficulty: 'Advanced',
    durationMin: 10,
    tagline: 'Adjust stellar black hole mass to compute Schwarzschild event horizon radius and relativistic accretion glow.',
    objective: 'Calculate Schwarzschild radius R_s = 2GM/c² and inspect photon-sphere orbital dynamics.',
    theory: 'Inside the Schwarzschild radius, escape velocity exceeds the speed of light c. Infalling matter heats via friction into a luminous rotating accretion disk.',
    formula: 'R_s = 2GM / c² ≈ 2.95 km × (M / M_☉)',
    parameters: [
      { key: 'solarMasses', label: 'Black Hole Mass', unit: 'M☉', min: 3, max: 50, step: 1, defaultValue: 12 },
      { key: 'spinRate', label: 'Accretion Spin', unit: '×', min: 0.2, max: 3.0, step: 0.1, defaultValue: 1.4 },
      { key: 'diskLuminosity', label: 'Disk Emission', unit: '×', min: 0.4, max: 2.0, step: 0.1, defaultValue: 1.2 },
    ],
    procedure: [
      'Increase mass from 3 M☉ to 50 M☉ and confirm linear scaling of Schwarzschild radius R_s.',
    ],
    expectedObservations: [
      'A 10-solar-mass black hole has an event horizon radius of ~29.5 km.',
    ],
    vivaQuestions: [
      { question: 'What is the photon sphere radius of a non-rotating black hole?', answer: '1.5 times the Schwarzschild radius (1.5 R_s).' },
    ],
    inspectableParts: [
      { id: 'event_horizon', name: 'Event Horizon', role: 'Point of No Return', description: 'Boundary where escape velocity equals the speed of light c.' },
    ],
  },
  {
    id: 'astro_moon_phases',
    title: 'Earth-Moon-Sun Phases & Eclipse Simulator',
    subject: 'astronomy',
    sceneFamily: 'astronomy_moon_phases',
    difficulty: 'Beginner',
    durationMin: 10,
    tagline: 'Advance the 29.5-day synodic lunar cycle to visualize New Moon, Crescent, Quarter, Gibbous, Full Moon & Eclipses.',
    objective: 'Understand how relative Earth-Moon-Sun geometry creates lunar phases and why eclipses are rare.',
    theory: 'Half the Moon is always sunlit; phases arise from the fraction of the sunlit hemisphere visible from Earth. The Moon’s 5.1° orbital inclination prevents eclipses every month.',
    formula: 'Illumination = (1 − cos(2π · day / 29.53)) / 2',
    parameters: [
      { key: 'lunarDay', label: 'Lunar Cycle Day', unit: 'd', min: 0, max: 29.5, step: 0.5, defaultValue: 7.4 },
      { key: 'orbitalTiltDeg', label: 'Orbital Tilt', unit: '°', min: 0, max: 15, step: 0.5, defaultValue: 5.1 },
    ],
    procedure: [
      'Move Lunar Cycle Day to 0 (New), 7.4 (First Quarter), 14.8 (Full), and 22.1 (Last Quarter).',
      'Set Orbital Tilt to 0° at Day 0 or 14.8 to align a solar or lunar eclipse.',
    ],
    expectedObservations: [
      'Illumination reaches 100% at Full Moon (day 14.8) and 0% at New Moon.',
    ],
    vivaQuestions: [
      { question: 'Why don’t solar eclipses occur every New Moon?', answer: 'Because the Moon’s orbit is tilted ~5.1° relative to Earth’s ecliptic plane.' },
    ],
    inspectableParts: [
      { id: 'moon', name: 'Earth’s Moon', role: 'Natural Satellite', description: 'Tidally locked body completing a synodic cycle every 29.53 days.' },
    ],
  },

  // ===================== ENGINEERING (3) =====================
  {
    id: 'eng_truss_bridge',
    title: 'Civil Engineering: 3D Truss Bridge Load & Stress',
    subject: 'engineering',
    sceneFamily: 'engineering_truss_bridge',
    difficulty: 'Intermediate',
    durationMin: 12,
    tagline: 'Apply heavy structural loads to a 3D Warren truss bridge and inspect member stress heatmaps and deflection.',
    objective: 'Evaluate bending stress, midspan deflection δ = FL³/(48EI), and structural safety factor.',
    theory: 'Triangular trusses convert bending loads into axial tension (bottom chord) and compression (top chord), achieving high stiffness-to-weight ratios.',
    formula: 'δ_max = F · L³ / (48 · E · I)  |  SF = σ_yield / σ_max',
    parameters: [
      { key: 'loadKn', label: 'Center Load (F)', unit: 'kN', min: 10, max: 200, step: 5, defaultValue: 75 },
      { key: 'spanMeters', label: 'Bridge Span (L)', unit: 'm', min: 10, max: 40, step: 1, defaultValue: 20 },
      { key: 'materialModulus', label: 'Young Modulus (E)', unit: 'GPa', min: 70, max: 210, step: 5, defaultValue: 200 },
    ],
    procedure: [
      'Raise center load from 50 kN to 180 kN and observe member stress transitioning from emerald (safe) to amber/red.',
      'Compare Aluminum (70 GPa) against Structural Steel (200 GPa).',
    ],
    expectedObservations: [
      'Deflection grows cubically with span length L³.',
    ],
    vivaQuestions: [
      { question: 'Why are triangles the fundamental unit of truss bridges?', answer: 'A triangle is the only polygon that cannot deform without changing the length of at least one side.' },
    ],
    inspectableParts: [
      { id: 'truss_deck', name: 'Warren Truss Deck', role: 'Load-Bearing Span', description: 'Transfers vertical bridge load into axial tension and compression.' },
    ],
  },
  {
    id: 'eng_gear_train',
    title: 'Mechanical Engineering: 3D Gear Ratio & Torque Lab',
    subject: 'engineering',
    sceneFamily: 'engineering_gear_train',
    difficulty: 'Beginner',
    durationMin: 10,
    tagline: 'Mesh 3D spur gears to observe exact angular velocity ratios, counter-rotation, and torque multiplication.',
    objective: 'Verify ω₁ N₁ = ω₂ N₂ and torque gain τ₂ / τ₁ = N₂ / N₁ in a meshing gear pair.',
    theory: 'Pitch-circle tangency forces equal linear tooth speeds, so a smaller driving pinion spinning a larger driven gear reduces RPM while multiplying output torque.',
    formula: 'Gear Ratio = N_driven / N_drive  |  RPM_out = RPM_in / Ratio',
    parameters: [
      { key: 'driveRpm', label: 'Drive Motor RPM', unit: 'rpm', min: 10, max: 120, step: 5, defaultValue: 45 },
      { key: 'driveTeeth', label: 'Drive Pinion Teeth (N₁)', unit: 'T', min: 8, max: 24, step: 2, defaultValue: 12 },
      { key: 'drivenTeeth', label: 'Driven Gear Teeth (N₂)', unit: 'T', min: 12, max: 36, step: 2, defaultValue: 24 },
    ],
    procedure: [
      'Set N₁ = 12 and N₂ = 24 (2:1 reduction) and confirm driven gear spins at half RPM with double torque.',
    ],
    expectedObservations: [
      'Adjacent meshing external gears always rotate in opposite directions.',
    ],
    vivaQuestions: [
      { question: 'Does a gear reduction increase mechanical power?', answer: 'No. Power P = τ·ω stays conserved (minus friction losses); torque rises while speed drops.' },
    ],
    inspectableParts: [
      { id: 'drive_gear', name: 'Input Pinion Gear', role: 'Power Input', description: 'Transfers motor torque to the meshing output gear.' },
    ],
  },
  {
    id: 'eng_wind_turbine',
    title: 'Renewable Energy: 3D Wind Turbine Aerodynamics',
    subject: 'engineering',
    sceneFamily: 'engineering_wind_turbine',
    difficulty: 'Intermediate',
    durationMin: 10,
    tagline: 'Vary wind velocity, rotor blade length, and blade pitch to maximize clean megawatt output.',
    objective: 'Verify cubic wind power scaling P = ½ ρ A v³ C_p subject to the Betz limit (59.3%).',
    theory: 'Wind power grows with swept area πR² and the cube of wind speed v³. Optimal blade pitch maximizes lift-to-drag coefficient C_p.',
    formula: 'P = ½ · ρ · (πR²) · v³ · C_p   (Betz max C_p = 0.593)',
    parameters: [
      { key: 'windSpeedMs', label: 'Wind Speed (v)', unit: 'm/s', min: 2, max: 22, step: 0.5, defaultValue: 10 },
      { key: 'bladeLengthM', label: 'Blade Radius (R)', unit: 'm', min: 15, max: 60, step: 1, defaultValue: 35 },
      { key: 'pitchDeg', label: 'Blade Pitch Angle', unit: '°', min: 0, max: 35, step: 1, defaultValue: 12 },
    ],
    procedure: [
      'Double wind speed from 5 m/s to 10 m/s and verify output power increases 8-fold (2³).',
    ],
    expectedObservations: [
      'Optimal aerodynamic efficiency occurs near 10°–14° blade pitch.',
    ],
    vivaQuestions: [
      { question: 'What is the Betz Limit?', answer: 'No wind turbine can capture more than 16/27 (59.3%) of the kinetic energy in wind.' },
    ],
    inspectableParts: [
      { id: 'rotor_blades', name: 'Aerodynamic Rotor Blades', role: 'Energy Harvester', description: 'Airfoil blades converting wind lift into shaft rotation.' },
    ],
  },

  // ===================== ENVIRONMENTAL & EARTH SCIENCE (2) =====================
  {
    id: 'env_earth_layers',
    title: 'Earth Geology Cutaway: Crust, Mantle & Core',
    subject: 'environmental',
    sceneFamily: 'environmental_earth_layers',
    difficulty: 'Beginner',
    durationMin: 10,
    tagline: 'Slice open 3D planetary geology to inspect Earth’s Crust, Upper/Lower Mantle, Liquid Outer Core & Solid Inner Core.',
    objective: 'Examine internal planetary stratification, geothermal gradient, and mantle convection driving plate tectonics.',
    theory: 'Seismic P- and S-wave shadow zones reveal a solid iron-nickel inner core (5500°C), a convecting liquid outer core generating Earth’s magnetosphere, and a silicate mantle beneath the thin crust.',
    formula: 'Earth Radius ≈ 6,371 km  |  Core Temp ≈ 5,500 °C',
    parameters: [
      { key: 'cutawayAngle', label: 'Cross-Section Cut', unit: '°', min: 30, max: 180, step: 5, defaultValue: 90 },
      { key: 'convectionSpeed', label: 'Rotation & Convection', unit: '×', min: 0.2, max: 2.5, step: 0.1, defaultValue: 1.0 },
    ],
    procedure: [
      'Click the Crust, Mantle, Outer Core, and Inner Core to read depth, composition, and temperature.',
    ],
    expectedObservations: [
      'The oceanic/continental crust represents less than 1% of Earth’s total radius.',
    ],
    vivaQuestions: [
      { question: 'Why is Earth’s inner core solid despite being hotter than the liquid outer core?', answer: 'Extreme overburden pressure (>330 GPa) raises iron’s melting point above the local temperature.' },
    ],
    inspectableParts: [
      { id: 'inner_core', name: 'Solid Inner Core', role: 'Iron-Nickel Sphere', description: 'Radius ~1,220 km, ~5,500°C, solidified by immense pressure.' },
      { id: 'outer_core', name: 'Liquid Outer Core', role: 'Geodynamo Layer', description: 'Molten iron convection generates Earth’s protective magnetic field.' },
      { id: 'mantle', name: 'Silicate Mantle', role: 'Tectonic Engine', description: '2,900 km thick convecting rock layer moving crustal plates.' },
    ],
  },
  {
    id: 'env_water_cycle',
    title: 'Climate & Hydrologic Water Cycle 3D Basin',
    subject: 'environmental',
    sceneFamily: 'environmental_water_cycle',
    difficulty: 'Beginner',
    durationMin: 10,
    tagline: 'Adjust solar heat and forest vegetation cover to simulate evaporation, cloud condensation, rain, and watershed runoff.',
    objective: 'Balance solar-driven evaporation, atmospheric condensation, precipitation, and vegetation infiltration.',
    theory: 'Solar irradiance drives evaporation from ocean basins; rising vapor cools into clouds and precipitates onto terrain, where forest canopy promotes groundwater recharge over flash runoff.',
    formula: 'P = E + Q_runoff + ΔS_groundwater',
    parameters: [
      { key: 'solarHeat', label: 'Solar Irradiance', unit: '%', min: 10, max: 100, step: 5, defaultValue: 65 },
      { key: 'vegetationCover', label: 'Forest Cover', unit: '%', min: 10, max: 100, step: 5, defaultValue: 70 },
    ],
    procedure: [
      'Increase Solar Irradiance to accelerate rising vapor particles and cloud density.',
      'Lower Forest Cover from 80% to 15% and observe flash runoff surge while groundwater recharge falls.',
    ],
    expectedObservations: [
      'Higher vegetation stabilizes watershed infiltration and lowers flood risk.',
    ],
    vivaQuestions: [
      { question: 'How does deforestation alter the local water balance?', answer: 'It reduces transpiration and soil infiltration, increasing rapid surface runoff and erosion.' },
    ],
    inspectableParts: [
      { id: 'cloud_bank', name: 'Condensation Cloud', role: 'Atmospheric Reservoir', description: 'Forms as rising water vapor cools below the dew point.' },
    ],
  },

  // ===================== COMPUTER SCIENCE (2) =====================
  {
    id: 'cs_sorting_3d',
    title: '3D Sorting Algorithm Tower Visualizer',
    subject: 'computer_science',
    sceneFamily: 'cs_sorting_3d',
    difficulty: 'Beginner',
    durationMin: 10,
    tagline: 'Watch Bubble Sort, Selection Sort, and Insertion Sort organize 3D glowing data towers step-by-step.',
    objective: 'Compare time complexity O(n²), comparison counts, and swap operations visually across sorting algorithms.',
    theory: 'Comparison sorts reorder elements via swaps or shifts. Visualizing active comparisons highlights why fewer swaps (Selection Sort) vs adaptive behavior (Insertion Sort) matter.',
    formula: 'Bubble / Selection / Insertion: Worst-case O(n²) comparisons',
    parameters: [
      { key: 'arraySize', label: 'Tower Count (n)', unit: 'items', min: 6, max: 18, step: 1, defaultValue: 12 },
      {
        key: 'algorithmType',
        label: 'Algorithm',
        unit: '',
        min: 0,
        max: 2,
        step: 1,
        defaultValue: 0,
        options: [
          { value: 0, label: 'Bubble Sort' },
          { value: 1, label: 'Selection Sort' },
          { value: 2, label: 'Insertion Sort' },
        ],
      },
      { key: 'stepRate', label: 'Sorting Speed', unit: '×', min: 0.5, max: 4.0, step: 0.25, defaultValue: 1.5 },
    ],
    procedure: [
      'Run Bubble Sort vs Selection Sort on n = 12 towers and compare swaps and comparisons.',
    ],
    expectedObservations: [
      'Sorted towers settle sequentially into ascending height order.',
    ],
    vivaQuestions: [
      { question: 'What is the best-case time complexity of Insertion Sort on an already sorted array?', answer: 'O(n), since each element only needs one comparison.' },
    ],
    inspectableParts: [
      { id: 'sort_bars', name: '3D Array Elements', role: 'Data Structure', description: 'Height encodes numeric key value; highlight color shows active comparison.' },
    ],
  },
  {
    id: 'cs_pathfinding_3d',
    title: '3D Grid Graph & Shortest Path Explorer (BFS/A*)',
    subject: 'computer_science',
    sceneFamily: 'cs_pathfinding_3d',
    difficulty: 'Intermediate',
    durationMin: 12,
    tagline: 'Navigate a 3D obstacle city grid using Dijkstra (w=0), A* (w=1), and Greedy Best-First (w=2) search.',
    objective: 'Observe how Manhattan heuristic weight balances explored node count against shortest-path optimality.',
    theory: 'A* minimizes f(n) = g(n) + w·h(n), where g(n) is cost from start and h(n) is Manhattan distance to goal. With w = 0 it reduces to Dijkstra; w = 1 guarantees optimality with far fewer explored nodes.',
    formula: 'f(n) = g(n) + w · (|x − x_goal| + |y − y_goal|)',
    parameters: [
      { key: 'obstacleDensity', label: 'Wall Density', unit: '%', min: 10, max: 45, step: 5, defaultValue: 22 },
      { key: 'heuristicWeight', label: 'Heuristic Weight (w)', unit: '', min: 0, max: 2, step: 0.5, defaultValue: 1 },
    ],
    procedure: [
      'Compare Dijkstra (w = 0) against A* (w = 1) and observe fewer explored cells for the same optimal path length.',
    ],
    expectedObservations: [
      'A* directs its search cone toward the destination beacon while bypassing 3D wall blocks.',
    ],
    vivaQuestions: [
      { question: 'When is A* guaranteed to find the shortest path?', answer: 'Whenever the heuristic h(n) is admissible (never overestimates true remaining cost).' },
    ],
    inspectableParts: [
      { id: 'path_nodes', name: 'Shortest Path Ribbon', role: 'Optimal Route', description: 'Highlighted 3D trail linking start node to target goal.' },
    ],
  },
];

export const LAB_EXPERIMENT_MAP: Record<string, LabExperimentDefinition> = LAB_EXPERIMENTS.reduce(
  (acc, exp) => {
    acc[exp.id] = exp;
    return acc;
  },
  {} as Record<string, LabExperimentDefinition>,
);

export function getDefaultParams(exp: LabExperimentDefinition): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of exp.parameters) {
    out[p.key] = p.defaultValue;
  }
  return out;
}

const ELEMENTS_20 = [
  { sym: 'H', name: 'Hydrogen', mass: 1.008, shells: [1] },
  { sym: 'He', name: 'Helium', mass: 4.003, shells: [2] },
  { sym: 'Li', name: 'Lithium', mass: 6.94, shells: [2, 1] },
  { sym: 'Be', name: 'Beryllium', mass: 9.012, shells: [2, 2] },
  { sym: 'B', name: 'Boron', mass: 10.81, shells: [2, 3] },
  { sym: 'C', name: 'Carbon', mass: 12.011, shells: [2, 4] },
  { sym: 'N', name: 'Nitrogen', mass: 14.007, shells: [2, 5] },
  { sym: 'O', name: 'Oxygen', mass: 15.999, shells: [2, 6] },
  { sym: 'F', name: 'Fluorine', mass: 18.998, shells: [2, 7] },
  { sym: 'Ne', name: 'Neon', mass: 20.18, shells: [2, 8] },
  { sym: 'Na', name: 'Sodium', mass: 22.99, shells: [2, 8, 1] },
  { sym: 'Mg', name: 'Magnesium', mass: 24.305, shells: [2, 8, 2] },
  { sym: 'Al', name: 'Aluminum', mass: 26.982, shells: [2, 8, 3] },
  { sym: 'Si', name: 'Silicon', mass: 28.085, shells: [2, 8, 4] },
  { sym: 'P', name: 'Phosphorus', mass: 30.974, shells: [2, 8, 5] },
  { sym: 'S', name: 'Sulfur', mass: 32.06, shells: [2, 8, 6] },
  { sym: 'Cl', name: 'Chlorine', mass: 35.45, shells: [2, 8, 7] },
  { sym: 'Ar', name: 'Argon', mass: 39.948, shells: [2, 8, 8] },
  { sym: 'K', name: 'Potassium', mass: 39.098, shells: [2, 8, 8, 1] },
  { sym: 'Ca', name: 'Calcium', mass: 40.078, shells: [2, 8, 8, 2] },
];

export function getElementInfo(z: number) {
  const idx = Math.max(0, Math.min(ELEMENTS_20.length - 1, Math.round(z) - 1));
  return ELEMENTS_20[idx];
}

// ============================================================================
// REAL-TIME SCIENTIFIC TELEMETRY & LIVE GRAPH COMPUTATION ENGINE
// ============================================================================
export function computeExperimentMetrics(
  experimentId: string,
  params: Record<string, number>,
  simTime: number,
): { metrics: LabTelemetryMetric[]; graph: LabGraphSeries } {
  switch (experimentId) {
    case 'phys_projectile': {
      const v0 = params.velocity ?? 22;
      const deg = params.angle ?? 45;
      const g = Math.max(0.5, params.gravity ?? 9.81);
      const h0 = params.height ?? 1;
      const rad = (deg * Math.PI) / 180;
      const vx = v0 * Math.cos(rad);
      const vy = v0 * Math.sin(rad);
      const tFlight = (vy + Math.sqrt(vy * vy + 2 * g * h0)) / g;
      const range = vx * tFlight;
      const maxHeight = h0 + (vy * vy) / (2 * g);
      const tCycle = tFlight > 0 ? simTime % (tFlight + 0.6) : 0;
      const tNow = Math.min(tCycle, tFlight);
      const xNow = vx * tNow;
      const yNow = Math.max(0, h0 + vy * tNow - 0.5 * g * tNow * tNow);

      const points = Array.from({ length: 28 }, (_, i) => {
        const t = (i / 27) * tFlight;
        return {
          x: Number((vx * t).toFixed(2)),
          y: Number(Math.max(0, h0 + vy * t - 0.5 * g * t * t).toFixed(2)),
        };
      });

      return {
        metrics: [
          { key: 'range', label: 'Horizontal Range (R)', value: range.toFixed(2), unit: 'm', status: 'nominal' },
          { key: 'apex', label: 'Max Height (H_max)', value: maxHeight.toFixed(2), unit: 'm', status: 'nominal' },
          { key: 'flight', label: 'Flight Time (T)', value: tFlight.toFixed(2), unit: 's' },
          { key: 'live_pos', label: 'Live (x, y)', value: `${xNow.toFixed(1)}, ${yNow.toFixed(1)}`, unit: 'm' },
        ],
        graph: {
          title: 'Parabolic Trajectory y(x)',
          xLabel: 'Distance x (m)',
          yLabel: 'Height y (m)',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'phys_incline': {
      const m = params.mass ?? 5;
      const deg = params.inclineAngle ?? 28;
      const mu = params.frictionMu ?? 0.25;
      const g = params.gravity ?? 9.81;
      const rad = (deg * Math.PI) / 180;
      const fPar = m * g * Math.sin(rad);
      const fNorm = m * g * Math.cos(rad);
      const fFricMax = mu * fNorm;
      const fNet = Math.max(0, fPar - fFricMax);
      const accel = fNet / m;
      const critDeg = (Math.atan(mu) * 180) / Math.PI;
      const points = Array.from({ length: 24 }, (_, i) => {
        const aDeg = 5 + (i / 23) * 55;
        const r = (aDeg * Math.PI) / 180;
        const accVal = Math.max(0, g * (Math.sin(r) - mu * Math.cos(r)));
        return { x: Number(aDeg.toFixed(1)), y: Number(accVal.toFixed(2)) };
      });
      return {
        metrics: [
          { key: 'accel', label: 'Net Acceleration (a)', value: accel.toFixed(2), unit: 'm/s²', status: accel > 0 ? 'nominal' : 'elevated' },
          { key: 'fnet', label: 'Net Force', value: fNet.toFixed(1), unit: 'N' },
          { key: 'fnorm', label: 'Normal Force (N)', value: fNorm.toFixed(1), unit: 'N' },
          { key: 'crit', label: 'Breakaway Angle', value: critDeg.toFixed(1), unit: '°' },
        ],
        graph: {
          title: 'Acceleration vs Ramp Angle',
          xLabel: 'Angle θ (°)',
          yLabel: 'Acceleration (m/s²)',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'phys_pendulum': {
      const L = params.length ?? 2.2;
      const deg0 = params.startAngle ?? 30;
      const g = params.gravity ?? 9.81;
      const gamma = params.damping ?? 0.03;
      const omega = Math.sqrt(g / L);
      const period = (2 * Math.PI) / omega;
      const rad0 = (deg0 * Math.PI) / 180;
      const theta = rad0 * Math.exp(-gamma * (simTime % 18)) * Math.cos(omega * simTime);
      const thetaDot = -rad0 * omega * Math.exp(-gamma * (simTime % 18)) * Math.sin(omega * simTime);
      const ke = 0.5 * (L * thetaDot) * (L * thetaDot);
      const pe = g * L * (1 - Math.cos(theta));
      const points = Array.from({ length: 30 }, (_, i) => {
        const t = (i / 29) * period * 2;
        const th = deg0 * Math.exp(-gamma * t) * Math.cos(omega * t);
        return { x: Number(t.toFixed(2)), y: Number(th.toFixed(2)) };
      });
      return {
        metrics: [
          { key: 'period', label: 'Period (T)', value: period.toFixed(3), unit: 's', status: 'nominal' },
          { key: 'freq', label: 'Frequency (f)', value: (1 / period).toFixed(3), unit: 'Hz' },
          { key: 'ke', label: 'Kinetic Energy / kg', value: ke.toFixed(2), unit: 'J/kg' },
          { key: 'pe', label: 'Potential Energy / kg', value: pe.toFixed(2), unit: 'J/kg' },
        ],
        graph: {
          title: 'Angular Displacement θ(t)',
          xLabel: 'Time (s)',
          yLabel: 'Angle (°)',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'phys_collision': {
      const m1 = params.mass1 ?? 3;
      const v1 = params.vel1 ?? 6;
      const m2 = params.mass2 ?? 4;
      const e = params.restitution ?? 1;
      const pInit = m1 * v1;
      const v1After = ((m1 - e * m2) * v1) / (m1 + m2);
      const v2After = ((1 + e) * m1 * v1) / (m1 + m2);
      const keBefore = 0.5 * m1 * v1 * v1;
      const keAfter = 0.5 * m1 * v1After * v1After + 0.5 * m2 * v2After * v2After;
      const keLossPct = keBefore > 0 ? ((keBefore - keAfter) / keBefore) * 100 : 0;
      const points = Array.from({ length: 21 }, (_, i) => {
        const ee = i / 20;
        const va = ((m1 - ee * m2) * v1) / (m1 + m2);
        const vb = ((1 + ee) * m1 * v1) / (m1 + m2);
        const keA = 0.5 * m1 * va * va + 0.5 * m2 * vb * vb;
        return { x: Number(ee.toFixed(2)), y: Number(keA.toFixed(1)), y2: Number(keBefore.toFixed(1)) };
      });
      return {
        metrics: [
          { key: 'p', label: 'Total Momentum (Conserved)', value: pInit.toFixed(2), unit: 'kg·m/s', status: 'nominal' },
          { key: 'v1p', label: 'Post-Impact v₁′', value: v1After.toFixed(2), unit: 'm/s' },
          { key: 'v2p', label: 'Post-Impact v₂′', value: v2After.toFixed(2), unit: 'm/s' },
          { key: 'keloss', label: 'KE Lost', value: keLossPct.toFixed(1), unit: '%', status: keLossPct > 25 ? 'elevated' : 'nominal' },
        ],
        graph: {
          title: 'Final Kinetic Energy vs Restitution (e)',
          xLabel: 'Restitution e',
          yLabel: 'KE After (J)',
          y2Label: 'KE Initial (J)',
          color: '#D0D0D0',
          color2: '#808080',
          points,
        },
      };
    }

    case 'phys_waves': {
      const A = params.amplitude ?? 0.9;
      const f = params.frequency ?? 2.0;
      const lam = params.wavelength ?? 3.0;
      const v = f * lam;
      const dual = (params.interference ?? 1) >= 0.5;
      const points = Array.from({ length: 32 }, (_, i) => {
        const x = (i / 31) * 10;
        const k = (2 * Math.PI) / lam;
        const w = 2 * Math.PI * f;
        const y1 = A * Math.sin(k * x - w * simTime);
        const y2 = dual ? A * Math.sin(k * Math.abs(x - 4.2) - w * simTime) : 0;
        return { x: Number(x.toFixed(2)), y: Number((y1 + y2).toFixed(2)) };
      });
      return {
        metrics: [
          { key: 'speed', label: 'Wave Speed (v = fλ)', value: v.toFixed(2), unit: 'm/s', status: 'nominal' },
          { key: 'period', label: 'Wave Period (T)', value: (1 / f).toFixed(2), unit: 's' },
          { key: 'k', label: 'Wave Number (k)', value: ((2 * Math.PI) / lam).toFixed(2), unit: 'rad/m' },
          { key: 'intensity', label: 'Relative Intensity (∝ A²)', value: (A * A).toFixed(2), unit: 'W/m²' },
        ],
        graph: {
          title: 'Live Wave Profile y(x)',
          xLabel: 'Position x (m)',
          yLabel: 'Displacement (m)',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'phys_optics': {
      const fRaw = params.focalLength ?? 2.2;
      const isConcave = (params.lensMode ?? 0) >= 0.5;
      const f = isConcave ? -fRaw : fRaw;
      const dObj = params.objectDistance ?? 4.5;
      const n = params.refractiveIndex ?? 1.5;
      const denom = 1 / f - 1 / dObj;
      const dImg = Math.abs(denom) < 0.01 ? 999 : 1 / denom;
      const mag = -dImg / dObj;
      const imageNature = dImg > 0 ? 'Real & Inverted' : 'Virtual & Upright';
      const points = Array.from({ length: 24 }, (_, i) => {
        const d = 1.5 + (i / 23) * 6.0;
        const dn = 1 / f - 1 / d;
        const di = Math.abs(dn) < 0.08 ? (dn >= 0 ? 12 : -12) : Math.max(-12, Math.min(12, 1 / dn));
        return { x: Number(d.toFixed(2)), y: Number(di.toFixed(2)) };
      });
      return {
        metrics: [
          { key: 'di', label: 'Image Distance (d_i)', value: Math.abs(dImg) > 90 ? '∞' : dImg.toFixed(2), unit: 'm', status: dImg > 0 ? 'nominal' : 'elevated' },
          { key: 'mag', label: 'Magnification (M)', value: Math.abs(mag) > 20 ? '∞' : `${mag.toFixed(2)}×` },
          { key: 'nature', label: 'Image Type', value: imageNature },
          { key: 'crit', label: 'Critical Angle (Glass→Air)', value: n > 1 ? `${((Math.asin(1 / n) * 180) / Math.PI).toFixed(1)}°` : 'N/A' },
        ],
        graph: {
          title: 'Image Distance d_i vs Object Distance d₀',
          xLabel: 'd₀ (m)',
          yLabel: 'd_i (m)',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'phys_em_induction': {
      const N = params.coilTurns ?? 18;
      const w = params.magnetSpeed ?? 2.2;
      const B = params.fieldStrength ?? 1.0;
      const emfPeak = N * B * w * 0.14;
      const emfLive = emfPeak * Math.cos(w * simTime);
      const fluxLive = B * 0.14 * Math.sin(w * simTime);
      const points = Array.from({ length: 30 }, (_, i) => {
        const t = (i / 29) * 4;
        return {
          x: Number(t.toFixed(2)),
          y: Number((emfPeak * Math.cos(w * t)).toFixed(2)),
          y2: Number((B * 2 * Math.sin(w * t)).toFixed(2)),
        };
      });
      return {
        metrics: [
          { key: 'emf', label: 'Live Induced EMF (ε)', value: emfLive.toFixed(2), unit: 'V', status: Math.abs(emfLive) > emfPeak * 0.7 ? 'elevated' : 'nominal' },
          { key: 'peak', label: 'Peak EMF', value: emfPeak.toFixed(2), unit: 'V' },
          { key: 'flux', label: 'Magnetic Flux (Φ)', value: (fluxLive * 1000).toFixed(1), unit: 'mWb' },
          { key: 'turns', label: 'Solenoid Turns', value: String(Math.round(N)), unit: 'turns' },
        ],
        graph: {
          title: 'Induced EMF ε(t) & Flux Φ(t)',
          xLabel: 'Time (s)',
          yLabel: 'EMF (V)',
          y2Label: 'Flux (scaled)',
          color: '#D0D0D0',
          color2: '#808080',
          points,
        },
      };
    }

    case 'phys_freefall': {
      const h = params.dropHeight ?? 35;
      const g = params.gravity ?? 9.81;
      const cd = params.dragCoeff ?? 0.08;
      const m = params.mass ?? 4;
      const tVac = Math.sqrt((2 * h) / g);
      const vTerm = cd > 0.001 ? Math.sqrt((m * g) / cd) : 999;
      const vImpact = cd > 0.001 ? vTerm * Math.tanh((g * tVac) / vTerm) : g * tVac;
      const points = Array.from({ length: 24 }, (_, i) => {
        const t = (i / 23) * (tVac * 1.4);
        const vDrag = cd > 0.001 ? vTerm * Math.tanh((g * t) / vTerm) : g * t;
        return { x: Number(t.toFixed(2)), y: Number(vDrag.toFixed(2)), y2: Number((g * t).toFixed(2)) };
      });
      return {
        metrics: [
          { key: 'tvac', label: 'Vacuum Fall Time', value: tVac.toFixed(2), unit: 's', status: 'nominal' },
          { key: 'vterm', label: 'Terminal Velocity', value: cd > 0.001 ? vTerm.toFixed(1) : '∞ (Vacuum)', unit: cd > 0.001 ? 'm/s' : '' },
          { key: 'vimp', label: 'Impact Speed', value: vImpact.toFixed(1), unit: 'm/s' },
          { key: 'weight', label: 'Gravitational Weight', value: (m * g).toFixed(1), unit: 'N' },
        ],
        graph: {
          title: 'Fall Velocity: Air Drag vs Vacuum',
          xLabel: 'Time (s)',
          yLabel: 'Speed w/ Drag (m/s)',
          y2Label: 'Vacuum Speed',
          color: '#D0D0D0',
          color2: '#808080',
          points,
        },
      };
    }

    case 'chem_periodic_atom': {
      const z = Math.round(params.atomicNumber ?? 6);
      const el = getElementInfo(z);
      const valence = el.shells[el.shells.length - 1];
      const points = el.shells.map((cnt, idx) => ({ x: idx + 1, y: cnt }));
      return {
        metrics: [
          { key: 'el', label: 'Element', value: `${el.name} (${el.sym})`, status: 'nominal' },
          { key: 'z', label: 'Protons / Electrons', value: `${z} / ${z}` },
          { key: 'shells', label: 'Shell Config', value: el.shells.join(' · ') },
          { key: 'val', label: 'Valence Electrons', value: String(valence), status: valence === 8 || (z === 2 && valence === 2) ? 'nominal' : 'elevated' },
        ],
        graph: {
          title: `Electron Distribution per Shell (${el.sym})`,
          xLabel: 'Shell n',
          yLabel: 'Electrons',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'chem_molecules': {
      const idx = Math.round(params.moleculeIndex ?? 0);
      const specs = [
        { name: 'Water (H₂O)', angle: '104.5°', shape: 'Bent', bond: 'Polar Covalent', mass: '18.02 g/mol' },
        { name: 'Carbon Dioxide (CO₂)', angle: '180.0°', shape: 'Linear', bond: 'Double Covalent (Nonpolar)', mass: '44.01 g/mol' },
        { name: 'Methane (CH₄)', angle: '109.5°', shape: 'Tetrahedral', bond: 'Nonpolar Covalent', mass: '16.04 g/mol' },
        { name: 'Ammonia (NH₃)', angle: '107.0°', shape: 'Trigonal Pyramidal', bond: 'Polar Covalent', mass: '17.03 g/mol' },
        { name: 'Benzene (C₆H₆)', angle: '120.0°', shape: 'Planar Hexagonal Ring', bond: 'Delocalized Aromatic', mass: '78.11 g/mol' },
        { name: 'Sodium Chloride (NaCl)', angle: '90.0°', shape: 'Face-Centered Cubic', bond: 'Ionic Crystal Lattice', mass: '58.44 g/mol' },
      ];
      const sp = specs[Math.max(0, Math.min(specs.length - 1, idx))];
      const points = specs.map((s, i) => ({ x: i + 1, y: parseFloat(s.angle) }));
      return {
        metrics: [
          { key: 'mol', label: 'Molecule', value: sp.name, status: 'nominal' },
          { key: 'shape', label: 'VSEPR Geometry', value: sp.shape },
          { key: 'angle', label: 'Bond Angle', value: sp.angle },
          { key: 'bond', label: 'Bonding / Molar Mass', value: `${sp.bond} · ${sp.mass}` },
        ],
        graph: {
          title: 'VSEPR Bond Angles Across Library',
          xLabel: 'Molecule #',
          yLabel: 'Bond Angle (°)',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'chem_titration_ph': {
      const vb = params.baseVolumeMl ?? 18;
      const ma = params.acidMolarity ?? 0.1;
      const mb = params.baseMolarity ?? 0.1;
      const va = 25;
      const calcPh = (volB: number) => {
        const molA = ma * (va / 1000);
        const molB = mb * (volB / 1000);
        const totalL = (va + volB) / 1000;
        if (Math.abs(molA - molB) < 1e-6) return 7.0;
        if (molA > molB) {
          const hConc = (molA - molB) / totalL;
          return Math.max(0.5, -Math.log10(hConc));
        }
        const ohConc = (molB - molA) / totalL;
        return Math.min(13.8, 14 + Math.log10(ohConc));
      };
      const ph = calcPh(vb);
      const vEq = (ma * va) / mb;
      const stateLabel = ph < 6.5 ? 'Acidic' : ph > 7.5 ? 'Alkaline (Basic)' : 'Neutral Equivalence';
      const points = Array.from({ length: 26 }, (_, i) => {
        const vol = (i / 25) * 50;
        return { x: Number(vol.toFixed(1)), y: Number(calcPh(vol).toFixed(2)) };
      });
      return {
        metrics: [
          { key: 'ph', label: 'Live Flask pH', value: ph.toFixed(2), status: Math.abs(ph - 7) < 0.8 ? 'nominal' : 'elevated' },
          { key: 'state', label: 'Solution State', value: stateLabel },
          { key: 'veq', label: 'Equivalence Volume', value: vEq.toFixed(1), unit: 'mL' },
          { key: 'vb', label: 'Base Dispensed', value: vb.toFixed(1), unit: 'mL' },
        ],
        graph: {
          title: 'Neutralization Titration Curve pH(V_b)',
          xLabel: 'Base Volume (mL)',
          yLabel: 'pH',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'chem_gas_laws': {
      const T = params.temperatureK ?? 300;
      const V = params.volumeL ?? 2.5;
      const n = params.moles ?? 1.0;
      const R = 0.08206;
      const P = (n * R * T) / V;
      const vRms = Math.sqrt((3 * 8.314 * T) / 0.028); // N2 approx
      const points = Array.from({ length: 22 }, (_, i) => {
        const vol = 1.0 + (i / 21) * 4.0;
        return { x: Number(vol.toFixed(2)), y: Number(((n * R * T) / vol).toFixed(2)) };
      });
      return {
        metrics: [
          { key: 'p', label: 'Pressure (P = nRT/V)', value: P.toFixed(2), unit: 'atm', status: P > 25 ? 'warning' : 'nominal' },
          { key: 'vrms', label: 'RMS Particle Speed', value: vRms.toFixed(0), unit: 'm/s' },
          { key: 'temp', label: 'Temperature', value: `${T.toFixed(0)} K (${(T - 273.15).toFixed(0)}°C)` },
          { key: 'pv', label: 'PV Product (= nRT)', value: (P * V).toFixed(2), unit: 'L·atm' },
        ],
        graph: {
          title: `Boyle's Law Isotherm at ${T.toFixed(0)} K`,
          xLabel: 'Volume (L)',
          yLabel: 'Pressure (atm)',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'chem_reactions': {
      const preset = Math.round(params.reactionPreset ?? 0);
      const prog = params.reactionProgress ?? 45;
      const T = params.temperatureK ?? 320;
      const eqs = ['2 H₂ + O₂ → 2 H₂O', 'C + O₂ → CO₂', 'HCl + NaOH → NaCl + H₂O'];
      const points = Array.from({ length: 24 }, (_, i) => {
        const x = (i / 23) * 100;
        const barrier = 38 * Math.exp(-Math.pow((x - 50) / 18, 2));
        const shift = -18 * (x / 100);
        return { x: Number(x.toFixed(0)), y: Number((30 + barrier + shift).toFixed(1)) };
      });
      return {
        metrics: [
          { key: 'eq', label: 'Balanced Equation', value: eqs[preset] || eqs[0], status: 'nominal' },
          { key: 'prog', label: 'Conversion Progress', value: `${prog.toFixed(0)}%` },
          { key: 'mass', label: 'Atom Conservation', value: '100% Balanced', status: 'nominal' },
          { key: 'rate', label: 'Relative Rate Factor', value: `${Math.exp((T - 300) / 90).toFixed(2)}×` },
        ],
        graph: {
          title: 'Reaction Energy Profile (Activation Barrier)',
          xLabel: 'Reaction Coordinate (%)',
          yLabel: 'Potential Energy (kJ)',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'bio_heart_anatomy': {
      const bpm = params.heartRateBpm ?? 72;
      const spo2 = params.oxygenLevel ?? 98;
      const strokeVolMl = 70;
      const cardiacOutLMin = (bpm * strokeVolMl) / 1000;
      const cycleSec = 60 / bpm;
      const points = Array.from({ length: 30 }, (_, i) => {
        const phase = (i / 29) * 2;
        const p = phase % 1;
        // Synthetic clean ECG wave (P, QRS, T)
        const ecg =
          0.15 * Math.exp(-Math.pow((p - 0.15) / 0.04, 2)) +
          1.1 * Math.exp(-Math.pow((p - 0.32) / 0.018, 2)) -
          0.25 * Math.exp(-Math.pow((p - 0.36) / 0.018, 2)) +
          0.32 * Math.exp(-Math.pow((p - 0.62) / 0.06, 2));
        return { x: Number((phase * cycleSec).toFixed(2)), y: Number(ecg.toFixed(2)) };
      });
      return {
        metrics: [
          { key: 'co', label: 'Cardiac Output', value: cardiacOutLMin.toFixed(2), unit: 'L/min', status: bpm > 140 ? 'elevated' : 'nominal' },
          { key: 'bpm', label: 'Heart Rate', value: String(Math.round(bpm)), unit: 'BPM' },
          { key: 'cycle', label: 'Beat Duration', value: (cycleSec * 1000).toFixed(0), unit: 'ms' },
          { key: 'spo2', label: 'Blood SpO₂', value: `${Math.round(spo2)}%`, status: spo2 < 90 ? 'warning' : 'nominal' },
        ],
        graph: {
          title: 'Live Electrocardiogram (ECG) Waveform',
          xLabel: 'Time (s)',
          yLabel: 'mV',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'bio_cell_3d': {
      const isPlant = (params.cellType ?? 0) >= 0.5;
      const metab = params.metabolismRate ?? 1.0;
      const atpRate = (32 * metab).toFixed(1);
      const points = Array.from({ length: 20 }, (_, i) => {
        const t = i;
        return { x: t, y: Number((10 + 18 * metab * (1 - Math.exp(-t / 6))).toFixed(1)) };
      });
      return {
        metrics: [
          { key: 'type', label: 'Specimen', value: isPlant ? 'Eukaryotic Plant Cell' : 'Eukaryotic Animal Cell', status: 'nominal' },
          { key: 'org', label: 'Active Organelles', value: isPlant ? '8 (Incl. Wall & Chloroplasts)' : '6 Core Organelles' },
          { key: 'atp', label: 'ATP Synthesis Rate', value: atpRate, unit: 'mol/s·rel' },
          { key: 'turgor', label: 'Cell Wall Support', value: isPlant ? 'Rigid Cellulose' : 'Flexible Bilayer' },
        ],
        graph: {
          title: 'Cellular ATP Output Trajectory',
          xLabel: 'Time (min)',
          yLabel: 'ATP Units',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'bio_dna_helix': {
      const bp = Math.round(params.basePairs ?? 14);
      const unzip = params.unzipProgress ?? 0;
      const lengthNm = bp * 0.34;
      const turns = bp / 10.5;
      const points = Array.from({ length: bp }, (_, i) => ({
        x: i + 1,
        y: Number(Math.sin((i / 10.5) * Math.PI * 2).toFixed(2)),
        y2: Number(Math.sin((i / 10.5) * Math.PI * 2 + Math.PI).toFixed(2)),
      }));
      return {
        metrics: [
          { key: 'bp', label: 'Base Pairs', value: `${bp} bp`, status: 'nominal' },
          { key: 'len', label: 'Helix Length', value: lengthNm.toFixed(2), unit: 'nm' },
          { key: 'turns', label: 'Helical Turns', value: turns.toFixed(2), unit: 'turns' },
          { key: 'fork', label: 'Replication Fork', value: unzip > 0.05 ? `${Math.round(unzip * 100)}% Unzipped` : 'Intact Double Helix' },
        ],
        graph: {
          title: 'Antiparallel Strand Helical Phase',
          xLabel: 'Base Pair #',
          yLabel: 'Strand 1',
          y2Label: 'Strand 2',
          color: '#D0D0D0',
          color2: '#D0D0D0',
          points,
        },
      };
    }

    case 'bio_mitosis': {
      const prog = params.stageProgress ?? 35;
      const pairs = Math.round(params.chromosomePairs ?? 4);
      const phase =
        prog < 25 ? 'Prophase (Condensation)' : prog < 50 ? 'Metaphase (Equatorial Alignment)' : prog < 75 ? 'Anaphase (Chromatid Separation)' : 'Telophase & Cytokinesis';
      const points = Array.from({ length: 20 }, (_, i) => {
        const p = (i / 19) * 100;
        const sep = p < 50 ? 0 : Math.min(100, (p - 50) * 2.2);
        return { x: Number(p.toFixed(0)), y: Number(sep.toFixed(1)) };
      });
      return {
        metrics: [
          { key: 'phase', label: 'Active Phase', value: phase, status: 'nominal' },
          { key: 'chrom', label: 'Diploid Count (2n)', value: `${pairs * 2} chromosomes` },
          { key: 'daughter', label: 'Daughter Cells', value: prog >= 85 ? '2 Identical (2n)' : '1 Dividing Cell' },
          { key: 'prog', label: 'Cycle Progress', value: `${Math.round(prog)}%` },
        ],
        graph: {
          title: 'Sister Chromatid Pole Separation',
          xLabel: 'Mitosis Timeline (%)',
          yLabel: 'Separation (%)',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'bio_photosynthesis': {
      const light = params.lightIntensity ?? 75;
      const co2 = params.co2Ppm ?? 420;
      const temp = params.temperatureC ?? 25;
      const lightFactor = light / (light + 25);
      const co2Factor = co2 / (co2 + 250);
      const tempFactor = Math.max(0, Math.exp(-Math.pow((temp - 27) / 11, 2)));
      const rate = 100 * lightFactor * co2Factor * tempFactor;
      const points = Array.from({ length: 22 }, (_, i) => {
        const tC = 5 + (i / 21) * 40;
        const tf = Math.max(0, Math.exp(-Math.pow((tC - 27) / 11, 2)));
        return { x: Number(tC.toFixed(1)), y: Number((100 * lightFactor * co2Factor * tf).toFixed(1)) };
      });
      return {
        metrics: [
          { key: 'rate', label: 'O₂ Production Rate', value: rate.toFixed(1), unit: 'µmol/m²s', status: rate > 35 ? 'nominal' : 'elevated' },
          { key: 'gluc', label: 'Glucose Output', value: (rate / 6).toFixed(2), unit: 'µmol/m²s' },
          { key: 'lim', label: 'Limiting Factor', value: temp > 38 ? 'Enzyme Heat Stress' : light < 25 ? 'Low Sunlight' : co2 < 250 ? 'Low CO₂' : 'Balanced' },
          { key: 'temp', label: 'Leaf Temp', value: `${temp.toFixed(0)}°C` },
        ],
        graph: {
          title: 'Photosynthesis Rate vs Temperature',
          xLabel: 'Temperature (°C)',
          yLabel: 'Rate (µmol/m²s)',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'elec_breadboard_arduino': {
      const vs = params.supplyVoltage ?? 5.0;
      const r = Math.max(10, params.resistorOhms ?? 220);
      const dist = params.obstacleCm ?? 45;
      const vf = 2.0;
      const iMa = Math.max(0, ((vs - vf) / r) * 1000);
      const pMw = vs * iMa;
      const safe = iMa <= 25;
      const points = Array.from({ length: 22 }, (_, idx) => {
        const rOhm = 100 + (idx / 21) * 1500;
        const cur = Math.max(0, ((vs - vf) / rOhm) * 1000);
        return { x: Number(rOhm.toFixed(0)), y: Number(cur.toFixed(1)) };
      });
      return {
        metrics: [
          { key: 'curr', label: 'LED Branch Current (I)', value: iMa.toFixed(1), unit: 'mA', status: safe ? 'nominal' : 'warning' },
          { key: 'pow', label: 'Branch Power (P)', value: pMw.toFixed(1), unit: 'mW' },
          { key: 'status', label: 'Safety Status', value: safe ? 'Safe (<25 mA)' : 'Overcurrent Risk!', status: safe ? 'nominal' : 'warning' },
          { key: 'dist', label: 'Ultrasonic Echo', value: `${dist.toFixed(0)} cm (${((dist * 2) / 34.3).toFixed(2)} ms)` },
        ],
        graph: {
          title: `Ohm's Law Curve I(R) at ${vs.toFixed(1)}V`,
          xLabel: 'Resistance (Ω)',
          yLabel: 'Current (mA)',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'robo_autonomous_rover': {
      const servo = params.servoAngle ?? 65;
      const dist = params.obstacleCm ?? 40;
      const pwm = params.motorPower ?? 65;
      const obstacleAlert = dist < 25;
      const linearSpeed = obstacleAlert ? 0 : (pwm / 100) * 1.4;
      const points = Array.from({ length: 22 }, (_, i) => {
        const d = 5 + (i / 21) * 115;
        const spd = d < 25 ? 0 : (pwm / 100) * Math.min(1.4, (d - 20) / 35);
        return { x: Number(d.toFixed(0)), y: Number(spd.toFixed(2)) };
      });
      return {
        metrics: [
          { key: 'dist', label: 'HC-SR04 Distance', value: dist.toFixed(0), unit: 'cm', status: obstacleAlert ? 'warning' : 'nominal' },
          { key: 'state', label: 'Rover Behavior', value: obstacleAlert ? 'Avoiding Obstacle' : 'Autonomous Cruise', status: obstacleAlert ? 'elevated' : 'nominal' },
          { key: 'servo', label: 'Servo Arm Angle', value: `${Math.round(servo)}°` },
          { key: 'speed', label: 'Rover Speed', value: linearSpeed.toFixed(2), unit: 'm/s' },
        ],
        graph: {
          title: 'Autonomous Speed Controller vs Obstacle Distance',
          xLabel: 'Obstacle Distance (cm)',
          yLabel: 'Drive Speed (m/s)',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'math_surface_3d': {
      const preset = Math.round(params.functionPreset ?? 0);
      const freq = params.frequency ?? 1.2;
      const amp = params.amplitude ?? 1.2;
      const evalZ = (x: number, y: number) => {
        const r = Math.sqrt(x * x + y * y);
        if (preset === 0) return (amp * Math.sin(freq * r)) / (1 + 0.25 * r);
        if (preset === 1) return (amp * (x * x - y * y)) / 6;
        if (preset === 2) return (amp * (x * x + y * y)) / 8 - amp * 0.6;
        return amp * Math.cos(freq * x * 0.8) * Math.sin(freq * y * 0.8);
      };
      const names = ['Radial Sinc Wave', 'Hyperbolic Saddle', 'Elliptic Paraboloid', 'Harmonic Grid'];
      const points = Array.from({ length: 28 }, (_, i) => {
        const x = -3.5 + (i / 27) * 7.0;
        return { x: Number(x.toFixed(2)), y: Number(evalZ(x, 0.5).toFixed(2)) };
      });
      return {
        metrics: [
          { key: 'fn', label: 'Surface', value: names[preset] || names[0], status: 'nominal' },
          { key: 'z0', label: 'Origin z(0, 0)', value: evalZ(0, 0).toFixed(3) },
          { key: 'z1', label: 'Sample z(1, 1)', value: evalZ(1, 1).toFixed(3) },
          { key: 'dom', label: 'Domain', value: 'x, y ∈ [−3.5, 3.5]' },
        ],
        graph: {
          title: 'Cross-Section Slice z(x, y = 0.5)',
          xLabel: 'x',
          yLabel: 'z',
          color: '#808080',
          points,
        },
      };
    }

    case 'math_vectors_3d': {
      const ax = params.ax ?? 3;
      const ay = params.ay ?? 1.5;
      const az = 0.5;
      const bx = params.bx ?? 1;
      const by = 0.5;
      const bz = params.bz ?? 3;
      const dot = ax * bx + ay * by + az * bz;
      const cx = ay * bz - az * by;
      const cy = az * bx - ax * bz;
      const cz = ax * by - ay * bx;
      const magA = Math.hypot(ax, ay, az);
      const magB = Math.hypot(bx, by, bz);
      const magC = Math.hypot(cx, cy, cz);
      const angleDeg = (Math.acos(Math.max(-1, Math.min(1, dot / Math.max(1e-5, magA * magB)))) * 180) / Math.PI;
      const points = [
        { x: 1, y: Number(magA.toFixed(2)) },
        { x: 2, y: Number(magB.toFixed(2)) },
        { x: 3, y: Number(magC.toFixed(2)) },
      ];
      return {
        metrics: [
          { key: 'dot', label: 'Dot Product (A·B)', value: dot.toFixed(2), status: 'nominal' },
          { key: 'cross', label: 'Cross (A × B)', value: `(${cx.toFixed(1)}, ${cy.toFixed(1)}, ${cz.toFixed(1)})` },
          { key: 'area', label: 'Parallelogram Area |A×B|', value: magC.toFixed(2), unit: 'u²' },
          { key: 'ang', label: 'Angle θ', value: `${angleDeg.toFixed(1)}°` },
        ],
        graph: {
          title: 'Vector Magnitudes (1:|A|, 2:|B|, 3:|A×B|)',
          xLabel: 'Vector Index',
          yLabel: 'Magnitude',
          color: '#808080',
          points,
        },
      };
    }

    case 'math_geometry_solids': {
      const st = Math.round(params.solidType ?? 1);
      const r = params.radius ?? 1.4;
      const shear = params.shearX ?? 0;
      let vol = 0;
      let area = 0;
      const names = ['Cube', 'Icosahedron', 'Torus', 'Cone', 'Cylinder'];
      if (st === 0) {
        const s = r * 1.4;
        vol = s * s * s;
        area = 6 * s * s;
      } else if (st === 1) {
        const a = r * 1.05;
        vol = ((5 * (3 + Math.sqrt(5))) / 12) * a * a * a;
        area = 5 * Math.sqrt(3) * a * a;
      } else if (st === 2) {
        const rTube = r * 0.35;
        vol = 2 * Math.PI * Math.PI * r * rTube * rTube;
        area = 4 * Math.PI * Math.PI * r * rTube;
      } else if (st === 3) {
        const h = r * 2.0;
        vol = (Math.PI * r * r * h) / 3;
        area = Math.PI * r * (r + Math.hypot(r, h));
      } else {
        const h = r * 2.0;
        vol = Math.PI * r * r * h;
        area = 2 * Math.PI * r * (r + h);
      }
      const points = Array.from({ length: 18 }, (_, i) => {
        const rr = 0.6 + (i / 17) * 1.8;
        return { x: Number(rr.toFixed(2)), y: Number(((4 / 3) * Math.PI * rr * rr * rr).toFixed(1)) };
      });
      return {
        metrics: [
          { key: 'solid', label: 'Solid', value: names[st] || 'Solid', status: 'nominal' },
          { key: 'vol', label: 'Exact Volume', value: vol.toFixed(2), unit: 'm³' },
          { key: 'area', label: 'Surface Area', value: area.toFixed(2), unit: 'm²' },
          { key: 'det', label: 'Transform Det / Shear', value: `det = 1.00 (k=${shear.toFixed(2)})` },
        ],
        graph: {
          title: 'Cubic Volume Scaling V(r)',
          xLabel: 'Radius r (m)',
          yLabel: 'Volume (m³)',
          color: '#808080',
          points,
        },
      };
    }

    case 'math_calculus_riemann': {
      const n = Math.round(params.partitions ?? 8);
      const x0 = params.probeX ?? 1.0;
      const k = params.curvature ?? 1.0;
      const fn = (x: number) => Math.max(0.15, 2.8 - 0.25 * k * x * x + 0.4 * Math.sin(x));
      const df = (x: number) => -0.5 * k * x + 0.4 * Math.cos(x);
      const a = -2.5;
      const b = 2.5;
      const dx = (b - a) / n;
      let riemann = 0;
      for (let i = 0; i < n; i++) {
        riemann += fn(a + (i + 0.5) * dx) * dx;
      }
      // High-res exact reference
      let exact = 0;
      for (let i = 0; i < 200; i++) {
        exact += fn(a + ((i + 0.5) * (b - a)) / 200) * ((b - a) / 200);
      }
      const errPct = Math.abs(((riemann - exact) / exact) * 100);
      const points = Array.from({ length: 26 }, (_, i) => {
        const x = a + (i / 25) * (b - a);
        return { x: Number(x.toFixed(2)), y: Number(fn(x).toFixed(2)) };
      });
      return {
        metrics: [
          { key: 'riem', label: `Riemann Sum (n=${n})`, value: riemann.toFixed(3), status: 'nominal' },
          { key: 'exact', label: 'Exact Integral ∫f(x)dx', value: exact.toFixed(3) },
          { key: 'err', label: 'Approximation Error', value: `${errPct.toFixed(2)}%`, status: errPct < 1 ? 'nominal' : 'elevated' },
          { key: 'slope', label: `Tangent Slope f′(${x0.toFixed(1)})`, value: df(x0).toFixed(2) },
        ],
        graph: {
          title: 'Integrand Function f(x)',
          xLabel: 'x',
          yLabel: 'f(x)',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'astro_solar_system': {
      const speed = params.timeScale ?? 1.0;
      const ecc = params.eccentricityBoost ?? 0.08;
      const planets = [
        { name: 'Mercury', au: 0.39 },
        { name: 'Venus', au: 0.72 },
        { name: 'Earth', au: 1.0 },
        { name: 'Mars', au: 1.52 },
        { name: 'Jupiter', au: 5.2 },
        { name: 'Saturn', au: 9.58 },
      ];
      const points = planets.map((p) => ({
        x: p.au,
        y: Number(Math.pow(p.au, 1.5).toFixed(2)),
      }));
      return {
        metrics: [
          { key: 'earth_v', label: 'Earth Orbital Speed', value: '29.78', unit: 'km/s', status: 'nominal' },
          { key: 'mars_t', label: 'Mars Period (Kepler)', value: '1.88', unit: 'yr' },
          { key: 'ecc', label: 'Eccentricity Boost', value: ecc.toFixed(2) },
          { key: 'sim', label: 'Time Scale', value: `${speed.toFixed(1)}×` },
        ],
        graph: {
          title: 'Kepler 3rd Law: Period T (yr) vs Distance a (AU)',
          xLabel: 'Semi-Major Axis (AU)',
          yLabel: 'Period (Years)',
          color: '#808080',
          points,
        },
      };
    }

    case 'astro_black_hole': {
      const mSolar = params.solarMasses ?? 12;
      const rsKm = 2.953 * mSolar;
      const rPhotonKm = 1.5 * rsKm;
      const rIscoKm = 3.0 * rsKm;
      const points = Array.from({ length: 18 }, (_, i) => {
        const m = 3 + (i / 17) * 47;
        return { x: Number(m.toFixed(0)), y: Number((2.953 * m).toFixed(1)) };
      });
      return {
        metrics: [
          { key: 'rs', label: 'Schwarzschild Radius (R_s)', value: rsKm.toFixed(1), unit: 'km', status: 'nominal' },
          { key: 'rph', label: 'Photon Sphere (1.5 R_s)', value: rPhotonKm.toFixed(1), unit: 'km' },
          { key: 'isco', label: 'Innermost Stable Orbit', value: rIscoKm.toFixed(1), unit: 'km' },
          { key: 'mass', label: 'Mass', value: `${Math.round(mSolar)} M☉` },
        ],
        graph: {
          title: 'Event Horizon Radius R_s vs Solar Mass',
          xLabel: 'Mass (M☉)',
          yLabel: 'R_s (km)',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'astro_moon_phases': {
      const day = params.lunarDay ?? 7.4;
      const tilt = params.orbitalTiltDeg ?? 5.1;
      const illumPct = ((1 - Math.cos((2 * Math.PI * day) / 29.53)) / 2) * 100;
      const phaseName =
        day < 1.5 || day > 28 ? 'New Moon' : day < 6.5 ? 'Waxing Crescent' : day < 8.5 ? 'First Quarter' : day < 13.5 ? 'Waxing Gibbous' : day < 16.2 ? 'Full Moon' : day < 21 ? 'Waning Gibbous' : day < 23.5 ? 'Last Quarter' : 'Waning Crescent';
      const eclipseAlign = tilt < 1.5 && (day < 1.2 || Math.abs(day - 14.8) < 1.2);
      const points = Array.from({ length: 24 }, (_, i) => {
        const d = (i / 23) * 29.5;
        return { x: Number(d.toFixed(1)), y: Number((((1 - Math.cos((2 * Math.PI * d) / 29.53)) / 2) * 100).toFixed(1)) };
      });
      return {
        metrics: [
          { key: 'phase', label: 'Lunar Phase', value: phaseName, status: 'nominal' },
          { key: 'illum', label: 'Illumination', value: `${illumPct.toFixed(1)}%` },
          { key: 'eclipse', label: 'Eclipse Window', value: eclipseAlign ? 'Eclipse Aligned!' : 'Normal Orbit', status: eclipseAlign ? 'elevated' : 'nominal' },
          { key: 'day', label: 'Synodic Day', value: `${day.toFixed(1)} / 29.5 d` },
        ],
        graph: {
          title: 'Lunar Illumination Across 29.5-Day Cycle',
          xLabel: 'Day',
          yLabel: 'Illumination (%)',
          color: '#808080',
          points,
        },
      };
    }

    case 'eng_truss_bridge': {
      const F = params.loadKn ?? 75;
      const L = params.spanMeters ?? 20;
      const E = params.materialModulus ?? 200;
      const deflectionMm = (F * Math.pow(L, 3)) / (48 * E * 16);
      const maxStressMpa = (F * L) / 14;
      const safetyFactor = Math.max(0.4, 250 / Math.max(1, maxStressMpa));
      const points = Array.from({ length: 20 }, (_, i) => {
        const load = 10 + (i / 19) * 190;
        return { x: Number(load.toFixed(0)), y: Number(((load * Math.pow(L, 3)) / (48 * E * 16)).toFixed(2)) };
      });
      return {
        metrics: [
          { key: 'defl', label: 'Midspan Deflection', value: deflectionMm.toFixed(2), unit: 'mm', status: safetyFactor < 1.5 ? 'warning' : 'nominal' },
          { key: 'stress', label: 'Peak Member Stress', value: maxStressMpa.toFixed(1), unit: 'MPa' },
          { key: 'sf', label: 'Safety Factor (SF)', value: safetyFactor.toFixed(2), status: safetyFactor < 1.5 ? 'warning' : safetyFactor < 2.2 ? 'elevated' : 'nominal' },
          { key: 'mat', label: 'Material Stiffness', value: `${E} GPa` },
        ],
        graph: {
          title: 'Midspan Deflection vs Applied Load',
          xLabel: 'Load (kN)',
          yLabel: 'Deflection (mm)',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'eng_gear_train': {
      const rpmIn = params.driveRpm ?? 45;
      const n1 = params.driveTeeth ?? 12;
      const n2 = params.drivenTeeth ?? 24;
      const ratio = n2 / n1;
      const rpmOut = rpmIn / ratio;
      const points = Array.from({ length: 16 }, (_, i) => {
        const teeth2 = 12 + i * 2;
        return { x: teeth2, y: Number((rpmIn / (teeth2 / n1)).toFixed(1)) };
      });
      return {
        metrics: [
          { key: 'ratio', label: 'Gear Ratio (N₂/N₁)', value: `${ratio.toFixed(2)} : 1`, status: 'nominal' },
          { key: 'rpmout', label: 'Output RPM', value: rpmOut.toFixed(1), unit: 'RPM' },
          { key: 'torque', label: 'Torque Multiplier', value: `${ratio.toFixed(2)}×` },
          { key: 'dir', label: 'Output Direction', value: 'Counter-Rotating' },
        ],
        graph: {
          title: 'Output Speed vs Driven Gear Teeth (N₂)',
          xLabel: 'Driven Teeth (N₂)',
          yLabel: 'Output RPM',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'eng_wind_turbine': {
      const v = params.windSpeedMs ?? 10;
      const R = params.bladeLengthM ?? 35;
      const pitch = params.pitchDeg ?? 12;
      const cp = 0.48 * Math.exp(-Math.pow((pitch - 12) / 14, 2));
      const area = Math.PI * R * R;
      const powerMw = (0.5 * 1.225 * area * v * v * v * cp) / 1_000_000;
      const points = Array.from({ length: 20 }, (_, i) => {
        const vv = 2 + (i / 19) * 20;
        const p = (0.5 * 1.225 * area * vv * vv * vv * cp) / 1_000_000;
        return { x: Number(vv.toFixed(1)), y: Number(p.toFixed(2)) };
      });
      return {
        metrics: [
          { key: 'pow', label: 'Electrical Power Output', value: powerMw.toFixed(2), unit: 'MW', status: 'nominal' },
          { key: 'cp', label: 'Power Coeff (C_p)', value: `${(cp * 100).toFixed(1)}% (Betz max 59.3%)` },
          { key: 'area', label: 'Swept Rotor Area', value: area.toFixed(0), unit: 'm²' },
          { key: 'homes', label: 'Homes Powered (Est.)', value: String(Math.round(powerMw * 650)) },
        ],
        graph: {
          title: 'Cubic Wind Power Curve P(v)',
          xLabel: 'Wind Speed (m/s)',
          yLabel: 'Power (MW)',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'env_earth_layers': {
      const cut = params.cutawayAngle ?? 90;
      const points = [
        { x: 0, y: 15 },
        { x: 35, y: 600 },
        { x: 660, y: 1600 },
        { x: 2900, y: 3700 },
        { x: 5150, y: 5000 },
        { x: 6371, y: 5500 },
      ];
      return {
        metrics: [
          { key: 'radius', label: 'Earth Mean Radius', value: '6,371', unit: 'km', status: 'nominal' },
          { key: 'core', label: 'Inner Core Temp', value: '~5,500', unit: '°C' },
          { key: 'crust', label: 'Crust Thickness', value: '5 – 70', unit: 'km' },
          { key: 'cut', label: 'Cutaway Wedge', value: `${Math.round(cut)}°` },
        ],
        graph: {
          title: 'Geothermal Temperature vs Depth',
          xLabel: 'Depth (km)',
          yLabel: 'Temperature (°C)',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'env_water_cycle': {
      const heat = params.solarHeat ?? 65;
      const veg = params.vegetationCover ?? 70;
      const evap = heat * 0.85;
      const infiltration = (veg / 100) * evap * 0.72;
      const runoff = Math.max(2, evap - infiltration);
      const points = Array.from({ length: 18 }, (_, i) => {
        const vCov = 10 + (i / 17) * 90;
        const inf = (vCov / 100) * evap * 0.72;
        return { x: Number(vCov.toFixed(0)), y: Number(inf.toFixed(1)), y2: Number(Math.max(2, evap - inf).toFixed(1)) };
      });
      return {
        metrics: [
          { key: 'evap', label: 'Evaporation Flux', value: evap.toFixed(1), unit: 'mm/wk', status: 'nominal' },
          { key: 'inf', label: 'Groundwater Recharge', value: infiltration.toFixed(1), unit: 'mm/wk', status: 'nominal' },
          { key: 'runoff', label: 'Surface Runoff', value: runoff.toFixed(1), unit: 'mm/wk', status: runoff > 35 ? 'warning' : 'nominal' },
          { key: 'cloud', label: 'Cloud Condensation', value: `${Math.min(100, Math.round(heat * 1.1))}%` },
        ],
        graph: {
          title: 'Groundwater Recharge vs Runoff by Forest Cover',
          xLabel: 'Vegetation Cover (%)',
          yLabel: 'Recharge',
          y2Label: 'Runoff',
          color: '#D0D0D0',
          color2: '#D0D0D0',
          points,
        },
      };
    }

    case 'cs_sorting_3d': {
      const n = Math.round(params.arraySize ?? 12);
      const algo = Math.round(params.algorithmType ?? 0);
      const names = ['Bubble Sort', 'Selection Sort', 'Insertion Sort'];
      const avgComps = Math.round((n * (n - 1)) / (algo === 2 ? 4 : 2));
      const points = Array.from({ length: 13 }, (_, i) => {
        const size = 6 + i;
        return { x: size, y: Math.round((size * (size - 1)) / 2) };
      });
      return {
        metrics: [
          { key: 'algo', label: 'Active Algorithm', value: names[algo] || names[0], status: 'nominal' },
          { key: 'n', label: 'Elements (n)', value: String(n) },
          { key: 'comp', label: 'Est. Comparisons', value: String(avgComps) },
          { key: 'bigO', label: 'Time / Space', value: 'O(n²) / O(1)' },
        ],
        graph: {
          title: 'Quadratic Comparison Growth O(n²)',
          xLabel: 'Array Size n',
          yLabel: 'Comparisons',
          color: '#D0D0D0',
          points,
        },
      };
    }

    case 'cs_pathfinding_3d': {
      const dens = params.obstacleDensity ?? 22;
      const w = params.heuristicWeight ?? 1;
      const algoName = w === 0 ? 'Dijkstra (Uniform)' : w === 1 ? 'A* Optimal' : 'Weighted Greedy A*';
      const estVisited = Math.max(12, Math.round((68 - dens * 0.4) / (1 + w * 0.65)));
      const estPathLen = Math.round(14 + dens * 0.14);
      const points = [0, 0.5, 1.0, 1.5, 2.0].map((ww) => ({
        x: ww,
        y: Math.max(12, Math.round((68 - dens * 0.4) / (1 + ww * 0.65))),
      }));
      return {
        metrics: [
          { key: 'algo', label: 'Search Strategy', value: algoName, status: 'nominal' },
          { key: 'path', label: 'Shortest Path Steps', value: `${estPathLen} hops` },
          { key: 'exp', label: 'Nodes Explored', value: `${estVisited} / 64` },
          { key: 'opt', label: 'Optimality', value: w <= 1 ? 'Guaranteed Optimal' : 'Fast Heuristic' },
        ],
        graph: {
          title: 'Nodes Explored vs Heuristic Weight (w)',
          xLabel: 'Weight w',
          yLabel: 'Explored Nodes',
          color: '#D0D0D0',
          points,
        },
      };
    }

    default:
      return {
        metrics: [{ key: 'status', label: 'Simulation', value: 'Active', status: 'nominal' }],
        graph: {
          title: 'Simulation Output',
          xLabel: 't',
          yLabel: 'y',
          color: '#D0D0D0',
          points: [
            { x: 0, y: 0 },
            { x: 1, y: 1 },
          ],
        },
      };
  }
}

export const LAB_3D_MODELS: Lab3DModelAsset[] = [
  {
    id: 'model_heart',
    name: '3D Human Heart & Aortic Vessels',
    category: 'biology',
    sceneFamily: 'biology_anatomy_heart',
    experimentId: 'bio_heart_anatomy',
    summary: 'Multi-chamber pumping heart with ventricles, atria, aorta, and vena cava.',
    partsCount: 11,
    difficulty: 'Beginner',
    defaultParams: { heartRateBpm: 72, explodedView: 0, oxygenLevel: 98 },
  },
  {
    id: 'model_cell',
    name: 'Cutaway Eukaryotic Cell Model',
    category: 'biology',
    sceneFamily: 'biology_cell',
    experimentId: 'bio_cell_3d',
    summary: 'Interactive animal & plant cell with nucleus, mitochondria, Golgi, vacuole & chloroplasts.',
    partsCount: 14,
    difficulty: 'Beginner',
    defaultParams: { cellType: 1, explodedView: 0, metabolismRate: 1.0 },
  },
  {
    id: 'model_dna',
    name: 'DNA Double Helix (A-T / C-G)',
    category: 'biology',
    sceneFamily: 'biology_dna',
    experimentId: 'bio_dna_helix',
    summary: 'Antiparallel sugar-phosphate ribbons with 14 base pairs and helicase unzip animation.',
    partsCount: 44,
    difficulty: 'Intermediate',
    defaultParams: { basePairs: 14, unzipProgress: 0.15, twistSpeed: 0.6 },
  },
  {
    id: 'model_arduino_breadboard',
    name: 'Arduino Uno & Virtual Breadboard Rig',
    category: 'electronics',
    sceneFamily: 'electronics_breadboard',
    experimentId: 'elec_breadboard_arduino',
    summary: 'Full prototyping workbench with microcontroller, resistor color bands, LEDs, LCD & HC-SR04.',
    partsCount: 22,
    difficulty: 'Beginner',
    defaultParams: { supplyVoltage: 5.0, resistorOhms: 220, obstacleCm: 45 },
  },
  {
    id: 'model_rover_arm',
    name: 'Autonomous 4WD Rover & Servo Arm',
    category: 'robotics',
    sceneFamily: 'robotics_rover_arm',
    experimentId: 'robo_autonomous_rover',
    summary: 'Four-wheel robotics rover with articulated servo manipulator and ultrasonic sensor array.',
    partsCount: 19,
    difficulty: 'Intermediate',
    defaultParams: { servoAngle: 65, obstacleCm: 40, motorPower: 65 },
  },
  {
    id: 'model_benzene',
    name: 'Benzene (C₆H₆) Aromatic Ring',
    category: 'chemistry',
    sceneFamily: 'chemistry_molecule',
    experimentId: 'chem_molecules',
    summary: 'Planar hexagonal carbon ring with conjugated pi-ring and covalent hydrogens.',
    partsCount: 25,
    difficulty: 'Intermediate',
    defaultParams: { moleculeIndex: 4, bondScale: 1.0, thermalMotion: 0.2 },
  },
  {
    id: 'model_carbon_atom',
    name: 'Bohr Atomic Orbital Model (Carbon-12)',
    category: 'chemistry',
    sceneFamily: 'chemistry_atom_bohr',
    experimentId: 'chem_periodic_atom',
    summary: 'Clustered proton-neutron nucleus surrounded by quantized K and L electron shells.',
    partsCount: 20,
    difficulty: 'Beginner',
    defaultParams: { atomicNumber: 6, orbitSpeed: 1.0, showOrbitals: 1 },
  },
  {
    id: 'model_solar_system',
    name: 'Keplerian Solar System Orrery',
    category: 'astronomy',
    sceneFamily: 'astronomy_solar_system',
    experimentId: 'astro_solar_system',
    summary: 'Luminous Sun with 6 orbiting planets, Saturn’s tilted rings, and elliptical trajectories.',
    partsCount: 16,
    difficulty: 'Beginner',
    defaultParams: { timeScale: 1.0, showOrbits: 1, eccentricityBoost: 0.08 },
  },
  {
    id: 'model_black_hole',
    name: 'Relativistic Black Hole & Accretion Disk',
    category: 'astronomy',
    sceneFamily: 'astronomy_black_hole',
    experimentId: 'astro_black_hole',
    summary: 'Event horizon core with tilted luminous accretion plasma and photon ring.',
    partsCount: 9,
    difficulty: 'Advanced',
    defaultParams: { solarMasses: 12, spinRate: 1.4, diskLuminosity: 1.2 },
  },
  {
    id: 'model_truss_bridge',
    name: 'Warren Structural Truss Bridge',
    category: 'engineering',
    sceneFamily: 'engineering_truss_bridge',
    experimentId: 'eng_truss_bridge',
    summary: 'Load-bearing steel truss deck with color-mapped stress diagonals and abutments.',
    partsCount: 26,
    difficulty: 'Intermediate',
    defaultParams: { loadKn: 90, spanMeters: 22, materialModulus: 200 },
  },
  {
    id: 'model_gear_train',
    name: 'Meshing Spur Gear Torque Train',
    category: 'engineering',
    sceneFamily: 'engineering_gear_train',
    experimentId: 'eng_gear_train',
    summary: 'Precision interlocking toothed spur gears mounted on machined steel shafts.',
    partsCount: 18,
    difficulty: 'Beginner',
    defaultParams: { driveRpm: 45, driveTeeth: 12, drivenTeeth: 24 },
  },
  {
    id: 'model_wind_turbine',
    name: 'Offshore Wind Turbine Generator',
    category: 'engineering',
    sceneFamily: 'engineering_wind_turbine',
    experimentId: 'eng_wind_turbine',
    summary: 'Tapered steel tower, nacelle hub, and three pitch-controlled aerodynamic blades.',
    partsCount: 12,
    difficulty: 'Intermediate',
    defaultParams: { windSpeedMs: 12, bladeLengthM: 38, pitchDeg: 12 },
  },
  {
    id: 'model_earth_layers',
    name: 'Earth Planetary Geology Cutaway',
    category: 'environmental',
    sceneFamily: 'environmental_earth_layers',
    experimentId: 'env_earth_layers',
    summary: 'Concentric 3D crust, convecting mantle, molten outer core, and iron inner core.',
    partsCount: 8,
    difficulty: 'Beginner',
    defaultParams: { cutawayAngle: 90, convectionSpeed: 1.0 },
  },
  {
    id: 'model_optics_bench',
    name: 'Laser Optics & Converging Lens Bench',
    category: 'physics',
    sceneFamily: 'physics_optics',
    experimentId: 'phys_optics',
    summary: 'Optical rail with illuminated object, glass lens, focal pins, and live refracted rays.',
    partsCount: 14,
    difficulty: 'Intermediate',
    defaultParams: { focalLength: 2.2, objectDistance: 4.5, refractiveIndex: 1.5, lensMode: 0 },
  },
];
