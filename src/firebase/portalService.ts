import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { WEBSITE_THEME } from '../config/websiteTheme';
import { PATCH_VERSION } from '../game/assetDownloader';
import type { CharacterClass, CharacterSlotId, PlayerSaveData } from '../game/mapData';
import { isAdminEmail } from '../game/mapData';
import { ARMOR_SET_ORDER } from '../game/progression';
import { containsForbiddenGmName, isSuperGmEmail } from '../shared/moderation';
import {
  auth,
  db,
  formatFirestoreSaveError,
  handleFirestoreError,
  isFirebasePermissionError,
  OperationType,
} from './client';

export const TOPUP_ENABLED = false;

export interface LeaderboardRecord {
  entryId: string;
  ownerUid: string;
  slotId: CharacterSlotId;
  displayName: string;
  characterClass: CharacterClass;
  level: number;
  combatPower: number;
  bossesSlain: number;
  monstersSlain: number;
  guildName: string;
  isGm?: boolean;
  isSeeded?: boolean;
}

export interface GuildRankingMember {
  name: string;
  level: number;
  characterClass: CharacterClass;
  role: 'leader' | 'vice_leader' | 'member';
  contributedPoints: number;
}

export interface GuildRankingRecord {
  guildId: string;
  name: string;
  leaderName: string;
  level: number;
  points: number;
  totalPoints: number;
  memberCount: number;
  members: GuildRankingMember[];
}

export type NewsCategory = 'patch' | 'event' | 'notice';

export interface NewsRecord {
  id: string;
  title: string;
  category: NewsCategory;
  summary: string;
  content: string;
  thumbnailUrl: string;
  publishedAtLabel: string;
  featured: boolean;
  sortOrder: number;
}

export type LibraryGuideId = 'beginner' | 'classes' | 'dungeons' | 'items';

export interface LibraryGuideSection {
  heading: string;
  body: string;
}

export interface LibraryGuideRecord {
  id: LibraryGuideId;
  title: string;
  subtitle: string;
  summary: string;
  sections: LibraryGuideSection[];
  sortOrder: number;
}

export interface ServerStatsRecord {
  statId: string;
  serverStatus: 'ONLINE' | 'MAINTENANCE';
  onlinePlayers: number;
  totalAccounts: number;
  patchVersion: string;
}

export type TopUpPackageId =
  | 'pkg_90'
  | 'pkg_150'
  | 'pkg_300'
  | 'pkg_500'
  | 'pkg_1000'
  | 'pkg_3000';

export type PaymentMethodId = 'promptpay' | 'truemoney' | 'card' | 'banking';

export interface TopUpPackage {
  id: TopUpPackageId;
  name: string;
  basePoints: number;
  bonusPoints: number;
  priceThb: number;
  recommended?: boolean;
}

export interface TopUpOrderRecord {
  topupId: string;
  userId: string;
  packageId: TopUpPackageId;
  packageName: string;
  basePoints: number;
  bonusPoints: number;
  totalPoints: number;
  priceThb: number;
  paymentMethod: PaymentMethodId;
  characterName: string;
  status: 'completed' | 'pending';
  createdAtMs: number;
}

export interface PortalOverviewData {
  serverStats: ServerStatsRecord;
  leaderboard: LeaderboardRecord[];
  guildRankings: GuildRankingRecord[];
  news: NewsRecord[];
  libraryGuides: LibraryGuideRecord[];
  syncedFromDatabase: boolean;
}

export const TOPUP_PACKAGES: readonly TopUpPackage[] = [
  { id: 'pkg_90', name: 'ถุงเสบียงอัศวิน', basePoints: 900, bonusPoints: 45, priceThb: 90 },
  { id: 'pkg_150', name: 'หีบเหรียญผู้กล้า', basePoints: 1500, bonusPoints: 120, priceThb: 150 },
  { id: 'pkg_300', name: 'ตราแสงแห่งเอเธอร์', basePoints: 3000, bonusPoints: 360, priceThb: 300, recommended: true },
  { id: 'pkg_500', name: 'คำอวยพรเทพเซราฟิม', basePoints: 5000, bonusPoints: 850, priceThb: 500 },
  { id: 'pkg_1000', name: 'คลังสมบัติจอมทัพ', basePoints: 10000, bonusPoints: 2200, priceThb: 1000 },
  { id: 'pkg_3000', name: 'มหาศิลาเทวะราชันย์', basePoints: 30000, bonusPoints: 7500, priceThb: 3000 },
];

export const PAYMENT_METHODS: readonly { id: PaymentMethodId; label: string; detail: string }[] = [
  { id: 'promptpay', label: 'PromptPay QR', detail: 'สแกนจ่ายทันที พอยท์เข้าอัตโนมัติใน 3 วินาที' },
  { id: 'truemoney', label: 'TrueMoney Wallet', detail: 'ยืนยันผ่านแอปทรูมันนี่ ไม่มีค่าธรรมเนียม' },
  { id: 'banking', label: 'Mobile Banking', detail: 'รองรับทุกธนาคารชั้นนำในประเทศไทย' },
  { id: 'card', label: 'Credit / Debit Card', detail: 'Visa / Mastercard มาตรฐาน 3D Secure' },
];

export const CLASS_DISPLAY_LABELS: Record<CharacterClass, string> = {
  knight: 'Royal Knight',
  elf: 'Elf Archer',
  mage: 'Arcane Mage',
  assassin: 'Shadow Assassin',
};

export const DEFAULT_SERVER_STATS: ServerStatsRecord = {
  statId: 'global',
  serverStatus: 'ONLINE',
  onlinePlayers: 0,
  totalAccounts: 0,
  patchVersion: PATCH_VERSION,
};

export const DEFAULT_LEADERBOARD: readonly LeaderboardRecord[] = [];

const LEGACY_SEEDED_ACCOUNT_TOTAL = 48920;
let adminReconcileTriggered = false;

export function isExcludedGmLeaderboardRow(row: Partial<LeaderboardRecord>): boolean {
  if (row.isGm === true || row.isSeeded === true) return true;
  if (row.ownerUid === 'hall_of_fame') return true;
  if (typeof row.entryId === 'string' && row.entryId.startsWith('hall_')) return true;
  if (typeof row.displayName === 'string' && containsForbiddenGmName(row.displayName)) return true;
  return false;
}

