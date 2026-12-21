import type {
  ArduinoRuntimeState,
  CircuitComponentItem,
  CircuitComponentKind,
  ElectronicsWorkbenchState,
  MicrocontrollerBoardType,
} from '../types/lab3d';

export interface ArduinoSketchTemplate {
  id: string;
  name: string;
  board: MicrocontrollerBoardType;
  description: string;
  code: string;
}

export const ARDUINO_TEMPLATES: ArduinoSketchTemplate[] = [
  {
    id: 'blink_ohm',
    name: 'LED Blink & Current Limiter',
    board: 'arduino_uno',
    description: 'Alternates red and green LEDs on pins D13 and D12 while reporting live voltage & current to the LCD.',
    code: `// SCARVEX Arduino Uno — LED Blink & Ohm's Law Monitor
void setup() {
  pinMode(13, OUTPUT);
  pinMode(12, OUTPUT);
  lcd.print("SCARVEX LAB 3D", "LED Blink Active");
}

void loop() {
  digitalWrite(13, HIGH);
  digitalWrite(12, LOW);
  delay(600);
  digitalWrite(13, LOW);
  digitalWrite(12, HIGH);
  delay(600);
}`,
  },
  {
    id: 'ultrasonic_rover',
    name: 'Ultrasonic Obstacle-Avoiding Rover',
    board: 'arduino_uno',
    description: 'Reads HC-SR04 distance. If obstacle < 25 cm, stops forward drive, flashes red alert LED, sweeps servo arm, and turns.',
    code: `// SCARVEX Autonomous Obstacle-Avoiding Rover
void setup() {
  pinMode(13, OUTPUT); // Alert LED
  pinMode(12, OUTPUT); // Cruise LED
  servo.write(90);
}

void loop() {
  int dist = ultrasonic.read();
  if (dist < 25) {
    digitalWrite(13, HIGH);
    digitalWrite(12, LOW);
    motor.drive(0, 1); // Stop & steer right
    servo.write(145);
    lcd.print("OBSTACLE ALERT!", "Turning Right...");
  } else {
    digitalWrite(13, LOW);
    digitalWrite(12, HIGH);
    motor.drive(1, 0); // Cruise forward
    servo.write(45);
    lcd.print("PATH CLEAR", "Rover Cruising");
  }
  delay(350);
}`,
  },
  {
    id: 'servo_sweep',
    name: 'Robotic Servo Arm Sweep',
    board: 'arduino_mega',
    description: 'Sweeps the 3D articulated robotic servo arm smoothly between 25°, 90°, and 155° with PWM status LED.',
    code: `// SCARVEX Robotic Arm Servo Sequence
void setup() {
  pinMode(9, OUTPUT);
  pinMode(11, OUTPUT);
  lcd.print("SERVO ARM LAB", "Sweeping 25-155");
}

void loop() {
  servo.write(25);
  analogWrite(11, 80);
  delay(700);
  servo.write(90);
  analogWrite(11, 180);
  delay(700);
  servo.write(155);
  analogWrite(11, 255);
  delay(700);
}`,
  },
  {
    id: 'esp32_smart_station',
    name: 'ESP32 Smart Sensor & LCD Telemetry',
    board: 'esp32',
    description: 'ESP32 3.3V station reading live ultrasonic distance, dimming blue PWM LED proportionally, and updating the 16×2 LCD.',
    code: `// SCARVEX ESP32 Smart Sensor Node
void setup() {
  pinMode(11, OUTPUT); // Blue PWM LED
  pinMode(12, OUTPUT); // Status LED
  lcd.print("ESP32 TELEMETRY", "Sensor Online");
}

void loop() {
  int dist = ultrasonic.read();
  if (dist < 40) {
    analogWrite(11, 240);
    digitalWrite(12, HIGH);
    servo.write(120);
    lcd.print("ESP32 NEAR OBJ", "PWM LED: HIGH");
  } else {
    analogWrite(11, 65);
    digitalWrite(12, LOW);
    servo.write(35);
    lcd.print("ESP32 STANDBY", "PWM LED: LOW");
  }
  delay(500);
}`,
  },
  {
    id: 'traffic_light',
    name: 'Smart Traffic Light Sequencer',
    board: 'arduino_uno',
    description: 'Cycles Red (D13), Blue/Amber (D11), and Green (D12) LEDs on the 3D breadboard with live LCD phase countdown.',
    code: `// SCARVEX Traffic Light Controller
void setup() {
  pinMode(13, OUTPUT);
  pinMode(12, OUTPUT);
  pinMode(11, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);
  digitalWrite(12, LOW);
  digitalWrite(11, LOW);
  lcd.print("TRAFFIC SIGNAL", "STOP (RED)");
  delay(900);

  digitalWrite(13, LOW);
  digitalWrite(12, HIGH);
  lcd.print("TRAFFIC SIGNAL", "GO (GREEN)");
  delay(900);

  digitalWrite(12, LOW);
  digitalWrite(11, HIGH);
  lcd.print("TRAFFIC SIGNAL", "CAUTION (BLUE)");
  delay(600);
}`,
  },
];

