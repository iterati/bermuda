// Listen: where the music comes in, a meter of what is heard, and how much each reaction moves the picture.
import { useEffect, useRef, useState } from 'react'
import { REACTIONS, type Ear, type Reacts } from '../audio'
import { audioInputs, CAN_HEAR_COMPUTER, CAN_LISTEN, type Input, type Source } from '../listen'

type Props = {
  ear: Ear
  input: Input | null
  starting: boolean
  reacts: Reacts
  onReacts: (r: Reacts) => void
  onListen: (s: Source) => void
  onStop: () => void
}

// The bands and the kick as bars, redrawn every frame straight from the ear, outside React.
export function Meter({ ear, live }: { ear: Ear; live: boolean }) {
  const bars = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!live) return
    let raf = requestAnimationFrame(function draw() {
      const h = ear.heard
      const values = [h.level, h.bass, h.mid, h.high, h.kick]
      bars.current?.querySelectorAll<HTMLElement>('i').forEach((el, i) => {
        el.style.transform = `scaleY(${Math.max(0.02, values[i])})`
      })
      raf = requestAnimationFrame(draw)
    })
    return () => cancelAnimationFrame(raf)
  }, [ear, live])
  return (
    <div className="meter" ref={bars} title="level, bass, mids, highs and the kick">
      {['lvl', 'bass', 'mid', 'high', 'kick'].map((name) => (
        <span key={name}>
          <i className={name} />
          <b>{name}</b>
        </span>
      ))}
    </div>
  )
}

export function Listen(p: Props) {
  const [devices, setDevices] = useState<{ id: string; name: string }[]>([])
  const [device, setDevice] = useState('')
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!CAN_LISTEN) return
    audioInputs().then(setDevices, () => {})
  }, [p.input])
  // the tempo heard, a few times a second
  const [tempo, setTempo] = useState<number>()
  useEffect(() => {
    if (!p.input) return
    const t = setInterval(() => setTempo(p.ear.heard.bpm), 500)
    return () => clearInterval(t)
  }, [p.input, p.ear])
  const r = p.reacts
  const set = (patch: Partial<Reacts>) => p.onReacts({ ...r, ...patch })
  return (
    <div className="panel-block listen">
      <div className="block-title">
        <span>Listen</span>
        <label className="check" title="the picture moves to the music (R)">
          <input type="checkbox" checked={r.on} onChange={() => set({ on: !r.on })} />
          react
        </label>
      </div>
      {p.input ? (
        <div className="listen-row">
          <span className="listen-source" title={p.input.label}>
            ♪ {p.input.label}
          </span>
          <button className="mini" onClick={p.onStop}>
            stop
          </button>
        </div>
      ) : (
        <div className="listen-row">
          {CAN_LISTEN && (
            <>
              <select value={device} onChange={(e) => setDevice(e.target.value)} title="which input">
                <option value="">default input</option>
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <button
                className="mini"
                disabled={p.starting}
                onClick={() => p.onListen({ kind: 'device', deviceId: device || undefined })}
                title="a microphone near the speakers, or line in from your mixer or audio interface"
              >
                🎤 mic / line in
              </button>
            </>
          )}
          {CAN_HEAR_COMPUTER && (
            <button
              className="mini"
              disabled={p.starting}
              onClick={() => p.onListen({ kind: 'computer' })}
              title="the music playing on this computer, no mic: in the box, pick Entire screen, click the screen, and switch on 'Also share system audio' at the bottom"
            >
              🖥 this computer
            </button>
          )}
          {!CAN_HEAR_COMPUTER && (
            <span className="dim">this computer&apos;s sound: open bermuda in Chrome or Edge</span>
          )}
          <button
            className="mini"
            disabled={p.starting}
            onClick={() => file.current?.click()}
            title="play a music file here, and listen to it"
          >
            📁 file
          </button>
          <input
            ref={file}
            type="file"
            accept="audio/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) p.onListen({ kind: 'file', file: f })
            }}
          />
        </div>
      )}
      <Meter ear={p.ear} live={!!p.input} />
      <label className="slide" title="all the reactions at once">
        amount
        <input
          type="range"
          min={0}
          max={2}
          step={0.01}
          value={r.amount}
          onKeyDown={(e) => e.stopPropagation()}
          onChange={(e) => set({ amount: e.target.valueAsNumber })}
        />
        <b>{r.amount.toFixed(2)}</b>
      </label>
      {REACTIONS.map(({ key, name, title }) => (
        <label className="slide" key={key} title={title}>
          {name}
          <input
            type="range"
            min={0}
            max={2}
            step={0.01}
            value={r[key]}
            onKeyDown={(e) => e.stopPropagation()}
            onChange={(e) => set({ [key]: e.target.valueAsNumber })}
          />
          <b>{r[key].toFixed(2)}</b>
        </label>
      ))}
      <div className="listen-row">
        <label className="check" title="the bpm follows the tempo heard (a hand on the bpm lets it go)">
          <input type="checkbox" checked={r.follow} onChange={() => set({ follow: !r.follow })} />
          follow tempo{p.input && <b className="tempo">{tempo ? ` ${tempo}` : ' …'}</b>}
        </label>
        <label className="check" title="the walk's steps and changes of look land on a kick">
          <input type="checkbox" checked={r.beat} onChange={() => set({ beat: !r.beat })} />
          walk on the beat
        </label>
      </div>
    </div>
  )
}