export const DEFAULT_NEWS: readonly NewsRecord[] = [
  {
    id: 'patch_demon_citadel_2_8',
    title: 'อัปเดตแพตช์ ' + PATCH_VERSION + ': ป้อมปราการจอมมาร & หีบบอส',
    category: 'patch',
    summary:
      'บุกตะลุยดันเจี้ยน Demon Citadel 6 ห้อง (Lv.30+) พิชิตจอมมารและโจมตีหีบสมบัติบอสรับไอเทมระดับสูง',
    content:
      'การอัปเดต ' +
      PATCH_VERSION +
      ' เปิดประตูสู่ป้อมปราการจอมมารอย่างเป็นทางการ ผู้เล่นระดับ 30 ขึ้นไปสามารถใช้ตั๋วดันเจี้ยนเข้าสู่สมรภูมิ 6 ห้องเพื่อปราบเหล่าขุนพลปีศาจและจอมมาร\n\nไฮไลต์สำคัญในเกม:\n• กล่องสมบัติบอสจะปรากฏตรงจุดเกิดบอสเมื่อปราบบอสใหญ่สำเร็จ และตีแตกได้ใน 1 การโจมตี\n• ปรับปรุงการโจมตีธรรมดาไม่ให้ลื่นไถลหลุดระยะบอส และขยายระยะฮิตบ็อกซ์บอสขนาดใหญ่\n• ปรับปรุงท่าวิ่งอาชีพ Shadow Assassin ให้ลงน้ำหนักสมจริงยิ่งขึ้น',
    thumbnailUrl: WEBSITE_THEME.patchThumbnails.demonCitadel,
    publishedAtLabel: 'อัปเดตล่าสุด',
    featured: true,
    sortOrder: 1,
  },
  {
    id: 'event_seraph_awakening',
    title: 'ระบบปลุกพลังเทพเซราฟิม (Lv.30+) & คลาสทั้ง 4',
    category: 'event',
    summary:
      'รับภารกิจจากหัวหน้าหมู่บ้านสเตมิน่าเมื่อถึง Lv.30 เพื่อปลดล็อกร่างแปลงเทพเซราฟิมและสกิลพิเศษ',
    content:
      'เหล่าอัศวินทุกสายอาชีพ (Knight / Elf / Mage / Assassin) สามารถรับภารกิจทดสอบจากหัวหน้าหมู่บ้านสเตมิน่าได้ทันทีเมื่อเลเวลถึง 30 เมื่อสำเร็จจะปลดล็อกร่าง Seraph Awakening เพิ่มพลังโจมตี พลังป้องกัน และท่าไม้ตายพิเศษของแต่ละอาชีพ\n\nข้อมูลจริงในระบบเกม:\n• ตีบวกชุดเกราะและอาวุธได้สูงสุด +15 พร้อมออปชันปลุกพลังและแสงปีกผีเสื้อ\n• รองรับระบบปาร์ตี้ กิลด์ เพื่อน ซื้อขายแลกเปลี่ยน และ PvP แบบเรียลไทม์',
    thumbnailUrl: WEBSITE_THEME.patchThumbnails.seraphAwakening,
    publishedAtLabel: 'ระบบเกมหลัก',
    featured: true,
    sortOrder: 2,
  },
  {
    id: 'patch_shadow_assassin_rework',
    title: 'ปรับสมดุล Shadow Assassin & เชื่อมฐานข้อมูลตัวละครจริง',
    category: 'notice',
    summary:
      'เชื่อมต่ออันดับเลเวลผู้เล่นจริง จำนวนบัญชีจริง และสถานะผู้เล่นออนไลน์แบบเรียลไทม์ (ไม่รวมบัญชี GM)',
    content:
      'เว็บไซต์ AetherKnight เชื่อมต่อข้อมูลจากเซิร์ฟเวอร์เกมและฐานข้อมูลโดยตรง:\n• อันดับเลเวลสูงสุดคัดกรองเฉพาะตัวละครของผู้เล่นจริง (ไม่นับรวมบัญชี GM)\n• แสดงจำนวนผู้เล่นที่กำลังออนไลน์ในเซิร์ฟเวอร์และจำนวนบัญชีที่ลงทะเบียนทั้งหมดแบบเรียลไทม์\n• รองรับการเข้าเล่นเกมผ่านเว็บและมือถือในโหมดเต็มจอแนวนอน',
    thumbnailUrl: WEBSITE_THEME.patchThumbnails.shadowAssassin,
    publishedAtLabel: 'ประกาศระบบ',
    featured: false,
    sortOrder: 3,
  },
];

export const DEFAULT_LIBRARY_GUIDES: readonly LibraryGuideRecord[] = [
  {
    id: 'beginner',
    title: 'คู่มือผู้เล่นใหม่',
    subtitle: 'จุดเริ่มต้นในหมู่บ้านสเตมิน่าและการเอาตัวรอด',
    summary: 'เรียนรู้วิธีควบคุมตัวละคร ระบบปาร์ตี้ แผนที่เริ่มต้น และเควสสำคัญสำหรับมือใหม่',
    sortOrder: 1,
    sections: [
      {
        heading: '1. หมู่บ้านสเตมิน่า (เขตปลอดภัย)',
        body: 'ผู้เล่นทุกคนจะเริ่มต้นที่หมู่บ้านสเตมิน่า ซึ่งเป็นเขตปลอดภัยสำหรับพูดคุยกับ NPC ช่างตีเหล็ก ร้านค้า อาจารย์ฝึกสกิล และหัวหน้าหมู่บ้าน สามารถเปิดใช้งานใบวาร์ปเพื่อกลับหมู่บ้านได้ทุกเมื่อ',
      },
      {
        heading: '2. การควบคุมและระบบช่วยต่อสู้',
        body: 'บนคอมพิวเตอร์ใช้ปุ่ม W A S D เพื่อเคลื่อนที่, Space กระโดด, คลิกหรือกดปุ่มโจมตีเพื่อล็อกเป้าหมาย และปุ่ม 1–8 สำหรับสกิล ส่วนบนมือถือมีจอยสติ๊กและปุ่มทัชสกรีนครบถ้วนในโหมดแนวนอนเต็มจอ',
      },
      {
        heading: '3. การอัปค่าสถานะ (STR / AGI / INT / VIT)',
        body: 'ทุกครั้งที่เลเวลอัปจะได้รับแต้มสถานะสำหรับเพิ่มพลังโจมตีกายภาพ ความเร็วคริติคอล พลังเวท และพลังชีวิตสูงสุด พร้อมระบบรีเซ็ตสเตตัสได้ตลอดเวลา',
      },
    ],
  },
  {
    id: 'classes',
    title: 'ข้อมูลคลาสตัวละคร',
    subtitle: '4 สายอาชีพหลักพร้อมร่างแปลงเทพเซราฟิม',
    summary: 'เจาะลึกจุดเด่นของ Royal Knight, Elf Archer, Arcane Mage และ Shadow Assassin',
    sortOrder: 2,
    sections: [
      {
        heading: 'Royal Knight — ดาบโล่และดาบคู่',
        body: 'แนวหน้าสายสมดุลที่แข็งแกร่งทั้งรับและรุก โดดเด่นด้วยสกิลโล่กระแทก สายฟ้าฟาด และท่าไม้ตายเซราฟิมที่กวาดมอนสเตอร์เป็นวงกว้าง',
      },
      {
        heading: 'Elf Archer — นักธนูวายุและศรดารา',
        body: 'นักแม่นธนูระยะไกลที่มีความคล่องตัวสูง ยิงศรสายฟ้า พายุลูกธนู และศรฟีนิกซ์ ทำดาเมจต่อเนื่องได้ปลอดภัยจากระยะไกล',
      },
      {
        heading: 'Arcane Mage — จอมเวทมนตรา',
        body: 'ผู้ควบคุมพลังเวทและวงเวททำลายล้าง มีสกิลกระสุนพลังงาน ฝนดาวตก และการปลดปล่อยพลังเวทระดับสูงเมื่อแปลงร่างเซราฟิม',
      },
      {
        heading: 'Shadow Assassin — นักฆ่าเงา',
        body: 'สายประชิดความเร็วสูงสุด เชี่ยวชาญดาเมจคริติคอล มีดคู่เพลิงเงา และการเคลื่อนที่หลบหลีกอันว่องไว',
      },
    ],
  },
  {
    id: 'dungeons',
    title: 'ดันเจี้ยน & บอส',
    subtitle: 'สมรภูมิพิชิตบอสประจำแผนที่และป้อมปราการจอมมาร',
    summary: 'ระดับเลเวลที่แนะนำ วิธีเข้าดันเจี้ยน และการพิชิตกล่องสมบัติบอส',
    sortOrder: 3,
    sections: [
      {
        heading: 'แผนที่เปิดทั้ง 5 ดินแดน',
        body: 'ไต่ระดับความท้าทายตั้งแต่ ป่าสวรรค์ (Lv.1-20), ถ้ำปีศาจ (Lv.21-35), สุสานร้างแห่งวิญญาณ (Lv.36-50) และวิหารคำสาปฟาโรห์ (Lv.51-70)',
      },
      {
        heading: 'ดันเจี้ยนป้อมปราการจอมมาร (Lv.30+)',
        body: 'ต้องใช้ตั๋วดันเจี้ยนเพื่อเข้าท้าทาย 6 ห้องต่อเนื่อง ภายในเวลาจำกัด หากปราบบอสใหญ่ในห้องสุดท้ายได้ กล่องสมบัติบอสจะปรากฏขึ้นตรงจุดเกิดบอสให้โจมตีเพื่อรับของรางวัลล้ำค่า',
      },
    ],
  },
  {
    id: 'items',
    title: 'ระบบไอเทม & ตีบวก',
    subtitle: 'การตีบวก +1 ถึง +15, การสกัดหิน และการปลุกพลัง',
    summary: 'สร้างชุดเซ็ตระดับตำนาน Lv.1–Lv.50 พร้อมออปชันพิเศษแบบสุ่ม',
    sortOrder: 4,
    sections: [
      {
        heading: 'ชุดเกราะ 6 ระดับและออปชันสุ่ม',
        body: 'อุปกรณ์แต่ละชิ้น (หมวก เกราะ แขน รองเท้า อาวุธ สร้อย แหวน) มีตั้งแต่ระดับ Lv.1 จนถึง Lv.50 พร้อมค่าโบนัสพิเศษแบบสุ่ม เช่น คริติคอล ดูดเลือด และโบนัสสกิล',
      },
      {
        heading: 'การตีบวก +15 และปลุกพลัง (Awaken)',
        body: 'นำหินตีบวกธรรมดา ขั้นสูง และขั้นสุดยอดมาตีบวกที่ NPC ช่างตีเหล็ก เพื่อปลดล็อกแสงออร่าอาวุธและปีกผีเสื้อเรืองแสงระดับสูง พร้อมระบบสกัดหินจากอุปกรณ์ที่ไม่ใช้งาน',
      },
    ],
  },
];

