// Settings > Appearance > Mascot: where the figure is shown, how it moves and what the status says. Kept on this computer.
import { useState } from 'react'
import { Field, Switch } from '../parts'
import { Mascot, SPEC, resetMascot, setMascot, useMascot } from '.'
import type { MascotSettings } from './machine'

const MODES: [MascotSettings['mode'], string, string][] = [
  ['minimal', 'Minimal', 'Only technical messages.'],
  ['loomi', 'Static', 'The mascot stays still as the status changes.'],
  ['animated', 'Animated', 'The mascot moves as the status changes.'],
]
const INTENSITY: [MascotSettings['intensity'], string][] = [['subtle', 'Subtle'], ['normal', 'Normal'], ['lively', 'Lively']]
const SIZE: [MascotSettings['size'], string][] = [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']]
const MOTION: [MascotSettings['reduce_motion'], string][] = [['system', 'As the system asks'], ['on', 'Always'], ['off', 'Never']]
/** The looks of the preview, with the state whose message each shows. */
const LOOKS: [string, string, string][] = [['idle', 'Idle', 'idle'], ['thinking', 'Thinking', 'thinking'], ['working', 'Working', 'tool'], ['learning', 'Learning', 'learning'],
  ['completed', 'Done', 'completed'], ['waiting', 'Waiting', 'waiting'], ['error', 'Error', 'error']]

function Segments<T extends string>({ label, value, choices, set, disabled, hint }: { label: string; value: T; choices: [T, string][]; set: (v: T) => void; disabled?: boolean; hint?: string }) {
  return <div className="field"><span>{label}</span><div className="segments" role="group" aria-label={label}>{choices.map(([name, title]) =>
    <button type="button" key={name} disabled={disabled} aria-pressed={value === name} onClick={() => set(name)}>{title}</button>)}</div>{hint && <small>{hint}</small>}</div>
}

export default function MascotSection() {
  const look = useMascot()
  const s = look.settings
  const [shown, setShown] = useState('thinking')
  const off = s.mode === 'minimal'
  const state = LOOKS.find(l => l[0] === shown)![2]
  return <>
    <div className="row"><h3 className="grow" id="settings-mascot">Mascot</h3><button className="btn" onClick={resetMascot}>Reset mascot</button></div>
    <p className="soft">The mascot shows what the harness is doing. These settings apply on this device. Configure the terminal separately in config.yaml.</p>
    <div className="mascot-settings">
      <div className="form look">
        <Segments label="Mode" value={s.mode} choices={MODES.map(([m, t]) => [m, t])} set={mode => setMascot({ mode })} hint={MODES.find(m => m[0] === s.mode)![2]} />
        <Segments label="Mascot size" value={s.size} choices={SIZE} set={size => setMascot({ size })} disabled={off} />
        <Switch label="Show mascot" value={s.show} set={show => setMascot({ show })} />
        <Switch label="Enable animations" hint={s.mode !== 'animated' ? 'Moves in the Animated mode only.' : undefined} value={s.animations} set={animations => setMascot({ animations })} />
        <Switch label="Show on the welcome screen" value={s.welcome} set={welcome => setMascot({ welcome })} />
        <Switch label="Show during thinking" hint="Beside the status of the answer that runs." value={s.thinking} set={thinking => setMascot({ thinking })} />
        <Switch label="Show in session tabs" hint="For sessions that work behind another tab." value={s.tabs} set={tabs => setMascot({ tabs })} />
        <Switch label="Show during background work" hint="Tasks, helpers and learning in the status bar." value={s.background} set={background => setMascot({ background })} />
        <Switch label="Brief status messages" hint={`“${SPEC.states.thinking.message}”, “${SPEC.states.context.message}”`} value={s.loom_messages} set={loom_messages => setMascot({ loom_messages })} />
        <Switch label="Technical status messages" hint={s.loom_messages ? 'Below the brief status, for example “Asking …”, “Reading …”.' : 'Always shown when brief messages are off.'} value={s.technical_messages} set={technical_messages => setMascot({ technical_messages })} />
        <Segments label="Animation intensity" value={s.intensity} choices={INTENSITY} set={intensity => setMascot({ intensity })} disabled={off} />
        <Field label="Reduce motion" hint={look.motion ? undefined : 'The mascot stands still now.'}>
          <select value={s.reduce_motion} onChange={e => setMascot({ reduce_motion: e.target.value as MascotSettings['reduce_motion'] })}>{MOTION.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
      </div>
      <figure className="mascot-preview" aria-label="Mascot preview">
        {look.figure ? <Mascot visual={shown} place="welcome" /> : <i className="pulse" aria-hidden />}
        <figcaption>{look.loom ? SPEC.states[state].message : 'Technical messages only'}</figcaption>
        <div className="segments" role="group" aria-label="Preview state">{LOOKS.map(([v, title]) =>
          <button type="button" key={v} aria-pressed={shown === v} onClick={() => setShown(v)}>{title}</button>)}</div>
      </figure>
    </div>
  </>
}