export const DEFAULT_WORKBENCH_COMPONENTS: CircuitComponentItem[] = [
  { id: 'cmp_res1', kind: 'resistor', label: '220Ω Limiter', pin: 'D13', resistanceOhms: 220, enabled: true, slotIndex: 0 },
  { id: 'cmp_led_r', kind: 'led_red', label: 'Red Alert LED', pin: 'D13', enabled: true, slotIndex: 1 },
  { id: 'cmp_led_g', kind: 'led_green', label: 'Green Status LED', pin: 'D12', enabled: true, slotIndex: 2 },
  { id: 'cmp_led_b', kind: 'led_blue', label: 'Blue PWM LED', pin: 'D11', enabled: true, slotIndex: 3 },
  { id: 'cmp_servo', kind: 'servo_motor', label: 'SG90 Servo', pin: 'D9', enabled: true, slotIndex: 4 },
  { id: 'cmp_ultra', kind: 'ultrasonic', label: 'HC-SR04 Sensor', pin: 'D7/D8', enabled: true, slotIndex: 5 },
  { id: 'cmp_lcd', kind: 'lcd_16x2', label: '16×2 LCD Display', pin: 'I2C', enabled: true, slotIndex: 6 },
];

export function createDefaultWorkbench(isRobotics = false): ElectronicsWorkbenchState {
  const tpl = isRobotics ? ARDUINO_TEMPLATES[1] : ARDUINO_TEMPLATES[0];
  return {
    board: tpl.board,
    supplyVoltage: tpl.board === 'esp32' ? 3.3 : 5.0,
    obstacleDistanceCm: isRobotics ? 40 : 45,
    components: DEFAULT_WORKBENCH_COMPONENTS.map((c) => ({ ...c })),
    wires: [
      { id: 'w1', fromPin: 'D13', toComponentId: 'cmp_led_r', color: '#808080' },
      { id: 'w2', fromPin: 'D12', toComponentId: 'cmp_led_g', color: '#D0D0D0' },
      { id: 'w3', fromPin: 'D11', toComponentId: 'cmp_led_b', color: '#808080' },
      { id: 'w4', fromPin: 'D9', toComponentId: 'cmp_servo', color: '#D0D0D0' },
      { id: 'w5', fromPin: 'I2C', toComponentId: 'cmp_lcd', color: '#D0D0D0' },
    ],
    code: tpl.code,
    templateId: tpl.id,
  };
}

