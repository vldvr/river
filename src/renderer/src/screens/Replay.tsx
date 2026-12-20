import { useState } from 'react'
import { cardText } from '../choreo/log'
import type { Frame } from '../choreo/replay'
import { chips } from '../lib/format'
import { useApp } from '../store/app'

function Cards({ cards }: { cards: string[] }) {
  return <span className="replay__cards">{cards.map((c) => (
    <b key={c} className={/[hd]$/.test(c) ? 'red' : ''}>{cardText(c)}</b>
  ))}</span>
}

export function Replay({ frames, hand, back }: { frames: Frame[]; hand: number; back(): void }) {
  const [index, go] = useState(0)
  const hide = useApp((s) => s.settings.hideCards)
  const frame = frames[index]!
  return (
    <section className="replay num">
      <header>
        <button onClick={back}>‹ К списку</button>
        <strong>Раздача №{hand}</strong>
      </header>
      <nav aria-label="Улицы">
        {frames.map((f, i) => f.street !== frames[i - 1]?.street && (
          <button key={i} aria-pressed={f.street === frame.street} onClick={() => go(i)}>{f.street}</button>
        ))}
      </nav>
      <div className="replay__felt">
        <strong>Банк {chips(frame.pot)}</strong>
        <Cards cards={frame.board} />
      </div>
      <footer>
        <button disabled={!index} onClick={() => go(index - 1)}>← Назад</button>
        {index + 1} / {frames.length}
        <button disabled={index === frames.length - 1} onClick={() => go(index + 1)}>Далее →</button>
      </footer>
      <input type="range" aria-label="Ход" min={0} max={frames.length - 1} value={index} onChange={(e) => go(Number(e.target.value))} />
      <div className="replay__action" aria-live="polite">{frame.action}</div>
      {frame.players.map((p) => (
        <div key={p.seat} className={`replay__row ${p.seat === frame.actor ? 'active' : ''}`}>
          <span title={p.name}>{p.name}</span>
          {p.folded && <small>Фолд</small>}
          {(!hide || p.public) && <Cards cards={p.cards} />}
          <strong>{chips(p.stack)}</strong>
        </div>
      ))}
    </section>
  )
}
