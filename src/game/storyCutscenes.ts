import {
  DEMON_CAVE_MAP_ID,
  DEMON_DUNGEON_MAP_ID,
  GHOST_WASTELAND_MAP_ID,
  HEAVEN_FOREST_MAP_ID,
  ICE_VALLEY_MAP_ID,
  PHARAOH_TEMPLE_MAP_ID,
  VILLAGE_MAP_ID,
} from './mapData';

export type StoryCutsceneTriggerType = 'quest_open' | 'quest_complete' | 'boss_defeat' | 'act_change';

export interface StoryCutsceneScene {
  id: string;
  sceneNumber: number;
  actNumber: number;
  title: string;
  questTitle: string;
  levelRangeLabel: string;
  minLevel: number;
  maxLevel: number;
  mapId: string;
  mapLabel: string;
  imageUrl: string;
  speaker: string;
  dialogue: string;
  narration: string;
  unlockNote?: string;
  triggerType: StoryCutsceneTriggerType;
  unlockedByQuestId: string;
  accentHex: string;
  fallbackGradient: string;
}

export const STORY_CUTSCENES: ReadonlyArray<StoryCutsceneScene> = [
  {
    id: 'scene_01_stamina_opening',
    sceneNumber: 1,
    actNumber: 1,
    title: 'ปฐมบทแห่งสเตมิน่า',
    questTitle: 'ปฐมบทแห่งสเตมิน่า — ตราสัญลักษณ์สุดท้าย',
    levelRangeLabel: 'Lv.1–5',
    minLevel: 1,
    maxLevel: 5,
    mapId: VILLAGE_MAP_ID,
    mapLabel: 'หมู่บ้านสเตมิน่า',
    imageUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEh5lMOwi8b7w4RUagR5m-fHtYBPrEQn4Alo4w8ROHGnAzg6e6XgP1GbgPBjQ1Pegb9_JymSZKRN9unPsXNvia7PDE1qyPePRZSK6iiZpoPW8LVjNMkrlS6i7q1RSs-iuTEzesXjX5YAgw-H1IGl7M2RTp7jmBWed54AMdEgVktLGA5hvBF_U0_0K8jAUJ2W/s2688/6224.jpg',
    speaker: 'หัวหน้าหมู่บ้าน',
    dialogue:
      'เจ้าคือสายเลือดอัศวินเทพคนสุดท้ายที่รอดชีวิต... จงรับตราสัญลักษณ์นี้ และเตรียมตัวก้าวข้ามรั้วหมู่บ้านเพื่อกอบกู้เอเทอร์!',
    narration:
      'เสียงพึมพำของไฟศักดิ์สิทธิ์ เถ้าถ่านปลิวว่อนขึ้นสู่ท้องฟ้ายามเช้า เผยให้เห็นเงาปราสาทลอยฟ้าที่หลับใหลอยู่หลังม่านเมฆ',
    triggerType: 'quest_open',
    unlockedByQuestId: 'q01_relay_chief_to_guard',
    accentHex: '#f59e0b',
    fallbackGradient: 'from-amber-950/95 via-stone-950 to-slate-950',
  },
  {
    id: 'scene_02_heaven_forest_gate',
    sceneNumber: 2,
    actNumber: 1,
    title: 'ก้าวแรกนอกรั้วไม้',
    questTitle: 'ก้าวแรกนอกรั้วไม้ (ปลดล็อกสกิล Lv.6 Aether Slash)',
    levelRangeLabel: 'Lv.6–11',
    minLevel: 6,
    maxLevel: 11,
    mapId: HEAVEN_FOREST_MAP_ID,
    mapLabel: 'ป่าใต้ภูเขาสวรรค์',
    imageUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhdT5El2WqfEOrOc73EmmKAq4SrxC9DdqPXa2iYmwDHDYVtohDBhfxtSQpYPrWVaVD97ski5aRMWtni2_v908egbqjntlCAjLMCUPO_NVuriH9JB7VyYNTyv_u1gUnIE6oqPIUoiUOIMybcM5UGLal5ME2tpkogKxpRJAp8RNa38FfUBrCySrw694jUNCm4/s2688/6225.jpg',
    speaker: 'ทหารยาม',
    dialogue:
      'กองทัพหมาป่าเงาจันทร์เริ่มคืบคลานเข้ามาระหว่างทาง... จงระวัง คลื่นมานาจากดาบของเจ้าคือความหวังแรก!',
    narration:
      'เมื่อประตูไม้เปิดออกสู่ความมืด คลื่นแสง Aether Slash ครั้งแรกจุดประกายขึ้นท่ามกลางสายหมอก',
    unlockNote: 'ปลดล็อกสกิล Lv.6 Aether Slash',
    triggerType: 'act_change',
    unlockedByQuestId: 'q06_hf_deer_patrol',
    accentHex: '#38bdf8',
    fallbackGradient: 'from-sky-950/95 via-slate-950 to-emerald-950/90',
  },
  {
    id: 'scene_03_panther_boss',
    sceneNumber: 3,
    actNumber: 2,
    title: 'เสือดำปีศาจแห่งพงไพร',
    questTitle: 'ปราบเสือดำปีศาจแห่งพงไพร [บอส Lv.18] (ปลดล็อก Vanguard Aura)',
    levelRangeLabel: 'Lv.12–18',
    minLevel: 12,
    maxLevel: 18,
    mapId: HEAVEN_FOREST_MAP_ID,
    mapLabel: 'ป่าใต้ภูเขาสวรรค์',
    imageUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjzneHoZI90tdaJiU6Xiu0pJ-4KQq41sQVRQS5xeHurYZE-vAk1hftttTPndROIpN9M3cGoPxWhGVkpXvRp5i8tBDsaMlC61iev0danuxPh4j4F_Pu9fIdPnNVZlrI8PIy2AN0qbc-PXjOD7jc8JJKfMGVFNbZZJuUUdZR6lK3EjT1PqufY917VrgeRZ9VG/s2688/6226.jpg',
    speaker: 'มาสเตอร์สกิล',
    dialogue:
      'จงใช้ความกล้าแห่งอัศวิน! ทลายความมืดในตัวมัน แล้วพลังออร่าแห่งผู้พิทักษ์จะตื่นขึ้น!',
    narration:
      'เสียงคำรามกึกก้องลั่นป่าลึก ความมืดครอบงำเงาเสือดำอสูร ทว่าดาบศักดิ์สิทธิ์ได้เปล่งรัศมี Vanguard Aura เข้าปะทะ',
    unlockNote: 'ปลดล็อก Vanguard Aura',
    triggerType: 'boss_defeat',
    unlockedByQuestId: 'q11_hf_panther_boss',
    accentHex: '#a855f7',
    fallbackGradient: 'from-purple-950/95 via-slate-950 to-indigo-950',
  },
  {
    id: 'scene_04_abyss_worm',
    sceneNumber: 4,
    actNumber: 2,
    title: 'มฤตยูใต้พิภพ',
    questTitle: 'มฤตยูใต้พิภพ — หนอนยักษ์ปีศาจแห่งหุบเหว [บอส Lv.31] (ปลดล็อก Aether Awakening)',
    levelRangeLabel: 'Lv.20–31',
    minLevel: 20,
    maxLevel: 31,
    mapId: DEMON_CAVE_MAP_ID,
    mapLabel: 'ถ้ำปีศาจ',
    imageUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgYX1TkeYR5CTlCgOpXLlbZAmoHqe_Mg2qp0bqhA5CSaKO3SXT2UCVA5BNRWIiruoaDYEkpNmJX-btb217QQEx8WI0Cf0MtHPim5TovLCOyfU7r_QJ6QbDbFUGxYnZhk2y4MPB5v7v7zjfanaS3bFpVdxOkGChgAVDh-rmzVG4WW0jJpfZfmobU6vEP1EqY/s2688/6227.jpg',
    speaker: 'เสียงคำรามจากส่วนลึก',
    dialogue:
      'หนอนยักษ์ปีศาจแห่งหุบเหวตื่นขึ้นแล้ว... จงปลุกพลัง Aether Awakening เพื่อทลายรังอสูร!',
    narration:
      'เมื่อพื้นดินใต้ถ้ำคริสตัลถล่มลงมา อสูรยักษ์พุ่งขึ้นจากเหว ทว่าอัศวินผู้กอบกู้พร้อมโล่และดาบศักดิ์สิทธิ์ได้ก้าวเข้าเผชิญหน้า',
    unlockNote: 'ปลดล็อก Aether Awakening',
    triggerType: 'act_change',
    unlockedByQuestId: 'q17_dc_worm_boss',
    accentHex: '#f43f5e',
    fallbackGradient: 'from-rose-950/95 via-stone-950 to-purple-950',
  },
  {
    id: 'scene_05_ghost_cemetery',
    sceneNumber: 5,
    actNumber: 3,
    title: 'สุสานนักรบผู้ล่วงลับ',
    questTitle: 'สุสานนักรบผู้ล่วงลับ — นักรบโครงกระดูกต้องสาป (ปลดล็อกสกิลสายอาชีพถึง Lv.35)',
    levelRangeLabel: 'Lv.32–45',
    minLevel: 32,
    maxLevel: 45,
    mapId: GHOST_WASTELAND_MAP_ID,
    mapLabel: 'ป่าร้างวิญญาณ',
    imageUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjPE3nDwnKKrE5yvyHFWJoheShmemi96X45LSsPjjlm6Z3Ltke80SZDee3rAvn0IENx6qKGCeoxXArvw8UwVG2L881mS1se-0xB4OpnwqyTV7cLSxnkmuyvj-SVbv5s73VWgz0G4v9_s-kprk2pDhOALPZ-ej9XG8GGXfCZ4C1sJC3QLWVMbOs_N_fXLmzd/s2688/6228.jpg',
    speaker: 'ช่างตีเหล็ก',
    dialogue:
      'วิญญาณของพี่น้องอัศวินถูกพันธนาการไว้ที่นี่... จงปราบผู้ถูกคำสาปและรวบรวมชิ้นส่วนตราศักดิ์สิทธิ์เพื่อสืบทอดพลัง!',
    narration:
      'วิญญาณเร่ร่อนและอดีตอัศวินที่ไร้ร่างลุกขึ้นมาท่ามกลางสุสานโบราณ แสงมานาช่วยปลดปล่อยพันธนาการแห่งอเวจี',
    unlockNote: 'ปลดล็อกสกิลสายอาชีพถึง Lv.35',
    triggerType: 'act_change',
    unlockedByQuestId: 'q18_gw_skeleton_first',
    accentHex: '#2dd4bf',
    fallbackGradient: 'from-teal-950/95 via-slate-950 to-zinc-950',
  },
  {
    id: 'scene_06_red_giant_boss',
    sceneNumber: 6,
    actNumber: 3,
    title: 'ทลายหน้าด่านอเวจี',
    questTitle: 'ทลายหน้าด่านอเวจี — ปีศาจยักษ์แดงจ้าวอเวจี [บอส Lv.50]',
    levelRangeLabel: 'Lv.46–51',
    minLevel: 46,
    maxLevel: 51,
    mapId: GHOST_WASTELAND_MAP_ID,
    mapLabel: 'ป่าร้างวิญญาณ',
    imageUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEiWP2ZvfV9OHnFZRt5M36jixUNtNQW6reZ9MHddrABg6pBFsdFncbhrvorhnx0hNMwnph9_rskmKuBjhLDJ6oJQPrHYfFDSWTF2dSBG4w4QBJnxgndrmz0ZyqrwFWhOPpsM4dOMiLa2dUHheAvLxIinncTFIa0ZzaVwU0f34NFZvFUKWKoiLbY3B3O9uMAR/s2688/6230.jpg',
    speaker: 'หัวหน้าหมู่บ้าน',
    dialogue:
      'จ้าวอเวจีผู้เฝ้าประตูนรก... หากไม่ล้มมัน สุสารแห่งอดูบิสจะไม่เปิดออก จงทุ่มพลังทั้งหมดที่มี!',
    narration:
      'กระบองยักษ์สั่นสะเทือนปฐพี เผาไหม้ทุกอณูด้วยเพลิงอเวจี อัศวินทะยานเข้าต้านรับด้วยเกราะทองศักดิ์สิทธิ์',
    triggerType: 'boss_defeat',
    unlockedByQuestId: 'q26_gw_red_giant_boss',
    accentHex: '#ef4444',
    fallbackGradient: 'from-red-950/95 via-stone-950 to-amber-950/80',
  },
  {
    id: 'scene_07_pharaoh_guardian',
    sceneNumber: 7,
    actNumber: 4,
    title: 'บุกรุกวิหารโบราณ',
    questTitle: 'บุกรุกวิหารโบราณ — มหาเทพฟาโรผู้พิทักษ์ [บอส Lv.60]',
    levelRangeLabel: 'Lv.52–60',
    minLevel: 52,
    maxLevel: 60,
    mapId: PHARAOH_TEMPLE_MAP_ID,
    mapLabel: 'สุสารแห่งอดูบิส',
    imageUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhGITkoonJ25XhD_ly21ruC6y-G9SFCePhesRpoCgEklsvHwjPvdEnLyRRNfRcSe8sBI6LXcb7OsoTIJglNxEqW5-MYjCj4MmiBKx1U__M2TWzpqtYOqxv2dUB-hlLxxY2Hlq6FCyFe4DQ0cxUwu3RZyW1WzW-Xnk0gqYQ-V6A3dhYte9fwfYxylb3X-d1l/s2688/6229.jpg',
    speaker: 'ผู้พิทักษ์ฟาโร',
    dialogue:
      'เจ้าผู้เหิมเกริม... จงพิสูจน์ว่าตราแห่งเอเทอร์ของเจ้าคู่ควรแก่การสืบทอดพลังโบราณนี้หรือไม่!',
    narration:
      'พายุทรายโหมกระหน่ำในโถงศิลาศักดิ์สิทธิ์ ยอดนักรบโบราณปลดล็อกหอกทองเข้าประดาบกับอัศวินเทพ',
    triggerType: 'act_change',
    unlockedByQuestId: 'q31_pt_pharaoh_boss',
    accentHex: '#eab308',
    fallbackGradient: 'from-yellow-950/95 via-stone-950 to-amber-950',
  },
  {
    id: 'scene_08_demon_lord_throne',
    sceneNumber: 8,
    actNumber: 4,
    title: 'ศึกเพลิงพิพากษา',
    questTitle: 'ศึกเพลิงพิพากษา — จอมมารแห่งบัลลังก์เพลิง [บอส Lv.60/70]',
    levelRangeLabel: 'Lv.61–75',
    minLevel: 61,
    maxLevel: 75,
    mapId: DEMON_DUNGEON_MAP_ID,
    mapLabel: 'ดันเจี้ยนบัลลังก์จอมมาร Lv.30+',
    imageUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEh1NruudrtsScecfJIkx_r15YD8KzK3PAVX56KYsgCShwub456tkHucDqW1hM5Nh-jmb7iWXd8wRa0KVO3eikknRz65jc4Jh4F7ILQGtT6UanuPcDTOgMJpMa5ttHz0EhuOtrX8x6zebM_QrofBMVU-B9vpTSayceOk2VbuGS8R80jPxX9Ijb7oi9chrUnz/s2688/6231.jpg',
    speaker: 'จอมมารแห่งบัลลังก์เพลิง',
    dialogue: 'อัศวินกระจอก... อาณาจักรเอเทอร์ของเจ้าจมลงสู่กองเพลิงไปนานแล้ว!',
    narration:
      'ลาวาเดือดพล่านล้อมรอบสะพานหินขาด ดาบเพลิงและจิตสังหารของจอมมารเข้าปะทะกับศรัทธาอันไม่ยอมก้มหัว',
    triggerType: 'act_change',
    unlockedByQuestId: 'q37_dd_final_boss',
    accentHex: '#f97316',
    fallbackGradient: 'from-orange-950/95 via-stone-950 to-red-950',
  },
  {
    id: 'scene_09_ice_valley_finale',
    sceneNumber: 9,
    actNumber: 5,
    title: 'การฟื้นฟูเหล่านักรบอัศวินเทพ',
    questTitle: 'การฟื้นฟูเหล่านักรบอัศวินเทพ — ราชันย์วิญญาณน้ำแข็ง [บอส Lv.100] (เปิดบอสพิเศษ Lv.105)',
    levelRangeLabel: 'Lv.76–100',
    minLevel: 76,
    maxLevel: 100,
    mapId: ICE_VALLEY_MAP_ID,
    mapLabel: 'หุบเขาน้ำแข็ง',
    imageUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEiSEs-KJbK25-neYFtWFoTWtPrG4egYhYD9G3bvM8dV_mARCzVqwUU5Eo05nWeRLmk5a_jb8CUh4iIV_wNnPzRYoILUrODgEEBhd965TSchz8m-m3em09Yyxoxb67J9rAW36xgz3_iguAeyy8U4_arJjYR4F6t0j8TP5vDgPTYqlTqoRfcac5gpF98JT69_/s2688/6232.jpg',
    speaker: 'อัศวินเทพเอเทอร์',
    dialogue: 'คำสาปน้ำแข็งจงทลายลง... ตื่นขึ้นเถิด เหล่านักรบอัศวินเทพแห่งเอเทอร์!',
    narration:
      'เมื่อดาบราชันย์น้ำแข็งแตกสลาย เสาแสงสีทองทะลุพายุหิมะ ปลดปล่อยวิญญาณอัศวินนับร้อย ฟื้นฟูอาณาจักรเอเทอร์ให้คืนสู่ความรุ่งโรจน์',
    unlockNote: 'เปิดบอสพิเศษ Lv.105 อดูบิสบดยอดเขา',
    triggerType: 'boss_defeat',
    unlockedByQuestId: 'q47_iv_frost_titan_center',
    accentHex: '#7dd3fc',
    fallbackGradient: 'from-cyan-950/95 via-slate-950 to-blue-950',
  },
];

