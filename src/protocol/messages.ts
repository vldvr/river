import { z } from 'zod'
import type { TableView, ViewEvent } from './view.ts'

export const PROTOCOL_VERSION = 4
export const APP_ID = `river-holdem-v${PROTOCOL_VERSION}`

/** Рубашки карт. Какие открыты, решает клиент по своему рейтингу; хосту всё равно. */
export const CARD_BACKS = ['classic', 'lamp', 'wave', 'ivy', 'checker', 'night', 'gold'] as const
export type CardBack = (typeof CARD_BACKS)[number]
const cardBackSchema = z.enum(CARD_BACKS).optional().catch(undefined)

/** Быстрые реакции за столом. */
export const REACTIONS = ['Красиво', 'Блеф!', 'Ну ты и рыба', 'Повезло', 'Спасибо', 'Ой всё', 'GG', 'Думай быстрее', 'У тебя туз порван'] as const

/** Аватар: webp/png/jpeg data-URL, до ~48 КБ. */
const avatarSchema = z
  .string()
  .max(65_000)
  .regex(/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/)

const playerAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('fold') }),
  z.object({ type: z.literal('check') }),
  z.object({ type: z.literal('call') }),
  z.object({ type: z.literal('allin') }),
  z.object({ type: z.literal('raise'), to: z.number().int().positive().max(1e12) }),
])

export const configSchema = z.object({
  game: z.enum(['holdem', 'blackjack']),
  format: z.enum(['tournament', 'cash']),
  startingStack: z.number().int().min(20).max(10_000_000),
  smallBlind: z.number().int().min(1).max(1_000_000),
  bigBlind: z.number().int().min(2).max(2_000_000),
  antes: z.boolean(),
  levelMinutes: z.number().int().min(0).max(120),
  reentries: z.number().int().min(0).max(99),
  turnSeconds: z.number().int().min(5).max(300),
  maxSeats: z.number().int().min(1).max(9),
  spectatorsSeeCards: z.boolean().default(true),
})

export const clientMessage = z.discriminatedUnion('t', [
  z.object({
    t: z.literal('hello'),
    v: z.number().int(),
    appVersion: z.string().max(40),
    name: z.string().trim().min(1).max(20),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    avatar: avatarSchema.nullable(),
    token: z.string().min(16).max(64),
    back: cardBackSchema,
  }),
  /** Смена имени, цвета, картинки или рубашки прямо за столом. */
  z.object({
    t: z.literal('profile'),
    name: z.string().trim().min(1).max(20),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    avatar: avatarSchema.nullable(),
    back: cardBackSchema,
  }),
  z.object({ t: z.literal('react'), r: z.number().int().min(0).max(REACTIONS.length - 1) }),
  /** Билет сервера рейтинга: хост узнаёт по нему аккаунт игрока и его Эло. */
  z.object({ t: z.literal('account'), ticket: z.string().min(10).max(400) }),
  z.object({ t: z.literal('action'), handNo: z.number().int(), action: playerAction }),
  z.object({
    t: z.literal('bj'),
    round: z.number().int(),
    action: z.discriminatedUnion('type', [
      z.object({ type: z.literal('bet'), amount: z.number().int().positive().max(1e12) }),
      z.object({ type: z.literal('hit') }),
      z.object({ type: z.literal('stand') }),
      z.object({ type: z.literal('double') }),
      z.object({ type: z.literal('split') }),
    ]),
  }),
  z.object({ t: z.literal('chat'), text: z.string().trim().min(1).max(200) }),
  z.object({ t: z.literal('sit'), out: z.boolean() }),
  z.object({ t: z.literal('rebuy') }),
  z.object({ t: z.literal('show') }),
  /** Показать «кролика»: остаток доски раздачи, которая кончилась раньше ривера. */
  z.object({ t: z.literal('rabbit'), handNo: z.number().int() }),
  z.object({ t: z.literal('leave') }),
  z.object({ t: z.literal('ping'), ts: z.number(), rtt: z.number().min(0).max(60_000).nullable() }),
  // Только хост:
  z.object({ t: z.literal('config'), config: configSchema }),
  z.object({ t: z.literal('start') }),
  z.object({ t: z.literal('addBot') }),
  z.object({ t: z.literal('kick'), id: z.string().max(64) }),
  z.object({ t: z.literal('pause'), paused: z.boolean() }),
  z.object({ t: z.literal('lock'), locked: z.boolean() }),
  z.object({ t: z.literal('again') }),
  /** Закончить партию: сразу, если раздача не идёт, иначе после неё. */
  z.object({ t: z.literal('end') }),
])

export type ClientMessage = z.infer<typeof clientMessage>
export type HelloMessage = Extract<ClientMessage, { t: 'hello' }>

export type RejectReason = 'version' | 'full' | 'kicked' | 'locked' | 'closed'

/** Сколько участников (игроков и зрителей) может быть в комнате. */
export const MAX_MEMBERS = 16

export type HostMessage =
  | { t: 'welcome'; you: string; view: TableView; avatars: Record<string, string> }
  | { t: 'reject'; reason: RejectReason; hostVersion?: string }
  | { t: 'view'; view: TableView }
  | { t: 'events'; seq: number; events: ViewEvent[]; view: TableView }
  | { t: 'avatar'; id: string; avatar: string | null }
  | { t: 'chat'; from: string; name: string; text: string; ts: number }
  | { t: 'react'; from: string; r: number }
  | { t: 'error'; message: string }
  | { t: 'pong'; ts: number }

export function parseClientMessage(raw: unknown): ClientMessage | null {
  const r = clientMessage.safeParse(raw)
  return r.success ? r.data : null
}
