import { AnimatePresence } from 'motion/react'
import { useEffect, useState } from 'react'
import { Modal } from '../components/Modal'
import { isMac } from '../lib/native'
import { endGame, isHost, leaveGame } from '../net/connection'
import { useApp } from '../store/app'
import { ActionBar } from '../table/ActionBar'
import { Table } from '../table/Table'
import { BjTable } from '../table/BjTable'
import { BjBar } from '../table/BjBar'
import { LobbyPanel } from './LobbyPanel'
import { ProfileEditor } from './ProfileEditor'
import { Reactions } from './Reactions'
import { CenterNotice, Results, SideActions } from './Overlays'
import { SettingsModal } from './SettingsModal'
import { SidePanel } from './SidePanel'
import { TopBar } from './TopBar'
import './game.css'

export function Game() {
  const view = useApp((s) => s.view)
  const [side, setSide] = useState(false)
  const [settings, setSettings] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [profile, setProfile] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyT' && (e.target as HTMLElement).tagName !== 'INPUT') setSide((s) => !s)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!view) {
    return (
      <div className={`game ${isMac ? 'is-mac' : ''}`}>
        <div className="game__loading">
          <span className="pulse" /> Садимся за стол
        </div>
      </div>
    )
  }

  const docked = side && view.phase === 'playing' && view.config.game !== 'blackjack'
  const host = isHost()
  // Хост в идущей партии подводит итог у всех, а не закрывает стол.
  const ending = view.phase === 'playing'
  return (
    <div className={`game ${docked ? 'with-history' : ''} ${isMac ? 'is-mac' : ''}`}>
      {view.config.game === 'blackjack' ? <BjTable /> : <Table />}
      <TopBar onSettings={() => setSettings(true)} onSide={() => setSide((s) => !s)} onLeave={() => setConfirmLeave(true)} onProfile={() => setProfile(true)} />
      <div className="game__center">
        <AnimatePresence mode="wait">
          {view.phase === 'lobby' && <LobbyPanel key="lobby" view={view} />}
          {view.phase === 'finished' && <Results key="results" view={view} />}
        </AnimatePresence>
        {view.phase === 'playing' && <CenterNotice view={view} />}
      </div>
      {view.phase === 'playing' && (view.config.game === 'blackjack' ? <BjBar /> : <ActionBar />)}
      <SideActions view={view} />
      {view.phase !== 'lobby' && <Reactions />}
      <SidePanel open={side} onClose={() => setSide(false)} />
      <SettingsModal open={settings} onClose={() => setSettings(false)} />
      <Modal open={profile} title="Профиль" onClose={() => setProfile(false)} width={480}>
        <ProfileEditor />
        <div className="confirm__actions">
          <button className="btn btn--primary" onClick={() => setProfile(false)}>
            Готово
          </button>
        </div>
      </Modal>
      <Modal open={confirmLeave} title={host ? (ending ? 'Закончить игру?' : 'Закрыть стол?') : 'Выйти из игры?'} onClose={() => setConfirmLeave(false)} width={420}>
        <p className="confirm__text">
          {host && ending
            ? 'Начатая раздача доиграется, потом все увидят итоги и изменения рейтинга.'
            : host
              ? 'Стол закроется у всех.'
            : view.phase === 'playing' && view.config.format === 'tournament'
              ? 'В турнире вернуться за стол уже не получится.'
              : 'Твоё место освободится.'}
        </p>
        <div className="confirm__actions">
          <button className="btn" onClick={() => setConfirmLeave(false)}>
            Остаться
          </button>
          <button
            className="btn btn--primary"
            onClick={() => {
              setConfirmLeave(false)
              if (host && ending) endGame()
              else leaveGame()
            }}
          >
            {host ? (ending ? 'Закончить' : 'Закрыть') : 'Выйти'}
          </button>
        </div>
      </Modal>
    </div>
  )
}