export function computeCharacterCombatPower(save: PlayerSaveData): number {
  const tierIndex = Math.max(0, ARMOR_SET_ORDER.indexOf(save.equippedSet ?? 'lv1'));
  const stats = save.allocatedStats ?? { str: 0, agi: 0, int: 0, vit: 0 };
  const statsTotal = (stats.str ?? 0) + (stats.agi ?? 0) + (stats.int ?? 0) + (stats.vit ?? 0);
  let upgradeSum = 0;
  if (save.gearUpgradeLevels) {
    for (const val of Object.values(save.gearUpgradeLevels)) {
      if (typeof val === 'number' && Number.isFinite(val)) {
        upgradeSum += val;
      }
    }
  }
  return Math.round(
    save.level * 1150 +
      tierIndex * 4200 +
      statsTotal * 35 +
      upgradeSum * 180 +
      (save.bossesSlain ?? 0) * 140 +
      (save.monstersSlain ?? 0) * 2,
  );
}

export async function fetchLiveServerHealth(): Promise<{
  serverReachable: boolean;
  onlinePlayers: number;
}> {
  try {
    const healthResp = await fetch('/api/health', {
      cache: 'no-store',
      signal: AbortSignal.timeout(3500),
    });
    if (!healthResp.ok) {
      return { serverReachable: false, onlinePlayers: 0 };
    }
    const json = (await healthResp.json()) as { ok?: boolean; onlinePlayers?: number };
    const serverReachable = Boolean(json.ok ?? true);
    const onlinePlayers =
      typeof json.onlinePlayers === 'number' && Number.isFinite(json.onlinePlayers)
        ? Math.max(0, Math.round(json.onlinePlayers))
        : 0;
    return { serverReachable, onlinePlayers };
  } catch {
    return { serverReachable: false, onlinePlayers: 0 };
  }
}

function mapLeaderboardDocs(docs: Array<{ id: string; data: () => Record<string, unknown> }>): LeaderboardRecord[] {
  return docs
    .map((docSnap) => {
      const d = docSnap.data() as Partial<LeaderboardRecord>;
      return {
        entryId: d.entryId || docSnap.id,
        ownerUid: d.ownerUid || '',
        slotId: (d.slotId || 'slot_1') as CharacterSlotId,
        displayName: d.displayName || 'Knight',
        characterClass: (d.characterClass || 'knight') as CharacterClass,
        level: typeof d.level === 'number' ? d.level : 1,
        combatPower: typeof d.combatPower === 'number' ? d.combatPower : 0,
        bossesSlain: typeof d.bossesSlain === 'number' ? d.bossesSlain : 0,
        monstersSlain: typeof d.monstersSlain === 'number' ? d.monstersSlain : 0,
        guildName: typeof d.guildName === 'string' ? d.guildName : '',
        isGm: Boolean(d.isGm),
        isSeeded: Boolean(d.isSeeded),
      };
    })
    .filter((row) => !isExcludedGmLeaderboardRow(row))
    .sort((a, b) => b.level - a.level || b.combatPower - a.combatPower);
}

const VALID_SLOT_IDS: ReadonlySet<string> = new Set(['slot_1', 'slot_2', 'slot_3', 'slot_4']);
const VALID_CHARACTER_CLASSES: ReadonlySet<string> = new Set(['knight', 'elf', 'mage', 'assassin']);

function normalizeCharacterClass(val: unknown): CharacterClass {
  return typeof val === 'string' && VALID_CHARACTER_CLASSES.has(val) ? (val as CharacterClass) : 'knight';
}

function clampSafeInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

async function fetchAllLeaderboardDocs(): Promise<Array<QueryDocumentSnapshot<DocumentData>>> {
  const collected: Array<QueryDocumentSnapshot<DocumentData>> = [];
  let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
  const pageSize = 500;
  for (let page = 0; page < 10; page += 1) {
    const q: Query<DocumentData> = lastDoc
      ? query(
          collection(db, 'leaderboard'),
          orderBy(documentId()),
          startAfter(lastDoc),
          limit(pageSize),
        )
      : query(
          collection(db, 'leaderboard'),
          orderBy(documentId()),
          limit(pageSize),
        );
    const snap: QuerySnapshot<DocumentData> = await getDocs(q);
    if (snap.empty) break;
    collected.push(...snap.docs);
    if (snap.docs.length < pageSize) break;
    lastDoc = snap.docs[snap.docs.length - 1];
  }
  return collected;
}

async function fetchAllUserDocs(): Promise<Array<QueryDocumentSnapshot<DocumentData>>> {
  const collected: Array<QueryDocumentSnapshot<DocumentData>> = [];
  let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
  const pageSize = 200;
  for (let page = 0; page < 15; page += 1) {
    const q: Query<DocumentData> = lastDoc
      ? query(
          collection(db, 'users'),
          orderBy(documentId()),
          startAfter(lastDoc),
          limit(pageSize),
        )
      : query(collection(db, 'users'), orderBy(documentId()), limit(pageSize));
    const snap: QuerySnapshot<DocumentData> = await getDocs(q);
    if (snap.empty) break;
    collected.push(...snap.docs);
    if (snap.docs.length < pageSize) break;
    lastDoc = snap.docs[snap.docs.length - 1];
  }
  return collected;
}

