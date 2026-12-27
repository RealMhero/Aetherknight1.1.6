import heroKnightArtwork from '../assets/images/aether_hero_knight_1797794230634.jpg';
import patchDemonCitadelImg from '../assets/images/patch_demon_citadel_1797794230681.jpg';
import patchSeraphAwakeningImg from '../assets/images/patch_seraph_awakening_1797794231416.jpg';
import patchShadowAssassinImg from '../assets/images/patch_shadow_assassin_1797794231717.jpg';
import {
  ASSASSIN_CLASS_LOGO_URL,
  ELF_CLASS_LOGO_URL,
  KNIGHT_CLASS_LOGO_URL,
  MAGE_CARD_URL,
  MAGE_CLASS_LOGO_URL,
  resolveAssetUrl,
} from './assetManifest';

/**
 * Central Theme Configuration for the AetherKnight MMORPG Website Portal.
 * Update URLs here to swap the main theme backdrop, character art, or logo globally.
 */
export const WEBSITE_THEME = {
  brandName: 'AetherKnight',
  brandSubtitle: 'Realm of Knights & Gods',
  themeBackdropUrl:
    'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgtJabMQ58oUxYegVADXbR5pg04Ijm90TCWxoWcIINzd6J8slxsRnJITR1UXlfoyYE1qPMDQxYG_G1c2kywyKqRA7d6GDupDEKYxJQDbVOfmxCu2pwyTmsnVCObRcPM7KY8K9SLezZDJuKgEw4vEttXFSPbppsLgUk51dH2B0OweyWcY16BR1rwdnJGNXMz/s2688/5493.jpg',
  heroCharacterUrl: heroKnightArtwork,
  heroFlankArtworks: {
    knight: heroKnightArtwork,
    assassin: patchShadowAssassinImg,
    mage: MAGE_CARD_URL,
    elf: patchSeraphAwakeningImg,
  },
  brandCrestUrl: resolveAssetUrl('/ui/home-logo.webp'),
  ornateFrameUrl:
    'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhiuKjTG_3YLfH0NrP78Izm46J0n8_SJQnyGCdbgyKrpJPjPHD2DJ02pqx5WXmxOnex6S6o7f1GyNRJMo7raT_b8KVToSvMEWARYCmvp0pRFbZC9PdBrlDAyItvs4P2dmnFlOVL74N9Hftcjg3guZZzwPKvTQmdIUiuB1HZ7Tlzjp6vn7i6U_DR75pvNG8g/s2688/4458.png',
  patchThumbnails: {
    demonCitadel: patchDemonCitadelImg,
    seraphAwakening: patchSeraphAwakeningImg,
    shadowAssassin: patchShadowAssassinImg,
  },
  classIcons: {
    knight: KNIGHT_CLASS_LOGO_URL,
    elf: ELF_CLASS_LOGO_URL,
    mage: MAGE_CLASS_LOGO_URL,
    assassin: ASSASSIN_CLASS_LOGO_URL,
  },
  colors: {
    canvas: '#08060a',
    surface: '#110d13',
    crimsonPrimary: '#991b1b',
    crimsonGlow: 'rgba(220, 38, 38, 0.55)',
    goldHighlight: '#eab308',
    goldBorder: 'rgba(217, 169, 86, 0.28)',
  },
  fallbackBackdropGradient:
    'radial-gradient(ellipse at 55% 22%, rgba(153, 27, 27, 0.34) 0%, transparent 56%), radial-gradient(circle at 20% 30%, rgba(217, 119, 6, 0.2) 0%, transparent 48%), linear-gradient(180deg, #130b0f 0%, #09070c 58%, #060508 100%)',
} as const;
