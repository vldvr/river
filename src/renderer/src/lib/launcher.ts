type Player = { id: string; name: string; avatar: string | null }
type Envelope = { raw: string | null; riverCode?: string | null }
export let launcherPlayer: Player | null = null
export let linkedCode: string | null = null
export let slot = ''

function choose(name: string, account: string): Promise<boolean> {
  const root = document.getElementById('root')!
  const section = document.createElement('section')
  const text = document.createElement('p')
  text.textContent = `На компьютере есть профиль «${name}». Использовать его прогресс для «${account}»?`
  section.append(text)
  root.replaceChildren(section)
  return new Promise(resolve => {
    for (const [label, use] of [['Это мой профиль', true], ['Начать отдельно', false]] as const) {
      const button = document.createElement('button')
      button.textContent = label
      button.onclick = () => { section.remove(); resolve(use) }
      section.append(button)
    }
  })
}

export async function loadLauncherPlayer() {
  const ipc = (window as Window & { __TAURI_INTERNALS__?: { invoke<T>(cmd: string): Promise<T> } }).__TAURI_INTERNALS__
  const data = ipc ? await ipc.invoke<Envelope>('launcher_profile') : await window.river?.launcherProfile?.()
  if (!data?.raw) {
    // Once claimed, legacy saves belong to the selected account.
    if (localStorage.getItem('river.sevensave.owner')) slot = 'river.guest.'
    return
  }
  let p: Player
  try { p = JSON.parse(data.raw) } catch { slot = 'river.guest.'; return }
  if (!p || !/^[a-f0-9]{64}$/.test(p.id) || typeof p.name !== 'string') { slot = 'river.guest.'; return }
  launcherPlayer = p
  linkedCode = data.riverCode && /^[0-9A-HJKMNP-TV-Z]{20}$/.test(data.riverCode) ? data.riverCode : null
  const ownerKey = 'river.sevensave.owner'
  const separate = 'river.ss-' + p.id + '.'
  const legacyRaw = localStorage.getItem('river.profile')
  let legacy: { name?: string; secret?: string } | null = null
  try { if (legacyRaw) legacy = JSON.parse(legacyRaw) } catch { /* Сохраняем исходную запись на диске. */ }
  const compatible = !linkedCode || legacy?.secret === linkedCode
  const owner = localStorage.getItem(ownerKey)
  if (owner === p.id && compatible) return
  if (!owner && legacy && compatible && !localStorage.getItem(separate + 'profile') &&
      await choose(legacy.name || 'Игрок', p.name)) {
    localStorage.setItem(ownerKey, p.id)
    return
  }
  slot = separate
  if (linkedCode) {
    const saved = localStorage.getItem(separate + 'profile')
    let same = !saved
    try { if (saved) same = JSON.parse(saved)?.secret === linkedCode } catch { /* preserve unreadable slot */ }
    if (!same) {
      // Игрок привязал другой рейтинг после начала отдельной локальной партии.
      // Первый профиль и его код остаются доступны в исходном слоте.
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(linkedCode))
      const suffix = [...new Uint8Array(hash)].map(n => n.toString(16).padStart(2, '0')).join('')
      slot = separate + suffix + '.'
    }
  }
}
