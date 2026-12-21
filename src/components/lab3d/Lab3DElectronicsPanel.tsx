import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Cpu,
  Play,
  Plus,
  RotateCcw,
  Sliders,
  Square,
  Terminal,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  ARDUINO_TEMPLATES,
  COMPONENT_PALETTE,
  createDefaultWorkbench,
} from '../../lib/arduinoSimulator';
import type {
  ArduinoRuntimeState,
  CircuitComponentItem,
  CircuitComponentKind,
  ElectronicsWorkbenchState,
  MicrocontrollerBoardType,
} from '../../types/lab3d';

interface Lab3DElectronicsPanelProps {
  workbench: ElectronicsWorkbenchState;
  runtime: ArduinoRuntimeState;
  isRobotics: boolean;
  onChangeWorkbench: (next: ElectronicsWorkbenchState) => void;
  onToggleRun: () => void;
  onCircuitBuilt?: () => void;
}

const BOARD_OPTIONS: Array<{ id: MicrocontrollerBoardType; label: string; logic: string; pins: string }> = [
  { id: 'arduino_uno', label: 'Arduino Uno', logic: '5V', pins: '14 DIO / 6 ADC' },
  { id: 'arduino_mega', label: 'Arduino Mega', logic: '5V', pins: '54 DIO / 16 ADC' },
  { id: 'esp32', label: 'ESP32 DevKit', logic: '3.3V', pins: 'Wi-Fi + PWM' },
];

