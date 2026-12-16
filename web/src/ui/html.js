// HTML 조각을 만드는 도우미. 값은 모두 esc()로 바꿔 넣습니다.
import { S, dates } from '../state.js'

const paths=['M3 10l9-7 9 7v10h-6v-6H9v6H3Z','M3 9v6m3-9v12m12-12v12m3-9v6M6 12h12','M3 11h18a9 9 0 0 1-18 0M8 21h8M8 7V4m4 3V2m4 5V4','M3 6h17v14H3zM3 6l13-3v3m5 5h-6v4h6z','M4 20V10m8 10V4m8 16V8','M5 12h14m-6-6 6 6-6 6','M15 5l-7 7 7 7','M9 5l7 7-7 7','M4 5h16v16H4zM8 3v5m8-5v5M4 11h16','M3 14h4l3-9 4 14 3-9 2 4h3','M3 17l6-7 4 4 8-10m-7 0h7v7','M4 5h16v14H4zM8 9h8m-8 5h5']
export function icon(i) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + paths[i] + '"/></svg>' }
export const art = `<svg viewBox="0 0 360 225" preserveAspectRatio="xMaxYMax slice" aria-hidden="true"><defs><linearGradient id="fog"><stop stop-color="#123f35" offset=".32"/><stop stop-color="#123f35" stop-opacity="0" offset=".78"/></linearGradient></defs><circle cx="300" cy="86" r="45" fill="#ffcd76"/><path fill="#689b79" d="M100 140Q187 136 231 90T360 109V225H100Z"/><path fill="#a6cb77" d="M110 156Q249 146 301 119T380 107V225H100Z"/><path fill="#3f8862" d="M116 155Q215 125 303 158T380 185V230H100Z"/><path d="M360 125Q248 136 296 160T206 232H303Q361 200 317 178T360 125" fill="#f6ecbd"/><path d="M181 225Q243 165 283 194T365 190V225" fill="#26674e"/><path d="M297 31q5-4 10 0 5-6 11-5m-93 29q5-3 10 1 3-5 9-6" stroke="#cce3c7" fill="none" stroke-width="2"/><path fill="url(#fog)" d="M0 0h360v225H0z"/><g transform="translate(271 104) rotate(9)" stroke="#102e2b" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M-3 32l-10 19-17-4M-4 32l17 7-2 20"/><path d="M-11 55l-5-5M11 59l7 1" stroke="#eaffaa" stroke-width="5"/><circle cx="8" cy="-1" r="7" fill="#ffc392" stroke="none"/><path d="M2-4q0-8 13-4l4 2" stroke-width="5"/><path d="M-4 31L3 13" stroke="#f89b50" stroke-width="16"/><path d="M-1 12l-14 5-6 10M4 13l11 11 11-10" stroke="#ffd09a" stroke-width="5"/></g></svg>`

export const esc = s => String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
export const won = x => x.toLocaleString('ko-KR') + '원'
export const range = (a, b) => Array.from({ length: b - a }, (_, k) => k + a)
export const bar = (a, b) => '<progress value="' + a + '" max="' + b + '"></progress>'
export const short = j => Number(dates[j].slice(5, 7)) + '월 ' + Number(dates[j].slice(-2)) + '일'

const source = owner => owner === 'meta' ? S.meta : S.d

/** 숫자·글자 입력칸. owner가 'meta'면 날짜와 무관한 값 */
export function field(k, title, type = 'number', owner = 'day') {
  return `<label class="field">${title}<input data-k="${esc(k)}" data-owner="${owner}" type="${type}" ${type === 'number' ? 'min="0" step="any" inputmode="decimal"' : ''} value="${esc(source(owner)[k])}" placeholder="미기록"></label>`
}

export function check(k, t, owner = 'day') {
  return `<label><input type=checkbox data-k="${esc(k)}" data-owner="${owner}" ${source(owner)[k] ? 'checked' : ''}>${t}</label>`
}

const sheetId = globalThis.HARU_SHEET_ID
const sheet = sheetId && /^[A-Za-z0-9_-]+$/.test(sheetId) ? 'https://docs.google.com/spreadsheets/d/' + sheetId + '/edit#gid=' : ''
export function link(id, cell, t) {
  if (!sheet) return '<small>시트 연결 전 · ' + cell + '</small>'
  return `<a target="_blank" rel="noopener" href="${sheet + id}&range=${cell}">${t} ↗</a>`
}
