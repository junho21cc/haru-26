// 운동 환경 프로필 동작 (meta.envProfiles, meta.envActive). 규칙은 domain/equipment.js
import { S } from '../state.js'
import { ctx } from './context.js'
import { profilesOf, newProfile, copyProfile, PLACES, MAX_NOTE, MAX_PLACE_NAME } from '../domain/equipment.js'
import { josa } from '../domain/text.js'

function saveProfiles(list, activeId) {
  ctx.setMeta('envProfiles', list)
  ctx.setMeta('envActive', activeId || '')
}

/** 환경 값 바꾸기. id를 주지 않으면 지금 쓰는 환경입니다(오늘만 고른 환경을 고칠 때 id를 줌). */
export function setProfile(k, v, id) {
  const { profiles, active: current } = profilesOf(S.meta)
  const active = profiles.find(p => p.id === id) || current
  if (!active) return
  const list = profiles.map(p => (p.id === active.id ? { ...p, available: [...p.available], wanted: [...p.wanted], excluded: [...(p.excluded || [])], weights: { ...(p.weights || {}) } } : p))
  const p = list.find(x => x.id === active.id)
  const toggle = (arr, id, on) => (on ? [...new Set([...arr, id])] : arr.filter(x => x !== id))
  if (k.startsWith('av_')) p.available = toggle(p.available, k.slice(3), v)
  else if (k.startsWith('wa_')) p.wanted = toggle(p.wanted, k.slice(3), v)
  else if (k.startsWith('ex_')) p.excluded = toggle(p.excluded, k.slice(3), v)
  else if (/^w(min|max)_/.test(k)) {
    const id = k.slice(5), side = k.slice(1, 4), w = { ...(p.weights[id] || {}), [side]: String(v).trim() }
    if (!w.min && !w.max) delete p.weights[id]
    else p.weights[id] = w
  }
  else if (k === 'note') p.note = String(v).slice(0, MAX_NOTE)
  else if (k === 'placeName') p.placeName = String(v).slice(0, MAX_PLACE_NAME)
  else if (['name', 'place', 'mode', 'minutes'].includes(k)) p[k] = k === 'name' ? String(v).slice(0, 20) : String(v)
  saveProfiles(list, current.id)
  S.reco = null
}

export function addProfile(place) {
  const { profiles } = profilesOf(S.meta)
  let name = PLACES[place] || '내 환경', n = 2
  while (profiles.some(p => p.name === name)) name = `${PLACES[place] || '내 환경'} ${n++}`
  const p = newProfile({ name, place })
  saveProfiles([...profiles, p], p.id)
  S.reco = null
  S.planMode = 'env'
  ctx.render()
  ctx.toast(`${name} 환경을 만들었어요. 쓸 수 있는 기구를 확인해 주세요.`)
}

/** 지금 환경을 복사해 새 환경으로 만들고 그 환경으로 바꿉니다. */
export function duplicateProfile() {
  const { profiles, active } = profilesOf(S.meta)
  if (!active) return
  const p = copyProfile(active, profiles)
  saveProfiles([...profiles, p], p.id)
  S.reco = null
  ctx.render()
  ctx.toast(`${josa(p.name, '을')} 만들었어요. 이름과 기구를 고쳐 주세요.`)
}

export function useProfile(id) {
  const { profiles } = profilesOf(S.meta)
  if (!profiles.some(p => p.id === id)) return
  saveProfiles(profiles, id)
  S.reco = null
  ctx.render()
}

export function deleteProfile() {
  const { profiles, active } = profilesOf(S.meta)
  if (!active || !confirm(`'${active.name}' 환경을 지울까요? 이미 확정한 계획과 운동 기록은 그대로예요.`)) return
  const list = profiles.filter(p => p.id !== active.id)
  saveProfiles(list, list[0]?.id)
  S.reco = null
  ctx.render()
  ctx.toast('환경을 지웠어요.')
}
