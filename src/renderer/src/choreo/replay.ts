import type { ViewEvent } from '../../../protocol/index.ts'
import { chips } from '../lib/format'

export const STREET: Record<string, string> = { flop: 'Флоп', turn: 'Тёрн', river: 'Ривер' }

interface Player {
  seat: number
  name: string
  stack: number
  folded: boolean
  cards: string[]
  public: boolean
}

export interface Frame {
  street: string
  board: string[]
  pot: number
  players: Player[]
  action: string
  actor?: number
}

// Only use events delivered to this client. The batch view may already contain later reveals.
export function nextFrame(prev: Frame | undefined, e: ViewEvent, action: string, name: (seat: number) => string, hero?: number): Frame | undefined {
  if (e.t === 'start') {
    return {
      street: 'Префлоп', board: [], pot: 0, action,
      players: e.seats.map(({ seat, stack }) => ({ seat, stack, name: name(seat), folded: false, cards: [], public: false })),
    }
  }
  if (!prev) return
  const frame: Frame = { ...prev, action, actor: undefined }
  const update = (seat: number, patch: (p: Player) => Partial<Player>) => {
    frame.players = frame.players.map((p) => p.seat === seat ? { ...p, ...patch(p) } : p)
  }
  const pay = (seat: number, amount: number) => {
    frame.pot += amount
    update(seat, (p) => ({ stack: p.stack - amount }))
  }
  switch (e.t) {
    case 'post':
      if (e.kind === 'ante') frame.action = `${name(e.seat)}: анте ${chips(e.amount)}`
      frame.actor = e.seat
      pay(e.seat, e.amount)
      break
    case 'deal':
      if (hero === undefined || !e.yours) return
      frame.action = 'Карты розданы'
      update(hero, () => ({ cards: e.yours! }))
      break
    case 'act':
      frame.actor = e.seat
      pay(e.seat, e.added)
      if (e.kind === 'fold') update(e.seat, () => ({ folded: true }))
      break
    case 'uncalled':
      frame.actor = e.seat
      pay(e.seat, -e.amount)
      break
    case 'board':
      frame.street = STREET[e.street]!
      frame.board = [...prev.board, ...e.cards]
      break
    case 'reveal':
      frame.action = 'Вскрытие карт'
      for (const h of e.hands) update(h.seat, () => ({ cards: h.cards, public: true }))
      break
    case 'show':
      update(e.seat, () => ({ cards: e.cards, public: true }))
      break
    case 'showdown':
    case 'timeout':
      break
    case 'award':
      frame.actor = e.winners.length === 1 ? e.winners[0]!.seat : undefined
      for (const w of e.winners) pay(w.seat, -w.amount)
      break
    default:
      return
  }
  return frame
}
