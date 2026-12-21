import { afterEach, expect, it, vi } from 'vitest'
import { useApp } from '../store/app'
import { refreshRating, restoreAccount } from './rating'

const initial = useApp.getState().profile
afterEach(() => {
  vi.unstubAllGlobals()
  useApp.setState({ profile: initial })
})

it('ignores a delayed profile response after recovery into another account', async () => {
  let reply!: (r: Response) => void
  const pending = new Promise<Response>(resolve => { reply = resolve })
  vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(pending)
    .mockResolvedValueOnce(Response.json({ id: 'new', rating: 1050, games: 4 })))
  const old = refreshRating()
  await restoreAccount('B'.repeat(20))
  reply(Response.json({ id: 'old', rating: 1090, games: 7 }))
  expect(await old).toBeUndefined()
  expect(useApp.getState().profile).toMatchObject({ rating: 1050, ratingGames: 4 })
})

it('does not replace a settled score with an earlier response', async () => {
  useApp.getState().setProfile({ migrated: true, rating: 1210, ratingGames: 6 })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ id: 'current', rating: 1200, games: 5 })))
  expect(await refreshRating()).toBe('current')
  expect(useApp.getState().profile).toMatchObject({ rating: 1210, ratingGames: 6 })
})
