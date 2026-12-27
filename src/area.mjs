/**
 * 官方清單的縣市欄與地址是否指同一個地方。網站和更新腳本共用，兩邊的判斷才會一致。
 * 只看地址開頭明白寫出的縣市或鄉鎮市區；沒寫、改制前的舊名或看不出來時都當成沒有衝突。
 */

/** 官方刻意不公開位置（例如「營區位置恕不敘明」） @param {string} address */
export const isWithheld = (address) => address.includes('恕不')

/**
 * 地址寫的地區和清單所列不同時，回傳地址寫的地區；相同或看不出來是 null。
 * @param {Record<string, string[]>} towns 縣市 → 鄉鎮市區
 * @param {{ county: string, town: string, address: string }} s
 * @returns {{ county: string, town: string } | null}
 */
export function otherArea(towns, s) {
  // 開頭可能有郵遞區號
  const text = s.address.replaceAll('台', '臺').replace(/^\d{3,6}\s*(?=\D)/, '')
  const county = Object.keys(towns).find((c) => text.startsWith(c)) ?? s.county
  const rest = text.startsWith(county) ? text.slice(county.length) : text
  // 「中山區」是地名，「中山區一路」這種路名不是
  const town = (Object.hasOwn(towns, county) ? towns[county] : []).find((x) => rest.startsWith(x) && !/^[一二三四五六七八九十]*[路街巷段]/.test(rest.slice(x.length))) ?? ''
  if (county !== s.county) return { county, town }
  return town && s.town && town !== s.town ? { county, town } : null
}
