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
import { buildGameServerUrl } from '../config/gameServerConfig';
import { WEBSITE_THEME } from '../config/websiteTheme';
import { PATCH_VERSION } from '../game/assetDownloader';
import type { CharacterClass, CharacterSlotId, PlayerSaveData } from '../game/mapData';
import { isAdminEmail } from '../game/mapData';
import { ARMOR_SET_ORDER } from '../game/progression';
import { isConnected as isMultiplayerConnected } from '../network/multiplayerClient';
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
    id: 'patch_drop_policy_rebalance',
    title: 'อัปเดตแพตช์ ' + PATCH_VERSION + ': ปรับระบบดร็อป 100% — เฉพาะอุปกรณ์ & หินตีบวก (หินซุปเปอร์เฉพาะบอส 0.01%)',
    category: 'patch',
    summary:
      'ยกเลิกการดร็อปไอเทมร้าน Cash และของเบ็ดเตล็ดจากมอนสเตอร์ทุกชนิด 100% เหลือเฉพาะอุปกรณ์สวมใส่ หินตีบวก และเหรียญทอง พร้อมเพิ่มกุญแจไขพลังในร้านค้า NPC',
    content:
      'รายละเอียดการปรับสมดุลระบบดร็อปทั้งหมด (มีผลทั้งเซิร์ฟเวอร์จริงและโหมดผจญภัย):\n' +
      '• ไม่มีไอเทมในร้าน Cash ชิ้นใดดร็อปจากมอนสเตอร์หรือบอส (0%) ได้แก่ ใบรีออฟชั่น, ใบรีสเตตัส, ใบป้องกันการลดระดับ, ใบเพิ่มโอกาส +1%, ใบกักออฟชั่น และยาบัพ Cash ทุกชนิด\n' +
      '• มอนสเตอร์ทั่วไป: ดร็อปเฉพาะอุปกรณ์สวมใส่ (1% · ชุด Lv.75 เฉพาะหุบเขาน้ำแข็ง 0.3%), หินตีบวกธรรมดา (0.4%), หินสกัดระดับสูง (0.1%) และเหรียญทอง\n' +
      '• บอสประจำแมพและบอสดันเจี้ยน: ดร็อปอุปกรณ์สวมใส่ (12% · บอสหุบเขาน้ำแข็ง 35%), หินตีบวกธรรมดา (10%), หินสกัดระดับสูง (3% · บอสหุบเขาน้ำแข็ง 25%) และ "หินซุปเปอร์" ตีบวกติด 100% เฉพาะบอสเท่านั้น โอกาส 0.01%\n' +
      '• ร้านค้า NPC ทั่วไป: เพิ่มวางจำหน่าย "กุญแจไขพลัง" (2,500 ทอง) ควบคู่กับยาฟื้นฟู, ใบวาร์ป, คำภีวาป, ถุงมือขุดแร่ และใบบันทึก/เคลื่อนย้ายจุดบันทึก',
    thumbnailUrl: WEBSITE_THEME.patchThumbnails.demonCitadel,
    publishedAtLabel: 'แพตช์ล่าสุด',
    featured: true,
    sortOrder: 1,
  },
  {
    id: 'guide_world_maps_dungeon',
    title: 'ระบบโลกเปิด 6 ดินแดน + ดันเจี้ยนบัลลังก์จอมมาร 6 ห้อง & ปรับสมดุลมอนสเตอร์ทุกแมพ',
    category: 'patch',
    summary:
      'ปรับสมดุลเพิ่ม HP / ATK / DEF และค่าหลบหลีกมอนสเตอร์ทุกตัวในทุกแมพและดันเจี้ยน พร้อมตัวเลขดาเมจ 3D ลอยสุดเร้าใจทั้งธรรมดาและ CRIT!',
    content:
      'โครงสร้างแผนที่และระดับมอนสเตอร์ทั้งหมดหลังปรับสมดุลใน AetherKnight:\n' +
      '1. หมู่บ้านสเตมิน่า (Safe Zone): ศูนย์รวม NPC ช่างตีเหล็ก, ร้านขายของจิปาถะ, มาสเตอร์สกิล, ทหารยาม, หัวหน้าหมู่บ้าน และเหมืองแร่คริสตั้น\n' +
      '2. ป่าใต้ภูเขาสวรรค์ (Lv.3–18): กวางป่า หมาป่า หมีเกราะเหล็ก และบอส เสือดำปีศาจแห่งพงไพร Lv.18 (HP 17,500)\n' +
      '3. ถ้ำปีศาจ (Lv.20–31): ค้างคาว แมงมุมยักษ์ อสรพิษ และบอสยิงไกล หนอนยักษ์ปีศาจแห่งหุบเหว Lv.31 (HP 58,000) พร้อมทางเข้าดันเจี้ยน\n' +
      '4. ป่าร้างวิญญาณ (Lv.33–50): โครงกระดูก หมอผียิงไกล ภูตวิญญาณ และบอส ปีศาจยักษ์แดงจ้าวอเวจี Lv.50 (HP 172,000)\n' +
      '5. สุสารแห่งอดูบิส (Lv.51–60): วิหารพีระมิดหลายชั้น สูงสุดที่บอส มหาเทพฟาโรผู้พิทักษ์ Lv.60 (HP 425,000)\n' +
      '6. ดันเจี้ยนบัลลังก์จอมมาร (Lv.30+): ใช้ใบดันเพื่อลุย 6 ห้องใน 10 นาที ผ่านมินิบอสห้อง 4 (Lv.65 HP 510,000) และบอสใหญ่ห้อง 6 จอมมารแห่งบัลลังก์เพลิง Lv.70 (HP 980,000) คอมโบเคียว 3 จังหวะ + 3 สกิลธาตุมืด พร้อมหีบสมบัติบอส\n' +
      '7. หุบเขาน้ำแข็ง (Lv.72–105): หมาป่าหิมะ หมีขาว อัศวินน้ำแข็ง (ดร็อปชุด Lv.75 0.3%) และ 2 มหาบอส ราชันย์วิญญาณน้ำแข็ง Lv.100 (HP 10,600,000) กับ มหาเทพอสูรอัศวินน้ำแข็งนิรันดร์ Lv.105 (HP 31,500,000)\n' +
      '8. ปรับหลบหลีกมอนสเตอร์ & ตัวเลข 3D: มอนสเตอร์และบอสทุกตัวหลบหลีกเก่งขึ้น ทำให้ค่าความแม่นยำและโบนัสคอมโบสำคัญขึ้น พร้อมระบบตัวเลขดาเมจ 3D ลอยพร้อมเอฟเฟคแสงประกาย CRIT!',
    thumbnailUrl: WEBSITE_THEME.patchThumbnails.shadowAssassin,
    publishedAtLabel: 'สมดุล & แผนที่',
    featured: true,
    sortOrder: 2,
  },
  {
    id: 'guide_blacksmith_awaken_scrolls',
    title: 'ระบบตีบวก +15, ไขพลังออฟชั่น (+13+), ใบใช้งานใหม่ & ระบบขุดแร่คริสตั้น',
    category: 'event',
    summary:
      'เสริมพลังอุปกรณ์ถึง +15 ปลดล็อกปีกผีเสื้อและออร่า ไขพลังออฟชั่นสุ่มสูงสุด 4 แถว พร้อมใบบันทึกจุด 10 ตำแหน่งและถุงมือขุดแร่',
    content:
      'รายละเอียดระบบอุปกรณ์และไอเทมช่วยเหลือทั้งหมด:\n' +
      '• การตีบวก (+1 ถึง +15): +1..+3 ติด 100%, +4..+6 (80%), +7 (70%), +8 (60%), +9 (50%), +10 (40%), +11 (30%), +12 (20%), +13 (10%), +14 (5%), +15 (2.5%) — หินสกัดระดับสูงเพิ่มโอกาส ×1.3, ใบเพิ่มโอกาส +1% (สูงสุด 15 ใบ/ครั้ง), หินซุปเปอร์ติด 100%\n' +
      '• กรณีตีบวกพลาด (ไม่มีใบป้องกัน): 80% ระดับคงเดิม / 15% ลด -1 / 4% ลด -2 / 1% เสียหายกลับ +0 — หากใส่ "ใบป้องกันการลดระดับ" ป้องกัน 100%\n' +
      '• การไขพลังออฟชั่น (Awaken): ใช้อุปกรณ์ +13 ขึ้นไป + กุญแจไขพลัง 1 ดอก + 10,000 ทอง ออกได้ 1–4 แถว (45%/35%/15%/5%) แยกสีระดับ ขาว/ฟ้า/แดง และมีโอกาสสุ่มออฟซ้ำครบแถว\n' +
      '• ใบใช้งานพิเศษ: ใบรีออฟชั่น (ล้างออฟไขใหม่), ใบกักออฟชั่น (ย้ายออฟไประดับเดียวกัน), ใบรีสเตตัส (คืนแต้มทั้งหมด), ใบบันทึกตำแหน่งจุด (สูงสุด 10 จุด) และใบเคลื่อนย้ายไปยังจุดบันทึก\n' +
      '• เหมืองแร่คริสตั้น: ขุดปกติใช้ 5 วินาที (ใส่ถุงมือขุดแร่ลดเหลือ 3 วิ · ใช้ได้ 100 ครั้ง) สะสม 50 ผนึกคริสตั้นหลอมเป็นหินตีบวกธรรมดา 1 เม็ดที่ช่างตีเหล็ก',
    thumbnailUrl: WEBSITE_THEME.patchThumbnails.seraphAwakening,
    publishedAtLabel: 'ตีบวก & ไอเทม',
    featured: true,
    sortOrder: 3,
  },
  {
    id: 'guide_classes_story_social',
    title: '4 สายอาชีพ, ร่างเทพเซราฟิม, เนื้อเรื่อง 51 เควส, ปาร์ตี้ กิลด์ เทรด & PvP',
    category: 'notice',
    summary:
      'ครบทุกสายอาชีพ Royal Knight, Elf Archer, Arcane Mage, Shadow Assassin, ภารกิจหลัก Lv.1–105 ยาบัพอัตโนมัติ และระบบสังคมเรียลไทม์',
    content:
      'ระบบตัวละคร เนื้อเรื่อง และการเล่นร่วมกับผู้อื่น:\n' +
      '• 4 สายอาชีพ & แนวทางอัพสเตตัส (5 แต้ม/เลเวล): ไนท์ (VIT/STR แทงก์ตีหนัก), นักธนู (AGI/STR ยิงไกลแม่นคริสูง), เมจ (INT/VIT ระเบิดดาเมจเวทแรงสุด), นักฆ่า (AGI/STR ตีไวคริโหดหลบสูงสุด)\n' +
      '• ร่างแปลงเทพเซราฟิม (Lv.30+): รับเควสปลดล็อกจากหัวหน้าหมู่บ้าน แปลงร่างนาน 120 วินาที (คูลดาวน์ 45 วิ) เปลี่ยนชุดสกิล 6 สกิลเฉพาะร่างเทพ\n' +
      '• ภารกิจเนื้อเรื่อง 51 เควส (Lv.1–105): เริ่มจากแนะนำตัว 5 NPC ในหมู่บ้านสเตมิน่า (100% EXP/เลเวล จนถึง Lv.6) ต่อเนื่องครบทุกแมพจนถึงเรดบอสยอดเขาหิมะ Lv.105\n' +
      '• ยาบัพ Cash & ออโต้ปั๊มยา: มี 9 ชนิด (EXP ×2, EXP ×5 ใช้ซ้อนกันได้, กิลด์ ×2, วิ่ง +10%, ตีไว +10%, ATK/DEF Lv.1–3, คริ ×2) และตั้งค่าใช้ยาบัพอัตโนมัติในเมนูตั้งค่าได้ทันที\n' +
      '• ระบบสังคมครบวงจร: ปาร์ตี้ (โบนัส EXP +20% หารในแมพ & ทอยของแฟร์), กิลด์ (Lv.1–20 + คะแนนสะสม/อันดับกิลด์), เทรดไอเทมแบบล็อกปลอดภัย และประลอง PvP เรียลไทม์',
    thumbnailUrl: WEBSITE_THEME.patchThumbnails.shadowAssassin,
    publishedAtLabel: 'ระบบเกมทั้งหมด',
    featured: false,
    sortOrder: 4,
  },
];