export const COMPONENT_PALETTE: Array<{
  kind: CircuitComponentKind;
  label: string;
  defaultPin: string;
  desc: string;
}> = [
  { kind: 'led_red', label: 'Red LED', defaultPin: 'D13', desc: '2.0V forward drop indicator' },
  { kind: 'led_green', label: 'Green LED', defaultPin: 'D12', desc: '2.1V status indicator' },
  { kind: 'led_blue', label: 'Blue PWM LED', defaultPin: 'D11', desc: '3.0V PWM dimmable LED' },
  { kind: 'resistor', label: 'Resistor (220Ω)', defaultPin: 'D13', desc: 'Limits branch current (V = I·R)' },
  { kind: 'capacitor', label: 'Capacitor (100µF)', defaultPin: '5V', desc: 'Decoupling & RC smoothing' },
  { kind: 'switch', label: 'Tactile Switch', defaultPin: 'D2', desc: 'Manual digital input toggle' },
  { kind: 'dc_motor', label: 'DC Motor', defaultPin: 'D6', desc: 'PWM speed-controlled shaft' },
  { kind: 'servo_motor', label: 'SG90 Servo Motor', defaultPin: 'D9', desc: '0°–180° precision angle actuator' },
  { kind: 'ultrasonic', label: 'HC-SR04 Ultrasonic', defaultPin: 'D7/D8', desc: '2–400 cm distance rangefinder' },
  { kind: 'lcd_16x2', label: '16×2 LCD Display', defaultPin: 'I2C', desc: 'Live dual-line text screen' },
  { kind: 'potentiometer', label: 'Potentiometer', defaultPin: 'A0', desc: 'Analog voltage divider dial' },
  { kind: 'battery_9v', label: '9V Battery Pack', defaultPin: 'VIN', desc: 'Low-voltage portable supply' },
];

// ============================================================================
// SAFE DETERMINISTIC ARDUINO INTERPRETER (ZERO eval / ZERO Function)
// ============================================================================
interface ParsedPhase {
  durationMs: number;
  digitalWrites: Array<{ pin: number; high: boolean }>;
  pwmWrites: Array<{ pin: number; value: number }>;
  servoAngle?: number;
  roverSpeed?: number;
  roverTurn?: number;
  lcdLine1?: string;
  lcdLine2?: string;
  sourceLine: number;
}

function parseCondition(expr: string, distCm: number): boolean {
  const clean = expr.replace(/\s+/g, '');
  const m = clean.match(/^dist(<=|>=|<|>|==|!=)(\d+(?:\.\d+)?)$/);
  if (!m) return false;
  const op = m[1];
  const val = Number(m[2]);
  if (op === '<') return distCm < val;
  if (op === '<=') return distCm <= val;
  if (op === '>') return distCm > val;
  if (op === '>=') return distCm >= val;
  if (op === '==') return Math.abs(distCm - val) < 0.5;
  if (op === '!=') return Math.abs(distCm - val) >= 0.5;
  return false;
}

function extractCommandActions(lines: string[], startLineOffset: number, distCm: number): ParsedPhase[] {
  const phases: ParsedPhase[] = [];
  let current: ParsedPhase = {
    durationMs: 450,
    digitalWrites: [],
    pwmWrites: [],
    sourceLine: startLineOffset,
  };

  let skipDepth = 0;
  let inIfBranchTaken = false;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].replace(/\/\/.*$/, '').trim();
    if (!raw) continue;

    // Handle simple if (dist < X) { ... } else { ... }
    const ifMatch = raw.match(/^if\s*\(([^)]+)\)\s*\{?$/);
    if (ifMatch) {
      inIfBranchTaken = parseCondition(ifMatch[1], distCm);
      if (!inIfBranchTaken) skipDepth += 1;
      continue;
    }
    if (/^\}?\s*else\s*\{?$/.test(raw)) {
      if (inIfBranchTaken) {
        skipDepth += 1;
      } else if (skipDepth > 0) {
        skipDepth -= 1;
      }
      continue;
    }
    if (raw === '}') {
      if (skipDepth > 0) skipDepth -= 1;
      continue;
    }
    if (skipDepth > 0) continue;

    // digitalWrite(pin, HIGH|LOW)
    const dw = raw.match(/digitalWrite\s*\(\s*(\d+)\s*,\s*(HIGH|LOW|1|0)\s*\)/i);
    if (dw) {
      const pin = Number(dw[1]);
      const high = dw[2].toUpperCase() === 'HIGH' || dw[2] === '1';
      current.digitalWrites.push({ pin, high });
      current.sourceLine = startLineOffset + i + 1;
      continue;
    }

    // analogWrite(pin, 0..255)
    const aw = raw.match(/analogWrite\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)/i);
    if (aw) {
      const pin = Number(aw[1]);
      const val = Math.max(0, Math.min(255, Number(aw[2])));
      current.pwmWrites.push({ pin, value: val });
      current.sourceLine = startLineOffset + i + 1;
      continue;
    }

    // servo.write(angle)
    const sv = raw.match(/servo\.write\s*\(\s*(\d+)\s*\)/i);
    if (sv) {
      current.servoAngle = Math.max(0, Math.min(180, Number(sv[1])));
      current.sourceLine = startLineOffset + i + 1;
      continue;
    }

    // motor.drive(speed, turn)
    const md = raw.match(/motor\.drive\s*\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/i);
    if (md) {
      current.roverSpeed = Math.max(-1, Math.min(1, Number(md[1])));
      current.roverTurn = Math.max(-1, Math.min(1, Number(md[2])));
      current.sourceLine = startLineOffset + i + 1;
      continue;
    }

    // lcd.print("line1", "line2")
    const lcd = raw.match(/lcd\.print\s*\(\s*"([^"]{0,24})"\s*(?:,\s*"([^"]{0,24})")?\s*\)/i);
    if (lcd) {
      current.lcdLine1 = lcd[1];
      if (lcd[2] !== undefined) current.lcdLine2 = lcd[2];
      current.sourceLine = startLineOffset + i + 1;
      continue;
    }

    // delay(ms) closes a phase
    const dl = raw.match(/delay\s*\(\s*(\d+)\s*\)/i);
    if (dl) {
      current.durationMs = Math.max(150, Math.min(3000, Number(dl[1])));
      current.sourceLine = startLineOffset + i + 1;
      phases.push(current);
      current = {
        durationMs: 450,
        digitalWrites: [],
        pwmWrites: [],
        sourceLine: startLineOffset + i + 1,
      };
    }
  }

  if (
    current.digitalWrites.length > 0 ||
    current.pwmWrites.length > 0 ||
    current.servoAngle !== undefined ||
    current.roverSpeed !== undefined ||
    current.lcdLine1 !== undefined
  ) {
    phases.push(current);
  }

  return phases;
}

