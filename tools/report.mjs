/** 把官方資料的問題整理成 CSV，方便回報給提供資料的機關。只在加上 --report 資料夾 時產生，不進專案。 */
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ISSUE, kmOutside } from './coords.mjs'

/**
 * @typedef {{ serial: string, county: string, town: string, village: string, name: string, address: string, raw: string,
 *   issue: number | null, km: number | null, point: [number, number] | null, other: { county: string, town: string } | null }} Problem
 */

const TEXT = {
  [ISSUE.missing]: '沒有提供座標',
  [ISSUE.malformed]: '座標不完整或超出台灣',
  [ISSUE.town]: '座標不在所屬鄉鎮市區內（超出界線 1 公里以上）',
  [ISSUE.village]: '座標離所屬村里界線 3 公里以上（也可能是村里登記或界線不同）',
}
const cell = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`

/** 座標落在哪個鄉鎮市區 @param {[number, number]} point @param {import('./coords.mjs').Villages} villages */
export function locate(point, villages) {
  let [best, name] = [Infinity, '']
  for (const [c, towns] of Object.entries(villages)) {
    for (const [t, x] of Object.entries(towns)) {
      const km = Math.min(...Object.values(x).map((rings) => kmOutside(point, rings)))
      if (km < best) [best, name] = [km, c + t]
    }
  }
  // 界線簡化後相鄰的兩塊之間可能有小縫
  return best <= 0.3 ? name : '不在任何鄉鎮市區界線內'
}

/** @param {string} folder @param {string} label @param {number | null} dataset 每列自己帶編號時填 null @param {(Problem & { dataset?: number })[]} problems @param {import('./coords.mjs').Villages} villages @param {string} today */
export async function writeReport(folder, label, dataset, problems, villages, today) {
  const rows = problems.map((p) => [
    dataset ?? p.dataset, p.serial, p.county + p.town, p.village, p.name, p.address, p.raw,
    [p.issue !== null && TEXT[p.issue], p.other && `清單所列地區和地址不同（地址寫的是${p.other.county}${p.other.town}）`].filter(Boolean).join('；'),
    p.point ? locate(p.point, villages) : '', p.km === null ? '' : p.km.toFixed(1),
  ])
  const header = ['資料集編號', '官方序號或編號', '縣市鄉鎮', '村里', '名稱', '地址', '官方座標', '問題類別', '座標實際所在的縣市鄉鎮', '超出公里數']
  await mkdir(folder, { recursive: true })
  const path = join(folder, `${label}_官方資料問題清單_${today}.csv`)
  // wx：檔案已存在就失敗，不覆蓋
  await writeFile(path, '\uFEFF' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n', { encoding: 'utf8', flag: 'wx' })
  return path
}