export const STORY_CUTSCENE_BY_ID: Record<string, StoryCutsceneScene> = Object.fromEntries(
  STORY_CUTSCENES.map((scene) => [scene.id, scene]),
);

export function getStoryCutsceneById(id: string | null | undefined): StoryCutsceneScene | null {
  if (!id) return null;
  return STORY_CUTSCENE_BY_ID[id] ?? null;
}

export function getUnlockedCutsceneIds(completedQuestIds: readonly string[]): string[] {
  const completed = new Set(completedQuestIds);
  return STORY_CUTSCENES.filter((scene) => completed.has(scene.unlockedByQuestId)).map((s) => s.id);
}

export function getCutsceneUnlockedByQuest(questId: string): StoryCutsceneScene | null {
  return STORY_CUTSCENES.find((scene) => scene.unlockedByQuestId === questId) ?? null;
}

export function hasSeenCutscene(seenCutscenes: readonly string[], cutsceneId: string): boolean {
  return seenCutscenes.includes(cutsceneId);
}

export function markCutsceneSeen(seenCutscenes: readonly string[], cutsceneId: string): string[] {
  if (!STORY_CUTSCENE_BY_ID[cutsceneId]) return [...seenCutscenes];
  if (seenCutscenes.includes(cutsceneId)) return [...seenCutscenes];
  return [...seenCutscenes, cutsceneId].slice(-24);
}