export function Lab3DElectronicsPanel({
  workbench,
  runtime,
  isRobotics,
  onChangeWorkbench,
  onToggleRun,
  onCircuitBuilt,
}: Lab3DElectronicsPanelProps) {
  const [subTab, setSubTab] = useState<'code' | 'components' | 'serial'>('code');

  const activeResistor = useMemo(
    () => workbench.components.find((c) => c.kind === 'resistor' && c.enabled)?.resistanceOhms ?? 220,
    [workbench.components],
  );

  const handleBoardChange = (board: MicrocontrollerBoardType) => {
    onChangeWorkbench({
      ...workbench,
      board,
      supplyVoltage: board === 'esp32' ? 3.3 : 5.0,
    });
  };

  const handleTemplateSelect = (templateId: string) => {
    const tpl = ARDUINO_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    onChangeWorkbench({
      ...workbench,
      templateId: tpl.id,
      board: tpl.board,
      supplyVoltage: tpl.board === 'esp32' ? 3.3 : 5.0,
      code: tpl.code,
    });
    onCircuitBuilt?.();
  };

  const handleAddComponent = (kind: CircuitComponentKind) => {
    const meta = COMPONENT_PALETTE.find((p) => p.kind === kind);
    if (!meta) return;
    const nextSlot = workbench.components.length % 8;
    const newItem: CircuitComponentItem = {
      id: `cmp_${kind}_${Date.now().toString(36)}`,
      kind,
      label: meta.label,
      pin: meta.defaultPin,
      resistanceOhms: kind === 'resistor' ? 220 : undefined,
      capacitanceUf: kind === 'capacitor' ? 100 : undefined,
      voltageV: kind === 'battery_9v' ? 9 : undefined,
      enabled: true,
      slotIndex: nextSlot,
    };
    onChangeWorkbench({
      ...workbench,
      components: [...workbench.components, newItem],
    });
    onCircuitBuilt?.();
  };

  const handleToggleComponent = (id: string) => {
    onChangeWorkbench({
      ...workbench,
      components: workbench.components.map((c) =>
        c.id === id ? { ...c, enabled: !c.enabled } : c,
      ),
    });
  };

  const handleRemoveComponent = (id: string) => {
    onChangeWorkbench({
      ...workbench,
      components: workbench.components.filter((c) => c.id !== id),
    });
  };

  const handleUpdateResistor = (ohms: number) => {
    const hasRes = workbench.components.some((c) => c.kind === 'resistor');
    if (!hasRes) {
      handleAddComponent('resistor');
      return;
    }
    onChangeWorkbench({
      ...workbench,
      components: workbench.components.map((c) =>
        c.kind === 'resistor' ? { ...c, resistanceOhms: ohms, label: `${ohms}Ω Limiter`, enabled: true } : c,
      ),
    });
  };

  return (
    <div className="space-y-3">
      {/* Board & Live Electrical Telemetry Bar */}
      <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#D0D0D0]" />
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Microcontroller & Power
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleRun}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                runtime.running
                  ? 'bg-[#222222] text-[#FFFFFF] border border-[#292929]'
                  : 'bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7]'
              }`}
            >
              {runtime.running ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              {runtime.running ? 'Stop Sketch' : 'Run Sketch'}
            </button>
            <button
              type="button"
              onClick={() => onChangeWorkbench(createDefaultWorkbench(isRobotics))}
              title="Reset Breadboard & Sketch"
              className="p-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Board Selector */}
        <div className="grid grid-cols-3 gap-1.5">
          {BOARD_OPTIONS.map((b) => {
            const active = workbench.board === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => handleBoardChange(b.id)}
                className={`p-2 rounded-lg border text-left transition-colors ${
                  active
                    ? 'border-[#FFFFFF] bg-[#181818] text-[var(--text-primary)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--text-muted)]'
                }`}
              >
                <p className="text-[11px] font-semibold leading-tight">{b.label}</p>
                <p className="text-[10px] font-mono text-[var(--text-muted)] mt-0.5">
                  {b.logic} · {b.pins}
                </p>
              </button>
            );
          })}
        </div>

        {/* Live Supply Voltage, Resistor & Ultrasonic Distance Sliders */}
        <div className="space-y-2 pt-1">
          <div>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="text-[var(--text-secondary)]">Supply Voltage (V)</span>
              <span className="font-mono text-[var(--text-primary)]">{workbench.supplyVoltage.toFixed(1)} V</span>
            </div>
            <input
              type="range"
              min={2.5}
              max={9.0}
              step={0.1}
              value={workbench.supplyVoltage}
              onChange={(e) =>
                onChangeWorkbench({ ...workbench, supplyVoltage: Number(e.target.value) })
              }
              className="w-full accent-[#D0D0D0]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="text-[var(--text-secondary)]">Series Resistor (R)</span>
              <span className="font-mono text-[var(--text-primary)]">{activeResistor} Ω</span>
            </div>
            <input
              type="range"
              min={47}
              max={1000}
              step={10}
              value={activeResistor}
              onChange={(e) => handleUpdateResistor(Number(e.target.value))}
              className="w-full accent-[#FFFFFF]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="text-[var(--text-secondary)]">HC-SR04 Obstacle Distance</span>
              <span className="font-mono text-[#FFFFFF]">{Math.round(workbench.obstacleDistanceCm)} cm</span>
            </div>
            <input
              type="range"
              min={5}
              max={120}
              step={1}
              value={workbench.obstacleDistanceCm}
              onChange={(e) =>
                onChangeWorkbench({ ...workbench, obstacleDistanceCm: Number(e.target.value) })
              }
              className="w-full accent-[#FFFFFF]"
            />
          </div>
        </div>

        {/* Live Electrical Readout Strip */}
        <div className="grid grid-cols-3 gap-1.5 pt-1">
          <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-2 py-1.5">
            <p className="text-[9px] uppercase tracking-wider text-[var(--text-muted)]">Current</p>
            <p className="text-xs font-mono font-semibold text-[#FFFFFF]">
              {runtime.totalCurrentMa.toFixed(1)} mA
            </p>
          </div>
          <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-2 py-1.5">
            <p className="text-[9px] uppercase tracking-wider text-[var(--text-muted)]">Power</p>
            <p className="text-xs font-mono font-semibold text-[#FFFFFF]">
              {runtime.powerMw.toFixed(0)} mW
            </p>
          </div>
          <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-2 py-1.5">
            <p className="text-[9px] uppercase tracking-wider text-[var(--text-muted)]">Servo</p>
            <p className="text-xs font-mono font-semibold text-[#FFFFFF]">
              {runtime.servoAngle}°
            </p>
          </div>
        </div>

        {/* Live 16x2 LCD Preview */}
        <div className="rounded-lg bg-[#222222] border border-[#292929] px-2.5 py-2 font-mono text-[11px] text-[#FFFFFF]">
          <div className="truncate">{runtime.lcdLine1 || 'SCARVEX LAB 3D'}</div>
          <div className="truncate text-[#D0D0D0]">{runtime.lcdLine2 || 'READY'}</div>
        </div>

        {/* Circuit Safety Warnings */}
        {runtime.warnings.length > 0 && (
          <div className="rounded-lg bg-[#181818] border border-[#292929] p-2 space-y-1">
            {runtime.warnings.map((w, idx) => (
              <div key={idx} className="flex items-start gap-1.5 text-[11px] text-[#FFFFFF]">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Sub-navigation: Arduino Sketch | Components | Serial Monitor */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
        {[
          { id: 'code' as const, label: 'Arduino Code', icon: Zap },
          { id: 'components' as const, label: `Parts (${workbench.components.length})`, icon: Sliders },
          { id: 'serial' as const, label: 'Serial', icon: Terminal },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors ${
                active
                  ? 'bg-[#FFFFFF] text-[#000000]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="w-3 h-3" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* SUBTAB 1: ARDUINO CODE EDITOR */}
      {subTab === 'code' && (
        <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3 space-y-2.5">
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
              Starter Sketch Template
            </label>
            <select
              value={workbench.templateId}
              onChange={(e) => handleTemplateSelect(e.target.value)}
              className="w-full rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
            >
              {ARDUINO_TEMPLATES.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name}
                </option>
              ))}
            </select>
          </div>

          <textarea
            value={workbench.code}
            onChange={(e) => onChangeWorkbench({ ...workbench, code: e.target.value })}
            spellCheck={false}
            rows={12}
            className="w-full rounded-lg bg-[#111111] border border-[var(--border-hairline)] p-2.5 font-mono text-[11px] leading-relaxed text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF] resize-y"
          />

          <p className="text-[10px] text-[var(--text-muted)]">
            Supported commands: <code className="text-[#FFFFFF]">digitalWrite</code>,{' '}
            <code className="text-[#FFFFFF]">analogWrite</code>,{' '}
            <code className="text-[#FFFFFF]">servo.write</code>,{' '}
            <code className="text-[#FFFFFF]">motor.drive</code>,{' '}
            <code className="text-[#FFFFFF]">lcd.print</code>,{' '}
            <code className="text-[#FFFFFF]">if (dist &lt; 25)</code>,{' '}
            <code className="text-[#FFFFFF]">delay</code>.
          </p>
        </div>
      )}

      {/* SUBTAB 2: BREADBOARD COMPONENT PALETTE & ACTIVE PARTS */}
      {subTab === 'components' && (
        <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3 space-y-3">
          <div>
            <p className="text-[11px] font-semibold text-[var(--text-primary)] mb-1.5">
              Active Breadboard Components
            </p>
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
              {workbench.components.map((comp) => (
                <div
                  key={comp.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-2.5 py-1.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                      {comp.label}
                    </p>
                    <p className="text-[10px] font-mono text-[var(--text-muted)]">
                      Pin {comp.pin} · Slot #{comp.slotIndex + 1}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleComponent(comp.id)}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        comp.enabled
                          ? 'bg-[#222222] text-[#FFFFFF]'
                          : 'bg-[#222222]/60 text-[#A1A1AA]'
                      }`}
                    >
                      {comp.enabled ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveComponent(comp.id)}
                      className="p-1 text-[var(--text-muted)] hover:text-[#FFFFFF]"
                      title="Remove component"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-[var(--border-hairline)] pt-2.5">
            <p className="text-[11px] font-semibold text-[var(--text-primary)] mb-1.5">
              Add Component to Workbench
            </p>
            <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
              {COMPONENT_PALETTE.map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() => handleAddComponent(item.kind)}
                  className="text-left p-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[#FFFFFF] transition-colors"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-medium text-[var(--text-primary)] truncate">
                      {item.label}
                    </span>
                    <Plus className="w-3 h-3 text-[#D0D0D0] shrink-0" />
                  </div>
                  <p className="text-[10px] text-[var(--text-muted)] truncate mt-0.5">{item.desc}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: LIVE SERIAL MONITOR & PIN STATES */}
      {subTab === 'serial' && (
        <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Serial Telemetry (115200 baud)
            </span>
            <span className="text-[10px] font-mono text-[var(--text-muted)]">
              Line #{runtime.activeStepLine}
            </span>
          </div>

          <div className="rounded-lg bg-[#111111] border border-[var(--border-hairline)] p-2.5 font-mono text-[11px] space-y-1 text-[#FFFFFF]">
            {runtime.serialLog.map((line, i) => (
              <div key={i} className="leading-snug break-words">
                {line}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {[13, 12, 11, 9].map((pin) => {
              const high = Boolean(runtime.digitalPins[pin]) || (runtime.pwmPins[pin] ?? 0) > 0;
              return (
                <div
                  key={pin}
                  className={`rounded-lg border px-2 py-1.5 text-center font-mono text-[10px] ${
                    high
                      ? 'border-[#808080] bg-[#181818] text-[#FFFFFF]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                  }`}
                >
                  <div>D{pin}</div>
                  <div className="font-semibold">
                    {(runtime.pwmPins[pin] ?? 0) > 0
                      ? `PWM ${runtime.pwmPins[pin]}`
                      : high
                        ? 'HIGH'
                        : 'LOW'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
