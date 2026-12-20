import { expect, it } from 'vitest'
import { seatPlaces } from './geometry'

it('keeps bets clear of both pocket cards for players and spectators', () => {
  for (let count = 2; count <= 9; count++) {
    const seats = Array.from({ length: count }, (_, i) => i)
    for (const hero of [null, 0]) {
      const places = [...seatPlaces(seats, hero).values()]
      for (const { bet } of places) {
        for (const { cards, hero } of places) {
          // Half extents of the chip stack + amount, and the rotated fan of cards.
          const x = Math.abs(bet.x - cards.x)
          const y = Math.abs(bet.y - cards.y)
          expect(x > 96 + (hero ? 90 : 44) || y > 24 + (hero ? 76 : 38)).toBe(true)
        }
      }
    }
  }
})