function mergePortalNewsWithDefaults(remoteNews: NewsRecord[]): NewsRecord[] {
  const byId = new Map<string, NewsRecord>();
  for (const item of remoteNews) {
    byId.set(item.id, item);
  }
  for (const def of DEFAULT_NEWS) {
    byId.set(def.id, { ...def });
  }
  return Array.from(byId.values()).sort((a, b) => a.sortOrder - b.sortOrder);
}

export const DEFAULT_LIBRARY_GUIDES: readonly LibraryGuideRecord[] = [
  {
    id: 'beginner',
    title: 'ระบบดร็อป & ผู้เล่นใหม่',
    subtitle: 'กติกาการดร็อปใหม่ล่าสุด 100%, หมู่บ้านสเตมิน่า & เควสหลัก 51 เควส',
    summary: 'เข้าใจกฎการดร็อปเฉพาะอุปกรณ์-หินบวก (ไม่มีของ Cash ดร็อป), หินซุปเปอร์ 0.01% เฉพาะบอส และวิธีเริ่มต้นเก็บเลเวล Lv.1–105',
    sortOrder: 1,
    sections: [
      {
        heading: '1. กฎการดร็อปไอเทมทั้งหมด (สำคัญมาก)',
        body: 'ไม่มีไอเทมร้าน Cash ดร็อปจากมอนสเตอร์ทุกตัว (0%) มอนสเตอร์ทั่วไปดร็อปเฉพาะอุปกรณ์ (1%, ชุด Lv.75 เฉพาะหุบเขาน้ำแข็ง 0.3%) + หินตีบวกธรรมดา (0.4%) + หินสกัดระดับสูง (0.1%) ส่วนบอสดร็อปอุปกรณ์ (12% / หุบเขาน้ำแข็ง 35%) + หินตีบวกธรรมดา (10%) + หินสกัดระดับสูง (3% / 25%) และหินซุปเปอร์ (0.01% เฉพาะบอสเท่านั้น)',
      },
      {
        heading: '2. เส้นทางเควสหลัก 51 เควส & การอัพสเตตัส',
        body: 'เริ่มต้นที่หมู่บ้านสเตมิน่าทำเควสพูดคุย 5 NPC (เควส #1–#5 ได้ EXP 100% ต่อเลเวลจนถึง Lv.6) แล้วไต่แมพตามลำดับ พร้อมรับ 5 แต้มสเตตัสต่อเลเวลเพื่ออัพ STR / AGI / INT / VIT ตามสายอาชีพ',
      },
      {
        heading: '3. การควบคุม & ระบบช่วยฟาร์มอัตโนมัติ',
        body: 'ใช้ W A S D เคลื่อนที่, Space กระโดด, 1–8 ใช้สกิล, [H] / [G] ปั๊มยาฟื้นเลือด และสามารถเปิดระบบโจมตีออโต้พร้อมติดตั้งยาบัพอัตโนมัติและเก็บของอัตโนมัติได้ทั้งบนคอมพิวเตอร์และมือถือ',
      },
    ],
  },
  {
    id: 'classes',
    title: '4 สายอาชีพ & สกิลเทพ',
    subtitle: 'Royal Knight, Elf Archer, Arcane Mage, Shadow Assassin & ร่างเซราฟิม',
    summary: 'แนวทางการอัพสเตตัส จุดเด่นแต่ละสายอาชีพ และเงื่อนไขปลดล็อกร่างแปลงเทพเซราฟิม Lv.30+',
    sortOrder: 2,
    sections: [
      {
        heading: 'Royal Knight (ไนท์ดาบคู่) — เน้น VIT (50%) / STR (40%) / AGI (10%)',
        body: 'สายกายภาพแทงก์-ตีหนัก เลือดและพลังป้องกันสูงที่สุดในเกม ยืนชนบอสดันเจี้ยนและบอสยอดเขาได้ดีเยี่ยม (คริและหลบหลีกต่ำกว่าสายคล่องตัว)',
      },
      {
        heading: 'Elf Archer (นักธนู) — เน้น AGI (65%) / STR (20%) / VIT (15%)',
        body: 'สายโจมตีระยะไกลที่แม่นยำสูง ตีไว คริติคอลแรงมาก และหลบหลีกสูง เหมาะกับการไคต์บอสและทำดาเมจต่อเนื่องจากระยะปลอดภัย',
      },
      {
        heading: 'Arcane Mage (เมจ) — เน้น INT (75%) / VIT (15%) / AGI (10%)',
        body: 'สายเวทมนตร์ที่ทำดาเมจสกิลรุนแรงที่สุดในเกม กวาดมอนสเตอร์เป็นวงกว้างได้รวดเร็ว แต่พลังป้องกันและ HP ต่ำจึงควรแบ่ง VIT หรือพกยาฟื้นฟูสม่ำเสมอ',
      },
      {
        heading: 'Shadow Assassin (นักฆ่า) & ร่างเซราฟิม (Lv.30+)',
        body: 'นักฆ่าเน้น AGI (70%) / STR (20%) ความเร็วโจมตีและอัตราหลบหลีกสูงที่สุด คริถี่จัด ทุกอาชีพเมื่อถึง Lv.30 สามารถรับเควสแปลงร่างเซราฟิมที่หัวหน้าหมู่บ้านเพื่อปลดล็อกร่างเทพนาน 120 วินาทีได้',
      },
    ],
  },
  {
    id: 'dungeons',
    title: 'มอนสเตอร์ บอส & แผนที่',
    subtitle: 'ข้อมูลครบทั้ง 7 แผนที่ มอนสเตอร์ 31 ชนิด เลือด Max HP และสกิลบอส',
    summary: 'รายละเอียดแผนที่เปิด ดันเจี้ยนบัลลังก์จอมมาร 6 ห้อง และหุบเขาน้ำแข็ง Lv.72–105',
    sortOrder: 3,
    sections: [
      {
        heading: 'แผนที่ผจญภัยทั้งหมด (Lv.1–105)',
        body: 'หมู่บ้านสเตมิน่า (ปลอดภัย) -> ป่าใต้ภูเขาสวรรค์ (Lv.3–18 · บอสเสือดำ HP 11,800) -> ถ้ำปีศาจ (Lv.20–31 · บอสหนอนยิงไกล HP 38,500) -> ป่าร้างวิญญาณ (Lv.33–50 · บอสยักษ์แดง HP 112,000) -> สุสารแห่งอดูบิส (Lv.51–60 · บอสฟาโร HP 275,000) -> หุบเขาน้ำแข็ง (Lv.72–105 · ราชันย์น้ำแข็ง HP 7.84M & อสูรน้ำแข็งยอดเขา HP 23.52M)',
      },
      {
        heading: 'ดันเจี้ยนบัลลังก์จอมมาร (6 ห้อง · เวลา 10 นาที · Lv.30+)',
        body: 'ใช้ใบดัน 1 ใบ (10,000 ทอง) ฝ่า 6 ห้อง: ห้อง 1-3-5 เคลียร์เวฟมอนสเตอร์ Lv.55–63, ห้อง 4 ปราบมินิบอส Lv.65 (HP 330,000 · Quake Slam/Blood Wave + เรียกลูกน้องที่ HP 50%), ห้อง 6 ปราบบอสใหญ่ Lv.70 (HP 640,000 · ฟันเคียว 3 จังหวะ/Hellfire Slam/Crimson Wave/Cataclysm Cross + เฟสลูกน้อง 70%/35%) แล้วตีกล่องสมบัติให้แตกใน 60 วิ',
      },
    ],
  },
  {
    id: 'items',
    title: 'ตีบวก ไขพลัง ไอเทม & ขุดแร่',
    subtitle: 'ตารางตีบวก +1..+15, การไขพลัง +13+, ใบใช้งาน 7 ชนิด, ยาบัพ & ขุดแร่',
    summary: 'ข้อมูลอัตราสำเร็จทุกระดับ เงื่อนไขไขพลังออฟชั่น 1–4 แถว การใช้ใบพิเศษ และแหล่งซื้อไอเทม',
    sortOrder: 4,
    sections: [
      {
        heading: 'ระบบตีบวก +1 ถึง +15 & การป้องกัน',
        body: '+1..+3 (100%) / +4..+6 (80%) / +7 (70%) / +8 (60%) / +9 (50%) / +10 (40%) / +11 (30%) / +12 (20%) / +13 (10%) / +14 (5%) / +15 (2.5%) — หินสกัดระดับสูงเพิ่มโอกาส ×1.3, ใบเพิ่มโอกาส +1% ใส่ได้สูงสุด 15 ใบ, หินซุปเปอร์ติด 100%, ใบป้องกันลดระดับป้องกันล้มเหลว 100%',
      },
      {
        heading: 'ระบบไขพลังออฟชั่น (Awaken +13+) & ใบจัดการออฟชั่น',
        body: 'ใช้อุปกรณ์ +13 ขึ้นไป + กุญแจไขพลัง 1 ดอก (ซื้อที่ร้าน NPC 2,500 G) + 10,000 G เพื่อสุ่มออฟ 1–4 แถว (45%/35%/15%/5%) แบ่งระดับ ขาว/ฟ้า/แดง หากต้องการสุ่มใหม่ใช้ "ใบรีออฟชั่น" หรือย้ายออฟด้วย "ใบกักออฟชั่น"',
      },
      {
        heading: 'ใบใช้งานพิเศษ ยาบัพ & เหมืองแร่คริสตั้น',
        body: 'ใบบันทึกตำแหน่งจุด (สูงสุด 10 จุด) & ใบเคลื่อนย้ายหาซื้อได้ในร้าน NPC ใช้ทอง, ยาบัพ Cash 9 ชนิดตั้งค่าใช้ซ้ำอัตโนมัติได้ ส่วนแร่ผนึกคริสตั้นขุดได้ในหมู่บ้าน (5 วิ / 3 วิเมื่อใส่ถุงมือขุดแร่) หลอม 50 ชิ้นเป็นหินตีบวกธรรมดา 1 เม็ด',
      },
    ],
  },
];

