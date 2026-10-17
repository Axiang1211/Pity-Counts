import { describe, expect, it } from 'vitest';
import { extractGachaUrl, GachaUrlError, parseGachaUrl } from '../src/core/authkey';

const HK4E_PAGE =
  'https://gs.hoyoverse.com/genshin/event/e20190909gacha-v3/index.html?win_mode=fullscreen&authkey_ver=1&sign_type=2&auth_appid=webview_gacha&init_type=301&gacha_id=abc&lang=en&device_type=pc&game_version=OSRELWin4.0&plat_type=pc&region=os_usa&authkey=AbC%2Bdef%3D%3D&game_biz=hk4e_global#/log';
const HKRPG_API =
  'https://public-operation-hkrpg.mihoyo.com/common/gacha_record/api/getGachaLog?authkey_ver=1&sign_type=2&region=prod_gf_cn&default_gacha_type=11&lang=zh-cn&game_biz=hkrpg_cn&page=1&size=5&gacha_type=11&end_id=0&authkey=TF8It6Dz%2BEPim';
const NAP =
  'https://public-operation-nap-sg.hoyoverse.com/common/gacha_record/api/getGachaLog?authkey_ver=1&sign_type=2&auth_appid=webview_gacha&init_log_gacha_base_type=2&real_gacha_type=2&region=prod_gf_jp&authkey=xyz&game_biz=nap_global&lang=ja-jp';

describe('parseGachaUrl', () => {
  it('handles the Genshin web page link (global)', () => {
    const p = parseGachaUrl(HK4E_PAGE);
    expect(p.game).toBe('hk4e');
    expect(p.server).toBe('global');
    expect(p.params.authkey).toBe('AbC+def==');
    expect(p.params.region).toBe('os_usa');
    // Pagination / type params are rebuilt per request, not carried over.
    expect(p.params.init_type).toBeUndefined();
  });

  it('handles a captured Star Rail API request (CN)', () => {
    const p = parseGachaUrl(`some log text ${HKRPG_API} trailing`);
    expect(p.game).toBe('hkrpg');
    expect(p.server).toBe('cn');
    expect(p.params.gacha_type).toBeUndefined();
  });

  it('handles Zenless Zone Zero', () => {
    const p = parseGachaUrl(NAP);
    expect(p.game).toBe('nap');
    expect(p.server).toBe('global');
  });

  it('takes the newest link from a cache dump', () => {
    expect(extractGachaUrl(`${HKRPG_API}\u0000junk\u0000${NAP}\u0000`)).toBe(NAP);
  });

  it('extracts JSON-escaped URLs from .har dumps and URL-encoded redirect parameters', () => {
    const harJson = JSON.stringify({
      log: {
        entries: [
          {
            request: {
              url: NAP.replace(/\//g, '\\/').replace(/&/g, '\\u0026'),
            },
          },
        ],
      },
    });
    expect(extractGachaUrl(harJson)).toBe(NAP);

    const encodedRedirect = `https://pity-counts.pages.dev/import#url=${encodeURIComponent(HK4E_PAGE)}`;
    expect(extractGachaUrl(encodedRedirect)).toBe(HK4E_PAGE);
  });

  it('reports useful errors', () => {
    expect(() => parseGachaUrl('hello')).toThrow(GachaUrlError);
    try {
      parseGachaUrl('https://example.com/?foo=1 authkey');
    } catch (e) {
      expect((e as GachaUrlError).code).toBe('no-authkey');
    }
  });
});