async function fetchAllLegacyPlayerSaveDocs(): Promise<Array<QueryDocumentSnapshot<DocumentData>>> {
  const collected: Array<QueryDocumentSnapshot<DocumentData>> = [];
  let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
  const pageSize = 200;
  for (let page = 0; page < 15; page += 1) {
    const q: Query<DocumentData> = lastDoc
      ? query(
          collection(db, 'playerSaves'),
          orderBy(documentId()),
          startAfter(lastDoc),
          limit(pageSize),
        )
      : query(collection(db, 'playerSaves'), orderBy(documentId()), limit(pageSize));
    const snap: QuerySnapshot<DocumentData> = await getDocs(q);
    if (snap.empty) break;
    collected.push(...snap.docs);
    if (snap.docs.length < pageSize) break;
    lastDoc = snap.docs[snap.docs.length - 1];
  }
  return collected;
}

function sanitizePublicGuildMembers(rawMembers: unknown): GuildRankingMember[] {
  if (!Array.isArray(rawMembers)) return [];
  const roleOrder: Record<GuildRankingMember['role'], number> = {
    leader: 0,
    vice_leader: 1,
    member: 2,
  };
  return rawMembers
    .slice(0, 50)
    .map((m) => {
      const rec = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>;
      const role: GuildRankingMember['role'] =
        rec.role === 'leader' || rec.role === 'vice_leader' ? rec.role : 'member';
      const characterClass: CharacterClass =
        rec.characterClass === 'elf' ||
        rec.characterClass === 'mage' ||
        rec.characterClass === 'assassin'
          ? rec.characterClass
          : 'knight';
      return {
        name: typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim().slice(0, 48) : 'Knight',
        level:
          typeof rec.level === 'number' && Number.isFinite(rec.level)
            ? Math.max(1, Math.min(100, Math.round(rec.level)))
            : 1,
        characterClass,
        role,
        contributedPoints:
          typeof rec.contributedPoints === 'number' && Number.isFinite(rec.contributedPoints)
            ? Math.max(0, Math.round(rec.contributedPoints))
            : 0,
      };
    })
    .sort((a, b) => roleOrder[a.role] - roleOrder[b.role] || b.level - a.level);
}

function mapGuildRankingDocs(
  docs: Array<{ id: string; data: () => Record<string, unknown> }>,
): GuildRankingRecord[] {
  return docs
    .map((docSnap) => {
      const d = docSnap.data();
      const members = sanitizePublicGuildMembers(d.members);
      const leaderMember = members.find((m) => m.role === 'leader');
      const points =
        typeof d.points === 'number' && Number.isFinite(d.points) ? Math.max(0, Math.round(d.points)) : 0;
      const totalPoints =
        typeof d.totalPoints === 'number' && Number.isFinite(d.totalPoints)
          ? Math.max(points, Math.round(d.totalPoints))
          : points;
      return {
        guildId: typeof d.guildId === 'string' && d.guildId ? d.guildId : docSnap.id,
        name: typeof d.name === 'string' && d.name.trim() ? d.name.trim().slice(0, 48) : 'Guild',
        leaderName:
          typeof d.leaderName === 'string' && d.leaderName.trim()
            ? d.leaderName.trim().slice(0, 48)
            : leaderMember?.name || 'Leader',
        level:
          typeof d.level === 'number' && Number.isFinite(d.level)
            ? Math.max(1, Math.min(20, Math.round(d.level)))
            : 1,
        points,
        totalPoints,
        memberCount:
          typeof d.memberCount === 'number' && Number.isFinite(d.memberCount)
            ? Math.max(members.length, Math.round(d.memberCount))
            : members.length,
        members,
      };
    })
    .sort(
      (a, b) =>
        b.level - a.level || b.totalPoints - a.totalPoints || b.memberCount - a.memberCount,
    );
}