function mergePortalGuidesWithDefaults(remoteGuides: LibraryGuideRecord[]): LibraryGuideRecord[] {
  const byId = new Map<string, LibraryGuideRecord>();
  for (const item of remoteGuides) {
    byId.set(item.id, item);
  }
  for (const def of DEFAULT_LIBRARY_GUIDES) {
    byId.set(def.id, { ...def });
  }
  return Array.from(byId.values()).sort((a, b) => a.sortOrder - b.sortOrder);
}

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
  const wsConnected = isMultiplayerConnected();
  try {
    const healthResp = await fetch(buildGameServerUrl('/health'), {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    if (!healthResp.ok) {
      console.warn(
        `[portalService] /health check failed: HTTP ${healthResp.status} ${healthResp.statusText}`.trim(),
      );
      return { serverReachable: wsConnected, onlinePlayers: wsConnected ? 1 : 0 };
    }
    const json = (await healthResp.json()) as {
      ok?: boolean;
      status?: string;
      online?: unknown;
      onlinePlayers?: unknown;
      count?: unknown;
      players?: unknown;
    };
    const healthReachable =
      json.ok === true || String(json.status ?? '').trim().toLowerCase() === 'ok';
    const rawOnlineCandidate =
      json.online ??
      (Array.isArray(json.onlinePlayers) ? json.onlinePlayers.length : json.onlinePlayers) ??
      json.count ??
      (Array.isArray(json.players) ? json.players.length : null);
    const parsedOnline =
      typeof rawOnlineCandidate === 'boolean' || rawOnlineCandidate === null || rawOnlineCandidate === undefined
        ? null
        : typeof rawOnlineCandidate === 'string' && rawOnlineCandidate.trim() === ''
          ? null
          : Number(rawOnlineCandidate);
    const onlinePlayers =
      parsedOnline !== null && Number.isFinite(parsedOnline) && parsedOnline >= 0
        ? Math.max(wsConnected ? 1 : 0, Math.round(parsedOnline))
        : wsConnected
          ? 1
          : 0;
    return { serverReachable: wsConnected || healthReachable, onlinePlayers };
  } catch (err) {
    const isAbort = err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
    if (!isAbort) {
      console.warn('[portalService] /health fetch warning:', err);
    }
    return { serverReachable: wsConnected, onlinePlayers: wsConnected ? 1 : 0 };
  }
}

/**
 * Fetches total registered account count from Firebase Firestore without hitting the legacy Save API:
 * - Public visitors & regular players: reads single counter doc `serverStats/global.totalAccounts` (1 read, allowed by firestore.rules).
 * - Verified admins: also runs `getCountFromServer()` on `users` and `playerSaves` (1 aggregate read each) to save read quota.
 * Returns `null` only when Firestore cannot be read or counter doc is missing.
 */
export async function fetchRegisteredAccountsCount(): Promise<number | null> {
  let statsCount: number | null = null;
  try {
    const statsSnap = await getDoc(doc(db, 'serverStats', 'global'));
    if (statsSnap.exists()) {
      const rawTotal = statsSnap.data()?.totalAccounts;
      if (
        typeof rawTotal === 'number' &&
        Number.isFinite(rawTotal) &&
        rawTotal >= 0 &&
        rawTotal !== LEGACY_SEEDED_ACCOUNT_TOTAL
      ) {
        statsCount = Math.round(rawTotal);
      }
    }
  } catch (err) {
    console.warn('[portalService] Failed reading serverStats/global.totalAccounts:', err);
  }

  const currentUser = auth.currentUser;
  const isVerifiedAdminUser = Boolean(
    currentUser && currentUser.emailVerified && isAdminEmail(currentUser.email),
  );

  if (isVerifiedAdminUser) {
    const [usersCountSnap, legacySavesCountSnap] = await Promise.all([
      getCountFromServer(collection(db, 'users')).catch((err) => {
        console.warn('[portalService] getCountFromServer(users) failed:', err);
        return null;
      }),
      getCountFromServer(collection(db, 'playerSaves')).catch((err) => {
        console.warn('[portalService] getCountFromServer(playerSaves) failed:', err);
        return null;
      }),
    ]);

    const usersCount = usersCountSnap ? usersCountSnap.data().count : null;
    const legacyCount = legacySavesCountSnap ? legacySavesCountSnap.data().count : null;
    const candidates = [statsCount, usersCount, legacyCount].filter(
      (n): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0,
    );
    if (candidates.length > 0) {
      return Math.max(...candidates);
    }
  }

  if (statsCount !== null) {
    return statsCount;
  }

  console.warn(
    '[portalService] Registered account count unavailable (serverStats/global missing or denied; users collection list requires verified admin).',
  );
  return null;
}

function mapLeaderboardDocs(docs: Array<{ id: string; data: () => Record<string, unknown> }>): LeaderboardRecord[] {
  return docs
    .map((docSnap): LeaderboardRecord | null => {
      const d = docSnap.data() as Partial<LeaderboardRecord>;
      const displayName = typeof d.displayName === 'string' ? d.displayName.trim() : '';
      const characterClass = normalizeCharacterClass(d.characterClass);
      if (!displayName || !characterClass) return null;
      return {
        entryId: d.entryId || docSnap.id,
        ownerUid: d.ownerUid || '',
        slotId: (d.slotId || 'slot_1') as CharacterSlotId,
        displayName,
        characterClass,
        level: typeof d.level === 'number' ? d.level : 1,
        combatPower: typeof d.combatPower === 'number' ? d.combatPower : 0,
        bossesSlain: typeof d.bossesSlain === 'number' ? d.bossesSlain : 0,
        monstersSlain: typeof d.monstersSlain === 'number' ? d.monstersSlain : 0,
        guildName: typeof d.guildName === 'string' ? d.guildName : '',
        isGm: Boolean(d.isGm),
        isSeeded: Boolean(d.isSeeded),
      };
    })
    .filter((row): row is LeaderboardRecord => row !== null && !isExcludedGmLeaderboardRow(row))
    .sort((a, b) => b.level - a.level || b.combatPower - a.combatPower);
}

const VALID_SLOT_IDS: ReadonlySet<string> = new Set(['slot_1', 'slot_2', 'slot_3', 'slot_4']);
const VALID_CHARACTER_CLASSES: ReadonlySet<string> = new Set(['knight', 'elf', 'mage', 'assassin']);

function normalizeCharacterClass(val: unknown): CharacterClass | null {
  return typeof val === 'string' && VALID_CHARACTER_CLASSES.has(val) ? (val as CharacterClass) : null;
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
    .map((m): GuildRankingMember | null => {
      const rec = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>;
      const role: GuildRankingMember['role'] =
        rec.role === 'leader' || rec.role === 'vice_leader' ? rec.role : 'member';
      const characterClass = normalizeCharacterClass(rec.characterClass);
      const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 48) : '';
      if (!name || !characterClass) return null;
      return {
        name,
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
    .filter((m): m is GuildRankingMember => m !== null)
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
      serverStatus: params.serverReachable ? 'ONLINE' : 'MAINTENANCE',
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
          news: mergePortalNewsWithDefaults(prev.news),
        }));
        return;
      }
      const mapped = mapNewsDocs(snap.docs as Array<{ id: string; data: () => Record<string, unknown> }>);
      callbacks.onUpdate((prev) => ({
        ...prev,
        news: mergePortalNewsWithDefaults(mapped),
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
          libraryGuides: mergePortalGuidesWithDefaults(prev.libraryGuides),
        }));
        return;
      }
      const mapped = mapGuideDocs(snap.docs as Array<{ id: string; data: () => Record<string, unknown> }>);
      callbacks.onUpdate((prev) => ({
        ...prev,
        libraryGuides: mergePortalGuidesWithDefaults(mapped),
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
    news: mergePortalNewsWithDefaults(news),
    libraryGuides: mergePortalGuidesWithDefaults(libraryGuides),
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
    isSuperGmEmail(activeUser.email) ||
    isAdminEmail(activeUser.email) ||
    containsForbiddenGmName(save.displayName);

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

  const wsConnected = isMultiplayerConnected();
  let realOnlinePlayers = wsConnected ? 1 : 0;
  try {
    const healthResp = await fetch(buildGameServerUrl('/health'), {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    if (healthResp.ok) {
      const json = (await healthResp.json()) as {
        online?: unknown;
        onlinePlayers?: unknown;
        count?: unknown;
        players?: unknown;
      };
      const rawOnlineCandidate =
        json.online ??
        (Array.isArray(json.onlinePlayers) ? json.onlinePlayers.length : json.onlinePlayers) ??
        json.count ??
        (Array.isArray(json.players) ? json.players.length : null);
      const parsedOnline =
        typeof rawOnlineCandidate === 'boolean' || rawOnlineCandidate === null || rawOnlineCandidate === undefined
          ? null
          : typeof rawOnlineCandidate === 'string' && rawOnlineCandidate.trim() === ''
            ? null
            : Number(rawOnlineCandidate);
      if (parsedOnline !== null && Number.isFinite(parsedOnline) && parsedOnline >= 0) {
        realOnlinePlayers = Math.max(wsConnected ? 1 : 0, Math.round(parsedOnline));
      }
    } else {
      console.warn(
        `[portalService] /health sync failed: HTTP ${healthResp.status} ${healthResp.statusText}`.trim(),
      );
    }
  } catch (err) {
    const isAbort = err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
    if (!isAbort) {
      console.warn('[portalService] /health sync fetch warning:', err);
    }
    realOnlinePlayers = wsConnected ? 1 : 0;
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
    if (isSuperGmEmail(email) || isAdminEmail(email)) {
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
    if (!characterClass) return;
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

export async function wipeAllOldCharacterDataAsAdmin(user: User): Promise<string> {
  if (!isAdminEmail(user.email)) {
    throw new Error('เฉพาะบัญชี Admin เท่านั้นที่สามารถล้างข้อมูลตัวละครทั้งหมดได้');
  }

  let deletedSlots = 0;
  let deletedNames = 0;
  let deletedLeaderboards = 0;
  let deletedGuilds = 0;
  let deletedLegacy = 0;

  let activeBatch = writeBatch(db);
  let opCount = 0;
  const flushIfNeeded = async (force = false) => {
    if (opCount === 0) return;
    if (force || opCount >= 350) {
      await activeBatch.commit();
      activeBatch = writeBatch(db);
      opCount = 0;
    }
  };

  const deleteAllDocsInCollection = async (colPath: string): Promise<number> => {
    let total = 0;
    let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
    while (true) {
      const q = cursor
        ? query(collection(db, colPath), orderBy(documentId()), startAfter(cursor), limit(200))
        : query(collection(db, colPath), orderBy(documentId()), limit(200));
      const snap = await getDocs(q);
      if (snap.empty) break;
      for (const d of snap.docs) {
        activeBatch.delete(d.ref);
        opCount += 1;
        total += 1;
        await flushIfNeeded();
      }
      if (snap.docs.length < 200) break;
      cursor = snap.docs[snap.docs.length - 1];
    }
    return total;
  };

  try {
    let userCursor: QueryDocumentSnapshot<DocumentData> | null = null;
    while (true) {
      const uQuery = userCursor
        ? query(collection(db, 'users'), orderBy(documentId()), startAfter(userCursor), limit(150))
        : query(collection(db, 'users'), orderBy(documentId()), limit(150));
      const usersSnap = await getDocs(uQuery);
      if (usersSnap.empty) break;
      for (const uDoc of usersSnap.docs) {
        const charsSnap = await getDocs(collection(db, 'users', uDoc.id, 'characters'));
        for (const cDoc of charsSnap.docs) {
          activeBatch.delete(cDoc.ref);
          opCount += 1;
          deletedSlots += 1;
          await flushIfNeeded();
        }
      }
      if (usersSnap.docs.length < 150) break;
      userCursor = usersSnap.docs[usersSnap.docs.length - 1];
    }

    deletedNames += await deleteAllDocsInCollection('characterNames');
    deletedLeaderboards += await deleteAllDocsInCollection('leaderboard');
    deletedGuilds += await deleteAllDocsInCollection('guilds');
    await deleteAllDocsInCollection('guildNames');
    await deleteAllDocsInCollection('guildRankings');
    deletedLegacy += await deleteAllDocsInCollection('playerSaves');

    await flushIfNeeded(true);
    return `ล้างข้อมูลตัวละครเดิมทั้งหมดเรียบร้อย (สล็อต ${deletedSlots} · ชื่อตัวละคร ${deletedNames} · อันดับ ${deletedLeaderboards} · กิลด์ ${deletedGuilds} · เซฟเก่า ${deletedLegacy})`;
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      console.warn('[portalService] wipeAllOldCharacterDataAsAdmin permission error:', err);
    }
    throw new Error(formatFirestoreSaveError(err, 'ล้างข้อมูลตัวละครเก่าไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'));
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
          characterName: String(d.characterName || ''),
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
  const cleanCharName = params.characterName.trim().slice(0, 48);
  if (!cleanCharName) {
    throw new Error('กรุณาเลือกตัวละครก่อนเติมเงิน');
  }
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
