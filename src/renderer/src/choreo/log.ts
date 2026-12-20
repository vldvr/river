import type { TableView, ViewEvent } from '../../../protocol/index.ts'
import { chips } from '../lib/format'
import { useApp } from '../store/app'
import { STREET, nextFrame, type Frame } from './replay'

let frames: Frame[] = []
export function resetLog(view: TableView) {
  frames = []
  hand = view.hand?.handNo ?? 0
  seatIds = new Map(view.hand?.seats.map((s) => [s.seat, s.id]))
}

const SUIT: Record<string, string> = { s: '♠', h: '♥', d: '♦', c: '♣' }

let seatIds = new Map<number, string>()
let hand = 0

export function cardText(c: string) {
  return `${c[0] === 'T' ? '10' : c[0]}${SUIT[c[1]!]}`
}

function name(view: TableView, seat: number) {
  const id = seatIds.get(seat)
  return view.players.find((p) => p.id === id)?.name ?? view.results.find((r) => r.id === id)?.name ?? 'Игрок'
}

/** Строчка в ленту раздач для события. */
export function logEvent(e: ViewEvent, view: TableView) {
  const lines: string[] = []
  writeEvent(e, view, (n, text, strong) => {
    lines.push(text)
    useApp.getState().pushLog(n, text, strong)
  })
  if (e.t === 'start' || e.t === 'bj_round') frames = []
  if (e.t === 'end' && frames.length) {
    const final = frames[frames.length - 1]!
    if (final.pot === 0 && e.stacks.every((s) => final.players.some((p) => p.seat === s.seat && p.stack === s.stack))) {
      const replay = frames
      useApp.setState(({ log }) => ({
        log: log.map((line, i) => i === log.length - 1 && line.hand === hand ? { ...line, replay } : line),
      }))
    }
    frames = []
    return
  }
  const hero = view.hand?.seats.find((s) => s.id === view.you.id)?.seat
  const frame = nextFrame(frames[frames.length - 1], e, lines.join(' · '), (seat) => name(view, seat), hero)
  if (frame) frames.push(frame)
}

function writeEvent(e: ViewEvent, view: TableView, push: (n: number, text: string, strong?: boolean) => void) {
  switch (e.t) {
    case 'start':
      hand = e.handNo
      seatIds = new Map(e.seats.map((s) => [s.seat, s.id]))
      push(hand, `Раздача ${e.handNo}, блайнды ${chips(e.blinds.sb)}/${chips(e.blinds.bb)}`, true)
      return
    case 'post':
      if (e.kind !== 'ante') push(hand, `${name(view, e.seat)}: ${e.kind === 'sb' ? 'малый' : 'большой'} блайнд ${chips(e.amount)}`)
      return
    case 'act': {
      const who = name(view, e.seat)
      const tail = e.allIn ? ' (олл-ин)' : ''
      const text =
        e.kind === 'fold'
          ? 'фолд'
          : e.kind === 'check'
            ? 'чек'
            : e.kind === 'call'
              ? `колл ${chips(e.added)}`
              : e.kind === 'bet'
                ? `бет ${chips(e.bet)}`
                : `рейз до ${chips(e.bet)}`
      push(hand, `${who}: ${text}${tail}`)
      return
    }
    case 'uncalled':
      push(hand, `${name(view, e.seat)}: возврат ${chips(e.amount)}`)
      return
    case 'board':
      push(hand, `${STREET[e.street]}: ${e.cards.map(cardText).join(' ')}`, true)
      return
    case 'showdown':
      for (const h of e.hands) push(hand, `${name(view, h.seat)}: ${h.name.toLowerCase()}`)
      return
    case 'award':
      for (const w of e.winners) push(hand, `${name(view, w.seat)} забирает ${chips(w.amount)}${e.hand ? `, ${e.hand.name.toLowerCase()}` : ''}`, true)
      return
    case 'timeout':
      push(hand, `${name(view, e.seat)}: время вышло`)
      return
    case 'show':
      push(hand, `${name(view, e.seat)} показывает ${e.cards.map(cardText).join(' ')}`)
      return
    case 'rabbit': {
      const who = view.players.find((p) => p.id === e.by)?.name ?? 'Кто-то'
      push(hand, `Кролик (${who}): ${e.cards.map(cardText).join(' ')}`)
      return
    }
    case 'bj_round':
      hand = e.roundNo
      seatIds = new Map(view.players.filter((p) => p.seat !== null).map((p) => [p.seat!, p.id]))
      push(hand, `Раунд ${e.roundNo}${e.shuffled ? ', колода перетасована' : ''}`, true)
      return
    case 'bj_result': {
      const what =
        e.result === 'blackjack'
          ? `блэкджек, +${chips(e.payout - e.bet)}`
          : e.result === 'win'
            ? `выигрыш +${chips(e.payout - e.bet)}`
            : e.result === 'push'
              ? 'ничья'
              : e.result === 'bust'
                ? `перебор, −${chips(e.bet)}`
                : `проигрыш, −${chips(e.bet)}`
      push(hand, `${name(view, e.seat)}: ${what}`)
      return
    }
  }
}