export function evaluateArduinoWorkbench(
  workbench: ElectronicsWorkbenchState,
  running: boolean,
  elapsedSec: number,
  overrideServoAngle?: number,
  overrideResistorOhms?: number,
): ArduinoRuntimeState {
  const lines = workbench.code.split('\n');
  const loopIdx = lines.findIndex((l) => /void\s+loop\s*\(/i.test(l));
  const setupLines = loopIdx > 0 ? lines.slice(0, loopIdx) : [];
  const loopLines = loopIdx >= 0 ? lines.slice(loopIdx + 1) : lines;

  const setupPhases = extractCommandActions(setupLines, 0, workbench.obstacleDistanceCm);
  const loopPhases = extractCommandActions(loopLines, Math.max(0, loopIdx + 1), workbench.obstacleDistanceCm);

  const digitalPins: Record<number, boolean> = { 13: false, 12: false, 11: false, 9: false };
  const pwmPins: Record<number, number> = { 11: 0, 9: 0, 6: 0 };
  let servoAngle = overrideServoAngle ?? 65;
  let roverSpeed = 0;
  let roverTurn = 0;
  let lcdLine1 = `${workbench.board.toUpperCase().replace('_', ' ')} READY`;
  let lcdLine2 = `DIST: ${Math.round(workbench.obstacleDistanceCm)}cm ${workbench.supplyVoltage.toFixed(1)}V`;
  let activeStepLine = 1;

  // Apply setup initializers
  for (const ph of setupPhases) {
    for (const dw of ph.digitalWrites) digitalPins[dw.pin] = dw.high;
    for (const aw of ph.pwmWrites) pwmPins[aw.pin] = aw.value;
    if (ph.servoAngle !== undefined) servoAngle = ph.servoAngle;
    if (ph.lcdLine1) lcdLine1 = ph.lcdLine1;
    if (ph.lcdLine2) lcdLine2 = ph.lcdLine2;
  }

  if (running && loopPhases.length > 0) {
    const totalMs = loopPhases.reduce((acc, p) => acc + p.durationMs, 0);
    const cursorMs = (elapsedSec * 1000) % Math.max(200, totalMs);
    let accMs = 0;
    for (const ph of loopPhases) {
      // Apply cumulative state up through active phase
      for (const dw of ph.digitalWrites) digitalPins[dw.pin] = dw.high;
      for (const aw of ph.pwmWrites) pwmPins[aw.pin] = aw.value;
      if (ph.servoAngle !== undefined) servoAngle = ph.servoAngle;
      if (ph.roverSpeed !== undefined) roverSpeed = ph.roverSpeed;
      if (ph.roverTurn !== undefined) roverTurn = ph.roverTurn;
      if (ph.lcdLine1) lcdLine1 = ph.lcdLine1;
      if (ph.lcdLine2) lcdLine2 = ph.lcdLine2;
      activeStepLine = ph.sourceLine;

      accMs += ph.durationMs;
      if (cursorMs <= accMs) break;
    }
  }

  // Ohm's Law & Circuit Safety Solver
  const activeResistor =
    overrideResistorOhms ??
    workbench.components.find((c) => c.kind === 'resistor' && c.enabled)?.resistanceOhms ??
    220;

  const vSupply = workbench.supplyVoltage;
  const warnings: string[] = [];
  let totalCurrentMa = workbench.board === 'esp32' ? 38 : 24; // base MCU quiescent draw

  const hasResistor = workbench.components.some((c) => c.kind === 'resistor' && c.enabled);
  const effectiveR = hasResistor ? Math.max(10, activeResistor) : 25;

  const ledBranches = workbench.components.filter(
    (c) => c.enabled && (c.kind === 'led_red' || c.kind === 'led_green' || c.kind === 'led_blue'),
  );
  for (const led of ledBranches) {
    const pinNum = Number(led.pin.replace(/[^0-9]/g, '')) || 13;
    const isOn = Boolean(digitalPins[pinNum]) || (pwmPins[pinNum] ?? 0) > 10;
    if (isOn) {
      const duty = (pwmPins[pinNum] ?? 0) > 0 ? (pwmPins[pinNum] ?? 0) / 255 : 1;
      const vf = led.kind === 'led_blue' ? 3.0 : 2.0;
      const iBranch = Math.max(0, ((vSupply - vf) / effectiveR) * 1000 * duty);
      totalCurrentMa += iBranch;
      if (iBranch > 25) {
        warnings.push(`${led.label} overcurrent (${iBranch.toFixed(1)} mA > 25 mA). Increase resistor R!`);
      }
    }
  }

  if (!hasResistor && ledBranches.length > 0) {
    warnings.push('No series current-limiting resistor detected! Add a 220Ω resistor to protect LEDs.');
  }
  if (workbench.board === 'esp32' && vSupply > 5.2) {
    warnings.push('ESP32 GPIO operates at 3.3V logic — keep supply regulated ≤ 5V.');
  }

  const motorSpeedRpm = Math.round(roverSpeed * 95);
  if (Math.abs(roverSpeed) > 0.1 || Math.abs(roverTurn) > 0.1) {
    totalCurrentMa += 140;
  }
  if (workbench.components.some((c) => c.kind === 'lcd_16x2' && c.enabled)) {
    totalCurrentMa += 22;
  }

  const powerMw = totalCurrentMa * vSupply;

  const serialLog = [
    `[MCU] ${workbench.board.toUpperCase()} @ ${vSupply.toFixed(1)}V · ${running ? 'RUNNING' : 'PAUSED'}`,
    `[GPIO] D13=${digitalPins[13] ? 'HIGH' : 'LOW'} | D12=${digitalPins[12] ? 'HIGH' : 'LOW'} | PWM(D11)=${pwmPins[11] ?? 0}`,
    `[ACT] Servo=${servoAngle}° | HC-SR04=${Math.round(workbench.obstacleDistanceCm)}cm | Motor=${motorSpeedRpm} RPM`,
    `[OHM] I_total=${totalCurrentMa.toFixed(1)} mA | P=${powerMw.toFixed(0)} mW | R_limit=${effectiveR}Ω`,
  ];

  return {
    running,
    board: workbench.board,
    digitalPins,
    pwmPins,
    servoAngle,
    motorSpeedRpm,
    roverSpeed,
    roverTurn,
    ultrasonicDistanceCm: workbench.obstacleDistanceCm,
    lcdLine1,
    lcdLine2,
    serialLog,
    totalCurrentMa,
    powerMw,
    warnings,
    activeStepLine,
  };
}
