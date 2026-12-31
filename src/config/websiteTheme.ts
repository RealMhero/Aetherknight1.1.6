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
    canvas: '#06111f',
    surface: '#0d1d31',
    crimsonPrimary: '#1d4f7a',
    crimsonGlow: 'rgba(125, 211, 252, 0.42)',
    goldHighlight: '#f2d38a',
    goldBorder: 'rgba(212, 175, 95, 0.45)',
  },
  fallbackBackdropGradient:
    'radial-gradient(ellipse at 26% 32%, rgba(212, 175, 95, 0.24) 0%, transparent 52%), radial-gradient(ellipse at 74% 30%, rgba(56, 189, 248, 0.28) 0%, transparent 54%), linear-gradient(180deg, #0b1c30 0%, #081526 56%, #06101d 100%)',
} as const;