function mapNewsDocs(docs: Array<{ id: string; data: () => Record<string, unknown> }>): NewsRecord[] {
  return docs
    .map((docSnap) => {
      const d = docSnap.data() as Partial<NewsRecord>;
      return {
        id: d.id || docSnap.id,
        title: d.title || 'ข่าวสารอัปเดตเกม',
        category: (d.category || 'patch') as NewsCategory,
        summary: d.summary || '',
        content: d.content || '',
        thumbnailUrl: d.thumbnailUrl || WEBSITE_THEME.patchThumbnails.demonCitadel,
        publishedAtLabel: d.publishedAtLabel || 'ล่าสุด',
        featured: Boolean(d.featured),
        sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : 99,
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

function mapGuideDocs(docs: Array<{ id: string; data: () => Record<string, unknown> }>): LibraryGuideRecord[] {
  return docs
    .map((docSnap) => {
      const d = docSnap.data() as Partial<LibraryGuideRecord>;
      return {
        id: (d.id || docSnap.id) as LibraryGuideId,
        title: d.title || 'คู่มือเกม',
        subtitle: d.subtitle || '',
        summary: d.summary || '',
        sections: Array.isArray(d.sections) ? d.sections : [],
        sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : 99,
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

function buildResolvedServerStats(params: {
  rawStats: Partial<ServerStatsRecord> | null;
  leaderboard: LeaderboardRecord[];
  serverReachable: boolean;
  onlinePlayers: number;
}): ServerStatsRecord {
  const distinctPlayerUids = new Set(
    params.leaderboard.map((row) => row.ownerUid).filter((uid) => Boolean(uid) && uid !== 'hall_of_fame'),
  ).size;
  if (params.rawStats) {
    const rawDbAccounts =
      typeof params.rawStats.totalAccounts === 'number' && Number.isFinite(params.rawStats.totalAccounts)
        ? Math.max(0, Math.round(params.rawStats.totalAccounts))
        : 0;
    const sanitizedDbAccounts =
      rawDbAccounts === LEGACY_SEEDED_ACCOUNT_TOTAL ? distinctPlayerUids : rawDbAccounts;
    return {
      statId: 'global',
      serverStatus:
        params.rawStats.serverStatus === 'MAINTENANCE'
          ? 'MAINTENANCE'
          : params.serverReachable
            ? 'ONLINE'
            : 'MAINTENANCE',
      onlinePlayers: params.onlinePlayers,
      totalAccounts: Math.max(sanitizedDbAccounts, distinctPlayerUids),
      patchVersion: PATCH_VERSION,
    };
  }
  return {
    statId: 'global',
    serverStatus: params.serverReachable ? 'ONLINE' : 'MAINTENANCE',
    onlinePlayers: params.onlinePlayers,
    totalAccounts: distinctPlayerUids,
    patchVersion: PATCH_VERSION,
  };
}

export function subscribePortalRealtime(callbacks: {
  onUpdate: (updater: (prev: PortalOverviewData) => PortalOverviewData) => void;
}): Unsubscribe {
  let rawStats: Partial<ServerStatsRecord> | null = null;
  let latestLeaderboard: LeaderboardRecord[] = [];
  let hasStatsDoc = false;
  let hasLbSnap = false;
  let reconciledThisMount = false;

  const tryAdminReconcile = () => {
    if (reconciledThisMount || adminReconcileTriggered || !hasStatsDoc || !hasLbSnap) return;
    const activeAdmin = auth.currentUser;
    if (!activeAdmin || !activeAdmin.emailVerified || !isAdminEmail(activeAdmin.email)) return;
    reconciledThisMount = true;
    adminReconcileTriggered = true;
    queueMicrotask(() => {
      void (async () => {
        try {
          await seedPortalCollectionsAsAdmin(activeAdmin);
        } catch {
          adminReconcileTriggered = false;
        }
      })();
    });
  };

  const emitStatsAndLeaderboard = (markSynced: boolean) => {
    callbacks.onUpdate((prev) => ({
      ...prev,
      serverStats: buildResolvedServerStats({
        rawStats,
        leaderboard: latestLeaderboard,
        serverReachable: prev.serverStats.serverStatus === 'ONLINE',
        onlinePlayers: prev.serverStats.onlinePlayers,
      }),
      leaderboard: latestLeaderboard,
      syncedFromDatabase: markSynced || prev.syncedFromDatabase,
    }));
  };

  const unsubStats = onSnapshot(
    doc(db, 'serverStats', 'global'),
    (snap) => {
      hasStatsDoc = true;
      rawStats = snap.exists() ? (snap.data() as Partial<ServerStatsRecord>) : null;
      emitStatsAndLeaderboard(snap.exists());
      tryAdminReconcile();
    },
    (err) => {
      console.warn('[portalService] serverStats realtime warning:', err);
    },
  );

  const unsubLb = onSnapshot(
    query(collection(db, 'leaderboard'), orderBy('level', 'desc'), limit(500)),
    (snap) => {
      hasLbSnap = true;
      if (snap.docs.length >= 500) {
        void fetchAllLeaderboardDocs()
          .then((allDocs) => {
            latestLeaderboard = mapLeaderboardDocs(
              allDocs as Array<{ id: string; data: () => Record<string, unknown> }>,
            );
            emitStatsAndLeaderboard(allDocs.length > 0);
            tryAdminReconcile();
          })
          .catch(() => {
            latestLeaderboard = mapLeaderboardDocs(
              snap.docs as Array<{ id: string; data: () => Record<string, unknown> }>,
            );
            emitStatsAndLeaderboard(!snap.empty);
            tryAdminReconcile();
          });
        return;
      }
      latestLeaderboard = snap.empty
        ? []
        : mapLeaderboardDocs(snap.docs as Array<{ id: string; data: () => Record<string, unknown> }>);
      emitStatsAndLeaderboard(!snap.empty);
      tryAdminReconcile();
    },
    (err) => {
      console.warn('[portalService] leaderboard realtime warning:', err);
      void fetchAllLeaderboardDocs()
        .then((allDocs) => {
          latestLeaderboard = mapLeaderboardDocs(
            allDocs as Array<{ id: string; data: () => Record<string, unknown> }>,
          );
          emitStatsAndLeaderboard(allDocs.length > 0);
          tryAdminReconcile();
        })
        .catch(() => undefined);
    },
  );

  const unsubNews = onSnapshot(
    query(collection(db, 'news'), limit(12)),
    (snap) => {
      if (snap.empty) {
        callbacks.onUpdate((prev) => ({
          ...prev,
          news: prev.news.length > 0 ? prev.news : [...DEFAULT_NEWS],
        }));
        return;
      }
      const mapped = mapNewsDocs(snap.docs as Array<{ id: string; data: () => Record<string, unknown> }>);
      callbacks.onUpdate((prev) => ({
        ...prev,
        news: mapped,
        syncedFromDatabase: true,
      }));
    },
    (err) => {
      console.warn('[portalService] news realtime warning:', err);
    },
  );

  const unsubGuides = onSnapshot(
    query(collection(db, 'libraryGuides'), limit(10)),
    (snap) => {
      if (snap.empty) {
        callbacks.onUpdate((prev) => ({
          ...prev,
          libraryGuides: prev.libraryGuides.length > 0 ? prev.libraryGuides : [...DEFAULT_LIBRARY_GUIDES],
        }));
        return;
      }
      const mapped = mapGuideDocs(snap.docs as Array<{ id: string; data: () => Record<string, unknown> }>);
      callbacks.onUpdate((prev) => ({
        ...prev,
        libraryGuides: mapped,
        syncedFromDatabase: true,
      }));
    },
    (err) => {
      console.warn('[portalService] libraryGuides realtime warning:', err);
    },
  );

  const unsubGuilds = onSnapshot(
    query(collection(db, 'guildRankings'), orderBy('level', 'desc'), limit(100)),
    (snap) => {
      const mapped = snap.empty
        ? []
        : mapGuildRankingDocs(
            snap.docs as Array<{ id: string; data: () => Record<string, unknown> }>,
          );
      callbacks.onUpdate((prev) => ({
        ...prev,
        guildRankings: mapped,
        syncedFromDatabase: !snap.empty || prev.syncedFromDatabase,
      }));
    },
    (err) => {
      console.warn('[portalService] guildRankings realtime warning:', err);
      void getDocs(query(collection(db, 'guildRankings'), limit(100)))
        .then((fallbackSnap) => {
          const mapped = fallbackSnap.empty
            ? []
            : mapGuildRankingDocs(
                fallbackSnap.docs as Array<{ id: string; data: () => Record<string, unknown> }>,
              );
          callbacks.onUpdate((prev) => ({
            ...prev,
            guildRankings: mapped,
            syncedFromDatabase: !fallbackSnap.empty || prev.syncedFromDatabase,
          }));
        })
        .catch(() => undefined);
    },
  );

  return () => {
    unsubStats();
    unsubLb();
    unsubNews();
    unsubGuides();
    unsubGuilds();
  };
}

export async function fetchPortalOverview(reconcileDepth = 0): Promise<PortalOverviewData> {
  const { serverReachable, onlinePlayers: liveWsPlayers } = await fetchLiveServerHealth();

  let serverStats: ServerStatsRecord = {
    statId: 'global',
    serverStatus: serverReachable ? 'ONLINE' : 'MAINTENANCE',
    onlinePlayers: liveWsPlayers,
    totalAccounts: 0,
    patchVersion: PATCH_VERSION,
  };
  let leaderboard: LeaderboardRecord[] = [];
  let guildRankings: GuildRankingRecord[] = [];
  let news: NewsRecord[] = [];
  let libraryGuides: LibraryGuideRecord[] = [];
  let syncedFromDatabase = false;

  try {
    const [statsSnap, lbDocs, guildRankSnap, newsSnap, guidesSnap] = await Promise.all([
      getDoc(doc(db, 'serverStats', 'global')).catch(() => null),
      fetchAllLeaderboardDocs().catch(() => [] as Array<QueryDocumentSnapshot<DocumentData>>),
      getDocs(query(collection(db, 'guildRankings'), orderBy('level', 'desc'), limit(100))).catch(
        () => getDocs(query(collection(db, 'guildRankings'), limit(100))).catch(() => null),
      ),
      getDocs(query(collection(db, 'news'), limit(12))).catch(() => null),
      getDocs(query(collection(db, 'libraryGuides'), limit(10))).catch(() => null),
    ]);

    const activeAdmin = auth.currentUser;
    if (
      reconcileDepth === 0 &&
      !adminReconcileTriggered &&
      activeAdmin &&
      activeAdmin.emailVerified &&
      isAdminEmail(activeAdmin.email)
    ) {
      adminReconcileTriggered = true;
      try {
        await seedPortalCollectionsAsAdmin(activeAdmin);
        return fetchPortalOverview(1);
      } catch {
        adminReconcileTriggered = false;
      }
    }

    if (lbDocs.length > 0) {
      leaderboard = mapLeaderboardDocs(lbDocs as Array<{ id: string; data: () => Record<string, unknown> }>);
      syncedFromDatabase = true;
    }

    if (guildRankSnap && !guildRankSnap.empty) {
      guildRankings = mapGuildRankingDocs(
        guildRankSnap.docs as Array<{ id: string; data: () => Record<string, unknown> }>,
      );
      syncedFromDatabase = true;
    }

    const rawStats =
      statsSnap && statsSnap.exists() ? (statsSnap.data() as Partial<ServerStatsRecord>) : null;
    serverStats = buildResolvedServerStats({
      rawStats,
      leaderboard,
      serverReachable,
      onlinePlayers: liveWsPlayers,
    });
    if (statsSnap && statsSnap.exists()) {
      syncedFromDatabase = true;
    }

    if (newsSnap && !newsSnap.empty) {
      news = mapNewsDocs(newsSnap.docs as Array<{ id: string; data: () => Record<string, unknown> }>);
      syncedFromDatabase = true;
    }

    if (guidesSnap && !guidesSnap.empty) {
      libraryGuides = mapGuideDocs(guidesSnap.docs as Array<{ id: string; data: () => Record<string, unknown> }>);
      syncedFromDatabase = true;
    }
  } catch (err) {
    console.warn('[portalService] portal fetch warning:', err);
  }

  return {
    serverStats,
    leaderboard,
    guildRankings,
    news: news.length > 0 ? news : [...DEFAULT_NEWS],
    libraryGuides: libraryGuides.length > 0 ? libraryGuides : [...DEFAULT_LIBRARY_GUIDES],
    syncedFromDatabase,
  };
}

const lastSyncedLeaderboardDigest = new Map<string, string>();

export async function removeLeaderboardSlot(user: User, slotId: CharacterSlotId): Promise<void> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  if (!activeUser) return;
  const entryId = `${activeUser.uid}_${slotId}`;
  lastSyncedLeaderboardDigest.delete(entryId);
  const ref = doc(db, 'leaderboard', entryId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await deleteDoc(ref);
    }
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      console.warn('[removeLeaderboardSlot] permission notice on', `leaderboard/${entryId}`);
    }
  }
}

export async function syncCharacterToLeaderboard(user: User, save: PlayerSaveData): Promise<void> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  if (!activeUser || !save.displayName) return;
  const slotId = save.slotId || 'slot_1';
  const entryId = `${activeUser.uid}_${slotId}`;
  const entryPath = `leaderboard/${entryId}`;
  const ref = doc(db, 'leaderboard', entryId);

  const isGmAccount =
    isSuperGmEmail(activeUser.email) || containsForbiddenGmName(save.displayName);

  const combatPower = Math.max(0, Math.min(10_000_000, computeCharacterCombatPower(save)));
  const displayName = save.displayName.slice(0, 48);
  const level = Math.max(1, Math.min(100, Math.round(save.level)));
  const bossesSlain = Math.max(0, Math.min(1_000_000, Math.round(save.bossesSlain ?? 0)));
  const monstersSlain = Math.max(0, Math.min(100_000_000, Math.round(save.monstersSlain ?? 0)));
  const guildName = (save.guildName ?? '').slice(0, 48);

  const digest = isGmAccount
    ? 'GM_EXCLUDED'
    : `${displayName}|${save.characterClass}|${level}|${combatPower}|${bossesSlain}|${monstersSlain}|${guildName}`;
  if (lastSyncedLeaderboardDigest.get(entryId) === digest) {
    return;
  }

  try {
    const snap = await getDoc(ref);
    if (isGmAccount) {
      if (snap.exists()) {
        await deleteDoc(ref);
      }
      lastSyncedLeaderboardDigest.set(entryId, digest);
      return;
    }

    if (snap.exists()) {
      const existing = snap.data() as Partial<LeaderboardRecord>;
      if (
        existing.displayName === displayName &&
        existing.characterClass === save.characterClass &&
        existing.level === level &&
        existing.combatPower === combatPower &&
        existing.bossesSlain === bossesSlain &&
        existing.monstersSlain === monstersSlain &&
        (existing.guildName ?? '') === guildName
      ) {
        lastSyncedLeaderboardDigest.set(entryId, digest);
        return;
      }
    }

    const commonFields = {
      displayName,
      characterClass: save.characterClass,
      level,
      combatPower,
      bossesSlain,
      monstersSlain,
      guildName,
      isGm: false,
      updatedAt: serverTimestamp(),
    };

    if (!snap.exists()) {
      await setDoc(ref, {
        entryId,
        ownerUid: activeUser.uid,
        slotId,
        ...commonFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, commonFields, { merge: true });
    }
    lastSyncedLeaderboardDigest.set(entryId, digest);
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      console.warn('[syncCharacterToLeaderboard] permission notice on', entryPath);
    }
  }
}

export async function incrementTotalAccountsInFirestore(): Promise<void> {
  if (!auth.currentUser) return;
  if (isSuperGmEmail(auth.currentUser.email) || isAdminEmail(auth.currentUser.email)) {
    return;
  }
  const statsRef = doc(db, 'serverStats', 'global');
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(statsRef);
      if (!snap.exists()) return;
      const rawPrev = typeof snap.data().totalAccounts === 'number' ? snap.data().totalAccounts : 0;
      if (rawPrev === LEGACY_SEEDED_ACCOUNT_TOTAL) return;
      tx.update(statsRef, {
        totalAccounts: rawPrev + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch {
    // Non-blocking stats increment (requires global stats doc pre-seeded by admin)
  }
}

export async function seedPortalCollectionsAsAdmin(user: User): Promise<string> {
  if (!isAdminEmail(user.email)) {
    throw new Error('ต้องเข้าสู่ระบบด้วยบัญชีผู้ดูแลระบบ (Admin) ที่ยืนยันอีเมลแล้วเท่านั้น');
  }
  const statsRef = doc(db, 'serverStats', 'global');
  const [
    existingStats,
    existingLbDocs,
    usersCountSnap,
    legacySavesCountSnap,
    allUserDocs,
    allLegacySaveDocs,
    guildsSnap,
  ] = await Promise.all([
    getDoc(statsRef),
    fetchAllLeaderboardDocs().catch(() => [] as Array<QueryDocumentSnapshot<DocumentData>>),
    getCountFromServer(collection(db, 'users')).catch(() => null),
    getCountFromServer(collection(db, 'playerSaves')).catch(() => null),
    fetchAllUserDocs().catch(() => [] as Array<QueryDocumentSnapshot<DocumentData>>),
    fetchAllLegacyPlayerSaveDocs().catch(() => [] as Array<QueryDocumentSnapshot<DocumentData>>),
    getDocs(query(collection(db, 'guilds'), limit(200))).catch(() => null),
  ]);

  let realOnlinePlayers = 0;
  try {
    const healthResp = await fetch('/api/health', { signal: AbortSignal.timeout(3000) });
    if (healthResp.ok) {
      const json = (await healthResp.json()) as { onlinePlayers?: number };
      if (typeof json.onlinePlayers === 'number' && Number.isFinite(json.onlinePlayers)) {
        realOnlinePlayers = Math.max(0, Math.round(json.onlinePlayers));
      }
    }
  } catch {
    realOnlinePlayers = 0;
  }

  // Chunked batch writer so large backfills never hit the 500-op Firestore limit
  let activeBatch = writeBatch(db);
  let opCount = 0;
  const flushIfNeeded = async (force = false) => {
    if (opCount === 0) return;
    if (force || opCount >= 400) {
      await activeBatch.commit();
      activeBatch = writeBatch(db);
      opCount = 0;
    }
  };

  // Map existing leaderboard entries for diffing & deletion of GM/orphaned slots
  const existingLbById = new Map<string, Partial<LeaderboardRecord> & { ref: ReturnType<typeof doc> }>();
  for (const docSnap of existingLbDocs) {
    existingLbById.set(docSnap.id, {
      ...(docSnap.data() as Partial<LeaderboardRecord>),
      ref: docSnap.ref,
    });
  }

  // Scan ALL accounts (Email/Password, Google, Anonymous) across /users, /users/*/characters, and legacy /playerSaves
  const gmUserUids = new Set<string>();
  const scannedUserUids = new Set<string>();
  const usersWithMultiSlotChars = new Set<string>();
  const validLiveEntryIds = new Set<string>();
  const allRegisteredUids = new Set<string>();
  let syncedCharacters = 0;
  let totalCharactersLive = 0;
  let removedGmOrOrphan = 0;

  for (const uDoc of allUserDocs) {
    allRegisteredUids.add(uDoc.id);
    const uData = uDoc.data() as { email?: unknown };
    const email = typeof uData.email === 'string' ? uData.email : '';
    if (isSuperGmEmail(email)) {
      gmUserUids.add(uDoc.id);
    }
  }

  const upsertLeaderboardEntry = async (params: {
    ownerUid: string;
    slotId: string;
    raw: Partial<PlayerSaveData> & { isGm?: unknown };
  }) => {
    const { ownerUid, slotId, raw } = params;
    const displayName =
      typeof raw.displayName === 'string' ? raw.displayName.replace(/\s+/g, ' ').trim().slice(0, 48) : '';
    if (!displayName) return;
    if (raw.isGm === true || containsForbiddenGmName(displayName)) return;

    const characterClass = normalizeCharacterClass(raw.characterClass);
    const level = clampSafeInt(raw.level, 1, 1, 100);
    const bossesSlain = clampSafeInt(raw.bossesSlain, 0, 0, 1_000_000);
    const monstersSlain = clampSafeInt(raw.monstersSlain, 0, 0, 100_000_000);
    const guildName = typeof raw.guildName === 'string' ? raw.guildName.trim().slice(0, 48) : '';
    const safeSave = {
      ...raw,
      level,
      bossesSlain,
      monstersSlain,
      characterClass,
    } as PlayerSaveData;
    const combatPower = Math.max(0, Math.min(10_000_000, computeCharacterCombatPower(safeSave)));
    const entryId = `${ownerUid}_${slotId}`;

    validLiveEntryIds.add(entryId);
    allRegisteredUids.add(ownerUid);
    totalCharactersLive += 1;

    const prev = existingLbById.get(entryId);
    if (!prev) {
      activeBatch.set(doc(db, 'leaderboard', entryId), {
        entryId,
        ownerUid,
        slotId,
        displayName,
        characterClass,
        level,
        combatPower,
        bossesSlain,
        monstersSlain,
        guildName,
        isGm: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      opCount += 1;
      syncedCharacters += 1;
      await flushIfNeeded();
    } else {
      const needsUpdate =
        prev.displayName !== displayName ||
        prev.characterClass !== characterClass ||
        prev.level !== level ||
        prev.combatPower !== combatPower ||
        prev.bossesSlain !== bossesSlain ||
        prev.monstersSlain !== monstersSlain ||
        (prev.guildName ?? '') !== guildName ||
        prev.isGm === true;
      if (needsUpdate) {
        activeBatch.update(prev.ref, {
          displayName,
          characterClass,
          level,
          combatPower,
          bossesSlain,
          monstersSlain,
          guildName,
          isGm: false,
          updatedAt: serverTimestamp(),
        });
        opCount += 1;
        syncedCharacters += 1;
        await flushIfNeeded();
      }
    }
  };

  // Read multi-slot character subcollections in small parallel chunks (10 users at a time)
  const chunkSize = 10;
  for (let i = 0; i < allUserDocs.length; i += chunkSize) {
    const slice = allUserDocs.slice(i, i + chunkSize);
    const charSnaps = await Promise.all(
      slice.map(async (uDoc) => {
        if (gmUserUids.has(uDoc.id)) {
          return { uid: uDoc.id, isGmAccount: true, docs: [] as Array<QueryDocumentSnapshot<DocumentData>> };
        }
        try {
          const cSnap = await getDocs(collection(db, 'users', uDoc.id, 'characters'));
          return { uid: uDoc.id, isGmAccount: false, docs: cSnap.docs };
        } catch {
          return { uid: uDoc.id, isGmAccount: false, docs: null };
        }
      }),
    );

    for (const entry of charSnaps) {
      if (entry.isGmAccount) {
        scannedUserUids.add(entry.uid);
        continue;
      }
      if (!entry.docs) continue;
      scannedUserUids.add(entry.uid);

      for (const cDoc of entry.docs) {
        const slotId = cDoc.id;
        if (!VALID_SLOT_IDS.has(slotId)) continue;
        usersWithMultiSlotChars.add(entry.uid);
        await upsertLeaderboardEntry({
          ownerUid: entry.uid,
          slotId,
          raw: cDoc.data() as Partial<PlayerSaveData> & { isGm?: unknown },
        });
      }
    }
  }

  // Also include legacy single-slot saves from /playerSaves/{uid} for accounts not yet migrated to multi-slot
  for (const legacyDoc of allLegacySaveDocs) {
    const uid = legacyDoc.id;
    allRegisteredUids.add(uid);
    if (gmUserUids.has(uid) || usersWithMultiSlotChars.has(uid)) continue;
    scannedUserUids.add(uid);
    await upsertLeaderboardEntry({
      ownerUid: uid,
      slotId: 'slot_1',
      raw: legacyDoc.data() as Partial<PlayerSaveData> & { isGm?: unknown },
    });
  }

  // Delete GM entries, seeded entries, or entries for deleted slots of scanned accounts
  for (const [entryId, prev] of existingLbById.entries()) {
    const ownerUid = typeof prev.ownerUid === 'string' ? prev.ownerUid : '';
    const isGmOrSeeded = isExcludedGmLeaderboardRow(prev) || gmUserUids.has(ownerUid);
    const isOrphan = scannedUserUids.has(ownerUid) && !validLiveEntryIds.has(entryId);
    if (isGmOrSeeded || isOrphan) {
      activeBatch.delete(prev.ref);
      opCount += 1;
      removedGmOrOrphan += 1;
      await flushIfNeeded();
    } else if (ownerUid) {
      allRegisteredUids.add(ownerUid);
    }
  }

  // Exact registered accounts count across /users, /playerSaves, and existing non-seeded leaderboard owners
  const exactUsersCount = usersCountSnap ? usersCountSnap.data().count : null;
  const exactLegacyCount = legacySavesCountSnap ? legacySavesCountSnap.data().count : null;
  const prevCountRaw = existingStats.exists() ? existingStats.data().totalAccounts : 0;
  const prevRealCount =
    typeof prevCountRaw === 'number' && prevCountRaw !== LEGACY_SEEDED_ACCOUNT_TOTAL
      ? Math.max(0, Math.round(prevCountRaw))
      : 0;
  const realTotalAccounts = Math.max(
    allRegisteredUids.size,
    exactUsersCount ?? 0,
    exactLegacyCount ?? 0,
    exactUsersCount === null && exactLegacyCount === null ? prevRealCount : 0,
  );

  if (!existingStats.exists()) {
    activeBatch.set(statsRef, {
      statId: 'global',
      serverStatus: 'ONLINE',
      onlinePlayers: realOnlinePlayers,
      totalAccounts: realTotalAccounts,
      patchVersion: PATCH_VERSION,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    activeBatch.update(statsRef, {
      serverStatus: 'ONLINE',
      onlinePlayers: realOnlinePlayers,
      totalAccounts: realTotalAccounts,
      patchVersion: PATCH_VERSION,
      updatedAt: serverTimestamp(),
    });
  }
  opCount += 1;
  await flushIfNeeded();

  // Backfill public non-PII guildRankings from all existing /guilds docs & remove orphaned rankings
  let syncedGuildCount = 0;
  const activeGuildIds = new Set<string>();
  if (guildsSnap && !guildsSnap.empty) {
    for (const guildDoc of guildsSnap.docs) {
      const g = guildDoc.data() as Record<string, unknown>;
      const members = sanitizePublicGuildMembers(g.members);
      if (members.length === 0) continue;
      const leaderMember = members.find((m) => m.role === 'leader');
      const name = typeof g.name === 'string' && g.name.trim().length >= 2 ? g.name.trim().slice(0, 48) : '';
      if (!name) continue;
      const leaderName =
        typeof g.leaderName === 'string' && g.leaderName.trim()
          ? g.leaderName.trim().slice(0, 48)
          : leaderMember?.name || 'Leader';
      const level =
        typeof g.level === 'number' && Number.isFinite(g.level)
          ? Math.max(1, Math.min(20, Math.round(g.level)))
          : 1;
      const points =
        typeof g.points === 'number' && Number.isFinite(g.points)
          ? Math.max(0, Math.min(10_000_000, Math.round(g.points)))
          : 0;
      const totalPoints =
        typeof g.totalPoints === 'number' && Number.isFinite(g.totalPoints)
          ? Math.max(0, Math.min(100_000_000, Math.round(g.totalPoints)))
          : points;
      activeGuildIds.add(guildDoc.id);
      activeBatch.set(doc(db, 'guildRankings', guildDoc.id), {
        guildId: guildDoc.id,
        name,
        leaderName,
        level,
        points,
        totalPoints,
        memberCount: members.length,
        members,
        updatedAt: serverTimestamp(),
      });
      opCount += 1;
      syncedGuildCount += 1;
      await flushIfNeeded();
    }
  }
  if (guildsSnap !== null) {
    const existingGuildRanks = await getDocs(query(collection(db, 'guildRankings'), limit(200))).catch(
      () => null,
    );
    if (existingGuildRanks && !existingGuildRanks.empty) {
      for (const rDoc of existingGuildRanks.docs) {
        if (!activeGuildIds.has(rDoc.id)) {
          activeBatch.delete(rDoc.ref);
          opCount += 1;
          await flushIfNeeded();
        }
      }
    }
  }

  for (const article of DEFAULT_NEWS) {
    const ref = doc(db, 'news', article.id);
    activeBatch.set(ref, {
      ...article,
      authorUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    opCount += 1;
    await flushIfNeeded();
  }

  for (const guide of DEFAULT_LIBRARY_GUIDES) {
    const ref = doc(db, 'libraryGuides', guide.id);
    activeBatch.set(ref, {
      ...guide,
      updatedBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    opCount += 1;
    await flushIfNeeded();
  }

  try {
    await flushIfNeeded(true);
    return `อัปเดตสำเร็จ (บัญชี ${realTotalAccounts.toLocaleString()} · ตัวละครในอันดับ ${totalCharactersLive.toLocaleString()} · ซิงค์เพิ่ม/แก้ ${syncedCharacters.toLocaleString()} · ลบ GM/ว่าง ${removedGmOrOrphan.toLocaleString()} · กิลด์ ${syncedGuildCount.toLocaleString()})`;
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      console.warn('[portalService] seedPortalCollectionsAsAdmin permission error:', err);
    }
    throw new Error(formatFirestoreSaveError(err, 'ซิงค์ข้อมูลเว็บไซต์ขึ้นฐานข้อมูลไม่สำเร็จ'));
  }
}

export async function fetchUserTopUpHistory(user: User): Promise<{
  orders: TopUpOrderRecord[];
  totalPoints: number;
}> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : null;
  if (!activeUser) {
    return { orders: [], totalPoints: 0 };
  }
  const path = `users/${activeUser.uid}/topups`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'users', activeUser.uid, 'topups'),
        where('userId', '==', activeUser.uid),
        limit(25),
      ),
    );
    const orders: TopUpOrderRecord[] = snap.docs
      .map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        const created = d.createdAt as { toMillis?: () => number } | undefined;
        return {
          topupId: String(d.topupId || docSnap.id),
          userId: String(d.userId || user.uid),
          packageId: (d.packageId || 'pkg_90') as TopUpPackageId,
          packageName: String(d.packageName || 'Aether Points'),
          basePoints: Number(d.basePoints || 0),
          bonusPoints: Number(d.bonusPoints || 0),
          totalPoints: Number(d.totalPoints || 0),
          priceThb: Number(d.priceThb || 0),
          paymentMethod: (d.paymentMethod || 'promptpay') as PaymentMethodId,
          characterName: String(d.characterName || 'Knight'),
          status: (d.status === 'pending' ? 'pending' : 'completed') as 'completed' | 'pending',
          createdAtMs: typeof created?.toMillis === 'function' ? created.toMillis() : Date.now(),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
    const totalPoints = orders.reduce((acc, item) => acc + item.totalPoints, 0);
    return { orders, totalPoints };
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      console.warn('[portalService] Top-up history unavailable under preserved legacy firestore.rules on', path);
      return { orders: [], totalPoints: 0 };
    }
    return { orders: [], totalPoints: 0 };
  }
}

export async function createTopUpOrder(
  user: User,
  params: {
    packageId: TopUpPackageId;
    paymentMethod: PaymentMethodId;
    characterName: string;
  },
): Promise<TopUpOrderRecord> {
  const pkg = TOPUP_PACKAGES.find((p) => p.id === params.packageId);
  if (!pkg) {
    throw new Error('ไม่พบแพ็กเกจเติมเงินที่เลือก');
  }
  const cleanCharName = (params.characterName.trim() || user.displayName || 'Knight').slice(0, 48);
  const topupId = `topup_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const orderPath = `users/${user.uid}/topups/${topupId}`;

  try {
    // Ensure parent user doc exists (Master Gate requirement in firestore.rules)
    const userRef = doc(db, 'users', user.uid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        email: (user.email ?? '').slice(0, 320),
        displayName: cleanCharName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const totalPoints = pkg.basePoints + pkg.bonusPoints;
    await setDoc(doc(db, 'users', user.uid, 'topups', topupId), {
      topupId,
      userId: user.uid,
      packageId: pkg.id,
      packageName: pkg.name,
      basePoints: pkg.basePoints,
      bonusPoints: pkg.bonusPoints,
      totalPoints,
      priceThb: pkg.priceThb,
      paymentMethod: params.paymentMethod,
      characterName: cleanCharName,
      status: 'completed',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      topupId,
      userId: user.uid,
      packageId: pkg.id,
      packageName: pkg.name,
      basePoints: pkg.basePoints,
      bonusPoints: pkg.bonusPoints,
      totalPoints,
      priceThb: pkg.priceThb,
      paymentMethod: params.paymentMethod,
      characterName: cleanCharName,
      status: 'completed',
      createdAtMs: Date.now(),
    };
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      console.warn('[portalService] Top-up write skipped under preserved legacy firestore.rules on', orderPath);
      throw new Error('ระบบฐานข้อมูลเดิมถูกคงไว้ 100% จึงยังไม่รองรับการบันทึกคอลเลกชัน topups');
    }
    throw new Error(formatFirestoreSaveError(err, 'บันทึกรายการเติมเงินไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'));
  }
}
