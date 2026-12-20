import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { PlayerAction } from '../../../engine/index.ts'
import { sound } from '../audio/sound'
import { useMoney } from '../lib/money'
import { native } from '../lib/native'
import { send } from '../net/connection'
import { useApp } from '../store/app'
import { useScene } from '../store/scene'
import { betInput, parseBetInput } from '../lib/betInput'

type Pre = 'none' | 'checkFold' | 'callAny' | number

export function ActionBar() {
  const view = useApp((s) => s.view)
  const you = useApp((s) => s.you)
  const toAct = useScene((s) => s.toAct)
  const sceneSeats = useScene((s) => s.seats)
  const scenePot = useScene((s) => s.pot)
  const live = useScene((s) => s.live)
  const handNo = useScene((s) => s.handNo)
  const preflopSizes = useApp((s) => s.settings.preflopSizes)
  const postflopSizes = useApp((s) => s.settings.postflopSizes)
  const money = useMoney()
  const inBlinds = useApp((s) => s.settings.inBlinds)
  const bb = view?.blinds.bb ?? 1
  const unit = inBlinds ? bb : 1
  const amountRef = useRef<HTMLInputElement>(null)

  const heroSeat = view?.players.find((p) => p.id === you)?.seat ?? null
  const legal = view?.you.legal ?? null
  const hand = view?.hand ?? null
  const myTurn = !!legal && heroSeat !== null && toAct === heroSeat && legal.seat === heroSeat && !view?.paused
  const me = heroSeat !== null ? sceneSeats[heroSeat] : undefined
  const canPre = !view?.paused && hand?.handNo === handNo && !hand.done && live && !!me && !me.folded && !me.allIn && !myTurn
  // Если до меня уже есть ставка (например, на префлопе без блайнда), чек невозможен: это просто фолд.
  const mustCall = !!me && Object.values(sceneSeats).some((s) => s.bet > me.bet)

  const price = Math.max(0, ...Object.values(sceneSeats).map((s) => s.bet - (me?.bet ?? 0)))
  const [pre, setPre] = useState<Pre>('none')
  useEffect(() => {
    if (typeof pre === 'number' && price > pre) setPre('none')
  }, [price, pre])
  const [amount, setAmount] = useState(0)
  const [draft, setDraft] = useState<string | null>(null)
  function sizeTo(value: number | ((previous: number) => number)) {
    setDraft(null)
    setAmount(value)
  }
  useEffect(() => setDraft(null), [unit])
  const [sentKey, setSentKey] = useState<string | null>(null)
  const rejected = useApp((s) => s.rejected)
  useEffect(() => setSentKey(null), [rejected])
  // Ключ хода: улица и доска нужны, иначе после прочеканной улицы следующий ход выглядел бы уже сделанным.
  const turnKey = `${handNo}:${hand?.street}:${hand?.board.length ?? 0}:${hand?.currentBet ?? 0}:${legal?.toCall ?? 0}:${legal?.minTo ?? 0}`

  // Новая раздача: пред-действия сбрасываются.
  useEffect(() => setPre('none'), [handNo])

  const potTotal = scenePot + Object.values(sceneSeats).reduce((s, x) => s + x.bet, 0)
  const step = Math.max(1, Math.floor(bb / 2))

  const presets = useMemo(() => {
    if (!legal || !hand) return []
    const bb = view?.blinds.bb ?? 1
    const round = (x: number) => Math.round(x / step) * step
    const clamp = (x: number) => Math.max(legal.minTo, Math.min(legal.maxTo, x))
    const potPart = (f: number) => clamp(round(legal.isBet ? potTotal * f : hand.currentBet + f * (potTotal + legal.toCall)))
    // Размеры в блайндах годятся, пока на префлопе никто не повышал; дальше считаем от банка.
    const opening = hand.street === 'preflop' && hand.currentBet <= bb
    const list = opening
      ? preflopSizes.map((x) => {
          const to = clamp(round(x * bb))
          return { label: money(to), to }
        })
      : postflopSizes.map((x) => ({ label: x === 100 ? 'Банк' : `${x}%`, to: potPart(x / 100) }))
    // Одинаковые суммы (всё упёрлось в минимум или в стек) показываем один раз.
    const seen = new Set<number>([legal.maxTo])
    const out = list.filter((p) => !seen.has(p.to) && seen.add(p.to))
    return [...out, { label: 'Олл-ин', to: legal.maxTo }]
  }, [legal, hand, potTotal, step, view?.blinds.bb, preflopSizes, postflopSizes, money])

  useEffect(() => {
    if (myTurn && legal) sizeTo(legal.minTo)
  }, [myTurn, legal?.minTo, turnKey]) // eslint-disable-line react-hooks/exhaustive-deps

  function act(action: PlayerAction) {
    if (!hand) return
    send({ t: 'action', handNo: hand.handNo, action })
    setSentKey(turnKey)
    native?.flash(false)
    sound.play('select', { volume: 0.25 })
  }

  // Пред-действие срабатывает, как только подошёл ход.
  const preRef = useRef(pre)
  preRef.current = pre
  useEffect(() => {
    if (!myTurn || !legal || handNo !== hand?.handNo) return
    const p = preRef.current
    if (p === 'none') return
    setPre('none')
    if (p === 'checkFold') act(legal.canCheck ? { type: 'check' } : { type: 'fold' })
    if (p === 'callAny' || (typeof p === 'number' && legal.toCall <= p)) act(legal.canCheck ? { type: 'check' } : { type: 'call' })
  }, [myTurn, turnKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const waiting = sentKey === turnKey
  const visible = myTurn && !waiting

  // Сумму из поля всегда приводим к допустимой: меньше минимума станет минимумом, больше стека станет олл-ином.
  const raiseAction = (): PlayerAction => {
    if (!legal) return { type: 'check' }
    const to = Math.max(legal.minTo, Math.min(legal.maxTo, Math.round(Number.isFinite(amount) ? amount : legal.minTo)))
    return to >= legal.maxTo ? { type: 'allin' } : { type: 'raise', to }
  }

  useEffect(() => {
    if (!visible && !canPre) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || document.querySelector('[aria-modal="true"]')) return
      const editingAmount = el === amountRef.current
      if (el.closest('.replay input') || el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !editingAmount && (el as HTMLInputElement).type !== 'range')) return
      if (document.querySelector('.react__menu') || (e.repeat && ['KeyF', 'KeyC', 'KeyR'].includes(e.code))) return
      if (canPre) {
        if (e.code === 'KeyF') setPre((p) => p === 'checkFold' ? 'none' : 'checkFold')
        else if (e.code === 'KeyC') setPre((p) => typeof p === 'number' ? 'none' : price)
        else return
        e.preventDefault()
        return
      }
      if (!legal) return
      if (editingAmount && e.code !== 'Enter' && e.code !== 'ArrowUp' && e.code !== 'ArrowDown') return
      if (!editingAmount && /^\d$/.test(e.key) && legal.canRaise && amountRef.current) {
        amountRef.current.focus()
        setDraft(e.key)
        setAmount(Number(e.key) * unit)
        e.preventDefault()
        return
      }
      if (el.tagName === 'BUTTON' && (e.code === 'Enter' || e.code === 'Space')) return
      if (e.code === 'KeyF') act({ type: 'fold' })
      else if (e.code === 'KeyC') act(legal.canCheck ? { type: 'check' } : { type: 'call' })
      else if (e.code === 'KeyR' && legal.canRaise) act(raiseAction())
      // Enter ставит рейз только из поля суммы: на кнопке Enter её же и нажимает,
      // и раньше «Колл» + Enter отправлял рейз раньше колла.
      else if (e.code === 'Enter' && el.classList.contains('actionbar__amount') && legal.canRaise) act(raiseAction())
      else if (e.code === 'ArrowUp' || e.code === 'ArrowRight') sizeTo((a) => Math.max(legal.minTo, Math.min(legal.maxTo, a + step)))
      else if (e.code === 'ArrowDown' || e.code === 'ArrowLeft') sizeTo((a) => Math.max(legal.minTo, Math.min(legal.maxTo, a - step)))
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }) // каждый рендер: нужны свежие amount и legal

  const fill = legal && legal.maxTo > legal.minTo ? Math.max(0, Math.min(100, ((amount - legal.minTo) / (legal.maxTo - legal.minTo)) * 100)) : 100

  return (
    <div className="actionbar-host">
      <AnimatePresence mode="wait">
        {visible && legal && (
          <motion.div
            key="act"
            className="actionbar panel"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16, transition: { duration: 0.15 } }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          >
            {legal.canRaise && legal.maxTo > legal.minTo && (
              <div className="actionbar__sizing">
                <div className="actionbar__presets">
                  {presets.map((p) => (
                    <button key={p.label} className={`chip-btn ${amount === p.to ? 'is-on' : ''}`} onClick={() => sizeTo(p.to)}>
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="actionbar__slider">
                  <input
                    type="range"
                    className="range"
                    min={legal.minTo}
                    max={legal.maxTo}
                    step={step}
                    value={amount}
                    style={{ '--fill': `${fill}%` } as React.CSSProperties}
                    onChange={(e) => sizeTo(Number(e.target.value))}
                    onWheel={(e) => {
                      const d = step * (e.deltaY < 0 ? 1 : -1)
                      sizeTo((a) => Math.max(legal.minTo, Math.min(legal.maxTo, a + d)))
                    }}
                    aria-label="Размер ставки"
                  />
                  <label className="actionbar__entry">
                    <input
                      ref={amountRef}
                      className="input actionbar__amount num"
                      type="text"
                      inputMode="decimal"
                      value={draft ?? betInput(amount, unit)}
                      onChange={(e) => {
                        const text = e.target.value
                        const parsed = parseBetInput(text, unit)
                        if (parsed === undefined) return
                        setDraft(text)
                        setAmount(parsed ?? legal.minTo)
                      }}
                      onFocus={(e) => e.currentTarget.select()}
                      onBlur={() => sizeTo((a) => Math.max(legal.minTo, Math.min(legal.maxTo, Math.round(a))))}
                      aria-label={`Сумма ${inBlinds ? 'в BB' : 'в фишках'}`}
                    />
                    <span>{inBlinds ? 'BB' : 'фиш.'}</span>
                  </label>
                </div>
              </div>
            )}
            <div className="actionbar__buttons">
              <button className="btn btn--lg act-btn act-btn--fold" onClick={() => act({ type: 'fold' })}>
                Фолд <span className="kbd">F</span>
              </button>
              {legal.canCheck ? (
                <button className="btn btn--lg act-btn" onClick={() => act({ type: 'check' })}>
                  Чек <span className="kbd">C</span>
                </button>
              ) : (
                <button className="btn btn--lg act-btn" onClick={() => act({ type: 'call' })}>
                  {legal.callAmount < legal.toCall ? 'Олл-ин' : 'Колл'} <span className="num">{money(legal.callAmount)}</span>
                </button>
              )}
              {legal.canRaise && (
                <button className="btn btn--lg btn--primary act-btn" onClick={() => act(raiseAction())}>
                  {amount >= legal.maxTo ? 'Олл-ин' : legal.isBet ? 'Бет' : 'Рейз до'} <span className="num">{money(amount)}</span>
                </button>
              )}
            </div>
          </motion.div>
        )}
        {!visible && canPre && (
          <motion.div
            key="pre"
            className="prebar"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8, transition: { duration: 0.12 } }}
          >
            <PreToggle on={pre === 'checkFold'} onClick={() => setPre(pre === 'checkFold' ? 'none' : 'checkFold')}>
              {mustCall ? 'Фолд' : 'Чек или фолд'} · F
            </PreToggle>
            <PreToggle on={typeof pre === 'number'} onClick={() => setPre(typeof pre === 'number' ? 'none' : price)}>
              {price ? `Колл ${money(Math.min(price, me?.stack ?? 0))}` : 'Чек'} · C
            </PreToggle>
            <PreToggle on={pre === 'callAny'} onClick={() => setPre(pre === 'callAny' ? 'none' : 'callAny')}>
              Колл любой
            </PreToggle>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function PreToggle({ on, onClick, children }: { on: boolean; onClick(): void; children: React.ReactNode }) {
  return (
    <button className={`pre-btn ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={onClick}>
      <span className="pre-btn__box" />
      {children}
    </button>
  )
}
