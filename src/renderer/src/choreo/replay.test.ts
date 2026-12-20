import { expect, it } from 'vitest'
import { seededRandomInt, shuffledDeck } from '../../../engine/cards.ts'
import { act, startHand } from '../../../engine/hand.ts'
import { nextFrame, type Frame } from './replay'

it('replays antes, all-ins, side pots and refunds without exposing cards early', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const { hand, events } = startHand({
      handNo: seed, button: 0, blinds: { sb: 5, bb: 10, ante: 2 },
      seats: [200, 80, 120].map((stack, seat) => ({ stack, seat, id: String(seat) })),
      deck: shuffledDeck(seededRandomInt(seed)),
    })
    while (!hand.done) events.push(...act(hand, hand.toAct!, { type: 'allin' }))
    const frames: Frame[] = []
    for (const e of events) {
      const event = e.t === 'deal' ? { ...e, yours: hand.players[0]!.hole } : e
      const f = nextFrame(frames.at(-1), event, e.t, String, 0)
      if (!f) continue
      expect(f.players.reduce((sum, p) => sum + p.stack, f.pot)).toBe(400)
      frames.push(f)
    }
    const dealt = frames.find((f) => f.action === 'Карты розданы')!
    expect(dealt.players.map((p) => p.cards.length)).toEqual([2, 0, 0])
    expect(frames.map((f) => f.board.length)).toEqual(expect.arrayContaining([0, 3, 4, 5]))
    const last = frames.at(-1)!
    expect(last.pot).toBe(0)
    expect(last.players.map((p) => p.stack)).toEqual(hand.players.map((p) => p.stack))
    expect(last.players.every((p) => p.public)).toBe(true)
  }
})
